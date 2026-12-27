import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,parseQuestions,parseLimits,cannotApply,roleProblem,isReviewer,reviewView,publicView,applyModal,refuseModal,questionsModal,limitsModal,panelView,handleApplications,acceptApp,refuseApp,prune,stats,DEFAULT_QUESTIONS,MAX_KEEP} from '../src/applications.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const DAY=864e5;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c)if(b.label)assert.ok(b.label.length<=80,b.label);}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.components.length>=1&&j.components.length<=5);
 for(const r of j.components)for(const t of r.components)assert.ok(t.label.length<=45,t.label);
}

test('V39 : version publiée et annonce tenue',()=>{
 assert.equal(VERSION,'39.0.0');
 const h=HISTORY.find(x=>x.version==='39.0.0');assert.ok(h);assert.equal(HISTORY[0].version,'39.0.0');
 assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='39.0.0'));
 assert.ok(UPCOMING.length>=5);
});

test('V39 : réglages par défaut',()=>{
 const a=settings({});
 assert.equal(a.enabled,false);assert.equal(a.open,true);assert.equal(a.channel,null);assert.equal(a.role,null);
 assert.deepEqual(a.questions,DEFAULT_QUESTIONS);assert.equal(a.cooldownDays,7);assert.equal(a.minDays,0);
 for(const q of DEFAULT_QUESTIONS)assert.ok(q.length<=45,q);
});

test('V39 : questions et délais',()=>{
 assert.deepEqual(parseQuestions({q0:' Ton âge ? ',q1:'',q2:'Pourquoi  nous ?'}).questions,['Ton âge ?','Pourquoi nous ?']);
 assert.ok(parseQuestions({}).error);assert.ok(parseQuestions({q0:'x'.repeat(46)}).error);
 assert.deepEqual(parseLimits({cooldown:'',minDays:''}),{cooldownDays:7,minDays:0});
 assert.deepEqual(parseLimits({cooldown:'0',minDays:'14'}),{cooldownDays:0,minDays:14});
 for(const bad of ['-1','366','2.5','abc'])assert.ok(parseLimits({cooldown:bad}).error,bad);
});

const roles=(...list)=>({cache:new Set(list)});
const mem=(id,over={})=>({id,roles:roles(),joinedTimestamp:Date.now()-30*DAY,...over});
test('V39 : qui peut postuler',()=>{
 const now=Date.now();
 const a={...settings({}),enabled:true,channel:'STAFF'};
 assert.equal(cannotApply(a,mem('U'),now),null);
 assert.match(cannotApply({...a,enabled:false},mem('U'),now),/pas activées/);
 assert.match(cannotApply({...a,open:false},mem('U'),now),/fermées/);
 assert.match(cannotApply({...a,channel:null},mem('U'),now),/salon/);
 assert.match(cannotApply({...a,list:[{id:1,user:'U',status:'pending'}]},mem('U'),now),/en attente/);
 assert.match(cannotApply({...a,role:'R'},mem('U',{roles:roles('R')}),now),/déjà le rôle/);
 assert.match(cannotApply({...a,minDays:7},mem('U',{joinedTimestamp:now-DAY}),now),/au moins \*\*7 jour/);
 assert.equal(cannotApply({...a,minDays:7},mem('U',{joinedTimestamp:now-8*DAY}),now),null);
 const refused={id:2,user:'U',status:'refused',decidedAt:now-2*DAY};
 assert.match(cannotApply({...a,list:[refused]},mem('U'),now),/refusée/);
 assert.equal(cannotApply({...a,list:[{...refused,decidedAt:now-8*DAY}]},mem('U'),now),null);
 assert.equal(cannotApply({...a,cooldownDays:0,list:[refused]},mem('U'),now),null);
 assert.equal(cannotApply({...a,list:[{id:1,user:'AUTRE',status:'pending'}]},mem('U'),now),null);
});

const perms=(admin=false)=>({has:()=>admin});
function guildWith({botTop=10,ownerId='OWNER',botManage=true}={}){
 return {id:'G',ownerId,roles:{everyone:{id:'G'}},members:{me:{permissions:{has:()=>botManage},roles:{highest:{position:botTop}}}}};
}
test('V39 : rôle donné vérifié (hiérarchie, administrateur, intégration)',()=>{
 const g=guildWith();const role={id:'R',position:5,permissions:perms(false)};
 assert.equal(roleProblem(role,g),null);
 assert.match(roleProblem(null,g),/introuvable/);
 assert.match(roleProblem({...role,permissions:perms(true)},g),/Administrateur/);
 assert.match(roleProblem({...role,managed:true},g),/intégration/);
 assert.match(roleProblem({...role,position:10},g),/NexGuard/);
 assert.match(roleProblem(role,guildWith({botManage:false})),/Gérer les rôles/);
 assert.match(roleProblem({id:'G',position:0,permissions:perms()},g),/everyone/);
 assert.match(roleProblem(role,g,{id:'MOD',roles:{highest:{position:3}}}),/ton rôle/);
 assert.equal(roleProblem(role,g,{id:'OWNER',roles:{highest:{position:0}}}),null,'le propriétaire peut tout');
});

test('V39 : qui peut décider',()=>{
 const s={config:{staffRole:'STAFF'}};
 assert.ok(isReviewer({memberPermissions:{has:()=>true},member:{roles:roles()}},s));
 assert.ok(isReviewer({memberPermissions:{has:()=>false},member:{roles:roles('STAFF')}},s));
 assert.ok(isReviewer({memberPermissions:{has:()=>false},member:{roles:['STAFF']}},s));
 assert.ok(!isReviewer({memberPermissions:{has:()=>false},member:{roles:roles('X')}},s));
 assert.ok(!isReviewer({memberPermissions:{has:()=>false},member:{roles:roles('STAFF')}},{config:{}}));
});

test('V39 : messages et fenêtres dans les limites de Discord',()=>{
 const s={config:{staffRole:'S'}};const a=settings(s);
 a.list.push({id:1,user:'U',status:'pending',at:Date.now(),review:{channel:'C',message:'M'}});
 checkMessage(panelView({id:'G'},s));checkMessage(publicView(a,'Serveur'));
 const app={id:7,user:'U',answers:a.questions.map(q=>[q,'r'.repeat(1000)]),status:'pending',at:Date.now()};
 const r=reviewView(app);checkMessage(r);assert.deepEqual(ids(r),['ngapp:acc:7','ngapp:ref:7']);
 assert.deepEqual(r.allowedMentions,{parse:[]});
 const e=json(r.embeds[0]);assert.equal(e.fields.length,5);for(const f of e.fields)assert.ok(f.value.length<=1024&&f.name.length<=256);
 assert.deepEqual(ids(reviewView({...app,status:'accepted',by:'M'})),[],'plus de boutons une fois traitée');
 for(const m of [applyModal(a),refuseModal(12345),questionsModal(a),limitsModal(a)])checkModal(m);
 assert.equal(json(applyModal({...a,questions:['Une seule ?']})).components.length,1);
});

test('V39 : bouton dans /config panneau, sans dépasser 5 rangées',()=>{
 const s=getGuild('G39-view');const v=view({id:'G39-view'},s,'accueil');
 checkMessage(v);assert.ok(ids(v).includes('ngapp:open'));
});

// ---------- Parcours complet ----------
function setup(gid,{staffPublic=false}={}){
 const s=getGuild(gid);s.config={staffRole:'STAFF',logs:'LOGS'};
 const sent={staff:[],logs:[],pub:[],dm:{}};let n=0;
 const mkChannel=(id,bucket)=>({id,permissionsFor:t=>({has:()=>t?.id===gid?(bucket!=='staff'||staffPublic):true}),send:async p=>{const m={id:'M'+(++n),p};sent[bucket].push(m);return m;}});
 const channels={STAFF:mkChannel('STAFF','staff'),LOGS:mkChannel('LOGS','logs'),PUB:mkChannel('PUB','pub')};
 const added=[];const members={U:{id:'U',roles:{cache:new Set(),add:async r=>{added.push(r);}},joinedTimestamp:Date.now()-30*DAY}};
 const role={id:'R',name:'Modérateur',position:5,permissions:perms(false)};
 const guild={id:gid,name:'Serveur test',ownerId:'OWNER',roles:{everyone:{id:gid},cache:new Map([['R',role]])},
  channels:{cache:new Map(Object.entries(channels))},
  members:{me:{permissions:{has:()=>true},roles:{highest:{position:10}}},fetch:async id=>members[id]||Promise.reject(new Error('Unknown Member'))},
  client:{users:{fetch:async id=>({send:async p=>{if(id==='CLOSED')throw new Error('Cannot send');(sent.dm[id]??=[]).push(p.content);}})}}};
 return {s,guild,sent,added,members,channels};
}
function inter(guild,{customId,user='U',admin=false,staff=false,fields={},values,channel,member}={}){
 const out={replies:[],updates:[],modals:[],edits:[]};
 const i={customId,guildId:guild.id,guild,channel,values,user:{id:user,username:'alice',toString:()=>`<@${user}>`},
  member:member||{id:user,roles:{cache:new Set(staff?['STAFF']:[])},joinedTimestamp:Date.now()-30*DAY},
  memberPermissions:{has:()=>admin},fields:{getTextInputValue:k=>fields[k]??''},
  deferred:false,replied:false,
  isMessageComponent:()=>!customId.includes('submit'),isModalSubmit:()=>customId.includes('submit'),isFromMessage:()=>true,
  reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},
  deferReply:async()=>{i.deferred=true;},deferUpdate:async()=>{i.deferred=true;},
  editReply:async p=>{out.edits.push(p);},update:async p=>{i.replied=true;out.updates.push(p);},
  showModal:async m=>{out.modals.push(json(m));}};
 return {i,out};
}

test('V39 : réglage par un administrateur seulement',async()=>{
 const {guild,s}=setup('G39-admin');
 let {i,out}=inter(guild,{customId:'ngapp:toggle'});
 assert.equal(await handleApplications(i),true);assert.match(out.replies[0].content,/Gérer le serveur/);assert.equal(settings(s).enabled,false);
 ({i,out}=inter(guild,{customId:'ngapp:toggle',admin:true}));await handleApplications(i);
 assert.match(out.updates[0].content,/salon du staff/);assert.equal(settings(s).enabled,false,'pas d’activation sans salon');
 ({i,out}=inter(guild,{customId:'ngapp:ch',admin:true,values:['STAFF']}));await handleApplications(i);assert.equal(settings(s).channel,'STAFF');
 ({i,out}=inter(guild,{customId:'ngapp:role',admin:true,values:['R'],member:{id:'OWNER',roles:{highest:{position:0}}}}));await handleApplications(i);assert.equal(settings(s).role,'R');
 ({i,out}=inter(guild,{customId:'ngapp:toggle',admin:true}));await handleApplications(i);assert.equal(settings(s).enabled,true);
 ({i,out}=inter(guild,{customId:'ngapp:qsubmit',admin:true,fields:{q0:'Ton pseudo Roblox ?',q1:'Pourquoi toi ?'}}));await handleApplications(i);
 assert.deepEqual(settings(s).questions,['Ton pseudo Roblox ?','Pourquoi toi ?']);
 ({i,out}=inter(guild,{customId:'ngapp:limsubmit',admin:true,fields:{cooldown:'abc'}}));await handleApplications(i);
 assert.match(out.updates[0].content,/Rien n’a changé/);assert.equal(settings(s).cooldownDays,7);
 const {channels,sent}=setup('G39-admin');
 ({i,out}=inter(guild,{customId:'ngapp:post',admin:true,channel:channels.PUB}));await handleApplications(i);
 assert.equal(sent.pub.length,1);assert.deepEqual(ids(sent.pub[0].p),['ngapp:apply']);
});

test('V39 : salon du staff public signalé',async()=>{
 const {guild}=setup('G39-pub',{staffPublic:true});
 const {i,out}=inter(guild,{customId:'ngapp:ch',admin:true,values:['STAFF']});await handleApplications(i);
 assert.match(out.updates[0].content,/visible par tout le monde/);
});

async function ready(gid,opts){const ctx=setup(gid,opts);const a=settings(ctx.s);a.enabled=true;a.channel='STAFF';a.role='R';a.questions=['Pourquoi toi ?','Tes dispos ?'];return {...ctx,a};}

test('V39 : candidature puis acceptation avec rôle et message privé',async()=>{
 const {guild,a,sent,added}=await ready('G39-acc');
 let {i,out}=inter(guild,{customId:'ngapp:apply'});await handleApplications(i);
 assert.equal(out.modals.length,1);assert.equal(out.modals[0].components.length,2);
 ({i,out}=inter(guild,{customId:'ngapp:submit',fields:{q0:'J’aime aider',q1:'Le soir'}}));await handleApplications(i);
 assert.match(out.edits[0].content,/Candidature envoyée/);assert.equal(sent.staff.length,1);
 const app=a.list[0];assert.equal(app.status,'pending');assert.deepEqual(app.answers,[['Pourquoi toi ?','J’aime aider'],['Tes dispos ?','Le soir']]);
 assert.equal(app.review.channel,'STAFF');assert.equal(sent.logs.length,1);
 // Deuxième envoi : refusé, une seule candidature en attente.
 ({i,out}=inter(guild,{customId:'ngapp:apply'}));await handleApplications(i);assert.equal(out.modals.length,0);assert.match(out.replies[0].content,/en attente/);
 // Un membre sans rôle du staff ne peut pas accepter.
 ({i,out}=inter(guild,{customId:`ngapp:acc:${app.id}`,user:'X'}));await handleApplications(i);assert.match(out.replies[0].content,/Seul le staff/);assert.equal(app.status,'pending');
 // Le staff accepte.
 ({i,out}=inter(guild,{customId:`ngapp:acc:${app.id}`,user:'MOD',staff:true}));await handleApplications(i);
 assert.equal(app.status,'accepted');assert.equal(app.by,'MOD');assert.deepEqual(added,['R']);assert.equal(app.roleGiven,'R');
 assert.equal(app.dm,true);assert.match(sent.dm.U[0],/acceptée/);assert.match(sent.dm.U[0],/Modérateur/);
 assert.deepEqual(ids(out.edits[0]),[],'boutons retirés');assert.match(out.replies[0].content,/acceptée/);
 // Second clic : rien n'est donné deux fois.
 ({i,out}=inter(guild,{customId:`ngapp:acc:${app.id}`,user:'MOD2',admin:true}));await handleApplications(i);
 assert.match(out.replies[0].content,/déjà traitée/);assert.deepEqual(added,['R']);
 assert.deepEqual(stats(a),{pending:0,accepted:1,refused:0});
});

test('V39 : refus avec raison, délai avant de repostuler',async()=>{
 const {guild,a,sent,added}=await ready('G39-ref');
 let {i,out}=inter(guild,{customId:'ngapp:submit',fields:{q0:'a',q1:'b'}});await handleApplications(i);
 const app=a.list[0];
 ({i,out}=inter(guild,{customId:`ngapp:ref:${app.id}`,user:'MOD',staff:true}));await handleApplications(i);
 assert.equal(out.modals[0].customId,`ngapp:refsubmit:${app.id}`);
 ({i,out}=inter(guild,{customId:`ngapp:refsubmit:${app.id}`,user:'MOD',staff:true,fields:{reason:'Pas assez actif'}}));await handleApplications(i);
 assert.equal(app.status,'refused');assert.equal(app.reason,'Pas assez actif');assert.deepEqual(added,[]);
 assert.match(sent.dm.U[0],/pas été retenue/);assert.match(sent.dm.U[0],/Pas assez actif/);assert.match(sent.dm.U[0],/7 jour/);
 assert.deepEqual(ids(out.updates[0]),[]);
 ({i,out}=inter(guild,{customId:'ngapp:apply'}));await handleApplications(i);assert.match(out.replies[0].content,/refusée/);assert.equal(out.modals.length,0);
});

test('V39 : problèmes gérés sans perte (rôle trop haut, membre parti, MP fermés, salon supprimé)',async()=>{
 const {guild,s,a,added}=await ready('G39-err');
 guild.roles.cache.get('R').position=20;
 a.list.push({id:1,user:'U',status:'pending',answers:[],at:Date.now()});
 let r=await acceptApp(guild,s,a.list[0],'MOD');
 assert.equal(r.ok,false);assert.match(r.text,/au-dessus/);assert.equal(a.list[0].status,'pending','reste en attente');assert.deepEqual(added,[]);
 a.list.push({id:2,user:'PARTI',status:'pending',answers:[],at:Date.now()});
 r=await acceptApp(guild,s,a.list[1],'MOD');assert.equal(a.list[1].status,'left');assert.match(r.text,/quitté/);
 a.list.push({id:3,user:'CLOSED',status:'pending',answers:[],at:Date.now()});
 r=await refuseApp(guild,s,a.list[2],'MOD','');assert.equal(a.list[2].dm,false);assert.match(r.text,/préviens-le/);
 assert.match(reviewView(a.list[2]).embeds[0].toJSON().description,/non reçue/);
 // Décision bloquée par un redémarrage : se débloque après 2 minutes.
 const stuck={id:4,user:'U',status:'processing',lockAt:Date.now()-3*60000,answers:[]};
 r=await refuseApp(guild,s,stuck,'MOD','');assert.equal(r.ok,true);
 assert.equal((await refuseApp(guild,s,{id:5,user:'U',status:'processing',lockAt:Date.now()},'MOD','')).ok,false);
 // Salon du staff supprimé : la candidature n'est pas perdue en silence, le membre est prévenu.
 const ctx=await ready('G39-nochan');ctx.guild.channels.cache.delete('STAFF');ctx.guild.channels.fetch=async()=>null;
 const {i,out}=inter(ctx.guild,{customId:'ngapp:submit',fields:{q0:'a',q1:'b'}});await handleApplications(i);
 assert.match(out.edits[0].content,/n’a pas pu être transmise/);assert.equal(ctx.a.list.length,0);assert.ok(ctx.a.lastError);
});

test('V39 : historique limité sans jamais oublier une candidature en attente',()=>{
 const a=settings({});
 for(let k=0;k<MAX_KEEP+20;k++)a.list.push({id:k,user:'U'+k,status:'accepted',decidedAt:k});
 a.list.push({id:'P',user:'W',status:'pending',at:0});
 prune(a);
 assert.equal(a.list.filter(x=>x.status==='accepted').length,MAX_KEEP);
 assert.ok(a.list.some(x=>x.id==='P'));assert.ok(!a.list.some(x=>x.id===0),'les plus anciennes partent');
});
