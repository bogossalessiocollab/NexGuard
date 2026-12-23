// V38 — Niveaux+ : XP vocal et récompenses de palier.
// - XP vocal : chaque minute passée à discuter en vocal rapporte de l'XP (réglable), avec un plafond par jour.
//   Anti-abus : il faut être au moins N humains (2 par défaut) dans le salon, ni muet ni sourd ;
//   le salon AFK et les salons sans XP ne comptent pas.
// - Salons sans XP : ni les messages ni le vocal n'y rapportent d'XP (salon de bots, spam…).
// - Paliers : à chaque niveau choisi, NexGuard offre des pièces et/ou un rôle (les rôles réutilisent
//   les « rôles de niveau » déjà réglés avec /niveaux role). Une récompense n'est jamais versée deux fois.
// - Annonce de passage de niveau : là où le membre parlait, dans un salon choisi, ou pas d'annonce.
// Réglage : /config panneau → Économie & jeux → « Niveaux+ ». Identifiants : ngxp:
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,RoleSelectMenuBuilder,StringSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {boostOf} from './exclusive.js';

export const PREFIX='ngxp:';
export const DEFAULTS={voice:true,voiceXp:3,voiceCap:180,minHumans:2,announce:'ici',announceChannel:null};
export const MAX_TIERS=25;
export const MAX_LEVEL=200;
export const MAX_XP=1000000000;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const fmt=n=>Math.floor(Number(n)||0).toLocaleString('fr-FR');
export const isXpId=id=>typeof id==='string'&&id.startsWith(PREFIX);
export const level=xp=>Math.floor(Math.sqrt((Number(xp)||0)/100));
export const xpFor=lv=>lv*lv*100;
export const dayKey=(now=Date.now())=>new Date(now).toLocaleDateString('fr-CA',{timeZone:'Europe/Brussels'});
const clampInt=(v,min,max)=>{const t=String(v??'').trim();if(!/^-?\d+$/.test(t))return null;const n=Number(t);return n<min||n>max?null:n;};

// ---------- Réglages et données ----------
export function settings(s){
 const l=(s.levelsPlus&&typeof s.levelsPlus==='object')?s.levelsPlus:(s.levelsPlus={});
 for(const [k,v] of Object.entries(DEFAULTS))l[k]??=v;
 if(!['ici','salon','off'].includes(l.announce))l.announce='ici';
 if(!Array.isArray(l.noXp))l.noXp=[];
 if(!l.rewards||typeof l.rewards!=='object')l.rewards={};
 if(!l.users||typeof l.users!=='object')l.users={};
 l.stats??={};l.stats.voiceMinutes??=0;l.stats.voiceXp??=0;l.stats.coins??=0;l.stats.levelUps??=0;
 return l;
}
export function userData(l,id){
 const u=l.users[id]??={};
 u.voiceMin=Math.max(0,Number(u.voiceMin)||0);u.voiceToday=Math.max(0,Number(u.voiceToday)||0);
 return u;
}
export const modulesOn=s=>s.modules?.niveaux!==false;
const economyOn=s=>s.features?.economy!==false&&s.modules?.economie!==false;

/** Ce salon (ou sa catégorie / son salon parent pour un fil) est-il « sans XP » ? */
export function noXpHere(s,channel){
 const l=s.levelsPlus;if(!l||!Array.isArray(l.noXp)||!l.noXp.length||!channel)return false;
 const ids=[channel.id,channel.parentId,channel.parent?.parentId].filter(Boolean);
 return ids.some(x=>l.noXp.includes(x));
}

/** Liste des paliers : union des pièces (Niveaux+) et des rôles de niveau (/niveaux role). */
export function tiers(s){
 const l=settings(s);const roles=s.levelRoles||{};
 const levels=[...new Set([...Object.keys(l.rewards),...Object.keys(roles)].map(Number))].filter(n=>Number.isInteger(n)&&n>0).sort((a,b)=>a-b);
 return levels.map(n=>({level:n,coins:Math.max(0,Number(l.rewards[n])||0),role:roles[n]||null}));
}
export function tierText(t){
 const parts=[];if(t.coins)parts.push(`${fmt(t.coins)} pièces`);if(t.role)parts.push(`<@&${t.role}>`);
 return `**Niveau ${t.level}** → ${parts.join(' + ')||'rien'}`;
}

// ---------- Gain d'XP et passage de niveau ----------
/**
 * Ajoute de l'XP à un membre et verse les récompenses des nouveaux paliers atteints.
 * Renvoie {before,after,levels:[niveaux nouvellement atteints],coins,roles}.
 * Une récompense n'est jamais versée deux fois (niveau le plus haut déjà récompensé mémorisé).
 */
export async function addXp(member,s,amount,channel=null){
 const id=member?.id||member?.user?.id;if(!id)return null;
 s.xp??={};const l=settings(s);const u=userData(l,id);
 const beforeXp=Math.max(0,Number(s.xp[id])||0);
 const before=level(beforeXp);
 s.xp[id]=Math.min(MAX_XP,beforeXp+Math.max(0,Math.floor(Number(amount)||0)));
 const after=level(s.xp[id]);
 // Première fois : on part du niveau actuel (pas de rattrapage massif des anciens niveaux).
 const reached=Number.isInteger(u.reached)?u.reached:before;
 const res={before,after,levels:[],coins:0,roles:[]};
 if(after<=reached){u.reached=reached;save();return res;}
 for(let n=reached+1;n<=after;n++)res.levels.push(n);
 u.reached=after;
 if(!modulesOn(s)){save();return res;}
 const list=tiers(s).filter(t=>res.levels.includes(t.level));
 const coins=list.reduce((a,t)=>a+t.coins,0)*boostOf(member.guild?.id,s);
 if(coins&&economyOn(s)){
  s.v4??={};s.v4.users??={};const acc=s.v4.users[id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};
  acc.coins=Math.max(0,Math.floor(Number(acc.coins)||0))+coins;res.coins=coins;l.stats.coins+=coins;
 }
 l.stats.levelUps+=res.levels.length;
 save();
 for(const t of list){if(!t.role)continue;const ok=await giveRole(member,t.role);if(ok)res.roles.push(t.role);}
 await announce(member,s,res,channel);
 return res;
}
async function giveRole(member,roleId){
 const guild=member.guild;const role=guild?.roles?.cache?.get?.(roleId);const me=guild?.members?.me;
 if(!role||!me||member.roles?.cache?.has?.(roleId))return false;
 if(!me.permissions?.has?.(P.ManageRoles)||(me.roles?.highest?.position??0)<=role.position||role.managed)return false;
 try{await member.roles.add(role,'Palier de niveau NexGuard');return true;}catch{return false;}
}
export function levelUpText(id,res){
 const extra=[];if(res.coins)extra.push(`+${fmt(res.coins)} pièces`);if(res.roles.length)extra.push(res.roles.map(r=>`<@&${r}>`).join(', '));
 return `🎉 <@${id}> passe au **niveau ${res.after}** !${extra.length?` 🎁 ${extra.join(' · ')}`:''}`;
}
async function announce(member,s,res,channel){
 const l=settings(s);if(l.announce==='off'||!res.levels.length)return false;
 let target=channel;
 if(l.announce==='salon'){const g=member.guild;target=g?.channels?.cache?.get?.(l.announceChannel)||await g?.channels?.fetch?.(l.announceChannel).catch(()=>null);}
 if(!target?.send)return false;
 const me=member.guild?.members?.me;
 if(me&&typeof target.permissionsFor==='function'&&!target.permissionsFor(me)?.has?.([P.ViewChannel,P.SendMessages]))return false;
 try{await target.send({content:levelUpText(member.id,res),allowedMentions:{users:[member.id]}});return true;}catch{return false;}
}

// ---------- XP vocal (appelé chaque minute) ----------
/** Membre en vocal qui « discute vraiment » : humain, ni muet ni sourd, pas en audience de conférence. */
export function activeInVoice(state){
 const m=state?.member;if(!m||m.user?.bot)return false;
 return !state.selfDeaf&&!state.serverDeaf&&!state.selfMute&&!state.serverMute&&!state.suppress;
}
/** Calcule les gains d'une minute de vocal pour un serveur. Renvoie [{member,channel,xp}]. */
export function voiceGains(guild,s,now=Date.now()){
 const l=settings(s);if(!l.voice||!modulesOn(s))return [];
 const states=guild?.voiceStates?.cache;if(!states)return [];
 const by=new Map();
 for(const st of (typeof states.values==='function'?states.values():states)){
  if(!st?.channelId||st.channelId===guild.afkChannelId)continue;
  const channel=st.channel||guild.channels?.cache?.get?.(st.channelId);
  if(noXpHere(s,channel||{id:st.channelId}))continue;
  if(!activeInVoice(st))continue;
  if(!by.has(st.channelId))by.set(st.channelId,{channel,members:[]});
  by.get(st.channelId).members.push(st.member);
 }
 const day=dayKey(now);const out=[];
 for(const {channel,members} of by.values()){
  if(members.length<Math.max(1,l.minHumans))continue;
  for(const member of members){
   const u=userData(l,member.id);if(u.day!==day){u.day=day;u.voiceToday=0;}
   let xp=l.voiceXp*boostOf(guild.id,s);
   if(l.voiceCap>0)xp=Math.min(xp,Math.max(0,l.voiceCap*boostOf(guild.id,s)-u.voiceToday));
   u.voiceMin++;l.stats.voiceMinutes++;
   if(xp>0){u.voiceToday+=xp;l.stats.voiceXp+=xp;out.push({member,channel,xp});}
  }
 }
 return out;
}
const lastScan=new Map();
export async function scanVoiceXp(client,now=Date.now()){
 let total=0;
 for(const guild of client.guilds.cache.values()){
  if(now-(lastScan.get(guild.id)||0)<50000)continue;lastScan.set(guild.id,now);
  const s=getGuild(guild.id);if(!s.levelsPlus&&!guild.voiceStates?.cache?.size)continue;
  const gains=voiceGains(guild,s,now);
  for(const g of gains){try{await addXp(g.member,s,g.xp,g.channel);total++;}catch(e){console.error('XP vocal:',e?.message||e);}}
  if(gains.length)save();
 }
 return total;
}

// ---------- Lecture des réglages des fenêtres ----------
export function parseVoice(f){
 const rate=clampInt(f.rate,1,20);if(rate===null)return {error:'L’XP par minute doit être un nombre entier entre 1 et 20.'};
 const cap=clampInt(f.cap,0,5000);if(cap===null)return {error:'Le plafond par jour doit être un nombre entier entre 0 (sans limite) et 5000.'};
 const min=clampInt(f.min,1,5);if(min===null)return {error:'Le nombre minimum de membres doit être entre 1 et 5.'};
 return {voiceXp:rate,voiceCap:cap,minHumans:min};
}
export function parseTier(f){
 const n=clampInt(f.level,1,MAX_LEVEL);if(n===null)return {error:`Le niveau doit être un nombre entier entre 1 et ${MAX_LEVEL}.`};
 const raw=String(f.coins??'').trim();const c=raw===''?0:clampInt(raw,0,100000);
 if(c===null)return {error:'Les pièces doivent être un nombre entier entre 0 et 100 000.'};
 return {level:n,coins:c};
}

// ---------- Vues ----------
const on=v=>v?'🟢':'🔴';
const ANN={ici:'là où le membre parle',salon:'dans un salon choisi',off:'pas d’annonce'};
export function panelView(guild,s,notice=''){
 const l=settings(s);const list=tiers(s);
 const ann=l.announce==='salon'?(l.announceChannel?`dans <#${l.announceChannel}>`:'⚠️ salon pas encore choisi'):ANN[l.announce];
 const top=Object.entries(l.users).filter(([,u])=>u?.voiceMin>0).sort((a,b)=>b[1].voiceMin-a[1].voiceMin).slice(0,3);
 const partner=boostOf(guild?.id,s)>1;
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('⭐ Niveaux+ — XP vocal et récompenses').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   modulesOn(s)?'':'⚠️ Le module **Niveaux** est coupé : rien n’est donné tant qu’il n’est pas réactivé (bouton Niveaux de la page Économie & jeux).',
   `${on(l.voice)} **XP vocal** : ${l.voiceXp} XP par minute${partner?' (×2 partenaire)':''} · plafond ${l.voiceCap?`${fmt(l.voiceCap)} XP par jour`:'aucun'}`,
   `👥 Il faut être au moins **${l.minHumans}** dans le salon, ni muet ni sourd. Le salon AFK ne compte jamais.`,
   `💬 XP des messages : 10 XP par minute maximum (inchangé)`,
   `🚫 **Salons sans XP** : ${l.noXp.length?l.noXp.map(x=>`<#${x}>`).join(', '):'aucun'}`,
   `📣 **Annonce de niveau** : ${ann}`,
   '',`🎁 **Paliers** (${list.length}/${MAX_TIERS}) :`,
   ...(list.length?list.map(tierText):['Aucun palier. Ajoute le premier avec ➕ (ex. niveau 5 → 500 pièces + un rôle).']),
   l.pending?`\n👉 Choisis maintenant le **rôle du niveau ${l.pending}** dans le menu (ou laisse vide).`:'',
   '',`📊 ${fmt(l.stats.voiceMinutes)} minute(s) de vocal récompensée(s) · ${fmt(l.stats.voiceXp)} XP vocal · ${fmt(l.stats.levelUps)} niveau(x) passé(s) · ${fmt(l.stats.coins)} pièces offertes`,
   top.length?`🎙️ ${top.map(([id,u],k)=>`${['🥇','🥈','🥉'][k]} <@${id}> (${fmt(u.voiceMin)} min)`).join(' · ')}`:''].filter(x=>x!=='').join('\n').slice(0,4000));
 const noxp=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}noxp`).setPlaceholder('🚫 Salons sans XP (aucun = tous comptent)')
  .setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildForum,ChannelType.GuildVoice,ChannelType.GuildStageVoice,ChannelType.GuildCategory).setMinValues(0).setMaxValues(25);
 if(l.noXp.length)noxp.setDefaultChannels(...l.noXp.slice(0,25));
 const ch=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ann`).setPlaceholder('📣 Salon des annonces de niveau').setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
 if(l.announceChannel)ch.setDefaultChannels(l.announceChannel);
 const rows=[new ActionRowBuilder().addComponents(noxp),new ActionRowBuilder().addComponents(ch),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}voice`).setEmoji('🎙️').setLabel(l.voice?'XP vocal : oui':'XP vocal : non').setStyle(l.voice?ButtonStyle.Success:ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}vset`).setEmoji('🔢').setLabel('Réglages du vocal').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}mode`).setEmoji('📣').setLabel(`Annonce : ${{ici:'ici',salon:'salon',off:'non'}[l.announce]}`).setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}add`).setEmoji('➕').setLabel('Ajouter un palier').setStyle(ButtonStyle.Primary).setDisabled(list.length>=MAX_TIERS&&!l.pending),
   new ButtonBuilder().setCustomId('ngcfg:page:economie').setEmoji('⬅️').setLabel('Économie & jeux').setStyle(ButtonStyle.Secondary))];
 if(l.pending)rows.push(new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId(`${PREFIX}role`).setPlaceholder(`🎁 Rôle offert au niveau ${l.pending} (facultatif)`).setMinValues(0).setMaxValues(1)));
 if(list.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}del`).setPlaceholder('🗑️ Supprimer un palier…')
  .addOptions(list.slice(0,25).map(t=>({label:`Niveau ${t.level}`,value:String(t.level),description:`${t.coins?`${t.coins} pièces`:'0 pièce'}${t.role?' + un rôle':''}`.slice(0,100)})))));
 return {content:notice||null,embeds:[e],components:rows};
}
const field=(id,label,value,max,ph)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max).setValue(String(value)).setPlaceholder(ph));
export function voiceModal(s){
 const l=settings(s);
 return new ModalBuilder().setCustomId(`${PREFIX}vsubmit`).setTitle('XP vocal').addComponents(
  field('rate','XP par minute en vocal (1 à 20)',l.voiceXp,2,'3'),
  field('cap','Plafond d’XP vocal par jour (0 = aucun)',l.voiceCap,4,'180'),
  field('min','Membres minimum dans le salon (1 à 5)',l.minHumans,1,'2'));
}
export function tierModal(){
 return new ModalBuilder().setCustomId(`${PREFIX}tsubmit`).setTitle('Nouveau palier de niveau').addComponents(
  field('level',`Niveau (1 à ${MAX_LEVEL})`,'',3,'5'),
  field('coins','Pièces offertes (0 à 100 000)','',6,'500'));
}

async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
/** Le bot peut-il donner ce rôle ? Renvoie null si oui, sinon la raison. */
export function roleProblem(guild,role){
 if(!role)return 'rôle introuvable';
 if(role.id===guild?.id)return 'impossible d’offrir @everyone';
 if(role.managed)return 'ce rôle est géré par une intégration (bot, boost)';
 const me=guild?.members?.me;if(!me)return null;
 if(!me.permissions?.has?.(P.ManageRoles))return 'il manque à NexGuard la permission Gérer les rôles';
 if((me.roles?.highest?.position??0)<=role.position)return 'ce rôle est au-dessus du rôle de NexGuard : monte NexGuard dans la liste des rôles';
 return null;
}

/** Point d'entrée de tous les composants ngxp:. */
export async function handleLevelsPlus(i){
 const id=i.customId;if(!isXpId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler les niveaux.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};const l=settings(s);
 const kind=id.slice(PREFIX.length);
 if(kind==='open'){await show(i,panelView(i.guild,s));return true;}
 if(kind==='vset'){await i.showModal(voiceModal(s));return true;}
 if(kind==='add'){await i.showModal(tierModal());return true;}
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 if(kind==='vsubmit'){
  const r=parseVoice({rate:f('rate'),cap:f('cap'),min:f('min')});
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  Object.assign(l,r);save();
  await logTo(i.guild,s,`⭐ ${i.user} a réglé l’XP vocal : ${r.voiceXp} XP/min, plafond ${r.voiceCap||'aucun'}, ${r.minHumans} membre(s) minimum.`);
  await show(i,panelView(i.guild,s,'✅ Réglages du vocal enregistrés.'));return true;
 }
 if(kind==='tsubmit'){
  const r=parseTier({level:f('level'),coins:f('coins')});
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  const exists=tiers(s).some(t=>t.level===r.level);
  if(!exists&&tiers(s).length>=MAX_TIERS){await show(i,panelView(i.guild,s,`⛔ ${MAX_TIERS} paliers maximum : supprimes-en un d’abord.`));return true;}
  if(r.coins)l.rewards[r.level]=r.coins;else delete l.rewards[r.level];
  l.pending=r.level;save();
  await logTo(i.guild,s,`⭐ ${i.user} a réglé le palier du niveau ${r.level} : ${fmt(r.coins)} pièces.`);
  await show(i,panelView(i.guild,s,`✅ Niveau ${r.level} : ${fmt(r.coins)} pièces. Choisis un rôle dans le nouveau menu si tu veux en offrir un.${economyOn(s)?'':' ⚠️ L’économie est coupée : les pièces ne seront pas versées.'}`));return true;
 }
 if(kind==='role'){
  const n=l.pending;if(!n){await show(i,panelView(i.guild,s));return true;}
  const rid=i.values?.[0];s.levelRoles??={};
  if(!rid){delete s.levelRoles[n];delete l.pending;save();await show(i,panelView(i.guild,s,`✅ Aucun rôle pour le niveau ${n}.`));return true;}
  const role=i.guild?.roles?.cache?.get?.(rid)||i.roles?.get?.(rid);
  const why=roleProblem(i.guild,role);
  if(why){await show(i,panelView(i.guild,s,`⛔ Rôle refusé : ${why}.`));return true;}
  s.levelRoles[n]=rid;delete l.pending;save();
  await logTo(i.guild,s,`⭐ ${i.user} offre le rôle <@&${rid}> au niveau ${n}.`);
  await show(i,panelView(i.guild,s,`✅ Le rôle <@&${rid}> sera offert au niveau ${n}.`));return true;
 }
 if(kind==='del'){
  const n=Number(i.values?.[0]);
  delete l.rewards[n];if(s.levelRoles)delete s.levelRoles[n];if(l.pending===n)delete l.pending;save();
  await logTo(i.guild,s,`⭐ ${i.user} a supprimé le palier du niveau ${n}.`);
  await show(i,panelView(i.guild,s,`🗑️ Palier du niveau ${n} supprimé. Les rôles déjà donnés restent.`));return true;
 }
 if(kind==='noxp'){
  l.noXp=[...new Set(i.values||[])].slice(0,25);save();
  await logTo(i.guild,s,`⭐ ${i.user} a modifié les salons sans XP (${l.noXp.length}).`);
  await show(i,panelView(i.guild,s,l.noXp.length?`✅ ${l.noXp.length} salon(s) sans XP (messages et vocal).`:'✅ Tous les salons rapportent de l’XP.'));return true;
 }
 if(kind==='ann'){
  const cid=i.values?.[0];const c=i.guild?.channels?.cache?.get?.(cid)||await i.guild?.channels?.fetch?.(cid).catch(()=>null);
  const me=i.guild?.members?.me;
  if(c&&me&&typeof c.permissionsFor==='function'&&!c.permissionsFor(me)?.has?.([P.ViewChannel,P.SendMessages])){await show(i,panelView(i.guild,s,`⛔ NexGuard ne peut pas écrire dans <#${cid}>.`));return true;}
  l.announceChannel=cid;l.announce='salon';save();
  await logTo(i.guild,s,`⭐ ${i.user} a choisi <#${cid}> pour les annonces de niveau.`);
  await show(i,panelView(i.guild,s,`✅ Les passages de niveau seront annoncés dans <#${cid}>.`));return true;
 }
 if(kind==='mode'){
  const order=['ici','salon','off'];let next=order[(order.indexOf(l.announce)+1)%3];
  if(next==='salon'&&!l.announceChannel)next='off';
  l.announce=next;save();
  await logTo(i.guild,s,`⭐ ${i.user} a réglé l’annonce de niveau : ${ANN[next]}.`);
  await show(i,panelView(i.guild,s,`✅ Annonce de niveau : ${ANN[next]}.${next==='off'&&!l.announceChannel?' (Pour annoncer dans un salon précis, choisis-le dans le 2ᵉ menu.)':''}`));return true;
 }
 if(kind==='voice'){
  l.voice=!l.voice;save();
  await logTo(i.guild,s,`⭐ ${i.user} a ${l.voice?'activé':'désactivé'} l’XP vocal.`);
  await show(i,panelView(i.guild,s,l.voice?'🎙️ XP vocal activé.':'⏸️ XP vocal désactivé. L’XP déjà gagné est conservé.'));return true;
 }
 await show(i,panelView(i.guild,s));return true;
}

/** Ligne courte pour /level : minutes de vocal du membre. */
export function voiceLine(s,id){const m=s.levelsPlus?.users?.[id]?.voiceMin||0;return m?` • 🎙️ ${fmt(m)} min en vocal`:'';}
