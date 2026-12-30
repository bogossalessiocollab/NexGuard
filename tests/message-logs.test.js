import test from 'node:test';import assert from 'node:assert/strict';
import {exactTime,shouldLog,isLogGuild,remember,recall,deletedEmbed,logOverwrites,generateLogChannel,onLogMessage,flush,LOG_GUILD} from '../src/message-logs.js';
import {getGuild} from '../src/store.js';
const PARTNER='1582134123793752236';
test('Logs : disponible sur tous les serveurs, seulement si le staff l’a activé',()=>{
 assert.ok(isLogGuild(LOG_GUILD));assert.ok(isLogGuild(PARTNER));
 const s={config:{messageLogs:{on:true,channel:'L'}}};const m=(g,ch='a',bot=false)=>({guild:{id:g},channelId:ch,author:{id:'1',bot}});
 assert.ok(shouldLog(s,m(LOG_GUILD)));assert.ok(shouldLog(s,m(PARTNER)));assert.ok(!shouldLog({config:{}},m(PARTNER)),'pas activé = rien');assert.ok(!shouldLog(s,m(LOG_GUILD,'L')),'pas de boucle dans le salon des logs');assert.ok(!shouldLog(s,m(LOG_GUILD,'a',true)),'pas les bots');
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
import {importHistory,readHistory} from '../src/message-logs.js';
test('Logs : recopie des anciens messages, dans l’ordre, sans doublon ni bots',async()=>{
 const mk=(id,t,bot=false)=>({id,author:{id:bot?'b':'u'+id,tag:'u',bot,displayAvatarURL:()=>''},channelId:'gen',content:'msg '+id,attachments:new Map(),createdTimestamp:t,url:'u'});
 const hist=[mk('3',3000),mk('2',2000,true),mk('1',1000),mk('9',9e15)];
 const gen={id:'gen',type:0,rawPosition:1,messages:{fetch:async o=>o.before?new Map():new Map(hist.map(m=>[m.id,m]))}};
 const sent=[];const log={id:'L',type:0,send:async p=>{sent.push(p);return {};}};
 const guild={id:LOG_GUILD,members:{me:{id:'bot'}},channels:{cache:new Map([['gen',gen],['L',log]]),fetch:async id=>id?null:undefined}};
 const r=await readHistory(gen,5000);assert.deepEqual(r.map(m=>m.id),['1','3'],'chronologique, sans bot, sans les messages déjà journalisés');
 const s=getGuild(LOG_GUILD);s.config={messageLogs:{on:true,channel:'L',created:5000,import:{running:true}}};
 const imp=await importHistory(guild,{pause:0});assert.equal(imp.count,2);assert.ok(imp.finished);
 const n=sent.length;s.config.messageLogs.import.running=true;await importHistory(guild,{pause:0});
 assert.equal(sent.filter(p=>p.embeds?.some(e=>JSON.stringify(e).includes('Ancien message'))).length,1,'second passage : le salon déjà fait n’est pas recopié');
});

import {historyLines,packLines,runBackfill,voicePayload,ensureVoices,handleConfigExtra} from '../src/message-logs.js';
test('Historique : anciens messages recopiés du plus ancien au plus récent, sans les bots',async()=>{
 const mk=(id,t,txt,bot=false)=>({id,createdTimestamp:t,author:{id:'u'+id,bot},content:txt,attachments:new Map()});
 const lines=historyLines([mk('1',Date.parse('2026-12-30T10:00:01Z'),'a'),mk('2',2,'b',true)]);assert.equal(lines.length,1);assert.match(lines[0],/30\/12\/2026 11:00:01/);
 assert.equal(packLines(['x'.repeat(3000),'y'.repeat(3000)]).length,2);
 const sent=[];const G='bf1';const s=getGuild(G);
 const old=[mk('3',3000,'trois'),mk('1',1000,'un'),mk('2',2000,'deux'),mk('9',9e15,'après activation')];
 const src={id:'src',type:0,name:'general',messages:{fetch:async o=>o.before?new Map():new Map(old.map(m=>[m.id,m]))}};
 const log={id:'L',type:0,send:async p=>sent.push(p)};
 const guild={id:G,members:{me:{}},channels:{cache:new Map([['L',log],['src',src]]),fetch:async id=>id?(id==='L'?log:null):new Map([['L',log],['src',src]])}};
 s.config={messageLogs:{channel:'L',on:true,backfill:{running:true,done:[],count:0,before:5000}}};
 await runBackfill(guild,{pause:0});
 const text=JSON.stringify(sent);assert.ok(text.indexOf('un')<text.indexOf('deux')&&text.indexOf('deux')<text.indexOf('trois'));assert.ok(!text.includes('après activation'));
 assert.equal(s.config.messageLogs.backfill.running,false);assert.equal(s.config.messageLogs.backfill.count,3);
});
test('Vocal permanent : connexion muette, reconnexion automatique',async()=>{
 assert.deepEqual(voicePayload('g','c'),{op:4,d:{guild_id:'g',channel_id:'c',self_mute:true,self_deaf:true}});
 const sent=[];const G='vc1';getGuild(G).config={botVoice:{channel:'v',on:true}};
 const g={id:G,shard:{send:p=>sent.push(p)},members:{me:{voice:{channelId:null}}},channels:{cache:new Map([['v',{id:'v'}]]),fetch:async()=>null}};
 await ensureVoices({guilds:{cache:new Map([[G,g]])}});assert.equal(sent.length,1);
 g.members.me.voice.channelId='v';await ensureVoices({guilds:{cache:new Map([[G,g]])}});assert.equal(sent.length,1,'déjà connecté : rien à refaire');
});
