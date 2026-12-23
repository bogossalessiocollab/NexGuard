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
