import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTicketNumber,ratingAverage,DEFAULT_REPLIES} from '../src/ticket-tools.js';
import {ticketV3JSON} from '../src/tickets-v3.js';
test('numérotation des tickets',()=>{const s={};assert.equal(nextTicketNumber(s),'0001');assert.equal(nextTicketNumber(s),'0002');});
test('note moyenne',()=>{assert.equal(ratingAverage([5,4,4]),4.3);assert.equal(ratingAverage([]),null);});
test('réponses rapides valides',()=>{for(const r of DEFAULT_REPLIES)assert.ok(r.length>0&&r.length<=500);});
test('/ticketpanel : 13 sous-commandes',()=>{assert.deepEqual(ticketV3JSON[0].options.map(o=>o.name),['staff','logs','publier','statut','categorie','personnaliser','escalade','questions','horaires','rapport','listenoire','limite','reponses']);});
import {sortOpenTickets,minutesBetween,TAGS,STATUSES,SLA_MINUTES} from '../src/ticket-tools.js';
import {rankAnnouncementChannels} from '../src/update-announcements.js';
test('tri des tickets ouverts par priorité puis ancienneté',()=>{const r=sortOpenTickets({a:{priority:'faible',created:1,status:'open'},b:{priority:'urgent',created:5,status:'open'},c:{priority:'urgent',created:2,status:'claimed'},d:{priority:'urgent',created:0,status:'closed'}});assert.deepEqual(r.map(x=>x[0]),['c','b','a']);});
test('délais',()=>{assert.equal(minutesBetween(0,180000),3);assert.equal(minutesBetween(0,null),null);assert.equal(SLA_MINUTES.urgent,15);assert.ok(Object.keys(TAGS).length<=25&&Object.keys(STATUSES).length<=25);});
test('patch notes : salon configuré, système, puis #annonces/#général, puis le premier salon possible',()=>{
 const ch=[{id:'1',name:'règles',text:true,canSend:false,position:0},{id:'2',name:'blabla',text:true,canSend:true,position:1},{id:'3',name:'💬・général',text:true,canSend:true,position:2},{id:'4',name:'vocal',text:false,canSend:true,position:3}];
 assert.deepEqual(rankAnnouncementChannels({},{systemChannelId:null},ch),['3','2']);
 assert.deepEqual(rankAnnouncementChannels({updateAnnouncementsChannel:'9'},{systemChannelId:'8'},ch),['9','8','3','2']);
 assert.deepEqual(rankAnnouncementChannels({updateAnnouncementsDisabled:true},{systemChannelId:'8'},ch),[]);});
test('menu des outils : 25 actions maximum',async()=>{const src=(await import('node:fs')).readFileSync(new URL('../src/ticket-tools.js',import.meta.url),'utf8');const n=(src.slice(src.indexOf('const TOOLS=['),src.indexOf('];',src.indexOf('const TOOLS=['))).match(/\n \['/g)||[]).length;assert.ok(n>=21&&n<=25,String(n));});
import {UPCOMING,VERSION} from '../src/release.js';
test('V40 : feuille de route V41 à V47 (V42+ sans annonce, au moins 5 versions)',()=>{assert.equal(UPCOMING.length,7);assert.ok(UPCOMING.length>=5);assert.deepEqual(UPCOMING.map(u=>u.version.split('.')[0]),['41','42','43','44','45','46','47']);assert.ok(UPCOMING.filter(u=>Number(u.version.split('.')[0])>=42).every(u=>u.silent));for(const u of UPCOMING){assert.ok(u.title.length<=80);assert.ok(u.details.length<=600);assert.ok(Number(u.version.split('.')[0])>Number(VERSION.split('.')[0]));}assert.ok(VERSION.startsWith('40.'));});
import {fillReply,staffAuthor,isAnonymous,OFFICIAL_NAME} from '../src/ticket-staff-v30.js';
test('V37.1 : réponses du staff au nom de NexGuard Officiel',()=>{
 const i={member:{displayName:'Alessio'},user:{username:'alessio',displayAvatarURL:()=>'u'},client:{user:{displayAvatarURL:()=>'bot'}}};
 assert.equal(isAnonymous({config:{}}),true);assert.equal(staffAuthor(i,{config:{}}).name,OFFICIAL_NAME);assert.equal(staffAuthor(i,{config:{ticketStaffAnonymous:false}}).name,'Alessio • Équipe');
 assert.equal(fillReply('Je suis {staff}',{staff:null,staffName:OFFICIAL_NAME}),'Je suis NexGuard Officiel');assert.equal(fillReply('Je suis {staff}',{staff:'42'}),'Je suis <@42>');
});
