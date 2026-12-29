// V34-web — Tableau de bord en ligne de NexGuard.
// Le bot sert une petite API HTTP (port fourni par l'hébergeur). Le site Netlify (HTTPS) redirige /api/* vers elle.
// Connexion avec Discord (OAuth2, portées identify + guilds). Seuls les membres qui ont « Gérer le serveur »
// sur un serveur où NexGuard est présent peuvent le régler. Aucun mot de passe ni jeton n'est stocké en clair côté site.
import http from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {PermissionFlagsBits as P,ChannelType} from 'discord.js';
import {getGuild,save} from './store.js';
import {VERSION} from './release.js';
import {getToggle,flipToggle,applyModNumbers,setTicketLimit} from './server-settings.js';
import {limitFor} from './exclusive.js';
import {HttpError,extraStats,searchMembers,memberProfile,memberAction,announce,leaderboard,automodView,automodUpdate,faqView,faqUpdate,backupsView,backupCreate} from './web-features.js';

export const WEB_URL=(process.env.NEXGUARD_WEB_URL||'https://nexguard-bot.netlify.app').replace(/\/$/,'');
const CLIENT_ID=process.env.CLIENT_ID||'1534873630842949693';
const SESSIONS_FILE='data/web-sessions.json';
const SESSION_MS=7*86400e3;
const sessions=new Map();// jeton haché → {user,guilds,exp}
const oauthStates=new Map();// state → expiration
const hits=new Map();// ip → [horodatages]

const sha=t=>createHash('sha256').update(t).digest('hex');
function loadSessions(){try{const o=JSON.parse(readFileSync(SESSIONS_FILE,'utf8'));for(const [k,v] of Object.entries(o))if(v.exp>Date.now())sessions.set(k,v);}catch{}}
let saveTimer=null;
function saveSessions(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{mkdirSync('data',{recursive:true});writeFileSync(SESSIONS_FILE,JSON.stringify(Object.fromEntries(sessions)));}catch{}},500);saveTimer.unref?.();}

export function parseCookies(h=''){const o={};for(const part of String(h).split(';')){const k=part.indexOf('=');if(k>0)o[part.slice(0,k).trim()]=decodeURIComponent(part.slice(k+1).trim());}return o;}
const cookie=(name,value,maxAge)=>`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function send(res,status,body,headers={}){
 const isJson=typeof body!=='string';
 res.writeHead(status,{'Content-Type':isJson?'application/json; charset=utf-8':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
 res.end(isJson?JSON.stringify(body):body);
}
const redirect=(res,to,headers={})=>{res.writeHead(302,{Location:to,'Cache-Control':'no-store',...headers});res.end();};
export function rateLimited(ip,now=Date.now(),max=120){const l=(hits.get(ip)||[]).filter(t=>now-t<60000);l.push(now);hits.set(ip,l);return l.length>max;}
async function readBody(req,limit=32768){
 return new Promise((resolve,reject)=>{let size=0;const chunks=[];req.on('data',c=>{size+=c.length;if(size>limit){reject(new Error('Requête trop grande'));req.destroy();}else chunks.push(c);});req.on('end',()=>{try{resolve(chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):{});}catch{reject(new Error('JSON invalide'));}});req.on('error',reject);});
}
function sessionOf(req){
 const t=parseCookies(req.headers.cookie).ng_session;if(!t)return null;
 const s=sessions.get(sha(t));if(!s||s.exp<Date.now()){if(s)sessions.delete(sha(t));return null;}
 return s;
}
/** Le site et l'API sont sur la même adresse (Netlify) : on refuse les requêtes d'écriture venues d'ailleurs. */
function sameOrigin(req){const o=req.headers.origin;if(!o)return true;return o===WEB_URL;}

// ---------- Discord OAuth2 ----------
async function discord(path,token){const r=await fetch(`https://discord.com/api/v10${path}`,{headers:{Authorization:`Bearer ${token}`}});if(!r.ok)throw new Error(`Discord ${r.status}`);return r.json();}
async function exchangeCode(code){
 const body=new URLSearchParams({client_id:CLIENT_ID,client_secret:process.env.DISCORD_CLIENT_SECRET||'',grant_type:'authorization_code',code,redirect_uri:`${WEB_URL}/api/callback`});
 const r=await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
 if(!r.ok)throw new Error(`Échange du code refusé (${r.status})`);return r.json();
}
const MANAGE=0x20n,ADMIN=0x8n;
export function canManageFromOAuth(g){try{const p=BigInt(g.permissions||'0');return g.owner||(p&ADMIN)===ADMIN||(p&MANAGE)===MANAGE;}catch{return false;}}

// ---------- Réglages exposés au tableau de bord ----------
export const TOGGLE_KEYS=['antispam','antiraid','automod','antinuke','raidauto','invites','autosanctions','weekly','ping','dmtranscript','faq','anon','economie','casino','jeux','fun','niveaux'];
export const CHANNEL_KEYS={welcome:'text',goodbye:'text',logs:'text',ticketLogs:'text',ticketCategory:'category'};
export const ROLE_KEYS=['autoRole','staffRole'];
export function settingsOf(s){
 const c=s.config||{},p=s.protection||{};
 return {
  channels:Object.fromEntries(Object.keys(CHANNEL_KEYS).map(k=>[k,c[k]||null])),
  roles:Object.fromEntries(ROLE_KEYS.map(k=>[k,c[k]||null])),
  toggles:Object.fromEntries(TOGGLE_KEYS.map(k=>[k,getToggle(s,k)])),
  texts:{welcomeText:c.welcomeText||'',goodbyeText:c.goodbyeText||''},
  numbers:{ticketLimit:c.ticketLimit||1,casinoMaxBet:c.casinoMaxBet||0,mentions:p.maxMentions||0,jours:p.minAccountDays||0,seuil:p.antinuke?.threshold||3,arrivees:p.raidAuto?.joins||8,secondes:p.raidAuto?.seconds||15}
 };
}
/** Applique une modification envoyée par le site, après validation. Renvoie la liste des changements. */
export function applySettings(guild,s,patch){
 const c=s.config??={};const changes=[];const me=guild.members?.me;
 for(const [k,v] of Object.entries(patch.channels||{})){
  if(!Object.hasOwn(CHANNEL_KEYS,k))continue;   // V47 : « toString », « constructor »… ne sont pas des réglages
  if(v===null||v===''){if(c[k]){delete c[k];changes.push(`${k} retiré`);}continue;}
  const ch=guild.channels.cache.get(String(v));
  const okType=CHANNEL_KEYS[k]==='category'?ch?.type===ChannelType.GuildCategory:[ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch?.type);
  if(!ch||!okType)throw new Error(`Salon invalide pour ${k}`);
  if(c[k]!==ch.id){c[k]=ch.id;changes.push(`${k} → #${ch.name}`);}
 }
 for(const [k,v] of Object.entries(patch.roles||{})){
  if(!ROLE_KEYS.includes(k))continue;
  if(v===null||v===''){if(c[k]){delete c[k];changes.push(`${k} retiré`);}continue;}
  const r=guild.roles.cache.get(String(v));
  if(!r||r.managed||r.id===guild.id)throw new Error(`Rôle invalide pour ${k}`);
  if(k==='autoRole'&&(r.permissions?.has?.(P.Administrator)||(me?.roles?.highest?.position??0)<=r.position))throw new Error('Ce rôle ne peut pas être donné automatiquement (administrateur ou au-dessus de NexGuard).');
  if(c[k]!==r.id){c[k]=r.id;changes.push(`${k} → @${r.name}`);}
 }
 for(const [k,v] of Object.entries(patch.toggles||{})){
  if(!TOGGLE_KEYS.includes(k)||typeof v!=='boolean')continue;
  if(getToggle(s,k)!==v){flipToggle(s,k);changes.push(`${k} ${v?'activé':'désactivé'}`);}
 }
 for(const [k,v] of Object.entries(patch.texts||{})){
  if(!['welcomeText','goodbyeText'].includes(k))continue;
  const t=String(v??'').trim().slice(0,1000);
  if((c[k]||'')!==t){if(t)c[k]=t;else delete c[k];changes.push(`${k} modifié`);}
 }
 const n=patch.numbers||{};
 const mod={};for(const k of ['mentions','jours','seuil','arrivees','secondes'])if(n[k]!==undefined)mod[k]=String(n[k]);
 if(Object.keys(mod).length){const before=JSON.stringify(s.protection||{});const out=applyModNumbers(s,mod);if(JSON.stringify(s.protection||{})!==before)changes.push(...out);}
 if(n.ticketLimit!==undefined){const want=Math.round(Number(n.ticketLimit));if(Number.isFinite(want)){const before=c.ticketLimit||1;setTicketLimit(s,want-before,limitFor('tickets',guild.id));if((c.ticketLimit||1)!==before)changes.push(`tickets par membre → ${c.ticketLimit}`);}}
 if(n.casinoMaxBet!==undefined){const v=Math.max(0,Math.min(1000000,Math.round(Number(n.casinoMaxBet)||0)));if((c.casinoMaxBet||0)!==v){if(v)c.casinoMaxBet=v;else delete c.casinoMaxBet;changes.push(`mise max casino → ${v||'illimitée'}`);}}
 return changes;
}
export function statsOf(guild,s){
 const week=Date.now()-7*86400e3;const cases=s.cases||[];
 const tickets=Object.values(s.tickets||{});
 return {members:guild.memberCount||0,channels:guild.channels?.cache?.size||0,roles:guild.roles?.cache?.size||0,
  openTickets:tickets.filter(t=>t.status!=='closed').length,
  casesWeek:cases.filter(x=>x.at>=week).length,casesTotal:cases.length,
  warnings:Object.values(s.warnings||{}).reduce((a,l)=>a+(l?.length||0),0),
  levelMembers:Object.keys(s.xp||{}).length,joinsWeek:(s.joins||[]).filter(t=>(t?.at||t)>=week).length,version:VERSION};
}
export async function logsOf(guild,s){
 const ids=new Set([...(s.cases||[]).slice(-25).flatMap(c=>[c.user,c.mod]),...Object.values(s.tickets||{}).flatMap(t=>[t.owner,t.claimedBy])].filter(x=>x&&/^\d{15,22}$/.test(String(x))));
 const users=new Map();for(const id of [...ids].slice(0,60)){const u=guild.client?.users?.cache?.get(id)||await guild.client?.users?.fetch?.(id).catch(()=>null);if(u)users.set(id,u.globalName||u.username||u.tag);}
 const name=id=>users.get(id)||guild.members?.cache?.get(id)?.user?.tag||id;
 const cases=(s.cases||[]).slice(-25).reverse().map(c=>({id:c.id,type:c.type,user:name(c.user),userId:c.user,mod:c.mod==='NexGuard'?'NexGuard':name(c.mod),reason:c.reason,at:c.at}));
 const tickets=Object.entries(s.tickets||{}).map(([id,t])=>({id,name:guild.channels?.cache?.get(id)?.name||'ticket',owner:name(t.owner),category:t.category||null,priority:t.priority||null,status:t.status||'open',claimedBy:t.claimedBy?name(t.claimedBy):null,created:t.created||null})).sort((a,b)=>(b.created||0)-(a.created||0)).slice(0,20);
 return {cases,tickets};
}

// ---------- Serveur HTTP ----------
export function createWebServer(client){
 loadSessions();
 return http.createServer(async(req,res)=>{
  const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
  try{
   if(rateLimited(ip))return send(res,429,{error:'Trop de requêtes, réessaie dans une minute.'});
   const url=new URL(req.url,'http://x');const path=url.pathname.replace(/\/+$/,'')||'/';
   if(path==='/api/stats'){
    const members=[...client.guilds.cache.values()].reduce((a,g)=>a+(g.memberCount||0),0);
    return send(res,200,{servers:client.guilds.cache.size,members},{'Cache-Control':'public, max-age=300','Access-Control-Allow-Origin':'*'});
   }
   if(path==='/api/health')return send(res,200,{ok:true,version:VERSION,guilds:client.guilds.cache.size,ready:client.isReady?.()??true});
   if(path==='/api/login'){
    if(!process.env.DISCORD_CLIENT_SECRET)return send(res,503,'La connexion n’est pas encore configurée (secret client manquant).');
    const state=randomBytes(16).toString('hex');oauthStates.set(state,Date.now()+600000);
    const q=new URLSearchParams({client_id:CLIENT_ID,response_type:'code',scope:'identify guilds',redirect_uri:`${WEB_URL}/api/callback`,state,prompt:url.searchParams.get('compte')?'consent':'none'});
    return redirect(res,`https://discord.com/oauth2/authorize?${q}`,{'Set-Cookie':cookie('ng_state',state,600)});
   }
   if(path==='/api/callback'){
    const state=url.searchParams.get('state'),code=url.searchParams.get('code');const cs=parseCookies(req.headers.cookie).ng_state;
    const exp=oauthStates.get(state);oauthStates.delete(state);
    if(!code||!state||!cs||cs.length!==state.length||!timingSafeEqual(Buffer.from(cs),Buffer.from(state))||!exp||exp<Date.now())return redirect(res,`${WEB_URL}/dashboard/?erreur=connexion`);
    const tok=await exchangeCode(code);
    const user=await discord('/users/@me',tok.access_token);const guilds=await discord('/users/@me/guilds',tok.access_token);
    console.log(`[NexGuard] Tableau de bord : connexion de ${user.username} (${guilds.length} serveurs, ${guilds.filter(canManageFromOAuth).length} gérables).`);
    const token=randomBytes(32).toString('base64url');
    sessions.set(sha(token),{user:{id:user.id,name:user.global_name||user.username,avatar:user.avatar},guilds:guilds.filter(canManageFromOAuth).map(g=>({id:g.id,name:g.name,icon:g.icon})),totalGuilds:guilds.length,exp:Date.now()+SESSION_MS});saveSessions();
    return redirect(res,`${WEB_URL}/dashboard/`,{'Set-Cookie':[cookie('ng_session',token,SESSION_MS/1000),cookie('ng_state','',0)]});
   }
   const sess=sessionOf(req);
   if(path==='/api/logout'){if(req.method!=='POST')return send(res,405,{error:'POST attendu'});const t=parseCookies(req.headers.cookie).ng_session;if(t){sessions.delete(sha(t));saveSessions();}return send(res,200,{ok:true},{'Set-Cookie':cookie('ng_session','',0)});}
   if(!sess)return send(res,401,{error:'Connecte-toi avec Discord.'});
   if(path==='/api/me'){
    return send(res,200,{user:sess.user,totalGuilds:sess.totalGuilds??null,guilds:sess.guilds.map(g=>({...g,bot:client.guilds.cache.has(g.id)})),invite:`https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}`});
   }
   const m=path.match(/^\/api\/guilds\/(\d{15,22})(?:\/([a-z]+)(?:\/(\d{15,22}))?(?:\/(action))?)?$/);
   if(!m)return send(res,404,{error:'Introuvable'});
   const guild=client.guilds.cache.get(m[1]);
   if(!guild||!sess.guilds.some(g=>g.id===m[1]))return send(res,404,{error:'Serveur introuvable ou NexGuard absent.'});
   // Vérification en direct : la personne a-t-elle toujours « Gérer le serveur » ?
   const member=await guild.members.fetch(sess.user.id).catch(()=>null);
   if(!member||!(member.id===guild.ownerId||member.permissions.has(P.ManageGuild)))return send(res,403,{error:'Il faut la permission « Gérer le serveur » sur ce serveur.'});
   const s=getGuild(guild.id);
   if(!m[2]&&req.method==='GET'){
    const text=[...guild.channels.cache.values()].filter(c=>[ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(c.type)).sort((a,b)=>a.rawPosition-b.rawPosition).map(c=>({id:c.id,name:c.name}));
    const cats=[...guild.channels.cache.values()].filter(c=>c.type===ChannelType.GuildCategory).sort((a,b)=>a.rawPosition-b.rawPosition).map(c=>({id:c.id,name:c.name}));
    const roles=[...guild.roles.cache.values()].filter(r=>r.id!==guild.id&&!r.managed).sort((a,b)=>b.position-a.position).map(r=>({id:r.id,name:r.name,color:r.hexColor}));
    return send(res,200,{guild:{id:guild.id,name:guild.name,icon:guild.iconURL?.()||null},settings:settingsOf(s),stats:{...statsOf(guild,s),...extraStats(s)},channels:{text,categories:cats},roles,limits:{tickets:limitFor('tickets',guild.id)},
     perms:{moderate:member.id===guild.ownerId||member.permissions.has(P.ModerateMembers),kick:member.id===guild.ownerId||member.permissions.has(P.KickMembers),ban:member.id===guild.ownerId||member.permissions.has(P.BanMembers),everyone:member.id===guild.ownerId||member.permissions.has(P.MentionEveryone)}});
   }
   const [,,sub,uid,act]=m;
   if(req.method==='POST'&&!sameOrigin(req))return send(res,403,{error:'Origine refusée.'});
   try{
    if(sub==='members'&&!uid&&req.method==='GET')return send(res,200,{members:await searchMembers(guild,url.searchParams.get('q'))});
    if(sub==='members'&&uid&&!act&&req.method==='GET')return send(res,200,await memberProfile(guild,s,uid));
    if(sub==='members'&&uid&&act&&req.method==='POST')return send(res,200,await memberAction(guild,s,member,uid,await readBody(req)));
    if(sub==='announce'&&req.method==='POST')return send(res,200,await announce(guild,s,member,await readBody(req)));
    if(sub==='leaderboard'&&req.method==='GET')return send(res,200,await leaderboard(guild,s));
    if(sub==='automod'&&req.method==='GET')return send(res,200,automodView(s));
    if(sub==='automod'&&req.method==='POST'){const ch=automodUpdate(s,await readBody(req));if(ch.length){const lc=s.config?.logs&&await guild.channels.fetch(s.config.logs).catch(()=>null);await lc?.send?.({content:`🌐 <@${sess.user.id}> depuis le tableau de bord : ${ch.join(', ')}`.slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});}return send(res,200,{ok:true,changes:ch,...automodView(s)});}
    if(sub==='faq'&&req.method==='GET')return send(res,200,faqView(guild,s));
    if(sub==='faq'&&req.method==='POST')return send(res,200,{ok:true,message:faqUpdate(guild,s,await readBody(req)),...faqView(guild,s)});
    if(sub==='backups'&&req.method==='GET')return send(res,200,{items:backupsView(s)});
    if(sub==='backups'&&req.method==='POST')return send(res,200,{...backupCreate(guild,s,sess.user.id,(await readBody(req)).name),items:backupsView(s)});
   }catch(e){if(e instanceof HttpError)return send(res,e.status,{error:e.message});if(e?.code===50013)return send(res,403,{error:'Discord refuse : NexGuard n’a pas la permission nécessaire.'});throw e;}
   if(m[2]==='logs'&&req.method==='GET')return send(res,200,await logsOf(guild,s));
   if(m[2]==='settings'&&req.method==='POST'){
    if(!sameOrigin(req))return send(res,403,{error:'Origine refusée.'});
    const patch=await readBody(req);
    let changes;try{changes=applySettings(guild,s,patch);}catch(e){return send(res,400,{error:e.message});}
    if(changes.length){save();
     const logId=s.config?.logs;const lc=logId&&await guild.channels.fetch(logId).catch(()=>null);
     await lc?.send?.({content:`🌐 <@${sess.user.id}> a modifié les réglages depuis le tableau de bord : ${changes.join(', ')}`.slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});}
    return send(res,200,{ok:true,changes,settings:settingsOf(s)});
   }
   return send(res,405,{error:'Méthode non autorisée'});
  }catch(e){console.error('Tableau de bord:',e.message);return send(res,500,{error:'Erreur interne du tableau de bord.'});}
 });
}
export function startWebServer(client){
 const port=Number(process.env.SERVER_PORT||process.env.PORT||0);
 if(!port||process.env.NEXGUARD_WEB==='0'){console.log('[NexGuard] Tableau de bord : aucun port fourni, serveur web non démarré.');return null;}
 const srv=createWebServer(client);
 srv.on('error',e=>console.error('[NexGuard] Serveur web :',e.message));
 srv.listen(port,'0.0.0.0',()=>console.log(`[NexGuard] Tableau de bord : API en écoute sur le port ${port}.`));
 return srv;
}
