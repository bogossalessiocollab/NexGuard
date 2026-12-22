import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTime,parseFrequency,nextRun,describe,zonedToUtc,parseMention,upsert,buildPayload,scanScheduled,listView,itemView,modalFor,tzModal,handleScheduled,validTz,LATE_LIMIT,MAX_FAILS} from '../src/scheduled-messages.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {LIMITS,limitFor} from '../src/exclusive.js';

const TZ='Europe/Brussels';
const at=(y,m,d,h,mi)=>zonedToUtc(y,m,d,h,mi,TZ);
const json=x=>x?.toJSON?x.toJSON():x;

test('V34 : lecture de l’heure',()=>{
 assert.equal(parseTime('18:30'),'18:30');assert.equal(parseTime('9h'),'09:00');assert.equal(parseTime('9h05'),'09:05');assert.equal(parseTime('7'),'07:00');
 assert.equal(parseTime('24:00'),null);assert.equal(parseTime('12:60'),null);assert.equal(parseTime('midi'),null);assert.equal(parseTime(''),null);
});

test('V34 : fuseau de Bruxelles (heure d’hiver et d’été)',()=>{
 assert.equal(new Date(at(2027,1,15,18,0)).toISOString(),'2027-01-15T17:00:00.000Z');
 assert.equal(new Date(at(2027,7,15,18,0)).toISOString(),'2027-07-15T16:00:00.000Z');
 assert.ok(validTz('Europe/Paris'));assert.ok(!validTz('Lune/Base'));assert.ok(!validTz(''));
});

test('V34 : lecture de la fréquence',()=>{
 const now=at(2026,12,22,10,0);
 assert.deepEqual(parseFrequency('chaque jour',now,TZ).freq,{type:'daily'});
 assert.deepEqual(parseFrequency('',now,TZ).freq,{type:'daily'});
 assert.deepEqual(parseFrequency('tous les jours',now,TZ).freq,{type:'daily'});
 assert.deepEqual(parseFrequency('Lundi et jeudi',now,TZ).freq,{type:'weekly',days:[1,4]});
 assert.deepEqual(parseFrequency('dimanche, mercredi',now,TZ).freq,{type:'weekly',days:[3,0]});
 assert.deepEqual(parseFrequency('en semaine',now,TZ).freq,{type:'weekly',days:[1,2,3,4,5]});
 assert.deepEqual(parseFrequency('week-end',now,TZ).freq,{type:'weekly',days:[6,0]});
 assert.deepEqual(parseFrequency('mois 15',now,TZ).freq,{type:'monthly',day:15});
 assert.deepEqual(parseFrequency('toutes les 6 heures',now,TZ).freq,{type:'interval',every:6});
 assert.equal(parseFrequency('25/12/2026',now,TZ).freq.date,'2026-12-25');
 assert.equal(parseFrequency('1/2',now,TZ).freq.date,'2026-02-01');
 assert.ok(parseFrequency('31/02/2027',now,TZ).error);
 assert.ok(parseFrequency('mois',now,TZ).error);
 assert.ok(parseFrequency('toutes les 30 heures',now,TZ).error);
 assert.ok(parseFrequency('n’importe quand',now,TZ).error);
});

test('V34 : calcul du prochain envoi',()=>{
 const now=at(2026,12,22,10,0); // mardi 22 décembre 2026, 10:00
 assert.equal(nextRun({time:'18:00',freq:{type:'daily'}},now,TZ),at(2026,12,22,18,0));
 assert.equal(nextRun({time:'09:00',freq:{type:'daily'}},now,TZ),at(2026,12,23,9,0));
 assert.equal(nextRun({time:'10:00',freq:{type:'daily'}},now,TZ),at(2026,12,23,10,0),'jamais deux fois la même minute');
 assert.equal(nextRun({time:'09:00',freq:{type:'weekly',days:[1,4]}},now,TZ),at(2026,12,24,9,0));
 assert.equal(nextRun({time:'09:00',freq:{type:'weekly',days:[2]}},now,TZ),at(2026,12,29,9,0));
 assert.equal(nextRun({time:'12:00',freq:{type:'monthly',day:31}},at(2027,2,1,0,0),TZ),at(2027,2,28,12,0),'dernier jour du mois');
 assert.equal(nextRun({time:'12:00',freq:{type:'monthly',day:15}},now,TZ),at(2027,1,15,12,0));
 assert.equal(nextRun({time:'20:00',freq:{type:'once',date:'2026-12-25'}},now,TZ),at(2026,12,25,20,0));
 assert.equal(nextRun({time:'20:00',freq:{type:'once',date:'2026-12-20'}},now,TZ),null);
 assert.equal(nextRun({time:'08:00',freq:{type:'interval',every:6}},now,TZ),at(2026,12,22,14,0));
 assert.equal(nextRun({time:'08:00',freq:{type:'interval',every:6}},at(2026,12,22,1,0),TZ),at(2026,12,22,2,0));
 // Passage à l'heure d'été (28 mars 2027) : toujours 9:00 à Bruxelles.
 assert.equal(nextRun({time:'09:00',freq:{type:'daily'}},at(2027,3,27,12,0),TZ),at(2027,3,28,9,0));
 assert.equal(new Date(at(2027,3,28,9,0)).toISOString(),'2027-03-28T07:00:00.000Z');
});

test('V34 : descriptions lisibles',()=>{
 assert.equal(describe({time:'18:00',freq:{type:'daily'}}),'chaque jour à 18:00');
 assert.equal(describe({time:'09:00',freq:{type:'weekly',days:[1,2,3,4,5]}}),'du lundi au vendredi à 09:00');
 assert.equal(describe({time:'09:00',freq:{type:'weekly',days:[1,4]}}),'chaque lundi, jeudi à 09:00');
 assert.match(describe({time:'12:00',freq:{type:'monthly',day:31}}),/dernier jour/);
 assert.equal(describe({time:'20:00',freq:{type:'once',date:'2026-12-25'}}),'une seule fois, le 25/12/2026 à 20:00');
});

test('V34 : mentions',()=>{
 const guild={id:'G',roles:{cache:new Map([['111111111111111111',{id:'111111111111111111',name:'Annonces'}]])}};
 guild.roles.cache.find=f=>[...guild.roles.cache.values()].find(f);
 assert.equal(parseMention('',guild).mention,'');assert.equal(parseMention('@everyone',guild).mention,'everyone');assert.equal(parseMention('here',guild).mention,'here');
 assert.equal(parseMention('annonces',guild).mention,'111111111111111111');assert.equal(parseMention('<@&111111111111111111>',guild).mention,'111111111111111111');
 assert.ok(parseMention('222222222222222222',guild).error);assert.ok(parseMention('Inconnu',guild).error);
});

test('V34 : création, limite et date passée',()=>{
 const s={config:{}};const now=at(2026,12,22,10,0);
 const r=upsert(s,{text:'Réunion du staff à 20 h',time:'18:00',freq:'chaque jour'},{channel:'C',by:'U',now,max:2});
 assert.ok(r.ok);assert.equal(r.item.next,at(2026,12,22,18,0));assert.equal(r.item.paused,false);assert.equal(r.item.id,'1');
 const noCh=upsert(s,{text:'Sans salon',time:'9h',freq:'lundi'},{now,max:2});assert.ok(noCh.ok);assert.equal(noCh.item.paused,true,'sans salon : en pause');
 assert.match(upsert(s,{text:'Trop',time:'9h',freq:''},{now,max:2}).error,/Limite/);
 assert.match(upsert({config:{}},{text:'x',time:'20:00',freq:'20/12/2026'},{now}).error,/passées/);
 assert.equal(upsert({config:{}},{text:'x',time:'20:00',freq:'20/12'},{now,channel:'C'}).item.freq.date,'2027-12-20','sans année : la prochaine fois');
 assert.match(upsert({config:{}},{text:'',time:'20:00',freq:''},{now}).error,/vide/);
 assert.match(upsert({config:{}},{text:'x'.repeat(1801),time:'20:00',freq:''},{now}).error,/1800/);
 const ed=upsert(s,{text:'Réunion déplacée',time:'19:00',freq:'chaque jour',title:'Staff'},{id:'1',now,max:2});
 assert.ok(ed.ok);assert.equal(s.scheduled.length,2);assert.equal(ed.item.channel,'C');assert.equal(ed.item.title,'Staff');
 assert.equal(LIMITS.scheduled.normal,10);assert.equal(limitFor('scheduled','1582134123793752236'),25);assert.equal(limitFor('scheduled','999'),10);
});

test('V34 : contenu envoyé et mentions autorisées',()=>{
 const guild={name:'Studio',memberCount:1234};
 const p=buildPayload({text:'Bienvenue sur {server}, nous sommes {members} !',mention:''},guild,TZ,at(2026,12,22,10,0));
 assert.equal(p.content,`Bienvenue sur Studio, nous sommes ${(1234).toLocaleString('fr-FR')} !`);
 assert.deepEqual(p.allowedMentions,{parse:[]});
 const e=buildPayload({text:'Texte {date}',title:'Annonce',mention:'everyone'},guild,TZ,at(2026,12,22,10,0));
 assert.equal(e.content,'@everyone');assert.deepEqual(e.allowedMentions,{parse:['everyone']});assert.match(json(e.embeds[0]).description,/mardi 22 décembre/);
 const r=buildPayload({text:'Hey',mention:'111'},guild,TZ);assert.deepEqual(r.allowedMentions,{parse:[],roles:['111']});assert.equal(r.content,'<@&111>\nHey');
 assert.ok(buildPayload({text:'x'.repeat(1800),mention:'everyone'},guild,TZ).content.length<=2000);
});

function fakeGuild(id,{fail=false}={}){
 const sent=[];const ch={id:'C',send:async p=>{if(fail)throw new Error('Missing Access');sent.push(p);}};
 const guild={id,name:'Test',memberCount:10,channels:{cache:new Map([['C',ch]]),fetch:async k=>k==='C'?ch:null},members:{me:null}};
 return {guild,sent,client:{guilds:{cache:new Map([[id,guild]])}}};
}

test('V34 : envoi automatique, pas de doublon, message unique terminé',async()=>{
 const {guild,sent,client}=fakeGuild('V34A');const s=getGuild(guild.id);s.config={};s.scheduled=[];
 const t0=at(2026,12,22,10,0);
 upsert(s,{text:'Chaque jour',time:'18:00',freq:'chaque jour'},{channel:'C',now:t0});
 upsert(s,{text:'Noël',time:'18:00',freq:'22/12/2026'},{channel:'C',now:t0});
 assert.equal(await scanScheduled(client,at(2026,12,22,17,59)),0);
 assert.equal(await scanScheduled(client,at(2026,12,22,18,0)),2);
 assert.equal(await scanScheduled(client,at(2026,12,22,18,1)),0,'pas de deuxième envoi');
 assert.equal(sent.length,2);assert.equal(s.scheduled[0].next,at(2026,12,23,18,0));assert.equal(s.scheduled[0].sent,1);
 assert.equal(s.scheduled[1].paused,true);assert.equal(s.scheduled[1].done,true);
});

test('V34 : bot hors ligne trop longtemps → envoi manqué, pas de rattrapage en rafale',async()=>{
 const {guild,sent,client}=fakeGuild('V34B');const s=getGuild(guild.id);s.config={};s.scheduled=[];
 upsert(s,{text:'Rappel',time:'09:00',freq:'chaque jour'},{channel:'C',now:at(2026,12,22,8,0)});
 assert.equal(await scanScheduled(client,at(2026,12,22,9,0)+LATE_LIMIT+60e3),0);
 assert.equal(sent.length,0);assert.equal(s.scheduled[0].missed,1);assert.equal(s.scheduled[0].next,at(2026,12,23,9,0));
 // Petit retard (redémarrage de quelques minutes) : envoyé quand même.
 assert.equal(await scanScheduled(client,at(2026,12,23,9,5)),1);
});

test('V34 : pause automatique après plusieurs échecs',async()=>{
 const {guild,client}=fakeGuild('V34C',{fail:true});const s=getGuild(guild.id);s.config={};s.scheduled=[];
 upsert(s,{text:'Rappel',time:'08:00',freq:'toutes les 1 heures'},{channel:'C',now:at(2026,12,22,7,30)});
 for(let k=0;k<MAX_FAILS;k++)await scanScheduled(client,at(2026,12,22,8+k,0));
 assert.equal(s.scheduled[0].paused,true);assert.equal(s.scheduled[0].fails,MAX_FAILS);assert.match(s.scheduled[0].lastError,/Missing Access/);
});

test('V34 : vues dans les limites Discord, identifiants uniques',()=>{
 const s={config:{}};const now=at(2026,12,22,10,0);
 for(let k=0;k<10;k++)upsert(s,{text:`Message ${k} `+'x'.repeat(300),time:'18:00',freq:k%2?'lundi':'mois 3',title:k%3?'':'Titre'},{channel:'C',now,max:30});
 const check=v=>{const rows=v.components.map(json);assert.ok(rows.length<=5);const ids=[];
  for(const r of rows){assert.ok(r.components.length<=5);for(const c of r.components){if(c.customId)ids.push(c.customId);if(c.label)assert.ok(c.label.length<=80,c.label);
   for(const o of c.options||[]){assert.ok(o.label.length<=100);assert.ok(o.description.length<=100);}}}
  assert.equal(new Set(ids).size,ids.length,'customId en double');
  for(const e of v.embeds.map(json))assert.ok((e.description||'').length<=4096);};
 check(listView(null,s));check(itemView(null,s,s.scheduled[0]));check(itemView(null,s,s.scheduled[0],'',{confirmDelete:true}));
 for(const m of [modalFor(null),modalFor(s.scheduled[0]),tzModal(s)]){const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.components.length<=5);
  for(const r of j.components)for(const c of r.components)assert.ok(c.label.length<=45,c.label);}
 const home=view(null,{config:{},scheduled:s.scheduled},'accueil');const ids=home.components.map(json).flatMap(r=>r.components.map(c=>c.customId));
 assert.ok(ids.includes('ngsched:open'));assert.equal(new Set(ids).size,ids.length);
});

test('V34 : permissions vérifiées',async()=>{
 let msg='';const handled=await handleScheduled({customId:'ngsched:open',guildId:'V34D',memberPermissions:{has:()=>false},reply:async p=>{msg=p.content;}});
 assert.equal(handled,true);assert.match(msg,/Gérer le serveur/);
 assert.equal(await handleScheduled({customId:'ngcfg:page:accueil'}),false);
 // Création par la fenêtre : sans salon accessible, le message est créé en pause.
 const s=getGuild('V34E');s.config={};s.scheduled=[];let out=null;
 await handleScheduled({customId:'ngsched:submit:new',guildId:'V34E',guild:{id:'V34E',roles:{cache:new Map()},channels:{cache:new Map(),fetch:async()=>null}},user:{id:'U'},
  memberPermissions:{has:()=>true},fields:{getTextInputValue:k=>({text:'Coucou',time:'18:00',freq:'lundi jeudi',title:'',mention:''})[k]},
  isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,update:async p=>{out=p;}});
 assert.equal(s.scheduled.length,1);assert.equal(s.scheduled[0].paused,true);assert.match(out.content,/en pause/);
 // Une heure invalide n'enregistre rien.
 await handleScheduled({customId:'ngsched:submit:new',guildId:'V34E',guild:{id:'V34E',roles:{cache:new Map()},channels:{cache:new Map(),fetch:async()=>null}},user:{id:'U'},
  memberPermissions:{has:()=>true},fields:{getTextInputValue:k=>({text:'Coucou',time:'25h',freq:'',title:'',mention:''})[k]},
  isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,update:async p=>{out=p;}});
 assert.equal(s.scheduled.length,1);assert.match(out.content,/Heure invalide/);
 // Suppression en deux temps.
 await handleScheduled({customId:'ngsched:del:1',guildId:'V34E',guild:{id:'V34E'},user:{id:'U'},memberPermissions:{has:()=>true},isMessageComponent:()=>true,update:async p=>{out=p;}});
 assert.equal(s.scheduled.length,1);
 await handleScheduled({customId:'ngsched:delok:1',guildId:'V34E',guild:{id:'V34E',channels:{cache:new Map(),fetch:async()=>null}},user:{id:'U'},memberPermissions:{has:()=>true},isMessageComponent:()=>true,update:async p=>{out=p;}});
 assert.equal(s.scheduled.length,0);
});
