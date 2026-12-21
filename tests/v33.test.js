import test from 'node:test';
import assert from 'node:assert/strict';
import {counterName,computeCounts,createCounter,removeCounter,updateCounters,activeCounters,COUNTERS} from '../src/counters.js';
import {getGuild} from '../src/store.js';
function fakeGuild(){
 const chans=new Map();let seq=0;
 const mk=o=>{const c={id:'c'+(++seq),name:o.name,type:o.type,parentId:o.parent||null,setName:async n=>{c.name=n;c.renames=(c.renames||0)+1;},delete:async()=>{chans.delete(c.id);}};chans.set(c.id,c);return c;};
 const members=new Map([['a',{user:{bot:false}}],['b',{user:{bot:true}}],['c',{user:{bot:false}}]]);
 return {id:'CNT',memberCount:3,premiumSubscriptionCount:2,roles:{everyone:{id:'CNT'}},members:{me:{id:'me',permissions:{has:()=>true}},cache:members,fetch:async()=>members},channels:{cache:chans,create:async o=>mk(o),fetch:async id=>{if(chans.has(id))return chans.get(id);const e=new Error('Unknown Channel');e.code=10003;throw e;}}};
}
test('V33 : nom des compteurs',()=>{assert.equal(counterName('members',42),'👥 Membres : 42');assert.equal(counterName('boosts',-1),'💎 Boosts : 0');assert.equal(Object.keys(COUNTERS).length,4);});
test('V33 : calcul des nombres',async()=>{assert.deepEqual(await computeCounts(fakeGuild()),{members:3,humans:2,bots:1,boosts:2});});
test('V33 : création, mise à jour limitée, salon supprimé à la main, retrait',async()=>{
 const g=fakeGuild();const s=getGuild('CNT');s.config??={};delete s.config.counters;
 const r=await createCounter(g,s,'members');assert.ok(r.ok);const ch=g.channels.cache.get(r.channel);assert.equal(ch.name,'👥 Membres : 3');assert.ok(s.config.counters.category);
 g.memberCount=5;assert.equal(await updateCounters(g),0);// moins de 10 minutes : pas de renommage
 s.config.counters.members.at=Date.now()-11*60000;assert.equal(await updateCounters(g),1);assert.equal(ch.name,'👥 Membres : 5');
 await createCounter(g,s,'bots');const bots=s.config.counters.bots.channel;g.channels.cache.delete(bots);s.config.counters.bots.at=0;await updateCounters(g);assert.deepEqual(activeCounters(s),['members']);
 await removeCounter(g,s,'members');assert.deepEqual(activeCounters(s),[]);assert.equal(g.channels.cache.size,0);
});
test('V33 : sans permission, rien n’est créé',async()=>{const g=fakeGuild();g.members.me.permissions={has:()=>false};const s=getGuild('CNT2');s.config??={};const r=await createCounter(g,s,'members');assert.equal(r.ok,false);assert.equal(g.channels.cache.size,0);});
