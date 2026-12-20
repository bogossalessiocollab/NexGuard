import test from 'node:test';
import assert from 'node:assert/strict';
import {REPLY_THEMES,REPLY_COUNT,TOOL_GROUPS,ALL_TOOLS,fillReply,replyByKey} from '../src/ticket-staff-v30.js';
import {parseDays,isSupportOpen,computeReport,brusselsParts} from '../src/tickets-plus.js';
import {trackAction,makeChallenge,restorePlan} from '../src/security-v30.js';
import {shouldRestart} from '../src/auto-update.js';
import {securityJSON} from '../src/security-v30.js';
import {v21JSON} from '../src/v21.js';

test('42 réponses rapides en 6 thèmes, valides pour les menus Discord',()=>{
 assert.equal(REPLY_THEMES.length,6);assert.ok(REPLY_COUNT>=40);
 for(const th of REPLY_THEMES){assert.ok(th.replies.length<=25);for(const r of th.replies)assert.ok(r.length>=10&&r.length<=1500,r);}
});
test('variables des réponses',()=>{assert.equal(fillReply('Salut {membre}, ici {staff} de {serveur} ({ticket})',{owner:'1',staff:'2',guild:'BGYT',number:'0007'}),'Salut <@1>, ici <@2> de BGYT (#0007)');});
test('clés des réponses : bibliothèque, serveur, perso',()=>{const s={config:{ticketReplies:['A']},staffReplies:{u:['P']}};
 assert.equal(replyByKey('b:0:0',s,'u'),REPLY_THEMES[0].replies[0]);assert.equal(replyByKey('s:0',s,'u'),'A');assert.equal(replyByKey('p:0',s,'u'),'P');assert.equal(replyByKey('b:9:9',s,'u'),null);});
test('outils du staff : 4 catégories, 25 max par menu, aucun doublon',()=>{
 assert.equal(Object.keys(TOOL_GROUPS).length,4);for(const g of Object.values(TOOL_GROUPS)){assert.ok(g.tools.length<=25);for(const [,l,d] of g.tools){assert.ok(l.length<=100&&d.length<=100);}}
 assert.equal(new Set(ALL_TOOLS).size,ALL_TOOLS.length);assert.ok(ALL_TOOLS.length>=30);});
test('jours du support',()=>{assert.deepEqual(parseDays('lun-ven'),[1,2,3,4,5]);assert.deepEqual(parseDays('sam-dim'),[6,7]);assert.deepEqual(parseDays('ven-lun'),[1,5,6,7]);assert.deepEqual(parseDays('lun,mer,ven'),[1,3,5]);assert.deepEqual(parseDays('tous'),[1,2,3,4,5,6,7]);assert.equal(parseDays('lundi-xyz'),null);});
test('horaires du support (heure de Bruxelles)',()=>{
 const lundi15hUTC=new Date(Date.UTC(2026,11,21,14,0));// lundi 15 h à Bruxelles
 assert.equal(brusselsParts(lundi15hUTC).day,1);
 assert.equal(isSupportOpen({start:9,end:18,days:[1,2,3,4,5]},lundi15hUTC),true);
 assert.equal(isSupportOpen({start:9,end:12,days:[1,2,3,4,5]},lundi15hUTC),false);
 assert.equal(isSupportOpen({start:22,end:6,days:[1]},new Date(Date.UTC(2026,11,21,22,30))),true);
 assert.equal(isSupportOpen(null),true);});
test('rapport hebdomadaire',()=>{const now=Date.UTC(2026,11,21,9);const d=86400e3;
 const s={tickets:{a:{created:now-d,status:'open',firstResponseAt:now-d+600000}},ticketHistory:{u:[{number:'1',created:now-2*d,closedAt:now-d,closedBy:'staff1',owner:'u',firstResponseAt:now-2*d+1200000},{number:'0',created:now-20*d,closedAt:now-19*d}]},ticketRatingLog:[{n:5,at:now-d},{n:3,at:now-d},{n:1,at:now-30*d}]};
 const r=computeReport(s,now);assert.equal(r.opened,2);assert.equal(r.closed,1);assert.equal(r.avgFirstResponse,15);assert.equal(r.avgRating,4);assert.equal(r.stillOpen,1);});
test('anti-nuke et mode raid : fenêtre glissante',()=>{const m=new Map();assert.equal(trackAction('k',1000,60000,m),1);assert.equal(trackAction('k',2000,60000,m),2);assert.equal(trackAction('k',61500,60000,m),2);assert.equal(trackAction('k',200000,60000,m),1);});
test('question de vérification',()=>{const c=makeChallenge(()=>0.5);assert.equal(c.answer,c.a+c.b);assert.ok(c.a>=1&&c.a<=9);});
test('restauration : seulement ce qui manque',()=>{const p=restorePlan({roles:[{name:'Membre'},{name:'VIP'}],channels:[{name:'général',type:0},{name:'vocal',type:2}]},{roles:['Membre'],channels:[{name:'général',type:0}]});assert.deepEqual(p.roles.map(r=>r.name),['VIP']);assert.deepEqual(p.channels.map(c=>c.name),['vocal']);});
test('mise à jour automatique : pas de boucle',()=>{const a='a'.repeat(40),b='b'.repeat(40);
 assert.equal(shouldRestart(a,a,null),false);assert.equal(shouldRestart(a,b,null),true);assert.equal(shouldRestart(a,b,{hash:b,at:Date.now()-60000}),false);assert.equal(shouldRestart(a,b,{hash:b,at:Date.now()-3600000}),true);assert.equal(shouldRestart(a,'',null),false);});
test('nouvelles commandes et sous-commandes',()=>{assert.deepEqual(securityJSON.map(c=>c.name),['verification','structure']);const p=v21JSON.find(c=>c.name==='protection');for(const n of ['antinuke','raidauto'])assert.ok(p.options.some(o=>o.name===n));});
