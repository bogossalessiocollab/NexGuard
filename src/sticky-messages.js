// V44 — Messages épinglés automatiques (« sticky messages »).
// Réglage dans /config panneau → « Messages épinglés ». Identifiants des composants : ngpin:
// - un message choisi par le staff reste toujours en bas d'un salon : quand quelqu'un écrit, NexGuard
//   republie le message et supprime l'ancien (idéal pour les règles d'un salon, un lien, une consigne) ;
// - un message par salon, jusqu'à 15 salons ; encadré ou texte simple ; titre facultatif ;
// - délai minimum entre deux republications (5 s à 10 min) : pas de spam dans les salons très actifs,
//   et la dernière republication est toujours faite (le message finit toujours en bas) ;
// - les messages des bots et des webhooks comptent aussi ; les propres messages épinglés de NexGuard non (pas de boucle) ;
// - message supprimé à la main : il revient tout seul ; salon supprimé : le message est mis en pause ;
// - variables {serveur}, {salon}, {membres} ; aucune mention n'est jamais envoyée ;
// - permissions de NexGuard vérifiées (voir le salon, envoyer des messages, intégrer des liens pour l'encadré).
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngpin:';
export const MAX_STICKIES=15;
export const TEXT_MAX=1800;
export const TITLE_MAX=100;
export const DEFAULT_DELAY=15;     // secondes minimum entre deux republications dans un salon
export const MIN_DELAY=5;
export const MAX_DELAY=600;
export const MIN_WAIT=1500;        // petite attente pour regrouper les messages envoyés en rafale
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const NO_MENTIONS={parse:[]};
export const isStickyId=id=>typeof id==='string'&&id.startsWith(PREFIX);
export const STYLE={
 embed:{emoji:'🖼️',label:'Encadré'},
 text:{emoji:'📝',label:'Texte simple'},
};
const CHANNEL_TYPES=[ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildVoice];

// ---------- Données ----------
const clampInt=(n,min,max,def)=>Number.isInteger(n)&&n>=min&&n<=max?n:def;
export function settings(s){
 const v=(s.stickies&&typeof s.stickies==='object'&&!Array.isArray(s.stickies))?s.stickies:(s.stickies={});
 if(!Array.isArray(v.list))v.list=[];
 const seen=new Set();
 v.list=v.list.filter(x=>{
  if(!x||typeof x!=='object'||typeof x.channel!=='string'||!x.channel||typeof x.text!=='string'||!x.text.trim())return false;
  if(seen.has(x.channel))return false;seen.add(x.channel);return true;   // un seul message par salon
 }).slice(0,MAX_STICKIES);
 for(const x of v.list){
  x.on=x.on!==false;if(!STYLE[x.style])x.style='embed';
  x.title=typeof x.title==='string'?x.title.slice(0,TITLE_MAX):'';
  x.text=x.text.slice(0,TEXT_MAX);
  x.delay=clampInt(x.delay,MIN_DELAY,MAX_DELAY,DEFAULT_DELAY);
  x.reposts=Number.isInteger(x.reposts)&&x.reposts>0?x.reposts:0;
  if(typeof x.msgId!=='string')x.msgId=null;
 }
 if(!Number.isInteger(v.seq)||v.seq<0)v.seq=0;
 v.seq=Math.max(v.seq,v.list.reduce((m,x)=>Math.max(m,Number(x.id)||0),0));
 for(const x of v.list)if(!Number.isInteger(x.id)||x.id<1)x.id=++v.seq;
 return v;
}
export const activeCount=s=>{const l=s?.stickies?.list;return Array.isArray(l)?l.filter(x=>x&&x.on!==false&&x.channel&&x.text).length:0;};
export const findSticky=(v,id)=>v.list.find(x=>String(x.id)===String(id))||null;
export const stickyIn=(v,channelId)=>v.list.find(x=>x.channel===channelId)||null;

export function cleanText(raw){
 const text=String(raw??'').replace(/\r/g,'').replace(/\n{4,}/g,'\n\n\n').trim();
 if(!text)return {error:'Le texte du message ne peut pas être vide.'};
 if(text.length>TEXT_MAX)return {error:`Le texte fait ${TEXT_MAX} caractères maximum.`};
 return {text};
}
export function cleanTitle(raw){
 const title=String(raw??'').replace(/\s+/g,' ').trim();
 if(title.length>TITLE_MAX)return {error:`Le titre fait ${TITLE_MAX} caractères maximum.`};
 return {title};
}
export function parseDelay(raw){
 const t=String(raw??'').trim().toLowerCase().replace(/\s+/g,'');
 if(t==='')return {delay:DEFAULT_DELAY};
 const m=/^(\d+)(s|sec|secondes?|m|min|minutes?)?$/.exec(t);
 const n=m?Number(m[1])*(m[2]&&m[2].startsWith('m')?60:1):NaN;
 if(!Number.isInteger(n)||n<MIN_DELAY||n>MAX_DELAY)return {error:`Le délai doit être entre ${MIN_DELAY} secondes et ${MAX_DELAY/60} minutes (ex. « 15 », « 30s », « 2min »).`};
 return {delay:n};
}
export const delayText=n=>n%60===0?`${n/60} min`:n>60?`${Math.floor(n/60)} min ${n%60} s`:`${n} s`;

/** Remplace les variables (jamais de mention : le texte est envoyé sans aucune mention autorisée). */
export function fill(text,{guildName='',channelId='',memberCount=null}={}){
 return String(text)
  .replace(/\{serveur\}/gi,guildName)
  .replace(/\{salon\}/gi,channelId?`<#${channelId}>`:'ce salon')
  .replace(/\{membres\}/gi,memberCount!=null?Number(memberCount).toLocaleString('fr-FR'):'?');
}
/** Le message tel qu'il est publié dans le salon. */
export function stickyPayload(x,guild={}){
 const text=fill(x.text,{guildName:guild?.name||'',channelId:x.channel,memberCount:guild?.memberCount??null});
 const title=fill(x.title||'',{guildName:guild?.name||'',channelId:x.channel,memberCount:guild?.memberCount??null}).slice(0,TITLE_MAX);
 if(x.style==='text')return {content:`📌 ${title?`**${title}**\n`:''}${text}`.slice(0,2000),allowedMentions:NO_MENTIONS};
 return {embeds:[new EmbedBuilder().setColor(0xfee75c).setTitle(`📌 ${title||'Message épinglé'}`.slice(0,256)).setDescription(text.slice(0,4096)).setFooter({text:'Message épinglé • NexGuard'})],allowedMentions:NO_MENTIONS};
}

// ---------- Permissions ----------
/** NexGuard peut-il publier ce message dans ce salon ? Renvoie '' si oui, sinon ce qui manque. */
export function missingPerms(channel,guild,style='embed'){
 if(!channel||typeof channel.send!=='function')return 'ce salon ne reçoit pas de messages';
 const me=guild?.members?.me;
 if(!me||typeof channel.permissionsFor!=='function')return '';
 const perms=channel.permissionsFor(me);const miss=[];
 if(!perms?.has?.(P.ViewChannel))miss.push('« Voir le salon »');
 if(!perms?.has?.(P.SendMessages))miss.push('« Envoyer des messages »');
 if(style==='embed'&&!perms?.has?.(P.EmbedLinks))miss.push('« Intégrer des liens »');
 return miss.length?`il manque à NexGuard ${miss.join(', ')}`:'';
}

// ---------- Republication ----------
// État en mémoire par salon : minuteur prévu, republication en cours, dernière republication.
const state=new Map();
let scheduler=(fn,ms)=>{const t=setTimeout(fn,ms);t?.unref?.();return t;};
export const _setScheduler=fn=>{scheduler=fn;};
export const _resetState=()=>{state.clear();};
const st=(gid,cid)=>{const k=`${gid}:${cid}`;let x=state.get(k);if(!x){x={timer:null,busy:false,again:false,last:0};state.set(k,x);}return x;};
export const _state=(gid,cid)=>state.get(`${gid}:${cid}`)||null;

/** Attente avant la prochaine republication : au moins MIN_WAIT, et le délai du salon depuis la dernière. */
export const planWait=(last,now,delay)=>Math.max(MIN_WAIT,(last||0)+delay*1000-now);

async function resolveChannel(guild,id){
 if(!id)return null;
 return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;
}
const noteError=(v,text,now=Date.now())=>{v.lastError={at:now,text:String(text).slice(0,300)};};

/** Prévoit une republication (regroupe les messages en rafale, respecte le délai du salon). */
export function schedule(guild,channel,x,now=Date.now()){
 const r=st(guild.id,x.channel);
 if(r.busy){r.again=true;return false;}
 if(r.timer)return false;
 r.timer=scheduler(()=>{r.timer=null;repost(guild,channel,x.id).catch(e=>console.error('Messages épinglés :',e?.message||e));},planWait(r.last,now,x.delay));
 return true;
}

/** Republie le message en bas du salon puis supprime l'ancien. Renvoie {ok, error?}. */
export async function repost(guild,channel,id,now=Date.now()){
 const s=getGuild(guild.id);const v=settings(s);const x=findSticky(v,id);
 if(!x||!x.on)return {ok:false,error:'message en pause ou supprimé'};
 const r=st(guild.id,x.channel);
 if(r.busy){r.again=true;return {ok:false,error:'republication déjà en cours'};}
 r.busy=true;
 try{
  // V47 : seul un salon vraiment supprimé (erreur Discord 10003) met le message en pause ;
  // une panne passagère de Discord ne le désactive plus pour toujours (il réessaiera au prochain message).
  let gone=false;
  const ch=channel?.id===x.channel?channel:(guild?.channels?.cache?.get?.(x.channel)||await guild?.channels?.fetch?.(x.channel).catch(e=>{if(e?.code===10003)gone=true;return null;})||null);
  if(!ch&&gone){x.on=false;x.msgId=null;noteError(v,`le salon du message n°${x.id} a été supprimé : message mis en pause`,now);save();return {ok:false,error:'salon supprimé'};}
  if(!ch){noteError(v,`le salon du message n°${x.id} n’a pas pu être lu (Discord indisponible ?) : nouvel essai au prochain message`,now);save();return {ok:false,error:'salon momentanément introuvable'};}
  const miss=missingPerms(ch,guild,x.style);
  if(miss){
   if(!v.lastError||now-v.lastError.at>3600e3||!v.lastError.text.includes(`n°${x.id} `)){noteError(v,`message n°${x.id} non publié dans <#${x.channel}> : ${miss}`,now);save();}
   return {ok:false,error:miss};
  }
  const old=x.msgId;
  let sent;
  try{sent=await ch.send(stickyPayload(x,guild));}
  catch(e){noteError(v,`message n°${x.id} non publié dans <#${x.channel}> : ${String(e?.message||e).slice(0,150)}`,now);save();return {ok:false,error:String(e?.message||e)};}
  x.msgId=sent?.id?String(sent.id):null;x.reposts=(x.reposts||0)+1;x.lastAt=now;r.last=now;
  if(v.lastError?.text?.includes(`n°${x.id} `))delete v.lastError;
  save();
  // L'ancien message est supprimé après l'envoi du nouveau : le salon n'est jamais sans le message.
  if(old&&old!==x.msgId)await ch.messages?.delete?.(old).catch(()=>{});
  return {ok:true};
 }finally{
  r.busy=false;
  if(r.again){r.again=false;const y=findSticky(v,id);if(y?.on)schedule(guild,channel,y);}
 }
}

/** Retire le message publié (pause, suppression, changement de salon). */
export async function unpublish(guild,x){
 const id=x.msgId,cid=x.channel;x.msgId=null;
 const r=state.get(`${guild.id}:${cid}`);if(r?.timer){try{clearTimeout(r.timer);}catch{}r.timer=null;}
 if(!id)return;
 const ch=await resolveChannel(guild,cid);
 await ch?.messages?.delete?.(id).catch(()=>{});
}

/** Appelé pour chaque message d'un serveur (bots et webhooks compris). Renvoie true si une republication est prévue. */
export function onStickyMessage(m,now=Date.now()){
 if(!m?.guild||!m.channelId)return false;
 const s=getGuild(m.guild.id);const v=s.stickies;
 if(!v||!Array.isArray(v.list)||!v.list.length)return false;
 const x=v.list.find(y=>y&&y.on!==false&&y.channel===m.channelId);if(!x)return false;
 const me=m.client?.user?.id||m.guild.members?.me?.id;
 if(me&&m.author?.id===me){
  const r=state.get(`${m.guild.id}:${x.channel}`);
  if(m.id===x.msgId||r?.busy)return false;   // c'est le message épinglé lui-même : pas de boucle
 }
 settings(s);
 return schedule(m.guild,m.channel,x,now);
}
/** Un message épinglé supprimé à la main revient tout seul. */
export function onStickyDelete(m,now=Date.now()){
 if(!m?.guild||!m.id)return false;
 const v=getGuild(m.guild.id).stickies;
 if(!v||!Array.isArray(v.list))return false;
 const x=v.list.find(y=>y&&y.msgId===m.id);if(!x)return false;
 x.msgId=null;save();
 if(x.on===false)return false;
 return schedule(m.guild,m.channel,x,now);
}

// ---------- Vues ----------
const on=b=>b?'🟢':'🔴';
const one=t=>String(t).replace(/\s+/g,' ').trim();
const label=x=>one(x.title||x.text);
const link=(gid,x)=>x.msgId?`https://discord.com/channels/${gid}/${x.channel}/${x.msgId}`:null;

export function panelView(guild,s,notice=''){
 const v=settings(s);
 const lines=v.list.map(x=>`${on(x.on)} **n°${x.id}** <#${x.channel}> — ${label(x).slice(0,60)}${label(x).length>60?'…':''} · ${STYLE[x.style].emoji} · republié ${x.reposts} fois`);
 let text=['Un message qui reste **toujours en bas** d’un salon : quand quelqu’un écrit, NexGuard le republie et supprime l’ancien. Idéal pour les règles d’un salon, un lien important ou une consigne.','',
  `📌 **${v.list.filter(x=>x.on).length}** message(s) actif(s) · ${v.list.length}/${MAX_STICKIES} salons`,
  '⏳ Un délai minimum entre deux republications évite le spam dans les salons très actifs.',
  '🔒 Aucune mention n’est jamais envoyée · variables : `{serveur}` `{salon}` `{membres}`',
  '',lines.length?'**Tes messages épinglés**':'_Aucun message pour le moment : clique sur **Ajouter**._'].join('\n');
 for(const l of lines){if(text.length+l.length+60>3900){text+=`\n… et ${lines.length-lines.indexOf(l)} autre(s)`;break;}text+='\n'+l;}
 if(v.lastError?.text)text+=`\n\n⚠️ **Dernier problème** (<t:${Math.floor(v.lastError.at/1000)}:R>) : ${v.lastError.text}`;
 const e=new EmbedBuilder().setColor(0xfee75c).setTitle('📌 Messages épinglés automatiques').setDescription(text.slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[];
 if(v.list.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('✏️ Modifier un message épinglé…')
  .addOptions(v.list.slice(0,25).map(x=>({label:`n°${x.id} · ${label(x)}`.slice(0,100),value:String(x.id),description:one(x.text).slice(0,100),emoji:x.on?'🟢':'🔴'})))));
 rows.push(new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}add`).setEmoji('➕').setLabel('Ajouter').setStyle(ButtonStyle.Primary).setDisabled(v.list.length>=MAX_STICKIES),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary)));
 return {content:notice||null,embeds:[e],components:rows};
}

export function pickChannelView(notice=''){
 const e=new EmbedBuilder().setColor(0xfee75c).setTitle('📌 Nouveau message épinglé').setDescription('Choisis le **salon** où le message doit rester tout en bas. Ensuite, tu écriras le texte.\nUn seul message épinglé par salon.').setFooter({text:'Visible uniquement par toi • NexGuard'});
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}newch`).setPlaceholder('📍 Choisis un salon').setChannelTypes(...CHANNEL_TYPES).setMinValues(1).setMaxValues(1)),
  new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('⬅️').setLabel('Annuler').setStyle(ButtonStyle.Secondary))]};
}

export function stickyView(guild,s,x,notice='',{confirmDelete=false}={}){
 const url=link(guild?.id,x);
 const e=new EmbedBuilder().setColor(x.on?0xfee75c:0x99aab5).setTitle(`📌 Message épinglé n°${x.id}`)
  .setDescription([
   `${on(x.on)} **État** : ${x.on?'actif — il reste en bas du salon':'en pause — il n’est plus republié'}`,
   `📍 **Salon** : <#${x.channel}>`,
   `${STYLE[x.style].emoji} **Présentation** : ${STYLE[x.style].label}`,
   `⏳ **Délai minimum entre deux republications** : ${delayText(x.delay)}`,
   `🔁 **Republié** : ${x.reposts} fois${x.lastAt?` · dernière fois <t:${Math.floor(x.lastAt/1000)}:R>`:''}`,
   url?`🔗 [Voir le message dans le salon](${url})`:'🔗 Pas encore publié',
   '',`🏷️ **Titre** : ${x.title?x.title:'_aucun_'}`,
   '','💬 **Texte**',x.text].join('\n').slice(0,4096))
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 if(confirmDelete)return {content:notice||`⚠️ Supprimer le message épinglé n°${x.id} ? Il sera aussi retiré du salon.`,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}delok:${x.id}`).setEmoji('🗑️').setLabel('Oui, supprimer').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`${PREFIX}item:${x.id}`).setEmoji('↩️').setLabel('Annuler').setStyle(ButtonStyle.Secondary))]};
 const other=x.style==='embed'?STYLE.text:STYLE.embed;
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch:${x.id}`).setPlaceholder('📍 Déplacer vers un autre salon')
   .setChannelTypes(...CHANNEL_TYPES).setMinValues(1).setMaxValues(1).setDefaultChannels(x.channel)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}edit:${x.id}`).setEmoji('✏️').setLabel('Modifier le texte').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}on:${x.id}`).setEmoji(x.on?'⏸️':'▶️').setLabel(x.on?'Mettre en pause':'Activer').setStyle(x.on?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}style:${x.id}`).setEmoji(other.emoji).setLabel(`Passer en « ${other.label} »`).setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}delay:${x.id}`).setEmoji('⏳').setLabel('Délai').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}now:${x.id}`).setEmoji('🔁').setLabel('Republier maintenant').setStyle(ButtonStyle.Secondary).setDisabled(!x.on)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}del:${x.id}`).setEmoji('🗑️').setLabel('Supprimer').setStyle(ButtonStyle.Danger),
   new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('⬅️').setLabel('Tous les messages').setStyle(ButtonStyle.Secondary))]};
}

export function editModal(x=null,channelId=''){
 const title=new TextInputBuilder().setCustomId('title').setLabel('Titre (facultatif)').setStyle(TextInputStyle.Short)
  .setRequired(false).setMaxLength(TITLE_MAX).setPlaceholder('Règles du salon');
 const text=new TextInputBuilder().setCustomId('text').setLabel('Texte qui reste en bas du salon').setStyle(TextInputStyle.Paragraph)
  .setRequired(true).setMaxLength(TEXT_MAX).setPlaceholder('Merci de rester poli et de poster vos créations dans {salon} 🙏');
 if(x){if(x.title)title.setValue(x.title);text.setValue(x.text);}
 return new ModalBuilder().setCustomId(x?`${PREFIX}save:${x.id}`:`${PREFIX}save:new:${channelId}`).setTitle(x?`Message épinglé n°${x.id}`.slice(0,45):'Nouveau message épinglé').addComponents(
  new ActionRowBuilder().addComponents(title),new ActionRowBuilder().addComponents(text));
}
export function delayModal(x){
 return new ModalBuilder().setCustomId(`${PREFIX}delaysave:${x.id}`).setTitle(`Délai du message n°${x.id}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('delay').setLabel(`Délai minimum (${MIN_DELAY}s à ${MAX_DELAY/60}min)`)
   .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(12).setValue(String(x.delay)).setPlaceholder('15, 30s, 2min')));
}

// ---------- Discord ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
/** Avant une publication (envoi dans un salon) : on accuse réception pour ne pas dépasser les 3 s de Discord. */
async function defer(i){
 if(i.deferred||i.replied)return;
 if(fromMessage(i)&&typeof i.deferUpdate==='function')await i.deferUpdate().catch(()=>{});
 else if(typeof i.deferReply==='function')await i.deferReply({flags:MessageFlags.Ephemeral}).catch(()=>{});
}
const resultText=(r,x)=>r.ok?`📌 Publié en bas de <#${x.channel}>.`:`⚠️ Enregistré, mais pas encore publié dans <#${x.channel}> : ${r.error}.`;

// ---------- Point d'entrée ----------
export async function handleStickies(i){
 const id=i.customId;if(!isStickyId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler les messages épinglés.');return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const [,kind,arg,extra]=id.split(':');
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 const panel=(n='')=>show(i,panelView(i.guild,s,n));

 if(kind==='open'){await panel();return true;}
 if(kind==='add'){
  if(v.list.length>=MAX_STICKIES){await panel(`⛔ ${MAX_STICKIES} messages épinglés maximum. Supprimes-en un d’abord.`);return true;}
  await show(i,pickChannelView());return true;
 }
 if(kind==='newch'){
  const cid=i.values?.[0];
  if(!cid){await show(i,pickChannelView('⛔ Choisis un salon.'));return true;}
  const existing=stickyIn(v,cid);
  if(existing){await show(i,stickyView(i.guild,s,existing,'ℹ️ Ce salon a déjà un message épinglé : modifie-le ici.'));return true;}
  await i.showModal(editModal(null,cid));return true;
 }
 if(kind==='pick'){
  const x=findSticky(v,i.values?.[0]);
  if(!x){await panel('⛔ Message introuvable.');return true;}
  await show(i,stickyView(i.guild,s,x));return true;
 }
 if(kind==='save'){
  const t=cleanText(f('text'));const ti=cleanTitle(f('title'));
  const isNew=arg==='new';const x=isNew?null:findSticky(v,arg);
  if(!isNew&&!x){await panel('⛔ Message introuvable (supprimé entre-temps ?).');return true;}
  const err=t.error||ti.error;
  if(err){await (x?show(i,stickyView(i.guild,s,x,`⛔ ${err} Rien n’a été enregistré.`)):panel(`⛔ ${err} Rien n’a été enregistré.`));return true;}
  if(isNew){
   if(!extra||!/^[A-Za-z0-9_-]{1,30}$/.test(extra)){await panel('⛔ Salon invalide. Recommence avec **Ajouter**.');return true;}
   if(v.list.length>=MAX_STICKIES){await panel(`⛔ ${MAX_STICKIES} messages épinglés maximum.`);return true;}
   const dup=stickyIn(v,extra);
   if(dup){await show(i,stickyView(i.guild,s,dup,'⛔ Ce salon a déjà un message épinglé. Rien n’a été enregistré.'));return true;}
  }
  await defer(i);
  const y=x||{id:++v.seq,channel:extra,style:'embed',on:true,delay:DEFAULT_DELAY,reposts:0,msgId:null,by:i.user.id,at:Date.now()};
  y.text=t.text;y.title=ti.title;y.editedBy=i.user.id;
  if(!x)v.list.push(y);
  save();
  await logTo(i.guild,s,`📌 ${i.user} a ${x?'modifié':'créé'} le message épinglé n°${y.id} dans <#${y.channel}>.`);
  let note=`✅ Message épinglé n°${y.id} ${x?'modifié':'créé'}.`;
  if(y.on)note+=' '+resultText(await repost(i.guild,null,y.id),y);
  await show(i,stickyView(i.guild,s,y,note));return true;
 }

 // Actions sur un message précis
 const x=findSticky(v,arg);
 if(!x){await panel('⛔ Message introuvable (supprimé entre-temps ?).');return true;}
 const view=(n='',o)=>show(i,stickyView(i.guild,s,x,n,o));
 if(kind==='item'){await view();return true;}
 if(kind==='edit'){await i.showModal(editModal(x));return true;}
 if(kind==='delay'){await i.showModal(delayModal(x));return true;}
 if(kind==='delaysave'){
  const r=parseDelay(f('delay'));
  if(r.error){await view(`⛔ ${r.error} Rien n’a changé.`);return true;}
  x.delay=r.delay;save();await view(`✅ Délai minimum : ${delayText(r.delay)} entre deux republications.`);return true;
 }
 if(kind==='on'){
  await defer(i);
  x.on=!x.on;
  if(!x.on){await unpublish(i.guild,x);save();await logTo(i.guild,s,`📌 ${i.user} a mis en pause le message épinglé n°${x.id} (<#${x.channel}>).`);await view('⏸️ Message en pause : il a été retiré du salon. Le texte est gardé.');return true;}
  save();await view('▶️ Message activé. '+resultText(await repost(i.guild,null,x.id),x));return true;
 }
 if(kind==='style'){
  await defer(i);
  x.style=x.style==='embed'?'text':'embed';save();
  await view(`${STYLE[x.style].emoji} Présentation : **${STYLE[x.style].label}**.${x.on?' '+resultText(await repost(i.guild,null,x.id),x):''}`);return true;
 }
 if(kind==='now'){
  if(!x.on){await view('⏸️ Ce message est en pause : active-le d’abord.');return true;}
  await defer(i);
  await view(resultText(await repost(i.guild,null,x.id),x));return true;
 }
 if(kind==='ch'){
  const cid=i.values?.[0];
  if(!cid||cid===x.channel){await view(cid?'📍 C’est déjà le salon de ce message.':'⛔ Choisis un salon.');return true;}
  const dup=stickyIn(v,cid);
  if(dup){await view(`⛔ <#${cid}> a déjà le message épinglé n°${dup.id}. Rien n’a changé.`);return true;}
  await defer(i);
  const before=x.channel;await unpublish(i.guild,x);x.channel=cid;save();
  await logTo(i.guild,s,`📌 ${i.user} a déplacé le message épinglé n°${x.id} de <#${before}> vers <#${cid}>.`);
  await view(`📍 Déplacé vers <#${cid}>.${x.on?' '+resultText(await repost(i.guild,null,x.id),x):''}`);return true;
 }
 if(kind==='del'){await view('',{confirmDelete:true});return true;}
 if(kind==='delok'){
  await defer(i);
  await unpublish(i.guild,x);v.list=v.list.filter(y=>y!==x);save();
  await logTo(i.guild,s,`📌 ${i.user} a supprimé le message épinglé n°${x.id} (<#${x.channel}>).`);
  await panel(`🗑️ Message épinglé n°${x.id} supprimé et retiré du salon.`);return true;
 }
 await view();return true;
}
