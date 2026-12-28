import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,cleanText,cannotSuggest,vote,setStatus,topOpen,counts,prune,parseCooldown,ideaView,publicView,panelView,newModal,statusModal,cooldownModal,createIdea,handleSuggestionsPlus,MAX_KEEP,TEXT_MAX} from '../src/suggestions-plus.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c){if(b.label){assert.ok(b.label.length>=1);assert.ok(b.label.length<=80,b.label);}}}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);
  for(const f of j.fields||[]){assert.ok(f.name.length<=256);assert.ok(f.value.length<=1024&&f.value.length>0);}assert.ok((j.fields||[]).length<=25);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.customId.startsWith('ngidea:'));
 for(const r of j.components){for(const c of r.components){assert.ok(c.label.length<=45,c.label);}}
}

test('V42 : version publiée et annonce tenue',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=42);
 const h=HISTORY.find(x=>x.version==='42.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='42.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V42 : réglages par défaut et données abîmées réparées',()=>{
 const v=settings({});assert.equal(v.enabled,false);assert.equal(v.channel,null);assert.equal(v.cooldown,5);assert.equal(v.threads,false);
 assert.equal(isActive({}),false);assert.equal(isActive({suggestionsPlus:{enabled:true}}),false,'sans salon : inactif');
 assert.equal(isActive({suggestionsPlus:{enabled:true,channel:'C'}}),true);
 const s={suggestionsPlus:{list:[{id:9,status:'bizarre'},null,'x'],cooldown:-3}};const w=settings(s);
 assert.equal(w.list.length,1);assert.equal(w.list[0].status,'pending');assert.deepEqual(w.list[0].up,[]);assert.equal(w.seq,9);assert.equal(w.cooldown,5);
 assert.deepEqual(settings({suggestionsPlus:[1]}).list,[]);
});

test('V42 : texte, délai et anti-abus',()=>{
 assert.ok(cleanText('court').error);assert.ok(cleanText('x'.repeat(TEXT_MAX+1)).error);
 assert.equal(cleanText('  Un   salon\n\n\n\npour les   créations  ').text,'Un salon\n\npour les créations');
 const now=Date.now();const v=settings({});
 assert.match(cannotSuggest(v,'A',now),/pas activées/);v.enabled=true;
 assert.match(cannotSuggest(v,'A',now),/Aucun salon/);v.channel='C';
 assert.equal(cannotSuggest(v,'A',now),null);
 v.last.A=now-60e3;assert.match(cannotSuggest(v,'A',now),/Tu pourras/);assert.equal(cannotSuggest(v,'B',now),null);
 assert.equal(cannotSuggest(v,'A',now+5*60e3),null,'après 5 minutes');
 v.cooldown=0;assert.equal(cannotSuggest(v,'A',now),null);
 assert.deepEqual(parseCooldown('30'),{cooldown:30});assert.deepEqual(parseCooldown(''),{cooldown:5});
 for(const bad of ['-1','1441','2.5','abc'])assert.ok(parseCooldown(bad).error,bad);
});

test('V42 : votes (un par membre, changer d’avis, retirer, fermés une fois décidée)',()=>{
 const x={id:1,status:'pending',up:[],down:[]};
 assert.ok(vote(x,'A','up').ok);assert.deepEqual([x.up,x.down],[['A'],[]]);
 vote(x,'A','up');assert.deepEqual(x.up,[],'recliquer retire');
 vote(x,'A','up');vote(x,'A','down');assert.deepEqual([x.up,x.down],[[],['A']],'changer d’avis');
 vote(x,'B','up');vote(x,'C','up');assert.equal(x.up.length,2);
 assert.ok(setStatus(x,'accepted','MOD','Bonne idée').ok);assert.equal(x.reason,'Bonne idée');
 const r=vote(x,'D','up');assert.equal(r.ok,false);assert.match(r.text,/fermés/);assert.equal(x.up.length,2);
 assert.ok(setStatus(x,'progress','MOD').ok,'le staff peut changer d’avis');assert.equal(x.reason,null);assert.ok(vote(x,'D','up').ok,'votes rouverts');
 assert.equal(setStatus(x,'progress','MOD').ok,false,'même statut sans réponse : rien');
 assert.equal(setStatus(x,'nimporte','MOD').ok,false);
});

test('V42 : classement des idées ouvertes, compteurs et nettoyage',()=>{
 const v=settings({});
 v.list.push({id:1,status:'pending',up:['a'],down:[]},{id:2,status:'progress',up:['a','b','c'],down:['d']},{id:3,status:'accepted',up:['a','b','c','d','e'],down:[]},{id:4,status:'pending',up:['a','b'],down:[]});
 assert.deepEqual(topOpen(v).map(x=>x.id),[2,4,1],'les idées acceptées ne sont pas listées');
 assert.deepEqual(counts(v),{pending:2,progress:1,accepted:1,refused:0});
 const big=settings({});for(let k=1;k<=MAX_KEEP+10;k++)big.list.push({id:k,status:k<=20?'refused':'pending',up:[],down:[],decidedAt:k});
 prune(big);assert.equal(big.list.length,MAX_KEEP);assert.ok(big.list.every(x=>x.id>10),'les plus anciennes traitées partent');
 assert.ok(big.list.filter(x=>x.status==='pending').length===MAX_KEEP+10-20,'aucune idée en attente supprimée');
});

test('V42 : messages et fenêtres dans les limites de Discord',()=>{
 const x={id:12345,user:'U',text:'x'.repeat(TEXT_MAX),status:'refused',up:Array.from({length:300},(_,k)=>'u'+k),down:['d'],by:'MOD',decidedAt:Date.now(),reason:'r'.repeat(500),at:Date.now()};
 const p=ideaView(x);checkMessage(p);
 assert.deepEqual(ids(p),['ngidea:up:12345','ngidea:down:12345','ngidea:acc:12345','ngidea:prog:12345','ngidea:ref:12345','ngidea:wait:12345']);
 const rows=p.components.map(json);assert.ok(rows[0].components.every(b=>b.disabled),'votes fermés si refusée');
 assert.equal(rows[1].components.find(b=>b.customId.includes(':ref:')).disabled,true,'statut actuel grisé');
 const fresh=ideaView({id:1,user:'U',text:'Une idée claire',status:'pending',up:[],down:[]});checkMessage(fresh);
 assert.equal(json(fresh.components[0]).components[0].label,'0');assert.ok(!json(fresh.components[0]).components[0].disabled);
 assert.ok(!json(fresh.embeds[0]).fields.some(f=>/Réponse du staff/.test(f.name)),'pas de réponse du staff vide');
 checkMessage(publicView(settings({}),'Serveur'));assert.deepEqual(ids(publicView(settings({}))),['ngidea:new']);
 for(const m of [newModal(),statusModal(99999,'progress'),statusModal(1,'refused'),cooldownModal(settings({}))])checkModal(m);
 const s={config:{staffRole:'STAFF'}};const v=settings(s);v.enabled=true;v.channel='C';
 for(let k=1;k<=50;k++)v.list.push({id:k,user:'U',text:'Idée '.repeat(100),status:'pending',up:['a'],down:[],msg:{channel:'C',message:'M'+k}});
 v.lastError='e'.repeat(200);
 const panel=panelView({id:'G'},s,'✅ ok');checkMessage(panel);
 assert.deepEqual(ids(panel),['ngidea:ch','ngidea:toggle','ngidea:thread','ngidea:cd','ngidea:post','ngcfg:page:accueil']);
 const cfg=view({id:'G42-view'},getGuild('G42-view'),'accueil');checkMessage(cfg);
 for(const k of ['ngidea:open','ngtrole:open','ngevt:open','ngapp:open','ngsched:open','ngstar:open'])assert.ok(ids(cfg).includes(k),k);
});

// ---------- Parcours complet ----------
function setup(gid,{perms=true,sendFails=false}={}){
 const s=getGuild(gid);s.config={logs:'LOGS',staffRole:'STAFF'};delete s.suggestionsPlus;
 const logs=[],dms={},posted=[],threads=[];
 const mkMsg=p=>{const m={id:'MSG'+(posted.length+1),url:`https://discord.com/channels/${gid}/IDEAS/MSG${posted.length+1}`,payload:p,
  edit:async q=>{m.payload=q;return m;},startThread:async o=>{threads.push(o);return {id:'TH'+threads.length};}};posted.push(m);return m;};
 const ideas={id:'IDEAS',send:async p=>{if(sendFails)throw new Error('Missing Access');return mkMsg(p);},permissionsFor:()=>({has:()=>perms}),
  messages:{fetch:async id=>posted.find(m=>m.id===id)||null}};
 const other={id:'OTHER',send:async p=>{posted.push({payload:p,other:true});return {id:'X'};},permissionsFor:()=>({has:()=>true})};
 const guild={id:gid,name:'Serveur test',members:{me:{id:'BOT'}},
  channels:{cache:new Map([['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}],['IDEAS',ideas],['OTHER',other]])},
  client:{users:{fetch:async id=>({send:async p=>{if(id==='CLOSED')throw new Error('Cannot send');(dms[id]??=[]).push(p.content);}})}}};
 return {s,guild,logs,dms,posted,threads};
}
function inter(guild,{customId,user='A',perms=false,staff=false,values=[],fields={},command=null,sub=null,texte=null,fromMessage=null,channel=null}={}){
 const out={replies:[],updates:[],modals:[],edits:[]};
 const i={customId,values,guildId:guild.id,guild,channel:channel||guild.channels.cache.get('OTHER'),commandName:command,
  user:{id:user,username:'user'+user,toString:()=>`<@${user}>`},member:{roles:{cache:new Set(staff?['STAFF']:[])}},
  memberPermissions:{has:()=>perms},deferred:false,replied:false,message:fromMessage,
  isChatInputCommand:()=>!!command,isMessageComponent:()=>!!customId&&!fields.__modal,isModalSubmit:()=>!!fields.__modal,isFromMessage:()=>!!fromMessage,
  options:{getSubcommand:()=>sub,getString:k=>k==='texte'?texte:null},
  fields:{getTextInputValue:k=>fields[k]??''},
  deferReply:async()=>{i.deferred=true;},editReply:async p=>{out.edits.push(p);},
  showModal:async m=>{out.modals.push(json(m));},
  reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);if(fromMessage)fromMessage.payload=p;}};
 return {i,out};
}
const modal=(fields)=>({...fields,__modal:true});

test('V42 : réglages par le staff (salon, activation, fils, délai, bouton public)',async()=>{
 const {guild,s,logs,posted}=setup('G42-cfg');
 let {i,out}=inter(guild,{customId:'ngidea:open'});await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/Gérer le serveur/);
 ({i,out}=inter(guild,{customId:'ngidea:toggle',perms:true}));await handleSuggestionsPlus(i);assert.match(out.updates[0].content,/Choisis d’abord/);assert.equal(settings(s).enabled,false);
 ({i,out}=inter(guild,{customId:'ngidea:ch',perms:true,values:['IDEAS']}));await handleSuggestionsPlus(i);assert.match(out.updates[0].content,/seront publiées dans <#IDEAS>/);
 ({i,out}=inter(guild,{customId:'ngidea:toggle',perms:true}));await handleSuggestionsPlus(i);assert.equal(settings(s).enabled,true);assert.ok(isActive(s));
 ({i,out}=inter(guild,{customId:'ngidea:thread',perms:true}));await handleSuggestionsPlus(i);assert.equal(settings(s).threads,true);
 ({i,out}=inter(guild,{customId:'ngidea:cd',perms:true}));await handleSuggestionsPlus(i);assert.equal(out.modals[0].customId,'ngidea:cdsubmit');
 ({i,out}=inter(guild,{customId:'ngidea:cdsubmit',perms:true,fields:modal({cooldown:'abc'})}));await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/Rien n’a changé/);
 ({i,out}=inter(guild,{customId:'ngidea:cdsubmit',perms:true,fields:modal({cooldown:'0'})}));await handleSuggestionsPlus(i);assert.equal(settings(s).cooldown,0);
 ({i,out}=inter(guild,{customId:'ngidea:post',perms:true}));await handleSuggestionsPlus(i);assert.match(out.updates[0].content,/publié dans <#OTHER>/);
 assert.deepEqual(ids(posted.find(m=>m.other).payload),['ngidea:new']);
 assert.ok(logs.some(l=>/activé Suggestions\+/.test(l)));
});

test('V42 : salon sans permissions refusé',async()=>{
 const {guild,s}=setup('G42-perm',{perms:false});
 const {i,out}=inter(guild,{customId:'ngidea:ch',perms:true,values:['IDEAS']});await handleSuggestionsPlus(i);
 assert.match(out.updates[0].content,/il manque à NexGuard/);assert.equal(settings(s).channel,null);
});

test('V42 : proposer, voter, statut par le staff, auteur prévenu en privé',async()=>{
 const {guild,s,logs,dms,posted,threads}=setup('G42-flow');const v=settings(s);v.enabled=true;v.channel='IDEAS';v.threads=true;
 let {i,out}=inter(guild,{customId:'ngidea:new'});await handleSuggestionsPlus(i);assert.equal(out.modals[0].customId,'ngidea:submit');
 ({i,out}=inter(guild,{customId:'ngidea:submit',fields:modal({text:'court'})}));await handleSuggestionsPlus(i);assert.match(out.edits[0].content,/trop courte/);assert.equal(v.list.length,0);
 ({i,out}=inter(guild,{customId:'ngidea:submit',fields:modal({text:'Ajouter un salon pour partager nos créations'})}));await handleSuggestionsPlus(i);
 assert.match(out.edits[0].content,/Suggestion n°1 publiée/);assert.equal(v.list.length,1);
 const msg=posted[0];assert.deepEqual(ids(msg.payload).slice(0,2),['ngidea:up:1','ngidea:down:1']);
 assert.equal(threads.length,1,'fil ouvert');assert.ok(threads[0].name.length<=100);assert.equal(v.list[0].thread,'TH1');assert.equal(v.list[0].msg.message,'MSG1');
 // Délai : une deuxième idée trop vite est refusée.
 ({i,out}=inter(guild,{customId:'ngidea:new'}));await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/Tu pourras/);
 // Votes.
 ({i,out}=inter(guild,{customId:'ngidea:up:1',user:'B',fromMessage:msg}));await handleSuggestionsPlus(i);
 ({i,out}=inter(guild,{customId:'ngidea:up:1',user:'C',fromMessage:msg}));await handleSuggestionsPlus(i);
 ({i,out}=inter(guild,{customId:'ngidea:down:1',user:'D',fromMessage:msg}));await handleSuggestionsPlus(i);
 assert.equal(json(msg.payload.components[0]).components[0].label,'2');assert.equal(json(msg.payload.components[0]).components[1].label,'1');
 assert.match(json(msg.payload.embeds[0]).fields[2].value,/67 % pour/);
 // Un membre ne peut pas donner de statut.
 ({i,out}=inter(guild,{customId:'ngidea:acc:1',user:'B',fromMessage:msg}));await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/Seul le staff/);assert.equal(out.modals.length,0);
 // Le staff (rôle du staff) accepte avec une réponse.
 ({i,out}=inter(guild,{customId:'ngidea:acc:1',user:'MOD',staff:true,fromMessage:msg}));await handleSuggestionsPlus(i);assert.equal(out.modals[0].customId,'ngidea:st:1:accepted');
 ({i,out}=inter(guild,{customId:'ngidea:st:1:accepted',user:'MOD',staff:true,fromMessage:msg,fields:modal({reason:'Salon créé ce soir !'})}));await handleSuggestionsPlus(i);
 assert.equal(v.list[0].status,'accepted');assert.match(out.replies[0].content,/Acceptée/);assert.match(out.replies[0].content,/prévenu en privé/);
 assert.match(dms.A[0],/acceptée/);assert.match(dms.A[0],/Salon créé ce soir/);
 assert.ok(json(msg.payload.components[0]).components.every(b=>b.disabled),'votes fermés sur le message');
 assert.ok(logs.some(l=>/Acceptée/.test(l)));assert.ok(logs.some(l=>/Nouvelle suggestion n°1/.test(l)));
 ({i,out}=inter(guild,{customId:'ngidea:up:1',user:'E',fromMessage:msg}));await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/fermés/);assert.equal(v.list[0].up.length,2);
 // Suggestion inconnue.
 ({i,out}=inter(guild,{customId:'ngidea:up:999',user:'E'}));await handleSuggestionsPlus(i);assert.match(out.replies[0].content,/introuvable/);
});

test('V42 : auteur avec MP fermés, échec d’envoi sans idée fantôme',async()=>{
 const ok=setup('G42-closed');const v=settings(ok.s);v.enabled=true;v.channel='IDEAS';v.cooldown=0;
 const r=await createIdea(ok.guild,ok.s,{id:'CLOSED',username:'c'},'Une idée assez longue');assert.ok(r.ok);
 const {i,out}=inter(ok.guild,{customId:'ngidea:st:1:refused',user:'MOD',perms:true,fields:modal({reason:''})});await handleSuggestionsPlus(i);
 assert.match(out.replies[0].content,/messages privés fermés/);assert.equal(v.list[0].status,'refused');
 assert.equal(ok.posted[0].payload.embeds.length,1);assert.match(json(ok.posted[0].payload.embeds[0]).fields[1].value,/Refusée/,'message mis à jour même sans clic dessus');
 const bad=setup('G42-fail',{sendFails:true});const w=settings(bad.s);w.enabled=true;w.channel='IDEAS';
 const r2=await createIdea(bad.guild,bad.s,{id:'A',username:'a'},'Une idée assez longue');
 assert.equal(r2.ok,false);assert.equal(w.list.length,0);assert.equal(w.last.A,undefined,'le délai ne pénalise pas un échec');assert.match(w.lastError,/envoi impossible/);
});

test('V42 : /suggestion, /communaute suggestion et l’ancien panel vont dans le salon dédié seulement si actif',async()=>{
 const {guild,s,posted}=setup('G42-cmd');
 let {i,out}=inter(guild,{command:'suggestion',texte:'Organiser un tournoi chaque mois'});
 assert.equal(await handleSuggestionsPlus(i),false,'inactif : ancienne commande inchangée');
 const v=settings(s);v.enabled=true;v.channel='IDEAS';v.cooldown=0;
 ({i,out}=inter(guild,{command:'suggestion',texte:'Organiser un tournoi chaque mois'}));assert.equal(await handleSuggestionsPlus(i),true);assert.match(out.edits[0].content,/n°1 publiée\*\* dans <#IDEAS>/);
 ({i,out}=inter(guild,{command:'communaute',sub:'idee',texte:'Un salon pour les memes du serveur'}));assert.equal(await handleSuggestionsPlus(i),true);
 ({i,out}=inter(guild,{command:'communaute',sub:'sondage'}));assert.equal(await handleSuggestionsPlus(i),false,'autres sous-commandes non touchées');
 ({i,out}=inter(guild,{command:'ban'}));assert.equal(await handleSuggestionsPlus(i),false);
 ({i,out}=inter(guild,{customId:'ngsuggest:submit',fields:modal({idea:'Ajouter des rôles de couleur'})}));assert.equal(await handleSuggestionsPlus(i),true);
 assert.equal(v.list.length,3);assert.equal(posted.filter(m=>!m.other).length,3);
 assert.equal(await handleSuggestionsPlus({guildId:guild.id,customId:'ngsuggest:open',isChatInputCommand:()=>false,isModalSubmit:()=>false}),false,'bouton de l’ancien panel : géré ailleurs');
 assert.equal(await handleSuggestionsPlus({guildId:guild.id,customId:'ngtrole:open',isChatInputCommand:()=>false,isModalSubmit:()=>false}),false);
});
