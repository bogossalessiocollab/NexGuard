import test from 'node:test';import assert from 'node:assert/strict';
import {LAYOUT,planSupport,applySupport,isWaitingJoin,isWaitingLeave,freeRoom,staffRoles,SUPPORT_GUILD} from '../src/support-server.js';
import {getGuild} from '../src/store.js';
const coll=arr=>{const m=new Map(arr.map(x=>[x.id,x]));return m;};
function fakeGuild(existing){
 let n=0;const channels=new Map(existing.map(c=>[c.id,c]));const created=[];
 const g={id:SUPPORT_GUILD,ownerId:'o',roles:{everyone:{id:SUPPORT_GUILD},cache:coll([{id:'r1',name:'👑 Fondateur'},{id:'r2',name:'Membre'},{id:'r3',name:'Modérateur'}])},
  members:{me:{id:'bot',permissions:{has:()=>true}}},
  channels:{cache:channels,create:async o=>{const c={id:'n'+(++n),...o,send:async()=>({id:'m'})};channels.set(c.id,c);created.push(o);return c;}},created};
 return g;
}
test('Support : 5 vocaux dont un vocal d’attente, rien de supprimé ni renommé',async()=>{
 const voc=LAYOUT.find(c=>c.key==='vocal');assert.equal(voc.channels.filter(c=>c.type===2).length,5);assert.ok(voc.channels.some(c=>c.waiting));
 const old=[{id:'a',name:'📢・annonces',type:0},{id:'b',name:'ticket-alessio',type:0},{id:'c',name:'🔒 STAFF',type:4},{id:'d',name:'général',type:0}];
 const g=fakeGuild(old);const before=[...g.channels.cache.keys()];
 const r=await applySupport(g);assert.ok(r.ok);
 for(const id of before)assert.ok(g.channels.cache.has(id));
 assert.equal(g.channels.cache.get('a').name,'📢・annonces');
 assert.ok(!g.created.some(o=>o.name==='📢・annonces'||o.name==='💬・discussion'),'les salons existants sont gardés');
 assert.ok(g.created.some(o=>o.name==='🕓・attente-support'));
 const cfg=getGuild(SUPPORT_GUILD).config.supportVoice;assert.ok(cfg.waiting&&cfg.rooms.length===2&&cfg.notify);
 assert.equal(getGuild(SUPPORT_GUILD).config.supportLayout.version,1);
 const r2=planSupport(g);assert.equal(r2.length,0,'deuxième passage : plus rien à créer');
});
test('Support : staff reconnu et détection du vocal d’attente',()=>{
 const g=fakeGuild([]);assert.deepEqual(staffRoles(g,{config:{}}).sort(),['r1','r3']);
 const cfg={waiting:'w',rooms:['x','y']};
 assert.ok(isWaitingJoin(cfg,null,'w'));assert.ok(!isWaitingJoin(cfg,'w','w'));assert.ok(isWaitingLeave(cfg,'w',null));
 const guild={channels:{cache:new Map([['x',{id:'x',members:new Map([['1',{user:{bot:false}}]])}],['y',{id:'y',members:new Map()}]])}};
 assert.equal(freeRoom(guild,cfg).id,'y');
});
