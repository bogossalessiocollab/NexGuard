import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,cleanUrl,fill,dmPayload,guildLimited,userRecent,_resetLimits,onWelcomeDmJoin,panelView,editModal,parseForm,handleWelcomeDm,
 DEFAULT_TEXT,DEFAULT_TITLE,GUILD_LIMIT,USER_COOLDOWN,MAX_TEXT} from '../src/welcome-dm.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label)assert.ok(b.label.length<=80,b.label);}}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);
  for(const f of j.fields||[]){assert.ok(f.name.length<=256);assert.ok(f.value.length<=1024,f.name);}}
 if(p.content)assert.ok(p.content.length<=2000);
 if(p.allowedMentions)assert.deepEqual(p.allowedMentions,{parse:[]});
}

test('V49 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('49.')||Number(VERSION.split('.')[0])>49);
 const h=HISTORY.find(x=>x.version==='49.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='49.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V49 : données abîmées réparées',()=>{
 const v=settings({welcomeDm:{on:'oui',embed:0,title:5,text:'x'.repeat(5000),link:{label:'Site',url:'http://pas-sur.fr'},sent:-3,failed:2.5,recent:{'123':5,'abc':1,'456':'x'}}});
 assert.deepEqual([v.on,v.embed,v.title,v.text.length,v.link,v.sent,v.failed],[false,true,'',MAX_TEXT,null,0,0]);
 assert.deepEqual(v.recent,{'123':5});
 assert.equal(settings({welcomeDm:[1]}).on,false);
 assert.equal(isActive({}),false);assert.equal(isActive({welcomeDm:{on:true}}),true);
});

test('V49 : liens acceptés seulement en https',()=>{
 assert.equal(cleanUrl('https://roblox.com/games/1'),'https://roblox.com/games/1');
 assert.equal(cleanUrl('discord.gg/abc'),'https://discord.gg/abc');
 assert.equal(cleanUrl(''),'');
 for(const bad of ['http://site.fr','javascript:alert(1)','https://a b.fr','ftp://x.fr','https://','https://'+'a'.repeat(600)])assert.equal(cleanUrl(bad),null,bad);
});

test('V49 : variables remplacées',()=>{
 const t=fill('{user} {pseudo} sur {server} ({membres}ᵉ)',{userId:'42',pseudo:'Léa',server:'BGYT',members:1234});
 assert.equal(t,`<@42> Léa sur BGYT (${(1234).toLocaleString('fr-FR')}ᵉ)`);
 assert.equal(fill('{membres}',{}),'?');
});

test('V49 : message envoyé (encadré, texte, bouton lien, serveur indiqué)',()=>{
 const g={id:'G',name:'Studio',memberCount:50,iconURL:()=>'icon.png'};
 const m={user:{id:'U'},displayName:'Tom'};
 const s={welcomeDm:{on:true}};
 let p=dmPayload(g,s,m);checkMessage(p);
 const e=json(p.embeds[0]);assert.equal(e.title,DEFAULT_TITLE.replace('{server}','Studio'));assert.match(e.description,/Tom/);assert.match(e.description,/50ᵉ/);
 assert.match(e.footer.text,/serveur Studio/);assert.equal(e.thumbnail,'icon.png');assert.deepEqual(p.components,[]);
 s.welcomeDm={on:true,embed:false,title:'Salut',text:'Lis le règlement {pseudo} @everyone',link:{label:'📜 Règlement',url:'https://exemple.fr/regles'}};
 p=dmPayload(g,s,m);checkMessage(p);assert.equal(p.embeds,undefined);
 assert.match(p.content,/^\*\*Salut\*\*/);assert.match(p.content,/Lis le règlement Tom/);assert.match(p.content,/-# Message automatique du serveur Studio/);
 assert.deepEqual(p.allowedMentions,{parse:[]},'jamais de mention, même avec @everyone dans le texte');
 const b=json(json(p.components[0]).components[0]);assert.equal(b.uRL??b.url,'https://exemple.fr/regles');assert.equal(b.customId,undefined,'bouton lien sans identifiant');
 s.welcomeDm={embed:false,text:'y'.repeat(MAX_TEXT),title:'t'.repeat(200)};assert.ok(dmPayload(g,s,m).content.length<=2000);
});

test('V49 : anti-spam par serveur et par membre',()=>{
 _resetLimits();
 for(let k=0;k<GUILD_LIMIT;k++)assert.equal(guildLimited('G',1000+k),false);
 assert.equal(guildLimited('G',2000),true,'11ᵉ message dans la minute refusé');
 assert.equal(guildLimited('H',2000),false,'chaque serveur a sa limite');
 assert.equal(guildLimited('G',1000+61000),false,'la minute suivante, ça repart');
 const v=settings({welcomeDm:{recent:{'1':0,'2':USER_COOLDOWN}}});
 assert.equal(userRecent(v,'2',USER_COOLDOWN+1000),true);
 assert.equal(userRecent(v,'1',USER_COOLDOWN+1000),false);assert.equal(v.recent['1'],undefined,'ancienne entrée nettoyée');
});

test('V49 : arrivée d’un membre',async()=>{
 _resetLimits();
 const s=getGuild('G49-join');s.config={};delete s.welcomeDm;
 const guild={id:'G49-join',name:'Studio',memberCount:10};
 const got=[];
 const mk=(id,{bot=false,closed=false}={})=>({guild,displayName:'M'+id,user:{id,bot},send:async p=>{if(closed)throw new Error('Cannot send messages to this user');got.push({id,p});}});
 assert.equal(await onWelcomeDmJoin(mk('1')),'off','désactivé par défaut');assert.equal(got.length,0);
 s.welcomeDm={on:true};
 assert.equal(await onWelcomeDmJoin(mk('99',{bot:true})),'bot');
 assert.equal(await onWelcomeDmJoin(mk('1'),1e12),'sent');assert.equal(got.length,1);assert.match(json(got[0].p.embeds[0]).description,/M1/);
 assert.equal(await onWelcomeDmJoin(mk('1'),1e12+3600e3),'recent','part et revient : pas de second message');
 assert.equal(await onWelcomeDmJoin(mk('2',{closed:true}),1e12),'failed');
 const v=settings(s);assert.deepEqual([v.sent,v.failed,v.skipped],[1,1,1]);assert.ok(v.lastFail);
 for(let k=3;k<3+GUILD_LIMIT;k++)await onWelcomeDmJoin(mk(String(k)),1e12+10);
 assert.equal(settings(s).skipped>=2,true,'raid : au-delà de 10 par minute, ignoré');
 assert.ok(got.length<=GUILD_LIMIT);
});

test('V49 : formulaire',()=>{
 const f=o=>k=>o[k]??'';
 assert.match(parseForm(f({text:'  '})).error,/vide/);
 assert.deepEqual(parseForm(f({title:' T ',text:'Bonjour'})),{title:'T',text:'Bonjour',link:null});
 assert.match(parseForm(f({text:'a',label:'Site'})).error,/texte et l’adresse/);
 assert.match(parseForm(f({text:'a',label:'Site',url:'http://x.fr'})).error,/https/);
 assert.deepEqual(parseForm(f({text:'a',label:'Site',url:'https://x.fr'})).link,{label:'Site',url:'https://x.fr'});
 const m=json(editModal({}));assert.ok(m.title.length<=45);assert.equal(m.customId,'ngwdm:save');
 for(const r of m.components){const t=r.components[0];assert.ok(t.label.length<=45,t.label);}
});

function inter(gid,{customId,perms=true,fields={},closed=false}={}){
 const out={replies:[],updates:[],modals:[],dms:[]};
 const logs=[];
 const guild={id:gid,name:'Studio',memberCount:5,channels:{cache:new Map([['LOGS',{send:async p=>{logs.push(p.content);}}]])}};
 const i={customId,guildId:gid,guild,user:{id:'A',toString:()=>'<@A>',send:async p=>{if(closed)throw new Error('closed');out.dms.push(p);}},member:{displayName:'Admin',user:{id:'A'}},
  memberPermissions:{has:()=>perms},deferred:false,isMessageComponent:()=>!customId.endsWith('save'),isModalSubmit:()=>customId.endsWith('save'),isFromMessage:()=>true,
  fields:{getTextInputValue:k=>fields[k]??''},reply:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);},showModal:async m=>{out.modals.push(m);}};
 return {i,out,logs};
}
const last=out=>out.updates.at(-1)||out.replies.at(-1);

test('V49 : parcours complet du staff',async()=>{
 const gid='G49-staff';const s=getGuild(gid);s.config={logs:'LOGS'};delete s.welcomeDm;
 let r=inter(gid,{customId:'ngcol:open'});assert.equal(await handleWelcomeDm(r.i),false,'autre module');
 r=inter(gid,{customId:'ngwdm:open',perms:false});await handleWelcomeDm(r.i);assert.match(r.out.replies[0].content,/Gérer le serveur/);assert.equal(r.out.replies[0].flags,64);
 r=inter(gid,{customId:'ngwdm:open'});await handleWelcomeDm(r.i);checkMessage(last(r.out));
 assert.deepEqual(ids(last(r.out)),['ngwdm:on','ngwdm:edit','ngwdm:fmt','ngwdm:reset','ngwdm:preview','ngwdm:test','ngcfg:page:bienvenue']);
 r=inter(gid,{customId:'ngwdm:on'});await handleWelcomeDm(r.i);assert.equal(s.welcomeDm.on,true);assert.match(last(r.out).content,/activé/);assert.ok(r.logs.some(l=>/activé/.test(l)));
 r=inter(gid,{customId:'ngwdm:edit'});await handleWelcomeDm(r.i);assert.equal(r.out.modals.length,1);
 r=inter(gid,{customId:'ngwdm:save',fields:{title:'Hey',text:'Bienvenue {pseudo}',label:'Site',url:'http://x'}});await handleWelcomeDm(r.i);assert.match(last(r.out).content,/https/);assert.equal(s.welcomeDm.text,'');
 r=inter(gid,{customId:'ngwdm:save',fields:{title:'Hey',text:'Bienvenue {pseudo}',label:'Site',url:'https://x.fr'}});await handleWelcomeDm(r.i);
 assert.deepEqual([s.welcomeDm.title,s.welcomeDm.text,s.welcomeDm.link],['Hey','Bienvenue {pseudo}',{label:'Site',url:'https://x.fr'}]);assert.ok(r.logs.some(l=>/modifié/.test(l)));
 r=inter(gid,{customId:'ngwdm:fmt'});await handleWelcomeDm(r.i);assert.equal(s.welcomeDm.embed,false);
 r=inter(gid,{customId:'ngwdm:preview'});await handleWelcomeDm(r.i);assert.match(r.out.replies[0].content,/Aperçu/);assert.match(r.out.replies[0].content,/Bienvenue Admin/);assert.equal(r.out.replies[0].flags,64);checkMessage(r.out.replies[0]);
 r=inter(gid,{customId:'ngwdm:test'});await handleWelcomeDm(r.i);assert.equal(r.out.dms.length,1);assert.match(r.out.replies[0].content,/Test envoyé/);assert.equal(settings(s).sent,0,'le test ne compte pas');
 r=inter(gid,{customId:'ngwdm:test',closed:true});await handleWelcomeDm(r.i);assert.match(r.out.replies[0].content,/fermés/);
 r=inter(gid,{customId:'ngwdm:reset'});await handleWelcomeDm(r.i);assert.deepEqual([s.welcomeDm.title,s.welcomeDm.text,s.welcomeDm.link],['','',null]);
 checkMessage(panelView(null,s));
});

test('V49 : bouton dans /config panneau → Bienvenue & rôles',()=>{
 const s=getGuild('G49-cfg');s.config={};s.welcomeDm={on:true};
 const p=view(null,s,'bienvenue');checkMessage(p);
 assert.ok(ids(p).includes('ngwdm:open'));assert.match(json(p.embeds[0]).description,/Message privé aux nouveaux.*actif/);
 assert.ok(DEFAULT_TEXT.length<=MAX_TEXT);
});
