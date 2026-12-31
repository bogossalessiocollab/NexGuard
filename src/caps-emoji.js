// V52 — AutoMod+ : messages écrits presque tout en MAJUSCULES et messages avec trop d'émojis.
// Réglage dans /config panneau → « Modération & sécurité » → « AutoMod+ ». Identifiants des composants : ngcaps:
// - majuscules : pourcentage (60 à 90 %) calculé seulement sur les lettres, à partir d'un nombre minimum de lettres
//   (« OK », « MDR » ou « GG » ne comptent jamais) ; liens, mentions, émojis, salons et blocs de code sont ignorés ;
// - émojis : émojis Unicode (👍🏽, 👨‍👩‍👧 et les drapeaux comptent pour 1) et émojis du serveur, au-delà d'un maximum réglable ;
// - action au choix : rappel seulement, suppression + rappel, suppression + avertissement (compte pour les sanctions auto) ;
// - rappel dans le salon effacé après 8 s, sans notification · 1 rappel et 1 avertissement par membre toutes les 60 s ;
// - jamais pour les bots, les webhooks ni les messages système · staff ignoré par défaut · jusqu'à 10 salons exemptés
//   (un fil suit son salon) · messages modifiés vérifiés aussi ;
// - « Tester un message » sans rien supprimer, statistiques, 5 derniers cas et journaux.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {onWarning} from './auto-sanctions.js';

export const PREFIX='ngcaps:';
export const PERCENTS=[60,70,80,90];      // % de majuscules parmi les lettres
export const MIN_LETTERS=[8,12,20];       // nombre de lettres à partir duquel on vérifie
export const MAX_EMOJIS=[5,8,10,15];      // émojis autorisés par message
export const ACTIONS={
 remind:'Rappel seulement',
 delete:'Suppression + rappel',
 warn:'Suppression + avertissement',
};
const ACTION_ORDER=Object.keys(ACTIONS);
export const MAX_EXEMPT=10;
export const MAX_RECENT=5;
export const USER_WINDOW=60*1000;         // 1 rappel / 1 avertissement par membre toutes les 60 s
export const NOTICE_LIFETIME=8*1000;      // rappel dans le salon effacé après 8 s
const NO_MENTIONS={parse:[]};
const E={flags:MessageFlags.Ephemeral,allowedMentions:NO_MENTIONS};
export const isCapsId=id=>typeof id==='string'&&id.startsWith(PREFIX);
const snow=x=>/^\d{1,25}$/.test(String(x??''));
const nat=x=>Number.isInteger(x)&&x>=0?x:0;

// ---------- Données ----------
export function settings(s){
 const v=(s.capsEmoji&&typeof s.capsEmoji==='object'&&!Array.isArray(s.capsEmoji))?s.capsEmoji:(s.capsEmoji={});
 v.on=v.on===true;
 v.caps=v.caps!==false;
 v.percent=PERCENTS.includes(v.percent)?v.percent:70;
 v.minLetters=MIN_LETTERS.includes(v.minLetters)?v.minLetters:12;
 v.emojis=v.emojis!==false;
 v.maxEmojis=MAX_EMOJIS.includes(v.maxEmojis)?v.maxEmojis:8;
 v.action=ACTION_ORDER.includes(v.action)?v.action:'delete';
 v.ignoreStaff=v.ignoreStaff!==false;
 v.exempt=[...new Set((Array.isArray(v.exempt)?v.exempt:[]).filter(snow).map(String))].slice(0,MAX_EXEMPT);
 v.capsCount=nat(v.capsCount);v.emojiCount=nat(v.emojiCount);
 v.recent=(Array.isArray(v.recent)?v.recent:[]).filter(r=>r&&snow(r.author)&&snow(r.channel)&&Number.isFinite(r.at)&&(r.type==='caps'||r.type==='emoji')).slice(0,MAX_RECENT);
 return v;
}
export const isActive=s=>s?.capsEmoji?.on===true;

// ---------- Détection ----------
const CUSTOM_EMOJI=/<a?:[A-Za-z0-9_~]{1,32}:\d{5,25}>/g;
/** Retire ce qui ne doit pas compter : blocs de code, liens, mentions, salons, horodatages et émojis du serveur. */
export function stripNoise(text){
 return String(text||'')
  .replace(/```[\s\S]*?```/g,' ')
  .replace(/`[^`\n]*`/g,' ')
  .replace(/\b(?:https?:\/\/|www\.)\S+/gi,' ')
  .replace(/<(?:@[!&]?|#|\/[^:>]{1,64}:)\d{5,25}>/g,' ')
  .replace(/<t:-?\d{1,13}(?::[tTdDfFR])?>/g,' ')
  .replace(CUSTOM_EMOJI,' ')
  .replace(/@(?:everyone|here)/g,' ');
}
/** Lettres qui ont une majuscule et une minuscule (les chiffres, symboles et émojis ne comptent pas). */
export function capsStats(text){
 let letters=0,upper=0;
 for(const ch of stripNoise(text)){
  const lo=ch.toLowerCase(),up=ch.toUpperCase();
  if(lo===up)continue;               // pas une lettre à casse (chiffre, symbole, émoji, idéogramme…)
  letters++;if(ch===up&&ch!==lo)upper++;
 }
 return {letters,upper,percent:letters?Math.round(upper*100/letters):0};
}
const PICTO=/\p{Extended_Pictographic}/u;
const FLAG=/\p{Regional_Indicator}/u;
const KEYCAP=/\u20e3/;
let segmenter=null;
try{segmenter=new Intl.Segmenter('fr',{granularity:'grapheme'});}catch{segmenter=null;}
/** Nombre d'émojis : un émoji composé (👨‍👩‍👧, 👍🏽, 🇫🇷, 1️⃣) compte pour 1 ; les émojis du serveur comptent aussi. */
export function countEmojis(text){
 const raw=String(text||'').replace(/```[\s\S]*?```/g,' ');
 const custom=(raw.match(CUSTOM_EMOJI)||[]).length;
 const rest=raw.replace(CUSTOM_EMOJI,' ');
 let unicode=0;
 const parts=segmenter?[...segmenter.segment(rest)].map(x=>x.segment):[...rest];
 for(const g of parts)if(PICTO.test(g)||KEYCAP.test(g)||FLAG.test(g))unicode++;
 return custom+unicode;
}
/** Vérifie un texte. Renvoie null ou {type:'caps'|'emoji', reason, detail}. */
export function checkText(text,v){
 if(v.caps){
  const c=capsStats(text);
  if(c.letters>=v.minLetters&&c.percent>=v.percent)return {type:'caps',reason:'Trop de majuscules',detail:`${c.percent} % de majuscules (limite ${v.percent} %)`};
 }
 if(v.emojis){
  const n=countEmojis(text);
  if(n>v.maxEmojis)return {type:'emoji',reason:'Trop d’émojis',detail:`${n} émojis (maximum ${v.maxEmojis})`};
 }
 return null;
}
function isStaff(m,s){
 const p=m?.member?.permissions;const c=s.config||{};const roles=m?.member?.roles?.cache;
 if(m?.guild?.ownerId&&m.guild.ownerId===m.author?.id)return true;
 if(p?.has?.(P.ManageMessages)||p?.has?.(P.Administrator))return true;
 return !!((c.staffRole&&roles?.has?.(c.staffRole))||(c.autoModStaffRole&&roles?.has?.(c.autoModStaffRole)));
}
/** Salon exempté (un fil suit le salon dans lequel il a été créé). */
export const isExempt=(m,v)=>v.exempt.includes(String(m.channelId))||(!!m.channel?.parentId&&v.exempt.includes(String(m.channel.parentId)));

// ---------- Action ----------
const lastNotice=new Map(),lastWarn=new Map();
export const _resetCaps=()=>{lastNotice.clear();lastWarn.clear();};
function allowed(map,key,now){
 const t=map.get(key);if(Number.isFinite(t)&&now-t<USER_WINDOW)return false;
 map.set(key,now);
 if(map.size>5000)for(const [k,tt] of map)if(now-tt>USER_WINDOW)map.delete(k);
 return true;
}
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return false;
 const c=guild?.channels?.cache?.get?.(id)||await Promise.resolve().then(()=>guild?.channels?.fetch?.(id)).catch(()=>null);
 return !!(await Promise.resolve().then(()=>c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS})).catch(()=>null));
}
export function excerpt(text,max=200){
 const t=String(text||'').replace(/```/g,'ʼʼʼ').replace(/@(everyone|here)/g,'@\u200b$1').replace(/\s+/g,' ').trim();
 return t.length>max?t.slice(0,max-1)+'…':t;
}
const TIPS={caps:'écris normalement, sans tout mettre en majuscules',emoji:'mets moins d’émojis dans un même message'};

/** Applique l'AutoMod+ à un message (nouveau ou modifié). Renvoie true si le message a été supprimé. */
export async function onCapsMessage(m,{edited=false,now=Date.now()}={}){
 if(!m?.guild||m.partial||!m.author||m.author.bot||m.webhookId||m.system)return false;
 const s=getGuild(m.guild.id);if(s.capsEmoji?.on!==true)return false;
 const v=settings(s);
 if(!m.content||isExempt(m,v))return false;
 if(v.ignoreStaff&&isStaff(m,s))return false;
 const r=checkText(m.content,v);if(!r)return false;
 if(v.action==='remind'&&edited)return false;           // pas de rappel pour une simple modification
 const key=m.guild.id+':'+m.author.id;
 let deleted=false;
 if(v.action!=='remind'){
  const perms=m.channel?.permissionsFor?.(m.guild.members?.me);
  if(perms&&perms.has?.(P.ManageMessages)===false){
   if(allowed(lastNotice,key+':perm',now))await logTo(m.guild,s,`⚠️ AutoMod+ : impossible de supprimer un message de <@${m.author.id}> dans <#${m.channelId}> — il manque la permission **Gérer les messages** à NexGuard.`);
   return false;
  }
  deleted=await Promise.resolve().then(()=>m.delete()).then(()=>true,e=>{console.warn('AutoMod+ suppression impossible :',e?.message||e);return false;});
  if(!deleted)return false;
 }
 r.type==='caps'?v.capsCount++:v.emojiCount++;
 v.recent.unshift({author:String(m.author.id),channel:String(m.channelId),at:now,type:r.type,action:v.action});
 v.recent=v.recent.slice(0,MAX_RECENT);
 let warned=false;
 if(v.action==='warn'&&allowed(lastWarn,key,now)){
  s.warnings??={};s.warnings[m.author.id]??=[];
  s.warnings[m.author.id].push({reason:'AutoMod+ : '+r.reason,date:now,moderator:'NexGuard'});warned=true;
 }
 save();
 const notify=allowed(lastNotice,key,now);
 if(notify){
  const text=v.action==='remind'
   ?`🔠 <@${m.author.id}>, ${TIPS[r.type]} s’il te plaît (${r.detail}).`
   :`🛡️ <@${m.author.id}>, ton message a été retiré : ${r.reason.toLowerCase()} — ${TIPS[r.type]}.${warned?' Un avertissement a été ajouté.':''}`;
  const sent=await Promise.resolve().then(()=>m.channel?.send?.({content:text.slice(0,2000),allowedMentions:NO_MENTIONS})).catch(()=>null);
  if(sent&&typeof sent.delete==='function')setTimeout(()=>Promise.resolve().then(()=>sent.delete()).catch(()=>{}),NOTICE_LIFETIME).unref?.();
  if(warned)await Promise.resolve().then(()=>m.author.send?.({content:`🛡️ NexGuard : avertissement sur **${String(m.guild.name||'le serveur').slice(0,100)}**. Motif : ${r.reason} (${r.detail}). Contacte le staff de ce serveur si tu souhaites contester.`,allowedMentions:NO_MENTIONS})).catch(()=>{});
  await logTo(m.guild,s,[`${r.type==='caps'?'🔠':'😵'} **AutoMod+** : ${r.reason.toLowerCase()} — <@${m.author.id}> dans <#${m.channelId}>${edited?' (message modifié)':''}`,
   `${r.detail} · Action : ${v.action==='remind'?'rappel':deleted?'message supprimé':'aucune'}${warned?' + avertissement':''}`,
   `Message : « ${excerpt(m.content)} »`].join('\n'));
 }
 if(warned)await onWarning(m.guild,m.author.id).catch(e=>console.error('Sanction auto :',e?.message||e));
 return deleted;
}
/** Message modifié : vérifié seulement si le texte a changé. */
export async function onCapsUpdate(before,after,opts={}){
 if(!after?.guild||after.partial)return false;
 if(before&&!before.partial&&before.content===after.content)return false;
 return onCapsMessage(after,{...opts,edited:true});
}

// ---------- Vues ----------
export function panelView(guild,s,notice=''){
 const v=settings(s);
 const lines=[
  'Filtre les messages écrits **presque tout en MAJUSCULES** et ceux qui contiennent **trop d’émojis**. Fonctionne même si l’AutoMod classique est désactivé.','',
  `${v.on?'🟢':'🔴'} **État** : ${v.on?'actif':'désactivé'}`,
  `🔠 **Majuscules** : ${v.caps?`filtrées à partir de **${v.percent} %** des lettres (messages d’au moins ${v.minLetters} lettres)`:'non filtrées'}`,
  `😵 **Émojis** : ${v.emojis?`plus de **${v.maxEmojis}** émojis dans un message`:'non filtrés'}`,
  `⚖️ **Action** : ${ACTIONS[v.action]}${v.action==='warn'?' (compte pour les sanctions automatiques)':''}`,
  `🛡️ **Staff** : ${v.ignoreStaff?'ignoré':'vérifié comme tout le monde'}`,
  `📍 **Salons exemptés** : ${v.exempt.length?v.exempt.map(c=>`<#${c}>`).join(', '):'aucun'}`,
  s.config?.logs?`📝 Journaux : <#${s.config.logs}>`:'📝 Journaux : aucun salon (choisis-le dans Modération & sécurité)'];
 const recent=v.recent.length?v.recent.map(r=>`<t:${Math.floor(r.at/1000)}:R> <@${r.author}> dans <#${r.channel}> — ${r.type==='caps'?'majuscules':'émojis'} (${ACTIONS[r.action]?.toLowerCase()||'—'})`).join('\n'):'Aucun pour le moment.';
 const e=new EmbedBuilder().setColor(v.on?0x2ecc71:0x99aab5).setTitle('🔠 AutoMod+ : majuscules et émojis').setDescription(lines.join('\n').slice(0,3800))
  .addFields({name:`Repérés : ${v.capsCount} majuscules · ${v.emojiCount} émojis`,value:recent.slice(0,1024)},
   {name:'Bon à savoir',value:['« OK », « GG » ou « MDR » ne comptent jamais : il faut un nombre minimum de lettres.',
    'Liens, mentions, émojis du serveur et blocs de code sont ignorés pour les majuscules.',
    'Un émoji composé (👍🏽, 🇫🇷, famille…) compte pour 1 · un fil suit son salon exempté.',
    'Anti-spam : 1 rappel et 1 avertissement par membre toutes les 60 s · rappel effacé après 8 s, sans notification.'].join('\n')})
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 const chs=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}exempt`).setPlaceholder('📍 Salons exemptés (aucun = tous vérifiés)')
  .setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildForum,ChannelType.GuildVoice).setMinValues(0).setMaxValues(MAX_EXEMPT);
 if(v.exempt.length)chs.setDefaultChannels?.(...v.exempt);
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}action`).setEmoji('⚖️').setLabel(`Action : ${ACTIONS[v.action]}`.slice(0,80)).setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}staff`).setEmoji('🛡️').setLabel(v.ignoreStaff?'Staff ignoré':'Staff vérifié').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}test`).setEmoji('🧪').setLabel('Tester un message').setStyle(ButtonStyle.Secondary)),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}caps`).setEmoji('🔠').setLabel(`Majuscules ${v.caps?'🟢':'🔴'}`).setStyle(v.caps?ButtonStyle.Success:ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}percent`).setEmoji('📏').setLabel(`Seuil : ${v.percent} %`).setStyle(ButtonStyle.Primary).setDisabled(!v.caps),
  new ButtonBuilder().setCustomId(`${PREFIX}min`).setEmoji('🔤').setLabel(`Dès ${v.minLetters} lettres`).setStyle(ButtonStyle.Primary).setDisabled(!v.caps)),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}emojis`).setEmoji('😵').setLabel(`Émojis ${v.emojis?'🟢':'🔴'}`).setStyle(v.emojis?ButtonStyle.Success:ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}max`).setEmoji('🔢').setLabel(`Maximum : ${v.maxEmojis} émojis`).setStyle(ButtonStyle.Primary).setDisabled(!v.emojis)),
 new ActionRowBuilder().addComponents(chs),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ngcfg:page:moderation').setEmoji('⬅️').setLabel('Modération & sécurité').setStyle(ButtonStyle.Secondary))];
 return {content:notice||null,embeds:[e],components:rows};
}
export const testModal=()=>new ModalBuilder().setCustomId(`${PREFIX}dotest`).setTitle('Tester un message').addComponents(new ActionRowBuilder().addComponents(
 new TextInputBuilder().setCustomId('value').setLabel('Message à vérifier').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(2000).setPlaceholder('SALUT TOUT LE MONDE 😀😀😀')));
/** Résultat de « Tester un message » (rien n'est supprimé). */
export function testResult(text,v){
 const c=capsStats(text),n=countEmojis(text),r=checkText(text,v);
 const facts=`${c.letters} lettre(s) dont ${c.percent} % en majuscules · ${n} émoji(s)`;
 if(r)return `${r.type==='caps'?'🔠':'😵'} **${r.reason}** : ${r.detail}.\n${facts}\n${v.on?`Action : **${ACTIONS[v.action]}**.`:'L’AutoMod+ est **désactivé** : active-le pour filtrer ces messages.'}`;
 return `✅ Ce message passe.\n${facts}${v.caps&&c.letters<v.minLetters&&c.percent>=v.percent?`\n(Trop court pour être vérifié : moins de ${v.minLetters} lettres.)`:''}`;
}

// ---------- Discord ----------
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}
const cycle=(list,x)=>list[(list.indexOf(x)+1)%list.length];
export async function handleCapsEmoji(i){
 const id=i.customId;if(!isCapsId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler l’AutoMod+.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 const panel=n=>show(i,panelView(i.guild,s,n));
 const log=t=>logTo(i.guild,s,`🔠 ${i.user} ${t}`);
 if(kind==='open'){await panel();return true;}
 if(kind==='on'){
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} l’AutoMod+ (majuscules et émojis).`);
  const me=i.guild?.members?.me?.permissions;const miss=v.on&&v.action!=='remind'&&me?.has?.(P.ManageMessages)===false;
  await panel(v.on?`▶️ AutoMod+ **activé**. Essaie « Tester un message » pour voir ce qui serait filtré.${miss?'\n⚠️ Il manque la permission **Gérer les messages** à NexGuard pour supprimer les messages.':''}`:'⏸️ AutoMod+ désactivé.');return true;
 }
 if(kind==='action'){v.action=cycle(ACTION_ORDER,v.action);save();await log(`a choisi l’action de l’AutoMod+ : ${ACTIONS[v.action]}.`);await panel(`⚖️ Action : **${ACTIONS[v.action]}**.`);return true;}
 if(kind==='staff'){v.ignoreStaff=!v.ignoreStaff;save();await panel(`🛡️ Staff : **${v.ignoreStaff?'ignoré':'vérifié comme tout le monde'}**.`);return true;}
 if(kind==='caps'){
  if(v.caps&&!v.emojis){await panel('⚠️ Garde au moins un filtre actif (ou désactive l’AutoMod+ avec le premier bouton).');return true;}
  v.caps=!v.caps;save();await panel(`🔠 Filtre des majuscules **${v.caps?'activé':'désactivé'}**.`);return true;
 }
 if(kind==='emojis'){
  if(v.emojis&&!v.caps){await panel('⚠️ Garde au moins un filtre actif (ou désactive l’AutoMod+ avec le premier bouton).');return true;}
  v.emojis=!v.emojis;save();await panel(`😵 Filtre des émojis **${v.emojis?'activé':'désactivé'}**.`);return true;
 }
 if(kind==='percent'){v.percent=cycle(PERCENTS,v.percent);save();await panel(`📏 Un message est filtré à partir de **${v.percent} %** de majuscules.`);return true;}
 if(kind==='min'){v.minLetters=cycle(MIN_LETTERS,v.minLetters);save();await panel(`🔤 Seuls les messages d’au moins **${v.minLetters} lettres** sont vérifiés.`);return true;}
 if(kind==='max'){v.maxEmojis=cycle(MAX_EMOJIS,v.maxEmojis);save();await panel(`🔢 Maximum : **${v.maxEmojis} émojis** par message.`);return true;}
 if(kind==='exempt'){
  v.exempt=[...new Set((i.values||[]).filter(snow).map(String))].slice(0,MAX_EXEMPT);save();
  await log(`a choisi les salons exemptés de l’AutoMod+ : ${v.exempt.length?v.exempt.map(c=>`<#${c}>`).join(', '):'aucun'}.`);
  await panel(v.exempt.length?`📍 ${v.exempt.length} salon(s) exempté(s).`:'📍 Aucun salon exempté : tous les salons sont vérifiés.');return true;
 }
 if(kind==='test'){await i.showModal(testModal());return true;}
 if(kind==='dotest'){
  let text='';try{text=String(i.fields.getTextInputValue('value')??'').slice(0,2000);}catch{text='';}
  await i.reply({content:testResult(text,v).slice(0,2000),...E}).catch(()=>{});return true;
 }
 await panel();return true;
}
