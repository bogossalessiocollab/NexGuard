// NexGuard V30 — Tickets+ : horaires du support, rapport hebdomadaire, liste noire, limite et questions.
import {EmbedBuilder} from 'discord.js';
import {getGuild,save} from './store.js';

const DAYS={lun:1,mar:2,mer:3,jeu:4,ven:5,sam:6,dim:7};
const DAY_NAMES=['','lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];
/** "lun-ven", "tous", "lun,mer,ven", "sam-dim" → [1..7] ou null si invalide. */
export function parseDays(txt){
 const t=String(txt||'').toLowerCase().trim().replace(/\s+/g,'');
 if(!t||t==='tous'||t==='touslesjours')return [1,2,3,4,5,6,7];
 const out=new Set();
 for(const part of t.split(',')){
  const m=part.match(/^([a-z]{3})[a-z]*(?:-([a-z]{3})[a-z]*)?$/);if(!m||!DAYS[m[1]]||(m[2]&&!DAYS[m[2]]))return null;
  let a=DAYS[m[1]],b=m[2]?DAYS[m[2]]:a;for(let k=0;k<7;k++){out.add(a);if(a===b)break;a=a%7+1;}
 }
 return [...out].sort();
}
export function brusselsParts(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const wd={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7}[p.weekday];
 return {day:wd,hour:Number(p.hour),minute:Number(p.minute),date:`${p.year}-${p.month}-${p.day}`};
}
/** Le support est-il ouvert ? hours = {start:9,end:22,days:[1..5]} (heures de Bruxelles). */
export function isSupportOpen(hours,now=new Date()){
 if(!hours)return true;const {day,hour}=brusselsParts(now);
 if(!hours.days?.includes(day))return false;
 return hours.start<hours.end?hour>=hours.start&&hour<hours.end:hour>=hours.start||hour<hours.end;
}
export function hoursText(h){if(!h)return 'Support ouvert en permanence';const d=h.days.length===7?'tous les jours':h.days.map(x=>DAY_NAMES[x]).join(', ');return `${d}, de ${h.start} h à ${h.end} h (heure de Bruxelles)`;}

/** Statistiques du support sur les 7 derniers jours. */
export function computeReport(s,now=Date.now()){
 const since=now-7*86400e3;
 const all=[...Object.values(s.tickets||{}),...Object.values(s.ticketHistory||{}).flat()];
 const seen=new Set();const uniq=all.filter(t=>{const k=`${t.number}:${t.created}`;if(seen.has(k))return false;seen.add(k);return true;});
 const opened=uniq.filter(t=>t.created>=since).length;
 const closedList=uniq.filter(t=>t.closedAt&&t.closedAt>=since);
 const resp=uniq.filter(t=>t.created>=since&&t.firstResponseAt).map(t=>(t.firstResponseAt-t.created)/60000);
 const ratings=(s.ticketRatingLog||[]).filter(r=>r.at>=since).map(r=>r.n);
 const byStaff={};for(const t of closedList){if(t.closedBy&&t.closedBy!==t.owner)byStaff[t.closedBy]=(byStaff[t.closedBy]||0)+1;}
 return {opened,closed:closedList.length,stillOpen:Object.values(s.tickets||{}).filter(t=>t.status!=='closed').length,
  avgFirstResponse:resp.length?Math.round(resp.reduce((a,b)=>a+b,0)/resp.length):null,
  avgRating:ratings.length?Math.round(ratings.reduce((a,b)=>a+b,0)/ratings.length*10)/10:null,ratings:ratings.length,
  topStaff:Object.entries(byStaff).sort((a,b)=>b[1]-a[1]).slice(0,5)};
}
export function reportEmbed(r,guildName){
 return new EmbedBuilder().setColor(0x2f7bff).setTitle(`📈 Rapport du support — 7 derniers jours`).setDescription(`Serveur : **${guildName}**`)
  .addFields({name:'🎫 Ouverts',value:String(r.opened),inline:true},{name:'✅ Fermés',value:String(r.closed),inline:true},{name:'📂 Encore ouverts',value:String(r.stillOpen),inline:true},
   {name:'⏱️ Première réponse moyenne',value:r.avgFirstResponse==null?'—':`${r.avgFirstResponse} min`,inline:true},{name:'⭐ Note moyenne',value:r.avgRating==null?'—':`${r.avgRating}/5 (${r.ratings} avis)`,inline:true},
   {name:'🏆 Staff le plus actif',value:r.topStaff.map(([id,n],k)=>`${k+1}. <@${id}> — ${n} fermé(s)`).join('\n')||'—'})
  .setFooter({text:'NexGuard • Rapport automatique du lundi'}).setTimestamp();
}
/** Chaque lundi à partir de 9 h (Bruxelles), envoie le rapport dans le salon des journaux des tickets. */
export async function scanWeeklyReport(client,now=new Date()){
 const p=brusselsParts(now);if(p.day!==1||p.hour<9)return;
 for(const guild of client.guilds.cache.values()){
  const s=getGuild(guild.id);const id=s.config?.ticketLogs||s.config?.logs;if(!id||s.config.weeklyReportOff||s.lastWeeklyReport===p.date)continue;
  s.lastWeeklyReport=p.date;save();
  const r=computeReport(s,now.getTime());if(!r.opened&&!r.closed&&!r.stillOpen)continue;
  const c=await guild.channels.fetch(id).catch(()=>null);await c?.send?.({embeds:[reportEmbed(r,guild.name)],allowedMentions:{parse:[]}}).catch(()=>{});
 }
}
