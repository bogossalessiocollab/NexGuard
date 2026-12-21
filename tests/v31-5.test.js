import test from 'node:test';
import assert from 'node:assert/strict';
import {parseKeywords,matchFaq,addFaq,removeFaq,queuePosition,FAQ_MAX} from '../src/tickets-faq.js';
import {pendingMaintenance} from '../src/update-announcements.js';
import {MAINTENANCE} from '../src/release.js';
import {getToggle,flipToggle,modalFor} from '../src/server-settings.js';
test('V31.5 : mots-clés nettoyés',()=>{assert.deepEqual(parseKeywords('Remboursement, REMBOURSER ;a, paiement'),['remboursement','rembourser','paiement']);});
test('V31.5 : la FAQ trouve la meilleure réponse',()=>{
 const s={};addFaq(s,{keys:'remboursement, paiement',title:'Remboursement',answer:'Envoie ta facture.'});addFaq(s,{keys:'grade, rôle vip',title:'Grades',answer:'Va dans #boutique.'});
 assert.equal(matchFaq(s.ticketFaq,'Bonjour, je veux un rembourSEMENT de mon paiement')?.title,'Remboursement');
 assert.equal(matchFaq(s.ticketFaq,'comment avoir le rôle VIP ?')?.title,'Grades');
 assert.equal(matchFaq(s.ticketFaq,'bonjour'),null);
 assert.equal(matchFaq(s.ticketFaq,'mes grades ont disparu')?.title,'Grades');assert.equal(matchFaq(s.ticketFaq,'le rôle')?.title,undefined);
 assert.ok(removeFaq(s,s.ticketFaq[0].id));assert.equal(s.ticketFaq.length,1);
});
test('V31.5 : FAQ limitée et validée',()=>{const s={};assert.equal(addFaq(s,{keys:'',title:'x',answer:'y'}).ok,false);for(let k=0;k<FAQ_MAX;k++)assert.ok(addFaq(s,{keys:'mot'+k,title:'t',answer:'a'}).ok);assert.equal(addFaq(s,{keys:'plus',title:'t',answer:'a'}).ok,false);});
test('V31.5 : position dans la file',()=>{const t={a:{created:1,status:'open'},b:{created:2,status:'open',claimedBy:'x'},c:{created:3,status:'open'},d:{created:4,status:'open'}};assert.equal(queuePosition(t,'d'),2);assert.equal(queuePosition(t,'a'),0);});
test('V31.5 : maintenance annoncée une seule fois par id',()=>{assert.equal(MAINTENANCE.length,0);const cfg={maintenanceSent:['m1']};assert.deepEqual(pendingMaintenance(cfg,[{id:'m1'},{id:'m2'}]).map(m=>m.id),['m2']);});
test('V31.5 : nouveaux interrupteurs des tickets',()=>{const s={config:{}};for(const k of ['ping','dmtranscript','faq']){assert.equal(getToggle(s,k),true);assert.equal(flipToggle(s,k),false);}assert.equal(s.config.ticketPingStaff,false);assert.equal(s.config.ticketDmTranscript,false);assert.equal(s.config.ticketFaqOff,true);assert.ok(modalFor('faq',s));});
