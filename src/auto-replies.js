// V43 — Réponses automatiques.
// Réglage dans /config panneau → « Réponses auto ». Identifiants des composants : ngar:
// - le staff crée jusqu'à 25 réponses ; chacune a 1 à 10 mots déclencheurs et le texte que NexGuard répond ;
// - 4 façons de reconnaître un déclencheur : mot entier (par défaut), contient, message exact, début du message ;
//   majuscules et accents ignorés (« Où est le règlement » = « ou est le reglement ») ;
// - la réponse peut répondre au message ou être envoyée simplement dans le salon ;
// - salons au choix (vide = partout), délai anti-spam par réponse et par salon, une seule réponse par message ;
// - variables : {membre} (mention), {pseudo}, {serveur}, {salon}, {membres} ;
// - aucune mention de masse possible (@everyone, rôles) : seul l'auteur peut être mentionné avec {membre} ;
// - les tickets sont ignorés par défaut (ils ont déjà leur FAQ), le staff peut être ignoré ;
// - bouton « Tester un message » : montre quelle réponse partirait, sans rien envoyer.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngar:';
export const MAX_RULES=25;          // un menu déroulant Discord montre 25 choix
export const MAX_TRIGGERS=10;
export const TRIGGER_MIN=2;
export const TRIGGER_MAX=60;
export const REPLY_MAX=1500;
export const MAX_CHANNELS=10;
export const DEFAULT_COOLDOWN=30;   // secondes entre deux réponses identiques dans un même salon
export const MAX_COOLDOWN=3600;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
export const isAutoReplyId=id=>typeof id==='string'&&id.startsWith(PREFIX);

export const MATCH={
 word:{emoji:'🔤',label:'Mot entier',help:'le mot ou la phrase apparaît dans le message (« prix » ne réagit pas à « surprix »)'},
 contains:{emoji:'🔎',label:'Contient',help:'le texte apparaît n’importe où, même au milieu d’un mot'},
 exact:{emoji:'🎯',label:'Message exact',help:'le message entier est exactement le déclencheur'},
 start:{emoji:'▶️',label:'Début du message',help:'le message commence par le déclencheur'},
};
const MATCH_ORDER=['word','contains','exact','start'];
export const MODE={
 reply:{emoji:'↩️',label:'Répond au message'},
 channel:{emoji:'💬',label:'Message dans le salon'},
};

// ---------- Données ----------
const clampInt=(n,min,max,def)=>Number.isInteger(n)&&n>=min&&n<=max?n:def;
export function settings(s){
 const v=(s.autoReplies&&typeof s.autoReplies==='object'&&!Array.isArray(s.autoReplies))?s.autoReplies:(s.autoReplies={});
 v.enabled=v.enabled===true;v.ignoreTickets=v.ignoreTickets!==false;v.ignoreStaff=v.ignoreStaff===true;
 if(!Array.isArray(v.list))v.list=[];
 v.list=v.list.filter(x=>x&&typeof x==='object'&&Array.isArray(x.triggers)&&x.triggers.length&&typeof x.reply==='string'&&x.reply.trim());
 for(const x of v.list){
  x.triggers=x.triggers.map(t=>String(t)).filter(Boolean).slice(0,MAX_TRIGGERS);
  if(!MATCH[x.match])x.match='word';if(!MODE[x.mode])x.mode='reply';
  x.on=x.on!==false;x.channels=Array.isArray(x.channels)?x.channels.filter(c=>typeof c==='string').slice(0,MAX_CHANNELS):[];
  x.cooldown=clampInt(x.cooldown,0,MAX_COOLDOWN,DEFAULT_COOLDOWN);x.uses=Number.isInteger(x.uses)&&x.uses>0?x.uses:0;
 }
 if(!Number.isInteger(v.seq)||v.seq<0)v.seq=0;
 v.seq=Math.max(v.seq,v.list.reduce((m,x)=>Math.max(m,Number(x.id)||0),0));
 for(const x of v.list)if(!Number.isInteger(x.id)||x.id<1)x.id=++v.seq;
 return v;
}
export const isActive=s=>{const v=s?.autoReplies;return !!(v&&v.enabled===true&&Array.isArray(v.list)&&v.list.some(x=>x&&x.on!==false));};
export const findRule=(v,id)=>v.list.find(x=>String(x.id)===String(id))||null;

/** Minuscules, sans accents, ponctuation remplacée par des espaces (pour comparer sans se soucier de l'écriture). */
export function normalize(t){
 return String(t??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .replace(/[’'`]/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').trim();
}
/** Découpe la saisie du staff (virgules ou retours à la ligne). Renvoie {triggers} ou {error}. */
export function parseTriggers(raw){
 const parts=String(raw??'').split(/[,\n;]+/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
 const seen=new Set(),out=[];
 for(const p of parts){
  if(p.length<TRIGGER_MIN)return {error:`« ${p} » est trop court (${TRIGGER_MIN} caractères minimum).`};
  if(p.length>TRIGGER_MAX)return {error:`Un déclencheur fait ${TRIGGER_MAX} caractères maximum.`};
  const n=normalize(p);if(!n)return {error:`« ${p.slice(0,30)} » ne contient ni lettre ni chiffre.`};
  if(!seen.has(n)){seen.add(n);out.push(p);}
 }
 if(!out.length)return {error:'Écris au moins un mot déclencheur (séparés par des virgules).'};
 if(out.length>MAX_TRIGGERS)return {error:`${MAX_TRIGGERS} mots déclencheurs maximum par réponse.`};
 return {triggers:out};
}
export function cleanReply(raw){
 const text=String(raw??'').replace(/\r/g,'').replace(/\n{4,}/g,'\n\n\n').trim();
 if(!text)return {error:'La réponse de NexGuard ne peut pas être vide.'};
 if(text.length>REPLY_MAX)return {error:`La réponse fait ${REPLY_MAX} caractères maximum.`};
 return {text};
}
export function parseCooldown(raw){
 const t=String(raw??'').trim();const n=t===''?DEFAULT_COOLDOWN:Number(t);
 if(!Number.isInteger(n)||n<0||n>MAX_COOLDOWN)return {error:`Le délai doit être un nombre entier de secondes entre 0 et ${MAX_COOLDOWN} (1 h).`};
 return {cooldown:n};
}
/** Un déclencheur déjà utilisé par une autre réponse (sinon on ne saurait pas laquelle part). */
export function conflict(v,triggers,exceptId=null){
 const mine=new Set(triggers.map(normalize));
 for(const x of v.list){if(String(x.id)===String(exceptId))continue;const t=x.triggers.find(k=>mine.has(normalize(k)));if(t)return {rule:x,trigger:t};}
 return null;
}

/** Le déclencheur reconnu dans ce texte pour cette réponse, ou null. */
export function matchRule(rule,content){
 const msg=normalize(content);if(!msg)return null;
 for(const t of rule.triggers){
  const k=normalize(t);if(!k)continue;
  if(rule.match==='contains'?msg.includes(k)
   :rule.match==='exact'?msg===k
   :rule.match==='start'?msg===k||msg.startsWith(k+' ')
   :(' '+msg+' ').includes(' '+k+' '))return t;
 }
 return null;
}
export function ruleAllowedIn(rule,channelId,parentId=null){
 if(!rule.channels.length)return true;
 return rule.channels.includes(channelId)||(!!parentId&&rule.channels.includes(parentId));
}
/** Première réponse active qui correspond au message dans ce salon : {rule,trigger} ou null. */
export function findMatch(v,content,channelId,parentId=null){
 for(const rule of v.list){
  if(!rule.on||!ruleAllowedIn(rule,channelId,parentId))continue;
  const t=matchRule(rule,content);if(t)return {rule,trigger:t};
 }
 return null;
}
/** Remplace les variables. Renvoie {content,mentionAuthor}. */
export function fill(text,{userId='',name='',guildName='',channelId='',memberCount=null}={}){
 const mentionAuthor=/\{membre\}/i.test(text);
 const content=String(text)
  .replace(/\{membre\}/gi,userId?`<@${userId}>`:name)
  .replace(/\{pseudo\}/gi,name).replace(/\{serveur\}/gi,guildName)
  .replace(/\{salon\}/gi,channelId?`<#${channelId}>`:'ce salon')
  .replace(/\{membres\}/gi,memberCount!=null?Number(memberCount).toLocaleString('fr-FR'):'?')
  .slice(0,2000);
 return {content,mentionAuthor};
}

// Délai anti-spam : en mémoire (une réponse identique au plus toutes les N secondes dans un salon).
const lastSent=new Map();
export function onCooldown(gid,rule,channelId,now=Date.now()){
 if(!rule.cooldown)return false;
 const at=lastSent.get(`${gid}:${rule.id}:${channelId}`)||0;
 return now-at<rule.cooldown*1000;
}
export function markSent(gid,rule,channelId,now=Date.now()){
 lastSent.set(`${gid}:${rule.id}:${channelId}`,now);
 if(lastSent.size>5000)for(const [k,t] of lastSent)if(now-t>MAX_COOLDOWN*1000)lastSent.delete(k);
}
export const _resetCooldowns=()=>lastSent.clear();

// ---------- Permissions ----------
function isStaff(member,s){
 const p=member?.permissions;
 if(p?.has?.(P.ManageMessages)||p?.has?.(P.ManageGuild))return true;
 const staff=s.config?.staffRole;const roles=member?.roles;
 if(!staff||!roles)return false;
 return Array.isArray(roles)?roles.includes(staff):!!roles.cache?.has?.(staff);
}
/** NexGuard peut-il répondre dans ce salon ? {send,reply} */
export function botCan(channel,guild){
 const me=guild?.members?.me;
 if(!channel||typeof channel.send!=='function')return {send:false,reply:false};
 if(!me||typeof channel.permissionsFor!=='function')return {send:true,reply:true};
 const perms=channel.permissionsFor(me);
 const isThread=typeof channel.isThread==='function'&&channel.isThread();
 const send=!!perms?.has?.(P.ViewChannel)&&!!perms?.has?.(isThread?P.SendMessagesInThreads:P.SendMessages);
 return {send,reply:send&&!!perms?.has?.(P.ReadMessageHistory)};
}

// ---------- Messages des membres ----------
/** Appelé pour chaque message (après l'AutoMod). Renvoie true si NexGuard a répondu. */
export async function onAutoReply(m,now=Date.now()){
 if(!m?.guild||m.author?.bot||m.webhookId)return false;
 const s=getGuild(m.guild.id);const v=s.autoReplies;
 if(!v||v.enabled!==true||!Array.isArray(v.list)||!v.list.length)return false;
 const content=String(m.content||'');if(!content.trim())return false;
 settings(s);
 if(v.ignoreTickets&&(s.tickets?.[m.channelId]||s.tickets?.[m.channel?.parentId]))return false;
 // V47 : jamais dans le salon du jeu du compteur (une réponse au milieu des nombres gênerait la partie).
 if(s.counting?.on===true&&s.counting.channel&&s.counting.channel===m.channelId)return false;
 if(v.ignoreStaff&&isStaff(m.member,s))return false;
 const found=findMatch(v,content,m.channelId,m.channel?.parentId||null);if(!found)return false;
 const {rule}=found;
 if(onCooldown(m.guild.id,rule,m.channelId,now))return false;
 const can=botCan(m.channel,m.guild);
 if(!can.send){
  if(v.lastError?.at==null||now-v.lastError.at>3600e3){v.lastError={at:now,text:`impossible de répondre dans <#${m.channelId}> : il manque à NexGuard « Voir le salon » ou « Envoyer des messages »`};save();}
  return false;
 }
 markSent(m.guild.id,rule,m.channelId,now);
 const {content:out,mentionAuthor}=fill(rule.reply,{userId:m.author.id,name:m.member?.displayName||m.author.globalName||m.author.username||'',guildName:m.guild.name||'',channelId:m.channelId,memberCount:m.guild.memberCount??null});
 const allowedMentions={parse:[],users:mentionAuthor?[m.author.id]:[],repliedUser:false};
 try{
  if(rule.mode==='reply'&&can.reply&&typeof m.reply==='function')await m.reply({content:out,allowedMentions});
  else await m.channel.send({content:out,allowedMentions});
 }catch(e){v.lastError={at:now,text:`envoi impossible dans <#${m.channelId}> : ${String(e?.message||e).slice(0,150)}`};save();return false;}
 rule.uses=(rule.uses||0)+1;rule.lastAt=now;save();
 return true;
}

// ---------- Vues ----------
const on=b=>b?'🟢':'🔴';
const one=t=>String(t).replace(/\s+/g,' ').trim();
const trigList=x=>x.triggers.map(t=>`« ${t} »`).join(', ');
const where=x=>x.channels.length?x.channels.map(c=>`<#${c}>`).join(' '):'partout';

export function panelView(guild,s,notice=''){
 const v=settings(s);
 const lines=v.list.map(x=>`${on(x.on)} **n°${x.id}** ${MATCH[x.match].emoji} ${one(trigList(x)).slice(0,80)} → ${one(x.reply).slice(0,50)}${x.reply.length>50?'…':''} · ${x.uses} fois`);
 const desc=[
  'NexGuard répond **tout seul** quand un membre écrit un mot choisi par le staff (ex. « règlement », « comment avoir le rôle »). Idéal pour les questions qui reviennent tout le temps.','',
  `${on(v.enabled)} **État** : ${v.enabled?'actif':'désactivé'} · **${v.list.filter(x=>x.on).length}** réponse(s) active(s) sur ${v.list.length}/${MAX_RULES}`,
  `🎫 **Tickets** : ${v.ignoreTickets?'ignorés (ils ont déjà leur FAQ)':'NexGuard y répond aussi'}`,
  `🧑‍💼 **Messages du staff** : ${v.ignoreStaff?'ignorés':'NexGuard y répond aussi'}`,
  '🔒 Aucune mention @everyone ni de rôle n’est jamais envoyée · une seule réponse par message',
  '✏️ Variables : `{membre}` `{pseudo}` `{serveur}` `{salon}` `{membres}`',
  '',lines.length?'**Tes réponses**':'_Aucune réponse pour le moment : clique sur **Ajouter**._'];
 let text=desc.join('\n');
 for(const l of lines){if(text.length+l.length+60>3900){text+=`\n… et ${lines.length-lines.indexOf(l)} autre(s)`;break;}text+='\n'+l;}
 if(v.lastError?.text)text+=`\n\n⚠️ **Dernier problème** (<t:${Math.floor(v.lastError.at/1000)}:R>) : ${v.lastError.text}`;
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('🤖 Réponses automatiques').setDescription(text.slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[];
 if(v.list.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('✏️ Modifier une réponse…')
  .addOptions(v.list.slice(0,MAX_RULES).map(x=>({label:`n°${x.id} · ${one(x.triggers.join(', '))}`.slice(0,100),value:String(x.id),description:one(x.reply).slice(0,100),emoji:x.on?'🟢':'🔴'})))));
 rows.push(new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}toggle`).setEmoji(v.enabled?'⏸️':'▶️').setLabel(v.enabled?'Désactiver':'Activer').setStyle(v.enabled?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}add`).setEmoji('➕').setLabel('Ajouter').setStyle(ButtonStyle.Primary).setDisabled(v.list.length>=MAX_RULES),
  new ButtonBuilder().setCustomId(`${PREFIX}try`).setEmoji('🧪').setLabel('Tester un message').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}tix`).setEmoji('🎫').setLabel(v.ignoreTickets?'Tickets : ignorés':'Tickets : réponses').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}staff`).setEmoji('🧑‍💼').setLabel(v.ignoreStaff?'Staff : ignoré':'Staff : réponses').setStyle(ButtonStyle.Secondary)));
 rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary)));
 return {content:notice||null,embeds:[e],components:rows};
}

export function ruleView(guild,s,x,notice='',{confirmDelete=false}={}){
 const e=new EmbedBuilder().setColor(x.on?0x57f287:0x99aab5).setTitle(`🤖 Réponse automatique n°${x.id}`)
  .setDescription([
   `${on(x.on)} **État** : ${x.on?'active':'en pause'}`,
   `${MATCH[x.match].emoji} **Reconnaissance** : ${MATCH[x.match].label} — ${MATCH[x.match].help}`,
   `${MODE[x.mode].emoji} **Envoi** : ${MODE[x.mode].label}`,
   `📍 **Salons** : ${where(x)}`,
   `⏳ **Délai dans un même salon** : ${x.cooldown?`${x.cooldown} s`:'aucun'}`,
   `📊 **Utilisée** : ${x.uses} fois${x.lastAt?` · dernière <t:${Math.floor(x.lastAt/1000)}:R>`:''}`,
   '',`🔑 **Mots déclencheurs** : ${trigList(x)}`.slice(0,900),
   '','💬 **Réponse de NexGuard**',x.reply.slice(0,REPLY_MAX)].join('\n').slice(0,4096))
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 if(confirmDelete)return {content:notice||`⚠️ Supprimer la réponse n°${x.id} ? Elle ne pourra pas être récupérée.`,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}delok:${x.id}`).setEmoji('🗑️').setLabel('Oui, supprimer').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`${PREFIX}rule:${x.id}`).setEmoji('↩️').setLabel('Annuler').setStyle(ButtonStyle.Secondary))]};
 const chs=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}chs:${x.id}`).setPlaceholder('📍 Salons où elle marche (aucun choisi = partout)')
  .setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildForum,ChannelType.GuildVoice).setMinValues(0).setMaxValues(MAX_CHANNELS);
 if(x.channels.length)chs.setDefaultChannels(...x.channels);
 const next=MATCH[MATCH_ORDER[(MATCH_ORDER.indexOf(x.match)+1)%MATCH_ORDER.length]];
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(chs),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}edit:${x.id}`).setEmoji('✏️').setLabel('Modifier le texte').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}on:${x.id}`).setEmoji(x.on?'⏸️':'▶️').setLabel(x.on?'Mettre en pause':'Activer').setStyle(x.on?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}match:${x.id}`).setEmoji(next.emoji).setLabel(`Passer en « ${next.label} »`).setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}mode:${x.id}`).setEmoji(x.mode==='reply'?MODE.channel.emoji:MODE.reply.emoji).setLabel(x.mode==='reply'?'Envoyer dans le salon':'Répondre au message').setStyle(ButtonStyle.Secondary)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}cd:${x.id}`).setEmoji('⏳').setLabel('Délai').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}all:${x.id}`).setEmoji('🌍').setLabel('Partout').setStyle(ButtonStyle.Secondary).setDisabled(!x.channels.length),
   new ButtonBuilder().setCustomId(`${PREFIX}del:${x.id}`).setEmoji('🗑️').setLabel('Supprimer').setStyle(ButtonStyle.Danger),
   new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('⬅️').setLabel('Toutes les réponses').setStyle(ButtonStyle.Secondary))]};
}

export function editModal(x=null){
 const trig=new TextInputBuilder().setCustomId('triggers').setLabel('Mots déclencheurs (séparés par virgules)').setStyle(TextInputStyle.Paragraph)
  .setRequired(true).setMaxLength(MAX_TRIGGERS*(TRIGGER_MAX+2)).setPlaceholder('règlement, les règles, où sont les règles');
 const rep=new TextInputBuilder().setCustomId('reply').setLabel('Réponse de NexGuard').setStyle(TextInputStyle.Paragraph)
  .setRequired(true).setMaxLength(REPLY_MAX).setPlaceholder('Salut {membre} ! Le règlement est dans #règlement 📜');
 if(x){trig.setValue(x.triggers.join(', '));rep.setValue(x.reply);}
 return new ModalBuilder().setCustomId(`${PREFIX}save:${x?x.id:'new'}`).setTitle(x?`Réponse automatique n°${x.id}`.slice(0,45):'Nouvelle réponse automatique').addComponents(
  new ActionRowBuilder().addComponents(trig),new ActionRowBuilder().addComponents(rep));
}
export function cooldownModal(x){
 return new ModalBuilder().setCustomId(`${PREFIX}cdsave:${x.id}`).setTitle(`Délai de la réponse n°${x.id}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('cooldown').setLabel(`Secondes entre 2 réponses (0-${MAX_COOLDOWN})`)
   .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(4).setValue(String(x.cooldown))));
}
export function tryModal(){
 return new ModalBuilder().setCustomId(`${PREFIX}trysave`).setTitle('Tester un message').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('message').setLabel('Message qu’un membre pourrait écrire').setStyle(TextInputStyle.Paragraph)
   .setRequired(true).setMaxLength(1000).setPlaceholder('Bonjour, où est le règlement ?')));
}

/** Résultat d'un test, sans rien envoyer. */
export function testText(v,sample,{channelId=null,userId='',name='',guildName='',parentId=null}={}){
 const msg=one(sample).slice(0,200);
 if(!v.list.length)return '🧪 Aucune réponse automatique n’existe encore.';
 // V47 : d'abord la réponse qui partirait vraiment (active et autorisée dans ce salon), comme pour un vrai message ;
 // sinon la première qui reconnaît le message, avec la raison pour laquelle elle ne partirait pas.
 const found=(channelId?findMatch(v,sample,channelId,parentId):null)||v.list.map(rule=>({rule,trigger:matchRule(rule,sample)})).find(f=>f.trigger);
 if(!found)return `🧪 « ${msg} » → **aucune réponse** ne se déclenche.`;
 const {rule,trigger}=found;const notes=[];
 if(!v.enabled)notes.push('les réponses automatiques sont **désactivées**');
 if(!rule.on)notes.push(`la réponse n°${rule.id} est **en pause**`);
 if(rule.channels.length&&channelId&&!ruleAllowedIn(rule,channelId,parentId))notes.push('elle ne marche pas **dans ce salon**');
 const preview=fill(rule.reply,{userId,name,guildName,channelId}).content;
 return [`🧪 « ${msg} » → réponse **n°${rule.id}** (déclencheur « ${trigger} », ${MATCH[rule.match].label.toLowerCase()})`,
  notes.length?`⚠️ Elle ne partirait pas maintenant : ${notes.join(', ')}.`:'✅ Elle partirait maintenant.',
  '**Aperçu :**',preview.slice(0,1400)].join('\n').slice(0,2000);
}

// ---------- Discord ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}

// ---------- Point d'entrée ----------
export async function handleAutoReplies(i){
 const id=i.customId;if(!isAutoReplyId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler les réponses automatiques.');return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const [,kind,arg]=id.split(':');
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 const panel=(n='')=>show(i,panelView(i.guild,s,n));

 if(kind==='open'){await panel();return true;}
 if(kind==='toggle'){
  if(!v.enabled&&!v.list.length){await panel('⛔ Ajoute d’abord au moins une réponse avec **Ajouter**.');return true;}
  v.enabled=!v.enabled;save();
  await logTo(i.guild,s,`🤖 ${i.user} a ${v.enabled?'activé':'désactivé'} les réponses automatiques.`);
  await panel(v.enabled?'▶️ Réponses automatiques actives : NexGuard répond dès qu’un déclencheur est écrit.':'⏸️ Réponses automatiques désactivées. Tes réponses sont gardées.');return true;
 }
 if(kind==='tix'){v.ignoreTickets=!v.ignoreTickets;save();await panel(v.ignoreTickets?'🎫 Les tickets sont ignorés.':'🎫 NexGuard répondra aussi dans les tickets.');return true;}
 if(kind==='staff'){v.ignoreStaff=!v.ignoreStaff;save();await panel(v.ignoreStaff?'🧑‍💼 Les messages du staff sont ignorés.':'🧑‍💼 NexGuard répondra aussi au staff.');return true;}
 if(kind==='add'){
  if(v.list.length>=MAX_RULES){await panel(`⛔ ${MAX_RULES} réponses maximum. Supprime-en une d’abord.`);return true;}
  await i.showModal(editModal());return true;
 }
 if(kind==='try'){await i.showModal(tryModal());return true;}
 if(kind==='trysave'){
  await panel(testText(v,f('message'),{channelId:i.channelId,parentId:i.channel?.parentId||null,userId:i.user.id,name:i.member?.displayName||i.user.username||'',guildName:i.guild?.name||''}));return true;
 }
 if(kind==='pick'){
  const x=findRule(v,i.values?.[0]);
  if(!x){await panel('⛔ Réponse introuvable.');return true;}
  await show(i,ruleView(i.guild,s,x));return true;
 }
 if(kind==='save'){
  const t=parseTriggers(f('triggers'));const r=cleanReply(f('reply'));
  const x=arg==='new'?null:findRule(v,arg);
  if(arg!=='new'&&!x){await panel('⛔ Réponse introuvable (supprimée entre-temps ?).');return true;}
  const err=t.error||r.error;
  const back=n=>x?show(i,ruleView(i.guild,s,x,n)):panel(n);
  if(err){await back(`⛔ ${err} Rien n’a été enregistré.`);return true;}
  const c=conflict(v,t.triggers,x?.id);
  if(c){await back(`⛔ « ${c.trigger} » est déjà le déclencheur de la réponse n°${c.rule.id}. Rien n’a été enregistré.`);return true;}
  if(!x&&v.list.length>=MAX_RULES){await panel(`⛔ ${MAX_RULES} réponses maximum.`);return true;}
  const rule=x||{id:++v.seq,match:'word',mode:'reply',on:true,channels:[],cooldown:DEFAULT_COOLDOWN,uses:0,by:i.user.id,at:Date.now()};
  rule.triggers=t.triggers;rule.reply=r.text;rule.editedBy=i.user.id;
  if(!x)v.list.push(rule);
  save();
  await logTo(i.guild,s,`🤖 ${i.user} a ${x?'modifié':'créé'} la réponse automatique n°${rule.id} (${t.triggers.map(k=>`« ${k} »`).join(', ').slice(0,300)}).`);
  await show(i,ruleView(i.guild,s,rule,`✅ Réponse n°${rule.id} ${x?'modifiée':'créée'}.${v.enabled?'':' ⚠️ Les réponses automatiques sont désactivées : active-les dans **Toutes les réponses**.'}`));return true;
 }

 // Actions sur une réponse précise
 const x=findRule(v,arg);
 if(!x){await panel('⛔ Réponse introuvable (supprimée entre-temps ?).');return true;}
 const view=(n='',o)=>show(i,ruleView(i.guild,s,x,n,o));
 if(kind==='rule'){await view();return true;}
 if(kind==='edit'){await i.showModal(editModal(x));return true;}
 if(kind==='on'){x.on=!x.on;save();await view(x.on?'▶️ Réponse activée.':'⏸️ Réponse en pause.');return true;}
 if(kind==='match'){x.match=MATCH_ORDER[(MATCH_ORDER.indexOf(x.match)+1)%MATCH_ORDER.length];save();await view(`${MATCH[x.match].emoji} Reconnaissance : **${MATCH[x.match].label}** — ${MATCH[x.match].help}.`);return true;}
 if(kind==='mode'){x.mode=x.mode==='reply'?'channel':'reply';save();await view(`${MODE[x.mode].emoji} ${MODE[x.mode].label}.`);return true;}
 if(kind==='cd'){await i.showModal(cooldownModal(x));return true;}
 if(kind==='cdsave'){
  const r=parseCooldown(f('cooldown'));
  if(r.error){await view(`⛔ ${r.error} Rien n’a changé.`);return true;}
  x.cooldown=r.cooldown;save();await view(`✅ Délai : ${r.cooldown?`${r.cooldown} seconde(s)`:'aucun'} entre deux réponses dans un même salon.`);return true;
 }
 if(kind==='chs'){
  const ids=(i.values||[]).filter(c=>typeof c==='string').slice(0,MAX_CHANNELS);
  x.channels=ids;save();
  await view(ids.length?`📍 Elle ne marche plus que dans : ${ids.map(c=>`<#${c}>`).join(' ')}.`:'🌍 Elle marche maintenant dans tous les salons.');return true;
 }
 if(kind==='all'){x.channels=[];save();await view('🌍 Elle marche maintenant dans tous les salons.');return true;}
 if(kind==='del'){await view('',{confirmDelete:true});return true;}
 if(kind==='delok'){
  v.list=v.list.filter(r=>r!==x);if(!v.list.length)v.enabled=false;save();
  await logTo(i.guild,s,`🤖 ${i.user} a supprimé la réponse automatique n°${x.id} (${x.triggers.map(k=>`« ${k} »`).join(', ').slice(0,300)}).`);
  await panel(`🗑️ Réponse n°${x.id} supprimée.${v.list.length?'':' Plus aucune réponse : les réponses automatiques sont désactivées.'}`);return true;
 }
 await view();return true;
}
