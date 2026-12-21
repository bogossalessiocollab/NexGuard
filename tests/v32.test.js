import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStep,buildSteps,countWarnings,stepText,stepInput,settings,onWarning,DEFAULT_STEPS} from '../src/auto-sanctions.js';
import {getGuild} from '../src/store.js';
test('V32 : lecture des paliers',()=>{
 assert.deepEqual(parseStep('3 exclusion 1h'),{count:3,action:'timeout',ms:3600e3});
 assert.deepEqual(parseStep('5 Expulsion'),{count:5,action:'kick'});
 assert.deepEqual(parseStep('7 avertissements ban'),{count:7,action:'ban'});
 assert.equal(parseStep('4 exclusion 60j').ms,28*86400e3);
 assert.equal(parseStep(''),null);assert.ok(parseStep('trois ban').error);assert.ok(parseStep('3 fessée').error);assert.ok(parseStep('3 exclusion bientôt').error);
 const r=buildSteps(['5 expulsion','3 exclusion 30min','','3 ban']);assert.equal(r.errors.length,1);assert.equal(r.steps[0].count,3);
 for(const st of DEFAULT_STEPS)assert.deepEqual(parseStep(stepInput(st)),st);
 assert.equal(stepText({count:3,action:'timeout',ms:3600e3}),'3 avertissements → exclusion 1 h');
});
test('V32 : expiration des avertissements',()=>{const now=1e12;const l=[{at:now-40*86400e3},{date:now-2*86400e3},{at:now}];assert.equal(countWarnings(l,30,now),2);assert.equal(countWarnings(l,0,now),3);});
test('V32 : désactivé par défaut, sanction au palier exact, staff épargné',async()=>{
 const s=getGuild('SAN');s.config??={};delete s.config.autoSanctions;assert.equal(settings(s).on,false);
 const calls=[];const member={id:'M',moderatable:true,kickable:true,bannable:true,permissions:{has:()=>false},roles:{cache:new Map()},send:async()=>{},timeout:async ms=>calls.push('timeout '+ms),kick:async()=>calls.push('kick')};
 const guild={id:'SAN',ownerId:'O',members:{fetch:async()=>member,ban:async()=>calls.push('ban')},channels:{fetch:async()=>null}};
 s.warnings={M:[{at:Date.now()}]};assert.equal(await onWarning(guild,'M'),'');
 s.config.autoSanctions={on:true,steps:DEFAULT_STEPS,expiryDays:30};
 s.warnings.M=[1,2].map(()=>({at:Date.now()}));assert.equal(await onWarning(guild,'M'),'');
 s.warnings.M.push({at:Date.now()});assert.match(await onWarning(guild,'M'),/exclu 1 h/);
 s.warnings.M.push({at:Date.now()},{at:Date.now()},{at:Date.now()},{at:Date.now()});assert.match(await onWarning(guild,'M'),/expulsé/);
 assert.deepEqual(calls,['timeout 3600000','kick']);
 member.permissions={has:()=>true};s.warnings.M=[1,2,3].map(()=>({at:Date.now()}));assert.match(await onWarning(guild,'M'),/staff/);assert.equal(calls.length,2);
 member.permissions={has:()=>false};member.moderatable=false;assert.match(await onWarning(guild,'M'),/permission/);
});
test('V32.0.1 : aucun identifiant de bouton en double dans le panneau',async()=>{
 const {view}=await import('../src/server-settings.js');
 const s={config:{},protection:{},ticketFaq:[{id:'a',keys:['x'],title:'T'}]};
 for(const p of ['accueil','bienvenue','moderation','sanctions','tickets','tickets2','economie','compteurs','roles','kit']){
  const ids=view(null,s,p).components.flatMap(r=>(r.toJSON?r.toJSON():r).components||[]).map(c=>c.customId||c.custom_id).filter(Boolean);
  assert.deepEqual(ids.filter((x,k)=>ids.indexOf(x)!==k),[],p);
 }
});
test('V32.1 : message pendant l’installation',async()=>{const m=await import('../src/auto-update.js');assert.equal(m.isUpdating(),false);assert.match(m.UPDATING_MESSAGE,/Installation de la mise à jour/);assert.ok(m.UPDATING_MESSAGE.length<2000);});
