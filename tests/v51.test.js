import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {settings,isActive,mentionsOf,removedMentions,eligible,excerpt,onGhostDelete,onGhostUpdate,panelView,handleGhostPing,_resetGhost,deletedByOther,DELAYS,NOTIFY,MAX_RECENT} from '../src/ghost-ping.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkPayload(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c)if(b.label)assert.ok(b.label.length<=80,b.label);}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);for(const f of j.fields||[]){assert.ok(f.name.length<=256);assert.ok(f.value.length<=1024,f.name);}}
 if(p.content)assert.ok(p.content.length<=2000);
}

let gid=9100;
function setup(cfg={}){
 const id=String(++gid);const s=getGuild(id);s.config={logs:'500'};s.ghostPing={on:true,...cfg};
 const logs=[],chan=[],dms=[];
 const guild={id,name:'Serveur test',members:{me:{permissions:{has:()=>false}}},channels:{cache:{get:x=>x==='500'?{send:p=>{logs.push(p);return Promise.resolve({});}}:null}}};
 const client={users:{cache:{get:u=>({id:u,send:p=>{dms.push({u,p});return Promise.resolve({});}})}}};
 const channel={send:p=>{chan.push(p);return Promise.resolve({delete:()=>Promise.resolve()});}};
 return {id,s,guild,client,channel,logs,chan,dms};
}
const users=(...l)=>new Map(l.map(u=>[u.id,u]));
function msg(env,{author='1',mentions={},content='coucou',age=5000,now=1_000_000,staff=false,bot=false,partial=false}={}){
 return {guild:env.guild,client:env.client,channel:env.channel,channelId:'700',partial,content,author:{id:author,username:'Pseudo',bot},
  createdTimestamp:now-age,member:{permissions:{has:()=>staff}},mentions:{users:users(...(mentions.users||[])),roles:users(...(mentions.roles||[])),everyone:!!mentions.everyone}};
}
const NOW=1_000_000;

test('V51 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('51.')||Number(VERSION.split('.')[0])>51);
 const h=HISTORY.find(x=>x.version==='51.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='51.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V51 : réglages par défaut et valeurs invalides corrigées',()=>{
 const s={ghostPing:{on:'oui',delay:7,notify:'x',recent:[{author:'1',channel:'2',at:5},{author:'a'},null]}};
 const v=settings(s);
 assert.equal(v.on,false);assert.equal(v.delay,60);assert.equal(v.notify,'channel');assert.equal(v.edits,true);assert.equal(v.ignoreStaff,false);
 assert.equal(v.recent.length,1);assert.equal(isActive(s),false);
 assert.ok(DELAYS.includes(60));assert.ok(NOTIFY.both);
});

test('V51 : mentions retenues (ni soi-même, ni les bots, ni le rôle @everyone)',()=>{
 const env=setup();
 const m=msg(env,{mentions:{users:[{id:'1'},{id:'2'},{id:'3',bot:true}],roles:[{id:env.id},{id:'40'}],everyone:true}});
 assert.deepEqual(mentionsOf(m),{users:['2'],roles:['40'],everyone:true});
 const r=removedMentions(msg(env,{mentions:{users:[{id:'2'},{id:'4'}]}}),msg(env,{mentions:{users:[{id:'4'}]}}));
 assert.deepEqual(r,{users:['2'],roles:[],everyone:false});
});

test('V51 : conditions (délai, bots, staff, exclusion temporaire, message non chargé)',()=>{
 const env=setup();const v=settings(env.s);
 assert.equal(eligible(msg(env,{age:5000}),v,NOW),true);
 assert.equal(eligible(msg(env,{age:61000}),v,NOW),false,'trop tard');
 assert.equal(eligible(msg(env,{bot:true}),v,NOW),false);
 assert.equal(eligible(msg(env,{partial:true}),v,NOW),false);
 assert.equal(eligible(msg(env,{staff:true}),v,NOW),true,'staff vérifié par défaut');
 v.ignoreStaff=true;assert.equal(eligible(msg(env,{staff:true}),v,NOW),false);
 const m=msg(env);m.member.communicationDisabledUntilTimestamp=NOW+60000;assert.equal(eligible(m,v,NOW),false,'membre exclu = supprimé par la modération');
});

test('V51 : message supprimé avec une mention → signalé dans le salon et les journaux, sans notification',async()=>{
 _resetGhost();const env=setup();
 const ok=await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]},content:'@everyone hé ```x'}),{now:NOW,wait:0});
 assert.equal(ok,true);
 assert.equal(env.chan.length,1);assert.match(env.chan[0].content,/<@1>.*<@2>/s);assert.deepEqual(env.chan[0].allowedMentions,{parse:[]});
 assert.equal(env.logs.length,1);assert.match(env.logs[0].content,/Mention fantôme/);assert.ok(!env.logs[0].content.includes('```'));assert.ok(!/@everyone hé/.test(env.logs[0].content),'@everyone désamorcé');
 assert.equal(env.dms.length,0);
 const v=settings(env.s);assert.equal(v.count,1);assert.equal(v.recent[0].author,'1');
});

test('V51 : pas de signalement sans mention, désactivé, ou trop tard',async()=>{
 _resetGhost();const env=setup();
 assert.equal(await onGhostDelete(msg(env),{now:NOW,wait:0}),false);
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]},age:400000}),{now:NOW,wait:0}),false);
 env.s.ghostPing.on=false;
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]}}),{now:NOW,wait:0}),false);
 assert.equal(env.chan.length+env.logs.length,0);
});

test('V51 : message privé aux mentionnés et anti-spam',async()=>{
 _resetGhost();const env=setup({notify:'dm'});
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'},{id:'3'}]}}),{now:NOW,wait:0}),true);
 assert.equal(env.dms.length,2);assert.equal(env.chan.length,0);assert.match(env.dms[0].p.content,/Serveur test/);
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]}}),{now:NOW+3000,wait:0}),false,'1 signalement / 10 s');
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]}}),{now:NOW+20000,wait:0}),true);
 assert.equal(env.dms.length,2,'1 message privé / 10 min vers la même personne');
});

test('V51 : supprimé par un modérateur (journal d’audit) → pas signalé',async()=>{
 _resetGhost();const env=setup();
 env.guild.members.me.permissions={has:()=>true};
 env.guild.fetchAuditLogs=async()=>({entries:new Map([['e1',{id:'e1',target:{id:'1'},extra:{channel:{id:'700'},count:1},createdTimestamp:Date.now()}]])});
 assert.equal(await onGhostDelete(msg(env,{mentions:{users:[{id:'2'}]}}),{now:NOW,wait:0}),false);
 // Entrée regroupée déjà vue dont le compteur augmente : supprimé par un modérateur aussi.
 let count=1;env.guild.fetchAuditLogs=async()=>({entries:[{id:'e2',target:{id:'1'},extra:{channel:{id:'700'},count},createdTimestamp:0}]});
 const m=msg(env,{mentions:{users:[{id:'2'}]}});
 assert.equal(await deletedByOther(m,{wait:0}),false,'ancienne entrée vue pour la première fois');
 count=2;assert.equal(await deletedByOther(m,{wait:0}),true);
 assert.equal(await deletedByOther(m,{wait:0}),false,'compteur inchangé : supprimé par l’auteur');
});

test('V51 : mention retirée en modifiant le message',async()=>{
 _resetGhost();const env=setup();
 const before=msg(env,{mentions:{roles:[{id:'40'}]}});const after=msg(env,{content:'rien'});
 assert.equal(await onGhostUpdate(before,after,{now:NOW}),true);assert.match(env.chan[0].content,/<@&40>.*modifiant/s);
 _resetGhost();env.s.ghostPing.edits=false;
 assert.equal(await onGhostUpdate(before,after,{now:NOW}),false);
 env.s.ghostPing.edits=true;
 assert.equal(await onGhostUpdate({...before,partial:true},after,{now:NOW}),false,'ancien message inconnu');
});

test('V51 : extrait sûr',()=>{
 assert.equal(excerpt('a'.repeat(400)).length,300);
 assert.ok(!excerpt('```js').includes('```'));
 assert.ok(!excerpt('@here').startsWith('@here'));
});

test('V51 : panneau et boutons (limites Discord, permission)',async()=>{
 const env=setup();
 checkPayload(panelView(env.guild,env.s));
 for(let k=0;k<MAX_RECENT+2;k++)settings(env.s).recent.push({author:'1',channel:'2',at:k,kind:'delete',targets:3});
 checkPayload(panelView(env.guild,env.s,'x'.repeat(1500)));
 const p=view(env.guild,env.s,'moderation');checkPayload(p);assert.ok(ids(p).includes('ngghost:open'));
 let replied=null;
 const denied={customId:'ngghost:on',guildId:env.id,memberPermissions:{has:()=>false},reply:async x=>{replied=x;}};
 assert.equal(await handleGhostPing(denied),true);assert.match(replied.content,/Gérer le serveur/);assert.equal(env.s.ghostPing.on,true);
 let updated=null;
 const mk=id=>({customId:id,guildId:env.id,guild:env.guild,user:{toString:()=>'<@9>'},memberPermissions:{has:()=>true},isMessageComponent:()=>true,update:async x=>{updated=x;}});
 await handleGhostPing(mk('ngghost:on'));assert.equal(env.s.ghostPing.on,false);checkPayload(updated);
 await handleGhostPing(mk('ngghost:delay'));assert.equal(env.s.ghostPing.delay,120);
 await handleGhostPing(mk('ngghost:notify'));assert.equal(env.s.ghostPing.notify,'dm');
 await handleGhostPing(mk('ngghost:staff'));assert.equal(env.s.ghostPing.ignoreStaff,true);
 await handleGhostPing(mk('ngghost:edits'));assert.equal(env.s.ghostPing.edits,false);
 await handleGhostPing(mk('ngghost:open'));checkPayload(updated);
 assert.equal(await handleGhostPing({customId:'ngcfg:x'}),false);
});

// Garde-fou : la V50.1 appelait dans index.js des fonctions jamais importées (startVoiceKeeper, handleVoiceButtons…),
// ce qui empêchait le bot de démarrer alors que « node --check » passait. Chaque fonction appelée doit exister.
test('V51 : index.js n’appelle aucune fonction non importée (le bot doit pouvoir démarrer)',()=>{
 const src=fs.readFileSync(new URL('../src/index.js',import.meta.url),'utf8');
 const known=new Set();
 for(const m of src.matchAll(/import\s*\{([^}]*)\}\s*from/g))for(const part of m[1].split(','))
  {const name=part.trim().split(/\s+as\s+/).pop().trim();if(name)known.add(name);}
 for(const m of src.matchAll(/import\s+(\w+)\s*(?:,|from)/g))known.add(m[1]);
 for(const m of src.matchAll(/\b(?:function|const|let|var|class)\s+(\w+)/g))known.add(m[1]);
 for(const m of src.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=/g))for(const part of m[1].split(','))known.add(part.split(':').pop().trim());
 const missing=new Set();
 for(const m of src.matchAll(/(?<![\w.$])((?:handle|on|scan|start|resume|track|log|check|announce|run|register|send|update|add|award|moderate)[A-Z]\w*)\s*\(/g))
  if(!known.has(m[1]))missing.add(m[1]);
 assert.deepEqual([...missing],[],'fonctions appelées sans import : '+[...missing].join(', '));
});
