import test from 'node:test';
import assert from 'node:assert/strict';
import {planKit,applyKit,handleRulesButtons,KIT} from '../src/studio-kit.js';
import {getGuild} from '../src/store.js';
const T={text:0,voice:2,cat:4};
function nocturn(){
 let seq=100;const roles=new Map(),channels=new Map();const sent=[];
 const mkRole=(o)=>{const r={id:'r'+(++seq),name:o.name,managed:!!o.managed,hoist:!!o.hoist,position:o.position??1,setHoist:async v=>{r.hoist=v;},permissions:{has:()=>false,bitfield:0n}};roles.set(r.id,r);return r;};
 const mkChan=(o)=>{const c={id:'c'+(++seq),name:o.name,type:o.type??0,parentId:o.parent||null,ow:{},topic:o.topic,
  rawPosition:seq,permissionOverwrites:{cache:new Map(),edit:async(id,p)=>{c.ow[id]={...(c.ow[id]||{}),...p};}},lockPermissions:async()=>{},
  send:async p=>{sent.push({ch:c.name,p});return {id:'m'+(++seq)};},messages:{fetch:async()=>null},get parent(){return channels.get(c.parentId);}};channels.set(c.id,c);return c;};
 const g={id:'1582134123793752236',name:'NOCTURN - Interactive Studio',ownerId:'own',roles:{cache:roles,everyone:null,create:async o=>mkRole(o)},channels:{cache:channels,create:async o=>mkChan(o),fetch:async id=>channels.get(id)||null},members:{me:{id:'bot',permissions:{has:()=>true}}}};
 const everyone=mkRole({name:'@everyone'});everyone.id='1582134123793752236';roles.delete(everyone.id);roles.set('1582134123793752236',everyone);g.roles.everyone=everyone;
 for(const n of ['👑 Fondateur','🛠️ Gérant','💻 Développeur','🏗️ Builder'])mkRole({name:n});
 const info=mkChan({name:'▸ INFORMATIONS •',type:T.cat});mkChan({name:'// 📜 // règlement',parent:info.id});mkChan({name:'// 📢 // annonces',parent:info.id});
 const com=mkChan({name:'▸ COMMUNAUTÉ •',type:T.cat});mkChan({name:'// 💬 // général',parent:com.id});
 const dev=mkChan({name:'▸ DÉVELOPPEMENT •',type:T.cat});mkChan({name:'// 💻 // roblox-development',parent:dev.id});
 const voc=mkChan({name:'▸ VOCAL •',type:T.cat});mkChan({name:'// 🔊 // détente',type:T.voice,parent:voc.id});
 return {g,sent,roles,channels};
}
test('V33.8 : aperçu du kit',()=>{const {g}=nocturn();const p=planKit(g);assert.ok(p.create.some(x=>x.includes('Règlement accepté')));assert.ok(p.create.some(x=>x.includes('tâches')));assert.ok(p.update.some(x=>x.includes('règlement')));});
test('V33.8 : installation complète, sans rien supprimer, puis relance sans doublon',async()=>{
 const {g,sent,channels,roles}=nocturn();const before=channels.size;const s=getGuild('1582134123793752236');s.config={};s.backups=[];
 const r=await applyKit(g);assert.deepEqual(r.errors,[]);assert.ok(r.ok);
 const names=[...channels.values()].map(c=>c.name);
 for(const n of ['📋・tâches','🐛・bugs','📦・ressources','🗓️・planning','💡・idées','👀・aperçus','📊・sondages','🔊・vocal-staff','🎫 SUPPORT','📩・ouvrir-un-ticket','🎫 TICKETS','🔒 STAFF','💼・staff','📜・logs'])assert.ok(names.includes(n),n);
 const ap=[...channels.values()].find(c=>c.name==='👀・aperçus');assert.equal(ap.parentId,[...channels.values()].find(c=>c.name.includes('COMMUNAUTÉ')).id);
 assert.ok([...roles.values()].some(x=>x.name===KIT.roles.accepted.name));assert.equal(s.config.rulesRoles.length,2);
 assert.ok(s.config.staffRole&&s.config.ticketCategory&&s.config.ticketLogs&&s.config.logs);assert.ok(s.ticketFaq.length>=2);assert.equal(s.backups.length,1);
 const rules=[...channels.values()].find(c=>c.name.includes('règlement'));assert.equal(rules.ow['1582134123793752236'].ViewChannel,true);assert.equal(rules.ow['1582134123793752236'].SendMessages,false);
 assert.ok(sent.some(x=>x.ch.includes('règlement'))&&sent.some(x=>x.ch.includes('ouvrir-un-ticket')));
 const general=[...channels.values()].find(c=>c.name.includes('général'));assert.equal(general.ow[s.config.rulesRoles[0]].ViewChannel,true);
 const count=channels.size;assert.ok(count>before);
 const r2=await applyKit(g);assert.deepEqual(r2.errors,[]);assert.equal(channels.size,count);assert.equal([...roles.values()].filter(x=>x.name===KIT.roles.accepted.name).length,1);
});
test('V33.8 : bouton « J’accepte le règlement »',async()=>{
 const s=getGuild('1582134123793752236');s.config={rulesRoles:['ra','rp']};const added=[];let msg='';
 const i={customId:'ngrule:accept',guildId:'1582134123793752236',guild:{name:'NOCTURN',roles:{cache:new Map([['ra',{}],['rp',{}]])}},user:{id:'U'},member:{roles:{cache:new Map(),add:async r=>{added.push(...r);}}},reply:async p=>{msg=p.content;}};
 assert.equal(await handleRulesButtons(i),true);assert.deepEqual(added,['ra','rp']);assert.match(msg,/accepté le règlement/);assert.ok(s.rulesAccepted.U);
});
test('V33.8 : signature de la charte',async()=>{
 const s=getGuild('1582134123793752236');s.config={};let msg='';
 const vals={roblox:'Alex_RBX',game:'Projet X',engage:'je m’engage à respecter la charte'};
 const i={customId:'ngrule:signsubmit',guildId:'1582134123793752236',guild:{name:'NOCTURN',channels:{cache:new Map(),fetch:async()=>null}},user:{id:'U',tag:'alex'},fields:{getTextInputValue:k=>vals[k]},reply:async p=>{msg=p.content;}};
 await handleRulesButtons(i);assert.match(msg,/Signature enregistrée/);assert.equal(s.charterSignatures.U.roblox,'Alex_RBX');
 vals.engage='ok';await handleRulesButtons(i);assert.match(msg,/Écris|Recopie/);
});

test('V33.8.1 : kit réservé au serveur partenaire',async()=>{const {g}=nocturn();g.id='999';const r=await applyKit(g);assert.equal(r.ok,false);assert.match(r.error,/réservé/);});
import {canReview,roleProblem} from '../src/studio-kit.js';
test('V33.9 : validation de la signature par les fondateurs et gérants',async()=>{
 const GID='1582134123793752236';const s=getGuild(GID);s.config={};
 const dev={id:'rdev',name:'💻 Développeur',position:3,managed:false,permissions:{has:()=>false}};
 const roles=new Map([['rdev',dev],['rg',{id:'rg',name:'Gérant',position:8}]]);
 const added=[];const dms=[];const member={id:'U',roles:{add:async r=>{added.push(...r);}},send:async t=>dms.push(t)};
 const posted=[];const staffChan={id:'st',type:0,name:'💼・staff',send:async p=>{posted.push(p);return {};}};
 const guild={id:GID,name:'NOCTURN',ownerId:'own',roles:{cache:roles},channels:{cache:new Map([['st',staffChan]]),fetch:async()=>staffChan},members:{me:{roles:{highest:{position:6}}},fetch:async()=>member}};
 const vals={roblox:'Alex_RBX',game:'Projet X',engage:'Je m’engage à respecter la charte'};let msg='';
 await handleRulesButtons({customId:'ngrule:signsubmit',guildId:GID,guild,user:{id:'U',tag:'alex'},fields:{getTextInputValue:k=>vals[k]},reply:async p=>{msg=p.content;}});
 assert.equal(posted.length,1);assert.deepEqual(s.charterSignatures.U.roles,['rdev']);assert.equal(s.charterSignatures.U.status,'pending');
 // un simple membre ne peut pas valider
 let deny='';await handleRulesButtons({customId:'ngrule:signok:U',guildId:GID,guild,user:{id:'X'},memberPermissions:{has:()=>false},member:{roles:{cache:new Map([['m',{name:'Membre'}]])}},reply:async p=>{deny=p.content;}});
 assert.match(deny,/fondateurs/);assert.equal(added.length,0);
 // un gérant accepte
 let upd=null;const gerant={roles:{cache:new Map([['rg',roles.get('rg')]]),highest:{position:8}}};
 await handleRulesButtons({customId:'ngrule:signok:U',guildId:GID,guild,user:{id:'G',tag:'gerant'},memberPermissions:{has:()=>false},member:gerant,message:{embeds:[{}]},update:async p=>{upd=p;},reply:async p=>{msg=p.content;}});
 assert.deepEqual(added,['rdev']);assert.equal(s.charterSignatures.U.status,'accepted');assert.deepEqual(upd.components,[]);assert.match(dms[0],/acceptée/);
 // pas de double décision
 await handleRulesButtons({customId:'ngrule:signok:U',guildId:GID,guild,user:{id:'G'},memberPermissions:{has:()=>false},member:gerant,reply:async p=>{msg=p.content;}});assert.match(msg,/déjà/);
});
test('V33.9 : rôles dangereux refusés',()=>{
 const me={roles:{highest:{position:5}}},cl={roles:{highest:{position:9}}};
 assert.match(roleProblem({name:'Admin',position:2,permissions:{has:()=>true}},me,cl,false),/administrateur/);
 assert.match(roleProblem({name:'Haut',position:7,permissions:{has:()=>false}},me,cl,false),/NexGuard/);
 assert.equal(roleProblem({name:'Dev',position:2,permissions:{has:()=>false}},me,cl,false),'');
 assert.equal(canReview({user:{id:'o'},guild:{ownerId:'o'}}),true);
});
import {rulesMessage} from '../src/studio-kit.js';
import {CHARTERS} from '../src/charters.js';
test('V33.9.1 : la charte de NOCTURN est dans le message du règlement',()=>{
 const m=rulesMessage({id:'1582134123793752236',name:'NOCTURN Interactive Studios'});assert.equal(m.embeds.length,3);
 const other=rulesMessage({id:'123',name:'Autre'});assert.equal(other.embeds.length,1);
 const parts=CHARTERS['1582134123793752236'];let total=0;for(const c of parts){assert.ok(c.length<=4096);total+=c.length;}assert.ok(total<5300);
 assert.ok(parts[0].startsWith('## <:regles:1540569121706610799> Règlement de NOCTURN Interactive Studios'));assert.ok(parts[1].endsWith('-# En cliquant sur **Accepter**, tu confirmes avoir lu et accepté ce règlement.'));
});
