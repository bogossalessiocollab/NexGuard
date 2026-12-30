import test from 'node:test';import assert from 'node:assert/strict';
import {exactTime,shouldLog,isLogGuild,remember,recall,deletedEmbed,logOverwrites,generateLogChannel,onLogMessage,flush,LOG_GUILD} from '../src/message-logs.js';
import {getGuild} from '../src/store.js';
const PARTNER='1582134123793752236';
test('Logs : serveur officiel seulement, jamais le partenaire',()=>{
 assert.ok(isLogGuild(LOG_GUILD));assert.ok(!isLogGuild(PARTNER));assert.ok(!isLogGuild('123'));
 const s={config:{messageLogs:{on:true,channel:'L'}}};const m=(g,ch='a',bot=false)=>({guild:{id:g},channelId:ch,author:{id:'1',bot}});
 assert.ok(shouldLog(s,m(LOG_GUILD)));assert.ok(!shouldLog(s,m(PARTNER)));assert.ok(!shouldLog(s,m(LOG_GUILD,'L')),'pas de boucle dans le salon des logs');assert.ok(!shouldLog(s,m(LOG_GUILD,'a',true)),'pas les bots');
 assert.ok(!shouldLog({config:{messageLogs:{on:false,channel:'L'}}},m(LOG_GUILD)));
});
test('Logs : heure précise à la seconde (Bruxelles)',()=>{assert.equal(exactTime(Date.parse('2026-12-30T21:04:17Z')),'30/12/2026 22:04:17');});
test('Logs : un message supprimé garde son texte et son auteur',()=>{
 remember({id:'m1',author:{id:'7',tag:'bob'},channelId:'c',content:'salut',attachments:new Map(),createdTimestamp:1000});
 assert.equal(recall('m1').content,'salut');assert.ok(deletedEmbed(recall('m1'),{channelId:'c'}));assert.ok(deletedEmbed(null,{channelId:'c'}));
});
test('Logs : génération du salon, visible seulement par le staff',async()=>{
 const created=[];const sent=[];
 const guild={id:LOG_GUILD,roles:{everyone:{id:LOG_GUILD},cache:new Map([['r1',{id:'r1',name:'Modérateur'}],['r2',{id:'r2',name:'Membre'}]])},members:{me:{id:'bot',permissions:{has:()=>true}}},
  channels:{cache:new Map([['k',{id:'k',type:4,name:'🔒 STAFF'}]]),fetch:async()=>null,create:async o=>{const c={id:'L',...o,send:async p=>{sent.push(p);return {id:'x'};}};created.push(o);guild.channels.cache.set('L',c);return c;}}};
 const s=getGuild(LOG_GUILD);s.config={};
 const r=await generateLogChannel(guild);assert.ok(r.ok&&r.created);
 const ow=created[0].permissionOverwrites;assert.equal(created[0].parent,'k');
 assert.ok(ow.find(o=>o.id===LOG_GUILD).deny.length,'@everyone ne voit pas');assert.ok(ow.some(o=>o.id==='r1'));assert.ok(!ow.some(o=>o.id==='r2'));
 assert.equal(s.config.messageLogs.channel,'L');
 await onLogMessage({id:'z',guild,author:{id:'5',tag:'alice',bot:false,displayAvatarURL:()=>''},channelId:'gen',content:'coucou',attachments:new Map(),createdTimestamp:Date.now(),url:'u'});
 await flush('L');assert.equal(sent.length,2,'message de bienvenue + message enregistré');
});
