import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebServer,applySettings,settingsOf,canManageFromOAuth,parseCookies,rateLimited,statsOf} from '../src/web.js';
const T={text:0,cat:4};
function fakeGuild(){
 const ch=new Map([['c1',{id:'c1',name:'général',type:T.text,rawPosition:1}],['cat',{id:'cat',name:'TICKETS',type:T.cat,rawPosition:0}]]);
 const roles=new Map([['G',{id:'G',name:'@everyone',position:0}],['r1',{id:'r1',name:'Membre',position:1,permissions:{has:()=>false},hexColor:'#fff'}],['adm',{id:'adm',name:'Admin',position:2,permissions:{has:()=>true}}],['bot',{id:'bot',name:'NexGuard',managed:true,position:5}]]);
 return {id:'G',name:'Test',memberCount:12,ownerId:'own',channels:{cache:ch},roles:{cache:roles},members:{me:{roles:{highest:{position:5}}},cache:new Map()}};
}
test('web : réglages validés et appliqués',()=>{
 const g=fakeGuild();const s={config:{},protection:{}};
 const ch=applySettings(g,s,{channels:{welcome:'c1',ticketCategory:'cat'},roles:{autoRole:'r1'},toggles:{antispam:true,economie:false,inconnu:true},texts:{welcomeText:'Salut {user}'},numbers:{ticketLimit:3,casinoMaxBet:500,mentions:5}});
 assert.equal(s.config.welcome,'c1');assert.equal(s.config.ticketCategory,'cat');assert.equal(s.config.autoRole,'r1');assert.equal(s.config.antispam,true);
 assert.equal(s.modules.economie,false);assert.equal(s.config.ticketLimit,3);assert.equal(s.config.casinoMaxBet,500);assert.equal(s.protection.maxMentions,5);assert.ok(ch.length>=8);
 assert.throws(()=>applySettings(g,s,{channels:{welcome:'cat'}}),/Salon invalide/);
 assert.throws(()=>applySettings(g,s,{channels:{ticketCategory:'c1'}}),/Salon invalide/);
 assert.throws(()=>applySettings(g,s,{roles:{autoRole:'adm'}}),/administrateur/);
 assert.throws(()=>applySettings(g,s,{roles:{staffRole:'bot'}}),/Rôle invalide/);
 applySettings(g,s,{numbers:{ticketLimit:99}});assert.equal(s.config.ticketLimit,5);
 applySettings(g,s,{channels:{welcome:null}});assert.equal(s.config.welcome,undefined);
 const view=settingsOf(s);assert.equal(view.toggles.antispam,true);assert.equal(view.numbers.ticketLimit,5);
 assert.equal(statsOf(g,s).members,12);
});
test('web : droits, cookies et limites',()=>{
 assert.equal(canManageFromOAuth({permissions:'32'}),true);assert.equal(canManageFromOAuth({permissions:'8'}),true);assert.equal(canManageFromOAuth({owner:true,permissions:'0'}),true);assert.equal(canManageFromOAuth({permissions:'2048'}),false);
 assert.deepEqual(parseCookies('a=1; ng_session=abc%3D'),{a:'1',ng_session:'abc='});
 for(let k=0;k<5;k++)rateLimited('ip',1000,5);assert.equal(rateLimited('ip',1000,5),true);
});
test('web : API protégée',async()=>{
 const client={guilds:{cache:new Map()},isReady:()=>true};
 const srv=createWebServer(client);await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${srv.address().port}`;
 try{
  const h=await (await fetch(base+'/api/health')).json();assert.equal(h.ok,true);
  assert.equal((await fetch(base+'/api/me')).status,401);
  assert.equal((await fetch(base+'/api/guilds/123456789012345678',{headers:{cookie:'ng_session=faux'}})).status,401);
  const login=await fetch(base+'/api/login',{redirect:'manual'});assert.equal(login.status,process.env.DISCORD_CLIENT_SECRET?302:503);
  const cb=await fetch(base+'/api/callback?code=x&state=y',{redirect:'manual'});assert.equal(cb.status,302);assert.match(cb.headers.get('location'),/erreur=connexion/);
 }finally{srv.close();}
});
test('web : compteur public',async()=>{
 const client={guilds:{cache:new Map([['a',{memberCount:10}],['b',{memberCount:5}]])},isReady:()=>true};
 const srv=createWebServer(client);await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 try{const d=await (await fetch(`http://127.0.0.1:${srv.address().port}/api/stats`)).json();assert.deepEqual(d,{servers:2,members:15});}finally{srv.close();}
});
