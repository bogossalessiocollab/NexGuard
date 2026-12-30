// V49 — Message privé de bienvenue : NexGuard envoie un message privé à chaque nouveau membre.
// Réglage dans /config panneau → « Bienvenue & rôles » → « Message privé ». Identifiants des composants : ngwdm:
// - texte et titre choisis par le staff, variables {user}, {pseudo}, {server}, {membres} ;
// - encadré ou texte simple, bouton lien facultatif (règlement, site…) ;
// - le serveur d'origine est toujours indiqué, aucune mention n'est jamais envoyée ;
// - anti-spam : 1 message par membre toutes les 24 h (même s'il part et revient), 10 messages max par minute
//   et par serveur (pendant un raid, NexGuard n'envoie pas des centaines de messages privés) ;
// - jamais aux bots ; statistiques envoyés / refusés (messages privés fermés) / ignorés dans le panneau ;
// - aperçu et « M'envoyer un test » ; chaque changement est noté dans le salon des journaux.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngwdm:';
export const MAX_TEXT=1800;
export const MAX_TITLE=200;
export const USER_COOLDOWN=24*3600*1000;   // un seul message privé par membre et par 24 h
export const GUILD_LIMIT=10;               // 10 messages privés max…
export const GUILD_WINDOW=60*1000;         // …par minute et par serveur
const MAX_RECENT=2000;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const NO_MENTIONS={parse:[]};
export const isWelcomeDmId=id=>typeof id==='string'&&id.startsWith(PREFIX);
export const DEFAULT_TITLE='👋 Bienvenue sur {server} !';
export const DEFAULT_TEXT='Salut **{pseudo}** !\n\nBienvenue sur **{server}**, tu es notre **{membres}ᵉ** membre 🎉\nPrends le temps de lire le règlement, puis viens dire bonjour : on est content de t’avoir parmi nous !';

// ---------- Données ----------
const str=(x,max)=>typeof x==='string'?x.slice(0,max):'';
const nat=x=>Number.isInteger(x)&&x>=0?x:0;
/** Une adresse de lien acceptée par Discord pour un bouton : https:// uniquement, sans espace. */
export function cleanUrl(u){
 u=typeof u==='string'?u.trim():'';
 if(!u)return '';
 if(/^discord\.gg\//i.test(u))u='https://'+u;
 if(!/^https:\/\/[^\s/$.?#][^\s]{1,}$/i.test(u)||u.length>512)return null;
 return u;
}
export function settings(s){
 const v=(s.welcomeDm&&typeof s.welcomeDm==='object'&&!Array.isArray(s.welcomeDm))?s.welcomeDm:(s.welcomeDm={});
 v.on=v.on===true;
 v.embed=v.embed!==false;
 v.title=str(v.title,MAX_TITLE);
 v.text=str(v.text,MAX_TEXT);
 const url=cleanUrl(v.link?.url),label=str(v.link?.label,80).trim();
 v.link=url&&label?{label,url}:null;
 v.sent=nat(v.sent);v.failed=nat(v.failed);v.skipped=nat(v.skipped);
 v.lastFail=Number.isFinite(v.lastFail)&&v.lastFail>0?v.lastFail:null;
 if(!v.recent||typeof v.recent!=='object'||Array.isArray(v.recent))v.recent={};
 for(const [k,t] of Object.entries(v.recent))if(!/^\d{1,25}$/.test(k)||!Number.isFinite(t))delete v.recent[k];
 return v;
}
export const isActive=s=>s?.welcomeDm?.on===true;

// ---------- Texte ----------
export function fill(text,{userId,pseudo,server,members}){
 return String(text||'')
  .replaceAll('{user}',userId?`<@${userId}>`:pseudo||'')
  .replaceAll('{pseudo}',pseudo||'')
  .replaceAll('{server}',server||'')
  .replaceAll('{membres}',Number.isFinite(members)&&members>0?members.toLocaleString('fr-FR'):'?');
}
function varsOf(member,guild){
 const u=member?.user||member;
 return {userId:u?.id,pseudo:String(member?.displayName||u?.globalName||u?.username||'toi').slice(0,64),server:String(guild?.name||'le serveur').slice(0,100),members:guild?.memberCount};
}
/** Le message privé exact envoyé au membre. */
export function dmPayload(guild,s,member){
 const v=settings(s);const vars=varsOf(member,guild);
 const title=fill(v.title||DEFAULT_TITLE,vars).slice(0,256);
 const body=fill(v.text||DEFAULT_TEXT,vars).slice(0,MAX_TEXT+200);
 const origin=`Message automatique du serveur ${vars.server}`;
 const components=v.link?[new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(v.link.url).setLabel(v.link.label.slice(0,80)))]:[];
 if(v.embed){
  const e=new EmbedBuilder().setColor(0x2f7bff).setTitle(title).setDescription(body.slice(0,4096)).setFooter({text:`${origin} • NexGuard`.slice(0,2048)});
  const icon=guild?.iconURL?.();if(icon)e.setThumbnail(icon);
  return {embeds:[e],components,allowedMentions:NO_MENTIONS};
 }
 const content=[`**${title}**`,'',body,'',`-# ${origin}`].join('\n').slice(0,2000);
 return {content,components,allowedMentions:NO_MENTIONS};
}

// ---------- Anti-spam ----------
const windows=new Map();
export const _resetLimits=()=>windows.clear();
/** Le serveur a-t-il déjà envoyé 10 messages privés dans la dernière minute ? (sinon compte celui-ci) */
export function guildLimited(guildId,now=Date.now()){
 const arr=(windows.get(guildId)||[]).filter(t=>now-t<GUILD_WINDOW);
 if(arr.length>=GUILD_LIMIT){windows.set(guildId,arr);return true;}
 arr.push(now);windows.set(guildId,arr);
 if(windows.size>5000)for(const [k,a] of windows)if(!a.some(t=>now-t<GUILD_WINDOW))windows.delete(k);
 return false;
}
/** Ce membre a-t-il déjà reçu le message il y a moins de 24 h ? Nettoie les anciennes entrées. */
export function userRecent(v,userId,now=Date.now()){
 for(const [k,t] of Object.entries(v.recent))if(now-t>=USER_COOLDOWN)delete v.recent[k];
 const keys=Object.keys(v.recent);
 if(keys.length>MAX_RECENT)for(const k of keys.sort((a,b)=>v.recent[a]-v.recent[b]).slice(0,keys.length-MAX_RECENT))delete v.recent[k];
 return Number.isFinite(v.recent[userId])&&now-v.recent[userId]<USER_COOLDOWN;
}

/** Arrivée d'un membre : envoie le message privé si c'est activé. Renvoie 'sent', 'off', 'bot', 'recent', 'limit' ou 'failed'. */
export async function onWelcomeDmJoin(member,now=Date.now()){
 const guild=member?.guild;if(!guild)return 'off';
 const raw=getGuild(guild.id).welcomeDm;
 if(raw?.on!==true)return 'off';
 const user=member.user||member;
 if(user?.bot)return 'bot';
 const s=getGuild(guild.id);const v=settings(s);
 if(userRecent(v,user.id,now)){v.skipped++;save();return 'recent';}
 if(guildLimited(guild.id,now)){v.skipped++;save();return 'limit';}
 v.recent[user.id]=now;
 const sender=typeof member.send==='function'?member:user;
 const ok=await sender.send(dmPayload(guild,s,member)).then(()=>true,()=>false);
 if(ok)v.sent++;else{v.failed++;v.lastFail=now;}
 save();
 return ok?'sent':'failed';
}

// ---------- Vues ----------
export function panelView(guild,s,notice=''){
 const v=settings(s);
 const total=v.sent+v.failed;
 const lines=[
  'NexGuard envoie un **message privé** à chaque nouveau membre : règles à lire, salons importants, mot d’accueil…','',
  `${v.on?'🟢':'🔴'} **État** : ${v.on?'actif':'désactivé'}`,
  `🖼️ **Format** : ${v.embed?'encadré':'texte simple'}`,
  `🔗 **Bouton lien** : ${v.link?`« ${v.link.label} » → ${v.link.url}`:'aucun'}`,
  '',`**Titre** : ${(v.title||DEFAULT_TITLE).slice(0,200)}`,
  `**Message** :\n>>> ${(v.text||DEFAULT_TEXT).slice(0,900)}${(v.text||DEFAULT_TEXT).length>900?'…':''}`];
 const stats=[`📨 Envoyés : **${v.sent}**`,`🔒 Messages privés fermés : **${v.failed}**${total?` (${Math.round(v.failed*100/total)} %)`:''}`,`⏭️ Ignorés (anti-spam) : **${v.skipped}**`];
 const e=new EmbedBuilder().setColor(v.on?0x2ecc71:0x99aab5).setTitle('📨 Message privé de bienvenue').setDescription(lines.join('\n').slice(0,3600))
  .addFields({name:'Statistiques',value:stats.join('\n')},
   {name:'Bon à savoir',value:['Variables : `{user}` (mention), `{pseudo}`, `{server}`, `{membres}` (nombre de membres).',
    'Le nom du serveur est toujours indiqué. Aucune mention n’est envoyée.',
    'Anti-spam : 1 message par membre par 24 h, 10 par minute pour le serveur (pendant un raid, les autres sont ignorés).',
    'Les membres qui ont fermé leurs messages privés ne le reçoivent pas : c’est un réglage Discord de leur côté.'].join('\n')})
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}edit`).setEmoji('✏️').setLabel('Modifier le message').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}fmt`).setEmoji(v.embed?'📝':'🖼️').setLabel(v.embed?'Passer en texte simple':'Passer en encadré').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}reset`).setEmoji('♻️').setLabel('Texte par défaut').setStyle(ButtonStyle.Secondary).setDisabled(!v.title&&!v.text&&!v.link)),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}preview`).setEmoji('👀').setLabel('Aperçu').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}test`).setEmoji('📬').setLabel('M’envoyer un test').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ngcfg:page:bienvenue').setEmoji('⬅️').setLabel('Bienvenue & rôles').setStyle(ButtonStyle.Secondary))];
 return {content:notice||null,embeds:[e],components:rows};
}
function field(id,label,value,{style=TextInputStyle.Short,max=100,placeholder,required=false}={}){
 const t=new TextInputBuilder().setCustomId(id).setLabel(label.slice(0,45)).setStyle(style).setRequired(required).setMaxLength(max);
 if(value)t.setValue(String(value).slice(0,max));
 if(placeholder)t.setPlaceholder(placeholder.slice(0,100));
 return new ActionRowBuilder().addComponents(t);
}
export function editModal(s){
 const v=settings(s);
 return new ModalBuilder().setCustomId(`${PREFIX}save`).setTitle('Message privé de bienvenue').addComponents(
  field('title','Titre',v.title||DEFAULT_TITLE,{max:MAX_TITLE,placeholder:'👋 Bienvenue sur {server} !'}),
  field('text','Message ({pseudo} {server} {membres} {user})',v.text||DEFAULT_TEXT,{style:TextInputStyle.Paragraph,max:MAX_TEXT,required:true}),
  field('label','Bouton lien : texte (facultatif)',v.link?.label||'',{max:80,placeholder:'📜 Lire le règlement'}),
  field('url','Bouton lien : adresse https:// (facultatif)',v.link?.url||'',{max:512,placeholder:'https://discord.com/channels/…'}));
}

// ---------- Discord ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS}).catch(()=>{});
}
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}

/** Lit la fenêtre « Modifier le message ». Renvoie {error} ou les nouvelles valeurs. */
export function parseForm(get){
 const title=String(get('title')||'').trim().slice(0,MAX_TITLE);
 const text=String(get('text')||'').trim().slice(0,MAX_TEXT);
 const label=String(get('label')||'').trim().slice(0,80);
 const rawUrl=String(get('url')||'').trim();
 if(!text)return {error:'Le message ne peut pas être vide.'};
 if(!label&&!rawUrl)return {title,text,link:null};
 if(!label||!rawUrl)return {error:'Pour le bouton lien, remplis **le texte et l’adresse** (ou laisse les deux vides).'};
 const url=cleanUrl(rawUrl);
 if(!url)return {error:'Adresse du bouton refusée : elle doit commencer par **https://** et ne contenir aucun espace.'};
 return {title,text,link:{label,url}};
}

export async function handleWelcomeDm(i){
 const id=i.customId;if(!isWelcomeDmId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler le message privé de bienvenue.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 const panel=n=>show(i,panelView(i.guild,s,n));
 const log=t=>logTo(i.guild,s,`📨 ${i.user} ${t}`);
 if(kind==='open'){await panel();return true;}
 if(kind==='on'){
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} le message privé de bienvenue.`);
  await panel(v.on?'▶️ Message privé de bienvenue **activé** : chaque nouveau membre le recevra. Clique sur « M’envoyer un test » pour le voir comme eux.':'⏸️ Message privé de bienvenue désactivé.');return true;
 }
 if(kind==='edit'){await i.showModal(editModal(s));return true;}
 if(kind==='save'){
  const r=parseForm(k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}});
  if(r.error){await panel(`⛔ ${r.error}`);return true;}
  v.title=r.title===DEFAULT_TITLE?'':r.title;v.text=r.text===DEFAULT_TEXT?'':r.text;v.link=r.link;save();
  await log('a modifié le message privé de bienvenue.');
  await panel(`✅ Message enregistré.${v.on?'':' Il est encore **désactivé** : clique sur « Activer ».'}`);return true;
 }
 if(kind==='fmt'){v.embed=!v.embed;save();await log(`a passé le message privé de bienvenue en ${v.embed?'encadré':'texte simple'}.`);await panel(`✅ Format : ${v.embed?'encadré':'texte simple'}.`);return true;}
 if(kind==='reset'){v.title='';v.text='';v.link=null;save();await log('a remis le message privé de bienvenue par défaut.');await panel('♻️ Texte par défaut remis.');return true;}
 if(kind==='preview'){
  const p=dmPayload(i.guild,s,i.member||i.user);
  await i.reply({...p,content:`👀 **Aperçu** — voici ce que reçoit un nouveau membre en privé :${p.content?'\n\n'+p.content:''}`.slice(0,2000),...E}).catch(()=>{});return true;
 }
 if(kind==='test'){
  const ok=await i.user.send(dmPayload(i.guild,s,i.member||i.user)).then(()=>true,()=>false);
  await i.reply({content:ok?'📬 Test envoyé dans tes messages privés (il ne compte pas dans les statistiques).':'⛔ Impossible de t’envoyer un message privé : tes messages privés sont fermés pour ce serveur (Paramètres du serveur → Confidentialité).',...E}).catch(()=>{});return true;
 }
 await panel();return true;
}
