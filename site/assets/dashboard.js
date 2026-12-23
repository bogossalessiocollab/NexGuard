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
// Pendant une mise à jour, NexGuard redémarre quelques secondes : on réessaie tout seul au lieu d'afficher une erreur.
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let banner=null;
function waiting(on){
 if(on&&!banner){banner=el('div',{class:'msg',style:'position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:20;background:#0d1b40;border-color:#2f8bff',text:'⏳ NexGuard installe une mise à jour, reconnexion automatique…'});document.body.append(banner);}
 if(!on&&banner){banner.remove();banner=null;}
}
async function api(path,opts={}){
 const retry=true;// les réglages envoyés sont des valeurs fixes : renvoyer la même demande ne change rien de plus
 for(let attempt=0;;attempt++){
  let r=null;try{r=await fetch('/api'+path,{credentials:'same-origin',headers:{'Content-Type':'application/json'},...opts});}catch{}
  const down=!r||[502,503,504].includes(r.status);
  if(down&&retry&&attempt<8){waiting(true);await sleep(Math.min(2000+attempt*1500,8000));continue;}
  waiting(false);
  if(!r){const err=new Error('Impossible de joindre NexGuard. Vérifie ta connexion internet.');err.status=0;throw err;}
  let data=null;try{data=await r.json();}catch{}
  if(!r.ok){const err=new Error(data?.error||(down?'NexGuard ne répond pas pour le moment. Réessaie dans une minute.':`Erreur ${r.status}`));err.status=r.status;throw err;}
  return data;
 }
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
  {type:'toggle',key:'anon',label:'Réponses au nom « NexGuard Officiel »',help:'Le pseudo du staff est caché dans les tickets'},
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
 const views={stats:()=>statsTab(data),reglages:()=>settingsTab(id,data),membres:()=>membersTab(id,data),annonces:()=>announceTab(id,data),automod:()=>automodTab(id),faq:()=>faqTab(id),classements:()=>leaderboardTab(id),sauvegardes:()=>backupsTab(id),journaux:()=>logsTab(id)};
 const labels={stats:'📊 Statistiques',reglages:'⚙️ Réglages',membres:'👥 Membres',annonces:'📢 Annonces',automod:'🛡️ AutoMod',faq:'💡 FAQ tickets',classements:'🏆 Classements',sauvegardes:'💾 Sauvegardes',journaux:'📜 Journaux'};
 const show=k=>{for(const b of tabs.children)b.classList.toggle('on',b.dataset.k===k);body.replaceChildren(views[k]());};
 for(const k of Object.keys(views))tabs.append(el('button',{class:'tab','data-k':k,role:'tab',onclick:()=>show(k)},labels[k]));
 app.append(tabs,body);show('stats');
}
function bars(title,rows,key,color){
 const max=Math.max(1,...rows.map(r=>r[key]||0));
 return el('div',{class:'panel'},el('h3',{text:title}),el('div',{class:'chart'},rows.map(r=>el('div',{class:'bar',title:`${r.day} : ${r[key]}`},el('i',{style:`height:${Math.round((r[key]||0)/max*100)}%;background:${color}`}),el('span',{text:r.day.slice(8)})))));
}
function statsTab(data){
 const s=data.stats;const items=[['👥','Membres',s.members],['🎫','Tickets ouverts',s.openTickets],['🙋','Tickets pris en charge',s.ticketsClaimed],['⭐','Note du support',s.rating!=null?`${s.rating}/5`:'—'],['⚖️','Sanctions (7 jours)',s.casesWeek],['📁','Sanctions au total',s.casesTotal],['⚠️','Avertissements',s.warnings],['📈','Membres avec de l’XP',s.levelMembers],['💡','Réponses FAQ',s.faq],['💾','Sauvegardes',s.backups],['💬','Salons',s.channels],['🏷️','Rôles',s.roles]];
 const wrap=el('div');
 wrap.append(el('div',{class:'stats'},items.map(([i,l,v])=>el('div',{class:'stat'},el('b',{},`${i} ${typeof v==='number'?v.toLocaleString('fr-BE'):v}`),el('span',{text:l})))));
 const act=s.activity||[];
 wrap.append(el('div',{class:'grid2'},bars('💬 Messages par jour (14 jours)',act,'messages','#2f8bff'),bars('📥 Arrivées par jour',act,'joins','#2ecc71'),bars('📤 Départs par jour',act,'leaves','#ff5d6c')));
 const T={warn:'⚠️ Avertissements',timeout:'⏳ Exclusions',kick:'👢 Expulsions',ban:'🔨 Bannissements',tempban:'🔨 Bans temporaires',unban:'♻️ Débannissements'};
 const types=Object.entries(s.casesByType||{});
 wrap.append(el('div',{class:'panel'},el('h3',{text:'⚖️ Sanctions par type'}),types.length?el('div',{class:'stats'},types.map(([k,v])=>el('div',{class:'stat'},el('b',{text:String(v)}),el('span',{text:T[k]||k})))):el('p',{class:'muted',text:'Aucune sanction enregistrée.'})));
 wrap.append(el('p',{class:'muted',style:'font-size:13px',text:'Les messages, arrivées et départs sont comptés depuis l’ouverture du tableau de bord.'}));
 return wrap;
}
function note(box,ok,text){box.replaceChildren(el('div',{class:`msg ${ok?'ok':'err'}`,text:(ok?'✅ ':'⛔ ')+text}));}
function membersTab(id,data){
 const box=el('div');const out=el('div');const prof=el('div');
 const q=el('input',{type:'search',placeholder:'Pseudo ou identifiant du membre…',style:'flex:1;min-width:200px'});
 const go=async()=>{out.replaceChildren(el('p',{class:'muted',text:'Recherche…'}));prof.replaceChildren();
  try{const r=await api(`/guilds/${id}/members?q=${encodeURIComponent(q.value)}`);
   out.replaceChildren(r.members.length?el('div',{class:'servers'},r.members.map(m=>el('div',{class:'server'},m.avatar?el('img',{src:m.avatar,alt:''}):el('div',{class:'ph',text:initials(m.name)}),el('div',{class:'info'},el('div',{class:'name',text:m.name}),el('div',{class:'muted',style:'font-size:13px',text:'@'+(m.username||'')+(m.bot?' • bot':'')})),el('button',{class:'btn small',onclick:()=>showProfile(id,data,m.id,prof)},'Voir')))):el('p',{class:'muted',text:'Aucun membre trouvé.'}));}
  catch(e){note(out,false,e.message);}};
 q.addEventListener('keydown',e=>{if(e.key==='Enter')go();});
 box.append(el('div',{class:'panel'},el('h3',{text:'👥 Rechercher un membre'}),el('div',{style:'display:flex;gap:10px;flex-wrap:wrap'},q,el('button',{class:'btn',onclick:go},'Rechercher')),out),prof);
 return box;
}
async function showProfile(id,data,uid,prof){
 prof.replaceChildren(el('p',{class:'muted',text:'Chargement du profil…'}));
 let p;try{p=await api(`/guilds/${id}/members/${uid}`);}catch(e){note(prof,false,e.message);return;}
 const res=el('div');
 const act=async(body,confirmText)=>{if(confirmText&&!confirm(confirmText))return;try{const r=await api(`/guilds/${id}/members/${uid}/action`,{method:'POST',body:JSON.stringify(body)});note(res,true,r.message);setTimeout(()=>showProfile(id,data,uid,prof),900);}catch(e){note(res,false,e.message);}};
 const reason=el('input',{type:'text',placeholder:'Raison (facultatif)',maxlength:300,style:'width:100%'});
 const dur=el('select',{},[['10','10 minutes'],['60','1 heure'],['360','6 heures'],['1440','1 jour'],['10080','7 jours'],['40320','28 jours']].map(([v,t])=>el('option',{value:v},t)));
 const P=data.perms||{};
 prof.replaceChildren(el('div',{class:'panel'},
  el('div',{style:'display:flex;gap:14px;align-items:center'},p.avatar?el('img',{src:p.avatar,alt:'',width:64,height:64,style:'border-radius:50%'}):null,el('div',{},el('h3',{style:'margin:0',text:p.name}),el('div',{class:'muted',text:`@${p.username||'?'} • ${p.inServer?'sur le serveur':'n’est plus sur le serveur'}${p.timeoutUntil?` • exclu jusqu’au ${fmtDate(p.timeoutUntil)}`:''}`}))),
  el('div',{class:'stats',style:'margin-top:12px'},[['⭐ XP',p.xp],['🪙 Pièces',p.coins+p.bank],['⚠️ Avertissements',p.warnings.length],['⚖️ Sanctions',p.cases.length]].map(([l,v])=>el('div',{class:'stat'},el('b',{text:Number(v||0).toLocaleString('fr-BE')}),el('span',{text:l})))),
  el('p',{class:'muted',style:'margin:12px 0 4px',text:`Arrivé le ${fmtDate(p.joinedAt)} • compte créé le ${fmtDate(p.createdAt)}`}),
  p.roles.length?el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},p.roles.map(r=>el('span',{class:'pill',style:`border:1px solid ${r.color==='#000000'?'#1f3a78':r.color}`,text:r.name}))):null,
  el('h3',{style:'margin-top:18px',text:'🔨 Actions'}),
  el('div',{class:'field'},el('label',{text:'Raison'}),reason),
  el('div',{class:'field'},el('label',{text:'Durée d’exclusion'}),dur),
  el('div',{style:'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px'},
   el('button',{class:'btn small',disabled:!P.moderate||!p.inServer,onclick:()=>act({action:'warn',reason:reason.value})},'⚠️ Avertir'),
   el('button',{class:'btn small',disabled:!P.moderate||!p.inServer,onclick:()=>act({action:'timeout',minutes:Number(dur.value),reason:reason.value})},'⏳ Exclure'),
   p.timeoutUntil?el('button',{class:'btn ghost small',disabled:!P.moderate,onclick:()=>act({action:'untimeout',reason:reason.value})},'✅ Lever l’exclusion'):null,
   el('button',{class:'btn ghost small',disabled:!P.kick||!p.inServer,onclick:()=>act({action:'kick',reason:reason.value},`Expulser ${p.name} du serveur ?`)},'👢 Expulser'),
   el('button',{class:'btn ghost small',style:'border-color:#ff5d6c',disabled:!P.ban,onclick:()=>act({action:'ban',reason:reason.value},`Bannir ${p.name} définitivement ?`)},'🔨 Bannir')),
  res,
  el('h3',{style:'margin-top:18px',text:'⚠️ Avertissements'}),
  p.warnings.length?el('table',{},el('tbody',{},p.warnings.map(w=>el('tr',{},el('td',{text:w.reason}),el('td',{class:'muted',text:`${w.by} • ${fmtDate(w.at)}`}),el('td',{},el('button',{class:'btn ghost small',disabled:!P.moderate,onclick:()=>act({action:'unwarn',index:w.index})},'Retirer')))))):el('p',{class:'muted',text:'Aucun avertissement.'}),
  el('h3',{style:'margin-top:18px',text:'📁 Historique des sanctions'}),
  p.cases.length?el('table',{},el('tbody',{},p.cases.map(c=>el('tr',{},el('td',{text:`#${c.id} ${c.type}`}),el('td',{text:c.reason}),el('td',{class:'muted',text:`${c.mod} • ${fmtDate(c.at)}`}))))):el('p',{class:'muted',text:'Aucune sanction.'})));
}
function announceTab(id,data){
 const res=el('div');
 const ch=el('select',{},[el('option',{value:''},'— Choisis un salon —'),...data.channels.text.map(c=>el('option',{value:c.id},'# '+c.name))]);
 const title=el('input',{type:'text',maxlength:256,placeholder:'Titre de l’annonce',style:'width:100%'});
 const text=el('textarea',{maxlength:4000,placeholder:'Texte de l’annonce (le gras **comme ceci** fonctionne)',style:'min-height:160px'});
 const color=el('input',{type:'color',value:'#2f8bff'});
 const image=el('input',{type:'url',placeholder:'https://… (lien d’une image, facultatif)',style:'width:100%'});
 const mention=el('select',{},[['none','Personne'],['here','@here'],['everyone','@everyone']].map(([v,t])=>el('option',{value:v,disabled:v!=='none'&&!data.perms?.everyone},t)));
 const send=el('button',{class:'btn'},'📢 Publier');
 send.addEventListener('click',async()=>{send.disabled=true;try{const r=await api(`/guilds/${id}/announce`,{method:'POST',body:JSON.stringify({channel:ch.value,title:title.value,text:text.value,color:color.value,image:image.value,mention:mention.value})});note(res,true,r.message);title.value='';text.value='';}catch(e){note(res,false,e.message);}send.disabled=false;});
 return el('div',{class:'panel'},el('h3',{text:'📢 Publier une annonce'}),
  el('div',{class:'field'},el('label',{text:'Salon'}),ch),el('div',{class:'field'},el('label',{text:'Titre'}),title),el('div',{class:'field'},el('label',{text:'Texte'}),text),
  el('div',{class:'field'},el('label',{text:'Couleur'}),color),el('div',{class:'field'},el('label',{text:'Image'}),image),el('div',{class:'field'},el('label',{text:'Mention'}),mention),
  el('div',{style:'margin-top:12px'},send),res);
}
function automodTab(id){
 const box=el('div',{},el('p',{class:'muted',text:'Chargement…'}));
 const render=v=>{
  const res=el('div');const word=el('input',{type:'text',maxlength:40,placeholder:'Mot ou expression à interdire',style:'flex:1;min-width:180px'});
  const post=async body=>{try{const r=await api(`/guilds/${id}/automod`,{method:'POST',body:JSON.stringify(body)});render(r);}catch(e){note(res,false,e.message);}};
  const steps=[0,1,2,3].map(k=>el('input',{type:'text',maxlength:40,value:v.sanctions.steps[k]||'',placeholder:['3 exclusion 1h','5 exclusion 1j','7 expulsion','10 ban'][k],style:'width:100%'}));
  const exp=el('input',{type:'number',min:0,max:365,value:v.sanctions.expiryDays});
  const on=el('input',{type:'checkbox',checked:v.sanctions.on});
  box.replaceChildren(
   el('div',{class:'panel'},el('h3',{text:'🛡️ Mots interdits'}),el('p',{class:'muted',text:v.enabled?'AutoMod activé : ces mots sont supprimés et donnent un avertissement.':'AutoMod désactivé : active-le dans Réglages → Modération.'}),
    el('div',{style:'display:flex;gap:10px;flex-wrap:wrap'},word,el('button',{class:'btn',onclick:()=>{if(word.value.trim())post({add:word.value});}},'Ajouter')),
    el('div',{style:'display:flex;gap:6px;flex-wrap:wrap;margin-top:12px'},v.words.length?v.words.map(w=>el('span',{class:'pill'},w,' ',el('a',{href:'#',onclick:e=>{e.preventDefault();post({remove:w});},'aria-label':`Retirer ${w}`},'✕'))):el('span',{class:'muted',text:'Aucun mot.'}))),
   el('div',{class:'panel'},el('h3',{text:'⚖️ Sanctions automatiques'}),el('p',{class:'muted',text:'Exemples : « 3 exclusion 1h », « 5 exclusion 1j », « 7 expulsion », « 10 ban ».'}),
    el('div',{class:'field'},el('label',{text:'Activées'}),el('label',{class:'switch'},on,el('span',{}))),
    steps.map((x,k)=>el('div',{class:'field'},el('label',{text:`Palier ${k+1}`}),x)),
    el('div',{class:'field'},el('label',{},'Validité des avertissements',el('small',{text:'en jours, 0 = toujours'})),exp),
    el('button',{class:'btn',style:'margin-top:10px',onclick:()=>post({steps:steps.map(x=>x.value).filter(Boolean),expiryDays:Number(exp.value),on:on.checked})},'Enregistrer les paliers')),res);
 };
 api(`/guilds/${id}/automod`).then(render).catch(e=>note(box,false,e.message));
 return box;
}
function faqTab(id){
 const box=el('div',{},el('p',{class:'muted',text:'Chargement…'}));
 const render=v=>{
  const res=el('div');const keys=el('input',{type:'text',maxlength:300,placeholder:'remboursement, paiement',style:'width:100%'});const title=el('input',{type:'text',maxlength:80,placeholder:'Comment obtenir un remboursement ?',style:'width:100%'});const answer=el('textarea',{maxlength:1500});
  const post=async body=>{try{const r=await api(`/guilds/${id}/faq`,{method:'POST',body:JSON.stringify(body)});render(r);}catch(e){note(res,false,e.message);}};
  box.replaceChildren(el('div',{class:'panel'},el('h3',{text:`💡 Réponses automatiques des tickets (${v.items.length}/${v.max})`}),
   el('p',{class:'muted',text:'Quand un nouveau ticket contient ces mots-clés, NexGuard propose la réponse au membre.'}),
   v.items.length?el('table',{},el('thead',{},el('tr',{},['Titre','Mots-clés','Utile',''].map(h=>el('th',{text:h})))),el('tbody',{},v.items.map(f=>el('tr',{},el('td',{text:f.title}),el('td',{class:'muted',text:f.keys.join(', ')}),el('td',{text:`${f.solved}/${f.used}`}),el('td',{},el('button',{class:'btn ghost small',onclick:()=>post({remove:f.id})},'Supprimer')))))):el('p',{class:'muted',text:'Aucune réponse pour l’instant.'})),
   el('div',{class:'panel'},el('h3',{text:'➕ Nouvelle réponse'}),el('div',{class:'field'},el('label',{text:'Mots-clés'}),keys),el('div',{class:'field'},el('label',{text:'Titre'}),title),el('div',{class:'field'},el('label',{text:'Réponse'}),answer),
    el('button',{class:'btn',style:'margin-top:10px',disabled:v.items.length>=v.max,onclick:()=>post({keys:keys.value,title:title.value,answer:answer.value})},'Ajouter')),res);
 };
 api(`/guilds/${id}/faq`).then(render).catch(e=>note(box,false,e.message));
 return box;
}
function leaderboardTab(id){
 const box=el('div',{},el('p',{class:'muted',text:'Chargement…'}));
 const table=(title,rows,unit)=>el('div',{class:'panel'},el('h3',{text:title}),rows.length?el('table',{},el('tbody',{},rows.map(r=>el('tr',{},el('td',{text:['🥇','🥈','🥉'][r.rank-1]||`#${r.rank}`}),el('td',{text:r.name}),el('td',{text:`${Number(r.value).toLocaleString('fr-BE')} ${unit}${r.level!=null?` • niveau ${r.level}`:''}`}))))):el('p',{class:'muted',text:'Personne pour l’instant.'}));
 api(`/guilds/${id}/leaderboard`).then(l=>box.replaceChildren(el('div',{class:'grid2'},table('⭐ Classement XP',l.xp,'XP'),table('🪙 Les plus riches',l.coins,'pièces')))).catch(e=>note(box,false,e.message));
 return box;
}
function backupsTab(id){
 const box=el('div',{},el('p',{class:'muted',text:'Chargement…'}));
 const render=(v,msg)=>{
  const res=el('div');if(msg)note(res,true,msg);const name=el('input',{type:'text',maxlength:60,placeholder:'Nom de la sauvegarde (facultatif)',style:'flex:1;min-width:180px'});
  const create=el('button',{class:'btn'},'💾 Sauvegarder maintenant');
  create.addEventListener('click',async()=>{create.disabled=true;try{const r=await api(`/guilds/${id}/backups`,{method:'POST',body:JSON.stringify({name:name.value})});render(r,r.message);}catch(e){note(res,false,e.message);create.disabled=false;}});
  box.replaceChildren(el('div',{class:'panel'},el('h3',{text:'💾 Sauvegardes des rôles et salons'}),el('p',{class:'muted',text:'Une sauvegarde garde les rôles, les salons et leurs permissions. Pour restaurer ce qui manque : /structure restaurer sur Discord.'}),
   v.items.length?el('table',{},el('tbody',{},v.items.map(b=>el('tr',{},el('td',{text:`${b.number}. ${b.name}${b.auto?' (auto)':''}`}),el('td',{class:'muted',text:`${b.roles} rôles • ${b.channels} salons`}),el('td',{class:'muted',text:fmtDate(b.at)}))))):el('p',{class:'muted',text:'Aucune sauvegarde.'}),
   el('div',{style:'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px'},name,create),res));
 };
 api(`/guilds/${id}/backups`).then(v=>render(v)).catch(e=>note(box,false,e.message));
 return box;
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
  clear();showError(e.message);app.append(el('button',{class:'btn',onclick:route},'Réessayer'));return;
 }
 document.getElementById('who').textContent=me.user.name;
 const lo=document.getElementById('logout');lo.hidden=false;
 lo.onclick=async()=>{await api('/logout',{method:'POST'}).catch(()=>{});location.href='/dashboard/';};
 const m=location.hash.match(/^#\/serveur\/(\d{15,22})$/);
 if(m)await guildView(m[1]);else await serversView(me);
}
window.addEventListener('hashchange',route);
route();
