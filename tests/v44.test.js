import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,activeCount,cleanText,cleanTitle,parseDelay,delayText,fill,stickyPayload,missingPerms,planWait,schedule,repost,
 onStickyMessage,onStickyDelete,panelView,pickChannelView,stickyView,editModal,delayModal,handleStickies,_setScheduler,_resetState,_state,
 MAX_STICKIES,TEXT_MAX,TITLE_MAX,DEFAULT_DELAY,MIN_DELAY,MAX_DELAY,MIN_WAIT} from '../src/sticky-messages.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label){assert.ok(b.label.length<=80,b.label);}
   if(b.options){assert.ok(b.options.length<=25);for(const o of b.options){assert.ok(o.label.length<=100&&o.label.length>0);if(o.description)assert.ok(o.description.length<=100);}}
   if(b.placeholder)assert.ok(b.placeholder.length<=150,b.placeholder);}}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.customId.startsWith('ngpin:'));assert.ok(j.customId.length<=100);
 for(const r of j.components)for(const c of r.components){assert.ok(c.label.length<=45,c.label);if(c.value)assert.ok(c.value.length<=c.maxLength);}
}
const sticky=(o={})=>({id:1,channel:'C1',title:'Règles',text:'Soyez polis dans {salon} sur {serveur} 🙏',style:'embed',on:true,delay:DEFAULT_DELAY,reposts:0,msgId:null,...o});

// Minuteurs imités : rien ne part tout seul, on les déclenche à la main.
let timers=[];
_setScheduler((fn,ms)=>{const t={fn,ms};timers.push(t);return t;});
const flush=async()=>{const t=timers;timers=[];for(const x of t)await x.fn();await new Promise(r=>setImmediate(r));};

test('V44 : version publiée et feuille de route',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=44);
 const h=HISTORY.find(x=>x.version==='44.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='44.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V44 : réglages par défaut et données abîmées réparées',()=>{
 const v=settings({});assert.deepEqual(v.list,[]);assert.equal(activeCount({}),0);
 const s={stickies:{list:[null,{channel:'C1',text:'  '},{channel:'',text:'x'},{id:4,channel:'C2',text:'ok',style:'??',delay:2,on:'oui',msgId:5},{channel:'C2',text:'doublon'},{channel:'C3',text:'t'.repeat(TEXT_MAX+50),title:'x'.repeat(200)}]}};
 const w=settings(s);assert.equal(w.list.length,2,'un seul message par salon, textes vides retirés');
 assert.deepEqual([w.list[0].style,w.list[0].delay,w.list[0].on,w.list[0].msgId],['embed',DEFAULT_DELAY,true,null]);
 assert.equal(w.list[1].id,5,'identifiant donné à ceux qui n’en ont pas');assert.equal(w.list[1].text.length,TEXT_MAX);assert.equal(w.list[1].title.length,TITLE_MAX);
 assert.equal(activeCount(s),2);w.list[0].on=false;assert.equal(activeCount(s),1);
 assert.deepEqual(settings({stickies:[1]}).list,[]);
});

test('V44 : saisie du staff (texte, titre, délai)',()=>{
 assert.ok(cleanText('  ').error);assert.ok(cleanText('x'.repeat(TEXT_MAX+1)).error);assert.equal(cleanText(' a\n\n\n\n\nb ').text,'a\n\n\nb');
 assert.deepEqual(cleanTitle('  Règles   du salon '),{title:'Règles du salon'});assert.ok(cleanTitle('x'.repeat(TITLE_MAX+1)).error);assert.deepEqual(cleanTitle(''),{title:''});
 assert.deepEqual(parseDelay(''),{delay:DEFAULT_DELAY});assert.deepEqual(parseDelay('30'),{delay:30});assert.deepEqual(parseDelay('30s'),{delay:30});
 assert.deepEqual(parseDelay('2min'),{delay:120});assert.deepEqual(parseDelay('10 m'),{delay:600});
 for(const bad of ['4','601','11min','abc','1.5','-5'])assert.ok(parseDelay(bad).error,bad);
 assert.equal(delayText(15),'15 s');assert.equal(delayText(120),'2 min');assert.equal(delayText(90),'1 min 30 s');
 assert.ok(MIN_DELAY>=5&&MAX_DELAY<=600);
});

test('V44 : message publié (encadré ou texte), variables, jamais de mention',()=>{
 assert.equal(fill('{SERVEUR} · {salon} · {membres}',{guildName:'Mon serveur',channelId:'C1',memberCount:1234}),`Mon serveur · <#C1> · ${(1234).toLocaleString('fr-FR')}`);
 const e=stickyPayload(sticky({text:'@everyone lis {salon}'}),{name:'S',memberCount:3});
 assert.deepEqual(e.allowedMentions,{parse:[]});const j=json(e.embeds[0]);assert.equal(j.title,'📌 Règles');assert.equal(j.description,'@everyone lis <#C1>');
 const t=stickyPayload(sticky({style:'text',title:'',text:'x'.repeat(TEXT_MAX)}),{name:'S'});
 assert.ok(t.content.startsWith('📌 x'));assert.ok(t.content.length<=2000);assert.deepEqual(t.allowedMentions,{parse:[]});assert.equal(t.embeds,undefined);
 assert.equal(json(stickyPayload(sticky({title:''}),{}).embeds[0]).title,'📌 Message épinglé');
});

test('V44 : permissions de NexGuard vérifiées',()=>{
 const g={members:{me:{id:'BOT'}}};
 assert.match(missingPerms(null,g),/ne reçoit pas/);
 assert.equal(missingPerms({send(){},permissionsFor:()=>({has:()=>true})},g),'');
 assert.match(missingPerms({send(){},permissionsFor:()=>({has:()=>false})},g,'embed'),/Voir le salon.*Envoyer des messages.*Intégrer des liens/);
 assert.doesNotMatch(missingPerms({send(){},permissionsFor:()=>({has:()=>false})},g,'text'),/Intégrer/);
});

test('V44 : délai entre deux republications',()=>{
 assert.equal(planWait(0,1e12,15),MIN_WAIT);
 assert.equal(planWait(1e12,1e12+5000,15),10000);
 assert.equal(planWait(1e12,1e12+60000,15),MIN_WAIT);
});

// ---------- Salon imité ----------
function setup(gid,{perms=true,sendFails=false}={}){
 _resetState();timers=[];
 const s=getGuild(gid);s.config={logs:'LOGS'};delete s.stickies;
 const sent=[],deleted=[],logs=[];let n=0;
 const mkChannel=id=>({id,send:async p=>{if(sendFails)throw new Error('Missing Permissions');const m={id:'M'+(++n),...p};sent.push({where:id,...m});return m;},
  permissionsFor:()=>({has:()=>perms}),messages:{delete:async mid=>{deleted.push(mid);}}});
 const channels=new Map([['C1',mkChannel('C1')],['C2',mkChannel('C2')],['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]]);
 const guild={id:gid,name:'Serveur test',memberCount:42,members:{me:{id:'BOT'}},channels:{cache:channels,fetch:async id=>{throw Object.assign(new Error('Unknown Channel '+id),{code:10003});}}};
 const msg=(channel='C1',{author='U',id='X'+Math.random()}={})=>({id,guild,channelId:channel,channel:channels.get(channel),author:{id:author},client:{user:{id:'BOT'}}});
 return {s,guild,sent,deleted,logs,msg,channels};
}

test('V44 : le message reste en bas, sans boucle ni spam',async()=>{
 const {s,guild,sent,deleted,msg}=setup('G44-run');
 assert.equal(onStickyMessage(msg()),false,'rien tant que ce n’est pas réglé');
 const v=settings(s);v.list.push(sticky({id:1,channel:'C1',delay:15}));
 const now=1e12;
 assert.equal(onStickyMessage(msg('C1'),now),true);
 assert.equal(onStickyMessage(msg('C1'),now+100),false,'une rafale = une seule republication prévue');
 assert.equal(onStickyMessage(msg('C2'),now),false,'autre salon : rien');
 assert.equal(timers.length,1);assert.equal(timers[0].ms,MIN_WAIT);
 await flush();
 assert.equal(sent.length,1);assert.equal(v.list[0].msgId,'M1');assert.equal(v.list[0].reposts,1);assert.deepEqual(deleted,[]);
 // Le propre message épinglé de NexGuard ne relance rien.
 assert.equal(onStickyMessage(msg('C1',{author:'BOT',id:'M1'})),false);
 // Les autres bots comptent.
 const t2=_state('G44-run','C1').last;
 assert.equal(onStickyMessage(msg('C1',{author:'AUTREBOT'}),t2+2000),true);
 assert.equal(timers[0].ms,13000,'délai du salon respecté depuis la dernière republication');
 await flush();
 assert.equal(sent.length,2);assert.equal(v.list[0].msgId,'M2');assert.deepEqual(deleted,['M1'],'l’ancien est supprimé après l’envoi du nouveau');
 // Pause : plus rien.
 v.list[0].on=false;assert.equal(onStickyMessage(msg('C1')),false);
 assert.deepEqual(await repost(guild,null,1),{ok:false,error:'message en pause ou supprimé'});
});

test('V44 : message supprimé à la main → il revient ; salon supprimé → pause',async()=>{
 const {s,guild,sent,msg}=setup('G44-del');const v=settings(s);v.list.push(sticky({id:1,channel:'C1',msgId:'OLD'}),sticky({id:2,channel:'GONE'}));
 assert.equal(onStickyDelete({id:'AUTRE',guild}),false);
 assert.equal(onStickyDelete({id:'OLD',guild,channel:null}),true);assert.equal(v.list[0].msgId,null);
 await flush();assert.equal(sent.length,1);assert.equal(v.list[0].msgId,'M1');
 const r=await repost(guild,null,2);assert.equal(r.ok,false);assert.equal(v.list[1].on,false);assert.match(v.lastError.text,/supprimé.*pause/);
 void msg;
});

test('V44 : permissions manquantes ou envoi impossible notés, sans planter',async()=>{
 let {s,guild,sent}=setup('G44-perm',{perms:false});let v=settings(s);v.list.push(sticky());
 let r=await repost(guild,null,1);assert.equal(r.ok,false);assert.equal(sent.length,0);assert.match(v.lastError.text,/n°1 .*Envoyer des messages/);
 ({s,guild,sent}=setup('G44-fail',{sendFails:true}));v=settings(s);v.list.push(sticky());
 r=await repost(guild,null,1);assert.equal(r.ok,false);assert.match(v.lastError.text,/Missing Permissions/);assert.equal(v.list[0].reposts,0);assert.equal(v.list[0].msgId,null);
});

test('V44 : vues et fenêtres dans les limites de Discord',()=>{
 const s={config:{}};const v=settings(s);
 for(let k=1;k<=MAX_STICKIES;k++)v.list.push(sticky({id:k,channel:'C'+k,title:'t'.repeat(TITLE_MAX),text:'x'.repeat(TEXT_MAX),reposts:99999,lastAt:Date.now(),msgId:'M'+k,on:k%2===0}));
 v.lastError={at:Date.now(),text:'e'.repeat(300)};
 const p=panelView({id:'G'},s,'✅ ok');checkMessage(p);
 assert.deepEqual(ids(p),['ngpin:pick','ngpin:add','ngcfg:page:accueil']);
 assert.ok(json(p.components[1]).components.find(b=>b.customId==='ngpin:add').disabled,'15 salons : Ajouter grisé');
 const empty=panelView({id:'G'},{config:{}});checkMessage(empty);assert.ok(!ids(empty).includes('ngpin:pick'),'pas de menu vide');
 const pc=pickChannelView();checkMessage(pc);assert.deepEqual(ids(pc),['ngpin:newch','ngpin:open']);
 for(const x of v.list.slice(0,2)){
  const r=stickyView({id:'G'},s,x);checkMessage(r);
  assert.deepEqual(ids(r),[`ngpin:ch:${x.id}`,`ngpin:edit:${x.id}`,`ngpin:on:${x.id}`,`ngpin:style:${x.id}`,`ngpin:delay:${x.id}`,`ngpin:now:${x.id}`,`ngpin:del:${x.id}`,'ngpin:open']);
  const d=stickyView({id:'G'},s,x,'',{confirmDelete:true});checkMessage(d);assert.deepEqual(ids(d),[`ngpin:delok:${x.id}`,`ngpin:item:${x.id}`]);
 }
 for(const m of [editModal(),editModal(null,'123456789012345678'),editModal(v.list[0]),editModal(sticky({id:99999,title:'x'.repeat(TITLE_MAX),text:'y'.repeat(TEXT_MAX)})),delayModal(v.list[0])])checkModal(m);
 const cfg=view({id:'G44-view'},getGuild('G44-view'),'accueil');checkMessage(cfg);
 for(const k of ['ngpin:open','ngar:open','ngidea:open','ngtrole:open','ngevt:open','ngapp:open','ngsched:open','ngstar:open'])assert.ok(ids(cfg).includes(k),k);
});

// ---------- Panneau ----------
function inter(ctx,{customId,perms=true,values=[],fields=null,fromMessage=true}={}){
 const out={replies:[],updates:[],modals:[],edits:[]};
 const i={customId,values,guildId:ctx.guild.id,guild:ctx.guild,channelId:'C1',user:{id:'ADMIN',username:'admin',toString:()=>'<@ADMIN>'},
  memberPermissions:{has:()=>perms},deferred:false,replied:false,
  isMessageComponent:()=>!fields,isModalSubmit:()=>!!fields,isFromMessage:()=>fromMessage,
  fields:{getTextInputValue:k=>fields?.[k]??''},
  showModal:async m=>{out.modals.push(json(m));},reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},
  update:async p=>{out.updates.push(p);},deferUpdate:async()=>{i.deferred=true;},deferReply:async()=>{i.deferred=true;},editReply:async p=>{out.edits.push(p);}};
 return {i,out};
}
const last=out=>out.edits.at(-1)||out.updates.at(-1)||out.replies.at(-1);
const run=async(ctx,o)=>{const r=inter(ctx,o);assert.equal(await handleStickies(r.i),true);return r;};

test('V44 : parcours complet du staff dans le panneau',async()=>{
 const ctx=setup('G44-panel');const {s,sent,deleted,logs}=ctx;
 assert.equal(await handleStickies(inter(ctx,{customId:'ngar:open'}).i),false,'autre module : pas pour nous');
 let r=await run(ctx,{customId:'ngpin:open',perms:false});assert.match(r.out.replies[0].content,/Gérer le serveur/);
 r=await run(ctx,{customId:'ngpin:add'});assert.deepEqual(ids(last(r.out)),['ngpin:newch','ngpin:open']);
 r=await run(ctx,{customId:'ngpin:newch',values:['C1']});assert.equal(r.out.modals[0].customId,'ngpin:save:new:C1');
 r=await run(ctx,{customId:'ngpin:save:new:C1',fields:{title:'',text:'  '}});assert.match(last(r.out).content,/vide.*Rien n’a été enregistré/);assert.equal(settings(s).list.length,0);
 r=await run(ctx,{customId:'ngpin:save:new:C1',fields:{title:'Règles',text:'Restez polis 🙏'}});
 assert.match(last(r.out).content,/n°1 créé.*Publié en bas de <#C1>/);assert.equal(sent.length,1);assert.equal(settings(s).list[0].msgId,'M1');
 assert.ok(logs.some(l=>/créé le message épinglé n°1/.test(l)));
 r=await run(ctx,{customId:'ngpin:newch',values:['C1']});assert.equal(r.out.modals.length,0);assert.match(last(r.out).content,/déjà un message épinglé/);
 r=await run(ctx,{customId:'ngpin:save:new:C1',fields:{text:'doublon'}});assert.match(last(r.out).content,/déjà un message épinglé/);assert.equal(settings(s).list.length,1);
 r=await run(ctx,{customId:'ngpin:pick',values:['1']});assert.ok(ids(last(r.out)).includes('ngpin:edit:1'));
 r=await run(ctx,{customId:'ngpin:edit:1'});assert.equal(r.out.modals[0].customId,'ngpin:save:1');
 r=await run(ctx,{customId:'ngpin:save:1',fields:{title:'',text:'Nouveau texte'}});
 const x=settings(s).list[0];assert.equal(x.text,'Nouveau texte');assert.equal(x.title,'');assert.equal(x.msgId,'M2');assert.deepEqual(deleted,['M1'],'modifié : republié tout de suite');
 r=await run(ctx,{customId:'ngpin:style:1'});assert.equal(x.style,'text');assert.equal(sent.at(-1).content,'📌 Nouveau texte');
 r=await run(ctx,{customId:'ngpin:delay:1'});assert.equal(r.out.modals[0].customId,'ngpin:delaysave:1');
 r=await run(ctx,{customId:'ngpin:delaysave:1',fields:{delay:'2'}});assert.match(last(r.out).content,/Rien n’a changé/);assert.equal(x.delay,DEFAULT_DELAY);
 r=await run(ctx,{customId:'ngpin:delaysave:1',fields:{delay:'1min'}});assert.equal(x.delay,60);
 r=await run(ctx,{customId:'ngpin:on:1'});assert.equal(x.on,false);assert.equal(x.msgId,null);assert.ok(deleted.includes('M3'),'pause : retiré du salon');
 r=await run(ctx,{customId:'ngpin:now:1'});assert.match(last(r.out).content,/en pause/);
 r=await run(ctx,{customId:'ngpin:on:1'});assert.equal(x.on,true);assert.match(last(r.out).content,/Publié/);
 r=await run(ctx,{customId:'ngpin:now:1'});assert.match(last(r.out).content,/Publié en bas/);
 const before=sent.length;
 r=await run(ctx,{customId:'ngpin:ch:1',values:['C2']});assert.equal(x.channel,'C2');assert.equal(sent.length,before+1);assert.equal(sent.at(-1).where,'C2');
 assert.ok(logs.some(l=>/déplacé le message épinglé n°1/.test(l)));
 r=await run(ctx,{customId:'ngpin:del:1'});assert.deepEqual(ids(last(r.out)),['ngpin:delok:1','ngpin:item:1']);assert.equal(settings(s).list.length,1,'pas encore supprimé');
 const shown=x.msgId;
 r=await run(ctx,{customId:'ngpin:delok:1'});assert.equal(settings(s).list.length,0);assert.ok(deleted.includes(shown),'retiré du salon');
 assert.ok(logs.some(l=>/supprimé le message épinglé n°1/.test(l)));
 r=await run(ctx,{customId:'ngpin:on:1'});assert.match(last(r.out).content,/introuvable/);
 r=await run(ctx,{customId:'ngpin:save:77',fields:{text:'x'}});assert.match(last(r.out).content,/introuvable/);
});

test('V44 : 15 salons maximum',async()=>{
 const ctx=setup('G44-max');const v=settings(ctx.s);
 for(let k=1;k<=MAX_STICKIES;k++)v.list.push(sticky({id:k,channel:'K'+k}));
 let r=await run(ctx,{customId:'ngpin:add'});assert.match(last(r.out).content,/15 messages épinglés maximum/);
 r=await run(ctx,{customId:'ngpin:save:new:C1',fields:{text:'x'}});assert.match(last(r.out).content,/15 messages épinglés maximum/);assert.equal(v.list.length,MAX_STICKIES);
});
