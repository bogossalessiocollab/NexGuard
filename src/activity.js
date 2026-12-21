// Statistiques quotidiennes par serveur (arrivées, départs, messages), gardées 60 jours, pour le tableau de bord.
import {getGuild,save} from './store.js';
const KEEP=60;
export const dayKey=(t=Date.now())=>new Date(t).toLocaleDateString('en-CA',{timeZone:'Europe/Brussels'});
function bump(guildId,field,t=Date.now()){
 const s=getGuild(guildId);const d=s.activity??={};const k=dayKey(t);
 (d[k]??={joins:0,leaves:0,messages:0})[field]++;
 const keys=Object.keys(d);if(keys.length>KEEP)for(const old of keys.sort().slice(0,keys.length-KEEP))delete d[old];
 save();
}
export const trackJoin=(guildId,t)=>bump(guildId,'joins',t);
export const trackLeave=(guildId,t)=>bump(guildId,'leaves',t);
export const trackMessage=(guildId,t)=>bump(guildId,'messages',t);
/** Les n derniers jours, du plus ancien au plus récent, avec des zéros pour les jours vides. */
export function lastDays(s,n=14,now=Date.now()){
 const out=[];for(let k=n-1;k>=0;k--){const key=dayKey(now-k*86400e3);const v=s.activity?.[key]||{};out.push({day:key,joins:v.joins||0,leaves:v.leaves||0,messages:v.messages||0});}
 return out;
}
