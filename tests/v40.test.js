import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,parseWhen,parseEventForm,join,leave,isOrganizer,eventView,whoText,createModal,cancelModal,remindModal,panelView,handleEvents,scanEvents,onEventMemberLeave,mentionChunk,prune,upcoming,MAX_OPEN,DEFAULT_REMIND} from '../src/events.js';
import {zonedToUtc} from '../src/scheduled-messages.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const DAY=864e5,TZ='Europe/Paris';
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c)if(b.label)assert.ok(b.label.length<=80,b.label);}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);for(const f of j.fields||[])assert.ok(f.value.length<=1024);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.components.length>=1&&j.components.length<=5);
 for(const r of j.components)for(const t of r.components)assert.ok(t.label.length<=45,t.label);
}

test('V40 : version publiée et annonce tenue',()=>{
 assert.ok(VERSION.startsWith('40.'));const H=HISTORY.find(h=>h.version==='40.0.0');assert.ok(H);
 assert.ok(H.changes.length>=3&&H.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='40.0.0'));assert.ok(UPCOMING.length>=5);
 assert.equal(UPCOMING[0].version,'41.0.0');
});

test('V40 : réglages par défaut',()=>{
 const v=settings({});assert.equal(v.remind,DEFAULT_REMIND);assert.deepEqual(v.list,[]);assert.equal(v.seq,0);
 assert.equal(settings({eventsPlus:{remind:-4}}).remind,DEFAULT_REMIND);
});

test('V40 : lecture des dates (fuseau du serveur)',()=>{
 const now=Date.UTC(2026,11,27,11,0); // 27/12/2026 12:00 à Paris
 assert.equal(parseWhen('31/12 20:30',now,TZ).at,zonedToUtc(2026,12,31,20,30,TZ));
 assert.equal(parseWhen('31/12/2026 20h',now,TZ).at,zonedToUtc(2026,12,31,20,0,TZ));
 assert.equal(parseWhen('1/1/27 à 0h15',now,TZ).at,zonedToUtc(2027,1,1,0,15,TZ));
 assert.equal(parseWhen('demain 18h',now,TZ).at,zonedToUtc(2026,12,28,18,0,TZ));
 assert.equal(parseWhen('Aujourd’hui 21h30',now,TZ).at,zonedToUtc(2026,12,27,21,30,TZ));
 assert.equal(parseWhen('2h',now,TZ).at,now+2*3600e3);
 assert.equal(parseWhen('dans 3j',now,TZ).at,now+3*DAY);
 assert.equal(parseWhen('15/01',now,TZ).at,zonedToUtc(2027,1,15,20,0,TZ),'sans heure : 20:00');
 assert.equal(parseWhen('01/12 10:00',now,TZ).at,zonedToUtc(2027,12,1,10,0,TZ),'date passée sans année : année suivante');
 // Été : décalage horaire différent.
 assert.equal(new Date(parseWhen('14/07/2027 22:00',now,TZ).at).getUTCHours(),20);
 for(const bad of ['','n’importe quoi','31/02 20h','27/12/2026 10h','aujourd’hui 25h','01/01/2029 10h','32/1'])assert.ok(parseWhen(bad,now,TZ).error,bad);
});

test('V40 : fenêtre de création vérifiée',()=>{
 const now=Date.UTC(2026,11,27,11,0);
 const ok=parseEventForm({title:'  Soirée   jeux ',when:'demain 20h',places:'',remind:'',desc:'Venez !'},now,TZ);
 assert.equal(ok.title,'Soirée jeux');assert.equal(ok.max,0);assert.equal(ok.remind,DEFAULT_REMIND);assert.equal(ok.desc,'Venez !');
 assert.equal(parseEventForm({title:'Tournoi',when:'2h',places:'8',remind:'0'},now,TZ).max,8);
 assert.equal(parseEventForm({title:'Tournoi',when:'2h',places:'0',remind:'0'},now,TZ).remind,0);
 for(const f of [{title:'x',when:'2h'},{title:'Tournoi',when:'hier'},{title:'Tournoi',when:'2h',places:'-1'},{title:'Tournoi',when:'2h',places:'1.5'},{title:'Tournoi',when:'2h',places:'9999'},{title:'Tournoi',when:'2h',remind:'abc'},{title:'T'.repeat(101),when:'2h'}])
  assert.ok(parseEventForm(f,now,TZ).error,JSON.stringify(f));
});

test('V40 : inscriptions, liste d’attente et place libérée',()=>{
 const now=Date.now();const ev={id:1,at:now+DAY,max:2,status:'open',going:[],waiting:[]};
 assert.equal(join(ev,'A',now).state,'going');assert.equal(join(ev,'B',now).state,'going');
 assert.deepEqual(join(ev,'C',now),{state:'waiting',rank:1});assert.deepEqual(join(ev,'D',now),{state:'waiting',rank:2});
 assert.equal(join(ev,'A',now).state,'already-going');assert.equal(join(ev,'C',now).state,'already-waiting');
 assert.deepEqual(leave(ev,'A',now),{state:'left',promoted:'C'});
 assert.deepEqual(ev.going,['B','C']);assert.deepEqual(ev.waiting,['D']);
 assert.equal(leave(ev,'D',now).state,'left-waiting');assert.deepEqual(ev.waiting,[]);
 assert.equal(leave(ev,'Z',now).state,'not-registered');
 assert.deepEqual(leave(ev,'B',now),{state:'left',promoted:null});
 // Commencé ou annulé : plus d'inscription.
 assert.ok(join({...ev,at:now-1},'E',now).error);assert.match(join({...ev,status:'cancelled'},'E',now).error,/annulé/);
 // Illimité.
 const big={id:2,at:now+DAY,max:0,status:'open'};for(let k=0;k<50;k++)assert.equal(join(big,'U'+k,now).state,'going');
});

test('V40 : qui peut organiser',()=>{
 const s={config:{staffRole:'STAFF'}};
 assert.ok(isOrganizer({memberPermissions:{has:()=>true},member:{roles:{cache:new Set()}}},s));
 assert.ok(isOrganizer({memberPermissions:{has:()=>false},member:{roles:{cache:new Set(['STAFF'])}}},s));
 assert.ok(!isOrganizer({memberPermissions:{has:()=>false},member:{roles:{cache:new Set(['X'])}}},s));
 assert.ok(!isOrganizer({memberPermissions:{has:()=>false},member:{roles:{cache:new Set(['STAFF'])}}},{config:{}}));
});

test('V40 : messages et fenêtres dans les limites de Discord',()=>{
 const now=Date.now();
 const ev={id:3,title:'T'.repeat(100),desc:'d'.repeat(1000),at:now+DAY,max:500,remind:60,by:'ORG',status:'open',going:Array.from({length:500},(_,k)=>String(10**17+k)),waiting:Array.from({length:200},(_,k)=>String(2*10**17+k)),channel:'C',message:'M'};
 const v=eventView(ev,now);checkMessage(v);assert.deepEqual(ids(v),['ngevt:join:3','ngevt:leave:3','ngevt:who:3','ngevt:cancel:3']);
 assert.deepEqual(v.allowedMentions,{parse:[]});assert.ok(whoText(ev).length<=2000);
 const closed=json(eventView({...ev,status:'started'},now).components[0]).components;assert.ok(closed[0].disabled&&closed[1].disabled&&!closed[2].disabled);
 const s={config:{}};const sv=settings(s);for(let k=0;k<MAX_OPEN;k++)sv.list.push({...ev,id:k+10});
 checkMessage(panelView({id:'G'},s,'',now));
 for(const m of [createModal(sv),cancelModal(123456),remindModal(sv)])checkModal(m);
 const m=mentionChunk(ev.going,'📣 X ');assert.ok(m.content.length<=1900);assert.ok(m.users.length<=100);assert.equal(m.rest,500-m.users.length);
});

test('V40 : bouton dans /config panneau, sans dépasser 5 rangées',()=>{
 const s=getGuild('G40-view');const v=view({id:'G40-view'},s,'accueil');
 checkMessage(v);assert.ok(ids(v).includes('ngevt:open'));assert.ok(ids(v).includes('ngapp:open'),'candidatures toujours là');
});

// ---------- Parcours complet ----------
function setup(gid){
 const s=getGuild(gid);s.config={staffRole:'STAFF',logs:'LOGS'};
 const sent={pub:[],logs:[],dm:{}};let n=0;const edits=[];
 const msgs=new Map();
 const mk=(id,bucket)=>({id,permissionsFor:()=>({has:()=>true}),send:async p=>{const m={id:'M'+(++n),p,edit:async q=>{edits.push(q);}};msgs.set(m.id,m);sent[bucket].push(m);return m;},messages:{fetch:async mid=>msgs.get(mid)||Promise.reject(new Error('Unknown Message'))}});
 const channels={PUB:mk('PUB','pub'),LOGS:mk('LOGS','logs')};
 const guild={id:gid,name:'Serveur test',channels:{cache:new Map(Object.entries(channels))},members:{me:{permissions:{has:()=>true}}},
  client:{users:{fetch:async id=>({send:async p=>{if(id==='CLOSED')throw new Error('Cannot send');(sent.dm[id]??=[]).push(p.content);}})}}};
 const client={guilds:{cache:new Map([[gid,guild]])}};
 return {s,guild,sent,edits,channels,client};
}
function inter(guild,{customId,user='U',admin=false,staff=false,fields={},channel}={}){
 const out={replies:[],updates:[],modals:[]};
 const i={customId,guildId:guild.id,guild,channel,user:{id:user,toString:()=>`<@${user}>`},
  member:{id:user,roles:{cache:new Set(staff?['STAFF']:[])}},memberPermissions:{has:()=>admin},fields:{getTextInputValue:k=>fields[k]??''},
  deferred:false,replied:false,
  isMessageComponent:()=>!customId.includes('submit'),isModalSubmit:()=>customId.includes('submit'),isFromMessage:()=>true,
  reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},
  update:async p=>{i.replied=true;out.updates.push(p);},showModal:async m=>{out.modals.push(json(m));}};
 return {i,out};
}

test('V40 : création réservée au staff, publication dans le salon',async()=>{
 const {guild,s,sent,channels}=setup('G40-new');
 let {i,out}=inter(guild,{customId:'ngevt:new'});
 assert.equal(await handleEvents(i),true);assert.match(out.replies[0].content,/Seul le staff/);assert.equal(out.modals.length,0);
 ({i,out}=inter(guild,{customId:'ngevt:new',staff:true}));await handleEvents(i);assert.equal(out.modals[0].customId,'ngevt:newsubmit');
 ({i,out}=inter(guild,{customId:'ngevt:newsubmit',staff:true,channel:channels.PUB,fields:{title:'Tournoi',when:'hier',places:'2'}}));await handleEvents(i);
 assert.match(out.updates[0].content,/Rien n’a été créé/);assert.equal(settings(s).list.length,0);
 ({i,out}=inter(guild,{customId:'ngevt:newsubmit',staff:true,channel:channels.PUB,fields:{title:'Tournoi',when:'3j',places:'2',remind:'30',desc:'Venez !'}}));await handleEvents(i);
 assert.match(out.updates[0].content,/publié/);assert.equal(sent.pub.length,1);assert.equal(sent.logs.length,1);
 const ev=settings(s).list[0];assert.equal(ev.max,2);assert.equal(ev.remind,30);assert.equal(ev.message,sent.pub[0].id);assert.equal(ev.channel,'PUB');
 assert.deepEqual(ids(sent.pub[0].p),[`ngevt:join:${ev.id}`,`ngevt:leave:${ev.id}`,`ngevt:who:${ev.id}`,`ngevt:cancel:${ev.id}`]);
 ({i,out}=inter(guild,{customId:'ngevt:defsubmit',admin:true,fields:{remind:'abc'}}));await handleEvents(i);assert.match(out.updates[0].content,/Rien n’a changé/);
 ({i,out}=inter(guild,{customId:'ngevt:defsubmit',admin:true,fields:{remind:'120'}}));await handleEvents(i);assert.equal(settings(s).remind,120);
});

async function withEvent(gid,{max=2,remind=30,at=Date.now()+3*DAY}={}){
 const ctx=setup(gid);const v=settings(ctx.s);
 const ev={id:++v.seq,title:'Soirée',desc:'',at,max,remind,channel:'PUB',message:null,by:'ORG',going:[],waiting:[],status:'open',reminded:false};
 const m=await ctx.channels.PUB.send(eventView(ev));ev.message=m.id;v.list.push(ev);
 return {...ctx,v,ev};
}

test('V40 : boutons des membres, liste d’attente et place donnée au suivant',async()=>{
 const {guild,ev,sent,channels}=await withEvent('G40-join');
 for(const u of ['A','B','C']){const {i}=inter(guild,{customId:`ngevt:join:${ev.id}`,user:u,channel:channels.PUB});await handleEvents(i);}
 assert.deepEqual(ev.going,['A','B']);assert.deepEqual(ev.waiting,['C']);
 let {i,out}=inter(guild,{customId:`ngevt:join:${ev.id}`,user:'A'});await handleEvents(i);assert.match(out.replies[0].content,/déjà inscrit/);assert.equal(out.updates.length,0);
 ({i,out}=inter(guild,{customId:`ngevt:who:${ev.id}`,user:'Z'}));await handleEvents(i);assert.match(out.replies[0].content,/Liste d’attente \(1\)/);
 ({i,out}=inter(guild,{customId:`ngevt:leave:${ev.id}`,user:'A',channel:channels.PUB}));await handleEvents(i);
 assert.deepEqual(ev.going,['B','C']);assert.match(sent.dm.C[0],/place s’est libérée/);assert.equal(out.updates.length,1);
 // Un membre ne peut pas annuler.
 ({i,out}=inter(guild,{customId:`ngevt:cancel:${ev.id}`,user:'B'}));await handleEvents(i);assert.match(out.replies[0].content,/Seul le staff/);assert.equal(ev.status,'open');
 // Départ du serveur : place libérée.
 await onEventMemberLeave({id:'B',guild});assert.deepEqual(ev.going,['C']);
});

test('V40 : rappel une seule fois, puis annonce du début avec les inscrits',async()=>{
 const now=Date.now();
 const {guild,ev,sent,edits,client}=await withEvent('G40-scan',{max:0,remind:30,at:now+20*60e3});
 ev.going=['A','CLOSED'];
 assert.equal(await scanEvents(client,now),1);assert.ok(ev.reminded);
 assert.match(sent.dm.A[0],/Rappel/);
 const fallback=sent.pub.at(-1);assert.match(fallback.p.content,/<@CLOSED>/);assert.deepEqual(fallback.p.allowedMentions,{users:['CLOSED']});
 const before=sent.pub.length;
 assert.equal(await scanEvents(client,now+60e3),0,'pas deux rappels');assert.equal(sent.dm.A.length,1);
 await scanEvents(client,now+21*60e3);
 assert.equal(ev.status,'started');assert.equal(sent.pub.length,before+1);
 const start=sent.pub.at(-1).p;assert.match(start.content,/commence maintenant/);assert.deepEqual(start.allowedMentions.users,['A','CLOSED']);
 assert.ok(edits.length>=1,'message de l’événement mis à jour');
 assert.equal(await scanEvents(client,now+22*60e3),0,'pas deux annonces');
 // Gardé 30 jours puis oublié.
 await scanEvents(client,now+31*DAY);assert.equal(settings(getGuild('G40-scan')).list.length,0);
});

test('V40 : bot hors ligne longtemps : pas de mention en retard, pas de rappel après le début',async()=>{
 const now=Date.now();
 const {ev,sent,client}=await withEvent('G40-late',{remind:30,at:now-7*3600e3});
 ev.going=['A'];const before=sent.pub.length;
 await scanEvents(client,now);
 assert.equal(ev.status,'started');assert.equal(sent.pub.length,before);assert.equal(sent.dm.A,undefined);
});

test('V40 : annulation par le staff, inscrits prévenus',async()=>{
 const {guild,s,ev,sent}=await withEvent('G40-cancel');
 ev.going=['A'];ev.waiting=['B'];
 let {i,out}=inter(guild,{customId:`ngevt:cancel:${ev.id}`,staff:true});await handleEvents(i);
 assert.equal(out.modals[0].customId,`ngevt:cancelsubmit:${ev.id}`);
 ({i,out}=inter(guild,{customId:`ngevt:cancelsubmit:${ev.id}`,staff:true,fields:{reason:'Serveur en maintenance'}}));await handleEvents(i);
 assert.equal(ev.status,'cancelled');assert.equal(ev.reason,'Serveur en maintenance');
 assert.match(sent.dm.A[0],/annulé/);assert.match(sent.dm.B[0],/maintenance/);assert.match(out.replies[0].content,/2 personne/);
 assert.ok(sent.logs.length>=1);
 ({i,out}=inter(guild,{customId:`ngevt:join:${ev.id}`,user:'C'}));await handleEvents(i);assert.match(out.replies[0].content,/annulé/);
 ({i,out}=inter(guild,{customId:`ngevt:cancelsubmit:${ev.id}`,staff:true}));await handleEvents(i);assert.match(out.replies[0].content,/déjà terminé ou annulé/);
 assert.equal(upcoming(settings(s)).length,0);
});

test('V40 : nettoyage sans perdre les événements à venir',()=>{
 const now=Date.now();const v={list:[{status:'open',at:now-100*DAY},{status:'started',at:now-40*DAY,endedAt:now-40*DAY},{status:'cancelled',at:now+DAY,endedAt:now-DAY}]};
 prune(v,now);assert.equal(v.list.length,2);assert.ok(v.list.some(e=>e.status==='open'));
});
