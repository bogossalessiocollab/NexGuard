import test from 'node:test';import assert from 'node:assert/strict';
import {FORMS,formModal,handoffEmbed,onDuty,isRequesterId,TOOL_GROUPS,ALL_TOOLS} from '../src/ticket-staff-v30.js';
test('V38.5 : formulaires valides pour Discord (5 champs max, libellés ≤ 45)',()=>{
 for(const [k,f] of Object.entries(FORMS)){assert.ok(f.fields.length>=1&&f.fields.length<=5,k);for(const x of f.fields)assert.ok(x[1].length<=45,x[1]);assert.ok(formModal(k));}
});
test('V38.5 : nouveaux outils présents, menus ≤ 25 options, pas de doublon',()=>{
 for(const k of ['form','handoff','duty','resolvecheck'])assert.ok(ALL_TOOLS.includes(k),k);
 assert.equal(new Set(ALL_TOOLS).size,ALL_TOOLS.length);for(const g of Object.values(TOOL_GROUPS))assert.ok(g.tools.length<=25);
 for(const g of Object.values(TOOL_GROUPS))for(const [,l,d] of g.tools){assert.ok(l.length<=100);assert.ok(d.length<=100,d);}
});
test('V38.5 : disponibilité du staff et boutons du demandeur',()=>{
 assert.deepEqual(onDuty({staffDuty:{a:{on:true},b:{on:false}}}),['a']);assert.deepEqual(onDuty({}),[]);
 assert.ok(isRequesterId('ng:res:yes')&&isRequesterId('ng:formfill:bug')&&!isRequesterId('ng:tool'));
});
test('V38.5 : passation lisible',()=>{
 const e=handoffEmbed({},{owner:'1',claimedBy:'2',priority:'urgent',created:Date.now()-600000,reason:'Bug',notes:[{by:'2',text:'vu'}],forms:[{key:'bug',answers:[['Quoi ?','crash']]}]},{ownerMsgs:3,staffMsgs:2,lastOwner:'ça plante'});
 assert.ok(e);
});
import {queueText,refreshQueue} from '../src/tickets-faq.js';
test('V40.1 : file d’attente visible et mise à jour dans les tickets',async()=>{
 assert.match(queueText(1),/le prochain/);assert.match(queueText(3),/Position dans la file : \*\*3\*\*/);
 const sent=[],edited=[];const msgs={};
 const chan=id=>({send:async p=>{const m={id:'m'+id,edit:async q=>edited.push([id,q.content])};msgs['m'+id]=m;sent.push([id,p.content]);return m;},messages:{fetch:async mid=>msgs[mid]}});
 const guild={channels:{cache:new Map([['a',chan('a')],['b',chan('b')]]),fetch:async()=>null}};
 const s={tickets:{a:{owner:'1',created:1},b:{owner:'2',created:2}}};
 await refreshQueue(guild,s);assert.equal(sent.length,2);assert.match(sent[1][1],/Position dans la file : \*\*2\*\*/);
 s.tickets.a.claimedBy='9';await refreshQueue(guild,s);
 assert.ok(edited.some(([id,c])=>id==='a'&&/pris en charge/.test(c)));assert.ok(edited.some(([id,c])=>id==='b'&&/le prochain/.test(c)));
 const n=edited.length;await refreshQueue(guild,s);assert.equal(edited.length,n);
});
