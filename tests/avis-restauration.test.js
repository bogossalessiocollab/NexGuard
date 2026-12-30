import test from 'node:test';import assert from 'node:assert/strict';
import {parseReviewMessage,restoreReviews,refreshPanels,SUPPORT_GUILD_ID} from '../src/v10.js';
import {getGuild} from '../src/store.js';
const BOT='999';
const rev=(id,uid,n,text,at)=>({id,author:{id:BOT},createdTimestamp:at,embeds:[{title:`Nouvel avis NexGuard — ${'⭐'.repeat(n)}`,description:text,fields:[{name:'Utilisateur',value:`<@${uid}>`},{name:'Total des avis',value:'1'}],timestamp:new Date(at).toISOString()}]});
test('Avis : lecture d’un message « Nouvel avis NexGuard »',()=>{
 const r=parseReviewMessage(rev('m1','42',5,'Super bot',1000),BOT);
 assert.deepEqual([r.userId,r.rating,r.reason,r.at],['42',5,'Super bot',1000]);
 assert.equal(parseReviewMessage({...rev('m2','1',5,'x',1),author:{id:'autre'}},BOT),null,'faux avis écrit par un membre : ignoré');
 assert.equal(parseReviewMessage({author:{id:BOT},embeds:[{title:'Autre chose'}]},BOT),null);
});
test('Avis : restauration fidèle, un seul avis par compte, panel mis à jour',async()=>{
 const msgs=[rev('a','1',5,'Top',3000),rev('b','2',4,'Bien',2000),rev('c','1',5,'doublon',1000),{id:'p',author:{id:BOT},embeds:[{title:'⭐ NexGuard — Donnez votre avis'}],edit:async function(x){this.edited=x;}}];
 const coll=arr=>{const m=new Map(arr.map(x=>[x.id,x]));return m;};
 const chan={id:'rc',isTextBased:()=>true,messages:{fetch:async o=>typeof o==='string'?msgs.find(m=>m.id===o):(o.before?new Map():coll(msgs))}};
 const client={user:{id:BOT},guilds:{cache:new Map([[SUPPORT_GUILD_ID,{channels:{fetch:async()=>new Map([['rc',chan]])}}]])},channels:{fetch:async id=>id==='rc'?chan:null}};
 const v=getGuild(SUPPORT_GUILD_ID);v.v10={reviews:{},reviewChannel:null,broadcasts:[]};
 const r=await restoreReviews(client);
 assert.equal(r.added,2);assert.equal(Object.keys(v.v10.reviews).length,2);assert.equal(v.v10.reviews['1'].reason,'Top');
 assert.equal(v.v10.reviewChannel,'rc');assert.equal(r.panels,1);
 assert.ok(msgs[3].edited?.embeds?.length,'panel réédité');const all=Object.values(v.v10.reviews);assert.equal(all.reduce((a,x)=>a+x.rating,0)/all.length,4.5);
 const r2=await restoreReviews(client);assert.equal(r2.added,0,'pas de doublon au deuxième passage');
});
import {reviewStats} from '../src/v10.js';
test('Avis : 76 avis à 5 étoiles d’avant la remise à zéro, puis les nouveaux s’ajoutent',()=>{
 const v=getGuild(SUPPORT_GUILD_ID);v.v10={reviews:{},reviewChannel:null,broadcasts:[]};
 let r=reviewStats();assert.equal(r.count,76);assert.equal(r.average,5);
 v.v10.reviews.old={userId:'old',rating:5,at:1000,restored:true};assert.equal(reviewStats().count,76,'un avis récupéré d’avant n’est pas compté deux fois');
 v.v10.reviews.n={userId:'n',rating:4,at:Date.now()+1000};r=reviewStats();assert.equal(r.count,77);assert.ok(Math.abs(r.average-(76*5+4)/77)<1e-9);
 v.v10.baseline={count:10,average:4,at:Date.now()+5000};assert.equal(reviewStats().count,10);
});
