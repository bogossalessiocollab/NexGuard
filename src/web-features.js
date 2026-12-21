// Fonctions avancées du tableau de bord : membres et sanctions, annonces, classements, AutoMod,
// sanctions automatiques, FAQ des tickets, sauvegardes, statistiques détaillées.
// Toutes les actions vérifient les permissions Discord de la personne connectée ET celles de NexGuard.
import {PermissionFlagsBits as P,ChannelType,EmbedBuilder} from 'discord.js';
import {save} from './store.js';
import {addCase} from './v21.js';
import {onWarning,settings as sanctionSettings,buildSteps,stepInput,stepText} from './auto-sanctions.js';
import {addFaq,removeFaq} from './tickets-faq.js';
import {limitFor} from './exclusive.js';
import {snapshotGuild} from './security-v30.js';
import {lastDays} from './activity.js';

export class HttpError extends Error{constructor(status,msg){super(msg);this.status=status;}}
const bad=m=>new HttpError(400,m),forbid=m=>new HttpError(403,m);
const isOwner=(guild,m)=>m?.id===guild.ownerId;
const ACTIONS={warn:P.ModerateMembers,unwarn:P.ModerateMembers,timeout:P.ModerateMembers,untimeout:P.ModerateMembers,kick:P.KickMembers,ban:P.BanMembers};

async function userName(guild,id){
 if(!id||!/^\d{15,22}$/.test(String(id)))return String(id||'NexGuard');
 const m=guild.members?.cache?.get(id);if(m)return m.displayName||m.user?.username;
 const u=guild.client?.users?.cache?.get(id)||await guild.client?.users?.fetch?.(id).catch(()=>null);
 return u?.globalName||u?.username||id;
}
async function logWeb(guild,s,actorId,text){
 const id=s.config?.logs;if(!id)return;const c=await guild.channels.fetch(id).catch(()=>null);
 await c?.send?.({content:`🌐 <@${actorId}> depuis le tableau de bord : ${text}`.slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
const warnList=(s,uid)=>(s.warnings?.[uid]||[]).map((w,k)=>({index:k,reason:w.reason||'—',by:w.by||w.moderator||'NexGuard',at:w.at||w.date||null}));

// ---------- Statistiques détaillées ----------
export function extraStats(s){
 const byType={};for(const c of s.cases||[])byType[c.type]=(byType[c.type]||0)+1;
 const tickets=Object.values(s.tickets||{});
 const ratings=(s.ticketRatingLog||[]).map(r=>r.n).filter(Number.isFinite);
 return {activity:lastDays(s,14),casesByType:byType,ticketsOpen:tickets.filter(t=>t.status!=='closed').length,ticketsClaimed:tickets.filter(t=>t.claimedBy).length,
  rating:ratings.length?Math.round(ratings.reduce((a,b)=>a+b,0)/ratings.length*10)/10:null,ratingCount:ratings.length,faq:(s.ticketFaq||[]).length,backups:(s.backups||[]).length};
}

// ---------- Membres ----------
export async function searchMembers(guild,q){
 q=String(q||'').trim().slice(0,32);if(q.length<2)throw bad('Tape au moins 2 lettres.');
 let list=[];
 if(/^\d{15,22}$/.test(q)){const m=await guild.members.fetch(q).catch(()=>null);if(m)list=[m];}
 else{const r=await guild.members.search({query:q,limit:15}).catch(()=>null);list=r?[...r.values()]:[];}
 return list.map(m=>({id:m.id,name:m.displayName,username:m.user?.username,avatar:m.user?.displayAvatarURL?.({size:64})||null,bot:!!m.user?.bot}));
}
export async function memberProfile(guild,s,uid){
 const m=await guild.members.fetch(uid).catch(()=>null);
 const u=m?.user||await guild.client?.users?.fetch?.(uid).catch(()=>null);
 if(!u&&!s.warnings?.[uid]&&!(s.cases||[]).some(c=>c.user===uid))throw new HttpError(404,'Membre introuvable.');
 const eco=s.v4?.users?.[uid]||{};
 const cases=await Promise.all((s.cases||[]).filter(c=>c.user===uid).slice(-30).reverse().map(async c=>({id:c.id,type:c.type,reason:c.reason,at:c.at,mod:await userName(guild,c.mod)})));
 const warns=await Promise.all(warnList(s,uid).map(async w=>({...w,by:await userName(guild,w.by)})));
 return {id:uid,name:m?.displayName||u?.globalName||u?.username||uid,username:u?.username||null,avatar:u?.displayAvatarURL?.({size:128})||null,
  inServer:!!m,bot:!!u?.bot,joinedAt:m?.joinedTimestamp||null,createdAt:u?.createdTimestamp||null,
  timeoutUntil:m?.communicationDisabledUntilTimestamp&&m.communicationDisabledUntilTimestamp>Date.now()?m.communicationDisabledUntilTimestamp:null,
  roles:m?[...m.roles.cache.values()].filter(r=>r.id!==guild.id).sort((a,b)=>b.position-a.position).map(r=>({id:r.id,name:r.name,color:r.hexColor})):[],
  warnings:warns,cases,xp:s.xp?.[uid]||0,coins:eco.coins||0,bank:eco.bank||0};
}
/** Vérifie qu'une personne peut agir sur une autre (hiérarchie Discord). */
export function canActOn(guild,actor,target,me){
 if(!target)return '';
 if(isOwner(guild,target))return 'Impossible d’agir sur le propriétaire du serveur.';
 if(target.id===actor.id)return 'Tu ne peux pas te sanctionner toi-même.';
 if(!isOwner(guild,actor)&&(actor.roles?.highest?.position??0)<=(target.roles?.highest?.position??0))return 'Ce membre a un rôle égal ou supérieur au tien.';
 if((me?.roles?.highest?.position??0)<=(target.roles?.highest?.position??0))return 'Ce membre a un rôle égal ou supérieur à celui de NexGuard.';
 return '';
}
export async function memberAction(guild,s,actor,uid,body){
 const action=String(body.action||'');const need=ACTIONS[action];if(!need)throw bad('Action inconnue.');
 if(!isOwner(guild,actor)&&!actor.permissions.has(need))throw forbid('Tu n’as pas la permission Discord nécessaire pour cette action.');
 const reason=String(body.reason||'').trim().slice(0,300)||'Aucune raison';
 const target=await guild.members.fetch(uid).catch(()=>null);
 if(['warn','timeout','untimeout','kick'].includes(action)&&!target)throw bad('Ce membre n’est plus sur le serveur.');
 const problem=action==='unwarn'?'':canActOn(guild,actor,target,guild.members.me);if(problem)throw forbid(problem);
 const tag=target?.user?.username||uid;let msg='';
 if(action==='warn'){
  (s.warnings??={})[uid]??=[];s.warnings[uid].push({by:actor.id,reason,at:Date.now()});const c=addCase(guild.id,{type:'warn',user:uid,mod:actor.id,reason});save();
  const auto=await onWarning(guild,uid).catch(()=>'');msg=`Avertissement enregistré (cas #${c.id}).${auto?` ${auto.replace(/<@!?\d+>/g,tag)}`:''}`;
 } else if(action==='unwarn'){
  const k=Number(body.index);const l=s.warnings?.[uid];if(!l||!Number.isInteger(k)||!l[k])throw bad('Avertissement introuvable.');
  l.splice(k,1);if(!l.length)delete s.warnings[uid];save();msg='Avertissement retiré.';
 } else if(action==='timeout'){
  const min=Math.round(Number(body.minutes));if(!Number.isFinite(min)||min<1||min>40320)throw bad('Durée entre 1 minute et 28 jours.');
  await target.timeout(min*60000,`${reason} (tableau de bord)`);const c=addCase(guild.id,{type:'timeout',user:uid,mod:actor.id,reason,until:Date.now()+min*60000});save();msg=`Exclusion de ${min} min appliquée (cas #${c.id}).`;
 } else if(action==='untimeout'){
  await target.timeout(null,`${reason} (tableau de bord)`);msg='Exclusion levée.';
 } else if(action==='kick'){
  await target.send?.(`👢 Tu as été expulsé de **${guild.name}**. Raison : ${reason}`).catch(()=>{});
  await target.kick(`${reason} (tableau de bord)`);const c=addCase(guild.id,{type:'kick',user:uid,mod:actor.id,reason});save();msg=`Membre expulsé (cas #${c.id}).`;
 } else if(action==='ban'){
  await target?.send?.(`🔨 Tu as été banni de **${guild.name}**. Raison : ${reason}`).catch(()=>{});
  await guild.members.ban(uid,{reason:`${reason} (tableau de bord)`});const c=addCase(guild.id,{type:'ban',user:uid,mod:actor.id,reason});save();msg=`Membre banni (cas #${c.id}).`;
 }
 await logWeb(guild,s,actor.id,`${action} sur ${tag} — ${reason}`);
 return {ok:true,message:msg};
}

// ---------- Annonces ----------
export async function announce(guild,s,actor,body){
 const ch=guild.channels.cache.get(String(body.channel||''));
 if(!ch||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type))throw bad('Choisis un salon textuel.');
 const me=guild.members.me;if(!ch.permissionsFor?.(me)?.has?.([P.ViewChannel,P.SendMessages,P.EmbedLinks]))throw bad('NexGuard ne peut pas écrire dans ce salon.');
 if(!isOwner(guild,actor)&&!ch.permissionsFor?.(actor)?.has?.(P.SendMessages))throw forbid('Tu ne peux pas écrire dans ce salon.');
 const title=String(body.title||'').trim().slice(0,256),text=String(body.text||'').trim().slice(0,4000);
 if(!title&&!text)throw bad('Écris au moins un titre ou un texte.');
 const mention=['here','everyone'].includes(body.mention)?body.mention:'none';
 if(mention!=='none'&&!isOwner(guild,actor)&&!actor.permissions.has(P.MentionEveryone))throw forbid('Tu n’as pas la permission de mentionner @everyone / @here.');
 const color=/^#?[0-9a-f]{6}$/i.test(String(body.color||''))?parseInt(String(body.color).replace('#',''),16):0x2f7bff;
 const image=/^https:\/\/\S+$/i.test(String(body.image||''))?String(body.image).slice(0,500):null;
 const e=new EmbedBuilder().setColor(color).setFooter({text:guild.name}).setTimestamp();if(title)e.setTitle(title);if(text)e.setDescription(text);if(image)e.setImage(image);
 const m=await ch.send({content:mention==='none'?undefined:`@${mention}`,embeds:[e],allowedMentions:{parse:mention==='none'?[]:['everyone']}});
 await logWeb(guild,s,actor.id,`annonce publiée dans #${ch.name}`);
 return {ok:true,message:`Annonce publiée dans #${ch.name}.`,url:m?.url||null};
}

// ---------- Classements ----------
export async function leaderboard(guild,s){
 const xp=Object.entries(s.xp||{}).sort((a,b)=>b[1]-a[1]).slice(0,10);
 const coins=Object.entries(s.v4?.users||{}).map(([id,u])=>[id,(u.coins||0)+(u.bank||0)]).sort((a,b)=>b[1]-a[1]).slice(0,10);
 const map=async list=>Promise.all(list.map(async([id,v],k)=>({rank:k+1,id,name:await userName(guild,id),value:v,level:Math.floor(Math.sqrt((v||0)/100))})));
 return {xp:await map(xp),coins:(await map(coins)).map(({level,...x})=>x)};
}

// ---------- AutoMod et sanctions automatiques ----------
export function automodView(s){
 const a=sanctionSettings(s);
 return {enabled:!!s.config?.autoModEnabled,words:[...(s.config?.autoModWords||[])],sanctions:{on:a.on,expiryDays:a.expiryDays,steps:a.steps.map(stepInput),text:a.steps.map(stepText)}};
}
export function automodUpdate(s,body){
 const c=s.config??={};c.autoModWords??=[];const changes=[];
 if(body.add){const w=String(body.add).trim().toLowerCase().slice(0,40);if(w.length<2)throw bad('Mot trop court.');if(c.autoModWords.length>=200)throw bad('200 mots maximum.');if(!c.autoModWords.includes(w)){c.autoModWords.push(w);changes.push(`mot interdit ajouté : ${w}`);}}
 if(body.remove){const w=String(body.remove);const n=c.autoModWords.length;c.autoModWords=c.autoModWords.filter(x=>x!==w);if(c.autoModWords.length<n)changes.push(`mot interdit retiré : ${w}`);}
 if(body.steps){
  const {steps,errors}=buildSteps((Array.isArray(body.steps)?body.steps:[]).slice(0,4).map(String));
  if(errors.length)throw bad(errors.join(' '));if(!steps.length)throw bad('Il faut au moins un palier.');
  const a=c.autoSanctions??={};a.steps=steps;const d=Math.round(Number(body.expiryDays));if(Number.isFinite(d)&&d>=0&&d<=365)a.expiryDays=d;
  if(typeof body.on==='boolean')a.on=body.on;changes.push('sanctions automatiques modifiées');
 }
 if(changes.length)save();
 return changes;
}

// ---------- FAQ des tickets ----------
export function faqView(guild,s){return {max:limitFor('faq',guild.id),items:(s.ticketFaq||[]).map(f=>({id:f.id,title:f.title,keys:f.keys,answer:f.answer,used:f.used||0,solved:f.solved||0}))};}
export function faqUpdate(guild,s,body){
 if(body.remove){if(!removeFaq(s,String(body.remove)))throw bad('Réponse introuvable.');save();return 'Réponse supprimée.';}
 const r=addFaq(s,{keys:body.keys,title:body.title,answer:body.answer},limitFor('faq',guild.id));if(!r.ok)throw bad(r.error);save();return 'Réponse ajoutée.';
}

// ---------- Sauvegardes ----------
export function backupsView(s){return (s.backups||[]).map((b,k)=>({number:k+1,name:b.name,at:b.at,auto:!!b.auto,roles:b.data?.roles?.length||0,channels:b.data?.channels?.length||0}));}
export function backupCreate(guild,s,actorId,name){
 s.backups??=[];const manual=s.backups.filter(b=>!b.auto);
 if(s.backups.length>=3&&!s.backups.some(b=>b.auto))throw bad('3 sauvegardes maximum : supprime-en une avec /structure supprimer.');
 const entry={name:String(name||'').trim().slice(0,60)||`Sauvegarde du ${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})} (site)`,at:Date.now(),by:actorId,data:snapshotGuild(guild)};
 if(s.backups.length>=3){const k=s.backups.findIndex(b=>b.auto);s.backups[k]=entry;}else s.backups.push(entry);
 save();return {ok:true,message:`Sauvegarde créée : ${entry.data.roles.length} rôles, ${entry.data.channels.length} salons.`,manual:manual.length+1};
}
