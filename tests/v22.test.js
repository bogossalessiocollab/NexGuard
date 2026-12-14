import test from 'node:test';
import assert from 'node:assert/strict';
import {parseChoices,validDate,nextBirthday,achievements,SUB_DESC,SUB_OPTIONS} from '../src/v22.js';
import {v4JSON} from '../src/v4.js';
test('choix de sondage : 2 à 10 options',()=>{assert.deepEqual(parseChoices('Pizza | Burger'),['Pizza','Burger']);assert.equal(parseChoices('Seul'),null);assert.equal(parseChoices(Array(11).fill('x').join('|')),null);});
test('dates d’anniversaire',()=>{assert.ok(validDate(29,2));assert.ok(!validDate(31,4));assert.ok(!validDate(30,2));
 const now=new Date(Date.UTC(2026,11,14,10));assert.equal(nextBirthday(14,12,now),Date.UTC(2026,11,14));assert.equal(nextBirthday(1,1,now),Date.UTC(2027,0,1));assert.equal(nextBirthday(20,12,now),Date.UTC(2026,11,20));});
test('succès calculés',()=>{const g={xp:{a:1500},activity:{a:{total:120}},rep:{},quests:{}};assert.equal(achievements({coins:0,bank:0,wins:0},g,'a').length,2);});
test('sous-commandes V4 : descriptions et options valides',()=>{
 for(const c of v4JSON){assert.ok(c.description.length<=100);for(const s of c.options){assert.ok(s.description.length>=1&&s.description.length<=100,c.name+' '+s.name);
  let opt=false;for(const o of s.options||[]){if(!o.required)opt=true;else assert.ok(!opt,`${c.name} ${s.name} : option obligatoire après une optionnelle`);}}}
 for(const [g,subs] of Object.entries(SUB_OPTIONS))for(const s of Object.keys(subs))assert.ok(v4JSON.find(c=>c.name===g).options.some(o=>o.name===s),g+' '+s);
 for(const [g,subs] of Object.entries(SUB_DESC))for(const s of Object.keys(subs))assert.ok(v4JSON.find(c=>c.name===g).options.some(o=>o.name===s),'desc '+g+' '+s);});
