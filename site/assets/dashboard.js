// Tableau de bord NexGuard : l'API est servie par le bot (proxy Netlify /api/* → bot).
'use strict';
const app=document.getElementById('app');
const INVITE='https://discord.com/oauth2/authorize?client_id=1534873630842949693&scope=bot+applications.commands&permissions=1392527273206';

// Petit constructeur d'éléments : le texte est toujours inséré avec textContent (pas d'injection HTML).
function el(tag,attrs={},...kids){
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs||{})){
  if(v===undefined||v===null||v===false)continue;
  if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='text')e.textContent=v;else e.setAttribute(k,v===true?'':v);
 }
 for(const k of kids.flat()){if(k===null||k===undefined||k===false)continue;e.append(k instanceof Node?k:document.createTextNode(String(k)));}
 return e;
}
const clear=()=>{app.replaceChildren();};
async function api(path,opts={}){
 const r=await fetch('/api'+path,{credentials:'same-origin',headers:{'Content-Type':'application/json'},...opts});
 let data=null;try{data=await r.json();}catch{}
 if(!r.ok){const err=new Error(data?.error||`Erreur ${r.status}`);err.status=r.status;throw err;}
 return data;
}
const fmtDate=t=>t?new Date(t).toLocaleString('fr-BE',{dateStyle:'short',timeStyle:'short'}):'—';
const iconUrl=g=>g.icon?(g.icon.startsWith('http')?g.icon:`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=96`):null;
const initials=n=>String(n||'?').split(/\s+/).map(x=>x[0]).join('').slice(0,3).toUpperCase();

function showError(msg){app.prepend(el('div',{class:'msg err',role:'alert',text:msg}));}

function loginView(){
 clear();
 const params=new URLSearchParams(location.search);
 app.append(el('div',{class:'center',style:'padding:40px 0'},
  el('img',{src:'/logo-256.png',alt:'',width:110,height:110,style:'border-radius:24px'}),
  el('h1',{text:'Tableau de bord NexGuard'}),
  el('p',{class:'muted',text:'Connecte-toi avec Discord pour régler tes serveurs : salons, rôles, sécurité, tickets, économie, statistiques et journaux.'}),
  params.get('erreur')?el('div',{class:'msg err',text:'La connexion a échoué ou a expiré. Réessaie.'}):null,
  el('a',{class:'btn discord',href:'/api/login'},'Se connecter avec Discord'),
  el('p',{class:'muted',style:'font-size:14px;margin-top:18px',text:'NexGuard reçoit seulement ton pseudo, ton avatar et la liste de tes serveurs. Aucun mot de passe.'})));
}

async function serversView(me){
 clear();
 const manageable=me.guilds;
 app.append(el('h1',{text:'Mes serveurs'}),el('p',{class:'muted'},'Connecté avec le compte Discord ',el('b',{text:me.user.name}),'. Serveurs où tu as la permission « Gérer le serveur ».'));
 if(!manageable.length){
  app.append(el('div',{class:'msg err'},
   el('p',{style:'margin:0 0 8px',text:`Aucun serveur à gérer avec le compte « ${me.user.name} »${me.totalGuilds!=null?` (Discord a trouvé ${me.totalGuilds} serveur(s), mais tu n’as « Gérer le serveur » sur aucun)`:''}.`}),
   el('p',{style:'margin:0',text:'Ce n’est pas le bon compte ? Dans ce navigateur, ouvre discord.com, déconnecte-toi, connecte-toi avec le bon compte, puis reviens ici et appuie sur « Changer de compte ».'})),
   el('button',{class:'btn',onclick:async()=>{await api('/logout',{method:'POST'}).catch(()=>{});location.href='/api/login?compte=1';}},'Changer de compte'));
  return;
 }
 const list=el('div',{class:'servers'});
 for(const g of [...manageable].sort((a,b)=>(b.bot-a.bot)||a.name.localeCompare(b.name))){
  const pic=iconUrl(g)?el('img',{src:iconUrl(g),alt:''}):el('div',{class:'ph',text:initials(g.name)});
  list.append(el('div',{class:'server'},pic,el('div',{class:'info'},el('div',{class:'name',text:g.name}),el('div',{class:'muted',style:'font-size:13px',text:g.bot?'NexGuard est installé':'NexGuard n’est pas encore là'})),
   g.bot?el('a',{class:'btn small',href:`#/serveur/${g.id}`},'Gérer'):el('a',{class:'btn ghost small',href:`${INVITE}&guild_id=${g.id}&disable_guild_select=true`,target:'_blank',rel:'noopener'},'Ajouter')));
 }
 app.append(list);
}

// ----- Définition du formulaire des réglages -----
const SECTIONS=[
 {title:'👋 Bienvenue et rôles',fields:[
  {type:'channel',key:'welcome',label:'Salon de bienvenue'},
  {type:'text',key:'welcomeText',label:'Message de bienvenue',help:'{user} = le membre, {server} = le serveur'},
  {type:'channel',key:'goodbye',label:'Salon de départ'},
  {type:'text',key:'goodbyeText',label:'Message de départ'},
  {type:'role',key:'autoRole',label:'Rôle donné à l’arrivée'}]},
 {title:'🛡️ Modération et sécurité',fields:[
  {type:'channel',key:'logs',label:'Salon des journaux',help:'Sanctions, alertes et changements faits ici'},
  {type:'toggle',key:'antispam',label:'Anti-spam'},
  {type:'toggle',key:'antiraid',label:'Alerte anti-raid'},
  {type:'toggle',key:'automod',label:'AutoMod (liens et mots interdits)'},
  {type:'toggle',key:'antinuke',label:'Anti-nuke',help:'NexGuard doit avoir « Voir les logs du serveur »'},
  {type:'toggle',key:'raidauto',label:'Verrouillage automatique en cas de raid'},
  {type:'toggle',key:'invites',label:'Bloquer les invitations Discord'},
  {type:'toggle',key:'autosanctions',label:'Sanctions automatiques',help:'Paliers réglables dans /config panneau'},
  {type:'number',key:'mentions',label:'Mentions max par message',help:'0 = illimité',min:0,max:50},
  {type:'number',key:'jours',label:'Âge minimum des comptes (jours)',help:'0 = désactivé',min:0,max:365},
  {type:'number',key:'seuil',label:'Seuil anti-nuke (actions en 60 s)',min:2,max:20},
  {type:'number',key:'arrivees',label:'Raid auto : nombre d’arrivées',min:3,max:50},
  {type:'number',key:'secondes',label:'Raid auto : en combien de secondes',min:5,max:120}]},
 {title:'🎫 Tickets',fields:[
  {type:'role',key:'staffRole',label:'Rôle du staff'},
  {type:'category',key:'ticketCategory',label:'Catégorie des tickets'},
  {type:'channel',key:'ticketLogs',label:'Journaux des tickets'},
  {type:'number',key:'ticketLimit',label:'Tickets ouverts par membre',min:1,max:'limit'},
  {type:'toggle',key:'ping',label:'Mentionner le staff à chaque ticket'},
  {type:'toggle',key:'dmtranscript',label:'Copie de la conversation en privé'},
  {type:'toggle',key:'faq',label:'FAQ automatique'},
  {type:'toggle',key:'weekly',label:'Rapport du lundi'}]},
 {title:'🪙 Économie et jeux',fields:[
  {type:'toggle',key:'economie',label:'Économie'},
  {type:'toggle',key:'casino',label:'Casino'},
  {type:'number',key:'casinoMaxBet',label:'Mise maximale au casino',help:'0 = illimitée',min:0,max:1000000},
  {type:'toggle',key:'jeux',label:'Jeux'},
  {type:'toggle',key:'fun',label:'Fun'},
  {type:'toggle',key:'niveaux',label:'Niveaux'}]}
];
function valueOf(settings,f){
 if(f.type==='channel'||f.type==='category')return settings.channels[f.key];
 if(f.type==='role')return settings.roles[f.key];
 if(f.type==='toggle')return settings.toggles[f.key];
 if(f.type==='text')return settings.texts[f.key];
 return settings.numbers[f.key];
}
function buildPatch(f,v,patch){
 const bucket=f.type==='channel'||f.type==='category'?'channels':f.type==='role'?'roles':f.type==='toggle'?'toggles':f.type==='text'?'texts':'numbers';
 (patch[bucket]??={})[f.key]=v;
}

async function guildView(id){
 clear();app.append(el('p',{class:'muted',text:'Chargement du serveur…'}));
 let data;try{data=await api(`/guilds/${id}`);}catch(e){clear();app.append(el('a',{href:'#/'},'← Mes serveurs'));showError(e.message);return;}
 clear();
 const g=data.guild;
 app.append(el('a',{href:'#/'},'← Mes serveurs'),
  el('div',{style:'display:flex;align-items:center;gap:14px;margin-top:14px'},g.icon?el('img',{src:g.icon,alt:'',width:56,height:56,style:'border-radius:16px'}):el('div',{class:'ph',style:'width:56px;height:56px;border-radius:16px;background:#1c3a7a;display:grid;place-items:center;font-weight:800',text:initials(g.name)}),
   el('div',{},el('h1',{text:g.name}),el('div',{class:'muted',text:`NexGuard version ${data.stats.version}`}))));
 const tabs=el('div',{class:'tabs',role:'tablist'});const body=el('div');
 const views={stats:()=>statsTab(data),reglages:()=>settingsTab(id,data),journaux:()=>logsTab(id)};
 const labels={stats:'📊 Statistiques',reglages:'⚙️ Réglages',journaux:'📜 Journaux'};
 const show=k=>{for(const b of tabs.children)b.classList.toggle('on',b.dataset.k===k);body.replaceChildren(views[k]());};
 for(const k of Object.keys(views))tabs.append(el('button',{class:'tab','data-k':k,role:'tab',onclick:()=>show(k)},labels[k]));
 app.append(tabs,body);show('stats');
}
function statsTab(data){
 const s=data.stats;const items=[['👥','Membres',s.members],['🎫','Tickets ouverts',s.openTickets],['⚖️','Sanctions (7 jours)',s.casesWeek],['📁','Sanctions au total',s.casesTotal],['⚠️','Avertissements',s.warnings],['⭐','Membres avec de l’XP',s.levelMembers],['💬','Salons',s.channels],['🏷️','Rôles',s.roles]];
 return el('div',{class:'stats'},items.map(([i,l,v])=>el('div',{class:'stat'},el('b',{},`${i} ${Number(v||0).toLocaleString('fr-BE')}`),el('span',{text:l}))));
}
function settingsTab(id,data){
 const wrap=el('div');let patch={};let settings=data.settings;
 const status=el('span',{class:'muted',text:'Aucun changement'});
 const saveBtn=el('button',{class:'btn',disabled:true},'Enregistrer');
 const mark=()=>{const n=Object.values(patch).reduce((a,o)=>a+Object.keys(o).length,0);status.textContent=n?`${n} changement(s) à enregistrer`:'Aucun changement';saveBtn.disabled=!n;};
 const opt=(list,cur,none='— Aucun —')=>[el('option',{value:''},none),...list.map(x=>el('option',{value:x.id,selected:x.id===cur},x.name))];
 for(const sec of SECTIONS){
  const panel=el('div',{class:'panel'},el('h3',{text:sec.title}));
  for(const f of sec.fields){
   const cur=valueOf(settings,f);let input;
   if(f.type==='channel')input=el('select',{onchange:e=>{buildPatch(f,e.target.value||null,patch);mark();}},opt(data.channels.text.map(c=>({id:c.id,name:'# '+c.name})),cur));
   else if(f.type==='category')input=el('select',{onchange:e=>{buildPatch(f,e.target.value||null,patch);mark();}},opt(data.channels.categories,cur));
   else if(f.type==='role')input=el('select',{onchange:e=>{buildPatch(f,e.target.value||null,patch);mark();}},opt(data.roles.map(r=>({id:r.id,name:'@'+r.name})),cur));
   else if(f.type==='toggle'){const cb=el('input',{type:'checkbox',checked:!!cur,onchange:e=>{buildPatch(f,e.target.checked,patch);mark();}});input=el('label',{class:'switch'},cb,el('span',{'aria-hidden':'true'}));cb.setAttribute('aria-label',f.label);}
   else if(f.type==='text')input=el('textarea',{maxlength:1000,placeholder:'Message par défaut',oninput:e=>{buildPatch(f,e.target.value,patch);mark();}},cur||'');
   else input=el('input',{type:'number',min:f.min,max:f.max==='limit'?data.limits.tickets:f.max,value:cur,oninput:e=>{buildPatch(f,Number(e.target.value),patch);mark();}});
   panel.append(el('div',{class:'field'},el('label',{},f.label,f.help?el('small',{text:f.help}):null),input));
  }
  wrap.append(panel);
 }
 const out=el('div');
 saveBtn.addEventListener('click',async()=>{
  saveBtn.disabled=true;status.textContent='Enregistrement…';out.replaceChildren();
  try{const r=await api(`/guilds/${id}/settings`,{method:'POST',body:JSON.stringify(patch)});settings=r.settings;data.settings=r.settings;patch={};mark();
   out.append(el('div',{class:'msg ok',text:r.changes.length?`✅ Enregistré : ${r.changes.join(', ')}`:'Rien n’a changé.'}));}
  catch(e){out.append(el('div',{class:'msg err',text:`⛔ ${e.message}`}));mark();}
 });
 wrap.append(out,el('div',{class:'savebar'},status,saveBtn));
 return wrap;
}
function logsTab(id){
 const box=el('div',{},el('p',{class:'muted',text:'Chargement des journaux…'}));
 api(`/guilds/${id}/logs`).then(l=>{
  const T={warn:'⚠️ Avertissement',timeout:'⏳ Exclusion',kick:'👢 Expulsion',ban:'🔨 Bannissement',tempban:'🔨 Ban temporaire',unban:'♻️ Débannissement'};
  const cases=el('div',{class:'panel'},el('h3',{text:'⚖️ Dernières sanctions'}),l.cases.length?el('div',{style:'overflow-x:auto'},el('table',{},el('thead',{},el('tr',{},['#','Type','Membre','Par','Raison','Date'].map(h=>el('th',{text:h})))),el('tbody',{},l.cases.map(c=>el('tr',{},el('td',{text:c.id}),el('td',{text:T[c.type]||c.type}),el('td',{text:c.user}),el('td',{text:c.mod}),el('td',{text:c.reason}),el('td',{text:fmtDate(c.at)})))))):el('p',{class:'muted',text:'Aucune sanction pour l’instant.'}));
  const tickets=el('div',{class:'panel'},el('h3',{text:'🎫 Tickets récents'}),l.tickets.length?el('div',{style:'overflow-x:auto'},el('table',{},el('thead',{},el('tr',{},['Ticket','Membre','Catégorie','Statut','Pris par','Ouvert le'].map(h=>el('th',{text:h})))),el('tbody',{},l.tickets.map(t=>el('tr',{},el('td',{text:'#'+t.name}),el('td',{text:t.owner}),el('td',{text:t.category||'—'}),el('td',{},el('span',{class:'pill',text:t.status==='closed'?'Fermé':'Ouvert'})),el('td',{text:t.claimedBy||'—'}),el('td',{text:fmtDate(t.created)})))))):el('p',{class:'muted',text:'Aucun ticket en cours.'}));
  box.replaceChildren(cases,tickets);
 }).catch(e=>box.replaceChildren(el('div',{class:'msg err',text:e.message})));
 return box;
}

async function route(){
 let me;
 try{me=await api('/me');}
 catch(e){
  if(e.status===401){loginView();return;}
  clear();showError(e.status===404||e.status>=500||!e.status?'Le tableau de bord ne répond pas pour l’instant (NexGuard redémarre peut-être). Réessaie dans une minute.':e.message);return;
 }
 document.getElementById('who').textContent=me.user.name;
 const lo=document.getElementById('logout');lo.hidden=false;
 lo.onclick=async()=>{await api('/logout',{method:'POST'}).catch(()=>{});location.href='/dashboard/';};
 const m=location.hash.match(/^#\/serveur\/(\d{15,22})$/);
 if(m)await guildView(m[1]);else await serversView(me);
}
window.addEventListener('hashchange',route);
route();
