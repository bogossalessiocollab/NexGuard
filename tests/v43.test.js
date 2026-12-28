import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,normalize,parseTriggers,cleanReply,parseCooldown,conflict,matchRule,findMatch,fill,onCooldown,markSent,_resetCooldowns,
 panelView,ruleView,editModal,cooldownModal,tryModal,testText,onAutoReply,handleAutoReplies,MAX_RULES,MAX_TRIGGERS,REPLY_MAX,DEFAULT_COOLDOWN} from '../src/auto-replies.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label){assert.ok(b.label.length<=80,b.label);}
   if(b.options){assert.ok(b.options.length<=25);for(const o of b.options){assert.ok(o.label.length<=100&&o.label.length>0);if(o.description)assert.ok(o.description.length<=100);}}
   if(b.placeholder)assert.ok(b.placeholder.length<=150,b.placeholder);}}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.customId.startsWith('ngar:'));
 for(const r of j.components)for(const c of r.components){assert.ok(c.label.length<=45,c.label);if(c.value)assert.ok(c.value.length<=c.maxLength);}
}
const rule=(o={})=>({id:1,triggers:['règlement'],reply:'Le règlement est dans #regles',match:'word',mode:'reply',on:true,channels:[],cooldown:DEFAULT_COOLDOWN,uses:0,...o});

test('V43 : version publiée et feuille de route',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=43);
 const h=HISTORY.find(x=>x.version==='43.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='43.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V43 : réglages par défaut et données abîmées réparées',()=>{
 const v=settings({});assert.equal(v.enabled,false);assert.equal(v.ignoreTickets,true);assert.equal(v.ignoreStaff,false);assert.deepEqual(v.list,[]);
 assert.equal(isActive({}),false);
 const s={autoReplies:{enabled:true,list:[null,{triggers:[],reply:'x'},{triggers:['a b'],reply:'  '},{id:7,triggers:['salut'],reply:'Hey',match:'??',mode:'??',cooldown:-1,channels:'x'},{triggers:['yo'],reply:'ok'}]}};
 const w=settings(s);assert.equal(w.list.length,2);
 assert.deepEqual([w.list[0].match,w.list[0].mode,w.list[0].cooldown,w.list[0].on],['word','reply',DEFAULT_COOLDOWN,true]);assert.deepEqual(w.list[0].channels,[]);
 assert.equal(w.list[1].id,8,'un identifiant est donné aux réponses qui n’en ont pas');
 assert.ok(isActive(s));w.list.forEach(x=>x.on=false);assert.equal(isActive(s),false,'toutes en pause : inactif');
 assert.deepEqual(settings({autoReplies:[1]}).list,[]);
});

test('V43 : saisie du staff (déclencheurs, réponse, délai, doublons)',()=>{
 assert.equal(normalize('  Où est   le RÈGLEMENT ?! '),'ou est le reglement');
 assert.equal(normalize('C’est l\'heure'),'c est l heure');
 assert.deepEqual(parseTriggers('règlement, Les règles\nrègles ; REGLEMENT').triggers,['règlement','Les règles','règles'],'doublons retirés');
 assert.ok(parseTriggers('').error);assert.ok(parseTriggers('a').error);assert.ok(parseTriggers('?!').error);
 assert.ok(parseTriggers('x'.repeat(61)).error);
 assert.ok(parseTriggers(Array.from({length:MAX_TRIGGERS+1},(_,k)=>'mot'+k).join(',')).error);
 assert.ok(cleanReply('  ').error);assert.ok(cleanReply('x'.repeat(REPLY_MAX+1)).error);assert.equal(cleanReply(' Salut \n\n\n\n\nok ').text,'Salut \n\n\nok');
 assert.deepEqual(parseCooldown(''),{cooldown:DEFAULT_COOLDOWN});assert.deepEqual(parseCooldown('0'),{cooldown:0});
 for(const bad of ['-1','3601','1.5','abc'])assert.ok(parseCooldown(bad).error,bad);
 const v=settings({});v.list.push(rule({id:3}));
 assert.equal(conflict(v,['Règlement'])?.rule.id,3,'même mot à l’accent près');
 assert.equal(conflict(v,['règlement'],3),null,'on peut réenregistrer sa propre réponse');
 assert.equal(conflict(v,['ip']),null);
});

test('V43 : reconnaissance des déclencheurs (4 façons)',()=>{
 const w=rule({triggers:['règlement','comment avoir le rôle']});
 assert.equal(matchRule(w,'Où est le REGLEMENT ?'),'règlement');
 assert.equal(matchRule(w,'Comment avoir le rôle vip svp'),'comment avoir le rôle');
 assert.equal(matchRule(w,'les règlements'),null,'mot entier : pas le pluriel');
 assert.equal(matchRule(w,'reglementation'),null);
 assert.equal(matchRule({...w,match:'contains'},'la reglementation'),'règlement');
 const ex=rule({triggers:['ip'],match:'exact'});
 assert.equal(matchRule(ex,'IP ?'),'ip');assert.equal(matchRule(ex,'c’est quoi l ip'),null);
 const st=rule({triggers:['!aide'],match:'start'});
 assert.equal(matchRule(st,'!aide moi'),'!aide');assert.equal(matchRule(st,'aide'),'!aide','ponctuation ignorée');assert.equal(matchRule(st,'je veux de l aide'),null);
 assert.equal(matchRule(w,''),null);assert.equal(matchRule(w,'🙂🙂'),null);
 const v=settings({});v.list.push(rule({id:1,on:false}),rule({id:2,triggers:['reglement'],channels:['C1']}),rule({id:3,triggers:['règles']}));
 assert.equal(findMatch(v,'le règlement','C2'),null,'n°1 en pause, n°2 hors de ce salon');
 assert.equal(findMatch(v,'le règlement','C1').rule.id,2);
 assert.equal(findMatch(v,'le règlement','THREAD','C1').rule.id,2,'un fil hérite du salon parent');
 assert.equal(findMatch(v,'les règles','C9').rule.id,3);
});

test('V43 : variables et mentions sûres',()=>{
 const r=fill('Salut {membre} ({pseudo}) sur {SERVEUR}, salon {salon}, {membres} membres',{userId:'U1',name:'Léa',guildName:'Mon serveur',channelId:'C1',memberCount:1234});
 assert.match(r.content,/^Salut <@U1> \(Léa\) sur Mon serveur, salon <#C1>, 1.234 membres$/);assert.equal(r.mentionAuthor,true);
 assert.equal(fill('Bonjour',{}).mentionAuthor,false);
 assert.ok(fill('x'.repeat(1500)+'{membres}'.repeat(200),{memberCount:9999999}).content.length<=2000);
});

test('V43 : délai anti-spam par réponse et par salon',()=>{
 _resetCooldowns();const x=rule({id:5,cooldown:30});const now=1e12;
 assert.equal(onCooldown('G',x,'C',now),false);markSent('G',x,'C',now);
 assert.equal(onCooldown('G',x,'C',now+10e3),true);assert.equal(onCooldown('G',x,'C2',now+10e3),false,'autre salon : libre');
 assert.equal(onCooldown('G',x,'C',now+31e3),false);
 assert.equal(onCooldown('G',{...x,cooldown:0},'C',now),false);
});

test('V43 : vues et fenêtres dans les limites de Discord',()=>{
 const s={config:{}};const v=settings(s);v.enabled=true;
 for(let k=1;k<=MAX_RULES;k++)v.list.push(rule({id:k,triggers:Array.from({length:MAX_TRIGGERS},(_,j)=>'déclencheur très long numéro '+j+'-'+k),reply:'r'.repeat(REPLY_MAX),channels:Array.from({length:10},(_,j)=>'C'+j),uses:99999,lastAt:Date.now()}));
 v.lastError={at:Date.now(),text:'e'.repeat(200)};
 const p=panelView({id:'G'},s,'✅ ok');checkMessage(p);
 assert.deepEqual(ids(p),['ngar:pick','ngar:toggle','ngar:add','ngar:try','ngar:tix','ngar:staff','ngcfg:page:accueil']);
 assert.ok(json(p.components[1]).components.find(b=>b.customId==='ngar:add').disabled,'25 réponses : Ajouter grisé');
 const empty=panelView({id:'G'},{config:{}});checkMessage(empty);assert.ok(!ids(empty).includes('ngar:pick'),'pas de menu vide');
 for(const x of v.list.slice(0,2)){
  const r=ruleView({id:'G'},s,x);checkMessage(r);
  assert.deepEqual(ids(r),[`ngar:chs:${x.id}`,`ngar:edit:${x.id}`,`ngar:on:${x.id}`,`ngar:match:${x.id}`,`ngar:mode:${x.id}`,`ngar:cd:${x.id}`,`ngar:all:${x.id}`,`ngar:del:${x.id}`,'ngar:open']);
  const d=ruleView({id:'G'},s,x,'',{confirmDelete:true});checkMessage(d);assert.deepEqual(ids(d),[`ngar:delok:${x.id}`,`ngar:rule:${x.id}`]);
 }
 for(const m of [editModal(),editModal(v.list[0]),editModal(rule({id:99999,triggers:['x'.repeat(60)]})),cooldownModal(v.list[0]),tryModal()])checkModal(m);
 const cfg=view({id:'G43-view'},getGuild('G43-view'),'accueil');checkMessage(cfg);
 for(const k of ['ngar:open','ngidea:open','ngtrole:open','ngevt:open','ngapp:open','ngsched:open','ngstar:open'])assert.ok(ids(cfg).includes(k),k);
});

test('V43 : test d’un message sans rien envoyer',()=>{
 const v=settings({});assert.match(testText(v,'salut'),/Aucune réponse automatique/);
 v.list.push(rule({id:4,triggers:['ip du serveur'],reply:'L’IP est play.exemple.fr, {membre} !',channels:['C1']}));
 assert.match(testText(v,'Quelle est l’IP du serveur ?',{channelId:'C1',userId:'U'}),/désactivées/);
 v.enabled=true;
 const ok=testText(v,'Quelle est l’IP du serveur ?',{channelId:'C1',userId:'U'});assert.match(ok,/n°4/);assert.match(ok,/partirait maintenant/);assert.match(ok,/<@U>/);
 assert.match(testText(v,'IP du serveur',{channelId:'C2'}),/dans ce salon/);
 assert.match(testText(v,'bonjour'),/aucune réponse/);
 assert.ok(testText(v,'ip du serveur '+'x'.repeat(5000)).length<=2000);
});

// ---------- Messages des membres ----------
function msgSetup(gid,{perms=true,history=true,sendFails=false}={}){
 _resetCooldowns();
 const s=getGuild(gid);s.config={staffRole:'STAFF',logs:'LOGS'};s.tickets={TICKET:{owner:'U'}};delete s.autoReplies;
 const sent=[];
 const mkChannel=id=>({id,parentId:null,send:async p=>{if(sendFails)throw new Error('Missing Permissions');sent.push({where:id,...p});return {id:'M'};},
  permissionsFor:()=>{let n=0;return {has:()=>perms&&(history||++n<=2)};}  /* l'imitation donne la même valeur à toutes les permissions : la 3e vérifiée est « Lire l'historique » */});
 const guild={id:gid,name:'Serveur test',memberCount:42,members:{me:{id:'BOT'}},channels:{cache:new Map()}};
 const msg=(content,{channel='GEN',author='U',staff=false,bot=false}={})=>{const c=mkChannel(channel);return {guild,content,channelId:channel,channel:c,webhookId:null,
  author:{id:author,bot,username:'user'+author},member:{displayName:'Pseudo'+author,permissions:{has:()=>staff},roles:{cache:new Set()}},
  reply:async p=>{sent.push({where:channel,reply:true,...p});return {id:'R'};}};};
 return {s,guild,sent,msg};
}

test('V43 : NexGuard répond, une fois, sans mention de masse',async()=>{
 const {s,sent,msg}=msgSetup('G43-msg');
 assert.equal(await onAutoReply(msg('règlement ?')),false,'rien tant que ce n’est pas réglé');
 const v=settings(s);v.list.push(rule({id:1,reply:'@everyone Coucou {membre}, lis <#R> sur {serveur}'}),rule({id:2,triggers:['regles'],reply:'Deux'}));v.enabled=true;
 assert.equal(await onAutoReply(msg('Où est le règlement et les règles ?')),true);
 assert.equal(sent.length,1,'une seule réponse par message');assert.equal(sent[0].reply,true);
 assert.match(sent[0].content,/Coucou <@U>, lis <#R> sur Serveur test/);
 assert.deepEqual(sent[0].allowedMentions,{parse:[],users:['U'],repliedUser:false},'@everyone jamais envoyé');
 assert.equal(v.list[0].uses,1);assert.ok(v.list[0].lastAt);
 assert.equal(await onAutoReply(msg('règlement')),false,'délai anti-spam dans le même salon');
 assert.equal(await onAutoReply(msg('règlement',{channel:'AUTRE'})),true,'autre salon : répond');
 assert.equal(await onAutoReply(msg('règlement',{channel:'X2',bot:true})),false,'jamais aux bots');
 assert.equal(await onAutoReply(msg('',{channel:'X3'})),false);
 assert.equal(await onAutoReply(msg('règlement',{channel:'TICKET'})),false,'tickets ignorés par défaut');
 v.ignoreTickets=false;assert.equal(await onAutoReply(msg('règlement',{channel:'TICKET'})),true);
 v.ignoreStaff=true;assert.equal(await onAutoReply(msg('règlement',{channel:'S1',staff:true})),false,'staff ignoré');
 assert.equal(await onAutoReply(msg('règlement',{channel:'S1'})),true,'membres : réponse');
 v.list[0].mode='channel';v.list[0].reply='Sans mention';assert.equal(await onAutoReply(msg('règlement',{channel:'S2'})),true);
 const last=sent.at(-1);assert.equal(last.reply,undefined,'envoyé dans le salon');assert.deepEqual(last.allowedMentions.users,[]);
 v.enabled=false;assert.equal(await onAutoReply(msg('règlement',{channel:'S3'})),false);
});

test('V43 : permissions manquantes et envoi impossible notés, sans planter',async()=>{
 let {s,sent,msg}=msgSetup('G43-perm',{perms:false});let v=settings(s);v.list.push(rule());v.enabled=true;
 assert.equal(await onAutoReply(msg('règlement')),false);assert.equal(sent.length,0);assert.match(v.lastError.text,/Envoyer des messages/);
 ({s,sent,msg}=msgSetup('G43-hist',{history:false}));v=settings(s);v.list.push(rule());v.enabled=true;
 assert.equal(await onAutoReply(msg('règlement')),true);assert.equal(sent[0].reply,undefined,'sans historique : message simple');
 ({s,sent,msg}=msgSetup('G43-fail',{sendFails:true}));v=settings(s);v.list.push(rule({mode:'channel'}));v.enabled=true;
 assert.equal(await onAutoReply(msg('règlement')),false);assert.match(v.lastError.text,/Missing Permissions/);assert.equal(v.list[0].uses,0);
});

// ---------- Panneau ----------
function inter(gid,{customId,perms=true,values=[],fields=null,fromMessage=true}={}){
 const logs=[];const out={replies:[],updates:[],modals:[]};
 const guild={id:gid,name:'Serveur test',channels:{cache:new Map([['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]])}};
 const i={customId,values,guildId:gid,guild,channelId:'GEN',user:{id:'ADMIN',username:'admin',toString:()=>'<@ADMIN>'},member:{displayName:'Admin'},
  memberPermissions:{has:()=>perms},deferred:false,replied:false,
  isMessageComponent:()=>!fields,isModalSubmit:()=>!!fields,isFromMessage:()=>fromMessage,
  fields:{getTextInputValue:k=>fields?.[k]??''},
  showModal:async m=>{out.modals.push(json(m));},reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);}};
 return {i,out,logs};
}
const run=async(gid,o)=>{const r=inter(gid,o);assert.equal(await handleAutoReplies(r.i),true);return r;};

test('V43 : parcours complet du staff dans le panneau',async()=>{
 const gid='G43-panel';const s=getGuild(gid);s.config={logs:'LOGS'};delete s.autoReplies;
 assert.equal(await handleAutoReplies(inter(gid,{customId:'ngidea:open'}).i),false,'autre module : pas pour nous');
 let r=await run(gid,{customId:'ngar:open',perms:false});assert.match(r.out.replies[0].content,/Gérer le serveur/);
 r=await run(gid,{customId:'ngar:toggle'});assert.match(r.out.updates[0].content,/Ajoute d’abord/);assert.equal(settings(s).enabled,false);
 r=await run(gid,{customId:'ngar:add'});assert.equal(r.out.modals[0].customId,'ngar:save:new');
 r=await run(gid,{customId:'ngar:save:new',fields:{triggers:'a',reply:'x'}});assert.match(r.out.updates[0].content,/trop court.*Rien n’a été enregistré/);assert.equal(settings(s).list.length,0);
 r=await run(gid,{customId:'ngar:save:new',fields:{triggers:'règlement, les règles',reply:'Lis <#R>, {membre} !'}});
 assert.match(r.out.updates[0].content,/Réponse n°1 créée.*désactivées/);assert.ok(r.logs.some(l=>/créé la réponse automatique n°1/.test(l)));
 r=await run(gid,{customId:'ngar:save:new',fields:{triggers:'REGLEMENT',reply:'autre'}});assert.match(r.out.updates[0].content,/déjà le déclencheur de la réponse n°1/);
 r=await run(gid,{customId:'ngar:toggle'});assert.equal(settings(s).enabled,true);assert.ok(isActive(s));
 r=await run(gid,{customId:'ngar:pick',values:['1']});assert.ok(ids(r.out.updates[0]).includes('ngar:edit:1'));
 r=await run(gid,{customId:'ngar:edit:1'});assert.equal(r.out.modals[0].customId,'ngar:save:1');
 r=await run(gid,{customId:'ngar:save:1',fields:{triggers:'règlement, règles du serveur',reply:'Nouveau texte'}});
 const x=settings(s).list[0];assert.deepEqual(x.triggers,['règlement','règles du serveur']);assert.equal(x.reply,'Nouveau texte');assert.equal(settings(s).list.length,1);
 r=await run(gid,{customId:'ngar:match:1'});assert.equal(x.match,'contains');
 r=await run(gid,{customId:'ngar:mode:1'});assert.equal(x.mode,'channel');
 r=await run(gid,{customId:'ngar:on:1'});assert.equal(x.on,false);r=await run(gid,{customId:'ngar:on:1'});assert.equal(x.on,true);
 r=await run(gid,{customId:'ngar:chs:1',values:['C1','C2']});assert.deepEqual(x.channels,['C1','C2']);
 r=await run(gid,{customId:'ngar:all:1'});assert.deepEqual(x.channels,[]);
 r=await run(gid,{customId:'ngar:cd:1'});assert.equal(r.out.modals[0].customId,'ngar:cdsave:1');
 r=await run(gid,{customId:'ngar:cdsave:1',fields:{cooldown:'abc'}});assert.match(r.out.updates[0].content,/Rien n’a changé/);
 r=await run(gid,{customId:'ngar:cdsave:1',fields:{cooldown:'120'}});assert.equal(x.cooldown,120);
 r=await run(gid,{customId:'ngar:tix'});assert.equal(settings(s).ignoreTickets,false);
 r=await run(gid,{customId:'ngar:staff'});assert.equal(settings(s).ignoreStaff,true);
 r=await run(gid,{customId:'ngar:try'});assert.equal(r.out.modals[0].customId,'ngar:trysave');
 r=await run(gid,{customId:'ngar:trysave',fields:{message:'Les RÈGLES du serveur ?'}});assert.match(r.out.updates[0].content,/n°1.*\n✅ Elle partirait/);
 r=await run(gid,{customId:'ngar:del:1'});assert.deepEqual(ids(r.out.updates[0]),['ngar:delok:1','ngar:rule:1']);assert.equal(settings(s).list.length,1,'pas encore supprimée');
 r=await run(gid,{customId:'ngar:delok:1'});assert.equal(settings(s).list.length,0);assert.equal(settings(s).enabled,false);assert.ok(r.logs.some(l=>/supprimé la réponse automatique n°1/.test(l)));
 r=await run(gid,{customId:'ngar:on:1'});assert.match(r.out.updates[0].content,/introuvable/);
 r=await run(gid,{customId:'ngar:save:77',fields:{triggers:'salut',reply:'x'}});assert.match(r.out.updates[0].content,/introuvable/);
});

test('V43 : 25 réponses maximum',async()=>{
 const gid='G43-max';const s=getGuild(gid);s.config={};delete s.autoReplies;const v=settings(s);
 for(let k=1;k<=MAX_RULES;k++)v.list.push(rule({id:k,triggers:['mot'+k]}));
 let r=await run(gid,{customId:'ngar:add'});assert.equal(r.out.modals.length,0);assert.match(r.out.updates[0].content,/25 réponses maximum/);
 r=await run(gid,{customId:'ngar:save:new',fields:{triggers:'nouveau',reply:'x'}});assert.match(r.out.updates[0].content,/25 réponses maximum/);assert.equal(v.list.length,MAX_RULES);
});
