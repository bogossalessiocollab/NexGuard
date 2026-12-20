// NexGuard V30 — Sécurité+ : anti-nuke, mode raid automatique, vérification par bouton, sauvegardes.
import {SlashCommandBuilder,PermissionFlagsBits as P,ChannelType,AuditLogEvent,ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {addCase,lockGuild,unlockGuild} from './v21.js';

const E={flags:MessageFlags.Ephemeral};
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
const row=(...c)=>new ActionRowBuilder().addComponents(...c);

// ---------- Anti-nuke ----------
export const NUKE_ACTIONS=new Set([AuditLogEvent.ChannelDelete,AuditLogEvent.RoleDelete,AuditLogEvent.MemberBanAdd,AuditLogEvent.MemberKick,AuditLogEvent.WebhookCreate]);
export const DANGEROUS=[P.Administrator,P.ManageGuild,P.ManageChannels,P.ManageRoles,P.BanMembers,P.KickMembers,P.ManageWebhooks];
const recent=new Map();// guild:user → [timestamps]
/** Compte les actions d'un membre dans une fenêtre glissante. Retourne le nombre après ajout. */
export function trackAction(key,now=Date.now(),windowMs=60000,store=recent){const l=(store.get(key)||[]).filter(t=>now-t<windowMs);l.push(now);store.set(key,l);if(store.size>5000)store.clear();return l.length;}
export async function onAuditLogEntry(entry,guild){
 if(!NUKE_ACTIONS.has(entry.action)||!entry.executorId)return;
 const s=getGuild(guild.id),a=s.protection?.antinuke;if(!a?.on)return;
 const uid=entry.executorId;if(uid===guild.ownerId||uid===guild.client.user.id||a.whitelist?.includes(uid))return;
 const n=trackAction(`${guild.id}:${uid}`);if(n<(a.threshold||3))return;
 const k=`${guild.id}:${uid}:punished`;if(recent.has(k)&&Date.now()-recent.get(k)[0]<600000)return;recent.set(k,[Date.now()]);
 const m=await guild.members.fetch(uid).catch(()=>null);let removed=0,timed=false;
 if(m){
  const bad=m.roles.cache.filter(r=>r.id!==guild.id&&r.editable&&r.permissions.any(DANGEROUS));
  if(bad.size){await m.roles.remove(bad,'Anti-nuke NexGuard').then(()=>{removed=bad.size;}).catch(()=>{});}
  if(m.moderatable)timed=await m.timeout(3600000,'Anti-nuke NexGuard').then(()=>true).catch(()=>false);
 }
 const c=addCase(guild.id,{type:'antinuke',user:uid,mod:'NexGuard',reason:`${n} actions destructrices en moins d’une minute`});
 const text=`🛡️ **Anti-nuke** (cas #${c.id}) : <@${uid}> a fait ${n} actions destructrices en moins d’une minute (suppressions, bannissements ou expulsions). ${removed?`${removed} rôle(s) dangereux retiré(s)`:'Aucun rôle n’a pu être retiré (rôle plus haut que NexGuard ?)'}${timed?', exclu 1 h':''}.`;
 const logId=s.config?.journaux?.channel||s.config?.logs;if(logId){const ch=await guild.channels.fetch(logId).catch(()=>null);await ch?.send?.({content:text,allowedMentions:{parse:[]}}).catch(()=>{});}
 const owner=await guild.fetchOwner().catch(()=>null);await owner?.send(`${text}\nServeur : **${guild.name}**. Vérifie le journal d’audit du serveur.`).catch(()=>{});
}

// ---------- Mode raid automatique ----------
const joins=new Map();
export async function onJoinRaid(member){
 const g=member.guild,p=getGuild(g.id).protection,r=p?.raidAuto;if(!r?.on||member.user.bot)return;
 const n=trackAction(`raid:${g.id}`,Date.now(),(r.seconds||15)*1000,joins);if(n<(r.joins||8)||p.locked?.length)return;
 const {n:locked}=await lockGuild(g,'automatique (mode raid)');p.raidAutoUntil=Date.now()+15*60000;save();
 const s=getGuild(g.id);const logId=s.config?.journaux?.channel||s.config?.logs;const staff=s.config?.staffRole;
 const msg=`🚨 **Mode raid activé** : ${n} arrivées en ${r.seconds||15} secondes. ${locked} salon(s) verrouillé(s) jusqu’à ${ts(p.raidAutoUntil,'t')}. Rouvre plus tôt avec \`/protection verrouillage actif:false\`.`;
 if(logId){const ch=await g.channels.fetch(logId).catch(()=>null);await ch?.send?.({content:`${staff?`<@&${staff}> `:''}${msg}`,allowedMentions:{roles:staff?[staff]:[]}}).catch(()=>{});}
 const owner=await g.fetchOwner().catch(()=>null);await owner?.send(`${msg}\nServeur : **${g.name}**.`).catch(()=>{});
}
export async function scanRaidAuto(client){
 for(const guild of client.guilds.cache.values()){const p=getGuild(guild.id).protection;if(p?.raidAutoUntil&&Date.now()>p.raidAutoUntil)await unlockGuild(guild,'automatique (fin du mode raid)');}
}

// ---------- Vérification par bouton ----------
const challenges=new Map();
export function makeChallenge(rand=Math.random){const a=1+Math.floor(rand()*9),b=1+Math.floor(rand()*9);return {a,b,answer:a+b};}

// ---------- Sauvegardes ----------
const PERM_TYPES=new Set([ChannelType.GuildText,ChannelType.GuildVoice,ChannelType.GuildCategory,ChannelType.GuildAnnouncement,ChannelType.GuildStageVoice,ChannelType.GuildForum]);
export function snapshotGuild(guild){
 const everyone=guild.roles.everyone;const roleName=id=>id===everyone.id?'@everyone':guild.roles.cache.get(id)?.name;
 const roles=[...guild.roles.cache.values()].filter(r=>r.id!==everyone.id&&!r.managed).sort((a,b)=>a.position-b.position).slice(0,250)
  .map(r=>({name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:r.permissions.bitfield.toString()}));
 const channels=[...guild.channels.cache.values()].filter(c=>PERM_TYPES.has(c.type)).sort((a,b)=>(a.type===ChannelType.GuildCategory?0:1)-(b.type===ChannelType.GuildCategory?0:1)||a.rawPosition-b.rawPosition).slice(0,500)
  .map(c=>({name:c.name,type:c.type,parent:c.parent?.name||null,topic:c.topic||null,nsfw:Boolean(c.nsfw),rateLimit:c.rateLimitPerUser||0,
   overwrites:[...c.permissionOverwrites.cache.values()].filter(o=>o.type===0&&roleName(o.id)).map(o=>({role:roleName(o.id),allow:o.allow.bitfield.toString(),deny:o.deny.bitfield.toString()}))}));
 return {everyone:everyone.permissions.bitfield.toString(),roles,channels};
}
/** Ce qui manque sur le serveur par rapport à la sauvegarde (rien n'est supprimé ni modifié). */
export function restorePlan(backup,existing){
 const roleNames=new Set(existing.roles),chanKeys=new Set(existing.channels.map(c=>`${c.type}:${c.name}`));
 return {roles:backup.roles.filter(r=>!roleNames.has(r.name)),channels:backup.channels.filter(c=>!chanKeys.has(`${c.type}:${c.name}`))};
}

export const securityJSON=[
 new SlashCommandBuilder().setName('verification').setDescription('Vérification des nouveaux membres par bouton').setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand(s=>s.setName('configurer').setDescription('Publier le bouton de vérification').addChannelOption(o=>o.setName('salon').setDescription('Salon visible par les nouveaux').addChannelTypes(ChannelType.GuildText).setRequired(true)).addRoleOption(o=>o.setName('role').setDescription('Rôle donné après vérification').setRequired(true)).addStringOption(o=>o.setName('message').setDescription('Texte du panneau').setMaxLength(1000)))
  .addSubcommand(s=>s.setName('statut').setDescription('Voir la configuration'))
  .addSubcommand(s=>s.setName('desactiver').setDescription('Désactiver la vérification'))
  .toJSON(),
 new SlashCommandBuilder().setName('structure').setDescription('Sauvegarder et restaurer les rôles et salons du serveur').setDefaultMemberPermissions(P.Administrator)
  .addSubcommand(s=>s.setName('creer').setDescription('Créer une sauvegarde (3 maximum)').addStringOption(o=>o.setName('nom').setDescription('Nom de la sauvegarde').setMaxLength(50)))
  .addSubcommand(s=>s.setName('liste').setDescription('Voir les sauvegardes'))
  .addSubcommand(s=>s.setName('restaurer').setDescription('Recréer les rôles et salons manquants (rien n’est supprimé)').addIntegerOption(o=>o.setName('numero').setDescription('Numéro de la sauvegarde').setRequired(true).setMinValue(1).setMaxValue(3)))
  .addSubcommand(s=>s.setName('supprimer').setDescription('Supprimer une sauvegarde').addIntegerOption(o=>o.setName('numero').setDescription('Numéro').setRequired(true).setMinValue(1).setMaxValue(3)))
  .toJSON(),
];

export async function handleSecurity(i){
 // Bouton et formulaire de vérification
 if((i.isButton?.()&&i.customId==='vf:start')||(i.isModalSubmit?.()&&i.customId==='vf:answer'))return verify(i);
 if(!i.isChatInputCommand?.()||!['verification','structure'].includes(i.commandName))return false;
 const s=getGuild(i.guildId),sub=i.options.getSubcommand();s.config??={};
 if(i.commandName==='verification'){
  if(sub==='configurer'){
   const c=i.options.getChannel('salon'),r=i.options.getRole('role');const me=i.guild.members.me;
   if(r.managed||r.id===i.guild.id||me.roles.highest.comparePositionTo(r)<=0){await i.reply({content:'Choisis un rôle normal placé **sous** le rôle de NexGuard.',...E});return true;}
   if(r.permissions.any(DANGEROUS)){await i.reply({content:'Ce rôle a des permissions de modération : choisis un rôle « Membre » simple.',...E});return true;}
   s.config.verification={channel:c.id,role:r.id};save();
   const emb=new EmbedBuilder().setColor(0x57f287).setTitle('✅ Vérification').setDescription(i.options.getString('message')||`Bienvenue sur **${i.guild.name}** !\nClique sur le bouton et réponds à une petite question pour accéder au serveur.`);
   const ok=await c.send({embeds:[emb],components:[row(new ButtonBuilder().setCustomId('vf:start').setLabel('Je ne suis pas un robot').setEmoji('✅').setStyle(ButtonStyle.Success))]}).then(()=>true).catch(()=>false);
   await i.reply({content:ok?`✅ Panneau publié dans ${c}. Les membres vérifiés reçoivent ${r}.\n💡 Pour que la vérification soit utile, retire à @everyone l’accès aux autres salons et donne-le à ${r}.`:'Impossible d’écrire dans ce salon.',allowedMentions:{parse:[]},...E});return true;
  }
  if(sub==='desactiver'){delete s.config.verification;save();await i.reply({content:'✅ Vérification désactivée (le bouton déjà publié ne fera plus rien).',...E});return true;}
  const v=s.config.verification;await i.reply({content:v?`✅ Vérification active dans <#${v.channel}> → rôle <@&${v.role}>. Membres vérifiés : ${s.verifiedCount||0}.`:'Vérification désactivée. Configure-la avec /verification configurer.',allowedMentions:{parse:[]},...E});return true;
 }
 // Sauvegardes
 s.backups??=[];
 if(sub==='liste'){await i.reply({content:`💾 **Sauvegardes** (${s.backups.length}/3)\n${s.backups.map((b,n)=>`**${n+1}.** ${b.name} — ${ts(b.at)} • ${b.data.roles.length} rôles • ${b.data.channels.length} salons`).join('\n')||'Aucune. Crée-en une avec /structure creer.'}`,...E});return true;}
 if(sub==='supprimer'){const n=i.options.getInteger('numero');if(!s.backups[n-1]){await i.reply({content:'Sauvegarde introuvable.',...E});return true;}s.backups.splice(n-1,1);save();await i.reply({content:'🗑️ Sauvegarde supprimée.',...E});return true;}
 if(sub==='creer'){
  if(s.backups.length>=3){await i.reply({content:'Maximum 3 sauvegardes : supprime-en une avec /structure supprimer.',...E});return true;}
  await i.deferReply(E);await i.guild.channels.fetch().catch(()=>{});await i.guild.roles.fetch().catch(()=>{});
  const data=snapshotGuild(i.guild);const size=JSON.stringify(data).length;if(size>400000){await i.editReply('Serveur trop grand pour une sauvegarde complète.');return true;}
  s.backups.push({name:i.options.getString('nom')||`Sauvegarde du ${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})}`,at:Date.now(),by:i.user.id,data});save();
  await i.editReply(`💾 Sauvegarde **${s.backups.length}** créée : ${data.roles.length} rôles et ${data.channels.length} salons (avec leurs permissions).`);return true;
 }
 if(sub==='restaurer'){
  const b=s.backups[i.options.getInteger('numero')-1];if(!b){await i.reply({content:'Sauvegarde introuvable.',...E});return true;}
  if(!i.appPermissions?.has([P.ManageRoles,P.ManageChannels])){await i.reply({content:'NexGuard a besoin des permissions Gérer les rôles et Gérer les salons.',...E});return true;}
  await i.deferReply(E);await i.guild.channels.fetch().catch(()=>{});await i.guild.roles.fetch().catch(()=>{});
  const plan=restorePlan(b.data,{roles:[...i.guild.roles.cache.values()].map(r=>r.name),channels:[...i.guild.channels.cache.values()].map(c=>({type:c.type,name:c.name}))});
  let roles=0,chans=0,failed=0;const myPerms=i.guild.members.me.permissions;
  for(const r of plan.roles){const perms=BigInt(r.permissions)&myPerms.bitfield;await i.guild.roles.create({name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:perms,reason:`Restauration NexGuard par ${i.user.tag}`}).then(()=>roles++).catch(()=>failed++);}
  const byName=n=>n==='@everyone'?i.guild.roles.everyone:i.guild.roles.cache.find(r=>r.name===n);
  for(const c of plan.channels){
   const parent=c.parent?i.guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&x.name===c.parent):null;
   const permissionOverwrites=c.overwrites.map(o=>({id:byName(o.role)?.id,allow:BigInt(o.allow),deny:BigInt(o.deny)})).filter(o=>o.id);
   await i.guild.channels.create({name:c.name,type:c.type,parent:parent?.id,topic:c.topic||undefined,nsfw:c.nsfw,rateLimitPerUser:c.rateLimit||undefined,permissionOverwrites,reason:`Restauration NexGuard par ${i.user.tag}`}).then(()=>chans++).catch(()=>failed++);
  }
  await i.editReply(`♻️ Restauration terminée : ${roles} rôle(s) et ${chans} salon(s) recréé(s)${failed?`, ${failed} échec(s)`:''}. Rien n’a été supprimé ni modifié.${!plan.roles.length&&!plan.channels.length?' (Il ne manquait rien.)':''}`);return true;
 }
 return false;
}

async function verify(i){
 const s=getGuild(i.guildId),v=s.config?.verification;
 if(!v){await i.reply({content:'La vérification n’est pas active sur ce serveur.',...E});return true;}
 if(i.member.roles.cache.has(v.role)){await i.reply({content:'✅ Tu es déjà vérifié !',...E});return true;}
 if(i.isButton()){const c=makeChallenge();challenges.set(`${i.guildId}:${i.user.id}`,{answer:c.answer,exp:Date.now()+300000});if(challenges.size>5000)challenges.clear();
  await i.showModal(new ModalBuilder().setCustomId('vf:answer').setTitle('Vérification').addComponents(row(new TextInputBuilder().setCustomId('answer').setLabel(`Combien font ${c.a} + ${c.b} ?`).setStyle(TextInputStyle.Short).setMaxLength(3).setRequired(true))));return true;}
 const k=`${i.guildId}:${i.user.id}`,c=challenges.get(k);challenges.delete(k);
 if(!c||c.exp<Date.now()){await i.reply({content:'⏱️ Temps écoulé : clique de nouveau sur le bouton.',...E});return true;}
 if(Number(i.fields.getTextInputValue('answer').trim())!==c.answer){await i.reply({content:'❌ Mauvaise réponse : clique de nouveau sur le bouton pour réessayer.',...E});return true;}
 const ok=await i.member.roles.add(v.role,'Vérification NexGuard').then(()=>true).catch(()=>false);
 if(ok){s.verifiedCount=(s.verifiedCount||0)+1;save();}
 await i.reply({content:ok?'🎉 Vérification réussie, bienvenue !':'Je n’ai pas pu te donner le rôle : préviens le staff (le rôle doit être sous celui de NexGuard).',...E});return true;
}
