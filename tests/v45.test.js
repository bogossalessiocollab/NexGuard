import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,roomCount,cleanName,parseLimit,roomName,limitText,canCreate,noteCreate,canRename,renameWait,missingCreatePerms,canEditPerms,
 closePerm,reopenPerm,createRoom,deleteRoom,onTempVoiceState,scanTempVoice,roomPanel,renameModal,limitModal,panelView,hubView,hubModal,handleTempVoice,_reset,
 MAX_HUBS,MAX_ROOMS,NAME_MAX,DEFAULT_NAME,CREATE_LIMIT,RENAME_LIMIT,EMPTY_GRACE} from '../src/temp-voice.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label)assert.ok(b.label.length<=80,b.label);if(b.customId)assert.ok(b.customId.length<=100);
   if(b.options){assert.ok(b.options.length<=25);for(const o of b.options){assert.ok(o.label.length<=100&&o.label.length>0);if(o.description)assert.ok(o.description.length<=100);}}
   if(b.placeholder)assert.ok(b.placeholder.length<=150,b.placeholder);}}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}
function checkModal(m){
 const j=json(m);assert.ok(j.title.length<=45,j.title);assert.ok(j.customId.startsWith('ngvoc:'));assert.ok(j.customId.length<=100);
 for(const r of j.components)for(const c of r.components){assert.ok(c.label.length<=45,c.label);if(c.value)assert.ok(String(c.value).length<=c.maxLength);}
}

// ---------- Imitation d'un serveur Discord ----------
const allow=()=>({has:()=>true});
function makeOverwrites(){
 const cache=new Map();
 return {cache,edits:[],async edit(id,o){this.edits.push([id,o]);const cur=cache.get(id)||{id,type:id.startsWith('R')||id.startsWith('G')?0:1,a:new Set(),d:new Set()};
  for(const [k,val] of Object.entries(o)){cur.a.delete(k);cur.d.delete(k);if(val===true)cur.a.add(k);if(val===false)cur.d.add(k);}
  cur.allow={has:f=>cur.a.has(f)};cur.deny={has:f=>cur.d.has(f)};cache.set(id,cur);}};
}
function makeGuild(id,{perms=allow()}={}){
 const channels=new Map();let n=100;
 const members=new Map();
 const g={id,name:'Serveur test',members:{me:{id:'BOT',permissions:perms},cache:members,fetch:async x=>members.get(x)||null},deleted:[],
  channels:{cache:channels,fetch:async x=>{if(channels.has(x))return channels.get(x);const e=new Error('Unknown Channel');e.code=10003;throw e;},
   create:async o=>{const c=makeChannel(g,String(++n),o);channels.set(c.id,c);g.created=(g.created||[]).concat([o]);return c;}}};
 return g;
}
function makeChannel(g,id,o={}){
 const c={id,name:o.name||'salon',type:o.type??2,parentId:o.parent||null,userLimit:o.userLimit||0,permissionsLocked:true,members:new Map(),sent:[],
  permissionOverwrites:makeOverwrites(),permissionsFor:m=>m===g.members.me||m?.id==='BOT'?g.members.me.permissions:(m?.permissions||{has:()=>false}),
  get parent(){return o.parent?g.channels.cache.get(o.parent)||null:null;},
  async send(p){this.sent.push(p);return {id:'M'+this.sent.length};},
  async delete(){g.channels.cache.delete(id);g.deleted.push(id);},
  async setName(x){this.name=x;},async setUserLimit(x){this.userLimit=x;},
  toString(){return `<#${id}>`;}};
 return c;
}
function makeMember(g,id,{bot=false,staff=false}={}){
 const m={id,displayName:'Pseudo'+id,user:{id,bot,username:'u'+id},guild:g,permissions:{has:()=>staff},
  voice:{channelId:null,
   async setChannel(ch){if(m.voice.channelId){const old=g.channels.cache.get(m.voice.channelId);old?.members.delete(id);}m.voice.channelId=ch.id;ch.members.set(id,m);},
   async disconnect(){const old=g.channels.cache.get(m.voice.channelId);old?.members.delete(id);m.voice.channelId=null;m.disconnected=true;}}};
 g.members.cache.set(id,m);return m;
}
const join=(g,m,chId)=>{const old=m.voice.channelId?g.channels.cache.get(m.voice.channelId):null;old?.members.delete(m.id);const ch=g.channels.cache.get(chId);ch?.members.set(m.id,m);m.voice.channelId=chId;
 return [{guild:g,member:m,channelId:old?.id||null,channel:old||null},{guild:g,member:m,channelId:chId,channel:ch||null}];};
const leave=(g,m)=>{const old=g.channels.cache.get(m.voice.channelId);old?.members.delete(m.id);m.voice.channelId=null;
 return [{guild:g,member:m,channelId:old?.id||null,channel:old||null},{guild:g,member:m,channelId:null,channel:null}];};
function setup(gid){
 _reset();
 const g=makeGuild(gid);
 const cat=makeChannel(g,'CAT',{type:4});g.channels.cache.set('CAT',cat);
 const hub=makeChannel(g,'HUB',{parent:'CAT'});g.channels.cache.set('HUB',hub);
 const s=getGuild(gid);s.config={};s.tempVoice={enabled:true,hubs:[{id:1,channel:'HUB',name:'🔊 Salle de {pseudo}',limit:4}],rooms:{}};
 return {g,s,hub};
}
function inter(g,customId,{user='U1',perms=true,values,fields={},member,fromMsg=true}={}){
 const out={replies:[],updates:[],modals:[],follow:[]};
 const i={customId,guild:g,guildId:g.id,user:{id:user,username:'u'+user,toString:()=>`<@${user}>`},member:member||g.members.cache.get(user)||{id:user,permissions:{has:()=>false}},
  memberPermissions:{has:()=>perms},values,deferred:false,replied:false,message:fromMsg?{id:'MSG'}:null,
  fields:{getTextInputValue:k=>fields[k]??''},
  isMessageComponent:()=>fromMsg&&!fields.__modal,isModalSubmit:()=>Boolean(fields.__modal),isFromMessage:()=>fromMsg,
  async reply(p){this.replied=true;out.replies.push(p);},async update(p){this.replied=true;out.updates.push(p);},
  async deferUpdate(){this.deferred=true;},async deferReply(){this.deferred=true;},
  async editReply(p){out.updates.push(p);},async followUp(p){out.follow.push(p);},async showModal(m){out.modals.push(m);}};
 return {i,out};
}

test('V45 : version publiée et feuille de route',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=45);
 const h=HISTORY.find(x=>x.version==='45.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='45.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V45 : réglages par défaut et données abîmées réparées',()=>{
 const v=settings({});assert.equal(v.enabled,false);assert.deepEqual(v.hubs,[]);assert.deepEqual(v.rooms,{});assert.equal(isActive({}),false);
 const s={tempVoice:{enabled:true,hubs:[null,{channel:'H1',limit:500,name:''},{channel:'H1'},{id:7,channel:'H2',name:'x'.repeat(200),limit:3}],rooms:{R1:{owner:'U'},R2:null,R3:{owner:''},H2:{owner:'U'}}}};
 const w=settings(s);assert.equal(w.hubs.length,2,'doublons et entrées vides retirés');
 assert.deepEqual([w.hubs[0].name,w.hubs[0].limit],[DEFAULT_NAME,0]);assert.equal(w.hubs[1].name.length,NAME_MAX);assert.equal(w.hubs[0].id,8,'identifiant donné');
 assert.deepEqual(Object.keys(w.rooms),['R1'],'une salle ne peut pas être un « Crée ta salle »');assert.deepEqual(w.rooms.R1.blocked,[]);
 assert.equal(isActive(s),true);assert.equal(roomCount(s),1);
 assert.deepEqual(settings({tempVoice:[1]}).hubs,[]);
});

test('V45 : saisie (nom, places) et nom des salles',()=>{
 assert.ok(cleanName('   ').error);assert.ok(cleanName('x'.repeat(NAME_MAX+1)).error);
 assert.deepEqual(cleanName(' Soirée\n  Roblox @everyone '),{name:'Soirée Roblox everyone'});
 assert.deepEqual(parseLimit(''),{limit:0});assert.deepEqual(parseLimit('illimité'),{limit:0});assert.deepEqual(parseLimit('12'),{limit:12});
 for(const bad of ['100','-1','abc','1.5'])assert.ok(parseLimit(bad).error,bad);
 assert.equal(roomName('🔊 Salle de {pseudo} #{numero}',{pseudo:'Alessio',numero:3}),'🔊 Salle de Alessio #3');
 assert.equal(roomName('',{pseudo:''}),'🔊 Salle de membre');
 assert.ok(roomName('{pseudo}'.repeat(30),{pseudo:'x'.repeat(40)}).length<=NAME_MAX);
 assert.equal(limitText(0),'sans limite');assert.equal(limitText(1),'1 place');assert.equal(limitText(5),'5 places');
});

test('V45 : anti-abus (créations et renommages)',()=>{
 _reset();const t=1e12;
 for(let k=0;k<CREATE_LIMIT;k++){assert.ok(canCreate('G','U',t+k));noteCreate('G','U',t+k);}
 assert.equal(canCreate('G','U',t+100),false);assert.ok(canCreate('G','V',t+100),'compté par membre');
 assert.ok(canCreate('G','U',t+11*60e3),'de nouveau possible après 10 minutes');
 const room={renames:[]};for(let k=0;k<RENAME_LIMIT;k++){assert.ok(canRename(room,t));room.renames.push(t);}
 assert.equal(canRename(room,t+1000),false);assert.ok(renameWait(room,t+1000)>0);assert.ok(canRename(room,t+10*60e3+1));
});

test('V45 : permissions de NexGuard vérifiées',()=>{
 assert.equal(missingCreatePerms({members:{me:{permissions:allow()}}}),'');
 assert.match(missingCreatePerms({members:{me:{permissions:{has:()=>false}}}}),/Gérer les salons.*Déplacer des membres.*Se connecter/);
 assert.equal(canEditPerms({permissionsFor:()=>({has:()=>false})},{members:{me:{}}}),false);
 assert.equal(canEditPerms({permissionsFor:()=>allow()},{members:{me:{}}}),true);
});

test('V45 : rejoindre « Crée ta salle » crée une salle, la vider la supprime',async()=>{
 const {g,s}=setup('GV1');const m=makeMember(g,'U1');
 await onTempVoiceState(...join(g,m,'HUB'));
 const ids=Object.keys(s.tempVoice.rooms);assert.equal(ids.length,1);
 const room=g.channels.cache.get(ids[0]);assert.equal(room.name,'🔊 Salle de PseudoU1');assert.equal(room.userLimit,4);assert.equal(g.created[0].parent,'CAT');
 assert.equal(m.voice.channelId,room.id,'le membre est déplacé dans sa salle');assert.equal(s.tempVoice.rooms[room.id].owner,'U1');
 assert.equal(room.sent.length,1,'panneau envoyé dans la salle');checkMessage(room.sent[0]);assert.deepEqual(room.sent[0].allowedMentions,{users:['U1']});
 assert.equal(s.tempVoice.created,1);
 const m2=makeMember(g,'U2');await onTempVoiceState(...join(g,m2,room.id));
 // Le propriétaire part : la salle passe à U2
 await onTempVoiceState(...leave(g,m));
 assert.equal(s.tempVoice.rooms[room.id].owner,'U2');assert.match(room.sent.at(-1).content,/maintenant à <@U2>/);
 // Plus personne : supprimée
 await onTempVoiceState(...leave(g,m2));
 assert.deepEqual(s.tempVoice.rooms,{});assert.ok(g.deleted.includes(room.id));
 // Les bots ne créent pas de salle
 const b=makeMember(g,'B1',{bot:true});await onTempVoiceState(...join(g,b,'HUB'));assert.deepEqual(s.tempVoice.rooms,{});
 // Une seule salle par membre : s'il en a encore une (ex. après un redémarrage), il y retourne
 const keep=makeChannel(g,'K1');g.channels.cache.set('K1',keep);keep.members.set('U2',m2);s.tempVoice.rooms.K1={owner:'U1',at:0};
 await onTempVoiceState(...join(g,m,'HUB'));assert.equal(m.voice.channelId,'K1');assert.deepEqual(Object.keys(s.tempVoice.rooms),['K1']);
 s.tempVoice.rooms={};
 // Module désactivé : rien n'est créé
 s.tempVoice.enabled=false;await onTempVoiceState(...join(g,m,'HUB'));assert.deepEqual(s.tempVoice.rooms,{});
});

test('V45 : anti-abus, permissions manquantes et membre parti',async()=>{
 const {g,s}=setup('GV2');const m=makeMember(g,'U1');
 for(let k=0;k<CREATE_LIMIT;k++){await onTempVoiceState(...join(g,m,'HUB'));await onTempVoiceState(...leave(g,m));}
 assert.equal(s.tempVoice.created,CREATE_LIMIT);
 await onTempVoiceState(...join(g,m,'HUB'));
 assert.equal(s.tempVoice.created,CREATE_LIMIT,'pas de 6e salle');assert.ok(m.disconnected,'déconnecté du hub');
 // Plafond par serveur
 _reset();const {g:g2,s:s2}=setup('GV3');for(let k=0;k<MAX_ROOMS;k++)s2.tempVoice.rooms['X'+k]={owner:'O'+k};
 const r=await createRoom(g2,makeMember(g2,'U9'),s2.tempVoice.hubs[0]);assert.equal(r.ok,false);assert.match(s2.tempVoice.lastError.text,/limite/);
 // Permissions manquantes
 const {g:g3,s:s3}=setup('GV4');g3.members.me.permissions={has:()=>false};g3.channels.cache.get('CAT').permissionsFor=()=>({has:()=>false});
 const r3=await createRoom(g3,makeMember(g3,'U1'),s3.tempVoice.hubs[0]);assert.equal(r3.ok,false);assert.match(s3.tempVoice.lastError.text,/Gérer les salons/);
 assert.equal(g3.created,undefined,'aucun salon créé');
 // Membre parti avant le déplacement : la salle est supprimée
 const {g:g4,s:s4}=setup('GV5');const m4=makeMember(g4,'U1');m4.voice.setChannel=async()=>{throw new Error('Target user is not connected to voice.');};
 const r4=await createRoom(g4,m4,s4.tempVoice.hubs[0]);assert.equal(r4.ok,false);assert.deepEqual(s4.tempVoice.rooms,{});assert.equal(g4.deleted.length,1);
});

test('V45 : ménage régulier après un redémarrage',async()=>{
 const {g,s}=setup('GV6');const t=1e12;
 const empty=makeChannel(g,'E1');g.channels.cache.set('E1',empty);
 const busyCh=makeChannel(g,'B1');g.channels.cache.set('B1',busyCh);busyCh.members.set('U1',makeMember(g,'U1'));
 const fresh=makeChannel(g,'F1');g.channels.cache.set('F1',fresh);
 s.tempVoice.rooms={E1:{owner:'A',at:t-60e3},B1:{owner:'U1',at:t-60e3},F1:{owner:'C',at:t-1000},GONE:{owner:'D',at:t-60e3}};
 await scanTempVoice({guilds:{cache:new Map([[g.id,g]])}},t);
 assert.deepEqual(Object.keys(s.tempVoice.rooms).sort(),['B1','F1'],'vide supprimée, disparue oubliée, occupée et toute neuve gardées');
 assert.ok(g.deleted.includes('E1'));assert.ok(EMPTY_GRACE>=10e3);
 // Suppression refusée par Discord : la salle est gardée pour réessayer
 const stuck=makeChannel(g,'S1');stuck.delete=async()=>{const e=new Error('Missing Permissions');e.code=50013;throw e;};g.channels.cache.set('S1',stuck);
 s.tempVoice.rooms.S1={owner:'Z',at:0};assert.equal(await deleteRoom(g,'S1'),false);assert.ok(s.tempVoice.rooms.S1);assert.match(s.tempVoice.lastError.text,/pas pu être supprimée/);
});

test('V45 : verrouiller puis rouvrir remet les permissions comme avant',async()=>{
 const g=makeGuild('GV7');const ch=makeChannel(g,'R');
 await ch.permissionOverwrites.edit('RVERIF',{Connect:true});await ch.permissionOverwrites.edit('RMUTE',{Connect:false});ch.permissionOverwrites.edits=[];
 const prev=await closePerm(ch,g,'Connect',['OWNER','BOT']);
 assert.deepEqual(prev,{GV7:null,RVERIF:'allow',RMUTE:'deny'});
 const ow=ch.permissionOverwrites.cache;
 assert.ok(ow.get('GV7').deny.has('Connect'));assert.ok(ow.get('RVERIF').deny.has('Connect'));assert.ok(ow.get('OWNER').allow.has('Connect'));assert.ok(ow.get('BOT').allow.has('Connect'));
 await reopenPerm(ch,'Connect',prev);
 assert.ok(!ow.get('GV7').deny.has('Connect')&&!ow.get('GV7').allow.has('Connect'));assert.ok(ow.get('RVERIF').allow.has('Connect'));assert.ok(ow.get('RMUTE').deny.has('Connect'));
});

test('V45 : panneau de la salle (propriétaire, staff, autres)',async()=>{
 const {g,s}=setup('GV8');const owner=makeMember(g,'U1');const other=makeMember(g,'U2');const staff=makeMember(g,'S1',{staff:true});
 await onTempVoiceState(...join(g,owner,'HUB'));const rid=Object.keys(s.tempVoice.rooms)[0];const room=g.channels.cache.get(rid);
 await onTempVoiceState(...join(g,other,rid));
 const p=roomPanel(g,room,s.tempVoice.rooms[rid]);checkMessage(p);assert.equal(ids(p).length,8);
 checkModal(renameModal(rid,'x'.repeat(150)));checkModal(limitModal(rid,4));
 // Un autre membre ne peut pas verrouiller
 let {i,out}=inter(g,`ngvoc:r:lock:${rid}`,{user:'U2',perms:false});await handleTempVoice(i);
 assert.match(out.replies[0].content,/Seul le propriétaire/);assert.equal(s.tempVoice.rooms[rid].locked,null);
 // Le propriétaire verrouille
 ({i,out}=inter(g,`ngvoc:r:lock:${rid}`,{user:'U1',perms:false}));await handleTempVoice(i);
 assert.ok(s.tempVoice.rooms[rid].locked);assert.ok(room.permissionOverwrites.cache.get('U2').allow.has('Connect'),'les présents peuvent revenir');checkMessage(out.updates[0]);
 // Renommer (2 fois max)
 ({i,out}=inter(g,`ngvoc:r:rename:${rid}`,{user:'U1'}));await handleTempVoice(i);assert.equal(out.modals.length,1);
 for(const n of ['Soirée 1','Soirée 2']){({i,out}=inter(g,`ngvoc:r:renamesave:${rid}`,{user:'U1',fields:{__modal:1,name:n}}));await handleTempVoice(i);}
 assert.equal(room.name,'Soirée 2');
 ({i,out}=inter(g,`ngvoc:r:rename:${rid}`,{user:'U1'}));await handleTempVoice(i);assert.equal(out.modals.length,0);assert.match(out.replies[0].content,/2 renommages/);
 // Places
 ({i,out}=inter(g,`ngvoc:r:limitsave:${rid}`,{user:'U1',fields:{__modal:1,limit:'abc'}}));await handleTempVoice(i);assert.equal(room.userLimit,4);
 ({i,out}=inter(g,`ngvoc:r:limitsave:${rid}`,{user:'U1',fields:{__modal:1,limit:'2'}}));await handleTempVoice(i);assert.equal(room.userLimit,2);
 // Expulser : pas le propriétaire, pas le staff, pas soi-même
 ({i,out}=inter(g,`ngvoc:r:kick:${rid}`,{user:'U1',values:['U1']}));await handleTempVoice(i);assert.match(out.replies[0].content,/propriétaire/);
 ({i,out}=inter(g,`ngvoc:r:kick:${rid}`,{user:'U1',values:['S1']}));await handleTempVoice(i);assert.match(out.replies[0].content,/staff/);
 ({i,out}=inter(g,`ngvoc:r:kick:${rid}`,{user:'U1',values:['BOT']}));await handleTempVoice(i);assert.match(out.replies[0].content,/moi-même/);
 ({i,out}=inter(g,`ngvoc:r:kick:${rid}`,{user:'U1',values:['U2']}));await handleTempVoice(i);
 assert.ok(other.disconnected);assert.deepEqual(s.tempVoice.rooms[rid].blocked,['U2']);assert.ok(room.permissionOverwrites.cache.get('U2').deny.has('Connect'));
 // Autoriser à nouveau
 ({i,out}=inter(g,`ngvoc:r:allow:${rid}`,{user:'U1',values:['U2']}));await handleTempVoice(i);
 assert.deepEqual(s.tempVoice.rooms[rid].blocked,[]);assert.ok(room.permissionOverwrites.cache.get('U2').allow.has('Connect'));
 // Le staff peut gérer la salle ; récupérer impossible tant que le propriétaire est là
 await onTempVoiceState(...join(g,other,rid));
 ({i,out}=inter(g,`ngvoc:r:claim:${rid}`,{user:'U2'}));await handleTempVoice(i);assert.match(out.replies[0].content,/encore dans la salle/);
 ({i,out}=inter(g,`ngvoc:r:hide:${rid}`,{user:'S1',member:staff}));await handleTempVoice(i);assert.ok(s.tempVoice.rooms[rid].hidden);
 // Donner la salle
 ({i,out}=inter(g,`ngvoc:r:give:${rid}`,{user:'U1',values:['U2']}));await handleTempVoice(i);assert.equal(s.tempVoice.rooms[rid].owner,'U2');
 assert.ok(room.permissionOverwrites.cache.get('U2').allow.has('ViewChannel'),'le nouveau propriétaire garde l’accès à la salle masquée');
 // Salle disparue
 ({i,out}=inter(g,'ngvoc:r:lock:INCONNU',{user:'U1'}));await handleTempVoice(i);assert.match(out.replies[0].content,/n’existe plus/);
});

test('V45 : panneau du staff dans /config panneau',async()=>{
 const {g,s}=setup('GV9');s.tempVoice={};
 // Bouton visible sur la page d'accueil du panneau
 const home=view(g,s,'accueil');checkMessage(home);assert.ok(ids(home).includes('ngvoc:open'));
 let p=panelView(g,s);checkMessage(p);assert.ok(ids(p).includes('ngvoc:hubadd'));
 // Permission « Gérer le serveur » obligatoire
 let {i,out}=inter(g,'ngvoc:open',{perms:false});await handleTempVoice(i);assert.match(out.replies[0].content,/Gérer le serveur/);
 // Activer sans salon : refusé avec une explication
 ({i,out}=inter(g,'ngvoc:toggle'));await handleTempVoice(i);assert.equal(s.tempVoice.enabled,false);assert.match(out.updates[0].content,/Ajoute d’abord/);
 // Créer le salon en un clic
 ({i,out}=inter(g,'ngvoc:create'));await handleTempVoice(i);
 assert.equal(s.tempVoice.hubs.length,1);assert.equal(s.tempVoice.enabled,true);assert.deepEqual(g.created.map(c=>c.type),[4,2]);
 // Vocal existant ; doublon refusé
 ({i,out}=inter(g,'ngvoc:hubadd',{values:['20001']}));await handleTempVoice(i);assert.equal(s.tempVoice.hubs.length,2);
 ({i,out}=inter(g,'ngvoc:hubadd',{values:['20001']}));await handleTempVoice(i);assert.equal(s.tempVoice.hubs.length,2);assert.match(out.updates[0].content,/déjà/);
 p=panelView(g,s);checkMessage(p);
 const h=s.tempVoice.hubs[1];const hv=hubView(s,h);checkMessage(hv);checkModal(hubModal(h));
 ({i,out}=inter(g,`ngvoc:hubsave:${h.id}`,{fields:{__modal:1,name:'🎮 {pseudo}',limit:'150'}}));await handleTempVoice(i);assert.equal(h.name,DEFAULT_NAME,'rien changé si erreur');
 ({i,out}=inter(g,`ngvoc:hubsave:${h.id}`,{fields:{__modal:1,name:'🎮 {pseudo}',limit:'5'}}));await handleTempVoice(i);assert.deepEqual([h.name,h.limit],['🎮 {pseudo}',5]);
 ({i,out}=inter(g,`ngvoc:hubdel:${h.id}`));await handleTempVoice(i);assert.equal(s.tempVoice.hubs.length,1);assert.equal(g.deleted.length,0,'le salon lui-même n’est pas supprimé');
 // Plafond de salons « Crée ta salle »
 for(let k=0;k<MAX_HUBS+2;k++){const c=makeChannel(g,'V'+k);g.channels.cache.set(c.id,c);({i,out}=inter(g,'ngvoc:hubadd',{values:['1000'+k]}));await handleTempVoice(i);}
 assert.equal(s.tempVoice.hubs.length,MAX_HUBS);p=panelView(g,s);checkMessage(p);assert.ok(!ids(p).includes('ngvoc:hubadd'));
 // Ménage des salles vides
 const e=makeChannel(g,'EMPTY');g.channels.cache.set('EMPTY',e);s.tempVoice.rooms.EMPTY={owner:'X',at:0};
 ({i,out}=inter(g,'ngvoc:clean'));await handleTempVoice(i);assert.deepEqual(s.tempVoice.rooms,{});
 // Pas un identifiant NexGuard vocal
 assert.equal(await handleTempVoice({customId:'ngpin:open'}),false);
});
