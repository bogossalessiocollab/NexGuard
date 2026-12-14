import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTicketNumber,ratingAverage,DEFAULT_REPLIES} from '../src/ticket-tools.js';
import {ticketV3JSON} from '../src/tickets-v3.js';
test('numérotation des tickets',()=>{const s={};assert.equal(nextTicketNumber(s),'0001');assert.equal(nextTicketNumber(s),'0002');});
test('note moyenne',()=>{assert.equal(ratingAverage([5,4,4]),4.3);assert.equal(ratingAverage([]),null);});
test('réponses rapides valides',()=>{for(const r of DEFAULT_REPLIES)assert.ok(r.length>0&&r.length<=500);});
test('/ticketpanel : 7 sous-commandes',()=>{assert.deepEqual(ticketV3JSON[0].options.map(o=>o.name),['staff','logs','publier','statut','categorie','personnaliser','reponses']);});
