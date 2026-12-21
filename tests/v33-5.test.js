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
import {onPartnerBan,onBridgeMessage,crossStatus,handleExclusiveButtons,scanExclusive} from '../src/exclusive.js';
import {getGuild} from '../src/store.js';
const OFF='1500230360448106747',PAR='1582134123793752236';
function world(){
 const sent={[OFF]:[],[PAR]:[]};const banned={[OFF]:new Map(),[PAR]:new Map()};const members={[OFF]:new Map(),[PAR]:new Map()};
 const guilds=new Map();
 for(const id of [OFF,PAR]){
  const ch={id:'log'+id,send:async p=>{sent[id].push(p);return {};},permissionsFor:()=>({has:()=>true})};
  guilds.set(id,{id,name:id===OFF?'Officiel':'Partenaire',ownerId:'owner',client:null,
   members:{me:{permissions:{has:()=>true}},fetch:async a=>{const k=typeof a==='object'&&a?.user?a.user:a;if(k===undefined)return members[id];const m=members[id].get(k);if(!m)throw new Error('x');return m;},ban:async u=>{banned[id].set(u,'r');}},
   bans:{fetch:async a=>{if(banned[id].has(a.user))return {reason:banned[id].get(a.user)};throw new Error('no');}},
   channels:{fetch:async()=>ch},roles:{cache:new Map()}});
 }
 const client={guilds:{cache:guilds}};for(const g of guilds.values())g.client=client;
 return {sent,banned,members,guilds,client};
}
test('V33.5 : bannissement partagé (alerte, auto, staff protégé, pas de boucle)',async()=>{
 const w=world();getGuild(PAR).config={logs:'logPAR',exclusiveBanSync:'alerte'};getGuild(OFF).config={logs:'logOFF'};
 const user={id:'U1',tag:'méchant#1',displayAvatarURL:()=>null};
 assert.equal(await onPartnerBan({guild:w.guilds.get(OFF),user,reason:'arnaque'}),1);
 assert.equal(w.sent[PAR].length,1);assert.equal(w.banned[PAR].size,0);
 getGuild(PAR).config.exclusiveBanSync='auto';
 await onPartnerBan({guild:w.guilds.get(OFF),user,reason:'arnaque'});assert.ok(w.banned[PAR].has('U1'));
 const before=w.sent[PAR].length;await onPartnerBan({guild:w.guilds.get(OFF),user,reason:'x'});assert.equal(w.sent[PAR].length,before);// déjà banni
 w.members[PAR].set('MOD',{id:'MOD',permissions:{has:()=>true}});await onPartnerBan({guild:w.guilds.get(OFF),user:{id:'MOD',tag:'mod'},reason:'x'});assert.ok(!w.banned[PAR].has('MOD'));
 assert.equal(await onPartnerBan({guild:{id:'999',name:'autre',client:w.client},user,reason:''}),0);
});
test('V33.5 : vérification croisée',async()=>{const w=world();w.banned[PAR].set('B','spam');w.members[PAR].set('M',{id:'M'});
 assert.deepEqual(await crossStatus(w.guilds.get(PAR),'B'),{banned:true,member:false,reason:'spam',bansUnknown:false});
 assert.equal((await crossStatus(w.guilds.get(PAR),'M')).member,true);assert.equal((await crossStatus(w.guilds.get(PAR),'Z')).member,false);});
test('V33.5 : pont entre staffs',async()=>{
 const w=world();getGuild(OFF).config={exclusiveBridge:'bridgeOFF'};getGuild(PAR).config={exclusiveBridge:'bridgePAR'};
 const m={guild:w.guilds.get(OFF),client:w.client,channelId:'bridgeOFF',author:{bot:false,username:'alex',displayAvatarURL:()=>null},member:{displayName:'Alex'},content:'Salut le partenaire',attachments:new Map(),react:async()=>{}};
 assert.equal(await onBridgeMessage(m),true);assert.equal(w.sent[PAR].length,1);
 assert.equal(await onBridgeMessage({...m,channelId:'autre'}),false);assert.equal(await onBridgeMessage({...m,author:{bot:true}}),false);
});
test('V33.5 : bouton de bannissement réservé aux modérateurs',async()=>{let r='';await handleExclusiveButtons({isButton:()=>true,customId:'ngex:ban:U',guildId:OFF,memberPermissions:{has:()=>false},reply:async p=>{r=p.content;}});assert.match(r,/Bannir des membres/);});
test('V33.5 : sauvegarde automatique quotidienne (remplace la précédente)',async()=>{
 const w=world();const g=w.guilds.get(OFF);g.roles={everyone:{id:OFF,permissions:{bitfield:0n}},cache:new Map()};g.channels.cache=new Map();
 const s=getGuild(OFF);s.config={};s.backups=[{name:'manuelle',data:{roles:[],channels:[]}}];
 await scanExclusive(w.client);assert.equal(s.backups.length,2);assert.ok(s.backups[1].auto);
 s.config.exclusiveBackupAt=0;await scanExclusive(w.client);assert.equal(s.backups.length,2);
});
