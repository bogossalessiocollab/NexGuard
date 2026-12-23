// NexGuard V21 — sanctions, journaux, protection, boutique de rôles, quêtes, casino,
// transcriptions de tickets et statistiques du staff.
import {SlashCommandBuilder,PermissionFlagsBits as P,ChannelType,EmbedBuilder,MessageFlags,AttachmentBuilder} from 'discord.js';
import {getGuild,save} from './store.js';

const E={flags:MessageFlags.Ephemeral};
const reply=(i,content,extra={})=>i[i.deferred?'editReply':'reply']({content:String(content).slice(0,1900),allowedMentions:{parse:[]},...(i.deferred?{}:E),...extra});
const fmt=n=>Number(n||0).toLocaleString('fr-FR');
const ts=t=>`<t:${Math.floor(t/1000)}:f>`;
const isMod=(member,guild)=>member&&(member.id===guild.ownerId||member.permissions?.has(P.ManageMessages)||member.permissions?.has(P.Administrator));

// ---------- Utilitaires purs (testés) ----------
const UNITS={m:60e3,min:60e3,h:3600e3,j:86400e3,d:86400e3,sem:604800e3};
/** "30m", "2h", "7j", "1sem" → millisecondes (max 365 jours), sinon null. */
export function parseDuree(txt){
 const m=String(txt??'').trim().toLowerCase().replace(/\s+/g,'').match(/^(\d{1,4})(min|sem|m|h|j|d)$/);
 if(!m)return null;const ms=Number(m[1])*UNITS[m[2]];
 return ms>0&&ms<=365*86400e3?ms:null;
}
export function dureeTexte(ms){const j=Math.floor(ms/86400e3),h=Math.floor(ms%86400e3/3600e3),mi=Math.round(ms%3600e3/60e3);return [j&&`${j} j`,h&&`${h} h`,mi&&`${mi} min`].filter(Boolean).join(' ')||'moins d’une minute';}
/** Salon des patch notes : celui configuré, sinon le salon système, sauf si les annonces ont été désactivées. */
export function announcementChannelId(cfg,guild){
 if(cfg?.updateAnnouncementsChannel)return cfg.updateAnnouncementsChannel;
 if(cfg?.updateAnnouncementsDisabled)return null;
 return guild?.systemChannelId||null;
}
const SLOTS=['🍒','🍋','🔔','⭐','💎'];
/** Gain de la machine à sous pour 3 symboles. */
export function slotPayout(reels,mise){
 const [a,b,c]=reels;
 if(a===b&&b===c)return a==='💎'?mise*10:mise*5;
 if(a===b||b===c||a===c)return Math.floor(mise*1.5);
 return 0;
}
/** Quête du jour : objectif de messages déterministe par membre et par jour. */
export function dailyQuest(userId,day){
 let h=0;for(const ch of `${userId}:${day}`)h=(h*31+ch.charCodeAt(0))>>>0;
 const target=[10,20,30,40][h%4];
 return {target,coins:target*3,xp:target*2};
}
export const dayKey=(t=Date.now())=>new Date(t).toISOString().slice(0,10);
const INVITE=/(?:discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i;

// ---------- Données ----------
const coinUser=(g,id)=>{g.v4??={};g.v4.users??={};return g.v4.users[id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};};
export function bumpStaffStat(guildId,userId,key,n=1){if(!userId||userId==='NexGuard')return;const s=getGuild(guildId);s.staffStats??={};const st=s.staffStats[userId]??={};st[key]=(st[key]||0)+n;save();}
export function addCase(guildId,{type,user,mod,reason,until=null}){
 const s=getGuild(guildId);s.cases??=[];s.caseSeq=(s.caseSeq||0)+1;
 const c={id:s.caseSeq,type,user,mod:mod||'NexGuard',reason:String(reason||'Aucune raison').slice(0,300),at:Date.now(),until,active:true};
 s.cases.push(c);if(s.cases.length>2000)s.cases.splice(0,s.cases.length-2000);
 save();bumpStaffStat(guildId,mod,'sanctions');return c;
}
const LOG_TYPES={messages:'Messages supprimés et modifiés',membres:'Arrivées et départs',roles:'Rôles ajoutés ou retirés',moderation:'Sanctions et protection'};
async function sendLog(guild,type,payload){
 const j=getGuild(guild.id).config.journaux;if(!j?.channel||!j.types?.[type])return;
 const c=await guild.channels.fetch(j.channel).catch(()=>null);
 if(c?.isTextBased?.())await c.send({allowedMentions:{parse:[]},...(typeof payload==='string'?{content:payload.slice(0,1900)}:payload)}).catch(()=>{});
}
async function modLog(guild,text){
 await sendLog(guild,'moderation',text);
 const s=getGuild(guild.id);if(!s.config.logs||s.config.journaux?.channel===s.config.logs&&s.config.journaux?.types?.moderation)return;
 const c=await guild.channels.fetch(s.config.logs).catch(()=>null);if(c?.isTextBased?.())await c.send({content:text.slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}

// ---------- Définitions ----------
const typeChoices=[...Object.keys(LOG_TYPES).map(k=>({name:k,value:k})),{name:'tout',value:'tout'}];
export const v21JSON=[
 new SlashCommandBuilder().setName('sanction').setDescription('Casier, bannissements temporaires et suivi des sanctions').setDefaultMemberPermissions(P.ModerateMembers)
  .addSubcommand(s=>s.setName('tempban').setDescription('Bannir pour une durée (ex. 30m, 12h, 7j, 2sem)')
   .addUserOption(o=>o.setName('membre').setDescription('Membre').setRequired(true))
   .addStringOption(o=>o.setName('duree').setDescription('Durée : 30m, 12h, 7j, 2sem (max 365 j)').setRequired(true).setMaxLength(10))
   .addStringOption(o=>o.setName('raison').setDescription('Raison').setMaxLength(300)))
  .addSubcommand(s=>s.setName('historique').setDescription('Casier complet d’un membre').addUserOption(o=>o.setName('membre').setDescription('Membre').setRequired(true)))
  .addSubcommand(s=>s.setName('liste').setDescription('Dernières sanctions du serveur'))
  .addSubcommand(s=>s.setName('annuler').setDescription('Annuler une sanction (débannit si tempban actif)').addIntegerOption(o=>o.setName('cas').setDescription('Numéro du cas').setRequired(true).setMinValue(1)))
  .addSubcommand(s=>s.setName('raison').setDescription('Modifier la raison d’un cas').addIntegerOption(o=>o.setName('cas').setDescription('Numéro du cas').setRequired(true).setMinValue(1)).addStringOption(o=>o.setName('texte').setDescription('Nouvelle raison').setRequired(true).setMaxLength(300)))
  .toJSON(),
 new SlashCommandBuilder().setName('journaux').setDescription('Journaux détaillés : messages, membres, rôles, sanctions').setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand(s=>s.setName('salon').setDescription('Choisir le salon des journaux').addChannelOption(o=>o.setName('salon').setDescription('Salon privé du staff').addChannelTypes(ChannelType.GuildText).setRequired(true)))
  .addSubcommand(s=>s.setName('activer').setDescription('Activer un type de journal').addStringOption(o=>o.setName('type').setDescription('Type').setRequired(true).addChoices(...typeChoices)))
  .addSubcommand(s=>s.setName('desactiver').setDescription('Désactiver un type de journal').addStringOption(o=>o.setName('type').setDescription('Type').setRequired(true).addChoices(...typeChoices)))
  .addSubcommand(s=>s.setName('statut').setDescription('Voir la configuration des journaux'))
  .toJSON(),
 new SlashCommandBuilder().setName('protection').setDescription('Protection avancée : comptes récents, invitations, mentions, verrouillage').setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand(s=>s.setName('comptesrecents').setDescription('Filtrer les comptes Discord trop récents à l’arrivée')
   .addIntegerOption(o=>o.setName('jours').setDescription('Âge minimum du compte en jours (0 = désactivé)').setRequired(true).setMinValue(0).setMaxValue(365))
   .addStringOption(o=>o.setName('action').setDescription('Action').addChoices({name:'Alerte seulement',value:'alerte'},{name:'Exclusion 24 h (timeout)',value:'timeout'},{name:'Expulsion',value:'expulser'})))
  .addSubcommand(s=>s.setName('invitations').setDescription('Supprimer les invitations Discord des non-staff').addBooleanOption(o=>o.setName('actif').setDescription('Activer ?').setRequired(true)))
  .addSubcommand(s=>s.setName('mentions').setDescription('Bloquer les mentions de masse').addIntegerOption(o=>o.setName('maximum').setDescription('Mentions max par message (0 = désactivé)').setRequired(true).setMinValue(0).setMaxValue(50)))
  .addSubcommand(s=>s.setName('verrouillage').setDescription('Verrouiller ou rouvrir tous les salons texte (raid)').addBooleanOption(o=>o.setName('actif').setDescription('true = verrouiller, false = rouvrir').setRequired(true)))
  .addSubcommand(s=>s.setName('antinuke').setDescription('Bloquer un membre qui supprime ou bannit en masse').addBooleanOption(o=>o.setName('actif').setDescription('Activer ?').setRequired(true)).addIntegerOption(o=>o.setName('seuil').setDescription('Actions destructrices en 60 s avant blocage (défaut 3)').setMinValue(2).setMaxValue(20)).addUserOption(o=>o.setName('exempter').setDescription('Ajouter ou retirer un membre de confiance')))
  .addSubcommand(s=>s.setName('raidauto').setDescription('Verrouiller automatiquement le serveur pendant un raid').addBooleanOption(o=>o.setName('actif').setDescription('Activer ?').setRequired(true)).addIntegerOption(o=>o.setName('arrivees').setDescription('Arrivées qui déclenchent le mode raid (défaut 8)').setMinValue(3).setMaxValue(50)).addIntegerOption(o=>o.setName('secondes').setDescription('Fenêtre de temps en secondes (défaut 15)').setMinValue(5).setMaxValue(120)))
  .addSubcommand(s=>s.setName('statut').setDescription('Voir les protections actives'))
  .toJSON(),
 new SlashCommandBuilder().setName('boutique').setDescription('Boutique de rôles payés en pièces NexGuard')
  .addSubcommand(s=>s.setName('liste').setDescription('Voir les rôles à vendre'))
  .addSubcommand(s=>s.setName('acheter').setDescription('Acheter un rôle').addRoleOption(o=>o.setName('role').setDescription('Rôle').setRequired(true)))
  .addSubcommand(s=>s.setName('ajouter').setDescription('(Staff) Mettre un rôle en vente').addRoleOption(o=>o.setName('role').setDescription('Rôle').setRequired(true)).addIntegerOption(o=>o.setName('prix').setDescription('Prix en pièces').setRequired(true).setMinValue(1).setMaxValue(10000000)))
  .addSubcommand(s=>s.setName('retirer').setDescription('(Staff) Retirer un rôle de la vente').addRoleOption(o=>o.setName('role').setDescription('Rôle').setRequired(true)))
  .toJSON(),
 new SlashCommandBuilder().setName('quete').setDescription('Quêtes quotidiennes : discute et gagne des pièces et de l’XP')
  .addSubcommand(s=>s.setName('voir').setDescription('Voir ta quête du jour'))
  .addSubcommand(s=>s.setName('reclamer').setDescription('Récupérer la récompense'))
  .addSubcommand(s=>s.setName('classement').setDescription('Meilleures séries de quêtes'))
  .toJSON(),
 new SlashCommandBuilder().setName('casino').setDescription('Mini-jeux avec mise en pièces NexGuard (virtuelles)')
  .addSubcommand(s=>s.setName('pileface').setDescription('Double ou rien').addIntegerOption(o=>o.setName('mise').setDescription('10 à 5000').setRequired(true).setMinValue(10).setMaxValue(5000)).addStringOption(o=>o.setName('choix').setDescription('Pile ou face').setRequired(true).addChoices({name:'Pile',value:'pile'},{name:'Face',value:'face'})))
  .addSubcommand(s=>s.setName('des').setDescription('Ton dé contre celui de NexGuard').addIntegerOption(o=>o.setName('mise').setDescription('10 à 5000').setRequired(true).setMinValue(10).setMaxValue(5000)))
  .addSubcommand(s=>s.setName('machine').setDescription('Machine à sous').addIntegerOption(o=>o.setName('mise').setDescription('10 à 5000').setRequired(true).setMinValue(10).setMaxValue(5000)))
  .addSubcommand(s=>s.setName('blackjack').setDescription('Blackjack contre NexGuard avec boutons (tirer, rester, doubler)').addIntegerOption(o=>o.setName('mise').setDescription('10 à 5000').setRequired(true).setMinValue(10).setMaxValue(5000)))
  .addSubcommand(s=>s.setName('roulette').setDescription('Roulette : rouge, noir, pair, impair, douzaine ou numéro').addIntegerOption(o=>o.setName('mise').setDescription('10 à 5000').setRequired(true).setMinValue(10).setMaxValue(5000)).addStringOption(o=>o.setName('pari').setDescription('Sur quoi tu mises').setRequired(true).addChoices({name:'Rouge (×2)',value:'rouge'},{name:'Noir (×2)',value:'noir'},{name:'Pair (×2)',value:'pair'},{name:'Impair (×2)',value:'impair'},{name:'1 à 18 (×2)',value:'manque'},{name:'19 à 36 (×2)',value:'passe'},{name:'1re douzaine 1-12 (×3)',value:'douzaine1'},{name:'2e douzaine 13-24 (×3)',value:'douzaine2'},{name:'3e douzaine 25-36 (×3)',value:'douzaine3'},{name:'Numéro plein (×36)',value:'numero'})).addIntegerOption(o=>o.setName('numero').setDescription('Pour un numéro plein : 0 à 36').setMinValue(0).setMaxValue(36)))
  .addSubcommand(s=>s.setName('solde').setDescription('Voir tes pièces'))
  .toJSON(),
];
export const V21_NAMES=v21JSON.map(c=>c.name);

// ---------- Gestionnaire ----------
const casinoCooldown=new Map();
export async function handleV21(i,client){
 if(!i.isChatInputCommand()||!V21_NAMES.includes(i.commandName))return false;
 const g=getGuild(i.guildId),o=i.options,sub=o.getSubcommand(),cmd=i.commandName;g.config??={};
 if(cmd==='sanction'){await sanction(i,g,o,sub);return true;}
 if(cmd==='journaux'){
  if(!i.memberPermissions?.has(P.ManageGuild)){await reply(i,'Permission Gérer le serveur requise.');return true;}
  const j=g.config.journaux??={channel:null,types:{}};j.types??={};
  if(sub==='salon'){const c=o.getChannel('salon');const perms=c.permissionsFor(i.guild.members.me);if(!perms?.has([P.ViewChannel,P.SendMessages,P.AttachFiles])){await reply(i,'NexGuard doit pouvoir voir ce salon, y écrire et y joindre des fichiers.');return true;}j.channel=c.id;if(!Object.values(j.types).some(Boolean))for(const k of Object.keys(LOG_TYPES))j.types[k]=true;save();{await reply(i,`✅ Journaux envoyés dans <#${c.id}>. Types actifs : ${Object.keys(LOG_TYPES).filter(k=>j.types[k]).join(', ')}.`);return true;}}
  if(sub==='activer'||sub==='desactiver'){const t=o.getString('type');for(const k of t==='tout'?Object.keys(LOG_TYPES):[t])j.types[k]=sub==='activer';save();{await reply(i,`✅ ${t} ${sub==='activer'?'activé':'désactivé'}.${j.channel?'':' Choisis aussi un salon avec /journaux salon.'}`);return true;}}
  {await reply(i,`📜 **Journaux** — salon : ${j.channel?`<#${j.channel}>`:'non défini'}\n${Object.entries(LOG_TYPES).map(([k,v])=>`${j.types[k]?'🟢':'🔴'} ${k} — ${v}`).join('\n')}`);return true;}
 }
 if(cmd==='protection'){await protection(i,g,o,sub);return true;}
 if(cmd==='boutique'){await boutique(i,g,o,sub);return true;}
 if(cmd==='quete'){await quete(i,g,sub);return true;}
 if(cmd==='casino'){if(sub==='blackjack'||sub==='roulette')return false;await casino(i,g,o,sub);return true;}
 return false;
}

async function sanction(i,g,o,sub){
 g.cases??=[];
 if(sub==='tempban'){
  if(!i.memberPermissions?.has(P.BanMembers)||!i.appPermissions?.has(P.BanMembers))return reply(i,'Il faut la permission Bannir des membres (toi et NexGuard).');
  const u=o.getUser('membre'),ms=parseDuree(o.getString('duree')),raison=o.getString('raison')||'Aucune raison';
  if(!ms)return reply(i,'Durée invalide. Exemples : 30m, 12h, 7j, 2sem (maximum 365 jours).');
  if(u.id===i.user.id||u.id===i.client.user.id)return reply(i,'Cible invalide.');
  const m=await i.guild.members.fetch(u.id).catch(()=>null);
  if(m){if(m.id===i.guild.ownerId||(i.user.id!==i.guild.ownerId&&m.roles.highest.position>=i.member.roles.highest.position))return reply(i,'Hiérarchie des rôles : action interdite.');if(!m.bannable)return reply(i,'NexGuard ne peut pas bannir ce membre (rôle trop haut).');}
  await u.send(`⛔ Tu as été banni de **${i.guild.name}** pour ${dureeTexte(ms)}. Raison : ${raison}`).catch(()=>{});
  await i.guild.bans.create(u.id,{reason:`${raison} — par ${i.user.tag} (${dureeTexte(ms)})`});
  const c=addCase(i.guildId,{type:'tempban',user:u.id,mod:i.user.id,reason:raison,until:Date.now()+ms});
  await modLog(i.guild,`⛔ Cas #${c.id} — tempban de ${u.tag} (${dureeTexte(ms)}) par ${i.user.tag} : ${raison}`);
  return reply(i,`✅ Cas #${c.id} : ${u.tag} banni pour ${dureeTexte(ms)}. Débannissement automatique ${ts(c.until)}.`);
 }
 if(sub==='historique'){
  const u=o.getUser('membre');const cases=g.cases.filter(c=>c.user===u.id).slice(-15).reverse();const warns=(g.warnings?.[u.id]||[]).length;
  return reply(i,`📁 **Casier de ${u.tag}** — ${cases.length} sanction(s) listée(s), ${warns} avertissement(s)\n${cases.map(c=>`#${c.id} • ${c.type}${c.active?'':' (annulé/terminé)'} • ${ts(c.at)} • <@${c.mod}> — ${c.reason}`).join('\n')||'Aucune sanction enregistrée.'}`);
 }
 if(sub==='liste')return reply(i,`📋 **Dernières sanctions**\n${g.cases.slice(-15).reverse().map(c=>`#${c.id} • ${c.type} • <@${c.user}> • ${ts(c.at)} — ${c.reason}`).join('\n')||'Aucune sanction.'}`);
 const c=g.cases.find(x=>x.id===o.getInteger('cas'));if(!c)return reply(i,'Cas introuvable.');
 if(sub==='raison'){c.reason=o.getString('texte');save();return reply(i,`✅ Raison du cas #${c.id} modifiée.`);}
 if(!c.active)return reply(i,'Ce cas est déjà annulé ou terminé.');
 if(c.type==='tempban'||c.type==='ban'){if(!i.memberPermissions?.has(P.BanMembers))return reply(i,'Permission Bannir des membres requise.');await i.guild.bans.remove(c.user,`Cas #${c.id} annulé par ${i.user.tag}`).catch(()=>{});}
 if(c.type==='timeout'){const m=await i.guild.members.fetch(c.user).catch(()=>null);await m?.timeout(null,`Cas #${c.id} annulé`).catch(()=>{});}
 c.active=false;c.revokedBy=i.user.id;c.revokedAt=Date.now();save();
 await modLog(i.guild,`↩️ Cas #${c.id} annulé par ${i.user.tag}.`);
 return reply(i,`✅ Cas #${c.id} annulé.`);
}

export async function scanTempbans(client){
 for(const guild of client.guilds.cache.values()){
  const g=getGuild(guild.id);const due=(g.cases||[]).filter(c=>c.type==='tempban'&&c.active&&c.until&&c.until<=Date.now());
  for(const c of due){c.active=false;c.endedAt=Date.now();save();
   await guild.bans.remove(c.user,`Fin du tempban (cas #${c.id})`).catch(e=>console.warn('Débannissement automatique impossible',guild.id,e.message));
   await modLog(guild,`🔓 Fin du tempban : <@${c.user}> (cas #${c.id}).`);}
 }
}


/** Verrouille tous les salons texte (sauvegarde l'état précédent pour le restaurer). */
export async function lockGuild(guild,why){
 const p=getGuild(guild.id).protection??={};if(p.locked?.length)return {n:0,failed:0,already:true};
 const everyone=guild.roles.everyone;let n=0,failed=0;p.locked=[];
 for(const c of guild.channels.cache.values()){
  if(c.type!==ChannelType.GuildText&&c.type!==ChannelType.GuildAnnouncement)continue;
  const ow=c.permissionOverwrites.cache.get(everyone.id);const prev=ow?.allow.has(P.SendMessages)?true:ow?.deny.has(P.SendMessages)?false:null;
  if(prev===false)continue;
  try{await c.permissionOverwrites.edit(everyone,{SendMessages:false},{reason:`Verrouillage NexGuard ${why}`});p.locked.push({id:c.id,prev});n++;}catch{failed++;}
  if(n>=200)break;
 }
 save();await modLog(guild,`🔒 Verrouillage du serveur ${why} : ${n} salon(s).`);return {n,failed};
}
export async function unlockGuild(guild,why){
 const p=getGuild(guild.id).protection??={};const everyone=guild.roles.everyone;let n=0,failed=0;
 for(const l of p.locked||[]){const c=await guild.channels.fetch(l.id).catch(()=>null);if(!c)continue;try{await c.permissionOverwrites.edit(everyone,{SendMessages:l.prev},{reason:`Fin du verrouillage ${why}`});n++;}catch{failed++;}}
 p.locked=[];delete p.raidAutoUntil;save();await modLog(guild,`🔓 Fin du verrouillage ${why} : ${n} salon(s).`);return {n,failed};
}

async function protection(i,g,o,sub){
 if(!i.memberPermissions?.has(P.ManageGuild))return reply(i,'Permission Gérer le serveur requise.');
 const p=g.protection??={};
 if(sub==='comptesrecents'){p.minAccountDays=o.getInteger('jours');p.newAccountAction=o.getString('action')||p.newAccountAction||'alerte';save();return reply(i,p.minAccountDays?`✅ Comptes de moins de ${p.minAccountDays} jour(s) : action « ${p.newAccountAction} ».`:'✅ Filtre des comptes récents désactivé.');}
 if(sub==='invitations'){p.blockInvites=o.getBoolean('actif');save();return reply(i,`✅ Blocage des invitations ${p.blockInvites?'activé':'désactivé'} (le staff reste autorisé).`);}
 if(sub==='mentions'){p.maxMentions=o.getInteger('maximum');save();return reply(i,p.maxMentions?`✅ Au-delà de ${p.maxMentions} mentions, le message est supprimé et l’auteur exclu 10 minutes.`:'✅ Limite de mentions désactivée.');}
 if(sub==='antinuke'){const a=p.antinuke??={whitelist:[]};a.whitelist??=[];a.on=o.getBoolean('actif');const n=o.getInteger('seuil');if(n)a.threshold=n;const u=o.getUser('exempter');let extra='';
  if(u){if(a.whitelist.includes(u.id)){a.whitelist=a.whitelist.filter(x=>x!==u.id);extra=`\n${u} n’est plus exempté.`;}else{a.whitelist.push(u.id);extra=`\n${u} est maintenant exempté.`;}}
  save();const audit=i.appPermissions?.has(P.ViewAuditLog);return reply(i,`🛡️ Anti-nuke ${a.on?'activé':'désactivé'} : au-delà de ${a.threshold||3} suppressions de salons ou de rôles, bannissements ou expulsions en 60 secondes, NexGuard retire les rôles dangereux du responsable et l’exclut 1 h.${extra}${a.on&&!audit?'\n⚠️ Donne à NexGuard la permission **Voir les logs du serveur**, sinon l’anti-nuke ne peut rien voir.':''}\nLe propriétaire du serveur et NexGuard ne sont jamais bloqués.`);}
 if(sub==='raidauto'){const r=p.raidAuto??={};r.on=o.getBoolean('actif');r.joins=o.getInteger('arrivees')||r.joins||8;r.seconds=o.getInteger('secondes')||r.seconds||15;save();return reply(i,r.on?`🚨 Mode raid automatique activé : si ${r.joins} comptes rejoignent en ${r.seconds} secondes, NexGuard verrouille le serveur pendant 15 minutes et prévient le staff.`:'🚨 Mode raid automatique désactivé.');}
 if(sub==='verrouillage'){
  if(!i.appPermissions?.has(P.ManageChannels)||!i.appPermissions?.has(P.ManageRoles))return reply(i,'NexGuard a besoin des permissions Gérer les salons et Gérer les rôles.');
  await i.deferReply(E);
  if(o.getBoolean('actif')){
   if(p.locked?.length)return reply(i,'Le serveur est déjà verrouillé. Utilise `/protection verrouillage actif:false` pour rouvrir.');
   const {n,failed}=await lockGuild(i.guild,`par ${i.user.tag}`);
   return reply(i,`🔒 ${n} salon(s) verrouillé(s)${failed?`, ${failed} impossible(s)`:''}. Rouvre avec \`/protection verrouillage actif:false\`.`);
  }
  const {n,failed}=await unlockGuild(i.guild,`par ${i.user.tag}`);
  return reply(i,`🔓 ${n} salon(s) rouvert(s)${failed?`, ${failed} impossible(s)`:''}.`);
 }
 return reply(i,`🛡️ **Protection**\nComptes récents : ${p.minAccountDays?`< ${p.minAccountDays} j → ${p.newAccountAction}`:'désactivé'}\nInvitations : ${p.blockInvites?'bloquées':'autorisées'}\nMentions max : ${p.maxMentions||'illimité'}\nVerrouillage : ${p.locked?.length?`actif (${p.locked.length} salons)${p.raidAutoUntil?` — mode raid jusqu’à ${ts(p.raidAutoUntil)}`:''}`:'non'}\nAnti-nuke : ${p.antinuke?.on?`activé (seuil ${p.antinuke.threshold||3}, ${p.antinuke.whitelist?.length||0} exempté(s))`:'désactivé'}\nMode raid automatique : ${p.raidAuto?.on?`${p.raidAuto.joins} arrivées en ${p.raidAuto.seconds} s`:'désactivé'}`);
}

/** Protections sur les messages. Retourne true si le message a été supprimé. */
export async function checkProtection(m){
 if(!m.guild||m.author.bot||!m.member)return false;
 const g=getGuild(m.guild.id),p=g.protection;if(!p||isMod(m.member,m.guild))return false;
 if(g.config?.staffRole&&m.member.roles.cache.has(g.config.staffRole))return false;
 let reason=null,timeout=false;
 if(p.blockInvites&&INVITE.test(m.content||''))reason='Invitation Discord non autorisée';
 else if(p.maxMentions){const count=m.mentions.users.size+m.mentions.roles.size+(m.mentions.everyone?5:0);if(count>p.maxMentions){reason=`Mentions de masse (${count})`;timeout=true;}}
 if(!reason)return false;
 try{await m.delete();}catch{return false;}
 if(timeout)await m.member.timeout(600000,'Protection NexGuard : mentions de masse').catch(()=>{});
 const c=addCase(m.guild.id,{type:timeout?'timeout':'suppression',user:m.author.id,mod:'NexGuard',reason});
 await m.author.send(`🛡️ NexGuard (${m.guild.name}) : message supprimé — ${reason}.`).catch(()=>{});
 await modLog(m.guild,`🛡️ Cas #${c.id} — ${reason} : <@${m.author.id}> dans <#${m.channelId}>${timeout?' (exclu 10 min)':''}.`);
 return true;
}
export async function onJoinProtection(member){
 const g=getGuild(member.guild.id),p=g.protection;if(!p?.minAccountDays||member.user.bot)return;
 const age=Date.now()-member.user.createdTimestamp;if(age>=p.minAccountDays*86400e3)return;
 const days=(age/86400e3).toFixed(1);let done='alerte';
 if(p.newAccountAction==='timeout'&&member.moderatable){await member.timeout(86400e3,'Compte trop récent').catch(()=>{});done='exclu 24 h';}
 if(p.newAccountAction==='expulser'&&member.kickable){await member.send(`Ton compte Discord est trop récent pour rejoindre **${member.guild.name}** (minimum ${p.minAccountDays} jour(s)).`).catch(()=>{});await member.kick('Compte trop récent').catch(()=>{});done='expulsé';}
 if(done!=='alerte')addCase(member.guild.id,{type:done==='expulsé'?'kick':'timeout',user:member.id,mod:'NexGuard',reason:`Compte récent (${days} j)`});
 await modLog(member.guild,`🆕 Compte récent : ${member.user.tag} (${days} jour(s)) — ${done}.`);
}

async function boutique(i,g,o,sub){
 g.shop??={};
 if(sub==='liste'){const items=Object.entries(g.shop).sort((a,b)=>a[1]-b[1]);return reply(i,`🛒 **Boutique de rôles**\n${items.map(([id,prix])=>`<@&${id}> — ${fmt(prix)} pièces`).join('\n')||'Aucun rôle en vente. Le staff peut en ajouter avec /boutique ajouter.'}\nTon solde : ${fmt(coinUser(g,i.user.id).coins)} pièces`);}
 const role=o.getRole('role');
 if(sub==='ajouter'||sub==='retirer'){
  if(!i.memberPermissions?.has(P.ManageRoles))return reply(i,'Permission Gérer les rôles requise.');
  if(sub==='retirer'){delete g.shop[role.id];save();return reply(i,`✅ ${role} retiré de la boutique.`);}
  const me=i.guild.members.me;
  if(role.id===i.guild.id||role.managed||role.permissions.has(P.Administrator)||role.permissions.has(P.ManageGuild)||role.permissions.has(P.BanMembers))return reply(i,'Ce rôle ne peut pas être vendu (rôle géré, @everyone ou rôle avec des permissions de modération).');
  if(me.roles.highest.comparePositionTo(role)<=0)return reply(i,'Place le rôle de NexGuard au-dessus de ce rôle pour pouvoir le vendre.');
  g.shop[role.id]=o.getInteger('prix');save();return reply(i,`✅ ${role} en vente pour ${fmt(g.shop[role.id])} pièces.`);
 }
 const prix=g.shop[role.id];if(!prix)return reply(i,'Ce rôle n’est pas en vente. Voir /boutique liste.');
 if(i.member.roles.cache.has(role.id))return reply(i,'Tu as déjà ce rôle.');
 const u=coinUser(g,i.user.id);if(u.coins<prix)return reply(i,`Solde insuffisant : ${fmt(u.coins)} / ${fmt(prix)} pièces.`);
 try{await i.member.roles.add(role,'Achat boutique NexGuard');}catch{return reply(i,'Impossible de donner ce rôle : vérifie la position du rôle de NexGuard.');}
 u.coins-=prix;save();return reply(i,`✅ Tu as acheté ${role} pour ${fmt(prix)} pièces. Solde : ${fmt(u.coins)}.`);
}

export function onQuestMessage(m){
 if(!m.guild||m.author.bot)return;const g=getGuild(m.guild.id);g.quests??={};
 const q=g.quests[m.author.id]??={day:dayKey(),msgs:0,claimed:false,streak:0,lastClaim:null};
 const d=dayKey();if(q.day!==d){q.day=d;q.msgs=0;q.claimed=false;}
 if(q.msgs<1000)q.msgs++;save();
}
async function quete(i,g,sub){
 g.quests??={};const d=dayKey();const q=g.quests[i.user.id]??={day:d,msgs:0,claimed:false,streak:0,lastClaim:null};
 if(q.day!==d){q.day=d;q.msgs=0;q.claimed=false;}
 const quest=dailyQuest(i.user.id,d);
 if(sub==='classement'){const top=Object.entries(g.quests).filter(([,x])=>x.streak).sort((a,b)=>b[1].streak-a[1].streak).slice(0,10);return reply(i,`🔥 **Meilleures séries**\n${top.map(([id,x],n)=>`${n+1}. <@${id}> — ${x.streak} jour(s)`).join('\n')||'Personne n’a encore de série.'}`);}
 if(sub==='voir')return reply(i,`📜 **Quête du jour** : envoie ${quest.target} messages sur le serveur.\nProgression : ${Math.min(q.msgs,quest.target)}/${quest.target}${q.claimed?' ✅ récompense récupérée':''}\nRécompense : ${quest.coins} pièces + ${quest.xp} XP\nSérie actuelle : ${q.streak} jour(s)`);
 if(q.claimed)return reply(i,'Tu as déjà récupéré la récompense du jour. Reviens demain !');
 if(q.msgs<quest.target)return reply(i,`Encore ${quest.target-q.msgs} message(s) pour terminer la quête.`);
 const yesterday=dayKey(Date.now()-86400e3);q.streak=q.lastClaim===yesterday?q.streak+1:1;q.lastClaim=d;q.claimed=true;
 const bonus=Math.min(q.streak-1,10)*10;const u=coinUser(g,i.user.id);u.coins+=quest.coins+bonus;g.xp??={};g.xp[i.user.id]=(g.xp[i.user.id]||0)+quest.xp;save();
 return reply(i,`🎉 Quête terminée : +${quest.coins+bonus} pièces${bonus?` (dont ${bonus} de bonus de série)`:''} et +${quest.xp} XP. Série : ${q.streak} jour(s).`);
}

async function casino(i,g,o,sub){
 if(g.features?.economy===false||g.modules?.economie===false)return reply(i,'⛔ L’économie est désactivée sur ce serveur.');
 const u=coinUser(g,i.user.id);
 if(sub==='solde')return reply(i,`💰 Solde : ${fmt(u.coins)} pièces.`);
 const k=i.guildId+':'+i.user.id,last=casinoCooldown.get(k)||0;if(Date.now()-last<5000)return reply(i,'Attends quelques secondes entre deux parties.');
 if(g.config?.casinoOff)return reply(i,'⛔ Le casino est désactivé sur ce serveur.');
 const mise=o.getInteger('mise');if(g.config?.casinoMaxBet&&mise>g.config.casinoMaxBet)return reply(i,`La mise maximale sur ce serveur est de ${fmt(g.config.casinoMaxBet)} pièces.`);if(u.coins<mise)return reply(i,`Solde insuffisant : ${fmt(u.coins)} pièces.`);
 casinoCooldown.set(k,Date.now());if(casinoCooldown.size>5000)casinoCooldown.clear();
 let gain=0,text='';
 if(sub==='pileface'){const r=Math.random()<.5?'pile':'face';gain=r===o.getString('choix')?mise*2:0;text=`🪙 ${r.toUpperCase()} !`;}
 else if(sub==='des'){const a=1+Math.floor(Math.random()*6),b=1+Math.floor(Math.random()*6);gain=a>b?mise*2:a===b?mise:0;text=`🎲 Toi : ${a} — NexGuard : ${b}.`;}
 else {const reels=[0,0,0].map(()=>SLOTS[Math.floor(Math.random()*SLOTS.length)]);gain=slotPayout(reels,mise);text=`🎰 | ${reels.join(' | ')} |`;}
 u.coins+=gain-mise;save();
 return reply(i,`${text}\n${gain>mise?`Gagné : +${fmt(gain-mise)} pièces !`:gain===mise?'Égalité : mise rendue.':`Perdu : -${fmt(mise)} pièces.`}\nSolde : ${fmt(u.coins)}.`);
}

// ---------- Transcriptions de tickets ----------
export async function ticketTranscript(channel,limit=500){
 const all=[];let before;
 while(all.length<limit){const batch=await channel.messages.fetch({limit:100,...(before?{before}:{})}).catch(()=>null);if(!batch?.size)break;all.push(...batch.values());before=batch.last().id;if(batch.size<100)break;}
 all.reverse();
 const lines=all.map(m=>`[${new Date(m.createdTimestamp).toLocaleString('fr-FR',{timeZone:'Europe/Brussels'})}] ${m.author?.tag||'inconnu'} : ${m.content||''}${m.embeds.length?' [embed]':''}${m.attachments.size?' '+[...m.attachments.values()].map(a=>a.url).join(' '):''}`);
 return `Transcription du ticket #${channel.name} — ${channel.guild.name}\n${all.length} message(s)\n\n${lines.join('\n')}`;
}
export async function archiveTicket(channel,ticket,by){
 const g=getGuild(channel.guild.id),id=g.config.ticketLogs||g.config.journaux?.channel||g.config.logs;
 const dmWanted=Boolean(by&&ticket?.owner&&g.config.ticketDmTranscript!==false);
 if(!id&&!dmWanted)return false;
 const text=await ticketTranscript(channel).catch(()=>null);if(!text)return false;
 const file=()=>new AttachmentBuilder(Buffer.from(text,'utf8'),{name:`ticket-${channel.name}.txt`});
 let ok=false;
 const dest=id?await channel.guild.channels.fetch(id).catch(()=>null):null;
 if(dest?.isTextBased?.()){await dest.send({content:`🗂️ Transcription de **#${channel.name}**${ticket?.owner?` (ouvert par <@${ticket.owner}>)`:''}${by?` — supprimé par <@${by}>`:''}`,files:[file()],allowedMentions:{parse:[]}}).catch(()=>{});ok=true;}
 // V31.5 : copie de la conversation envoyée en privé au membre lors de la suppression du ticket.
 if(dmWanted){const u=await channel.client?.users?.fetch?.(ticket.owner).catch(()=>null);await u?.send?.({content:`🗂️ Ton ticket **#${channel.name}** sur **${channel.guild.name}** est fermé. Voici une copie de la conversation.`,files:[file()]}).catch(()=>{});}
 return ok;
}

// ---------- Journaux d'événements ----------
export async function logMessageDelete(m){
 if(!m.guild||m.author?.bot||m.partial)return;
 await sendLog(m.guild,'messages',{embeds:[new EmbedBuilder().setColor(0xe74c3c).setTitle('🗑️ Message supprimé').setDescription(`**Auteur :** <@${m.author.id}>\n**Salon :** <#${m.channelId}>\n\n${(m.content||'*(sans texte)*').slice(0,3500)}`).setTimestamp()]});
}
export async function logMessageUpdate(a,b){
 if(!b.guild||b.author?.bot||a.partial||a.content===b.content)return;
 await sendLog(b.guild,'messages',{embeds:[new EmbedBuilder().setColor(0xf1c40f).setTitle('✏️ Message modifié').setDescription(`**Auteur :** <@${b.author.id}> • [Aller au message](${b.url})\n\n**Avant :** ${(a.content||'—').slice(0,1500)}\n**Après :** ${(b.content||'—').slice(0,1500)}`).setTimestamp()]});
}
export async function logMemberJoin(m){await sendLog(m.guild,'membres',`📥 ${m.user.tag} (<@${m.id}>) a rejoint — compte créé ${ts(m.user.createdTimestamp)}. Membres : ${fmt(m.guild.memberCount)}`);}
export async function logMemberLeave(m){await sendLog(m.guild,'membres',`📤 ${m.user?.tag||m.id} a quitté le serveur. Membres : ${fmt(m.guild.memberCount)}`);}
export async function logMemberUpdate(a,b){
 if(a.partial)return;const added=b.roles.cache.filter(r=>!a.roles.cache.has(r.id)),removed=a.roles.cache.filter(r=>!b.roles.cache.has(r.id));
 if(!added.size&&!removed.size)return;
 await sendLog(b.guild,'roles',`🎭 ${b.user.tag} : ${added.size?`+ ${added.map(r=>r.name).join(', ')}`:''}${added.size&&removed.size?' • ':''}${removed.size?`− ${removed.map(r=>r.name).join(', ')}`:''}`);
}
