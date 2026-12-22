// V34 — Messages programmés : annonces envoyées automatiquement à l'heure choisie.
// Réglage dans /config panneau → « Messages programmés ». Identifiants : ngsched:
// Une fois, chaque jour, certains jours de la semaine, chaque mois ou toutes les N heures,
// en texte simple ou en encadré, avec mention facultative, dans le fuseau horaire du serveur.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {limitFor} from './exclusive.js';

export const PREFIX='ngsched:';
export const TZ_DEFAULT='Europe/Brussels';
export const LATE_LIMIT=2*3600e3;   // envoi en retard accepté (bot redémarré) jusqu'à 2 h après l'heure prévue
export const MAX_FAILS=3;           // après 3 échecs d'affilée, le message est mis en pause
export const TEXT_MAX=1800;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const TEXT=[ChannelType.GuildText,ChannelType.GuildAnnouncement];
const DAY_NAMES=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const DAY_KEYS=[['dim',0],['lun',1],['mar',2],['mer',3],['jeu',4],['ven',5],['sam',6]];
const pad=n=>String(n).padStart(2,'0');
const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
export const isSchedId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Fuseau horaire ----------
export function validTz(tz){if(!tz||typeof tz!=='string')return false;try{new Intl.DateTimeFormat('fr-FR',{timeZone:tz});return true;}catch{return false;}}
export const tzOf=s=>validTz(s?.config?.schedTz)?s.config.schedTz:TZ_DEFAULT;
const fmtCache=new Map();
function parts(ts,tz){
 let f=fmtCache.get(tz);
 if(!f){f=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});fmtCache.set(tz,f);}
 const o={};for(const p of f.formatToParts(new Date(ts)))o[p.type]=p.value;
 return {y:+o.year,m:+o.month,d:+o.day,h:(+o.hour)%24,mi:+o.minute,s:+o.second};
}
function offset(ts,tz){const p=parts(ts,tz);return Date.UTC(p.y,p.m-1,p.d,p.h,p.mi,p.s)-Math.floor(ts/1000)*1000;}
/** Heure locale (dans le fuseau tz) → horodatage UTC en millisecondes. */
export function zonedToUtc(y,m,d,h,mi,tz){
 const guess=Date.UTC(y,m-1,d,h,mi);const o1=offset(guess,tz);let t=guess-o1;
 const o2=offset(t,tz);if(o2!==o1)t=guess-o2;
 return t;
}
const daysInMonth=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();

// ---------- Lecture de l'heure et de la fréquence ----------
/** « 18:30 », « 18h30 », « 9h », « 9 » → « 18:30 ». */
export function parseTime(text){
 const m=/^(\d{1,2})\s*(?:[:hH.]\s*(\d{2})?)?$/.exec(String(text??'').trim());
 if(!m)return null;const h=+m[1],mi=m[2]?+m[2]:0;
 if(h>23||mi>59)return null;return `${pad(h)}:${pad(mi)}`;
}
const FREQ_HELP='Exemples : `chaque jour`, `lundi jeudi`, `en semaine`, `week-end`, `mois 15`, `25/12/2026`, `toutes les 6 heures`.';
/** Lit la fréquence écrite par le staff. Renvoie {freq} ou {error}. */
export function parseFrequency(text,now=Date.now(),tz=TZ_DEFAULT){
 const t=norm(text);
 if(!t)return {freq:{type:'daily'}};
 let m=/(\d{1,2})\s*(h|heures?)\b/.exec(t);
 if(m&&/toutes?|chaque|tous/.test(t)){const n=+m[1];if(n<1||n>23)return {error:'Pour « toutes les N heures », choisis N entre 1 et 23 (24 = `chaque jour`).'};return {freq:{type:'interval',every:n}};}
 m=/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(t);
 if(m){
  const d=+m[1],mo=+m[2];let y=m[3]?+m[3]:parts(now,tz).y;if(y<100)y+=2000;
  if(mo<1||mo>12||d<1||d>daysInMonth(y,mo))return {error:'Date invalide : écris-la comme `25/12/2026`.'};
  return {freq:{type:'once',date:`${y}-${pad(mo)}-${pad(d)}`,yearGiven:!!m[3]}};
 }
 if(/mois|mensuel/.test(t)){
  m=/(\d{1,2})/.exec(t);if(!m)return {error:'Indique le jour du mois : `mois 15`.'};
  const d=+m[1];if(d<1||d>31)return {error:'Le jour du mois doit être entre 1 et 31.'};
  return {freq:{type:'monthly',day:d}};
 }
 if(/week-?end/.test(t))return {freq:{type:'weekly',days:[6,0]}};
 if(/en semaine|ouvr|lundi au vendredi|lun-ven/.test(t))return {freq:{type:'weekly',days:[1,2,3,4,5]}};
 const words=t.split(/[^a-z]+/).filter(Boolean);
 const days=[...new Set(words.flatMap(w=>DAY_KEYS.filter(([k])=>w.startsWith(k)&&w.length<=8).map(([,v])=>v)))];
 if(days.length)return {freq:{type:'weekly',days:days.sort((a,b)=>((a+6)%7)-((b+6)%7))}};
 if(/^(chaque |tous les |toutes les )?(jours?|quotidien(nement)?)$/.test(t))return {freq:{type:'daily'}};
 return {error:`Fréquence non comprise. ${FREQ_HELP}`};
}

/** Prochain envoi strictement après `after` (ou null si le message n'a plus d'envoi prévu). */
export function nextRun(item,after=Date.now(),tz=TZ_DEFAULT){
 const time=parseTime(item?.time);const f=item?.freq;if(!time||!f)return null;
 const [h,mi]=time.split(':').map(Number);
 if(f.type==='once'){const [y,mo,d]=String(f.date).split('-').map(Number);const t=zonedToUtc(y,mo,d,h,mi,tz);return t>after?t:null;}
 const p=parts(after,tz);
 const day=k=>{const dt=new Date(Date.UTC(p.y,p.m-1,p.d+k));return {y:dt.getUTCFullYear(),m:dt.getUTCMonth()+1,d:dt.getUTCDate(),wd:dt.getUTCDay()};};
 if(f.type==='interval'){
  const step=Math.min(23,Math.max(1,Number(f.every)||1))*3600e3;const c=day(0);let t=zonedToUtc(c.y,c.m,c.d,h,mi,tz);
  if(t>after){while(t-step>after)t-=step;return t;}
  return t+(Math.floor((after-t)/step)+1)*step;
 }
 if(f.type==='daily'){for(let k=0;k<3;k++){const c=day(k);const t=zonedToUtc(c.y,c.m,c.d,h,mi,tz);if(t>after)return t;}return null;}
 if(f.type==='weekly'){const days=(f.days||[]).filter(x=>x>=0&&x<=6);if(!days.length)return null;
  for(let k=0;k<9;k++){const c=day(k);if(!days.includes(c.wd))continue;const t=zonedToUtc(c.y,c.m,c.d,h,mi,tz);if(t>after)return t;}return null;}
 if(f.type==='monthly'){
  for(let k=0;k<14;k++){const y=p.y+Math.floor((p.m-1+k)/12),mo=(p.m-1+k)%12+1;const d=Math.min(Number(f.day)||1,daysInMonth(y,mo));
   const t=zonedToUtc(y,mo,d,h,mi,tz);if(t>after)return t;}
  return null;
 }
 return null;
}

/** Description lisible de la fréquence. */
export function describe(item){
 const f=item?.freq||{};const at=`à ${item?.time||'??:??'}`;
 switch(f.type){
  case 'daily':return `chaque jour ${at}`;
  case 'weekly':{const d=f.days||[];
   if(d.length===5&&[1,2,3,4,5].every(x=>d.includes(x)))return `du lundi au vendredi ${at}`;
   if(d.length===2&&d.includes(6)&&d.includes(0))return `le week-end ${at}`;
   if(d.length===7)return `chaque jour ${at}`;
   return `chaque ${d.map(x=>DAY_NAMES[x]).join(', ')} ${at}`;}
  case 'monthly':return `le ${f.day} de chaque mois ${at}${f.day>28?' (ou le dernier jour du mois)':''}`;
  case 'once':{const [y,m,d]=String(f.date).split('-');return `une seule fois, le ${d}/${m}/${y} ${at}`;}
  case 'interval':return `toutes les ${f.every} h (repère ${item.time})`;
 }
 return 'fréquence inconnue';
}

// ---------- Mention ----------
/** '' | everyone | here | <@&id> | id | nom du rôle → {mention} ou {error}. */
export function parseMention(text,guild){
 const t=String(text??'').trim();if(!t||/^(aucune?|non|0|-)$/i.test(t))return {mention:''};
 const n=norm(t).replace(/^@/,'');
 if(n==='everyone'||n==='tout le monde')return {mention:'everyone'};
 if(n==='here'||n==='ici')return {mention:'here'};
 const id=/^<@&(\d{15,22})>$/.exec(t)?.[1]||(/^\d{15,22}$/.test(t)?t:null);
 const cache=guild?.roles?.cache;
 if(id){if(cache&&typeof cache.get==='function'&&!cache.get(id))return {error:'Ce rôle n’existe pas sur le serveur.'};return {mention:id};}
 if(cache&&typeof cache.find==='function'){const r=cache.find(r=>norm(r.name).replace(/^@/,'')===n);if(r&&r.id!==guild.id)return {mention:r.id};}
 return {error:'Mention non comprise : écris `everyone`, `here`, le nom exact d’un rôle ou son identifiant (ou laisse vide).'};
}
const mentionText=m=>m==='everyone'?'@everyone':m==='here'?'@here':m?`<@&${m}>`:'aucune';

// ---------- Données ----------
export function list(s){return Array.isArray(s.scheduled)?s.scheduled:(s.scheduled=[]);}
export const maxFor=guildId=>limitFor('scheduled',guildId);
const find=(s,id)=>list(s).find(x=>x.id===String(id));

/** Crée ou modifie un message à partir des champs de la fenêtre. Renvoie {ok,item} ou {error}. */
export function upsert(s,fields,{id=null,channel=null,by=null,now=Date.now(),guild=null,max=10}={}){
 const text=String(fields.text??'').trim();if(!text)return {error:'Le texte du message est vide.'};
 if(text.length>TEXT_MAX)return {error:`Le texte dépasse ${TEXT_MAX} caractères.`};
 const time=parseTime(fields.time);if(!time)return {error:'Heure invalide : écris-la comme `18:30` ou `9h`.'};
 const tz=tzOf(s);const fr=parseFrequency(fields.freq,now,tz);if(fr.error)return {error:fr.error};
 const mt=parseMention(fields.mention,guild);if(mt.error)return {error:mt.error};
 const freq=fr.freq;
 if(freq.type==='once'){
  let next=nextRun({time,freq},now,tz);
  if(!next&&!freq.yearGiven){const [y,m,d]=freq.date.split('-');freq.date=`${+y+1}-${m}-${d}`;next=nextRun({time,freq},now,tz);}
  if(!next)return {error:'Cette date et cette heure sont déjà passées.'};
 }
 delete freq.yearGiven;
 const title=String(fields.title??'').trim().slice(0,200);
 const items=list(s);let item=id?find(s,id):null;
 if(id&&!item)return {error:'Ce message programmé n’existe plus.'};
 if(!item){
  if(items.length>=max)return {error:`Limite atteinte : ${max} messages programmés sur ce serveur.`};
  s.scheduledSeq=(s.scheduledSeq||0)+1;
  item={id:String(s.scheduledSeq),channel:channel||null,paused:!channel,sent:0,fails:0,created:now,by};
  items.push(item);
 }
 Object.assign(item,{text,time,freq,title,mention:mt.mention,edited:now});
 item.next=nextRun(item,now,tz);item.fails=0;delete item.lastError;
 if(!item.next){item.paused=true;}
 return {ok:true,item};
}

const fill=(text,guild,tz,now)=>String(text)
 .replaceAll('{server}',guild?.name||'le serveur')
 .replaceAll('{members}',Number.isFinite(guild?.memberCount)?guild.memberCount.toLocaleString('fr-FR'):'?')
 .replaceAll('{date}',new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'long',day:'numeric',month:'long'}).format(new Date(now)));

/** Contenu Discord du message (texte ou encadré, mention autorisée seulement si choisie). */
export function buildPayload(item,guild,tz=TZ_DEFAULT,now=Date.now()){
 const text=fill(item.text,guild,tz,now);
 const m=item.mention||'';
 const allowedMentions=m==='everyone'||m==='here'?{parse:['everyone']}:m?{parse:[],roles:[m]}:{parse:[]};
 const prefix=m?mentionText(m):'';
 if(item.title){
  const e=new EmbedBuilder().setColor(0x2f7bff).setTitle(fill(item.title,guild,tz,now).slice(0,256)).setDescription(text.slice(0,4096)).setFooter({text:`${guild?.name||'NexGuard'} • message programmé`});
  return {content:prefix||undefined,embeds:[e],allowedMentions};
 }
 return {content:(prefix?`${prefix}\n`:'')+text.slice(0,2000-(prefix?prefix.length+1:0)),allowedMentions};
}

function botCan(channel,guild,embed){
 const me=guild?.members?.me;if(!channel||!me||typeof channel.permissionsFor!=='function')return {ok:!!channel};
 const perms=channel.permissionsFor(me);const need=[[P.ViewChannel,'Voir le salon'],[P.SendMessages,'Envoyer des messages']];
 if(embed)need.push([P.EmbedLinks,'Intégrer des liens']);
 const miss=need.filter(([f])=>!perms?.has?.(f)).map(([,n])=>n);
 return miss.length?{ok:false,error:`il manque à NexGuard : ${miss.join(', ')}`}:{ok:true};
}
async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}

/** Envoie un message maintenant. Renvoie {ok} ou {error}. */
export async function sendNow(guild,s,item,now=Date.now()){
 const c=await getChannel(guild,item.channel);
 if(!c||typeof c.send!=='function')return {error:'salon introuvable (supprimé ?)'};
 const can=botCan(c,guild,!!item.title);if(!can.ok)return {error:can.error};
 try{await c.send(buildPayload(item,guild,tzOf(s),now));return {ok:true};}
 catch(e){return {error:String(e?.message||e).slice(0,200)};}
}

let scanning=false;
/** Boucle de 60 s : envoie les messages arrivés à échéance. */
export async function scanScheduled(client,now=Date.now()){
 if(scanning)return 0;scanning=true;let sent=0;
 try{
  for(const guild of client.guilds.cache.values()){
   const s=getGuild(guild.id);const items=Array.isArray(s.scheduled)?s.scheduled:[];
   if(!items.length)continue;const tz=tzOf(s);
   for(const item of items){
    if(item.paused||!item.next||item.next>now)continue;
    const late=now-item.next>LATE_LIMIT;
    // Le prochain envoi est calculé et enregistré AVANT l'envoi : pas de doublon même si l'envoi plante.
    item.next=nextRun(item,now,tz);if(!item.next){item.paused=true;item.done=true;}
    save();
    if(late){item.missed=(item.missed||0)+1;save();continue;}
    const r=await sendNow(guild,s,item,now);
    if(r.ok){item.sent=(item.sent||0)+1;item.last=now;item.fails=0;delete item.lastError;sent++;}
    else{
     item.fails=(item.fails||0)+1;item.lastError=r.error;
     if(item.fails>=MAX_FAILS){item.paused=true;
      await logTo(guild,s,`⏰ Message programmé #${item.id} mis en pause après ${MAX_FAILS} échecs : ${r.error}. Corrige-le dans /config panneau → Messages programmés.`);}
    }
    save();
   }
  }
 }finally{scanning=false;}
 return sent;
}

// ---------- Vues ----------
const preview=t=>String(t||'').replace(/\s+/g,' ').slice(0,60)+(String(t||'').length>60?'…':'');
const when=ts=>ts?`<t:${Math.floor(ts/1000)}:f> (<t:${Math.floor(ts/1000)}:R>)`:'—';
const state=x=>x.done?'✅':x.paused?'⏸️':'🟢';

export function listView(guild,s,notice=''){
 const items=list(s);const max=maxFor(guild?.id);const tz=tzOf(s);
 const e=new EmbedBuilder().setColor(0x2f7bff).setTitle(`⏰ Messages programmés (${items.length}/${max})`).setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'NexGuard publie tes annonces **tout seul** à l’heure choisie : une fois, chaque jour, certains jours, chaque mois ou toutes les N heures.',
   `Fuseau horaire : **${tz}**. Variables : \`{server}\`, \`{members}\` (nombre de membres), \`{date}\`.`,'',
   ...(items.length?items.map(x=>`${state(x)} **#${x.id}** « ${preview(x.title||x.text)} » → ${x.channel?`<#${x.channel}>`:'⚠️ aucun salon'} · ${describe(x)}${x.paused?'':` · prochain ${x.next?`<t:${Math.floor(x.next/1000)}:R>`:'—'}`}${x.fails?' · ⚠️ échec':''}`)
    :['Aucun message programmé. Clique sur **➕ Nouveau message** pour créer le premier.'])].join('\n').slice(0,4000));
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}new`).setEmoji('➕').setLabel('Nouveau message').setStyle(ButtonStyle.Success).setDisabled(items.length>=max),
  new ButtonBuilder().setCustomId(`${PREFIX}tz`).setEmoji('🌍').setLabel('Fuseau horaire').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))];
 if(items.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('✏️ Gérer un message programmé…')
  .addOptions(items.slice(0,25).map(x=>({label:`#${x.id} ${preview(x.title||x.text)}`.slice(0,100),value:x.id,description:describe(x).slice(0,100),emoji:state(x)})))));
 return {content:notice||null,embeds:[e],components:rows};
}

export function itemView(guild,s,item,notice='',{confirmDelete=false}={}){
 const tz=tzOf(s);
 const e=new EmbedBuilder().setColor(item.paused?0x99aab5:0x2f7bff).setTitle(`⏰ Message programmé #${item.id}`).setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   `**État** : ${item.done?'✅ terminé (envoi unique fait)':item.paused?'⏸️ en pause':'🟢 actif'}`,
   `**Salon** : ${item.channel?`<#${item.channel}>`:'⚠️ aucun — choisis-en un ci-dessous'}`,
   `**Quand** : ${describe(item)} (${tz})`,
   `**Prochain envoi** : ${item.paused?'—':when(item.next)}`,
   `**Format** : ${item.title?`encadré « ${item.title.slice(0,100)} »`:'texte simple'} · **Mention** : ${mentionText(item.mention)}`,
   `**Envois** : ${item.sent||0}${item.last?` · dernier ${when(item.last)}`:''}${item.missed?` · ${item.missed} manqué(s) (bot hors ligne)`:''}`,
   item.lastError?`⚠️ **Dernier échec** : ${item.lastError}`:'',
   '','**Texte :**',String(item.text).slice(0,TEXT_MAX)].filter(x=>x!=='').join('\n').slice(0,4000));
 const sel=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch:${item.id}`).setPlaceholder('Salon où publier le message').setChannelTypes(...TEXT).setMinValues(1).setMaxValues(1);
 if(item.channel)sel.setDefaultChannels(item.channel);
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(sel),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}pause:${item.id}`).setEmoji(item.paused?'▶️':'⏸️').setLabel(item.paused?'Reprendre':'Mettre en pause').setStyle(item.paused?ButtonStyle.Success:ButtonStyle.Secondary).setDisabled(item.paused&&!item.channel),
   new ButtonBuilder().setCustomId(`${PREFIX}edit:${item.id}`).setEmoji('✏️').setLabel('Modifier').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}preview:${item.id}`).setEmoji('👀').setLabel('Aperçu').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}send:${item.id}`).setEmoji('📤').setLabel('Envoyer maintenant').setStyle(ButtonStyle.Secondary).setDisabled(!item.channel),
   confirmDelete
    ?new ButtonBuilder().setCustomId(`${PREFIX}delok:${item.id}`).setEmoji('⚠️').setLabel('Confirmer la suppression').setStyle(ButtonStyle.Danger)
    :new ButtonBuilder().setCustomId(`${PREFIX}del:${item.id}`).setEmoji('🗑️').setLabel('Supprimer').setStyle(ButtonStyle.Danger)),
  new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('⬅️').setLabel('Tous les messages').setStyle(ButtonStyle.Secondary))]};
}

function field(id,label,value,{style=TextInputStyle.Short,max=60,required=false,placeholder}={}){
 const t=new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);
 if(value!==undefined&&value!==null&&String(value)!=='')t.setValue(String(value).slice(0,max));
 if(placeholder)t.setPlaceholder(placeholder);
 return new ActionRowBuilder().addComponents(t);
}
const freqInput=item=>{const f=item?.freq;if(!f)return '';
 if(f.type==='daily')return 'chaque jour';if(f.type==='interval')return `toutes les ${f.every} heures`;if(f.type==='monthly')return `mois ${f.day}`;
 if(f.type==='once'){const [y,m,d]=f.date.split('-');return `${d}/${m}/${y}`;}
 if(f.type==='weekly')return (f.days||[]).map(x=>DAY_NAMES[x]).join(' ');return '';};
const mentionInput=(m,guild)=>m==='everyone'||m==='here'?m:m?(guild?.roles?.cache?.get?.(m)?.name||m):'';
export function modalFor(item,guild){
 return new ModalBuilder().setCustomId(`${PREFIX}submit:${item?.id||'new'}`).setTitle(item?`Modifier le message #${item.id}`:'Nouveau message programmé')
  .addComponents(
   field('text','Texte du message',item?.text,{style:TextInputStyle.Paragraph,max:TEXT_MAX,required:true,placeholder:'📢 Rappel : la réunion du staff commence dans 1 heure !'}),
   field('time','Heure (ex. 18:30)',item?.time,{max:5,required:true,placeholder:'18:30'}),
   field('freq','Quand ? (chaque jour, lundi jeudi, mois 15…)',freqInput(item),{max:60,placeholder:'chaque jour · lundi jeudi · mois 1 · 25/12/2026'}),
   field('title','Titre d’encadré (vide = texte simple)',item?.title,{max:200,placeholder:'Annonce du jour'}),
   field('mention','Mention (everyone, here, rôle ou vide)',mentionInput(item?.mention,guild),{max:100,placeholder:'vide = aucune mention'}));
}
export function tzModal(s){
 return new ModalBuilder().setCustomId(`${PREFIX}tzsubmit`).setTitle('Fuseau horaire du serveur')
  .addComponents(field('tz','Fuseau (ex. Europe/Paris)',tzOf(s),{max:60,required:true,placeholder:'Europe/Brussels, Europe/Paris, America/Montreal'}));
}

async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
function memberCan(channel,member,mention){
 if(!channel||typeof channel.permissionsFor!=='function'||!member)return true;
 const p=channel.permissionsFor(member);
 if(!p?.has?.(P.ViewChannel)||!p?.has?.(P.SendMessages))return false;
 return true;
}
function canMention(i,mention){
 if(!mention)return true;
 if(i.memberPermissions?.has?.(P.MentionEveryone))return true;
 if(mention==='everyone'||mention==='here')return false;
 return !!i.guild?.roles?.cache?.get?.(mention)?.mentionable;
}

/** Point d'entrée de tous les composants ngsched:. */
export async function handleScheduled(i){
 const id=i.customId;if(!isSchedId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour gérer les messages programmés.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};
 const [,kind,a]=id.split(':');const item=a&&a!=='new'?find(s,a):null;
 const gone=async()=>show(i,listView(i.guild,s,'Ce message programmé n’existe plus.'));
 if(kind==='open'){await show(i,listView(i.guild,s));return true;}
 if(kind==='new'){
  if(list(s).length>=maxFor(i.guildId)){await show(i,listView(i.guild,s,`⛔ Limite atteinte : ${maxFor(i.guildId)} messages programmés.`));return true;}
  await i.showModal(modalFor(null,i.guild));return true;
 }
 if(kind==='tz'){await i.showModal(tzModal(s));return true;}
 if(kind==='tzsubmit'){
  let tz='';try{tz=i.fields.getTextInputValue('tz').trim();}catch{}
  if(!validTz(tz)){await show(i,listView(i.guild,s,'⛔ Fuseau inconnu. Exemples : `Europe/Brussels`, `Europe/Paris`, `Europe/Zurich`, `America/Montreal`, `Africa/Abidjan`.'));return true;}
  s.config.schedTz=tz;const now=Date.now();for(const x of list(s))if(!x.paused)x.next=nextRun(x,now,tz);save();
  await logTo(i.guild,s,`⏰ ${i.user} a réglé le fuseau des messages programmés : ${tz}`);
  await show(i,listView(i.guild,s,`✅ Fuseau horaire : **${tz}**. Les prochains envois ont été recalculés.`));return true;
 }
 if(kind==='pick'){const x=find(s,i.values?.[0]);if(!x){await gone();return true;}await show(i,itemView(i.guild,s,x));return true;}
 if(kind==='submit'){
  const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
  const fields={text:f('text'),time:f('time'),freq:f('freq'),title:f('title'),mention:f('mention')};
  const pm=parseMention(fields.mention,i.guild);
  if(!pm.error&&!canMention(i,pm.mention)){await show(i,item?itemView(i.guild,s,item,'⛔ Tu n’as pas la permission de mentionner ce rôle (permission **Mentionner @everyone** requise). Rien n’a changé.'):listView(i.guild,s,'⛔ Tu n’as pas la permission de mentionner ce rôle (permission **Mentionner @everyone** requise). Rien n’a été créé.'));return true;}
  if(a!=='new'&&!item){await gone();return true;}
  // Nouveau message : salon actuel par défaut si NexGuard et le membre peuvent y écrire, sinon en pause sans salon.
  let channel=null;
  if(!item){const c=i.channel;if(c&&TEXT.includes(c.type)&&botCan(c,i.guild,!!fields.title.trim()).ok&&memberCan(c,i.member))channel=c.id;}
  const r=upsert(s,fields,{id:item?.id,channel,by:i.user?.id,guild:i.guild,max:maxFor(i.guildId)});
  if(r.error){const msg=`⛔ ${r.error} Rien n’a été enregistré.`;await show(i,item?itemView(i.guild,s,item,msg):listView(i.guild,s,msg));return true;}
  save();
  await logTo(i.guild,s,`⏰ ${i.user} a ${item?'modifié':'créé'} le message programmé #${r.item.id} (${describe(r.item)}${r.item.channel?` dans <#${r.item.channel}>`:''}).`);
  const note=item?'✅ Message modifié.':r.item.channel?`✅ Message créé dans <#${r.item.channel}>. Tu peux changer de salon ci-dessous.`:'✅ Message créé, **en pause** : choisis le salon ci-dessous puis clique sur **Reprendre**.';
  await show(i,itemView(i.guild,s,r.item,note+(r.item.next&&!r.item.paused?` Prochain envoi <t:${Math.floor(r.item.next/1000)}:R>.`:'')));return true;
 }
 if(!item){await gone();return true;}
 if(kind==='ch'){
  const cid=i.values?.[0];const c=await getChannel(i.guild,cid);
  if(!c){await show(i,itemView(i.guild,s,item,'⛔ Salon introuvable.'));return true;}
  const can=botCan(c,i.guild,!!item.title);
  if(!can.ok){await show(i,itemView(i.guild,s,item,`⛔ Impossible de publier dans <#${cid}> : ${can.error}.`));return true;}
  if(!memberCan(c,i.member)){await show(i,itemView(i.guild,s,item,`⛔ Tu ne peux pas écrire toi-même dans <#${cid}> : choisis un autre salon.`));return true;}
  const was=item.channel;item.channel=cid;item.fails=0;delete item.lastError;save();
  await logTo(i.guild,s,`⏰ ${i.user} a déplacé le message programmé #${item.id} vers <#${cid}>.`);
  await show(i,itemView(i.guild,s,item,`✅ Salon : <#${cid}>.${!was&&item.paused?' Clique sur **Reprendre** pour l’activer.':''}`));return true;
 }
 if(kind==='pause'){
  if(item.paused){
   if(!item.channel){await show(i,itemView(i.guild,s,item,'⛔ Choisis d’abord un salon.'));return true;}
   const next=nextRun(item,Date.now(),tzOf(s));
   if(!next){await show(i,itemView(i.guild,s,item,'⛔ Cette date est passée : clique sur **Modifier** pour choisir une nouvelle date.'));return true;}
   item.paused=false;item.done=false;item.next=next;item.fails=0;delete item.lastError;
  }else item.paused=true;
  save();
  await logTo(i.guild,s,`⏰ ${i.user} a ${item.paused?'mis en pause':'repris'} le message programmé #${item.id}.`);
  await show(i,itemView(i.guild,s,item,item.paused?'⏸️ Message en pause.':`▶️ Message actif. Prochain envoi <t:${Math.floor(item.next/1000)}:R>.`));return true;
 }
 if(kind==='edit'){await i.showModal(modalFor(item,i.guild));return true;}
 if(kind==='preview'){
  const p=buildPayload(item,i.guild,tzOf(s));
  await i.reply({content:`👀 **Aperçu** (rien n’a été publié, aucune mention envoyée)\n${p.content||''}`.slice(0,2000),embeds:p.embeds||[],...E});return true;
 }
 if(kind==='send'){
  await i.deferUpdate?.();
  const r=await sendNow(i.guild,s,item);
  if(r.ok){item.sent=(item.sent||0)+1;item.last=Date.now();item.fails=0;delete item.lastError;save();await logTo(i.guild,s,`⏰ ${i.user} a envoyé maintenant le message programmé #${item.id} dans <#${item.channel}>.`);}
  const v=itemView(i.guild,s,item,r.ok?`📤 Envoyé dans <#${item.channel}>. L’horaire prévu ne change pas.`:`⛔ Envoi impossible : ${r.error}.`);
  await (i.deferred?i.editReply(v):show(i,v));return true;
 }
 if(kind==='del'){await show(i,itemView(i.guild,s,item,'⚠️ Supprimer ce message programmé ? Clique sur **Confirmer la suppression**.',{confirmDelete:true}));return true;}
 if(kind==='delok'){
  s.scheduled=list(s).filter(x=>x!==item);save();
  await logTo(i.guild,s,`⏰ ${i.user} a supprimé le message programmé #${item.id}.`);
  await show(i,listView(i.guild,s,`🗑️ Message #${item.id} supprimé.`));return true;
 }
 await show(i,listView(i.guild,s));return true;
}
