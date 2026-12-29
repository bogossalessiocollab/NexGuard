// V45 — Salons vocaux temporaires (« Crée ta salle »).
// Réglage dans /config panneau → « Vocaux temporaires ». Identifiants des composants : ngvoc:
// - le staff choisit (ou fait créer par NexGuard) un salon vocal « ➕ Crée ta salle » ; jusqu'à 5 par serveur ;
// - un membre qui le rejoint reçoit tout de suite SA salle vocale, dans la même catégorie, et y est déplacé ;
// - la salle est supprimée toute seule quand elle est vide (même après un redémarrage du bot) ;
// - le créateur gère sa salle avec un panneau dans le salon textuel du vocal : verrouiller, masquer, renommer,
//   limite de places, expulser et bloquer, autoriser un membre, donner la salle ; le staff (Gérer les salons) aussi ;
// - si le créateur part, la salle passe au membre suivant ; un membre peut « récupérer » une salle sans créateur ;
// - anti-abus : une seule salle par membre, 5 créations par membre toutes les 10 minutes, 50 salles par serveur,
//   2 renommages par salle toutes les 10 minutes (limite de Discord) ;
// - permissions de NexGuard vérifiées (gérer les salons, déplacer des membres, gérer les permissions pour verrouiller).
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,UserSelectMenuBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngvoc:';
export const MAX_HUBS=5;
export const MAX_ROOMS=50;
export const NAME_MAX=100;
export const DEFAULT_NAME='🔊 Salle de {pseudo}';
export const CREATE_LIMIT=5;              // créations par membre…
export const CREATE_WINDOW=10*60e3;       // …sur 10 minutes
export const RENAME_LIMIT=2;              // Discord : 2 renommages par salon toutes les 10 minutes
export const RENAME_WINDOW=10*60e3;
export const EMPTY_GRACE=30e3;            // une salle vide depuis le redémarrage est supprimée après 30 s
const MAX_ROLE_EDITS=20;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
export const isTempVoiceId=id=>typeof id==='string'&&id.startsWith(PREFIX);
const VOICE=[ChannelType.GuildVoice];
const SNOWFLAKE=/^\d{5,25}$/;

// ---------- Données ----------
const clampInt=(n,min,max,def)=>Number.isInteger(n)&&n>=min&&n<=max?n:def;
export function settings(s){
 const v=(s.tempVoice&&typeof s.tempVoice==='object'&&!Array.isArray(s.tempVoice))?s.tempVoice:(s.tempVoice={});
 v.enabled=v.enabled===true;
 if(!Array.isArray(v.hubs))v.hubs=[];
 const seen=new Set();
 v.hubs=v.hubs.filter(h=>{if(!h||typeof h!=='object'||typeof h.channel!=='string'||!h.channel||seen.has(h.channel))return false;seen.add(h.channel);return true;}).slice(0,MAX_HUBS);
 if(!Number.isInteger(v.seq)||v.seq<0)v.seq=0;
 v.seq=Math.max(v.seq,v.hubs.reduce((m,h)=>Math.max(m,Number(h.id)||0),0));
 for(const h of v.hubs){
  if(!Number.isInteger(h.id)||h.id<1)h.id=++v.seq;
  h.name=typeof h.name==='string'&&h.name.trim()?h.name.slice(0,NAME_MAX):DEFAULT_NAME;
  h.limit=clampInt(h.limit,0,99,0);
 }
 if(!v.rooms||typeof v.rooms!=='object'||Array.isArray(v.rooms))v.rooms={};
 for(const [id,r] of Object.entries(v.rooms)){
  if(!r||typeof r!=='object'||typeof r.owner!=='string'||!r.owner||seen.has(id)){delete v.rooms[id];continue;}
  if(!Array.isArray(r.blocked))r.blocked=[];
  r.blocked=r.blocked.filter(x=>typeof x==='string').slice(0,50);
  if(!Array.isArray(r.renames))r.renames=[];
  if(!Number.isFinite(r.at))r.at=0;
  if(r.locked!=null&&(typeof r.locked!=='object'||Array.isArray(r.locked)))r.locked=null;
  if(r.hidden!=null&&(typeof r.hidden!=='object'||Array.isArray(r.hidden)))r.hidden=null;
 }
 v.created=Number.isInteger(v.created)&&v.created>0?v.created:0;
 return v;
}
export const isActive=s=>s?.tempVoice?.enabled===true&&Array.isArray(s.tempVoice.hubs)&&s.tempVoice.hubs.length>0;
export const roomCount=s=>s?.tempVoice?.rooms&&typeof s.tempVoice.rooms==='object'?Object.keys(s.tempVoice.rooms).length:0;
export const findHub=(v,id)=>v.hubs.find(h=>String(h.id)===String(id))||null;
export const hubFor=(v,channelId)=>v.hubs.find(h=>h.channel===channelId)||null;
export const ownedRoom=(v,userId)=>Object.entries(v.rooms).find(([,r])=>r.owner===userId)?.[0]||null;

export function cleanName(raw){
 const name=String(raw??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').replace(/@(everyone|here)/gi,'$1').trim();
 if(!name)return {error:'Le nom ne peut pas être vide.'};
 if(name.length>NAME_MAX)return {error:`Le nom fait ${NAME_MAX} caractères maximum.`};
 return {name};
}
export function parseLimit(raw){
 const t=String(raw??'').trim().toLowerCase();
 if(t===''||t==='0'||t==='aucune'||t==='illimité'||t==='illimite')return {limit:0};
 if(!/^\d{1,2}$/.test(t))return {error:'La limite est un nombre entre 0 (sans limite) et 99.'};
 return {limit:Number(t)};
}
/** Nom d'une nouvelle salle à partir du modèle du salon « Crée ta salle ». */
export function roomName(template,{pseudo='',numero=1}={}){
 const p=String(pseudo||'membre').replace(/[\r\n]+/g,' ').trim().slice(0,32)||'membre';
 const r=cleanName(String(template||DEFAULT_NAME).replace(/\{pseudo\}/gi,p).replace(/\{numero\}/gi,String(numero)));
 return r.name||`🔊 Salle de ${p}`.slice(0,NAME_MAX);
}
export const limitText=n=>n?`${n} place${n>1?'s':''}`:'sans limite';

// ---------- Anti-abus (mémoire) ----------
const history=new Map();   // `${guild}:${user}` → horodatages des créations
const busy=new Set();      // création en cours pour ce membre
export const _reset=()=>{history.clear();busy.clear();};
/** Le membre peut-il créer une salle maintenant ? (5 créations sur 10 minutes) */
export function canCreate(gid,uid,now=Date.now()){
 const k=`${gid}:${uid}`;const l=(history.get(k)||[]).filter(t=>now-t<CREATE_WINDOW);history.set(k,l);
 return l.length<CREATE_LIMIT;
}
export function noteCreate(gid,uid,now=Date.now()){const k=`${gid}:${uid}`;const l=history.get(k)||[];l.push(now);history.set(k,l.slice(-CREATE_LIMIT*2));}
/** Renommage possible ? (Discord n'autorise que 2 renommages toutes les 10 minutes par salon.) */
export function canRename(room,now=Date.now()){
 room.renames=(room.renames||[]).filter(t=>now-t<RENAME_WINDOW);
 return room.renames.length<RENAME_LIMIT;
}
export const renameWait=(room,now=Date.now())=>{const l=(room.renames||[]).filter(t=>now-t<RENAME_WINDOW).sort((a,b)=>a-b);return l.length<RENAME_LIMIT?0:Math.max(0,l[0]+RENAME_WINDOW-now);};

// ---------- Permissions ----------
const meOf=guild=>guild?.members?.me||null;
const has=(perms,flag)=>Boolean(perms?.has?.(flag));
/** Ce qui manque à NexGuard pour créer des salles dans cette catégorie ('' si rien). */
export function missingCreatePerms(guild,parent=null){
 const me=meOf(guild);if(!me)return '';
 const perms=parent&&typeof parent.permissionsFor==='function'?parent.permissionsFor(me):me.permissions;
 const miss=[];
 if(!has(perms,P.ManageChannels))miss.push('« Gérer les salons »');
 if(!has(perms,P.MoveMembers))miss.push('« Déplacer des membres »');
 if(!has(perms,P.Connect))miss.push('« Se connecter »');
 return miss.length?`il manque à NexGuard ${miss.join(', ')}`:'';
}
/** NexGuard peut-il modifier les permissions de la salle (verrouiller, masquer, bloquer) ? */
export function canEditPerms(channel,guild){
 const me=meOf(guild);if(!me)return true;
 const perms=typeof channel?.permissionsFor==='function'?channel.permissionsFor(me):me.permissions;
 return has(perms,P.ManageRoles)||has(perms,P.Administrator);
}
const isStaff=(member,channel)=>{
 const p=typeof channel?.permissionsFor==='function'?channel.permissionsFor(member):member?.permissions;
 return has(p,P.ManageChannels)||has(member?.permissions,P.Administrator);
};

// ---------- Salons ----------
const humans=ch=>[...(ch?.members?.values?.()||[])].filter(m=>!m?.user?.bot);
async function resolveChannel(guild,id){
 if(!id)return null;
 return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;
}
const noteError=(v,text,now=Date.now())=>{v.lastError={at:now,text:String(text).slice(0,300)};};
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}

/** État d'une permission pour un rôle dans un salon : 'allow', 'deny' ou null. */
function stateOf(channel,id,name){
 const ow=channel?.permissionOverwrites?.cache?.get?.(id);
 if(!ow)return null;
 if(ow.allow?.has?.(name))return 'allow';
 if(ow.deny?.has?.(name))return 'deny';
 return null;
}
const back=st=>st==='allow'?true:st==='deny'?false:null;
/**
 * Ferme une permission (Connect ou ViewChannel) à @everyone et à chaque rôle qui l'a dans la salle,
 * en gardant l'accès des membres donnés. Renvoie l'état d'avant pour pouvoir le remettre.
 */
export async function closePerm(channel,guild,name,keep=[]){
 const roles=[guild.id,...[...(channel.permissionOverwrites?.cache?.values?.()||[])]
  .filter(o=>(o.type===0||o.type==='role')&&o.id!==guild.id).map(o=>o.id)].slice(0,MAX_ROLE_EDITS);
 const prev={};
 for(const id of roles){prev[id]=stateOf(channel,id,name);await channel.permissionOverwrites.edit(id,{[name]:false});}
 for(const id of [...new Set(keep.filter(Boolean))].slice(0,MAX_ROLE_EDITS))await channel.permissionOverwrites.edit(id,{[name]:true}).catch(()=>{});
 return prev;
}
/** Remet les permissions des rôles comme avant la fermeture. */
export async function reopenPerm(channel,name,prev){
 for(const [id,st] of Object.entries(prev||{}))await channel.permissionOverwrites.edit(id,{[name]:back(st)}).catch(()=>{});
}

/** Crée la salle d'un membre qui rejoint un salon « Crée ta salle ». Renvoie {ok, channel?, error?}. */
export async function createRoom(guild,member,hub,now=Date.now()){
 const s=getGuild(guild.id);const v=settings(s);
 const key=`${guild.id}:${member.id}`;
 if(busy.has(key))return {ok:false,error:'création déjà en cours'};
 // Une seule salle par membre : on le ramène dans la sienne.
 const mine=ownedRoom(v,member.id);
 if(mine){
  const ch=await resolveChannel(guild,mine);
  if(ch){await member.voice?.setChannel?.(ch).catch(()=>{});return {ok:true,channel:ch,existing:true};}
  delete v.rooms[mine];save();
 }
 if(Object.keys(v.rooms).length>=MAX_ROOMS){noteError(v,`limite de ${MAX_ROOMS} salles atteinte : ${member.user?.username||member.id} n'a pas eu de salle`,now);save();return {ok:false,error:'trop de salles'};}
 if(!canCreate(guild.id,member.id,now)){
  await member.voice?.disconnect?.('Salons temporaires : trop de créations').catch(()=>{});
  await logTo(guild,s,`🎙️ <@${member.id}> a créé trop de salles vocales (${CREATE_LIMIT} en 10 minutes) : il a été déconnecté du salon « Crée ta salle ».`);
  return {ok:false,error:'trop de créations'};
 }
 const hubCh=await resolveChannel(guild,hub.channel);
 const parent=hubCh?.parent||null;
 const miss=missingCreatePerms(guild,parent);
 if(miss){noteError(v,`salle non créée : ${miss}`,now);save();return {ok:false,error:miss};}
 busy.add(key);
 try{
  const name=roomName(hub.name,{pseudo:member.displayName||member.user?.globalName||member.user?.username,numero:v.created+1});
  let ch;
  try{ch=await guild.channels.create({name,type:ChannelType.GuildVoice,parent:parent?.id||hubCh?.parentId||undefined,userLimit:hub.limit||0,reason:`Salle vocale temporaire de ${member.user?.username||member.id}`});}
  catch(e){noteError(v,`salle non créée : ${String(e?.message||e).slice(0,150)}`,now);save();return {ok:false,error:String(e?.message||e)};}
  // Mêmes permissions que la catégorie (si Discord ne l'a pas déjà fait).
  if(parent&&ch.permissionsLocked===false&&canEditPerms(parent,guild))await ch.lockPermissions?.().catch(()=>{});
  v.rooms[ch.id]={owner:member.id,hub:hub.id,at:now,locked:null,hidden:null,blocked:[],renames:[]};
  v.created+=1;noteCreate(guild.id,member.id,now);
  if(v.lastError&&now-v.lastError.at>60e3)delete v.lastError;
  save();
  try{await member.voice.setChannel(ch,'Salle vocale temporaire');}
  catch{ // le membre est parti entre-temps : on ne laisse pas de salle vide
   delete v.rooms[ch.id];save();await ch.delete?.('Salle vocale temporaire inutilisée').catch(()=>{});
   return {ok:false,error:'membre parti avant le déplacement'};
  }
  await ch.send?.(roomPanel(guild,ch,v.rooms[ch.id],`👋 <@${member.id}>, voici ta salle ! Elle sera supprimée toute seule quand elle sera vide.`,{ping:true})).catch(()=>{});
  return {ok:true,channel:ch};
 }finally{busy.delete(key);}
}

/** Supprime une salle (vide ou à la demande du staff). */
export async function deleteRoom(guild,id,reason='Salle vocale temporaire vide'){
 const v=settings(getGuild(guild.id));
 const ch=await resolveChannel(guild,id);
 if(ch&&typeof ch.delete==='function'){
  const err=await ch.delete(reason).then(()=>null,e=>e);
  // Salon déjà supprimé (10003) : on oublie la salle. Autre erreur : on la garde pour réessayer plus tard.
  if(err&&err.code!==10003){noteError(v,`la salle vide <#${id}> n'a pas pu être supprimée : ${errText(err)}`);save();return false;}
 }
 delete v.rooms[id];save();
 return true;
}

/** Donne la salle à un autre membre. */
export async function transferRoom(guild,channel,room,newOwner){
 const old=room.owner;room.owner=newOwner;save();
 // Une salle verrouillée ou masquée garde l'accès du nouveau propriétaire.
 if((room.locked||room.hidden)&&canEditPerms(channel,guild)){
  const edit={};if(room.locked)edit.Connect=true;if(room.hidden)edit.ViewChannel=true;
  await channel.permissionOverwrites?.edit?.(newOwner,edit).catch(()=>{});
 }
 room.blocked=room.blocked.filter(x=>x!==newOwner);
 return old;
}

/** Appelé à chaque changement vocal. */
export async function onTempVoiceState(oldState,newState,now=Date.now()){
 const guild=newState?.guild||oldState?.guild;if(!guild)return;
 const s=getGuild(guild.id);const raw=s.tempVoice;
 if(!raw||(!raw.enabled&&!(raw.rooms&&Object.keys(raw.rooms).length)))return;
 const v=settings(s);
 const member=newState?.member||oldState?.member;if(!member||member.user?.bot)return;
 const from=oldState?.channelId||null,to=newState?.channelId||null;if(from===to)return;
 // Départ d'une salle
 if(from&&v.rooms[from]){
  const room=v.rooms[from];
  const ch=oldState.channel||await resolveChannel(guild,from);
  if(!ch){delete v.rooms[from];save();}
  else{
   const left=humans(ch);
   if(!left.length)await deleteRoom(guild,from);
   else if(room.owner===member.id){
    const next=left[0];await transferRoom(guild,ch,room,next.id);
    await ch.send?.({content:`👑 <@${member.id}> est parti : la salle est maintenant à <@${next.id}>.`,allowedMentions:{users:[next.id]}}).catch(()=>{});
   }
  }
 }
 // Arrivée dans un salon « Crée ta salle »
 if(to&&v.enabled){
  const hub=hubFor(v,to);
  if(hub)await createRoom(guild,member,hub,now);
 }
}

/** Ménage régulier (boucle de 60 s) : salles vides ou disparues, même après un redémarrage. */
export async function scanTempVoice(client,now=Date.now()){
 for(const guild of client?.guilds?.cache?.values?.()||[]){
  const s=getGuild(guild.id);const raw=s.tempVoice;
  const hasRooms=!!(raw?.rooms&&typeof raw.rooms==='object'&&Object.keys(raw.rooms).length);
  const hasHubs=Array.isArray(raw?.hubs)&&raw.hubs.length>0;
  if(!hasRooms&&!hasHubs)continue;
  const v=settings(s);
  // V47 : un salon « Crée ta salle » supprimé à la main est retiré de la liste (seulement si Discord confirme, code 10003).
  for(const h of [...v.hubs]){
   if(guild.channels?.cache?.get?.(h.channel))continue;
   const f=await guild.channels?.fetch?.(h.channel).catch(e=>e?.code===10003?'gone':null);
   if(f!=='gone')continue;
   v.hubs=v.hubs.filter(x=>x!==h);
   if(!v.hubs.length)v.enabled=false;
   noteError(v,`le salon « Crée ta salle » n°${h.id} a été supprimé : il a été retiré de la liste${v.hubs.length?'':' et le module a été désactivé'}`,now);save();
   await logTo(guild,s,`🎙️ Le salon « Crée ta salle » n°${h.id} a été supprimé : NexGuard l’a retiré des salons vocaux temporaires.`);
  }
  for(const [id,room] of Object.entries(v.rooms)){
   const ch=guild.channels?.cache?.get?.(id)||null;
   if(!ch){
    const f=await guild.channels?.fetch?.(id).catch(e=>e?.code===10003?'gone':null);
    if(f==='gone'){delete v.rooms[id];save();}
    continue;
   }
   if(!humans(ch).length&&now-(room.at||0)>EMPTY_GRACE)await deleteRoom(guild,id);
  }
 }
}

// ---------- Panneau de la salle (pour le créateur) ----------
export function roomPanel(guild,ch,room,notice='',{ping=false}={}){
 const limit=ch?.userLimit||0;
 const e=new EmbedBuilder().setColor(room.locked?0xed4245:0x5865f2).setTitle('🎙️ Ta salle vocale')
  .setDescription([
   `👑 **Propriétaire** : <@${room.owner}>`,
   `${room.locked?'🔒 **Verrouillée** : seuls les membres autorisés peuvent entrer':'🔓 **Ouverte** : tout le monde peut entrer'}`,
   `${room.hidden?'🙈 **Masquée** : invisible pour les autres membres':'👁️ **Visible** dans la liste des salons'}`,
   `👥 **Places** : ${limitText(limit)}`,
   room.blocked.length?`⛔ **Bloqués** : ${room.blocked.slice(0,10).map(x=>`<@${x}>`).join(' ')}${room.blocked.length>10?` (+${room.blocked.length-10})`:''}`:'',
   '','Seuls le propriétaire et le staff peuvent utiliser ces boutons. La salle est supprimée toute seule quand elle est vide.'].filter(x=>x!=='').join('\n').slice(0,4096))
  .setFooter({text:'Salons vocaux temporaires • NexGuard'});
 const id=ch?.id||'0';
 return {content:notice||null,embeds:[e],allowedMentions:ping?{users:[room.owner]}:{parse:[]},components:[
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}r:lock:${id}`).setEmoji(room.locked?'🔓':'🔒').setLabel(room.locked?'Déverrouiller':'Verrouiller').setStyle(room.locked?ButtonStyle.Success:ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}r:hide:${id}`).setEmoji(room.hidden?'👁️':'🙈').setLabel(room.hidden?'Afficher':'Masquer').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}r:rename:${id}`).setEmoji('✏️').setLabel('Renommer').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}r:limit:${id}`).setEmoji('👥').setLabel('Places').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}r:claim:${id}`).setEmoji('👑').setLabel('Récupérer la salle').setStyle(ButtonStyle.Primary)),
  new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}r:kick:${id}`).setPlaceholder('👢 Expulser et bloquer un membre').setMinValues(1).setMaxValues(1)),
  new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}r:allow:${id}`).setPlaceholder('✅ Autoriser ou débloquer un membre').setMinValues(1).setMaxValues(1)),
  new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`${PREFIX}r:give:${id}`).setPlaceholder('🎁 Donner la salle à un membre').setMinValues(1).setMaxValues(1))]};
}
export function renameModal(id,current=''){
 const t=new TextInputBuilder().setCustomId('name').setLabel('Nouveau nom de la salle').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(NAME_MAX).setPlaceholder('🎮 Soirée Roblox');
 if(current)t.setValue(String(current).slice(0,NAME_MAX));
 return new ModalBuilder().setCustomId(`${PREFIX}r:renamesave:${id}`).setTitle('Renommer la salle').addComponents(new ActionRowBuilder().addComponents(t));
}
export function limitModal(id,current=0){
 return new ModalBuilder().setCustomId(`${PREFIX}r:limitsave:${id}`).setTitle('Places dans la salle').addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('limit').setLabel('Nombre de places (0 = sans limite)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(2).setValue(String(current||0)).setPlaceholder('0 à 99')));
}

// ---------- Panneau du staff (/config panneau) ----------
const on=b=>b?'🟢':'🔴';
export function panelView(guild,s,notice=''){
 const v=settings(s);
 const hubs=v.hubs.map(h=>`• <#${h.channel}> → « ${h.name} » · ${limitText(h.limit)}`);
 const rooms=Object.entries(v.rooms);
 const text=['Les membres rejoignent un salon **« ➕ Crée ta salle »** et reçoivent tout de suite **leur propre salle vocale**. Elle est **supprimée toute seule** quand elle est vide.','',
  `${on(v.enabled)} **Module** : ${v.enabled?'actif':'désactivé'}`,
  `🎙️ **Salons « Crée ta salle »** : ${v.hubs.length}/${MAX_HUBS}`,
  ...(hubs.length?hubs:['_Aucun pour le moment : clique sur **Créer un salon « Crée ta salle »** ou choisis un vocal existant._']),
  '',`🔊 **Salles ouvertes** : ${rooms.length}${rooms.length?' — '+rooms.slice(0,15).map(([id])=>`<#${id}>`).join(' '):''}`,
  `📈 **Salles créées depuis le début** : ${v.created}`,
  '',`👑 Le créateur gère sa salle (verrouiller, masquer, renommer, places, expulser) avec le panneau envoyé dans le salon textuel du vocal.`,
  `🛡️ Anti-abus : 1 salle par membre, ${CREATE_LIMIT} créations max en 10 min, ${MAX_ROOMS} salles max sur le serveur.`,
  '🔧 NexGuard a besoin de **Gérer les salons**, **Déplacer des membres** et **Se connecter** (et **Gérer les permissions** pour verrouiller ou masquer).'];
 if(v.lastError?.text)text.push('',`⚠️ **Dernier problème** (<t:${Math.floor(v.lastError.at/1000)}:R>) : ${v.lastError.text}`);
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('🎙️ Salons vocaux temporaires').setDescription(text.join('\n').slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}toggle`).setEmoji(v.enabled?'⏸️':'▶️').setLabel(v.enabled?'Désactiver':'Activer').setStyle(v.enabled?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}create`).setEmoji('➕').setLabel('Créer un salon « Crée ta salle »').setStyle(ButtonStyle.Primary).setDisabled(v.hubs.length>=MAX_HUBS),
  new ButtonBuilder().setCustomId(`${PREFIX}clean`).setEmoji('🧹').setLabel('Supprimer les salles vides').setStyle(ButtonStyle.Secondary).setDisabled(!rooms.length),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))];
 if(v.hubs.length<MAX_HUBS)rows.push(new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}hubadd`).setPlaceholder('🎙️ Utiliser un vocal existant comme « Crée ta salle »').setChannelTypes(...VOICE).setMinValues(1).setMaxValues(1)));
 if(v.hubs.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}hub`).setPlaceholder('✏️ Régler un salon « Crée ta salle »…')
  .addOptions(v.hubs.map(h=>({label:`n°${h.id} · ${h.name}`.slice(0,100),value:String(h.id),description:`Places : ${limitText(h.limit)}`.slice(0,100),emoji:'🎙️'})))));
 return {content:notice||null,embeds:[e],components:rows};
}
export function hubView(s,h,notice=''){
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle(`🎙️ « Crée ta salle » n°${h.id}`).setDescription([
  `📍 **Salon** : <#${h.channel}>`,
  `🏷️ **Nom des salles** : ${h.name}`,
  `👥 **Places par salle** : ${limitText(h.limit)}`,
  '','Variables du nom : `{pseudo}` (pseudo du créateur), `{numero}` (numéro de la salle).',
  'Les salles sont créées dans la **même catégorie** que ce salon, avec les mêmes permissions.'].join('\n')).setFooter({text:'Visible uniquement par toi • NexGuard'});
 return {content:notice||null,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}hubedit:${h.id}`).setEmoji('✏️').setLabel('Nom et places').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}hubdel:${h.id}`).setEmoji('🗑️').setLabel('Retirer').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('⬅️').setLabel('Retour').setStyle(ButtonStyle.Secondary))]};
}
export function hubModal(h){
 return new ModalBuilder().setCustomId(`${PREFIX}hubsave:${h.id}`).setTitle(`« Crée ta salle » n°${h.id}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name').setLabel('Nom des salles ({pseudo}, {numero})').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(NAME_MAX).setValue(h.name).setPlaceholder(DEFAULT_NAME)),
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('limit').setLabel('Places par salle (0 = sans limite)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(2).setValue(String(h.limit||0)).setPlaceholder('0 à 99')));
}

// ---------- Discord ----------
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
async function defer(i){
 if(i.deferred||i.replied)return;
 if(fromMessage(i)&&typeof i.deferUpdate==='function')await i.deferUpdate().catch(()=>{});
 else if(typeof i.deferReply==='function')await i.deferReply({flags:MessageFlags.Ephemeral}).catch(()=>{});
}
const errText=e=>String(e?.message||e).slice(0,150);

async function handleRoom(i,s,v,action,cid){
 const room=v.rooms[cid];
 if(!room){await say(i,'⛔ Cette salle n’existe plus (elle a été supprimée).');return true;}
 const guild=i.guild;
 const ch=await resolveChannel(guild,cid);
 if(!ch){delete v.rooms[cid];save();await say(i,'⛔ Cette salle n’existe plus.');return true;}
 const member=i.member;
 const owner=room.owner===i.user.id;const staff=isStaff(member,ch);
 const inside=humans(ch).some(m=>m.id===i.user.id);
 const refresh=async(n)=>{
  if(fromMessage(i)&&i.message){await (i.deferred?i.editReply(roomPanel(guild,ch,room)):i.update(roomPanel(guild,ch,room))).catch(()=>{});if(n)await say(i,n);}
  else if(n)await say(i,n);
 };
 if(action==='claim'){
  if(owner){await say(i,'👑 Cette salle est déjà à toi.');return true;}
  if(!inside&&!staff){await say(i,'⛔ Rejoins la salle pour la récupérer.');return true;}
  if(humans(ch).some(m=>m.id===room.owner)&&!staff){await say(i,`⛔ Le propriétaire <@${room.owner}> est encore dans la salle.`);return true;}
  await defer(i);await transferRoom(guild,ch,room,i.user.id);save();
  await refresh(`👑 Tu es maintenant propriétaire de ${ch}.`);return true;
 }
 if(!owner&&!staff){await say(i,`⛔ Seul le propriétaire de la salle (<@${room.owner}>) ou le staff peut faire ça.`);return true;}
 const needPerms=['lock','hide','kick','allow'];
 if(needPerms.includes(action)&&!canEditPerms(ch,guild)&&action!=='kick'){await say(i,'⛔ Il manque à NexGuard la permission **Gérer les permissions** (Gérer les rôles) pour faire ça.');return true;}
 if(action==='rename'){
  if(!canRename(room)){await say(i,`⏳ Discord n’autorise que ${RENAME_LIMIT} renommages toutes les 10 minutes : réessaie <t:${Math.ceil((Date.now()+renameWait(room))/1000)}:R>.`);return true;}
  await i.showModal(renameModal(cid,ch.name));return true;
 }
 if(action==='limit'){await i.showModal(limitModal(cid,ch.userLimit||0));return true;}
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 if(action==='renamesave'){
  const r=cleanName(f('name'));
  if(r.error){await say(i,`⛔ ${r.error}`);return true;}
  if(!canRename(room)){await say(i,`⏳ Discord n’autorise que ${RENAME_LIMIT} renommages toutes les 10 minutes.`);return true;}
  await defer(i);
  room.renames.push(Date.now());save();
  try{await ch.setName(r.name,`Renommée par ${i.user.username}`);}catch(e){await refresh(`⚠️ Renommage impossible : ${errText(e)}.`);return true;}
  await refresh(`✏️ Salle renommée en **${r.name}**.`);return true;
 }
 if(action==='limitsave'){
  const r=parseLimit(f('limit'));
  if(r.error){await say(i,`⛔ ${r.error}`);return true;}
  await defer(i);
  try{await ch.setUserLimit(r.limit,`Places changées par ${i.user.username}`);}catch(e){await refresh(`⚠️ Changement impossible : ${errText(e)}.`);return true;}
  await refresh(`👥 Places : ${limitText(r.limit)}.`);return true;
 }
 if(action==='lock'||action==='hide'){
  const key=action==='lock'?'locked':'hidden';const perm=action==='lock'?'Connect':'ViewChannel';
  await defer(i);
  try{
   if(room[key]){await reopenPerm(ch,perm,room[key]);room[key]=null;}
   else room[key]=await closePerm(ch,guild,perm,[room.owner,guild.members?.me?.id,...humans(ch).map(m=>m.id)]);
  }catch(e){save();await refresh(`⚠️ Impossible de changer les permissions : ${errText(e)}.`);return true;}
  save();
  await refresh(action==='lock'?(room.locked?'🔒 Salle verrouillée : les membres déjà présents peuvent revenir, les autres non.':'🔓 Salle ouverte à tout le monde.'):(room.hidden?'🙈 Salle masquée pour les autres membres.':'👁️ Salle de nouveau visible.'));
  return true;
 }
 const target=i.values?.[0];
 if(['kick','allow','give'].includes(action)){
  if(!target||!/^[A-Za-z0-9_-]{1,30}$/.test(target)){await say(i,'⛔ Choisis un membre.');return true;}
  const me=guild.members?.me?.id||i.client?.user?.id;
  if(target===me){await say(i,'🤖 Je ne peux pas faire ça sur moi-même.');return true;}
  const m=guild.members?.cache?.get?.(target)||await guild.members?.fetch?.(target).catch(()=>null);
  if(!m){await say(i,'⛔ Ce membre n’est pas sur le serveur.');return true;}
  if(m.user?.bot&&action==='give'){await say(i,'⛔ Un bot ne peut pas avoir de salle.');return true;}
  if(action==='kick'){
   if(target===room.owner){await say(i,'⛔ Le propriétaire ne peut pas être expulsé de sa propre salle. Donne-lui d’abord la salle à quelqu’un d’autre.');return true;}
   if(target===i.user.id){await say(i,'⛔ Tu ne peux pas t’expulser toi-même : quitte simplement le vocal.');return true;}
   if(isStaff(m,ch)){await say(i,'⛔ Impossible d’expulser un membre du staff.');return true;}
   await defer(i);
   let blocked=false;
   if(canEditPerms(ch,guild)){blocked=await ch.permissionOverwrites.edit(target,{Connect:false}).then(()=>true).catch(()=>false);}
   if(blocked&&!room.blocked.includes(target))room.blocked.push(target);
   let out=false;
   if(m.voice?.channelId===cid)out=await m.voice.disconnect(`Expulsé de la salle par ${i.user.username}`).then(()=>true).catch(()=>false);
   save();
   await logTo(guild,s,`🎙️ ${i.user} a expulsé <@${target}> de la salle vocale ${ch}${blocked?' (bloqué)':''}.`);
   await refresh(`👢 <@${target}> ${out?'a été déconnecté':'n’était pas dans la salle'}${blocked?' et ne peut plus revenir':' (impossible de le bloquer : il manque à NexGuard la permission **Gérer les permissions**)'}.`);
   return true;
  }
  if(action==='allow'){
   await defer(i);
   const edit={Connect:true};if(room.hidden)edit.ViewChannel=true;
   try{await ch.permissionOverwrites.edit(target,edit);}catch(e){await refresh(`⚠️ Impossible : ${errText(e)}.`);return true;}
   room.blocked=room.blocked.filter(x=>x!==target);save();
   await refresh(`✅ <@${target}> peut entrer dans la salle${room.locked?' même verrouillée':''}.`);return true;
  }
  if(action==='give'){
   if(target===room.owner){await say(i,'👑 Ce membre est déjà propriétaire.');return true;}
   if(m.voice?.channelId!==cid){await say(i,'⛔ Ce membre doit être dans la salle pour la recevoir.');return true;}
   await defer(i);await transferRoom(guild,ch,room,target);save();
   await refresh(`🎁 La salle est maintenant à <@${target}>.`);return true;
  }
 }
 await refresh();return true;
}

// ---------- Point d'entrée ----------
export async function handleTempVoice(i){
 const id=i.customId;if(!isTempVoiceId(id))return false;
 if(!i.guild){await say(i,'⛔ Uniquement sur un serveur.');return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const parts=id.split(':');const kind=parts[1];
 if(kind==='r')return handleRoom(i,s,v,parts[2],parts[3]);

 if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler les salons vocaux temporaires.');return true;}
 const arg=parts[2];
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 const panel=(n='')=>show(i,panelView(i.guild,s,n));
 if(kind==='open'){await panel();return true;}
 if(kind==='toggle'){
  if(!v.enabled&&!v.hubs.length){await panel('ℹ️ Ajoute d’abord un salon « Crée ta salle » (bouton **Créer** ou menu ci-dessous).');return true;}
  v.enabled=!v.enabled;save();
  await logTo(i.guild,s,`🎙️ ${i.user} a ${v.enabled?'activé':'désactivé'} les salons vocaux temporaires.`);
  await panel(v.enabled?'▶️ Salons vocaux temporaires activés.':'⏸️ Désactivés : plus aucune salle ne sera créée. Les salles ouvertes seront supprimées quand elles seront vides.');return true;
 }
 if(kind==='create'){
  if(v.hubs.length>=MAX_HUBS){await panel(`⛔ ${MAX_HUBS} salons « Crée ta salle » maximum.`);return true;}
  const miss=missingCreatePerms(i.guild);
  if(miss){await panel(`⛔ Impossible : ${miss}.`);return true;}
  await defer(i);
  let cat=null,hub=null;
  try{
   cat=await i.guild.channels.create({name:'🎙️ Salons vocaux',type:ChannelType.GuildCategory,reason:`Salons vocaux temporaires (demandé par ${i.user.username})`});
   hub=await i.guild.channels.create({name:'➕ Crée ta salle',type:ChannelType.GuildVoice,parent:cat.id,reason:`Salons vocaux temporaires (demandé par ${i.user.username})`});
  }catch(e){
   if(cat&&!hub)await cat.delete?.('Création annulée').catch(()=>{});
   await panel(`⚠️ Création impossible : ${errText(e)}.`);return true;
  }
  v.hubs.push({id:++v.seq,channel:hub.id,name:DEFAULT_NAME,limit:0});v.enabled=true;save();
  await logTo(i.guild,s,`🎙️ ${i.user} a créé le salon « Crée ta salle » <#${hub.id}>.`);
  await panel(`✅ <#${hub.id}> créé dans une nouvelle catégorie et module activé. Rejoins-le pour essayer !`);return true;
 }
 if(kind==='hubadd'){
  const cid=i.values?.[0];
  if(!cid||!SNOWFLAKE.test(cid)){await panel('⛔ Choisis un salon vocal.');return true;}
  if(hubFor(v,cid)){await panel('ℹ️ Ce salon est déjà un « Crée ta salle ».');return true;}
  if(v.rooms[cid]){await panel('⛔ C’est une salle temporaire : elle sera supprimée quand elle sera vide. Choisis un autre vocal.');return true;}
  if(v.hubs.length>=MAX_HUBS){await panel(`⛔ ${MAX_HUBS} salons « Crée ta salle » maximum.`);return true;}
  v.hubs.push({id:++v.seq,channel:cid,name:DEFAULT_NAME,limit:0});v.enabled=true;save();
  await logTo(i.guild,s,`🎙️ ${i.user} a choisi <#${cid}> comme salon « Crée ta salle ».`);
  const ch=await resolveChannel(i.guild,cid);const miss=missingCreatePerms(i.guild,ch?.parent||null);
  await panel(`✅ <#${cid}> est maintenant un salon « Crée ta salle » et le module est activé.${miss?`\n⚠️ Attention : ${miss} dans sa catégorie.`:''}`);return true;
 }
 if(kind==='clean'){
  await defer(i);
  let n=0;
  for(const cid of Object.keys(v.rooms)){
   const ch=await resolveChannel(i.guild,cid);
   if(!ch||!humans(ch).length){await deleteRoom(i.guild,cid,'Ménage des salles vocales vides');n++;}
  }
  await panel(n?`🧹 ${n} salle(s) vide(s) supprimée(s).`:'🧹 Aucune salle vide : toutes les salles sont occupées.');return true;
 }
 if(kind==='hub'){
  const h=findHub(v,i.values?.[0]);
  if(!h){await panel('⛔ Salon introuvable.');return true;}
  await show(i,hubView(s,h));return true;
 }
 const h=findHub(v,arg);
 if(!h){await panel('⛔ Salon « Crée ta salle » introuvable (retiré entre-temps ?).');return true;}
 if(kind==='hubedit'){await i.showModal(hubModal(h));return true;}
 if(kind==='hubsave'){
  const n=cleanName(f('name'));const l=parseLimit(f('limit'));
  const err=n.error||l.error;
  if(err){await show(i,hubView(s,h,`⛔ ${err} Rien n’a changé.`));return true;}
  h.name=n.name;h.limit=l.limit;save();
  await show(i,hubView(s,h,`✅ Enregistré. Exemple : **${roomName(h.name,{pseudo:i.member?.displayName||i.user.username,numero:v.created+1})}**`));return true;
 }
 if(kind==='hubdel'){
  v.hubs=v.hubs.filter(x=>x!==h);if(!v.hubs.length)v.enabled=false;save();
  await logTo(i.guild,s,`🎙️ ${i.user} a retiré <#${h.channel}> des salons « Crée ta salle ».`);
  await panel(`🗑️ <#${h.channel}> n’est plus un salon « Crée ta salle » (le salon lui-même n’a pas été supprimé).`);return true;
 }
 await panel();return true;
}
