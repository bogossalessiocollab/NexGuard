// V41 — Rôles temporaires.
// /role temporaire membre role duree [raison] [prevenir] : donne un rôle pour une durée choisie (« 2h », « 7j », « 1j12h », « 1 mois »).
// « +3j » prolonge un rôle temporaire déjà en cours. NexGuard retire le rôle tout seul à la fin (boucle de 60 s),
// même après un redémarrage, car tout est enregistré dans les données du serveur.
// - Un membre qui quitte puis revient avant la fin récupère son rôle (impossible d'y échapper en partant).
// - Si le staff retire le rôle à la main avant la fin, le suivi s'arrête (rien n'est remis).
// - Liste du staff : /role temporaires ou /config panneau → « Rôles temporaires » (retrait anticipé avec un menu).
// Identifiants des composants : ngtrole:
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,StringSelectMenuBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngtrole:';
export const MAX_ACTIVE=500;              // rôles temporaires en cours par serveur
export const MIN_MS=60e3;                 // 1 minute
export const MAX_MS=365*864e5;            // 1 an
export const GIVE_UP_MS=7*864e5;          // retrait impossible pendant 7 jours après la fin : on abandonne (et on le dit)
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
export const isTempRoleId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Données ----------
export function settings(s){
 const v=(s.tempRoles&&typeof s.tempRoles==='object'&&!Array.isArray(s.tempRoles))?s.tempRoles:(s.tempRoles={});
 if(!Array.isArray(v.list))v.list=[];
 if(!Number.isInteger(v.seq)||v.seq<0)v.seq=v.list.reduce((m,e)=>Math.max(m,Number(e.id)||0),0);
 return v;
}
export const findEntry=(v,userId,roleId)=>v.list.find(e=>e.user===userId&&e.role===roleId)||null;
export const active=(v,now=Date.now())=>v.list.filter(e=>e.until>now).sort((a,b)=>a.until-b.until);

// ---------- Durées ----------
const UNIT={min:60e3,minute:60e3,minutes:60e3,m:60e3,h:3600e3,heure:3600e3,heures:3600e3,j:864e5,jour:864e5,jours:864e5,d:864e5,
 sem:7*864e5,semaine:7*864e5,semaines:7*864e5,w:7*864e5,mois:30*864e5};
/**
 * « 30min », « 2h », « 7j », « 1j12h », « 2 semaines », « 1 mois ». Un « + » devant = prolonger.
 * Renvoie {ms,extend} ou {error}.
 */
export function parseDuration(text){
 const help='Exemples : `30min`, `2h`, `7j`, `1j12h`, `2sem`, `1mois` (et `+3j` pour prolonger).';
 let raw=String(text??'').trim().toLowerCase().replace(/,/g,' ').replace(/\s+/g,' ');
 const extend=raw.startsWith('+');if(extend)raw=raw.slice(1).trim();
 if(!raw)return {error:`Indique une durée. ${help}`};
 const re=/(\d{1,4})\s*(minutes|minute|min|mois|m|heures|heure|h|jours|jour|j|d|semaines|semaine|sem|w)(?![a-z])\s*(?:et\s*)?/gy;
 let ms=0,used=0,m;
 while((m=re.exec(raw))){ms+=Number(m[1])*UNIT[m[2]];used=re.lastIndex;}
 if(!ms||used!==raw.length)return {error:`Durée non comprise. ${help}`};
 if(ms<MIN_MS)return {error:'La durée minimale est de 1 minute.'};
 if(ms>MAX_MS)return {error:'La durée maximale est de 365 jours.'};
 return {ms,extend};
}
export function durationText(ms){
 const j=Math.floor(ms/864e5),h=Math.floor(ms%864e5/3600e3),mi=Math.round(ms%3600e3/60e3);
 return [j&&`${j} j`,h&&`${h} h`,mi&&`${mi} min`].filter(Boolean).join(' ')||'moins d’une minute';
}

// ---------- Vérifications ----------
const pos=r=>Number(r?.position??0);
/** Ce que NexGuard et la personne ont le droit de faire avec ce rôle. Renvoie null si tout va bien, sinon le problème. */
export function roleProblem(guild,role,actor){
 if(!role)return 'Rôle introuvable.';
 if(role.id===guild?.id)return 'Le rôle @everyone ne peut pas être donné.';
 if(role.managed)return 'Ce rôle est géré par Discord ou par un bot : il ne peut pas être donné à la main.';
 const me=guild?.members?.me;
 if(me?.permissions?.has?.(P.ManageRoles)===false)return 'NexGuard a besoin de la permission **Gérer les rôles**.';
 if(me?.roles?.highest&&pos(me.roles.highest)<=pos(role))return `Le rôle de NexGuard doit être placé **au-dessus** de <@&${role.id}> dans les réglages des rôles.`;
 const owner=actor?.id&&actor.id===guild?.ownerId;
 if(!owner){
  if(role.permissions?.has?.(P.Administrator))return 'Par sécurité, seul le propriétaire du serveur peut donner un rôle administrateur, même temporairement.';
  if(actor?.roles?.highest&&pos(actor.roles.highest)<=pos(role))return `Tu ne peux donner que des rôles placés **en dessous** de ton rôle le plus haut.`;
 }
 return null;
}

/**
 * Enregistre un rôle temporaire (sans toucher à Discord). Renvoie {entry,state:'new'|'replaced'|'extended'} ou {error}.
 * hasRole : le membre a déjà le rôle sur Discord.
 */
export function plan(v,{user,role,ms,extend=false,by,reason='',dm=true,hasRole=false},now=Date.now()){
 const cur=findEntry(v,user,role);
 if(extend&&!cur)return {error:'Ce membre n’a pas ce rôle en temporaire : enlève le « + » pour le donner.'};
 if(!cur&&hasRole)return {error:'Ce membre a déjà ce rôle de façon permanente. Retire-le d’abord si tu veux le rendre temporaire.'};
 if(!cur&&active(v,now).length>=MAX_ACTIVE)return {error:`${MAX_ACTIVE} rôles temporaires en cours au maximum sur un serveur.`};
 const base=extend&&cur?Math.max(cur.until,now):now;
 const until=base+ms;
 if(until-now>MAX_MS)return {error:'Au total, un rôle temporaire ne peut pas dépasser 365 jours.'};
 const why=String(reason||'').trim().replace(/\s+/g,' ').slice(0,200);
 if(cur){
  cur.until=until;cur.by=by;cur.dm=dm;if(why)cur.reason=why;delete cur.failed;delete cur.removing;
  return {entry:cur,state:extend?'extended':'replaced'};
 }
 const entry={id:++v.seq,user,role,until,by,reason:why||null,dm,at:now};
 v.list.push(entry);
 return {entry,state:'new'};
}
export function removeEntry(v,entry){const n=v.list.length;v.list=v.list.filter(e=>e!==entry);return v.list.length!==n;}

// ---------- Discord ----------
async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
async function dmUser(guild,userId,text){
 try{const u=await guild?.client?.users?.fetch?.(userId);if(!u?.send)return false;await u.send({content:String(text).slice(0,1900),allowedMentions:{parse:[]}});return true;}catch{return false;}
}
async function getMember(guild,id){
 const c=guild?.members?.cache?.get?.(id);if(c)return c;
 try{return await guild?.members?.fetch?.(id)||null;}catch{return null;}
}
async function getRole(guild,id){
 const c=guild?.roles?.cache?.get?.(id);if(c)return c;
 try{return await guild?.roles?.fetch?.(id)||null;}catch{return null;}
}
const memberHas=(m,roleId)=>!!m?.roles?.cache?.has?.(roleId);

// ---------- Vues ----------
export function panelView(guild,s,notice='',now=Date.now()){
 const v=settings(s);const list=active(v,now);
 const line=e=>`• <@${e.user}> — <@&${e.role}> · fin ${ts(e.until,'R')}${e.failed?' ⚠️':''}${e.reason?` · ${e.reason.slice(0,60)}`:''}`;
 const e=new EmbedBuilder().setColor(0xf0a030).setTitle('⏳ Rôles temporaires').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'Donne un rôle pour une durée choisie : NexGuard le **retire tout seul** à la fin, même après un redémarrage.',
   '`/role temporaire membre role duree` — ex. `2h`, `7j`, `1j12h`, `1mois` · `+3j` pour prolonger.',
   '🔁 Un membre qui part et revient avant la fin **récupère** son rôle. Si le staff le retire à la main, le suivi s’arrête.','',
   `📜 **En cours (${list.length}/${MAX_ACTIVE})**`,
   ...list.slice(0,15).map(line),
   list.length?'':'Aucun rôle temporaire en cours.',
   list.length>15?`… et ${list.length-15} autre(s).`:'',
   list.some(x=>x.failed)?'\n⚠️ NexGuard n’a pas pu retirer certains rôles : vérifie qu’il a **Gérer les rôles** et que son rôle est au-dessus.':'',
   s.config?.logs?'':'\n💡 Choisis un salon des journaux (Modération & sécurité) pour garder une trace de chaque rôle donné et retiré.',
  ].filter(x=>x!=='').join('\n').slice(0,4000));
 const rows=[];
 if(list.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}del`).setPlaceholder('🗑️ Retirer un rôle temporaire maintenant…')
  .addOptions(list.slice(0,25).map(x=>{const m=guild?.members?.cache?.get?.(x.user);const r=guild?.roles?.cache?.get?.(x.role);
   return {label:`${(m?.displayName||m?.user?.username||x.user)} — ${(r?.name||x.role)}`.slice(0,100),value:String(x.id),description:`Fin prévue dans ${durationText(Math.max(0,x.until-now))}`.slice(0,100)};}))));
 rows.push(new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('🔄').setLabel('Actualiser').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary)));
 return {content:notice||null,embeds:[e],components:rows};
}
async function show(i,payload){
 if(i.isMessageComponent?.())return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
const canView=i=>!!(i.memberPermissions?.has?.(P.ManageRoles)||i.memberPermissions?.has?.(P.ManageGuild));

// ---------- Point d'entrée ----------
export async function handleTempRoles(i){
 const cmd=i.isChatInputCommand?.()&&i.commandName==='role'?i.options.getSubcommand(false):null;
 const isCmd=cmd==='temporaire'||cmd==='temporaires';
 if(!isCmd&&!isTempRoleId(i.customId))return false;
 if(!canView(i)){await say(i,'⛔ Il faut la permission **Gérer les rôles** pour gérer les rôles temporaires.');return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);

 if(cmd==='temporaires'||i.customId===`${PREFIX}open`){await show(i,panelView(i.guild,s));return true;}

 if(cmd==='temporaire'){
  if(!i.memberPermissions?.has?.(P.ManageRoles)){await say(i,'⛔ Il faut la permission **Gérer les rôles**.');return true;}
  const o=i.options;const user=o.getUser('membre');const role=o.getRole('role');
  const d=parseDuration(o.getString('duree'));
  if(d.error){await say(i,`⛔ ${d.error}`);return true;}
  if(user?.bot){await say(i,'⛔ Les rôles temporaires sont réservés aux membres (pas aux bots).');return true;}
  const member=await getMember(i.guild,user?.id);
  if(!member){await say(i,'⛔ Ce membre n’est pas sur le serveur.');return true;}
  const problem=roleProblem(i.guild,role,i.member?{id:i.user.id,roles:i.member.roles}:{id:i.user.id});
  if(problem){await say(i,`⛔ ${problem}`);return true;}
  const dm=o.getBoolean('prevenir')!==false;
  const r=plan(v,{user:member.id,role:role.id,ms:d.ms,extend:d.extend,by:i.user.id,reason:o.getString('raison')||'',dm,hasRole:memberHas(member,role.id)});
  if(r.error){await say(i,`⛔ ${r.error}`);return true;}
  if(!memberHas(member,role.id)){
   try{await member.roles.add(role.id,`Rôle temporaire (${durationText(d.ms)}) par ${i.user.tag||i.user.id}`);}
   catch(e){if(r.state==='new')removeEntry(v,r.entry);save();await say(i,`⛔ Discord a refusé de donner le rôle : ${String(e?.message||e).slice(0,200)}`);return true;}
  }
  save();
  const en=r.entry;
  const word={new:'donné',replaced:'mis à jour',extended:'prolongé'}[r.state];
  await logTo(i.guild,s,`⏳ ${i.user} a ${word} le rôle temporaire <@&${role.id}> à <@${member.id}> jusqu’au ${ts(en.until)}${en.reason?` — ${en.reason}`:''}.`);
  let dmOk=null;
  if(dm)dmOk=await dmUser(i.guild,member.id,`⏳ ${r.state==='extended'?'Ton rôle temporaire a été prolongé':'Tu as reçu un rôle temporaire'} sur **${i.guild?.name||'le serveur'}** : **${role.name}**, jusqu’au ${ts(en.until,'F')} (${ts(en.until,'R')}).${en.reason?`\n📝 ${en.reason}`:''}`);
  await say(i,`✅ Rôle <@&${role.id}> ${word} à <@${member.id}> jusqu’au ${ts(en.until,'F')} (${ts(en.until,'R')}). NexGuard le retirera tout seul.${r.state==='replaced'?'\nℹ️ Il était déjà temporaire : la nouvelle durée remplace l’ancienne (mets `+` devant pour prolonger).':''}${dmOk===false?'\n📭 Le membre n’a pas pu être prévenu (messages privés fermés).':''}`);
  return true;
 }

 if(i.customId===`${PREFIX}del`){
  if(!i.memberPermissions?.has?.(P.ManageRoles)){await say(i,'⛔ Il faut la permission **Gérer les rôles**.');return true;}
  const en=v.list.find(e=>String(e.id)===String(i.values?.[0]));
  if(!en){await show(i,panelView(i.guild,s,'ℹ️ Ce rôle temporaire est déjà terminé.'));return true;}
  const role=await getRole(i.guild,en.role);
  if(role){const problem=roleProblem(i.guild,role,i.member?{id:i.user.id,roles:i.member.roles}:{id:i.user.id});
   if(problem){await show(i,panelView(i.guild,s,`⛔ ${problem}`));return true;}}
  const member=await getMember(i.guild,en.user);
  en.removing=true;
  if(member&&role&&memberHas(member,role.id)){
   try{await member.roles.remove(role.id,`Fin anticipée du rôle temporaire par ${i.user.tag||i.user.id}`);}
   catch(e){delete en.removing;await show(i,panelView(i.guild,s,`⛔ Discord a refusé de retirer le rôle : ${String(e?.message||e).slice(0,200)}`));return true;}
  }
  removeEntry(v,en);save();
  await logTo(i.guild,s,`🗑️ ${i.user} a retiré avant la fin le rôle temporaire <@&${en.role}> de <@${en.user}>.`);
  await show(i,panelView(i.guild,s,`✅ Rôle <@&${en.role}> retiré à <@${en.user}>.`));return true;
 }
 await show(i,panelView(i.guild,s));return true;
}

// ---------- Boucle de 60 s : retrait à la fin ----------
let scanning=false;
export async function scanTempRoles(client,now=Date.now()){
 if(scanning)return 0;scanning=true;let done=0;
 try{
  for(const guild of client?.guilds?.cache?.values?.()||[]){
   const s=getGuild(guild.id);if(!s.tempRoles?.list?.length)continue;const v=settings(s);
   for(const en of v.list.filter(e=>e.until<=now)){
    const role=await getRole(guild,en.role);
    const member=role?await getMember(guild,en.user):null;
    if(!role||!member||!memberHas(member,role.id)){removeEntry(v,en);save();done++;continue;}
    en.removing=true;
    try{
     await member.roles.remove(role.id,'Fin du rôle temporaire (NexGuard)');
     removeEntry(v,en);save();done++;
     await logTo(guild,s,`⌛ Fin du rôle temporaire : <@&${role.id}> retiré à <@${member.id}>.`);
     if(en.dm)await dmUser(guild,member.id,`⌛ Ton rôle temporaire **${role.name}** sur **${guild.name}** est terminé.`);
    }catch(e){
     delete en.removing;
     if(!en.failed){en.failed=true;save();await logTo(guild,s,`⚠️ Impossible de retirer le rôle temporaire <@&${role.id}> à <@${member.id}> : ${String(e?.message||e).slice(0,150)}. Vérifie que NexGuard a **Gérer les rôles** et que son rôle est au-dessus. Nouvel essai chaque minute.`);}
     if(now-en.until>GIVE_UP_MS){removeEntry(v,en);save();await logTo(guild,s,`⚠️ Abandon : le rôle <@&${role.id}> de <@${member.id}> n’a pas pu être retiré pendant 7 jours. Retire-le à la main.`);}
    }
   }
  }
 }finally{scanning=false;}
 return done;
}

// ---------- Arrivées et modifications ----------
/** Un membre revient avant la fin : il récupère son rôle temporaire. */
export async function onTempRoleMemberJoin(member,now=Date.now()){
 const s=getGuild(member.guild.id);if(!s.tempRoles?.list?.length)return 0;const v=settings(s);let n=0;
 for(const en of v.list.filter(e=>e.user===member.id&&e.until>now)){
  const role=await getRole(member.guild,en.role);
  if(!role){removeEntry(v,en);save();continue;}
  if(roleProblem(member.guild,role,null))continue;
  try{await member.roles.add(role.id,'Rôle temporaire toujours en cours (retour du membre)');n++;
   await logTo(member.guild,s,`🔁 <@${member.id}> est revenu : rôle temporaire <@&${role.id}> remis jusqu’au ${ts(en.until)}.`);}catch{}
 }
 return n;
}
/** Le staff retire le rôle à la main avant la fin : le suivi s'arrête. */
export async function onTempRoleMemberUpdate(before,after,now=Date.now()){
 if(!before||before.partial||!after?.guild)return false;
 const s=getGuild(after.guild.id);if(!s.tempRoles?.list?.length)return false;const v=settings(s);let changed=false;
 for(const en of v.list.filter(e=>e.user===after.id&&e.until>now&&!e.removing)){
  if(memberHas(before,en.role)&&!memberHas(after,en.role)){removeEntry(v,en);changed=true;
   await logTo(after.guild,s,`ℹ️ Le rôle temporaire <@&${en.role}> de <@${after.id}> a été retiré à la main : NexGuard arrête de le suivre.`);}
 }
 if(changed)save();
 return changed;
}
