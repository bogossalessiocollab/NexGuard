// V32 — Sanctions automatiques : les avertissements montent tout seuls en sanctions.
// Exemple par défaut : 3 avertissements = exclusion 1 h, 5 = exclusion 1 j, 7 = expulsion.
import {PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {addCase,parseDuree,dureeTexte} from './v21.js';

export const DEFAULT_STEPS=[{count:3,action:'timeout',ms:3600e3},{count:5,action:'timeout',ms:86400e3},{count:7,action:'kick'}];
export const MAX_TIMEOUT=28*86400e3;
const ACTIONS={timeout:['exclusion','exclure','exclu','timeout','mute','muet','sourdine'],kick:['expulsion','expulser','kick','expulse'],ban:['ban','bannir','bannissement','banni']};
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

/** « 3 exclusion 1h » → {count:3,action:'timeout',ms:3600000}. Renvoie null si vide, {error} si invalide. */
export function parseStep(text){
 const t=norm(text);if(!t)return null;
 const m=t.match(/^(\d{1,2})\s*(?:avertissements?|avert\.?|=|:|->|→)?\s*([a-z]+)\s*(.*)$/);
 if(!m)return {error:`« ${text} » : écris par exemple « 3 exclusion 1h », « 5 expulsion » ou « 7 ban ».`};
 const count=Number(m[1]);if(count<1||count>50)return {error:`« ${text} » : le nombre d’avertissements doit être entre 1 et 50.`};
 const action=Object.keys(ACTIONS).find(k=>ACTIONS[k].includes(m[2]));
 if(!action)return {error:`« ${text} » : action inconnue. Utilise exclusion, expulsion ou ban.`};
 if(action!=='timeout')return {count,action};
 const ms=m[3]?parseDuree(m[3]):3600e3;
 if(!ms)return {error:`« ${text} » : durée invalide. Exemples : 30min, 1h, 2j, 1sem.`};
 return {count,action,ms:Math.min(ms,MAX_TIMEOUT)};
}
export function stepText(st){
 if(!st)return '';
 const a=st.action==='timeout'?`exclusion ${dureeTexte(st.ms)}`:st.action==='kick'?'expulsion':'bannissement';
 return `${st.count} avertissement${st.count>1?'s':''} → ${a}`;
}
export function stepInput(st){return st?`${st.count} ${st.action==='timeout'?'exclusion':st.action==='kick'?'expulsion':'ban'}${st.action==='timeout'?' '+shortDur(st.ms):''}`:'';}
function shortDur(ms){if(ms%604800e3===0)return `${ms/604800e3}sem`;if(ms%86400e3===0)return `${ms/86400e3}j`;if(ms%3600e3===0)return `${ms/3600e3}h`;return `${Math.round(ms/60e3)}min`;}

/** Valide une liste de paliers : nombres différents, triés. */
export function buildSteps(texts){
 const steps=[],errors=[];
 for(const t of texts){const r=parseStep(t);if(!r)continue;if(r.error)errors.push(r.error);else steps.push(r);}
 const seen=new Set();for(const st of steps){if(seen.has(st.count))errors.push(`Deux paliers utilisent ${st.count} avertissements.`);seen.add(st.count);}
 return {steps:steps.sort((a,b)=>a.count-b.count),errors};
}
/** Avertissements encore actifs (expiration en jours, 0 = jamais). */
export function countWarnings(list,expiryDays=0,now=Date.now()){
 const min=expiryDays>0?now-expiryDays*86400e3:0;
 return (list||[]).filter(w=>(w.at||w.date||now)>=min).length;
}
export function settings(s){const a=s.config?.autoSanctions;return {on:!!a?.on,steps:a?.steps?.length?a.steps:DEFAULT_STEPS,expiryDays:a?.expiryDays??30};}

async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;const c=await guild.channels.fetch(id).catch(()=>null);
 await c?.send?.({content:text,allowedMentions:{parse:[]}}).catch(()=>{});
}

/**
 * À appeler juste après l'ajout d'un avertissement. Applique le palier atteint, s'il y en a un.
 * Renvoie une phrase pour le staff (ou '' si rien n'a été fait).
 */
export async function onWarning(guild,userId){
 const s=getGuild(guild.id);const cfg=settings(s);if(!cfg.on)return '';
 const n=countWarnings(s.warnings?.[userId],cfg.expiryDays);
 const st=cfg.steps.find(x=>x.count===n);if(!st)return '';
 const member=await guild.members.fetch(userId).catch(()=>null);
 if(!member)return `⚖️ ${n} avertissements : le membre n’est plus sur le serveur, aucune sanction automatique.`;
 const staffRole=s.config?.staffRole;
 if(member.id===guild.ownerId||member.permissions?.has?.(P.Administrator)||member.permissions?.has?.(P.ManageGuild)||(staffRole&&member.roles?.cache?.has?.(staffRole))){
  const t=`⚖️ ${n} avertissements pour <@${userId}> : membre du staff, sanction automatique ignorée.`;await logTo(guild,s,t);return t;}
 const reason=`Sanction automatique NexGuard : ${n} avertissements`;
 const label=st.action==='timeout'?`exclu ${dureeTexte(st.ms)}`:st.action==='kick'?'expulsé':'banni';
 const can=st.action==='timeout'?member.moderatable:st.action==='kick'?member.kickable:member.bannable;
 if(can===false){const t=`⚠️ ${n} avertissements pour <@${userId}> : NexGuard n’a pas la permission ou un rôle assez haut pour l’avoir ${label}.`;await logTo(guild,s,t);return t;}
 await member.send?.(`⚖️ Sur **${guild.name}**, tu as atteint **${n} avertissements** : tu es ${label} automatiquement.${st.action==='timeout'?'':' Tu pourras revenir seulement si le staff l’accepte.'}`).catch(()=>{});
 try{
  if(st.action==='timeout')await member.timeout(st.ms,reason);
  else if(st.action==='kick')await member.kick(reason);
  else await guild.members.ban(userId,{reason});
 }catch(e){const t=`⚠️ Sanction automatique impossible pour <@${userId}> : ${String(e.message||e).slice(0,150)}`;await logTo(guild,s,t);return t;}
 const c=addCase(guild.id,{type:st.action,user:userId,mod:'NexGuard',reason,until:st.action==='timeout'?Date.now()+st.ms:null});save();
 const t=`⚖️ Cas #${c.id} — <@${userId}> ${label} automatiquement (${n} avertissements).`;
 await logTo(guild,s,t);return t;
}
