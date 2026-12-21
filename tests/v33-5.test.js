import test from 'node:test';
import assert from 'node:assert/strict';
import {isExclusive,boostOf,limitFor,parseColor,exclusiveJSON,OFFICIAL_GUILD,PARTNER_GUILDS,handleExclusive} from '../src/exclusive.js';
import {addFaq} from '../src/tickets-faq.js';
import {setTicketLimit} from '../src/server-settings.js';
test('V33.5 : seuls le serveur officiel et le partenaire sont exclusifs',()=>{
 assert.ok(isExclusive('1500230360448106747'));assert.ok(isExclusive('1582134123793752236'));assert.ok(!isExclusive('1573882940126011623'));assert.ok(!isExclusive(undefined));
 assert.equal(OFFICIAL_GUILD,'1500230360448106747');assert.deepEqual(PARTNER_GUILDS,['1582134123793752236']);
});
test('V33.5 : bonus ×2 et limites',()=>{
 assert.equal(boostOf('1500230360448106747',{config:{}}),2);assert.equal(boostOf('1500230360448106747',{config:{exclusiveBoost:false}}),1);assert.equal(boostOf('123',{config:{}}),1);
 assert.equal(limitFor('tickets','1582134123793752236'),10);assert.equal(limitFor('tickets','1'),5);
 const s={};for(let k=0;k<20;k++)addFaq(s,{keys:'m'+k,title:'t',answer:'a'},40);assert.equal(s.ticketFaq.length,20);
 const t={config:{}};for(let k=0;k<12;k++)setTicketLimit(t,1,10);assert.equal(t.config.ticketLimit,10);
});
test('V33.5 : couleur et commande',()=>{assert.equal(parseColor('#ff9900'),0xff9900);assert.equal(parseColor('rouge'),0xf1c40f);assert.equal(exclusiveJSON.name??exclusiveJSON.toJSON?.().name??'exclusif','exclusif');});
test('V33.5 : refus sur un serveur non partenaire',async()=>{let msg='';await handleExclusive({isChatInputCommand:()=>true,commandName:'exclusif',guildId:'999',reply:async p=>{msg=p.content;}});assert.match(msg,/réservée/);});
