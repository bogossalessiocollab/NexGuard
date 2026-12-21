import test from 'node:test';
import assert from 'node:assert/strict';
import {tierOf,planRoles} from '../src/roles-organizer.js';
test('V33.7 : reconnaissance des rôles',()=>{
 assert.equal(tierOf('👑 Fondateur'),0);assert.equal(tierOf('Co-Fondateur'),0);assert.equal(tierOf('Gérant'),1);assert.equal(tierOf('Lead Developer'),1);
 assert.equal(tierOf('💻 Développeur'),2);assert.equal(tierOf('Scripteur Luau'),2);assert.equal(tierOf('🏗️ Builder'),3);assert.equal(tierOf('🎨 Designer'),3);
 assert.equal(tierOf('Sound Designer'),3);assert.equal(tierOf('Testeur'),3);assert.equal(tierOf('Membre'),-1);assert.equal(tierOf('Muted'),-1);
});
test('V33.7 : nouvel ordre, rôles au-dessus du bot et rôles de bot intouchés',()=>{
 const roles=[{id:'E',name:'@everyone',position:0},{id:'bot',name:'NexGuard',position:9,managed:true},{id:'own',name:'Owner',position:10},
  {id:'m',name:'Membre',position:8},{id:'b',name:'Builder',position:7},{id:'d',name:'Développeur',position:6,hoist:true},{id:'g',name:'Gérant',position:5},{id:'f',name:'Fondateur',position:4},{id:'t',name:'Testeur',position:3}];
 const p=planRoles(roles,9,'E');
 assert.deepEqual(p.positions.map(x=>[x.name,x.position]),[['Fondateur',8],['Gérant',7],['Développeur',6],['Builder',5],['Testeur',4],['Membre',3]]);
 assert.deepEqual(p.hoist.sort(),['b','f','g','t']);assert.deepEqual(p.locked,['Owner']);assert.ok(!p.positions.some(x=>x.id==='bot'||x.id==='own'||x.id==='E'));
});
