// V40 — Événements avec inscriptions.
// Réglage dans /config panneau → « Événements ». Identifiants : ngevt:
// - le staff crée un événement (titre, date, places, rappel, description) publié dans le salon où il se trouve ;
// - les membres s'inscrivent avec un bouton ; quand c'est complet, ils passent en liste d'attente ;
// - une place libérée est donnée automatiquement au premier de la liste d'attente (prévenu en privé) ;
// - rappel en privé aux inscrits avant le début, puis annonce du début dans le salon avec la mention des inscrits ;
// - le staff peut annuler (les inscrits sont prévenus). Tout passe dans les journaux du serveur.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {zonedToUtc,tzOf,parseTime} from './scheduled-messages.js';
import {parseDuree} from './v21.js';

export const PREFIX='ngevt:';
export const MAX_OPEN=20;            // événements à venir par serveur
export const MAX_PLACES=500;         // places au maximum (et inscrits si « illimité »)
export const MAX_WAITING=200;        // liste d'attente au maximum
export const KEEP_DAYS=30;           // événements terminés ou annulés gardés 30 jours
export const LATE_START_MS=6*3600e3; // après 6 h de retard (bot hors ligne), pas de mention du début
export const DEFAULT_REMIND=60;      // minutes
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const DAY=864e5;
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
export const isEventId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Réglages et données ----------
export function settings(s){
 const v=(s.eventsPlus&&typeof s.eventsPlus==='object')?s.eventsPlus:(s.eventsPlus={});
 v.seq??=0;
 if(!Number.isInteger(v.remind)||v.remind<0||v.remind>10080)v.remind=DEFAULT_REMIND;
 if(!Array.isArray(v.list))v.list=[];
 return v;
}
export const findEvent=(v,id)=>v.list.find(e=>String(e.id)===String(id))||null;
export const upcoming=(v,now=Date.now())=>v.list.filter(e=>e.status==='open'&&e.at>now).sort((a,b)=>a.at-b.at);

function localParts(t,tz){
 const o={};
 for(const p of new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(t)))o[p.type]=p.value;
 return {y:+o.year,m:+o.month,d:+o.day};
}
const validDay=(y,m,d)=>m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(y,m,0)).getUTCDate();

/**
 * Lit la date écrite par le staff, dans le fuseau du serveur.
 * « 31/12 20:30 », « 31/12/2026 20h », « demain 18h », « aujourd’hui 21h30 », « 2h », « dans 3j ».
 * Renvoie {at} ou {error}.
 */
export function parseWhen(text,now=Date.now(),tz='Europe/Paris'){
 const raw=String(text??'').trim().toLowerCase().replace(/[’`]/g,"'").replace(/\s+/g,' ');
 const help='Exemples : `31/12 20:30`, `31/12/2026 20h`, `demain 18h`, `aujourd\'hui 21h30`, `2h`, `3j`.';
 if(!raw)return {error:`Indique la date et l’heure. ${help}`};
 let at=null;
 const rel=parseDuree(raw.replace(/^dans /,''));
 if(rel)at=now+rel;
 else{
  let m=/^(aujourd'hui|demain|apres-demain|après-demain) (?:a |à )?(.+)$/.exec(raw);
  if(m){
   const time=parseTime(m[2]);if(!time)return {error:`Heure non comprise. ${help}`};
   const add=m[1]==='demain'?1:m[1]==="aujourd'hui"?0:2;
   const p=localParts(now,tz);const dt=new Date(Date.UTC(p.y,p.m-1,p.d+add));
   const [h,mi]=time.split(':').map(Number);
   at=zonedToUtc(dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate(),h,mi,tz);
  }else{
   m=/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?(?: (?:a |à )?(.+))?$/.exec(raw);
   if(!m)return {error:`Date non comprise. ${help}`};
   const d=+m[1],mo=+m[2];let y=m[3]?+m[3]:null;if(y!=null&&y<100)y+=2000;
   const time=m[4]?parseTime(m[4]):'20:00';
   if(!time)return {error:`Heure non comprise. ${help}`};
   const [h,mi]=time.split(':').map(Number);
   const cur=localParts(now,tz).y;
   const yy=y??cur;
   if(!validDay(yy,mo,d))return {error:'Cette date n’existe pas.'};
   at=zonedToUtc(yy,mo,d,h,mi,tz);
   if(y==null&&at<=now&&validDay(cur+1,mo,d))at=zonedToUtc(cur+1,mo,d,h,mi,tz);
  }
 }
 if(!Number.isFinite(at))return {error:`Date non comprise. ${help}`};
 if(at<=now+60e3)return {error:'Cette date est déjà passée (ou dans moins d’une minute).'};
 if(at>now+365*DAY)return {error:'L’événement doit avoir lieu dans moins d’un an.'};
 return {at};
}

/** Lit la fenêtre de création. Renvoie {title,desc,at,max,remind} ou {error}. */
export function parseEventForm(fields,now=Date.now(),tz='Europe/Paris'){
 const title=String(fields.title??'').replace(/\s+/g,' ').trim();
 if(title.length<2)return {error:'Le titre est trop court.'};
 if(title.length>100)return {error:'Le titre est trop long (100 caractères maximum).'};
 const w=parseWhen(fields.when,now,tz);if(w.error)return {error:w.error};
 const pl=String(fields.places??'').trim();
 const max=pl===''?0:Number(pl);
 if(!Number.isInteger(max)||max<0||max>MAX_PLACES)return {error:`Le nombre de places doit être un nombre entier entre 1 et ${MAX_PLACES} (vide ou 0 = illimité).`};
 const rm=String(fields.remind??'').trim();
 const remind=rm===''?DEFAULT_REMIND:Number(rm);
 if(!Number.isInteger(remind)||remind<0||remind>10080)return {error:'Le rappel doit être un nombre entier de minutes entre 0 et 10080 (7 jours). 0 = pas de rappel.'};
 const desc=String(fields.desc??'').trim().slice(0,1000);
 return {title,desc,at:w.at,max,remind};
}

// ---------- Règles d'inscription ----------
/** Inscrit un membre. Renvoie {state:'going'|'waiting'|'already-going'|'already-waiting'} ou {error}. */
export function join(ev,uid,now=Date.now()){
 if(!ev||ev.status==='cancelled')return {error:'Cet événement a été annulé.'};
 if(ev.status!=='open'||ev.at<=now)return {error:'Les inscriptions sont terminées : l’événement a commencé.'};
 ev.going??=[];ev.waiting??=[];
 if(ev.going.includes(uid))return {state:'already-going'};
 if(ev.waiting.includes(uid))return {state:'already-waiting',rank:ev.waiting.indexOf(uid)+1};
 const cap=ev.max>0?ev.max:MAX_PLACES;
 if(ev.going.length<cap){ev.going.push(uid);return {state:'going'};}
 if(ev.waiting.length>=MAX_WAITING)return {error:'L’événement est complet et la liste d’attente aussi.'};
 ev.waiting.push(uid);return {state:'waiting',rank:ev.waiting.length};
}
/** Désinscrit un membre. Renvoie {state:'left'|'left-waiting'|'not-registered',promoted?} ou {error}. */
export function leave(ev,uid,now=Date.now()){
 if(!ev)return {error:'Événement introuvable.'};
 ev.going??=[];ev.waiting??=[];
 if(ev.waiting.includes(uid)){ev.waiting=ev.waiting.filter(x=>x!==uid);return {state:'left-waiting'};}
 if(!ev.going.includes(uid))return {state:'not-registered'};
 ev.going=ev.going.filter(x=>x!==uid);
 let promoted=null;
 if(ev.status==='open'&&ev.at>now&&ev.waiting.length&&(ev.max<=0||ev.going.length<ev.max)){promoted=ev.waiting.shift();ev.going.push(promoted);}
 return {state:'left',promoted};
}

/** Peut créer ou annuler : Gérer les événements, Gérer le serveur ou rôle du staff. */
export function isOrganizer(i,s){
 const p=i.memberPermissions;
 if(p?.has?.(P.ManageEvents)||p?.has?.(P.ManageGuild))return true;
 const staff=s.config?.staffRole;const roles=i.member?.roles;
 if(!staff||!roles)return false;
 return Array.isArray(roles)?roles.includes(staff):!!roles.cache?.has?.(staff);
}

function botCan(channel,guild){
 const me=guild?.members?.me;if(!channel)return {ok:false,error:'salon introuvable'};
 if(typeof channel.send!=='function')return {ok:false,error:'ce salon ne reçoit pas de messages'};
 if(!me||typeof channel.permissionsFor!=='function')return {ok:true};
 const perms=channel.permissionsFor(me);
 const miss=[[P.ViewChannel,'Voir le salon'],[P.SendMessages,'Envoyer des messages'],[P.EmbedLinks,'Intégrer des liens']].filter(([f])=>!perms?.has?.(f)).map(([,n])=>n);
 return miss.length?{ok:false,error:`il manque à NexGuard : ${miss.join(', ')}`}:{ok:true};
}
async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
async function dmUser(guild,userId,text){
 try{const user=await guild?.client?.users?.fetch?.(userId);if(!user?.send)return false;
  await user.send({content:String(text).slice(0,1900),allowedMentions:{parse:[]}});return true;}catch{return false;}
}
/** Mentions qui tiennent dans un message (≤ 1900 caractères, 100 personnes maximum). */
export function mentionChunk(ids,prefix=''){
 const out=[];let len=prefix.length;
 for(const id of ids){const m=`<@${id}>`;if(out.length>=100||len+m.length+1>1900)break;out.push(id);len+=m.length+1;}
 return {content:prefix+out.map(id=>`<@${id}>`).join(' '),users:out,rest:ids.length-out.length};
}
export function prune(v,now=Date.now()){
 v.list=v.list.filter(e=>e.status==='open'||(e.endedAt||e.at||0)>now-KEEP_DAYS*DAY);
}

// ---------- Vues ----------
const STATUS={open:['🟢','Inscriptions ouvertes',0x38d6ff],started:['🎬','En cours / terminé',0x57f287],cancelled:['❌','Annulé',0xed4245]};
const placesText=ev=>ev.max>0?`${ev.going.length}/${ev.max}${ev.going.length>=ev.max?' — **complet**':''}`:`${ev.going.length} (illimité)`;
function listText(ids,limit=40){
 if(!ids.length)return '—';
 const shown=ids.slice(0,limit).map(id=>`<@${id}>`).join(', ');
 return (ids.length>limit?`${shown} … et ${ids.length-limit} autre(s)`:shown).slice(0,1024);
}

/** Message public de l'événement. */
export function eventView(ev,now=Date.now()){
 ev.going??=[];ev.waiting??=[];
 const [emo,label,color]=STATUS[ev.status]||STATUS.open;
 const open=ev.status==='open'&&ev.at>now;
 const lines=[ev.desc?`${ev.desc}\n`:'',
  `🕒 **Quand** : ${ts(ev.at,'F')} (${ts(ev.at,'R')})`,
  `🎟️ **Places** : ${placesText(ev)}`,
  ev.waiting.length?`⏳ **Liste d’attente** : ${ev.waiting.length} personne(s)`:'',
  `${emo} **${label}**${ev.status==='cancelled'&&ev.reason?` — ${ev.reason}`:''}`,
  open&&ev.remind>0?`🔔 Les inscrits reçoivent un rappel en privé ${ev.remind>=60&&ev.remind%60===0?`${ev.remind/60} h`:`${ev.remind} min`} avant.`:'',
  `👤 Organisé par <@${ev.by}>`].filter(Boolean);
 const e=new EmbedBuilder().setColor(color).setTitle(`📅 ${ev.title}`.slice(0,256)).setDescription(lines.join('\n').slice(0,4096))
  .setFields([{name:`🙋 Inscrits (${ev.going.length})`,value:listText(ev.going)}])
  .setFooter({text:`Événement n°${ev.id} • NexGuard`});
 const row=new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}join:${ev.id}`).setEmoji('🙋').setLabel(ev.max>0&&ev.going.length>=ev.max?'Liste d’attente':'S’inscrire').setStyle(ButtonStyle.Success).setDisabled(!open),
  new ButtonBuilder().setCustomId(`${PREFIX}leave:${ev.id}`).setEmoji('🚪').setLabel('Se désinscrire').setStyle(ButtonStyle.Secondary).setDisabled(!open),
  new ButtonBuilder().setCustomId(`${PREFIX}who:${ev.id}`).setEmoji('👥').setLabel('Participants').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}cancel:${ev.id}`).setEmoji('🗑️').setLabel('Annuler (staff)').setStyle(ButtonStyle.Danger).setDisabled(!open));
 return {embeds:[e],components:[row],allowedMentions:{parse:[]}};
}

/** Liste complète, visible seulement par la personne qui la demande. */
export function whoText(ev){
 const g=ev.going||[],w=ev.waiting||[];
 const t=[`👥 **${ev.title}** — ${placesText(ev)}`,'',`🙋 **Inscrits (${g.length})**`,g.map((id,k)=>`${k+1}. <@${id}>`).join('\n')||'Personne pour l’instant.'];
 if(w.length)t.push('',`⏳ **Liste d’attente (${w.length})**`,w.map((id,k)=>`${k+1}. <@${id}>`).join('\n'));
 const s=t.join('\n');return s.length>1900?s.slice(0,1880)+'\n…':s;
}

export function createModal(v){
 const f=(id,label,style,{required=false,max=100,value,placeholder}={})=>{const t=new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);if(value!=null)t.setValue(String(value));if(placeholder)t.setPlaceholder(placeholder);return new ActionRowBuilder().addComponents(t);};
 return new ModalBuilder().setCustomId(`${PREFIX}newsubmit`).setTitle('Créer un événement').addComponents(
  f('title','Titre de l’événement',TextInputStyle.Short,{required:true,max:100,placeholder:'Soirée jeux, tournoi, réunion…'}),
  f('when','Date et heure (ex. 31/12 20:30 ou demain 18h)',TextInputStyle.Short,{required:true,max:40,placeholder:'31/12 20:30'}),
  f('places','Places (vide = illimité)',TextInputStyle.Short,{max:4,placeholder:'10'}),
  f('remind','Rappel en privé : minutes avant (0 = aucun)',TextInputStyle.Short,{max:5,value:v.remind}),
  f('desc','Description (facultatif)',TextInputStyle.Paragraph,{max:1000,placeholder:'Programme, lien, règles…'}));
}
export function cancelModal(id){
 return new ModalBuilder().setCustomId(`${PREFIX}cancelsubmit:${id}`).setTitle(`Annuler l’événement n°${id}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Raison (envoyée aux inscrits, facultatif)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200)));
}
export function remindModal(v){
 return new ModalBuilder().setCustomId(`${PREFIX}defsubmit`).setTitle('Rappel par défaut').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('remind').setLabel('Minutes avant le début (0 = aucun rappel)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(5).setValue(String(v.remind))));
}

const link=(gid,ev)=>ev.channel&&ev.message?`https://discord.com/channels/${gid}/${ev.channel}/${ev.message}`:null;
export function panelView(guild,s,notice='',now=Date.now()){
 const v=settings(s);const up=upcoming(v,now);
 const e=new EmbedBuilder().setColor(0x38d6ff).setTitle('📅 Événements avec inscriptions').setFooter({text:`Fuseau horaire : ${tzOf(s)} • Visible uniquement par toi • NexGuard`})
  .setDescription([
   'Crée un événement avec une **date**, des **places limitées** et une description. Les membres s’inscrivent avec un bouton ; quand c’est complet, ils passent en **liste d’attente** et récupèrent automatiquement une place libérée.','',
   `🔔 **Rappel par défaut** : ${v.remind?`${v.remind} min avant le début, en message privé`:'aucun'}`,
   `🧑‍💼 **Qui organise** : Gérer les événements, Gérer le serveur${s.config?.staffRole?` ou <@&${s.config.staffRole}>`:''}`,
   `📣 Au début, NexGuard l’annonce dans le salon de l’événement en mentionnant les inscrits.`,
   '',`🗓️ **À venir (${up.length}/${MAX_OPEN})**`,
   ...up.slice(0,10).map(ev=>`• **${ev.title}** — ${ts(ev.at)} · ${placesText(ev)}${ev.waiting?.length?` · ⏳ ${ev.waiting.length}`:''}${link(guild?.id,ev)?` · [voir](${link(guild?.id,ev)})`:''}`),
   up.length?'':'Aucun événement prévu.',
   up.length>10?`… et ${up.length-10} autre(s).`:'',
   v.lastError?`⚠️ **Dernier problème** : ${v.lastError}`:'',
   '','💡 Va dans le salon où annoncer l’événement, ouvre ce panneau et clique sur **Créer un événement ici**. Le fuseau horaire se règle dans **Messages programmés**.'].filter(x=>x!=='').join('\n').slice(0,4000));
 return {content:notice||null,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}new`).setEmoji('➕').setLabel('Créer un événement ici').setStyle(ButtonStyle.Success).setDisabled(up.length>=MAX_OPEN),
  new ButtonBuilder().setCustomId(`${PREFIX}def`).setEmoji('🔔').setLabel('Rappel par défaut').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('🔄').setLabel('Actualiser').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))]};
}

async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function refreshMessage(guild,ev,now=Date.now()){
 if(!ev.channel||!ev.message)return false;
 const c=await getChannel(guild,ev.channel);
 const msg=await c?.messages?.fetch?.(ev.message).catch(()=>null);
 if(!msg?.edit)return false;
 await msg.edit(eventView(ev,now)).catch(()=>{});return true;
}

// ---------- Tâche régulière (boucle de 60 s) : rappels et début ----------
let scanning=false;
export async function scanEvents(client,now=Date.now()){
 if(scanning)return 0;scanning=true;let done=0;
 try{
  for(const guild of client.guilds.cache.values()){
   const s=getGuild(guild.id);if(!s.eventsPlus?.list?.length)continue;const v=settings(s);
   for(const ev of v.list){
    if(ev.status!=='open')continue;
    // Rappel en privé (marqué AVANT l'envoi : jamais deux fois).
    if(!ev.reminded&&ev.remind>0&&now>=ev.at-ev.remind*60e3&&now<ev.at){
     ev.reminded=true;save();
     const failed=[];
     for(const uid of (ev.going||[]).slice(0,MAX_PLACES)){
      const ok=await dmUser(guild,uid,`🔔 **Rappel** : l’événement **${ev.title}** sur **${guild.name}** commence ${ts(ev.at,'R')} (${ts(ev.at,'t')}).${link(guild.id,ev)?`\n${link(guild.id,ev)}`:''}\nTu ne peux plus venir ? Désinscris-toi pour laisser ta place.`);
      if(!ok)failed.push(uid);
     }
     if(failed.length){
      const c=await getChannel(guild,ev.channel);
      const m=mentionChunk(failed,`🔔 **${ev.title}** commence ${ts(ev.at,'R')} ! `);
      await c?.send?.({content:m.content,allowedMentions:{users:m.users}}).catch(()=>{});
     }
     done++;
    }
    // Début.
    if(now>=ev.at){
     ev.status='started';ev.endedAt=now;save();
     const c=await getChannel(guild,ev.channel);
     if(now-ev.at<=LATE_START_MS&&c?.send){
      const m=mentionChunk(ev.going||[],`📣 **${ev.title}** commence maintenant !${ev.going?.length?' ':''}`);
      await c.send({content:m.content+(m.rest?` … et ${m.rest} autre(s)`:''),allowedMentions:{users:m.users}}).catch(()=>{});
     }
     await refreshMessage(guild,ev,now);
     done++;
    }
   }
   const before=v.list.length;prune(v,now);if(v.list.length!==before)save();
  }
 }finally{scanning=false;}
 return done;
}

/** Un membre quitte le serveur : sa place est libérée (et donnée au premier de la liste d'attente). */
export async function onEventMemberLeave(member,now=Date.now()){
 const s=getGuild(member.guild.id);if(!s.eventsPlus?.list?.length)return;const v=settings(s);
 for(const ev of upcoming(v,now)){
  if(!(ev.going||[]).includes(member.id)&&!(ev.waiting||[]).includes(member.id))continue;
  const r=leave(ev,member.id,now);save();
  if(r.promoted)await dmUser(member.guild,r.promoted,`🎉 Une place s’est libérée : tu es maintenant **inscrit** à **${ev.title}** sur **${member.guild.name}** (${ts(ev.at,'F')}).`);
  await refreshMessage(member.guild,ev,now);
 }
}

// ---------- Point d'entrée de tous les composants ngevt: ----------
export async function handleEvents(i){
 const id=i.customId;if(!isEventId(id))return false;
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const [,kind,arg]=id.split(':');
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};

 // --- Membres ---
 if(kind==='join'||kind==='leave'||kind==='who'){
  const ev=findEvent(v,arg);
  if(!ev){await say(i,'⛔ Événement introuvable (trop ancien ?).');return true;}
  if(kind==='who'){await say(i,whoText(ev));return true;}
  if(kind==='join'){
   const r=join(ev,i.user.id);
   if(r.error){await say(i,`⛔ ${r.error}`);return true;}
   if(r.state==='already-going'){await say(i,`ℹ️ Tu es déjà inscrit à **${ev.title}**.`);return true;}
   if(r.state==='already-waiting'){await say(i,`ℹ️ Tu es déjà en liste d’attente (position ${r.rank}).`);return true;}
   save();
   await i.update(eventView(ev)).catch(()=>{});
   await say(i,r.state==='going'?`✅ Tu es **inscrit** à **${ev.title}** (${ts(ev.at,'F')}).${ev.remind>0?' Tu recevras un rappel en privé.':''}`:`⏳ C’est complet : tu es en **liste d’attente** (position ${r.rank}). Si une place se libère, elle est pour toi et je te préviens en privé.`);
   return true;
  }
  const r=leave(ev,i.user.id);
  if(r.error){await say(i,`⛔ ${r.error}`);return true;}
  if(r.state==='not-registered'){await say(i,'ℹ️ Tu n’es pas inscrit à cet événement.');return true;}
  save();
  await i.update(eventView(ev)).catch(()=>{});
  await say(i,r.state==='left-waiting'?'🚪 Tu as quitté la liste d’attente.':'🚪 Tu es désinscrit. Merci d’avoir libéré ta place !');
  if(r.promoted){
   const ok=await dmUser(i.guild,r.promoted,`🎉 Une place s’est libérée : tu es maintenant **inscrit** à **${ev.title}** sur **${i.guild?.name||'le serveur'}** (${ts(ev.at,'F')}).`);
   if(!ok){const c=i.channel;await c?.send?.({content:`🎉 <@${r.promoted}>, une place s’est libérée : tu es inscrit à **${ev.title}** !`,allowedMentions:{users:[r.promoted]}}).catch(()=>{});}
  }
  return true;
 }

 // --- Organisateurs ---
 if(!isOrganizer(i,s)){await say(i,'⛔ Seul le staff (rôle du staff, **Gérer les événements** ou **Gérer le serveur**) peut gérer les événements.');return true;}

 if(kind==='cancel'||kind==='cancelsubmit'){
  const ev=findEvent(v,arg);
  if(!ev){await say(i,'⛔ Événement introuvable.');return true;}
  if(ev.status!=='open'){await say(i,'ℹ️ Cet événement est déjà terminé ou annulé.');return true;}
  if(kind==='cancel'){await i.showModal(cancelModal(ev.id));return true;}
  ev.status='cancelled';ev.endedAt=Date.now();ev.reason=String(f('reason')).trim().slice(0,200)||null;ev.cancelledBy=i.user.id;save();
  if(i.isFromMessage?.())await i.update(eventView(ev)).catch(()=>{});else await refreshMessage(i.guild,ev);
  let dmFail=0;
  for(const uid of [...(ev.going||[]),...(ev.waiting||[])].slice(0,MAX_PLACES+MAX_WAITING)){
   const ok=await dmUser(i.guild,uid,`❌ L’événement **${ev.title}** sur **${i.guild?.name||'le serveur'}** (${ts(ev.at,'F')}) est **annulé**.${ev.reason?`\n📝 Raison : ${ev.reason}`:''}`);
   if(!ok)dmFail++;
  }
  await logTo(i.guild,s,`❌ ${i.user} a annulé l’événement n°${ev.id} « ${ev.title} »${ev.reason?` — ${ev.reason}`:''}.`);
  await say(i,`✅ Événement annulé. ${(ev.going?.length||0)+(ev.waiting?.length||0)} personne(s) prévenue(s)${dmFail?` (${dmFail} avec les messages privés fermés)`:''}.`);
  return true;
 }
 if(kind==='open'){await show(i,panelView(i.guild,s));return true;}
 if(kind==='new'){
  if(upcoming(v).length>=MAX_OPEN){await show(i,panelView(i.guild,s,`⛔ ${MAX_OPEN} événements à venir au maximum. Attends qu’un événement soit passé ou annules-en un.`));return true;}
  await i.showModal(createModal(v));return true;
 }
 if(kind==='def'){await i.showModal(remindModal(v));return true;}
 if(kind==='defsubmit'){
  const n=Number(String(f('remind')).trim());
  if(!Number.isInteger(n)||n<0||n>10080){await show(i,panelView(i.guild,s,'⛔ Indique un nombre entier de minutes entre 0 et 10080. Rien n’a changé.'));return true;}
  v.remind=n;save();
  await show(i,panelView(i.guild,s,`✅ Rappel par défaut : ${n?`${n} min avant`:'aucun'}. Il s’applique aux prochains événements.`));return true;
 }
 if(kind==='newsubmit'){
  if(upcoming(v).length>=MAX_OPEN){await show(i,panelView(i.guild,s,`⛔ ${MAX_OPEN} événements à venir au maximum.`));return true;}
  const r=parseEventForm({title:f('title'),when:f('when'),places:f('places'),remind:f('remind'),desc:f('desc')},Date.now(),tzOf(s));
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a été créé.`));return true;}
  const target=i.channel;const can=botCan(target,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible de publier ici : ${can.error}.`));return true;}
  const ev={id:++v.seq,title:r.title,desc:r.desc,at:r.at,max:r.max,remind:r.remind,channel:target.id,message:null,by:i.user.id,going:[],waiting:[],status:'open',reminded:false,createdAt:Date.now()};
  v.list.push(ev);save();
  try{const msg=await target.send(eventView(ev));ev.message=msg?.id||null;delete v.lastError;prune(v);save();}
  catch(e){v.list=v.list.filter(x=>x!==ev);v.lastError=`publication impossible : ${String(e?.message||e).slice(0,150)}`;save();
   await show(i,panelView(i.guild,s,`⛔ Publication impossible : ${String(e?.message||e).slice(0,150)}. Rien n’a été créé.`));return true;}
  await logTo(i.guild,s,`📅 ${i.user} a créé l’événement n°${ev.id} « ${ev.title} » pour le ${ts(ev.at)} dans <#${target.id}>.`);
  await show(i,panelView(i.guild,s,`✅ Événement **${ev.title}** publié dans <#${target.id}> pour le ${ts(ev.at,'F')}.`));
  return true;
 }
 await show(i,panelView(i.guild,s));return true;
}
