import test from 'node:test';
import assert from 'node:assert/strict';
import {memberAction,canActOn,automodUpdate,automodView,faqUpdate,faqView,leaderboard,extraStats,announce,backupCreate} from '../src/web-features.js';
import {needsRestart} from '../src/auto-update.js';
import {trackJoin,trackMessage,lastDays} from '../src/activity.js';
import {getGuild} from '../src/store.js';
const perms=(ok)=>({has:()=>ok});
function world(){
 const sent=[];const logs={id:'L',send:async p=>{sent.push(p);return {};},permissionsFor:()=>perms(true),type:0,name:'logs'};
 const mk=(id,pos,o={})=>({id,roles:{highest:{position:pos}},permissions:perms(true),user:{username:id},send:async()=>{},timeout:async ms=>{mk.t=ms;},kick:async()=>{mk.k=true;},...o});
 const members=new Map([['target',mk('target',3)],['boss',mk('boss',9)],['owner',mk('owner',10)],['admin',mk('admin',8)]]);
 const guild={id:'WF',name:'Test',ownerId:'owner',client:{users:{cache:new Map()}},channels:{cache:new Map([['L',logs]]),fetch:async()=>logs},
  members:{me:{roles:{highest:{position:7}}},cache:members,fetch:async id=>{const m=members.get(id);if(!m)throw new Error('x');return m;},ban:async id=>{guild.banned=id;}}};
 return {guild,members,sent,mk};
}
test('tableau de bord : actions sur un membre avec contrôles',async()=>{
 const {guild,members}=world();const s=getGuild('WF');s.config={logs:'L'};s.warnings={};s.cases=[];
 const actor=members.get('admin');
 let r=await memberAction(guild,s,actor,'target',{action:'warn',reason:'spam'});assert.match(r.message,/Avertissement/);assert.equal(s.warnings.target.length,1);
 r=await memberAction(guild,s,actor,'target',{action:'timeout',minutes:10,reason:'calme-toi'});assert.match(r.message,/10 min/);
 await assert.rejects(memberAction(guild,s,actor,'target',{action:'timeout',minutes:0}),/Durée/);
 await assert.rejects(memberAction(guild,s,actor,'owner',{action:'kick'}),/propriétaire/);
 await assert.rejects(memberAction(guild,s,actor,'boss',{action:'kick'}),/supérieur au tien/);
 const weak={...members.get('admin'),permissions:perms(false)};await assert.rejects(memberAction(guild,s,weak,'target',{action:'ban'}),/permission/);
 r=await memberAction(guild,s,actor,'target',{action:'unwarn',index:0});assert.equal(s.warnings.target,undefined);
 r=await memberAction(guild,s,actor,'target',{action:'ban',reason:'raid'});assert.equal(guild.banned,'target');
 await assert.rejects(memberAction(guild,s,actor,'target',{action:'hack'}),/inconnue/);
 assert.equal(canActOn(guild,members.get('owner'),members.get('boss'),{roles:{highest:{position:20}}}),'');
});
test('tableau de bord : AutoMod, sanctions et FAQ',()=>{
 const s={config:{}};automodUpdate(s,{add:'Arnaque'});assert.deepEqual(automodView(s).words,['arnaque']);automodUpdate(s,{remove:'arnaque'});assert.deepEqual(s.config.autoModWords,[]);
 automodUpdate(s,{steps:['3 exclusion 1h','6 kick'],expiryDays:15,on:true});assert.equal(s.config.autoSanctions.steps.length,2);assert.equal(s.config.autoSanctions.on,true);
 assert.throws(()=>automodUpdate(s,{steps:['n importe quoi']}),/exclusion|action/i);
 const g={id:'x'};faqUpdate(g,s,{keys:'prix, tarif',title:'Prix',answer:'Gratuit'});assert.equal(faqView(g,s).items.length,1);faqUpdate(g,s,{remove:faqView(g,s).items[0].id});assert.equal(faqView(g,s).items.length,0);
});
test('tableau de bord : classements, statistiques, redémarrages utiles seulement',async()=>{
 const {guild}=world();const s={xp:{a:500,b:100},v4:{users:{a:{coins:10,bank:90},b:{coins:500}}}};
 const lb=await leaderboard(guild,s);assert.equal(lb.xp[0].id,'a');assert.equal(lb.coins[0].id,'b');
 trackJoin('ACT');trackMessage('ACT');trackMessage('ACT');const d=lastDays(getGuild('ACT'),14);assert.equal(d.length,14);assert.equal(d[13].messages,2);assert.equal(d[13].joins,1);
 assert.equal(extraStats({cases:[{type:'warn'},{type:'warn'},{type:'ban'}]}).casesByType.warn,2);
 assert.equal(needsRestart(['site/index.html','docs/AUTOMATISATION.md','tests/x.test.js']),false);
 assert.equal(needsRestart(['site/index.html','src/web.js']),true);assert.equal(needsRestart([]),true);assert.equal(needsRestart(['README-V20.md']),false);
});
test('tableau de bord : annonce et sauvegarde',async()=>{
 const {guild,members,sent}=world();const s=getGuild('WF2');s.config={};
 await assert.rejects(announce(guild,s,members.get('admin'),{channel:'nope',text:'x'}),/salon/);
 const r=await announce(guild,s,members.get('admin'),{channel:'L',title:'Hello',text:'Salut',color:'#ff0000'});assert.match(r.message,/publiée/);assert.ok(sent.length>=1);
 guild.roles={everyone:{id:'WF',permissions:{bitfield:0n}},cache:new Map()};guild.channels.cache=new Map();s.backups=[];
 const b=backupCreate(guild,s,'admin','Test');assert.match(b.message,/Sauvegarde créée/);assert.equal(s.backups.length,1);
});
