// V33 — Salons compteurs : salons vocaux verrouillés qui affichent des statistiques en direct.
// Discord n'autorise que 2 renommages de salon toutes les 10 minutes : NexGuard met donc à jour
// chaque compteur au plus toutes les 10 minutes, et seulement si le nombre a changé.
import {ChannelType,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const COUNTERS={
 members:{emoji:'👥',label:'Membres'},
 humans:{emoji:'🧑',label:'Humains'},
 bots:{emoji:'🤖',label:'Bots'},
 boosts:{emoji:'💎',label:'Boosts'}
};
export const UPDATE_EVERY=10*60000;
const FETCH_EVERY=60*60000;
const lastFetch=new Map();

export const counterName=(type,n)=>`${COUNTERS[type].emoji} ${COUNTERS[type].label} : ${Math.max(0,Number(n)||0)}`.slice(0,100);
export function countersOf(s){return s.config?.counters||{};}
export function activeCounters(s){const c=countersOf(s);return Object.keys(COUNTERS).filter(k=>c[k]?.channel);}

/** Calcule les nombres. Les bots sont recomptés au plus une fois par heure (liste complète des membres). */
export async function computeCounts(guild){
 const total=guild.memberCount||guild.members?.cache?.size||0;
 const key=guild.id;
 if(Date.now()-(lastFetch.get(key)||0)>FETCH_EVERY&&typeof guild.members?.fetch==='function'){
  lastFetch.set(key,Date.now());await guild.members.fetch().catch(()=>null);
 }
 const cache=guild.members?.cache;
 const bots=cache?[...cache.values()].filter(m=>m.user?.bot).length:0;
 return {members:total,humans:Math.max(0,total-bots),bots,boosts:guild.premiumSubscriptionCount||0};
}

async function ensureCategory(guild,s){
 const c=s.config.counters??={};
 if(c.category){const cat=await guild.channels.fetch(c.category).catch(()=>null);if(cat)return cat.id;}
 const cat=await guild.channels.create({name:'📊 Statistiques',type:ChannelType.GuildCategory,position:0,reason:'Salons compteurs NexGuard'});
 c.category=cat.id;save();return cat.id;
}

/** Crée le salon compteur (vocal, personne ne peut s'y connecter). */
export async function createCounter(guild,s,type){
 if(!COUNTERS[type])return {ok:false,error:'Compteur inconnu.'};
 const me=guild.members.me;
 if(!me?.permissions?.has?.(P.ManageChannels))return {ok:false,error:'NexGuard a besoin de la permission **Gérer les salons**.'};
 s.config??={};const c=s.config.counters??={};
 if(c[type]?.channel){const old=await guild.channels.fetch(c[type].channel).catch(()=>null);if(old)return {ok:true,channel:old.id,already:true};}
 const counts=await computeCounts(guild);
 const parent=await ensureCategory(guild,s);
 const ch=await guild.channels.create({name:counterName(type,counts[type]),type:ChannelType.GuildVoice,parent,
  permissionOverwrites:[{id:guild.roles.everyone.id,allow:[P.ViewChannel],deny:[P.Connect]},{id:me.id,allow:[P.ViewChannel,P.Connect,P.ManageChannels]}],
  reason:'Salon compteur NexGuard'});
 c[type]={channel:ch.id,last:counts[type],at:Date.now()};save();
 return {ok:true,channel:ch.id};
}

/** Supprime un compteur créé par NexGuard (et la catégorie si elle est vide). */
export async function removeCounter(guild,s,type){
 const c=countersOf(s);const id=c[type]?.channel;if(!id)return {ok:true};
 const ch=await guild.channels.fetch(id).catch(()=>null);
 if(ch)await ch.delete('Compteur retiré depuis /config panneau').catch(()=>{});
 delete c[type];save();
 if(!activeCounters(s).length&&c.category){
  const cat=await guild.channels.fetch(c.category).catch(()=>null);
  const empty=cat&&![...(guild.channels.cache?.values?.()||[])].some(x=>x.parentId===cat.id&&x.id!==id);
  if(empty){await cat.delete('Plus aucun compteur NexGuard').catch(()=>{});delete c.category;save();}
 }
 return {ok:true};
}

/** Met à jour les compteurs d'un serveur. force = ignore le délai de 10 minutes (bouton Actualiser). */
export async function updateCounters(guild,{force=false}={}){
 const s=getGuild(guild.id);const c=countersOf(s);const types=activeCounters(s);if(!types.length)return 0;
 const counts=await computeCounts(guild);let n=0;
 for(const t of types){
  const e=c[t];if(Date.now()-(e.at||0)<(force?UPDATE_EVERY/2:UPDATE_EVERY))continue;// Discord : 2 renommages max / 10 min
  const ch=await guild.channels.fetch(e.channel).catch(err=>err?.code===10003?'gone':null);
  if(ch==='gone'){delete c[t];save();continue;}// salon supprimé à la main
  if(!ch)continue;
  const name=counterName(t,counts[t]);
  if(ch.name!==name){await ch.setName(name,'Compteur NexGuard').then(()=>n++).catch(()=>{});}
  e.last=counts[t];e.at=Date.now();
 }
 save();return n;
}
export async function scanCounters(client){
 for(const guild of client.guilds.cache.values()){
  const s=getGuild(guild.id);if(!activeCounters(s).length)continue;
  await updateCounters(guild).catch(e=>console.error('Compteurs',guild.id,e.message));
 }
}
