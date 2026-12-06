import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDuree,dureeTexte,announcementChannelId,slotPayout,dailyQuest,dayKey} from '../src/v21.js';
import {extraJSON,GROUPED} from '../src/extra.js';
test('parseDuree accepte les formats courants et refuse le reste',()=>{
 assert.equal(parseDuree('30m'),1800000);assert.equal(parseDuree('2h'),7200000);assert.equal(parseDuree('7j'),604800000);assert.equal(parseDuree('1sem'),604800000);assert.equal(parseDuree('10 min'),600000);
 for(const bad of ['','abc','0m','366j','5x',null])assert.equal(parseDuree(bad),null);
 assert.equal(dureeTexte(90061000),'1 j 1 h 1 min');});
test('patch notes : salon configuré, sinon salon système, sauf désactivation',()=>{
 assert.equal(announcementChannelId({updateAnnouncementsChannel:'1'},{systemChannelId:'2'}),'1');
 assert.equal(announcementChannelId({},{systemChannelId:'2'}),'2');
 assert.equal(announcementChannelId({updateAnnouncementsDisabled:true},{systemChannelId:'2'}),null);
 assert.equal(announcementChannelId({},{systemChannelId:null}),null);});
test('machine à sous : gains',()=>{
 assert.equal(slotPayout(['💎','💎','💎'],100),1000);assert.equal(slotPayout(['⭐','⭐','⭐'],100),500);
 assert.equal(slotPayout(['⭐','⭐','🍒'],100),150);assert.equal(slotPayout(['⭐','🍋','🍒'],100),0);});
test('quête quotidienne stable et bornée',()=>{
 const a=dailyQuest('123','2026-12-06');assert.deepEqual(a,dailyQuest('123','2026-12-06'));assert.ok([10,20,30,40].includes(a.target));assert.equal(a.coins,a.target*3);
 assert.match(dayKey(0),/^1970-01-01$/);});
test('/salon et /role remplacent les anciennes commandes sans perdre de fonction',()=>{
 for(const [cmd,map] of Object.entries(GROUPED)){const c=extraJSON.find(x=>x.name===cmd);assert.ok(c,cmd);assert.deepEqual(c.options.map(o=>o.name),Object.keys(map));for(const old of Object.values(map))assert.ok(!extraJSON.some(x=>x.name===old),old);}});
