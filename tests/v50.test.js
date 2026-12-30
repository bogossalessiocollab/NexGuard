import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMessage,checkDomain,extractDomains,cleanDomain,skeleton,distance,defang,settings,isActive,addDomains,removeDomains,
 onPhishingMessage,panelView,MODALS,handlePhishing,_resetHits,SANCTIONS,MAX_DOMAINS} from '../src/anti-phishing.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkPayload(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c)if(b.label)assert.ok(b.label.length<=80,b.label);}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);for(const f of j.fields||[]){assert.ok(f.name.length<=256);assert.ok(f.value.length<=1024,f.name);}}
 if(p.content)assert.ok(p.content.length<=2000);
}

test('V50 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('50.')||Number(VERSION.split('.')[0])>50);
 const h=HISTORY.find(x=>x.version==='50.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='50.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V50 : liens d’arnaque reconnus',()=>{
 const bad=['https://discord-nitro.gift/abc','https://dlscord.com/gift','https://disc0rd-app.com','http://discorcl.gg/x','https://steamcommunlty.com/tradeoffer',
  'https://stearncommunity.ru','https://discord.com.verify-login.ru/','https://steam-gift.com','freenitro.ru','https://discordgift.site/ABCD',
  'https://d\u0456scord.com/x','https://roblox-free-robux.com','https://www.robiox.com/games','https://steamcommunity.com-trade.ru',
  '[Nitro offert](https://discordapp.gifts/xyz)','https://dicsord.com','https://discordnitro.store','<https://DISCORD-NITRO.GIFT/abc>','https://user@dlscord.com/'];
 for(const b of bad)assert.ok(checkMessage(b),`devrait être bloqué : ${b}`);
});

test('V50 : vrais sites jamais bloqués',()=>{
 const good=['https://discord.com/channels/1/2','https://discord.gift/abc','https://cdn.discordapp.com/a.png','https://store.steampowered.com','https://www.roblox.com/games/1',
  'https://discord.js.org','https://top.gg','https://disboard.org','https://discordbotlist.com','https://youtube.com/watch?v=1','https://google.com.au','https://nitro-pdf.com',
  'https://steamdb.info','https://discogs.com','https://github.com/x','salut ça va ?','fichier.txt et index.js','https://paypal.com.au','https://www.epicgames.com/store',
  'https://discordservers.com','https://discover.com','https://nitrotype.com','version 1.2.3','https://discord.gg/abc','Rejoins https://discord.gg/abc pour le Nitro gratuit'];
 for(const g of good)assert.equal(checkMessage(g),null,`ne doit pas être bloqué : ${g}`);
});

test('V50 : message type « Nitro gratuit » avec un lien inconnu',()=>{
 assert.match(checkMessage('Free Nitro for everyone https://some-random.xyz/claim').reason,/arnaque/);
 assert.match(checkMessage('@everyone steam gift 50$ https://bit-site.xyz').reason,/arnaque/);
 assert.equal(checkMessage('regarde mon site https://some-random.xyz'),null);
});

test('V50 : listes du staff (bloqués et autorisés)',()=>{
 assert.equal(checkDomain('mon-arnaque.fr',{blocked:['mon-arnaque.fr']}).reason,'site bloqué par le staff');
 assert.ok(checkDomain('a.mon-arnaque.fr',{blocked:['mon-arnaque.fr']}),'sous-domaine bloqué aussi');
 assert.equal(checkDomain('discord-nitro.gift',{safe:['discord-nitro.gift']}),null);
 const v=settings({});
 let r=addDomains(v,'blocked','https://arnaque.xyz/abc discord.com pas_un_site');
 assert.deepEqual(r.added,['arnaque.xyz']);assert.equal(r.refused.length,2,'site officiel et texte invalide refusés');
 r=addDomains(v,'safe','arnaque.xyz');assert.deepEqual(v.blocked,[]);assert.deepEqual(v.safe,['arnaque.xyz'],'passe d’une liste à l’autre');
 assert.deepEqual(removeDomains(v,'arnaque.xyz rien.fr'),['arnaque.xyz']);assert.deepEqual(v.safe,[]);
 for(let k=0;k<MAX_DOMAINS+5;k++)r=addDomains(v,'blocked',`site${k}.com`);
 assert.equal(v.blocked.length,MAX_DOMAINS);assert.equal(r.full,true);
});

test('V50 : outils (adresses, squelette, distance, désamorçage)',()=>{
 assert.equal(cleanDomain('HTTPS://www.Exemple.COM:8080/x?y'),'exemple.com');
 assert.equal(cleanDomain('pas un site'),null);assert.equal(cleanDomain('a..b.com'),null);assert.equal(cleanDomain('1.2.3'),null);
 assert.equal(skeleton('disc0rd'),skeleton('discord'));assert.equal(skeleton('stearncommunity'),skeleton('steamcommunity'));
 assert.equal(distance('dicsord','discord'),1);assert.equal(distance('discord','discord'),0);
 assert.equal(defang('a.b.com'),'a[.]b[.]com');
 assert.deepEqual(extractDomains('voir www.site.fr et https://autre.io/x, puis [ici](https://masque.gg)').sort(),['autre.io','masque.gg','site.fr']);
});

test('V50 : données abîmées réparées',()=>{
 const v=settings({antiPhishing:{on:'oui',sanction:'ban',blocked:['discord.com','x.fr','x.fr',5],safe:['x.fr','ok.fr'],count:-1,recent:[{domain:'a.fr',user:'12',at:1},{bad:1}]}});
 assert.deepEqual([v.on,v.sanction,v.blocked,v.safe,v.count,v.recent.length],[false,'to1h',['x.fr'],['ok.fr'],0,1]);
 assert.equal(settings({antiPhishing:[1]}).on,false);
 assert.equal(isActive({}),false);assert.equal(isActive({antiPhishing:{on:true}}),true);
});

function fakeMessage(gid,content,{moderatable=true,canDelete=true}={}){
 const sent=[],dms=[],timeouts=[];let deleted=false;
 const logs={send:async p=>{sent.push(p);}};
 const m={guild:{id:gid,name:'Studio',channels:{cache:new Map([['L',logs]]),fetch:async()=>logs}},author:{id:'77',bot:false,send:async p=>{dms.push(p);}},
  member:{moderatable,timeout:async(ms)=>{timeouts.push(ms);}},channelId:'C',content,embeds:[],
  delete:async()=>{if(!canDelete)throw new Error('Missing Permissions');deleted=true;}};
 return {m,sent,dms,timeouts,get deleted(){return deleted;}};
}

test('V50 : message d’arnaque supprimé, membre prévenu, sanction une seule fois par minute',async()=>{
 _resetHits();
 const s=getGuild('PH1');s.config??={};s.config.logs='L';
 const f0=fakeMessage('PH1','https://discord-nitro.gift/x');
 assert.equal(await onPhishingMessage(f0.m),false,'désactivé par défaut');assert.equal(f0.deleted,false);
 s.antiPhishing={on:true};
 const f=fakeMessage('PH1','Nitro gratuit ici https://discord-nitro.gift/x');
 assert.equal(await onPhishingMessage(f.m,1000),true);
 assert.equal(f.deleted,true);assert.deepEqual(f.timeouts,[SANCTIONS.to1h.ms]);
 assert.equal(f.dms.length,1);assert.match(f.dms[0].content,/piraté/);assert.deepEqual(f.dms[0].allowedMentions,{parse:[]});
 assert.equal(f.sent.length,1);assert.match(f.sent[0].content,/discord-nitro\[\.\]gift/);assert.doesNotMatch(f.sent[0].content,/discord-nitro\.gift/,'lien désamorcé');
 const f2=fakeMessage('PH1','https://dlscord.com/gift');
 assert.equal(await onPhishingMessage(f2.m,20000),true);
 assert.equal(f2.deleted,true);assert.deepEqual(f2.timeouts,[],'pas de deuxième sanction dans la minute');assert.equal(f2.dms.length,0);
 const st=settings(s);assert.equal(st.count,2);assert.equal(st.recent[0].domain,'dlscord.com');
 const ok=fakeMessage('PH1','https://discord.com/channels/1');
 assert.equal(await onPhishingMessage(ok.m,90000),false);assert.equal(ok.deleted,false);
 const bot=fakeMessage('PH1','https://discord-nitro.gift');bot.m.author.bot=true;
 assert.equal(await onPhishingMessage(bot.m,90000),false);
});

test('V50 : avertissement, exclusion impossible et suppression impossible signalées',async()=>{
 _resetHits();
 const s=getGuild('PH2');s.config??={};s.config.logs='L';s.antiPhishing={on:true,sanction:'warn'};
 const f=fakeMessage('PH2','https://steam-gift.com');
 await onPhishingMessage(f.m,1000);
 assert.equal(s.warnings['77'].length,1);assert.deepEqual(f.timeouts,[]);
 s.antiPhishing.sanction='to1d';_resetHits();
 const g=fakeMessage('PH2','https://steam-gift.com',{moderatable:false,canDelete:false});
 assert.equal(await onPhishingMessage(g.m,5000),true);
 assert.match(g.sent[0].content,/non supprimé/);assert.match(g.sent[0].content,/exclusion impossible/);
});

function fakeInteraction(gid,customId,{perm=true,value=''}={}){
 const out={};
 return {out,customId,guildId:gid,guild:{id:gid,members:{me:{permissions:{has:()=>true}}},channels:{cache:new Map(),fetch:async()=>null}},user:{id:'1',toString:()=>'<@1>'},
  memberPermissions:{has:()=>perm},isMessageComponent:()=>!customId.includes(':do'),isModalSubmit:()=>customId.includes(':do'),isFromMessage:()=>true,
  fields:{getTextInputValue:()=>value},
  reply:async p=>{out.reply=p;},update:async p=>{out.update=p;},showModal:async m=>{out.modal=m;}};
}

test('V50 : panneau et boutons',async()=>{
 const s=getGuild('PH3');s.config??={};
 const p=panelView(null,s);checkPayload(p);
 assert.deepEqual(ids(p),['ngphish:on','ngphish:sanction','ngphish:test','ngphish:block','ngphish:allow','ngphish:remove','ngcfg:page:moderation']);
 for(const k of Object.keys(MODALS)){const mj=json(MODALS[k]());assert.ok(mj.title.length<=45);for(const r of mj.components)for(const c of json(r).components)assert.ok(c.label.length<=45,c.label);}
 let i=fakeInteraction('PH3','ngphish:on',{perm:false});await handlePhishing(i);assert.match(i.out.reply.content,/Gérer le serveur/);
 i=fakeInteraction('PH3','ngphish:on');await handlePhishing(i);assert.equal(s.antiPhishing.on,true);checkPayload(i.out.update);
 i=fakeInteraction('PH3','ngphish:sanction');await handlePhishing(i);assert.equal(s.antiPhishing.sanction,'to1d');
 i=fakeInteraction('PH3','ngphish:sanction');await handlePhishing(i);assert.equal(s.antiPhishing.sanction,'none');
 i=fakeInteraction('PH3','ngphish:block');await handlePhishing(i);assert.ok(i.out.modal);
 i=fakeInteraction('PH3','ngphish:doblock',{value:'arnaque.xyz, discord.com'});await handlePhishing(i);
 assert.deepEqual(s.antiPhishing.blocked,['arnaque.xyz']);assert.match(i.out.update.content,/site officiel/);
 i=fakeInteraction('PH3','ngphish:dotest',{value:'https://sub.arnaque.xyz/a'});await handlePhishing(i);assert.match(i.out.reply.content,/Arnaque détectée/);
 i=fakeInteraction('PH3','ngphish:dotest',{value:'https://github.com'});await handlePhishing(i);assert.match(i.out.reply.content,/Aucun lien d’arnaque/);
 i=fakeInteraction('PH3','ngphish:doremove',{value:'arnaque.xyz'});await handlePhishing(i);assert.deepEqual(s.antiPhishing.blocked,[]);
 assert.equal(await handlePhishing(fakeInteraction('PH3','ngwdm:on')),false,'autres boutons ignorés');
});

test('V50 : bouton dans /config panneau → Modération & sécurité',()=>{
 const s=getGuild('PH4');s.config??={};
 const p=view(null,s,'moderation');checkPayload(p);
 assert.ok(ids(p).includes('ngphish:open'));
 assert.match(json(p.embeds[0]).description,/Anti-phishing/);
});
