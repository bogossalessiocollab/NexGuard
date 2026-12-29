// V47 — Stabilité 1 : correctifs trouvés en relisant les versions 42 à 46.
import test from 'node:test';
import assert from 'node:assert/strict';
import {settings as stickySettings,repost,_resetState,_setScheduler} from '../src/sticky-messages.js';
import {scanTempVoice,_reset as resetVoice} from '../src/temp-voice.js';
import {parseCount} from '../src/counting.js';
import {settings as arSettings,onAutoReply,testText,_resetCooldowns} from '../src/auto-replies.js';
import {settings as ideaSettings,pruneLast,createIdea,handleSuggestionsPlus} from '../src/suggestions-plus.js';
import {applySettings} from '../src/web.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

_setScheduler(()=>({}));
const gone=()=>Object.assign(new Error('Unknown Channel'),{code:10003});

test('V47 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('47.')||Number(VERSION.split('.')[0])>47);
 const h=HISTORY.find(x=>x.version==='47.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='47.0.0'));assert.ok(UPCOMING.length>=5);
 for(const u of UPCOMING)assert.ok(Number(u.version.split('.')[0])>47);
});

test('V47 : message épinglé — une panne passagère ne le met plus en pause, un salon supprimé si',async()=>{
 _resetState();
 const s=getGuild('G47-pin');s.config={};delete s.stickies;
 let mode='panne';
 const guild={id:'G47-pin',name:'S',members:{me:{id:'BOT'}},channels:{cache:new Map(),fetch:async()=>{throw mode==='panne'?new Error('Service Unavailable'):gone();}}};
 const v=stickySettings(s);v.list.push({id:1,channel:'C1',text:'Règles',style:'embed',on:true,delay:15,reposts:0,msgId:null});
 let r=await repost(guild,null,1);
 assert.equal(r.ok,false);assert.equal(v.list[0].on,true,'toujours actif : il réessaiera');assert.match(v.lastError.text,/nouvel essai/);
 mode='supprimé';
 r=await repost(guild,null,1);
 assert.equal(r.ok,false);assert.equal(v.list[0].on,false,'salon supprimé : mis en pause');assert.match(v.lastError.text,/supprimé.*pause/);
});

test('V47 : vocaux temporaires — un « Crée ta salle » supprimé est retiré de la liste',async()=>{
 resetVoice();
 const s=getGuild('G47-voc');const logs=[];let down=false;
 s.config={logs:'LOGS'};
 s.tempVoice={enabled:true,hubs:[{id:1,channel:'HUB1',name:'x',limit:0},{id:2,channel:'HUB2',name:'y',limit:0}],rooms:{}};
 const cache=new Map([['HUB2',{id:'HUB2',members:new Map()}],['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]]);
 const guild={id:'G47-voc',channels:{cache,fetch:async id=>{if(cache.has(id))return cache.get(id);throw down?new Error('Service Unavailable'):gone();}}};
 const client={guilds:{cache:new Map([[guild.id,guild]])}};
 await scanTempVoice(client,1e12);
 assert.deepEqual(s.tempVoice.hubs.map(h=>h.channel),['HUB2']);assert.equal(s.tempVoice.enabled,true);
 assert.match(s.tempVoice.lastError.text,/n°1 a été supprimé/);assert.ok(logs.some(l=>/n°1/.test(l)));
 // Panne passagère : rien n'est retiré.
 cache.delete('HUB2');down=true;
 await scanTempVoice(client,1e12);assert.deepEqual(s.tempVoice.hubs.map(h=>h.channel),['HUB2']);
 // Dernier « Crée ta salle » supprimé : le module se désactive.
 down=false;await scanTempVoice(client,1e12);
 assert.deepEqual(s.tempVoice.hubs,[]);assert.equal(s.tempVoice.enabled,false);assert.match(s.tempVoice.lastError.text,/désactivé/);
});

test('V47 : jeu du compteur — « 12. » est accepté, « 1.5 » toujours refusé',()=>{
 for(const [t,n] of [['12.',12],['12. bravo',12],['12...',12],['1.000',1000],['12',12]])assert.equal(parseCount(t),n,t);
 for(const t of ['1.5','12.a','1,5','12abc'])assert.equal(parseCount(t),null,t);
});

function arSetup(gid){
 _resetCooldowns();
 const s=getGuild(gid);s.config={};delete s.autoReplies;delete s.counting;
 const sent=[];
 const guild={id:gid,name:'S',memberCount:3,members:{me:{id:'BOT'}},channels:{cache:new Map()}};
 const msg=(content,channel='GEN')=>({guild,content,channelId:channel,webhookId:null,channel:{id:channel,parentId:null,send:async p=>{sent.push({channel,...p});return {id:'M'};},permissionsFor:()=>({has:()=>true})},
  author:{id:'U',bot:false,username:'u'},member:{displayName:'U',permissions:{has:()=>false},roles:{cache:new Set()}},reply:async p=>{sent.push({channel,...p});return {id:'R'};}});
 return {s,sent,msg};
}

test('V47 : réponses automatiques — jamais dans le salon du jeu du compteur',async()=>{
 const {s,sent,msg}=arSetup('G47-ar');
 const v=arSettings(s);v.enabled=true;v.list.push({id:1,triggers:['bonjour'],reply:'Salut !',match:'word',mode:'channel',on:true,channels:[],cooldown:0});
 s.counting={on:true,channel:'COMPTE'};
 assert.equal(await onAutoReply(msg('bonjour','COMPTE')),false);assert.equal(sent.length,0);
 assert.equal(await onAutoReply(msg('bonjour','GEN')),true);assert.equal(sent.length,1);
 s.counting.on=false;
 assert.equal(await onAutoReply(msg('bonjour','COMPTE')),true,'jeu désactivé : réponse normale');
});

test('V47 : « Tester un message » montre la réponse qui partirait vraiment dans ce salon',()=>{
 const v=arSettings({});v.enabled=true;
 v.list.push({id:1,triggers:['aide'],reply:'Réponse du salon support',match:'word',mode:'reply',on:true,channels:['SUPPORT'],cooldown:0},
  {id:2,triggers:['aide'.toUpperCase()+' moi','aide'],reply:'Réponse générale',match:'contains',mode:'reply',on:true,channels:[],cooldown:0});
 assert.match(testText(v,'aide',{channelId:'GEN'}),/n°2[\s\S]*partirait maintenant[\s\S]*Réponse générale/);
 assert.match(testText(v,'aide',{channelId:'SUPPORT'}),/n°1[\s\S]*partirait maintenant/);
 assert.match(testText(v,'aide',{channelId:'X',parentId:'SUPPORT'}),/n°1/,'catégorie autorisée');
 v.list[1].on=false;
 assert.match(testText(v,'aide',{channelId:'GEN'}),/n°1[\s\S]*pas \*\*dans ce salon\*\*/);
});

test('V47 : Suggestions+ — délais oubliés une fois terminés, identifiants piégés ignorés',async()=>{
 const v=ideaSettings({});v.cooldown=5;const now=1e12;
 v.last={A:now-60e3,B:now-6*60e3,C:'abc'};pruneLast(v,now);assert.deepEqual(Object.keys(v.last),['A']);
 assert.deepEqual(ideaSettings({suggestionsPlus:{last:[1]}}).last,{});
 // Une suggestion publiée garde bien le délai de son auteur.
 const s=getGuild('G47-idea');s.config={};s.suggestionsPlus={enabled:true,channel:'SUG',cooldown:5,list:[],last:{OLD:1}};
 const ch={id:'SUG',send:async()=>({id:'M1',url:'u'}),permissionsFor:()=>({has:()=>true})};
 const guild={id:'G47-idea',members:{me:{id:'BOT'}},channels:{cache:new Map([['SUG',ch]])}};
 const r=await createIdea(guild,s,{id:'U1',username:'u'},'Une idée assez longue pour passer',now);
 assert.equal(r.ok,true);assert.equal(s.suggestionsPlus.last.U1,now);assert.equal(s.suggestionsPlus.last.OLD,undefined);
 // « toString » n'est pas un statut : traité comme un réglage (réservé aux administrateurs).
 const out=[];
 const i={customId:'ngidea:toString:1',guildId:'G47-idea',guild,user:{id:'U2'},memberPermissions:{has:()=>false},member:{roles:{cache:new Set()}},
  isChatInputCommand:()=>false,isModalSubmit:()=>false,deferred:false,replied:false,reply:async p=>{out.push(p);},showModal:async()=>{out.push('modal');}};
 assert.equal(await handleSuggestionsPlus(i),true);assert.match(out[0].content,/Gérer le serveur/);
});

test('V47 : site web — un nom de réglage piégé (« toString ») est ignoré',()=>{
 const g={id:'G',channels:{cache:new Map([['c1',{id:'c1',name:'g',type:0}]])},roles:{cache:new Map()},members:{me:{}}};
 const s={config:{},protection:{}};
 const ch=applySettings(g,s,{channels:{toString:'c1',constructor:'c1'}});
 assert.deepEqual(ch,[]);assert.equal(Object.hasOwn(s.config,'toString'),false);assert.equal(typeof s.config.toString,'function');
});
