// V42 — Suggestions+.
// Réglage dans /config panneau → « Suggestions ». Identifiants des composants : ngidea:
// - un salon dédié reçoit toutes les suggestions, numérotées (n°1, n°2…) ;
// - votes 👍 / 👎 avec des boutons : un vote par membre, on peut changer d'avis ou retirer son vote ;
// - le staff donne un statut (✅ acceptée, 🛠️ en cours, ❌ refusée) avec une réponse facultative ;
//   l'auteur est prévenu en privé et tout est noté dans le salon des journaux ;
// - acceptée ou refusée : les votes sont fermés (le staff peut toujours changer le statut) ;
// - fil de discussion automatique sous chaque suggestion (facultatif) ;
// - anti-abus : délai entre deux suggestions d'un même membre, longueur minimale ;
// - quand Suggestions+ est actif, /suggestion, /communaute suggestion|idee et l'ancien panel /suggestions
//   envoient tous la suggestion dans le salon dédié (avant, elles restaient dans le salon où on tapait la commande).
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngidea:';
export const MAX_KEEP=1000;         // suggestions gardées par serveur (les plus anciennes déjà traitées partent en premier)
export const TEXT_MIN=10;
export const TEXT_MAX=1500;
export const REASON_MAX=500;
export const DEFAULT_COOLDOWN=5;    // minutes entre deux suggestions d'un même membre
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
export const isIdeaId=id=>typeof id==='string'&&id.startsWith(PREFIX);

export const STATUS={
 pending:{emoji:'🕒',label:'En attente',color:0x5865f2,dm:'est **en attente** d’un avis du staff'},
 progress:{emoji:'🛠️',label:'En cours',color:0xf0a030,dm:'est **en cours** : le staff s’en occupe'},
 accepted:{emoji:'✅',label:'Acceptée',color:0x57f287,dm:'a été **acceptée**'},
 refused:{emoji:'❌',label:'Refusée',color:0xed4245,dm:'a été **refusée**'},
};
const FINAL=new Set(['accepted','refused']);
const KIND_TO_STATUS={acc:'accepted',prog:'progress',ref:'refused',wait:'pending'};

// ---------- Données ----------
export function settings(s){
 const v=(s.suggestionsPlus&&typeof s.suggestionsPlus==='object'&&!Array.isArray(s.suggestionsPlus))?s.suggestionsPlus:(s.suggestionsPlus={});
 v.enabled=v.enabled===true;v.channel??=null;v.threads=v.threads===true;
 if(!Number.isInteger(v.cooldown)||v.cooldown<0||v.cooldown>1440)v.cooldown=DEFAULT_COOLDOWN;
 if(!Array.isArray(v.list))v.list=[];
 v.list=v.list.filter(x=>x&&typeof x==='object');
 for(const x of v.list){if(!STATUS[x.status])x.status='pending';if(!Array.isArray(x.up))x.up=[];if(!Array.isArray(x.down))x.down=[];}
 if(!Number.isInteger(v.seq)||v.seq<0)v.seq=0;
 v.seq=Math.max(v.seq,v.list.reduce((m,x)=>Math.max(m,Number(x.id)||0),0));
 if(!v.last||typeof v.last!=='object'||Array.isArray(v.last))v.last={};
 return v;
}
/** V47 : oublie les délais terminés (la liste ne grossit plus sans fin sur les grands serveurs). */
export function pruneLast(v,now=Date.now()){
 const keep=Math.max(v.cooldown,1)*60e3;
 for(const [u,t] of Object.entries(v.last))if(!(Number(t)>0)||now-Number(t)>keep)delete v.last[u];
}
/** Suggestions+ prend en charge les suggestions de ce serveur. */
export const isActive=s=>{const v=s?.suggestionsPlus;return !!(v&&v.enabled===true&&v.channel);};
export const findIdea=(v,id)=>v.list.find(x=>String(x.id)===String(id))||null;
export function counts(v){
 const c={pending:0,progress:0,accepted:0,refused:0};
 for(const x of v.list)c[x.status]=(c[x.status]||0)+1;
 return c;
}
export const score=x=>(x.up?.length||0)-(x.down?.length||0);
/** Les idées encore ouvertes (en attente ou en cours) les plus soutenues : ce que la communauté veut le plus. */
export function topOpen(v,n=3){
 return v.list.filter(x=>!FINAL.has(x.status)).sort((a,b)=>score(b)-score(a)||(b.up.length-a.up.length)||a.id-b.id).slice(0,n);
}
export function prune(v){
 if(v.list.length<=MAX_KEEP)return;
 const done=v.list.filter(x=>FINAL.has(x.status)).sort((a,b)=>(a.decidedAt||a.at||0)-(b.decidedAt||b.at||0));
 const drop=new Set(done.slice(0,v.list.length-MAX_KEEP));
 v.list=v.list.filter(x=>!drop.has(x));
}

/** Nettoie le texte d'une suggestion. Renvoie {text} ou {error}. */
export function cleanText(raw){
 const text=String(raw??'').replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();
 if(text.length<TEXT_MIN)return {error:`Ta suggestion est trop courte (${TEXT_MIN} caractères minimum). Explique ton idée en une phrase.`};
 if(text.length>TEXT_MAX)return {error:`Ta suggestion est trop longue (${TEXT_MAX} caractères maximum).`};
 return {text};
}
/** Raison pour laquelle ce membre ne peut pas proposer maintenant, ou null. */
export function cannotSuggest(v,userId,now=Date.now()){
 if(!v.enabled)return 'Les suggestions ne sont pas activées sur ce serveur.';
 if(!v.channel)return 'Aucun salon des suggestions n’a été choisi. Préviens un administrateur.';
 const last=Number(v.last[userId])||0;const ready=last+v.cooldown*60e3;
 if(v.cooldown>0&&ready>now)return `Tu as déjà proposé une idée il y a peu. Tu pourras en envoyer une nouvelle <t:${Math.ceil(ready/1000)}:R>.`;
 if(v.list.length>=MAX_KEEP&&!v.list.some(x=>FINAL.has(x.status)))return 'Trop de suggestions en attente sur ce serveur : le staff doit d’abord en traiter.';
 return null;
}
/** Vote 👍 (up) ou 👎 (down). Recliquer retire le vote, cliquer sur l'autre change d'avis. Renvoie {ok,text}. */
export function vote(idea,userId,dir){
 if(FINAL.has(idea.status))return {ok:false,text:`Les votes sont fermés : cette suggestion est ${STATUS[idea.status].label.toLowerCase()}.`};
 const mine=dir==='up'?idea.up:idea.down,other=dir==='up'?idea.down:idea.up;
 if(mine.includes(userId)){mine.splice(mine.indexOf(userId),1);return {ok:true,text:'Vote retiré.'};}
 const k=other.indexOf(userId);if(k>=0)other.splice(k,1);
 mine.push(userId);
 return {ok:true,text:dir==='up'?'👍 Vote pour enregistré.':'👎 Vote contre enregistré.'};
}
/** Change le statut (sans toucher à Discord). Renvoie {ok,text}. */
export function setStatus(idea,status,by,reason='',now=Date.now()){
 if(!STATUS[status])return {ok:false,text:'Statut inconnu.'};
 const why=String(reason||'').replace(/\s+/g,' ').trim().slice(0,REASON_MAX);
 if(idea.status===status&&!why)return {ok:false,text:`Cette suggestion est déjà « ${STATUS[status].label} ».`};
 idea.status=status;idea.by=by;idea.decidedAt=now;idea.reason=why||null;
 return {ok:true,text:`${STATUS[status].emoji} Suggestion n°${idea.id} : **${STATUS[status].label}**.`};
}

// ---------- Permissions ----------
/** Peut donner un statut : Gérer le serveur, Gérer les messages, ou rôle du staff du serveur. */
export function isReviewer(i,s){
 const p=i.memberPermissions;
 if(p?.has?.(P.ManageGuild)||p?.has?.(P.ManageMessages))return true;
 const staff=s.config?.staffRole;const roles=i.member?.roles;
 if(!staff||!roles)return false;
 return Array.isArray(roles)?roles.includes(staff):!!roles.cache?.has?.(staff);
}
export function botCan(channel,guild,{threads=false}={}){
 const me=guild?.members?.me;if(!channel)return {ok:false,error:'salon introuvable'};
 if(typeof channel.send!=='function')return {ok:false,error:'ce salon ne reçoit pas de messages'};
 if(!me||typeof channel.permissionsFor!=='function')return {ok:true};
 const perms=channel.permissionsFor(me);
 const need=[[P.ViewChannel,'Voir le salon'],[P.SendMessages,'Envoyer des messages'],[P.EmbedLinks,'Intégrer des liens']];
 if(threads)need.push([P.CreatePublicThreads,'Créer des fils publics']);
 const miss=need.filter(([f])=>!perms?.has?.(f)).map(([,n])=>n);
 return miss.length?{ok:false,error:`il manque à NexGuard : ${miss.join(', ')}`}:{ok:true};
}

// ---------- Vues ----------
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
const link=(gid,x)=>x.msg?.channel&&x.msg?.message?`https://discord.com/channels/${gid}/${x.msg.channel}/${x.msg.message}`:null;
function bar(up,down){
 const total=up+down;if(!total)return 'Aucun vote pour le moment';
 const pct=Math.round(up/total*100);const full=Math.round(pct/10);
 return `${'🟩'.repeat(full)}${'🟥'.repeat(10-full)} ${pct} % pour`;
}

/** Message public de la suggestion dans le salon dédié. */
export function ideaView(x){
 const st=STATUS[x.status]||STATUS.pending;const up=x.up.length,down=x.down.length;const closed=FINAL.has(x.status);
 const fields=[
  {name:'👤 Proposée par',value:`<@${x.user}>`,inline:true},
  {name:`${st.emoji} Statut`,value:st.label,inline:true},
  {name:`📊 Votes (${up+down})`,value:`👍 ${up} · 👎 ${down}\n${bar(up,down)}${closed?'\n🔒 Votes fermés':''}`,inline:false}];
 if(x.status!=='pending'||x.reason){
  fields.push({name:'🧑‍⚖️ Réponse du staff',value:`${x.by?`<@${x.by}>`:'Le staff'}${x.decidedAt?` · ${ts(x.decidedAt,'R')}`:''}\n${x.reason||'_Pas de commentaire._'}`.slice(0,1024),inline:false});
 }
 const e=new EmbedBuilder().setColor(st.color).setTitle(`💡 Suggestion n°${x.id}`)
  .setDescription(String(x.text||'').slice(0,TEXT_MAX)).setFields(fields)
  .setFooter({text:'Suggestions • NexGuard • vote avec les boutons'}).setTimestamp(x.at||Date.now());
 const btn=(k,emoji,label,style,disabled=false)=>new ButtonBuilder().setCustomId(`${PREFIX}${k}:${x.id}`).setEmoji(emoji).setLabel(label).setStyle(style).setDisabled(disabled);
 return {embeds:[e],allowedMentions:{parse:[]},components:[
  new ActionRowBuilder().addComponents(
   btn('up','👍',String(up),ButtonStyle.Success,closed),
   btn('down','👎',String(down),ButtonStyle.Danger,closed)),
  new ActionRowBuilder().addComponents(
   btn('acc','✅','Accepter',ButtonStyle.Secondary,x.status==='accepted'),
   btn('prog','🛠️','En cours',ButtonStyle.Secondary,x.status==='progress'),
   btn('ref','❌','Refuser',ButtonStyle.Secondary,x.status==='refused'),
   btn('wait','🕒','En attente',ButtonStyle.Secondary,x.status==='pending'))]};
}

/** Message avec le bouton « Proposer une idée ». */
export function publicView(v,guildName=''){
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('💡 Boîte à idées')
  .setDescription([
   `Une idée pour améliorer ${guildName?`**${guildName}**`:'le serveur'} ? Clique sur **Proposer une idée** !`,'',
   v.channel?`📌 Elle sera publiée dans <#${v.channel}> avec un numéro`:'',
   '👍 👎 Tout le monde peut voter (un vote par personne, modifiable)',
   '🧑‍⚖️ Le staff répond : acceptée, en cours ou refusée',
   '📨 Tu es prévenu en privé quand le statut change : garde tes MP ouverts',
   v.cooldown>0?`⏳ Une idée toutes les ${v.cooldown} minute(s) par membre`:''].filter(Boolean).join('\n'))
  .setFooter({text:'Suggestions • NexGuard'});
 return {embeds:[e],allowedMentions:{parse:[]},components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}new`).setEmoji('💡').setLabel('Proposer une idée').setStyle(ButtonStyle.Primary))]};
}

export function newModal(){
 return new ModalBuilder().setCustomId(`${PREFIX}submit`).setTitle('Proposer une idée').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('text').setLabel('Ton idée (explique-la clairement)').setStyle(TextInputStyle.Paragraph)
   .setRequired(true).setMinLength(TEXT_MIN).setMaxLength(TEXT_MAX).setPlaceholder('Ex. : ajouter un salon pour partager nos créations, avec un concours chaque mois.')));
}
export function statusModal(id,status){
 const st=STATUS[status];
 return new ModalBuilder().setCustomId(`${PREFIX}st:${id}:${status}`).setTitle(`n°${id} : ${st.label}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Réponse à l’auteur (facultatif)').setStyle(TextInputStyle.Paragraph)
   .setRequired(false).setMaxLength(REASON_MAX).setPlaceholder(status==='refused'?'Merci ! Ce n’est pas possible pour le moment, car…':'Merci pour l’idée ! On s’en occupe.')));
}
export function cooldownModal(v){
 return new ModalBuilder().setCustomId(`${PREFIX}cdsubmit`).setTitle('Suggestions : délai').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('cooldown').setLabel('Minutes entre 2 idées d’un membre (0-1440)')
   .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(4).setValue(String(v.cooldown))));
}
export function parseCooldown(raw){
 const t=String(raw??'').trim();const n=t===''?DEFAULT_COOLDOWN:Number(t);
 if(!Number.isInteger(n)||n<0||n>1440)return {error:'Le délai doit être un nombre entier de minutes entre 0 et 1440 (24 h).'};
 return {cooldown:n};
}

const on=b=>b?'🟢':'🔴';
export function panelView(guild,s,notice=''){
 const v=settings(s);const c=counts(v);const top=topOpen(v,3);const gid=guild?.id;
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('💡 Suggestions+').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'Les membres proposent leurs idées, **votent** 👍 / 👎 et le staff donne un **statut** (acceptée, en cours, refusée). L’auteur est prévenu **en privé**.','',
   `${on(v.enabled)} **État** : ${v.enabled?(v.channel?'actif':'actif, mais **aucun salon choisi**'):'désactivé'}`,
   `📌 **Salon des suggestions** : ${v.channel?`<#${v.channel}>`:'aucun — choisis-le ci-dessous'}`,
   `🧵 **Fil de discussion sous chaque idée** : ${v.threads?'oui':'non'}`,
   `⏳ **Délai entre deux idées d’un membre** : ${v.cooldown?`${v.cooldown} min`:'aucun'}`,
   `🧑‍⚖️ **Qui donne un statut** : Gérer le serveur, Gérer les messages${s.config?.staffRole?` ou <@&${s.config.staffRole}>`:''}`,
   `🔁 **Commandes reliées** : /suggestion, /communaute suggestion et idee, panel /suggestions${v.enabled&&v.channel?' → tout arrive dans le salon choisi':' (actives quand Suggestions+ est activé)'}`,
   '',`📊 **${c.pending}** en attente · **${c.progress}** en cours · **${c.accepted}** acceptée(s) · **${c.refused}** refusée(s)`,
   ...(top.length?['','🔥 **Les plus demandées (encore ouvertes)**',...top.map(x=>{const l=link(gid,x);return `n°${x.id} · 👍 ${x.up.length} 👎 ${x.down.length} · ${String(x.text).replace(/\s+/g,' ').slice(0,60)}${l?` · [voir](${l})`:''}`;})]:[]),
   v.lastError?`\n⚠️ **Dernier problème** : ${v.lastError}`:'',
   '','💡 Ouvre ce panneau dans le salon où tu veux le bouton **Proposer une idée**, puis clique sur **Publier le bouton ici**.'].filter(x=>x!=='').join('\n').slice(0,4000));
 const ch=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch`).setPlaceholder('📌 Salon où les suggestions sont publiées').setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
 if(v.channel)ch.setDefaultChannels(v.channel);
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(ch),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}toggle`).setEmoji(v.enabled?'⏸️':'▶️').setLabel(v.enabled?'Désactiver':'Activer').setStyle(v.enabled?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}thread`).setEmoji('🧵').setLabel(v.threads?'Fils : oui':'Fils : non').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}cd`).setEmoji('⏳').setLabel('Délai').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}post`).setEmoji('📢').setLabel('Publier le bouton ici').setStyle(ButtonStyle.Success)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))]};
}

// ---------- Discord ----------
async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
async function dmUser(guild,userId,text){
 try{const u=await guild?.client?.users?.fetch?.(userId);if(!u?.send)return false;await u.send({content:String(text).slice(0,1900),allowedMentions:{parse:[]}});return true;}catch{return false;}
}
/** Remet à jour le message public d'une suggestion (après un changement fait ailleurs que sur ce message). */
export async function refreshIdea(guild,x){
 if(!x.msg?.channel||!x.msg?.message)return false;
 const c=await getChannel(guild,x.msg.channel);
 const m=await c?.messages?.fetch?.(x.msg.message).catch(()=>null);
 if(!m?.edit)return false;
 return !!(await m.edit(ideaView(x)).catch(()=>null));
}

/**
 * Crée une suggestion et la publie dans le salon dédié. Ne répond pas à l'interaction.
 * Renvoie {ok:true,idea,url,text} ou {ok:false,text}.
 */
export async function createIdea(guild,s,user,raw,now=Date.now()){
 const v=settings(s);
 const why=cannotSuggest(v,user.id,now);if(why)return {ok:false,text:`⛔ ${why}`};
 const t=cleanText(raw);if(t.error)return {ok:false,text:`⛔ ${t.error}`};
 const ch=await getChannel(guild,v.channel);const can=botCan(ch,guild);
 if(!can.ok){v.lastError=`salon des suggestions : ${can.error}`;save();return {ok:false,text:'⛔ Ta suggestion n’a pas pu être publiée (problème de réglage du serveur). Préviens un administrateur.'};}
 // Enregistrée AVANT l'envoi : deux envois rapides ne créent jamais deux fois la même idée.
 const idea={id:++v.seq,user:user.id,tag:String(user.username||'').slice(0,40),text:t.text,at:now,status:'pending',up:[],down:[]};
 v.list.push(idea);v.last[user.id]=now;save();
 let msg;
 try{msg=await ch.send(ideaView(idea));}
 catch(e){v.list=v.list.filter(x=>x!==idea);delete v.last[user.id];v.lastError=`envoi impossible : ${String(e?.message||e).slice(0,150)}`;save();
  return {ok:false,text:'⛔ Ta suggestion n’a pas pu être publiée (NexGuard ne peut pas écrire dans le salon des suggestions). Préviens un administrateur.'};}
 idea.msg={channel:ch.id,message:msg?.id||null};delete v.lastError;pruneLast(v,now);v.last[user.id]=now;
 if(v.threads&&msg?.startThread&&botCan(ch,guild,{threads:true}).ok){
  const th=await msg.startThread({name:`💡 n°${idea.id} — ${t.text.replace(/\s+/g,' ').slice(0,80)}`.slice(0,100),autoArchiveDuration:10080,reason:`Suggestion n°${idea.id}`}).catch(()=>null);
  if(th?.id)idea.thread=th.id;
 }
 prune(v);save();
 await logTo(guild,s,`💡 Nouvelle suggestion n°${idea.id} de <@${user.id}> dans <#${ch.id}>.`);
 const url=msg?.url||link(guild?.id,idea);
 return {ok:true,idea,url,text:`✅ **Suggestion n°${idea.id} publiée** dans <#${ch.id}>${url?` : ${url}`:''}. Tu seras prévenu en privé quand le staff donnera son avis.`};
}

const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
async function createFromInteraction(i,s,raw){
 if(!i.deferred&&!i.replied)await i.deferReply?.({flags:MessageFlags.Ephemeral})?.catch?.(()=>{});
 const r=await createIdea(i.guild,s,i.user,raw);
 if(i.deferred&&i.editReply)await i.editReply({content:r.text,allowedMentions:{parse:[]}}).catch(()=>{});else await say(i,r.text);
 return true;
}

// ---------- Point d'entrée ----------
export async function handleSuggestionsPlus(i){
 const s=getGuild(i.guildId);s.config??={};
 // Commandes et panel existants : redirigés vers Suggestions+ seulement quand il est actif.
 if(i.isChatInputCommand?.()){
  const name=i.commandName;let sub=null;
  if(name==='communaute'){try{sub=i.options.getSubcommand(false);}catch{sub=null;}}
  if(!(name==='suggestion'||(name==='communaute'&&(sub==='suggestion'||sub==='idee'))))return false;
  if(!isActive(s))return false;
  return createFromInteraction(i,s,i.options.getString('texte'));
 }
 if(i.isModalSubmit?.()&&i.customId==='ngsuggest:submit'){
  if(!isActive(s))return false;
  let raw='';try{raw=i.fields.getTextInputValue('idea');}catch{}
  return createFromInteraction(i,s,raw);
 }
 const id=i.customId;if(!isIdeaId(id))return false;
 const v=settings(s);
 const [,kind,arg,extra]=id.split(':');
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};

 // --- Membres ---
 if(kind==='new'){
  const why=cannotSuggest(v,i.user.id);
  if(why){await say(i,`⛔ ${why}`);return true;}
  await i.showModal(newModal());return true;
 }
 if(kind==='submit')return createFromInteraction(i,s,f('text'));
 if(kind==='up'||kind==='down'){
  const x=findIdea(v,arg);
  if(!x){await say(i,'⛔ Suggestion introuvable (trop ancienne ?).');return true;}
  const r=vote(x,i.user.id,kind);
  if(!r.ok){await say(i,`🔒 ${r.text}`);await i.message?.edit?.(ideaView(x)).catch(()=>{});return true;}
  save();await i.update(ideaView(x));return true;
 }

 // --- Staff : statut ---
 if(Object.hasOwn(KIND_TO_STATUS,kind)||kind==='st'){
  if(!isReviewer(i,s)){await say(i,'⛔ Seul le staff (rôle du staff, **Gérer les messages** ou **Gérer le serveur**) peut donner un statut. Toi, tu peux voter avec 👍 ou 👎 !');return true;}
  const x=findIdea(v,arg);
  if(!x){await say(i,'⛔ Suggestion introuvable (trop ancienne ?).');return true;}
  if(kind!=='st'){await i.showModal(statusModal(x.id,KIND_TO_STATUS[kind]));return true;}
  const status=STATUS[extra]?extra:null;
  if(!status){await say(i,'⛔ Statut inconnu.');return true;}
  const r=setStatus(x,status,i.user.id,f('reason'));
  if(!r.ok){await say(i,`ℹ️ ${r.text}`);return true;}
  save();
  if(i.isFromMessage?.()&&i.message?.id===x.msg?.message)await i.update(ideaView(x)).catch(()=>{});else await refreshIdea(i.guild,x);
  const st=STATUS[status];
  x.dm=await dmUser(i.guild,x.user,[`${st.emoji} Ta suggestion n°${x.id} sur **${i.guild?.name||'le serveur'}** ${st.dm}.`,
   `> ${String(x.text).replace(/\s+/g,' ').slice(0,200)}`,
   x.reason?`📝 Réponse du staff : ${x.reason}`:'',
   link(i.guildId,x)?`🔗 ${link(i.guildId,x)}`:''].filter(Boolean).join('\n'));
  save();
  await say(i,`${r.text}${x.dm?' L’auteur a été prévenu en privé.':' ⚠️ L’auteur a ses messages privés fermés : il verra le statut sur la suggestion.'}`);
  await logTo(i.guild,s,`💡 ${i.user} a passé la suggestion n°${x.id} de <@${x.user}> en **${st.label}**${x.reason?` — ${x.reason}`:''}.`);
  return true;
 }

 // --- Administrateurs : réglages ---
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler les suggestions.');return true;}
 if(kind==='open'){await show(i,panelView(i.guild,s));return true;}
 if(kind==='cd'){await i.showModal(cooldownModal(v));return true;}
 if(kind==='cdsubmit'){
  const r=parseCooldown(f('cooldown'));
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  v.cooldown=r.cooldown;save();
  await show(i,panelView(i.guild,s,`✅ Délai enregistré : ${r.cooldown?`${r.cooldown} minute(s)`:'aucun'} entre deux idées d’un même membre.`));return true;
 }
 if(kind==='ch'){
  const cid=i.values?.[0];const c=await getChannel(i.guild,cid);const can=botCan(c,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible d’utiliser <#${cid}> : ${can.error}.`));return true;}
  v.channel=cid;delete v.lastError;save();
  await logTo(i.guild,s,`💡 ${i.user} a choisi <#${cid}> comme salon des suggestions.`);
  await show(i,panelView(i.guild,s,`✅ Les suggestions seront publiées dans <#${cid}>.${v.enabled?'':' Clique sur **Activer** quand tout est prêt.'}`));return true;
 }
 if(kind==='toggle'){
  if(!v.enabled&&!v.channel){await show(i,panelView(i.guild,s,'⛔ Choisis d’abord le salon des suggestions (menu ci-dessus).'));return true;}
  v.enabled=!v.enabled;save();
  await logTo(i.guild,s,`💡 ${i.user} a ${v.enabled?'activé':'désactivé'} Suggestions+.`);
  await show(i,panelView(i.guild,s,v.enabled?'▶️ Suggestions+ actif. Publie le bouton **Proposer une idée** où tu veux.':'⏸️ Suggestions+ désactivé. Les suggestions déjà publiées gardent leurs votes ; les commandes reprennent leur ancien fonctionnement.'));return true;
 }
 if(kind==='thread'){
  if(!v.threads&&v.channel){
   const c=await getChannel(i.guild,v.channel);const can=botCan(c,i.guild,{threads:true});
   if(c&&!can.ok){await show(i,panelView(i.guild,s,`⛔ Fils impossibles dans <#${v.channel}> : ${can.error}.`));return true;}
  }
  v.threads=!v.threads;save();
  await show(i,panelView(i.guild,s,v.threads?'🧵 Un fil de discussion sera ouvert sous chaque nouvelle suggestion.':'🧵 Plus de fil automatique sous les nouvelles suggestions.'));return true;
 }
 if(kind==='post'){
  const target=i.channel;const can=botCan(target,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible de publier ici : ${can.error}.`));return true;}
  try{await target.send(publicView(v,i.guild?.name||''));}
  catch(e){await show(i,panelView(i.guild,s,`⛔ Publication impossible : ${String(e?.message||e).slice(0,150)}.`));return true;}
  await logTo(i.guild,s,`💡 ${i.user} a publié le bouton des suggestions dans <#${target.id}>.`);
  await show(i,panelView(i.guild,s,`✅ Bouton **Proposer une idée** publié dans <#${target.id}>.${v.enabled&&v.channel?'':' ⚠️ Suggestions+ n’est pas encore actif : choisis le salon puis clique sur **Activer**.'}`));return true;
 }
 await show(i,panelView(i.guild,s));return true;
}
