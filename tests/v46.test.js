import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,parseCount,applyCount,missingPerms,onCountingMessage,onCountingDelete,onCountingUpdate,breakPayload,milestonePayload,rulesPayload,
 topView,panelView,setModal,parseNumber,handleCounting,ranking,_setLater,MAX_NUMBER} from '../src/counting.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label)assert.ok(b.label.length<=80,b.label);if(b.placeholder)assert.ok(b.placeholder.length<=150);}}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(p.content)assert.ok(p.content.length<=2000);
 if(p.allowedMentions)assert.deepEqual(p.allowedMentions,{parse:[]});
}
let laters=[];_setLater((fn,ms)=>{laters.push({fn,ms});});

test('V46 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('46.')||Number(VERSION.split('.')[0])>46);
 const h=HISTORY.find(x=>x.version==='46.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='46.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V46 : lecture du nombre au début du message',()=>{
 for(const [t,n] of [['1',1],['  12 ',12],['12 bravo !',12],['12!',12],['1 000',1000],['1.000',1000],['1 234 567',1234567],['0',0],['42\nsuper',42]])assert.equal(parseCount(t),n,t);
 for(const t of ['','salut','12abc','abc 12','1.5','1,5','-3','12345678901','x1',null])assert.equal(parseCount(t),null,String(t));
});

test('V46 : règles du jeu (bon nombre, deux fois de suite, record, paliers)',()=>{
 const v=settings({});assert.equal(v.on,false);assert.equal(v.mode,'reset');assert.equal(isActive({counting:v}),false);
 assert.deepEqual(applyCount(v,'A',2,'m0'),{ok:false,reason:'wrong',expected:1,broken:0,start:true});assert.equal(v.fails,0,'avant le début : pas une erreur');
 assert.equal(applyCount(v,'A',1,'m1').ok,true);
 const tw=applyCount(v,'A',2,'m2');assert.equal(tw.reason,'twice');assert.equal(tw.broken,1);assert.equal(v.current,0);assert.equal(v.users.A.fails,1);
 // Une partie jusqu'à 100 à deux.
 for(let n=1;n<=100;n++){const r=applyCount(v,n%2?'A':'B',n,'m'+n);assert.equal(r.ok,true,String(n));if(n===100)assert.equal(r.milestone,true);}
 assert.equal(v.record,100);assert.equal(v.recordBy,'B');assert.equal(v.lastMsg,'m100');
 const br=applyCount(v,'A',150,'x');assert.equal(br.broken,100);assert.equal(br.newRecord,true);assert.equal(v.current,0);assert.equal(v.lastUser,null);
 // Nouvelle partie : 🏆 seulement au nombre qui dépasse le record.
 for(let n=1;n<=100;n++)assert.equal(applyCount(v,n%2?'A':'B',n,'k'+n).record,false);
 assert.equal(applyCount(v,'A',101,'k101').record,true);assert.equal(applyCount(v,'B',102,'k102').record,false);
 assert.equal(applyCount(v,'B',103,'k103').reason,'twice');
 // Deux fois de suite autorisé.
 v.twice=true;applyCount(v,'A',1,'a');assert.equal(applyCount(v,'A',2,'b').ok,true);
 // Mode indulgent : la série continue.
 v.mode='soft';const s=applyCount(v,'A',9,'c');assert.equal(s.soft,true);assert.equal(s.expected,3);assert.equal(v.current,2);
 assert.deepEqual(ranking(v).map(([id])=>id),['A','B']);
});

test('V46 : données abîmées réparées',()=>{
 const s={counting:{on:'oui',channel:5,mode:'??',current:-3,record:'x',users:{A:null,B:{ok:'2',fails:3}},twice:1}};
 const v=settings(s);assert.deepEqual([v.on,v.channel,v.mode,v.current,v.record,v.twice],[false,null,'reset',0,0,false]);
 assert.deepEqual(Object.keys(v.users),['B']);assert.deepEqual(v.users.B,{ok:0,fails:3});
 assert.deepEqual(settings({counting:[1]}).users,{});
 assert.equal(settings({counting:{current:50,record:10}}).record,50,'le record n’est jamais sous la série');
});

test('V46 : saisie du staff',()=>{
 assert.deepEqual(parseNumber('0'),{n:0});assert.deepEqual(parseNumber(' 1 250 '),{n:1250});assert.deepEqual(parseNumber('',{optional:true}),{n:null});
 for(const b of ['','-1','abc','1.5e3',String(MAX_NUMBER+1)])assert.ok(parseNumber(b).error,b);
});

test('V46 : permissions de NexGuard vérifiées',()=>{
 const g={members:{me:{id:'BOT'}}};
 assert.match(missingPerms(null,g),/ne reçoit pas/);
 assert.equal(missingPerms({send(){},permissionsFor:()=>({has:()=>true})},g,{}),'');
 const none={send(){},permissionsFor:()=>({has:()=>false})};
 assert.match(missingPerms(none,g,{}),/Voir le salon.*Envoyer.*anciens messages.*réactions/);
 assert.doesNotMatch(missingPerms(none,g,{}),/Gérer les messages/);
 assert.match(missingPerms(none,g,{clean:true}),/Gérer les messages/);assert.match(missingPerms(none,g,{mode:'soft'}),/Gérer les messages/);
});

// ---------- Salon imité ----------
function setup(gid,{perms=true}={}){
 laters=[];
 const s=getGuild(gid);s.config={logs:'LOGS'};delete s.counting;
 const sent=[],logs=[];let n=0;
 const mkChannel=id=>({id,send:async p=>{const m={id:'B'+(++n),...p,deleted:false,delete:async()=>{m.deleted=true;}};sent.push({where:id,...p,msg:m});return m;},permissionsFor:()=>({has:()=>perms})});
 const channels=new Map([['C1',mkChannel('C1')],['C2',mkChannel('C2')],['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]]);
 const guild={id:gid,name:'Serveur test',members:{me:{id:'BOT'}},channels:{cache:channels,fetch:async()=>null}};
 let k=0;
 const msg=(content,{author='A',channel='C1',staff=false}={})=>{const m={id:'M'+(++k),content,guild,channelId:channel,channel:channels.get(channel),author:{id:author},
  member:{permissions:{has:()=>staff}},reactions:[],deleted:false,react:async e=>{m.reactions.push(e);},delete:async()=>{m.deleted=true;}};return m;};
 return {s,guild,sent,logs,msg,channels};
}

test('V46 : partie en direct dans le salon (réactions, série cassée, paliers)',async()=>{
 const {s,sent,msg}=setup('G46-run');
 assert.equal(await onCountingMessage(msg('1')),false,'rien tant que ce n’est pas réglé');
 const v=settings(s);v.on=true;v.channel='C1';
 assert.equal(await onCountingMessage(msg('1',{channel:'C2'})),false,'autre salon : rien');
 assert.equal(await onCountingMessage({...msg('1'),author:{id:'X',bot:true}}),false,'les bots ne comptent pas');
 const a=msg('1');assert.equal(await onCountingMessage(a),true);assert.deepEqual(a.reactions,['✅']);
 const chat=msg('salut tout le monde',{author:'B'});assert.equal(await onCountingMessage(chat),true);assert.equal(chat.deleted,false,'on peut discuter');
 const b=msg('2 et voilà',{author:'B'});await onCountingMessage(b);assert.deepEqual(b.reactions,['✅']);
 const bad=msg('4',{author:'A'});await onCountingMessage(bad);assert.deepEqual(bad.reactions,['❌']);
 const e=sent.at(-1);checkMessage(e);assert.match(json(e.embeds[0]).description,/<@A> a écrit un mauvais nombre \(il fallait \*\*3\*\*\).*série à \*\*2\*\*/s);
 assert.match(json(e.embeds[0]).description,/Nouveau record du serveur : 2/);assert.deepEqual(ids(e),['ngcnt:top']);
 assert.equal(v.current,0);assert.equal(v.record,2);
 // Ça recommence à 1.
 const st=msg('5');await onCountingMessage(st);assert.match(sent.at(-1).content,/commence à \*\*1\*\*/);
 v.current=99;v.lastUser='B';
 const c=msg('100');await onCountingMessage(c);assert.deepEqual(c.reactions,['🏆'],'record dépassé');
 checkMessage(sent.at(-1));assert.match(json(sent.at(-1).embeds[0]).title,/100/);
 // Deux messages « en même temps » : un seul compte.
 const x=msg('101',{author:'C'}),y=msg('101',{author:'D'});
 await Promise.all([onCountingMessage(x),onCountingMessage(y)]);
 assert.deepEqual([x.reactions[0],y.reactions[0]],['✅','❌']);assert.equal(v.current,0);
 assert.match(json(sent.at(-1).embeds[0]).description,/il fallait \*\*102\*\*/);
});

test('V46 : mode indulgent et salon propre',async()=>{
 const {s,sent,msg}=setup('G46-soft');const v=settings(s);v.on=true;v.channel='C1';v.mode='soft';v.clean=true;
 await onCountingMessage(msg('1'));
 const w=msg('7',{author:'B'});await onCountingMessage(w);assert.equal(w.deleted,true,'mauvais nombre retiré');
 assert.match(sent.at(-1).content,/le prochain est \*\*2\*\*/);assert.deepEqual(sent.at(-1).allowedMentions,{parse:[]});
 assert.equal(laters.length,1);await laters[0].fn();assert.equal(sent.at(-1).msg.deleted,true,'le rappel disparaît tout seul');
 assert.equal(v.current,1,'la série continue');
 const t=msg('2',{author:'A'});await onCountingMessage(t);assert.equal(t.deleted,true);assert.match(sent.at(-1).content,/deux fois de suite/);
 const chat=msg('coucou',{author:'B'});await onCountingMessage(chat);assert.equal(chat.deleted,true,'salon propre');
 const staff=msg('merci de compter calmement',{author:'MOD',staff:true});await onCountingMessage(staff);assert.equal(staff.deleted,false,'le staff peut écrire');
});

test('V46 : sans « Gérer les messages », rien n’est supprimé',async()=>{
 const {s,msg}=setup('G46-perm',{perms:false});const v=settings(s);v.on=true;v.channel='C1';v.mode='soft';v.clean=true;
 await onCountingMessage(msg('1'));
 const w=msg('9',{author:'B'});await onCountingMessage(w);assert.equal(w.deleted,false);assert.deepEqual(w.reactions,['❌']);
 const chat=msg('coucou',{author:'B'});await onCountingMessage(chat);assert.equal(chat.deleted,false);
});

test('V46 : anti-piège (nombre supprimé ou modifié)',async()=>{
 const {s,guild,sent,msg}=setup('G46-trap');const v=settings(s);v.on=true;v.channel='C1';
 const a=msg('1');await onCountingMessage(a);const b=msg('2',{author:'B'});await onCountingMessage(b);
 assert.equal(await onCountingDelete({id:a.id,guild,channelId:'C1'}),false,'ancien nombre : rien à dire');
 assert.equal(await onCountingUpdate(b,{...b,content:'2 (corrigé)'}),false,'même nombre : rien');
 assert.equal(await onCountingUpdate(b,{...b,content:'5'}),true);assert.match(sent.at(-1).content,/<@B> a modifié.*\*\*2\*\*.*\*\*3\*\*/);
 const c=msg('3');await onCountingMessage(c);
 assert.equal(await onCountingDelete({id:c.id,guild,channelId:'C1',channel:c.channel}),true);
 assert.match(sent.at(-1).content,/<@A> avec le nombre \*\*3\*\* a été supprimé.*\*\*4\*\*/);assert.deepEqual(sent.at(-1).allowedMentions,{parse:[]});
 assert.equal(v.lastMsg,null);assert.equal(await onCountingDelete({id:c.id,guild,channelId:'C1'}),false,'une seule fois');
});

test('V46 : vues et fenêtre dans les limites de Discord',()=>{
 const s={config:{}};const v=settings(s);v.on=true;v.channel='C1';v.current=123456789;v.record=999999999;v.recordAt=Date.now();v.recordBy='U';v.lastUser='U';
 for(let k=0;k<50;k++)v.users['U'+k]={ok:1000-k,fails:k};
 v.lastError={at:Date.now(),text:'e'.repeat(300)};
 const g={id:'G',channels:{cache:new Map([['C1',{id:'C1',send(){},permissionsFor:()=>({has:()=>false})}]])},members:{me:{id:'BOT'}}};
 const p=panelView(g,s,'✅ ok');checkMessage(p);
 assert.deepEqual(ids(p),['ngcnt:ch','ngcnt:on','ngcnt:mode','ngcnt:twice','ngcnt:clean','ngcnt:rules','ngcnt:set','ngcnt:reset','ngcnt:top','ngcfg:page:accueil']);
 assert.match(json(p.embeds[0]).description,/Permissions/);
 const r=panelView(g,s,'',{confirmReset:true});checkMessage(r);assert.deepEqual(ids(r),['ngcnt:resetok','ngcnt:open']);
 const empty=panelView({id:'G'},{config:{}});checkMessage(empty);
 assert.ok(json(empty.components[2]).components.find(b=>b.customId==='ngcnt:rules').disabled);
 assert.ok(json(empty.components[2]).components.find(b=>b.customId==='ngcnt:reset').disabled);
 const t=topView(s,'U3');checkMessage(t);assert.match(json(t.embeds[0]).description,/🥇 <@U0>/);assert.match(json(t.embeds[0]).description,/Toi.*997/);
 checkMessage(breakPayload(v,'U',{reason:'twice',expected:5,broken:4}));checkMessage(milestonePayload(v,100));checkMessage(rulesPayload(v));
 const m=json(setModal(v));assert.ok(m.title.length<=45);assert.ok(m.customId.startsWith('ngcnt:'));
 for(const row of m.components)for(const c of row.components){assert.ok(c.label.length<=45,c.label);if(c.value)assert.ok(c.value.length<=c.maxLength);}
 const cfg=view({id:'G46-view'},getGuild('G46-view'),'accueil');checkMessage(cfg);
 for(const k of ['ngcnt:open','ngvoc:open','ngpin:open','ngar:open'])assert.ok(ids(cfg).includes(k),k);
});

// ---------- Panneau ----------
function inter(ctx,{customId,perms=true,values=[],fields=null,user='ADMIN'}={}){
 const out={replies:[],updates:[],modals:[],edits:[]};
 const i={customId,values,guildId:ctx.guild.id,guild:ctx.guild,user:{id:user,toString:()=>`<@${user}>`},memberPermissions:{has:()=>perms},deferred:false,replied:false,
  isMessageComponent:()=>!fields,isModalSubmit:()=>!!fields,isFromMessage:()=>true,fields:{getTextInputValue:k=>fields?.[k]??''},
  showModal:async m=>{out.modals.push(json(m));},reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},
  update:async p=>{out.updates.push(p);},deferUpdate:async()=>{i.deferred=true;},editReply:async p=>{out.edits.push(p);}};
 return {i,out};
}
const last=out=>out.edits.at(-1)||out.updates.at(-1)||out.replies.at(-1);
const run=async(ctx,o)=>{const r=inter(ctx,o);assert.equal(await handleCounting(r.i),true);return r;};

test('V46 : parcours complet du staff dans le panneau',async()=>{
 const ctx=setup('G46-panel');const {s,sent,logs}=ctx;
 assert.equal(await handleCounting(inter(ctx,{customId:'ngpin:open'}).i),false,'autre module : pas pour nous');
 let r=await run(ctx,{customId:'ngcnt:open',perms:false});assert.match(r.out.replies[0].content,/Gérer le serveur/);
 r=await run(ctx,{customId:'ngcnt:top',perms:false,user:'MEMBRE'});assert.ok(r.out.replies[0].embeds,'classement ouvert à tous');assert.equal(r.out.replies[0].flags,64);
 r=await run(ctx,{customId:'ngcnt:on'});assert.match(last(r.out).content,/Choisis d’abord/);
 r=await run(ctx,{customId:'ngcnt:ch',values:['C1']});const v=settings(s);assert.equal(v.channel,'C1');assert.equal(v.on,true,'premier réglage : activé');
 assert.match(last(r.out).content,/activé/);assert.ok(logs.some(l=>/choisi <#C1>/.test(l)));
 r=await run(ctx,{customId:'ngcnt:rules'});assert.match(last(r.out).content,/Règles publiées/);checkMessage(sent.at(-1));assert.equal(sent.at(-1).where,'C1');
 r=await run(ctx,{customId:'ngcnt:mode'});assert.equal(v.mode,'soft');r=await run(ctx,{customId:'ngcnt:mode'});assert.equal(v.mode,'reset');
 r=await run(ctx,{customId:'ngcnt:twice'});assert.equal(v.twice,true);r=await run(ctx,{customId:'ngcnt:clean'});assert.equal(v.clean,true);
 r=await run(ctx,{customId:'ngcnt:set'});assert.equal(r.out.modals[0].customId,'ngcnt:setsave');
 r=await run(ctx,{customId:'ngcnt:setsave',fields:{n:'abc',record:''}});assert.match(last(r.out).content,/Rien n’a changé/);assert.equal(v.current,0);
 r=await run(ctx,{customId:'ngcnt:setsave',fields:{n:'1 500',record:'2000'}});assert.equal(v.current,1500);assert.equal(v.record,2000);assert.match(last(r.out).content,/\*\*1\u202f?.?501\*\*/u);
 r=await run(ctx,{customId:'ngcnt:setsave',fields:{n:'2500',record:''}});assert.equal(v.record,2500,'record jamais sous la série');
 r=await run(ctx,{customId:'ngcnt:reset'});assert.deepEqual(ids(last(r.out)),['ngcnt:resetok','ngcnt:open']);assert.equal(v.current,2500,'pas encore remis à zéro');
 r=await run(ctx,{customId:'ngcnt:resetok'});assert.equal(v.current,0);assert.equal(v.record,2500,'record gardé');assert.ok(logs.some(l=>/remis le jeu du compteur à zéro/.test(l)));
 r=await run(ctx,{customId:'ngcnt:on'});assert.equal(v.on,false);assert.equal(await onCountingMessage(ctx.msg('1')),false,'désactivé : plus compté');
 r=await run(ctx,{customId:'ngcnt:ch',values:['C2']});assert.equal(v.channel,'C2');assert.equal(v.on,false,'changer de salon ne réactive pas');
});
