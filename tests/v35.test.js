import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,parseEmoji,sameEmoji,parseSettings,skipReason,countStars,buildPost,syncMessage,onStarReaction,onStarReactionsCleared,onStarMessageDelete,panelView,settingsModal,handleStarboard,stats,isPublic,DEFAULT_THRESHOLD} from '../src/starboard.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const coll=arr=>{const m=new Map(arr.map(u=>[u.id,u]));m.filter=f=>{const r=new Map([...m].filter(([,v])=>f(v)));return r;};return m;};

test('V35 : version publiée et annonce tenue',()=>{
 const h=HISTORY.find(x=>x.version==='35.0.0');assert.ok(h,'V35 dans l’historique');assert.ok(Number(VERSION.split('.')[0])>=35);
 assert.ok(!UPCOMING.some(u=>u.version==='35.0.0'));
 assert.ok(h.changes.length>=3&&h.changes.length<=7);
});

test('V35 : réglages par défaut',()=>{
 const b=settings({});
 assert.equal(b.enabled,false);assert.equal(b.threshold,DEFAULT_THRESHOLD);assert.equal(b.emoji,'⭐');
 assert.equal(b.selfStar,false);assert.equal(b.removeBelow,true);assert.equal(b.allowPrivate,false);assert.deepEqual(b.excluded,[]);
});

test('V35 : émoji et seuil',()=>{
 assert.equal(parseEmoji('').emoji,'⭐');assert.equal(parseEmoji('🌟').emoji,'🌟');assert.equal(parseEmoji('🔥').emoji,'🔥');
 assert.equal(parseEmoji('<:etoile:123456789012345678>').emoji,'<:etoile:123456789012345678>');
 assert.ok(parseEmoji('star').error);assert.ok(parseEmoji('⭐ super').error);assert.ok(parseEmoji('⭐⭐').error);
 assert.deepEqual(parseSettings({threshold:'5',emoji:'🔥'}),{threshold:5,emoji:'🔥'});
 assert.equal(parseSettings({threshold:'',emoji:''}).threshold,DEFAULT_THRESHOLD);
 for(const bad of ['0','51','2.5','abc'])assert.ok(parseSettings({threshold:bad,emoji:''}).error,bad);
 assert.ok(sameEmoji({name:'⭐'},'⭐'));assert.ok(sameEmoji({name:'⭐\ufe0f'},'⭐'));assert.ok(!sameEmoji({name:'🔥'},'⭐'));
 assert.ok(sameEmoji({name:'etoile',id:'123456789012345678'},'<:etoile:123456789012345678>'));
 assert.ok(!sameEmoji({name:'⭐',id:'9'},'⭐'),'un émoji du serveur nommé ⭐ ne compte pas');
});

const everyone={id:'G'};
function chan(id,{pub=true,nsfw=false}={}){return {id,nsfw,isThread:()=>false,permissionsFor:t=>({has:()=>t===everyone?pub:true})};}
function msg(over={}){
 const guild=over.guild||{id:'G',roles:{everyone}};
 return {id:'M1',guildId:guild.id,guild,channelId:'C',channel:chan('C'),author:{id:'A',username:'alice',bot:false,displayAvatarURL:()=>'https://cdn/a.png'},content:'Quelle belle création !',url:'https://discord.com/channels/G/C/M1',attachments:new Map(),embeds:[],createdTimestamp:1,...over};
}

test('V35 : salons exclus, privés, NSFW, bots et salon du starboard ignorés',()=>{
 const b={...settings({}),enabled:true,channel:'SB'};
 assert.equal(skipReason(msg(),b),null);
 assert.equal(skipReason(msg(),{...b,enabled:false}),'désactivé');
 assert.equal(skipReason(msg({author:{id:'B',bot:true}}),b),'message de bot');
 assert.equal(skipReason(msg({channelId:'SB'}),b),'salon du starboard');
 assert.equal(skipReason(msg(),{...b,excluded:['C']}),'salon exclu');
 assert.equal(skipReason(msg({channel:chan('C',{nsfw:true})}),b),'salon NSFW');
 assert.equal(skipReason(msg({channel:chan('C',{pub:false})}),b),'salon privé');
 assert.equal(skipReason(msg({channel:chan('C',{pub:false})}),{...b,allowPrivate:true}),null);
 const parent=chan('P');const thread={id:'T',isThread:()=>true,parent,type:11};
 assert.equal(skipReason(msg({channelId:'T',channel:thread}),{...b,excluded:['P']}),'salon exclu','fil d’un salon exclu');
 assert.equal(isPublic({id:'T',isThread:()=>true,parent,type:12},{roles:{everyone}}),false,'fil privé');
});

test('V35 : l’auteur et les bots ne comptent pas',async()=>{
 const users=coll([{id:'A'},{id:'X'},{id:'Y'},{id:'BOT',bot:true}]);
 const r={count:4,users:{fetch:async()=>users}};
 const b=settings({});
 assert.equal(await countStars(r,msg(),b),2);
 assert.equal(await countStars(r,msg(),{...b,selfStar:true}),3);
 assert.equal(await countStars({count:0},msg(),b),0);
 assert.equal(await countStars({count:3,users:{fetch:async()=>{throw new Error('x');}}},msg(),b),3,'repli sur le total');
});

test('V35 : contenu du message mis en avant',()=>{
 const b={...settings({}),emoji:'⭐'};
 const att=new Map([['1',{url:'https://cdn/img.png',contentType:'image/png'}]]);
 const p=buildPost(msg({attachments:att}),4,b);
 assert.equal(p.content,'⭐ **4** · <#C>');assert.deepEqual(p.allowedMentions,{parse:[]});
 const e=json(p.embeds[0]);assert.equal(e.description,'Quelle belle création !');assert.equal(e.image?.url??e.image,'https://cdn/img.png');
 const btn=json(p.components[0]).components;assert.equal(btn[0].url??btn[0].uRL,'https://discord.com/channels/G/C/M1');assert.equal(btn[1].customId,'ngstar:rm:M1');
 assert.ok(json(buildPost(msg({content:'x'.repeat(5000)}),3,b).embeds[0]).description.length<=4096);
});

function fakeBoard(){
 const posts=new Map();let n=0;
 const board={id:'SB',messages:{fetch:async id=>posts.get(id)||Promise.reject(new Error('Unknown Message'))},
  send:async p=>{const id='P'+(++n);const m={id,p,edit:async e=>{m.p={...m.p,...e};},delete:async()=>{posts.delete(id);}};posts.set(id,m);return m;}};
 return {board,posts};
}
function setup(gid,extra={}){
 const {board,posts}=fakeBoard();
 const guild={id:gid,roles:{everyone},channels:{cache:new Map([['SB',board]]),fetch:async k=>k==='SB'?board:null},members:{me:null}};
 const s=getGuild(gid);s.config={};s.starboard={enabled:true,channel:'SB',threshold:3,...extra};const b=settings(s);
 return {guild,board,posts,s,b};
}

test('V35 : publication au seuil, mise à jour, retrait sous le seuil',async()=>{
 const {guild,posts,s,b}=setup('V35A');const m=msg({guild,guildId:guild.id});
 assert.equal(await syncMessage(m,2,b,s),'rien');assert.equal(posts.size,0);
 assert.equal(await syncMessage(m,3,b,s),'publié');assert.equal(posts.size,1);assert.equal(b.posts.M1.count,3);
 assert.equal(await syncMessage(m,5,b,s),'mis à jour');assert.equal(posts.size,1,'pas de doublon');assert.match(posts.get('P1').p.content,/\*\*5\*\*/);
 assert.equal(await syncMessage(m,2,b,s),'retiré (pas assez d’étoiles)');assert.equal(posts.size,0);assert.equal(b.posts.M1,undefined);
 b.removeBelow=false;await syncMessage(m,3,b,s);assert.equal(await syncMessage(m,1,b,s),'mis à jour');assert.equal(posts.size,1);
 assert.equal(stats(b).posts,1);assert.deepEqual(stats(b).top,[['A',1]]);
});

test('V35 : réactions simultanées → une seule publication',async()=>{
 const {guild,posts}=setup('V35B');const m=msg({guild,guildId:guild.id,id:'M2'});
 const users=coll([{id:'X'},{id:'Y'},{id:'Z'}]);
 const r={emoji:{name:'⭐'},count:3,message:m,users:{fetch:async()=>users}};
 const out=await Promise.all([onStarReaction(r),onStarReaction(r),onStarReaction(r)]);
 assert.equal(posts.size,1);assert.equal(out.filter(x=>x==='publié').length,1);
 assert.equal(await onStarReaction({...r,emoji:{name:'🔥'}}),'autre émoji');
});

test('V35 : message supprimé, réactions effacées, retrait par le staff',async()=>{
 const {guild,posts,s,b}=setup('V35C');const m=msg({guild,guildId:guild.id,id:'M3'});
 await syncMessage(m,4,b,s);assert.equal(posts.size,1);
 assert.equal(await onStarMessageDelete({id:'M3',guildId:guild.id,guild,partial:true}),true);assert.equal(posts.size,0);
 await syncMessage(m,4,b,s);assert.equal(posts.size,1);
 assert.equal(await onStarReactionsCleared(m),'retiré (pas assez d’étoiles)');assert.equal(posts.size,0);
 // Retrait par le staff : refusé sans permission, puis plus jamais republié.
 await syncMessage(m,4,b,s);let msgOut='';
 await handleStarboard({customId:'ngstar:rm:M3',guildId:guild.id,guild,user:{id:'U'},memberPermissions:{has:()=>false},reply:async p=>{msgOut=p.content;}});
 assert.match(msgOut,/Gérer les messages/);assert.equal(posts.size,1);
 let deleted=false;
 await handleStarboard({customId:'ngstar:rm:M3',guildId:guild.id,guild,user:{id:'U'},memberPermissions:{has:()=>true},message:{delete:async()=>{deleted=true;}},reply:async p=>{msgOut=p.content;}});
 assert.ok(deleted);assert.equal(b.posts.M3.removed,true);
 assert.equal(await syncMessage(m,10,b,s),'retiré par le staff');
});

test('V35 : copie supprimée à la main → pas republiée',async()=>{
 const {guild,posts,s,b}=setup('V35D');const m=msg({guild,guildId:guild.id,id:'M4'});
 await syncMessage(m,3,b,s);posts.clear();
 assert.equal(await syncMessage(m,4,b,s),'retiré par le staff');assert.equal(posts.size,0);
});

test('V35 : panneau dans les limites Discord, identifiants uniques',()=>{
 const s={config:{},starboard:{enabled:true,channel:'SB',excluded:Array.from({length:30},(_,k)=>String(1e17+k))}};
 for(let k=0;k<50;k++)settings(s).posts['m'+k]={post:'p'+k,author:'A'+(k%4),count:3+k,at:k};
 const v=panelView(null,s,'note');const rows=v.components.map(json);assert.ok(rows.length<=5);const ids=[];
 for(const r of rows){assert.ok(r.components.length<=5);for(const c of r.components){if(c.customId)ids.push(c.customId);if(c.label)assert.ok(c.label.length<=80,c.label);}}
 assert.equal(new Set(ids).size,ids.length);assert.ok(json(v.embeds[0]).description.length<=4096);
 const md=json(settingsModal(s));assert.ok(md.title.length<=45);for(const r of md.components)for(const c of r.components)assert.ok(c.label.length<=45,c.label);
 for(const gid of [null,{id:'1582134123793752236'}]){
  const home=view(gid,{config:{},starboard:{enabled:true}},'accueil');const hrows=home.components.map(json);const hid=hrows.flatMap(r=>r.components.map(c=>c.customId));
  assert.ok(hid.includes('ngstar:open'));assert.ok(hid.includes('ngsched:open'));assert.equal(new Set(hid).size,hid.length);
  for(const r of hrows)assert.ok(r.components.length<=5);
 }
});

test('V35 : réglages réservés à « Gérer le serveur » et journalisés',async()=>{
 const s=getGuild('V35E');s.config={};delete s.starboard;let out=null,msgOut='';
 await handleStarboard({customId:'ngstar:open',guildId:'V35E',memberPermissions:{has:()=>false},reply:async p=>{msgOut=p.content;}});
 assert.match(msgOut,/Gérer le serveur/);
 const base={guildId:'V35E',guild:{id:'V35E',channels:{cache:new Map(),fetch:async()=>null}},user:{id:'U'},memberPermissions:{has:()=>true},isMessageComponent:()=>true,update:async p=>{out=p;}};
 await handleStarboard({...base,customId:'ngstar:toggle'});assert.match(out.content,/Choisis d’abord/);assert.equal(s.starboard.enabled,false);
 const board={id:'SB',send:async()=>{}};base.guild.channels.cache.set('SB',board);
 await handleStarboard({...base,customId:'ngstar:ch',values:['SB']});assert.equal(s.starboard.channel,'SB');
 await handleStarboard({...base,customId:'ngstar:toggle'});assert.equal(s.starboard.enabled,true);
 await handleStarboard({...base,customId:'ngstar:ex',values:['X','X','Y']});assert.deepEqual(s.starboard.excluded,['X','Y']);
 await handleStarboard({...base,customId:'ngstar:self'});assert.equal(s.starboard.selfStar,true);
 await handleStarboard({...base,customId:'ngstar:priv'});assert.equal(s.starboard.allowPrivate,true);assert.match(out.content,/⚠️/);
 const modal={...base,isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true};
 await handleStarboard({...modal,customId:'ngstar:setsubmit',fields:{getTextInputValue:k=>({threshold:'99',emoji:'⭐'})[k]}});assert.match(out.content,/entre 1 et 50/);assert.equal(s.starboard.threshold,3);
 await handleStarboard({...modal,customId:'ngstar:setsubmit',fields:{getTextInputValue:k=>({threshold:'5',emoji:'🔥'})[k]}});assert.equal(s.starboard.threshold,5);assert.equal(s.starboard.emoji,'🔥');
 assert.equal(await handleStarboard({customId:'ngsched:open'}),false);
});
