import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,stripNoise,capsStats,countEmojis,checkText,isExempt,onCapsMessage,onCapsUpdate,panelView,testModal,testResult,handleCapsEmoji,_resetCaps,PERCENTS,MIN_LETTERS,MAX_EMOJIS,ACTIONS,MAX_EXEMPT,MAX_RECENT} from '../src/caps-emoji.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkPayload(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c)if(b.label)assert.ok(b.label.length<=80,b.label);}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.title)assert.ok(j.title.length<=256);if(j.description)assert.ok(j.description.length<=4096);for(const f of j.fields||[]){assert.ok(f.name.length<=256);assert.ok(f.value.length<=1024,f.name);}}
 if(p.content)assert.ok(p.content.length<=2000);
}

let gid=9200;
function setup(cfg={},{canDelete=true}={}){
 const id=String(++gid);const s=getGuild(id);s.config={logs:'500'};s.capsEmoji={on:true,...cfg};
 const logs=[],chan=[],dms=[],deleted=[];
 const guild={id,name:'Serveur test',ownerId:'999',members:{me:{id:'bot',permissions:{has:()=>true}},fetch:async()=>null},
  channels:{cache:{get:x=>x==='500'?{send:p=>{logs.push(p);return Promise.resolve({});}}:null}}};
 const channel={id:'700',parentId:null,send:p=>{chan.push(p);return Promise.resolve({delete:()=>Promise.resolve()});},permissionsFor:()=>({has:()=>canDelete})};
 return {id,s,guild,channel,logs,chan,dms,deleted};
}
function msg(env,{author='1',content='bonjour',staff=false,bot=false,channel}={}){
 const ch=channel||env.channel;
 return {guild:env.guild,channel:ch,channelId:ch.id,content,partial:false,
  author:{id:author,bot,send:p=>{env.dms.push(p);return Promise.resolve({});}},
  member:{permissions:{has:()=>staff},roles:{cache:new Map()}},
  delete:()=>{env.deleted.push(content);return Promise.resolve();}};
}

test('V52 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('52.')||Number(VERSION.split('.')[0])>52);
 const h=HISTORY.find(x=>x.version==='52.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='52.0.0'));assert.ok(UPCOMING.length>=5);
 assert.ok(UPCOMING.every(u=>u.silent));
});

test('V52 : réglages par défaut et valeurs invalides corrigées',()=>{
 const s={capsEmoji:{on:'oui',percent:55,minLetters:3,maxEmojis:0,action:'ban',exempt:['1','1','x',...Array.from({length:20},(_,k)=>String(100+k))],recent:[{author:'1',channel:'2',at:1,type:'caps'},{author:'1',channel:'2',at:1,type:'x'},null]}};
 const v=settings(s);
 assert.equal(v.on,false);assert.equal(isActive(s),false);
 assert.equal(v.percent,70);assert.equal(v.minLetters,12);assert.equal(v.maxEmojis,8);assert.equal(v.action,'delete');
 assert.equal(v.caps,true);assert.equal(v.emojis,true);assert.equal(v.ignoreStaff,true);
 assert.equal(v.exempt.length,MAX_EXEMPT);assert.equal(v.exempt[0],'1');assert.ok(!v.exempt.includes('x'));
 assert.equal(v.recent.length,1);
 assert.ok(PERCENTS.includes(70)&&MIN_LETTERS.includes(12)&&MAX_EMOJIS.includes(8)&&ACTIONS.warn);
});

test('V52 : majuscules (lettres seulement, bruit retiré)',()=>{
 assert.deepEqual(capsStats('SALUT TOUT LE MONDE'),{letters:16,upper:16,percent:100});
 assert.equal(capsStats('Bonjour à tous').percent,8);
 assert.equal(capsStats('ÉTÉ ÇA').upper,5,'accents');
 assert.equal(capsStats('1234 !!! ???').letters,0);
 const noisy='<@123456789> <#123456789> <:PEPE:123456789> https://EXEMPLE.COM/ABC `CODE` ```BLOC DE CODE``` @everyone';
 assert.equal(stripNoise(noisy).trim(),'');
 assert.equal(capsStats(noisy).letters,0,'mentions, liens, émojis et code ignorés');
 const v=settings({capsEmoji:{}});
 assert.equal(checkText('OK GG MDR',v),null,'trop court');
 assert.equal(checkText('JE SUIS TROP CONTENT',v).type,'caps');
 assert.equal(checkText('Je suis trop content AHAH',v),null);
 v.percent=90;assert.equal(checkText('JE SUIS TROP CONTENt ok',v),null);
 v.caps=false;assert.equal(checkText('JE SUIS TROP CONTENT',v),null);
});

test('V52 : émojis (composés comptés une fois, émojis du serveur comptés)',()=>{
 assert.equal(countEmojis('salut'),0);
 assert.equal(countEmojis('😀😀😀'),3);
 assert.equal(countEmojis('👍🏽'),1,'couleur de peau');
 assert.equal(countEmojis('👨‍👩‍👧'),1,'famille');
 assert.equal(countEmojis('🇫🇷🇧🇪'),2,'drapeaux');
 assert.equal(countEmojis('<:pepe:123456789><a:dance:123456789>'),2);
 assert.equal(countEmojis('```😀😀😀```'),0,'code ignoré');
 const v=settings({capsEmoji:{}});
 assert.equal(checkText('😀'.repeat(8),v),null);
 const r=checkText('😀'.repeat(9),v);assert.equal(r.type,'emoji');assert.match(r.detail,/9 émojis/);
 v.emojis=false;assert.equal(checkText('😀'.repeat(30),v),null);
});

test('V52 : suppression, rappel sans notification, journaux',async()=>{
 _resetCaps();const env=setup();
 assert.equal(await onCapsMessage(msg(env,{content:'ARRÊTEZ DE FAIRE DU BRUIT'}),{now:1000}),true);
 assert.equal(env.deleted.length,1);
 assert.equal(env.chan.length,1);assert.match(env.chan[0].content,/retiré/);assert.deepEqual(env.chan[0].allowedMentions,{parse:[]});
 assert.equal(env.logs.length,1);assert.match(env.logs[0].content,/majuscules/);assert.match(env.logs[0].content,/ARRÊTEZ/);
 assert.equal(env.s.capsEmoji.capsCount,1);assert.equal(env.s.capsEmoji.recent.length,1);
 assert.equal(env.s.warnings?.['1'],undefined,'pas d’avertissement en mode suppression');
 // Anti-spam : deuxième message supprimé mais pas de deuxième rappel dans la minute.
 assert.equal(await onCapsMessage(msg(env,{content:'😀'.repeat(20)}),{now:2000}),true);
 assert.equal(env.deleted.length,2);assert.equal(env.chan.length,1);assert.equal(env.s.capsEmoji.emojiCount,1);
 assert.equal(await onCapsMessage(msg(env,{content:'😀'.repeat(20)}),{now:70000}),true);assert.equal(env.chan.length,2);
 assert.equal(await onCapsMessage(msg(env,{content:'Bonjour tout le monde'}),{now:80000}),false);
});

test('V52 : avertissement (une fois par minute) et message privé',async()=>{
 _resetCaps();const env=setup({action:'warn'});
 await onCapsMessage(msg(env,{content:'TOUT LE MONDE ICI VITE'}),{now:1000});
 await onCapsMessage(msg(env,{content:'TOUT LE MONDE ICI VITE'}),{now:2000});
 assert.equal(env.s.warnings['1'].length,1);assert.match(env.s.warnings['1'][0].reason,/AutoMod\+/);
 assert.equal(env.dms.length,1);assert.match(env.dms[0].content,/avertissement/);
 assert.equal(env.deleted.length,2);
});

test('V52 : rappel seulement (rien supprimé), pas de rappel pour une modification',async()=>{
 _resetCaps();const env=setup({action:'remind'});
 assert.equal(await onCapsMessage(msg(env,{content:'POURQUOI PERSONNE NE RÉPOND'}),{now:1000}),false);
 assert.equal(env.deleted.length,0);assert.equal(env.chan.length,1);assert.match(env.chan[0].content,/majuscules/);
 _resetCaps();
 assert.equal(await onCapsUpdate({partial:false,content:'ok'},msg(env,{content:'POURQUOI PERSONNE NE RÉPOND'})),false);
 assert.equal(env.chan.length,1);
});

test('V52 : exemptions (bots, staff, salons, fils, désactivé, permission manquante)',async()=>{
 _resetCaps();const env=setup();const loud='CECI EST UN MESSAGE TRES FORT';
 assert.equal(await onCapsMessage(msg(env,{content:loud,bot:true})),false);
 assert.equal(await onCapsMessage(msg(env,{content:loud,staff:true})),false,'staff ignoré par défaut');
 env.s.capsEmoji.ignoreStaff=false;assert.equal(await onCapsMessage(msg(env,{content:loud,staff:true})),true);
 env.s.capsEmoji.exempt=['700'];assert.equal(await onCapsMessage(msg(env,{content:loud})),false);
 const thread={...env.channel,id:'701',parentId:'700'};
 assert.equal(isExempt({channelId:'701',channel:thread},settings(env.s)),true,'un fil suit son salon');
 env.s.capsEmoji.exempt=[];env.s.capsEmoji.on=false;assert.equal(await onCapsMessage(msg(env,{content:loud})),false);
 assert.equal(await onCapsMessage({...msg(env,{content:loud}),webhookId:'5'}),false);
 _resetCaps();const env2=setup({},{canDelete:false});
 assert.equal(await onCapsMessage(msg(env2,{content:loud})),false);assert.equal(env2.deleted.length,0);
 assert.match(env2.logs[0].content,/Gérer les messages/);
});

test('V52 : message modifié vérifié seulement si le texte change',async()=>{
 _resetCaps();const env=setup();
 const after=msg(env,{content:'MAINTENANT JE CRIE TRES FORT'});
 assert.equal(await onCapsUpdate({partial:false,content:after.content},after),false,'texte identique');
 assert.equal(await onCapsUpdate({partial:false,content:'calme'},after),true);
 assert.match(env.logs.at(-1).content,/modifié/);
 assert.equal(await onCapsUpdate(null,{...after,partial:true}),false);
});

test('V52 : tester un message',()=>{
 const v=settings({capsEmoji:{on:true}});
 assert.match(testResult('SALUT TOUT LE MONDE',v),/Trop de majuscules/);
 assert.match(testResult('Salut tout le monde',v),/passe/);
 assert.match(testResult('GG WP',v),/Trop court/);
 v.on=false;assert.match(testResult('😀'.repeat(12),v),/désactivé/);
 const m=json(testModal());assert.ok(m.title.length<=45);assert.equal(m.customId,'ngcaps:dotest');
 const label=json(json(m.components[0]).components[0]).label;assert.ok(label.length<=45);
});

test('V52 : panneau et boutons (limites Discord, permission)',async()=>{
 const env=setup();
 checkPayload(panelView(env.guild,env.s));
 for(let k=0;k<MAX_RECENT+2;k++)settings(env.s).recent.push({author:'1',channel:'2',at:k,type:'emoji',action:'warn'});
 env.s.capsEmoji.exempt=Array.from({length:10},(_,k)=>String(10000+k));
 checkPayload(panelView(env.guild,env.s,'x'.repeat(1500)));
 const p=view(env.guild,env.s,'moderation');checkPayload(p);assert.ok(ids(p).includes('ngcaps:open'));assert.ok(ids(p).includes('ngghost:open'));
 let replied=null;
 const denied={customId:'ngcaps:on',guildId:env.id,memberPermissions:{has:()=>false},reply:async x=>{replied=x;}};
 assert.equal(await handleCapsEmoji(denied),true);assert.match(replied.content,/Gérer le serveur/);assert.equal(env.s.capsEmoji.on,true);
 let updated=null,modal=null;
 const mk=(id,extra={})=>({customId:id,guildId:env.id,guild:env.guild,user:{toString:()=>'<@9>'},memberPermissions:{has:()=>true},isMessageComponent:()=>true,update:async x=>{updated=x;},showModal:async x=>{modal=x;},...extra});
 await handleCapsEmoji(mk('ngcaps:on'));assert.equal(env.s.capsEmoji.on,false);checkPayload(updated);
 await handleCapsEmoji(mk('ngcaps:action'));assert.equal(env.s.capsEmoji.action,'warn');
 await handleCapsEmoji(mk('ngcaps:percent'));assert.equal(env.s.capsEmoji.percent,80);
 await handleCapsEmoji(mk('ngcaps:min'));assert.equal(env.s.capsEmoji.minLetters,20);
 await handleCapsEmoji(mk('ngcaps:max'));assert.equal(env.s.capsEmoji.maxEmojis,10);
 await handleCapsEmoji(mk('ngcaps:staff'));assert.equal(env.s.capsEmoji.ignoreStaff,false);
 await handleCapsEmoji(mk('ngcaps:caps'));assert.equal(env.s.capsEmoji.caps,false);
 await handleCapsEmoji(mk('ngcaps:emojis'));assert.equal(env.s.capsEmoji.emojis,true,'au moins un filtre reste actif');assert.match(updated.content,/au moins un filtre/);
 await handleCapsEmoji(mk('ngcaps:exempt',{values:['123456','abc','123456']}));assert.deepEqual(env.s.capsEmoji.exempt,['123456']);
 await handleCapsEmoji(mk('ngcaps:exempt',{values:[]}));assert.deepEqual(env.s.capsEmoji.exempt,[]);
 await handleCapsEmoji(mk('ngcaps:test'));assert.ok(modal);
 await handleCapsEmoji(mk('ngcaps:dotest',{isMessageComponent:()=>false,reply:async x=>{replied=x;},fields:{getTextInputValue:()=>'😀'.repeat(30)}}));
 assert.match(replied.content,/émojis/);assert.equal(replied.flags,64);
 await handleCapsEmoji(mk('ngcaps:open'));checkPayload(updated);
 assert.equal(await handleCapsEmoji({customId:'ngghost:on'}),false);
});
