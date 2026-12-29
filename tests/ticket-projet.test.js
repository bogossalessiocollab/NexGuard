import test from 'node:test';import assert from 'node:assert/strict';
import {projectTicketMessage,PROJECT_MESSAGE} from '../src/tickets-v3.js';
const OFF='1500230360448106747';
test('Ticket « Commander un projet » : message envoyé sur le serveur BGYT INC GAME STUDIO™',()=>{
 const m=projectTicketMessage(OFF,'projet','42');
 assert.ok(m.content.startsWith('👋 Bonjour <@42>, merci pour ta demande !'));
 assert.ok(!m.content.includes('{client}'));
 assert.deepEqual(m.allowedMentions,{parse:[],users:['42']},'seul le client est mentionné');
 for(const q of ['1. Roblox ou Unreal Engine 5 ?','7. Qui t\'a parrainé ? (pseudo, ou « personne »)','🔒 Ne donne jamais ton mot de passe, même à l\'équipe.'])assert.ok(m.content.includes(q),q);
 assert.ok(m.content.length<=2000);
 assert.doesNotMatch(PROJECT_MESSAGE,/promo|réduction|reduction|€|\$|%|\d+\s?(euros?|robux)/i);
});
test('Ticket « Commander un projet » : rien sur les autres serveurs ni les autres catégories',()=>{
 assert.equal(projectTicketMessage('1582134123793752236','projet','42'),null);
 assert.equal(projectTicketMessage('123','projet','42'),null);
 for(const cat of ['partenariat','question','signalement','moderation','autre'])assert.equal(projectTicketMessage(OFF,cat,'42'),null,cat);
});
