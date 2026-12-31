// V51 — Anti-mention fantôme (ghost ping) : un membre mentionne quelqu'un puis supprime (ou modifie) son message
// pour que la personne reçoive la notification sans trouver le message. NexGuard le repère et le signale.
// Réglage dans /config panneau → « Modération & sécurité » → « Mentions fantômes ». Identifiants des composants : ngghost:
// - message supprimé peu après l'envoi (délai réglable : 30 s, 1 min, 2 min, 5 min) qui mentionnait un membre, un rôle ou @everyone ;
// - message modifié pour retirer une mention (réglable) ;
// - jamais pour les bots, les webhooks, une mention de soi-même ou d'un bot ;
// - message supprimé par un modérateur ou par NexGuard (journal d'audit) ou membre exclu temporairement : pas signalé ;
// - signalement au choix : message dans le salon (effacé après 2 min), message privé aux membres mentionnés, les deux, ou journaux seulement ;
// - aucune notification en plus : les signalements ne mentionnent personne ;
// - anti-spam : 1 signalement par membre toutes les 10 s, 1 message privé par auteur et par membre mentionné toutes les 10 min ;
// - tout est noté dans le salon des journaux (texte du message compris), statistiques et 5 derniers cas dans le panneau.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags,AuditLogEvent,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngghost:';
export const DELAYS=[30,60,120,300];               // secondes entre l'envoi et la suppression
export const NOTIFY={
 channel:'Message dans le salon',
 dm:'Message privé aux mentionnés',
 both:'Salon + message privé',
 logs:'Journaux seulement',
};
const NOTIFY_ORDER=Object.keys(NOTIFY);
export const MAX_RECENT=5;
export const AUTHOR_COOLDOWN=10*1000;               // 1 signalement par auteur toutes les 10 s
export const DM_COOLDOWN=10*60*1000;                // 1 message privé par auteur → membre toutes les 10 min
export const NOTICE_LIFETIME=2*60*1000;             // message dans le salon effacé après 2 min
export const MAX_DM=5;                              // messages privés au maximum par signalement
const AUDIT_DELETE=AuditLogEvent?.MessageDelete??72;
const NO_MENTIONS={parse:[]};
const E={flags:MessageFlags.Ephemeral,allowedMentions:NO_MENTIONS};
export const isGhostId=id=>typeof id==='string'&&id.startsWith(PREFIX);
const snow=x=>/^\d{1,25}$/.test(String(x??''));

// ---------- Données ----------
const nat=x=>Number.isInteger(x)&&x>=0?x:0;
export function settings(s){
 const v=(s.ghostPing&&typeof s.ghostPing==='object'&&!Array.isArray(s.ghostPing))?s.ghostPing:(s.ghostPing={});
 v.on=v.on===true;
 v.delay=DELAYS.includes(v.delay)?v.delay:60;
 v.notify=NOTIFY_ORDER.includes(v.notify)?v.notify:'channel';
 v.edits=v.edits!==false;
 v.ignoreStaff=v.ignoreStaff===true;
 v.count=nat(v.count);
 v.recent=(Array.isArray(v.recent)?v.recent:[]).filter(r=>r&&snow(r.author)&&Number.isFinite(r.at)&&snow(r.channel)).slice(0,MAX_RECENT);
 return v;
}
export const isActive=s=>s?.ghostPing?.on===true;

// ---------- Détection ----------
const values=c=>{if(!c)return [];if(Array.isArray(c))return c;if(typeof c.values==='function')return [...c.values()];return [];};
/** Mentions « réelles » d'un message : membres (sans l'auteur ni les bots), rôles, @everyone / @here. */
export function mentionsOf(m){
 const author=m?.author?.id;const men=m?.mentions||{};
 const users=[...new Set(values(men.users).filter(u=>u&&!u.bot&&snow(u.id)&&u.id!==author).map(u=>String(u.id)))];
 const roles=[...new Set(values(men.roles).filter(r=>r&&snow(r.id)&&r.id!==m?.guild?.id).map(r=>String(r.id)))];
 return {users,roles,everyone:men.everyone===true};
}
const empty=x=>!x.users.length&&!x.roles.length&&!x.everyone;
/** Mentions présentes avant et retirées après une modification. */
export function removedMentions(before,after){
 const a=mentionsOf(before),b=mentionsOf(after);
 return {users:a.users.filter(x=>!b.users.includes(x)),roles:a.roles.filter(x=>!b.roles.includes(x)),everyone:a.everyone&&!b.everyone};
}
function isStaff(m){
 const p=m?.member?.permissions;
 return !!(p?.has?.(P.ManageMessages)||p?.has?.(P.Administrator));
}
/** Vérifications communes : renvoie true si ce message peut être une mention fantôme à signaler. */
export function eligible(m,v,now=Date.now()){
 if(!m?.guild||m.partial||!m.author||m.author.bot||m.webhookId||m.system)return false;
 const created=Number(m.createdTimestamp);
 if(!Number.isFinite(created)||now-created>v.delay*1000||now<created-5000)return false;
 if(v.ignoreStaff&&isStaff(m))return false;
 // Membre exclu temporairement (anti-spam, anti-phishing…) : ses messages ont été supprimés par la modération.
 const until=Number(m.member?.communicationDisabledUntilTimestamp);
 if(Number.isFinite(until)&&until>now)return false;
 return true;
}

// Journal d'audit : un message supprimé par quelqu'un d'autre que l'auteur (modérateur, NexGuard, autre bot) n'est pas une mention fantôme.
const seenEntries=new Map();
export const _resetGhost=()=>{seenEntries.clear();lastReport.clear();lastDm.clear();};
export async function deletedByOther(m,{wait=1200}={}){
 const me=m.guild?.members?.me;
 if(!me?.permissions?.has?.(P.ViewAuditLog)||typeof m.guild.fetchAuditLogs!=='function')return false;
 if(wait)await new Promise(r=>setTimeout(r,wait));
 const logs=await Promise.resolve().then(()=>m.guild.fetchAuditLogs({type:AUDIT_DELETE,limit:6})).catch(()=>null);
 const entries=values(logs?.entries);let other=false;
 for(const x of entries){
  if(!x?.id)continue;
  const count=Number(x.extra?.count)||1;const prev=seenEntries.get(x.id);seenEntries.set(x.id,count);
  if(x.target?.id!==m.author.id||x.extra?.channel?.id!==m.channelId)continue;
  // Nouvelle entrée récente, ou entrée regroupée dont le compteur vient d'augmenter.
  if((prev===undefined&&Date.now()-Number(x.createdTimestamp)<15000)||(prev!==undefined&&count>prev))other=true;
 }
 if(seenEntries.size>2000)for(const k of [...seenEntries.keys()].slice(0,1000))seenEntries.delete(k);
 return other;
}

// ---------- Signalement ----------
const lastReport=new Map(),lastDm=new Map();
function allowed(map,key,ms,now){
 const t=map.get(key);if(Number.isFinite(t)&&now-t<ms)return false;
 map.set(key,now);
 if(map.size>5000)for(const [k,tt] of map)if(now-tt>ms)map.delete(k);
 return true;
}
const who=x=>[...x.users.map(u=>`<@${u}>`),...x.roles.map(r=>`<@&${r}>`),...(x.everyone?['@everyone / @here']:[])];
const list=x=>{const w=who(x);return w.length>6?w.slice(0,6).join(', ')+` et ${w.length-6} autre(s)`:w.join(', ');};
/** Extrait sans mise en forme cassée (pas de bloc de code ouvert, pas d'@everyone actif). */
export function excerpt(text,max=300){
 const t=String(text||'').replace(/```/g,'ʼʼʼ').replace(/@(everyone|here)/g,'@\u200b$1').replace(/\s+/g,' ').trim();
 return t.length>max?t.slice(0,max-1)+'…':t;
}
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return false;
 const c=guild?.channels?.cache?.get?.(id)||await Promise.resolve().then(()=>guild?.channels?.fetch?.(id)).catch(()=>null);
 return !!(await Promise.resolve().then(()=>c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS})).catch(()=>null));
}

/** Signale une mention fantôme. kind : 'delete' ou 'edit'. Renvoie true si elle a été signalée. */
export async function report(m,found,kind,now=Date.now()){
 const s=getGuild(m.guild.id);const v=settings(s);
 if(!allowed(lastReport,m.guild.id+':'+m.author.id,AUTHOR_COOLDOWN,now))return false;
 v.count++;
 v.recent.unshift({author:String(m.author.id),channel:String(m.channelId),at:now,kind,targets:who(found).length});
 v.recent=v.recent.slice(0,MAX_RECENT);save();
 const action=kind==='edit'?'a retiré la mention en modifiant son message':'a supprimé son message';
 const notice=`👻 **Mention fantôme** : <@${m.author.id}> a mentionné ${list(found)} puis ${action}.`;
 let sentChannel=false,dms=0;
 if(v.notify==='channel'||v.notify==='both'){
  const sent=await Promise.resolve().then(()=>m.channel?.send?.({content:notice.slice(0,2000),allowedMentions:NO_MENTIONS})).catch(()=>null);
  if(sent){sentChannel=true;if(typeof sent.delete==='function')setTimeout(()=>Promise.resolve().then(()=>sent.delete()).catch(()=>{}),NOTICE_LIFETIME).unref?.();}
 }
 if(v.notify==='dm'||v.notify==='both'){
  const text=[`👻 **Mention fantôme sur ${String(m.guild.name||'le serveur').slice(0,100)}**`,'',
   `**${String(m.author.username||m.author.tag||'Un membre').slice(0,40)}** (<@${m.author.id}>) t’a mentionné dans <#${m.channelId}> puis ${action}.`,
   m.content?`Son message : « ${excerpt(m.content)} »`:'',
   '','Tu n’as rien à faire : le staff est prévenu dans les journaux.'].filter(x=>x!=='').join('\n');
  for(const id of found.users.slice(0,MAX_DM)){
   if(!allowed(lastDm,`${m.guild.id}:${m.author.id}:${id}`,DM_COOLDOWN,now))continue;
   const user=m.client?.users?.cache?.get?.(id)||await Promise.resolve().then(()=>m.client?.users?.fetch?.(id)).catch(()=>null);
   if(await Promise.resolve().then(()=>user?.send?.({content:text.slice(0,2000),allowedMentions:NO_MENTIONS})).then(r=>!!r,()=>false))dms++;
  }
 }
 await logTo(m.guild,s,[`👻 **Mention fantôme** de <@${m.author.id}> dans <#${m.channelId}> (${kind==='edit'?'mention retirée par modification':'message supprimé'} ${Math.max(0,Math.round((now-Number(m.createdTimestamp))/1000))} s après l’envoi)`,
  `Mentionné : ${list(found)}`,
  m.content?`Message : « ${excerpt(m.content,700)} »`:'Message : (sans texte)',
  `Signalement : ${[sentChannel&&'dans le salon',dms&&`${dms} message(s) privé(s)`].filter(Boolean).join(' + ')||'journaux seulement'}`].join('\n'));
 return true;
}

/** Message supprimé. Renvoie true si une mention fantôme a été signalée. */
export async function onGhostDelete(m,opts={}){
 if(!m?.guild)return false;
 const raw=getGuild(m.guild.id).ghostPing;if(raw?.on!==true)return false;
 const v=settings(getGuild(m.guild.id));const now=opts.now??Date.now();
 if(!eligible(m,v,now))return false;
 const found=mentionsOf(m);if(empty(found))return false;
 if(await deletedByOther(m,opts))return false;
 return report(m,found,'delete',now);
}
/** Message modifié : une mention retirée par modification est aussi une mention fantôme. */
export async function onGhostUpdate(before,after,opts={}){
 if(!after?.guild||!before||before.partial)return false;
 const raw=getGuild(after.guild.id).ghostPing;if(raw?.on!==true)return false;
 const v=settings(getGuild(after.guild.id));if(!v.edits)return false;
 const now=opts.now??Date.now();
 // Objet simple (les propriétés d'un message discord.js sont des « getters » qu'une copie {...after} perdrait).
 const view={guild:after.guild,partial:false,author:after.author||before.author,webhookId:after.webhookId,system:after.system,
  member:after.member||before.member,createdTimestamp:after.createdTimestamp??before.createdTimestamp};
 if(!eligible(view,v,now))return false;
 const found=removedMentions(before,after);if(empty(found))return false;
 return report(after,found,'edit',now);
}

// ---------- Vues ----------
const delayText=d=>d<60?`${d} s`:`${d/60} min`;
export function panelView(guild,s,notice=''){
 const v=settings(s);
 const me=guild?.members?.me?.permissions;
 const audit=me?.has?.(P.ViewAuditLog)!==false;
 const lines=[
  'Une **mention fantôme**, c’est quand un membre mentionne quelqu’un puis supprime son message : la personne reçoit la notification mais ne trouve rien. NexGuard le repère et dit qui l’a fait.','',
  `${v.on?'🟢':'🔴'} **État** : ${v.on?'actif':'désactivé'}`,
  `⏱️ **Délai** : message supprimé moins de **${delayText(v.delay)}** après l’envoi`,
  `📢 **Signalement** : ${NOTIFY[v.notify]}${v.notify==='channel'||v.notify==='both'?' (effacé après 2 min)':''}`,
  `✏️ **Mentions retirées en modifiant le message** : ${v.edits?'signalées':'ignorées'}`,
  `🛡️ **Staff** (Gérer les messages) : ${v.ignoreStaff?'ignoré':'vérifié comme tout le monde'}`,
  s.config?.logs?`📝 Journaux : <#${s.config.logs}>`:'📝 Journaux : aucun salon (choisis-le dans Modération & sécurité)',
  audit?'':'⚠️ Il manque la permission **Voir les logs du serveur** : un message supprimé par un modérateur pourrait être signalé à tort.'].filter(x=>x!=='');
 const recent=v.recent.length?v.recent.map(r=>`<t:${Math.floor(r.at/1000)}:R> <@${r.author}> dans <#${r.channel}> — ${r.kind==='edit'?'modifié':'supprimé'}${r.targets?` (${r.targets} mention${r.targets>1?'s':''})`:''}`).join('\n'):'Aucune pour le moment.';
 const e=new EmbedBuilder().setColor(v.on?0x2ecc71:0x99aab5).setTitle('👻 Mentions fantômes').setDescription(lines.join('\n').slice(0,3800))
  .addFields({name:`Mentions fantômes repérées : ${v.count}`,value:recent.slice(0,1024)},
   {name:'Bon à savoir',value:['Jamais pour les bots, une mention de soi-même ou d’un bot.',
    'Un message supprimé par un modérateur ou par NexGuard (anti-spam, AutoMod…) n’est pas signalé.',
    'Les signalements ne mentionnent personne : aucune notification en plus.',
    'Anti-spam : 1 signalement par membre toutes les 10 s, 1 message privé par personne toutes les 10 min.'].join('\n')})
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}delay`).setEmoji('⏱️').setLabel(`Délai : ${delayText(v.delay)}`).setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}notify`).setEmoji('📢').setLabel(`Signalement : ${NOTIFY[v.notify]}`.slice(0,80)).setStyle(ButtonStyle.Primary)),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}edits`).setEmoji('✏️').setLabel(`Modifications ${v.edits?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}staff`).setEmoji('🛡️').setLabel(v.ignoreStaff?'Staff ignoré':'Staff vérifié').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ngcfg:page:moderation').setEmoji('⬅️').setLabel('Modération & sécurité').setStyle(ButtonStyle.Secondary))];
 return {content:notice||null,embeds:[e],components:rows};
}

// ---------- Discord ----------
const fromMessage=i=>i.isMessageComponent?.();
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}
export async function handleGhostPing(i){
 const id=i.customId;if(!isGhostId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler les mentions fantômes.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 const panel=n=>show(i,panelView(i.guild,s,n));
 const log=t=>logTo(i.guild,s,`👻 ${i.user} ${t}`);
 if(kind==='on'){
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} la détection des mentions fantômes.`);
  await panel(v.on?'▶️ Détection des mentions fantômes **activée**.':'⏸️ Détection des mentions fantômes désactivée.');return true;
 }
 if(kind==='delay'){
  v.delay=DELAYS[(DELAYS.indexOf(v.delay)+1)%DELAYS.length];save();
  await panel(`⏱️ Un message supprimé moins de **${delayText(v.delay)}** après l’envoi sera signalé.`);return true;
 }
 if(kind==='notify'){
  v.notify=NOTIFY_ORDER[(NOTIFY_ORDER.indexOf(v.notify)+1)%NOTIFY_ORDER.length];save();
  await log(`a choisi le signalement des mentions fantômes : ${NOTIFY[v.notify]}.`);
  await panel(`📢 Signalement : **${NOTIFY[v.notify]}**.`);return true;
 }
 if(kind==='edits'){v.edits=!v.edits;save();await panel(`✏️ Mentions retirées en modifiant le message : **${v.edits?'signalées':'ignorées'}**.`);return true;}
 if(kind==='staff'){v.ignoreStaff=!v.ignoreStaff;save();await panel(`🛡️ Staff : **${v.ignoreStaff?'ignoré':'vérifié comme tout le monde'}**.`);return true;}
 await panel();return true;
}
