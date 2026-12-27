import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,parseDuration,durationText,roleProblem,plan,active,panelView,handleTempRoles,scanTempRoles,onTempRoleMemberJoin,onTempRoleMemberUpdate,MAX_ACTIVE,GIVE_UP_MS} from '../src/temp-roles.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {extraDefinitions} from '../src/extra.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const H=3600e3,DAY=864e5;
const ids=payload=>(payload.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(payload){
 const rows=payload.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');for(const b of c){if(b.label)assert.ok(b.label.length<=80,b.label);for(const o of b.options||[]){assert.ok(o.label.length<=100);assert.ok(o.description.length<=100);}assert.ok((b.options||[]).length<=25);}}
 const all=ids(payload);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of payload.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(payload.content)assert.ok(payload.content.length<=2000);
}

test('V41 : version publiée et annonce tenue',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=41);
 const h=HISTORY.find(x=>x.version==='41.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='41.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V41 : sous-commandes /role temporaire et /role temporaires (pas de nouvelle commande)',()=>{
 const role=extraDefinitions.map(json).find(c=>c.name==='role');assert.ok(role);
 const subs=role.options.map(o=>o.name);
 assert.ok(subs.includes('temporaire')&&subs.includes('temporaires'));
 for(const k of ['ajouter','retirer','creer','supprimer','info'])assert.ok(subs.includes(k),'sous-commandes existantes gardées');
 assert.ok(role.description.length<=100);
 const t=role.options.find(o=>o.name==='temporaire');
 assert.deepEqual(t.options.map(o=>o.name),['membre','role','duree','raison','prevenir']);
 for(const o of t.options)assert.ok(o.description.length<=100,o.description);
});

test('V41 : lecture des durées',()=>{
 assert.equal(parseDuration('30min').ms,30*60e3);assert.equal(parseDuration('2h').ms,2*H);
 assert.equal(parseDuration('7j').ms,7*DAY);assert.equal(parseDuration('7d').ms,7*DAY);
 assert.equal(parseDuration('1j12h').ms,36*H);assert.equal(parseDuration('1 j 12 h').ms,36*H);
 assert.equal(parseDuration('1j et 30min').ms,DAY+30*60e3);
 assert.equal(parseDuration('2 semaines').ms,14*DAY);assert.equal(parseDuration('2sem').ms,14*DAY);
 assert.equal(parseDuration('1 mois').ms,30*DAY);assert.equal(parseDuration('3 Jours').ms,3*DAY);
 assert.equal(parseDuration('45m').ms,45*60e3,'m = minutes');
 assert.deepEqual(parseDuration('+3j'),{ms:3*DAY,extend:true});assert.equal(parseDuration('2h').extend,false);
 for(const bad of ['','abc','0h','10','2x','2h abc','366j','13mois','h2','-2h','+'])assert.ok(parseDuration(bad).error,bad);
 assert.equal(durationText(36*H),'1 j 12 h');assert.equal(durationText(90*60e3),'1 h 30 min');
});

test('V41 : permissions et hiérarchie vérifiées',()=>{
 const me={permissions:{has:()=>true},roles:{highest:{position:10}}};
 const guild={id:'G',ownerId:'OWN',members:{me}};
 const r=(id,position,extra={})=>({id,position,permissions:{has:()=>false},...extra});
 const mod={id:'MOD',roles:{highest:{position:6}}};
 assert.equal(roleProblem(guild,r('R',5),mod),null);
 assert.match(roleProblem(guild,null,mod),/introuvable/);
 assert.match(roleProblem(guild,r('G',0),mod),/everyone/);
 assert.match(roleProblem(guild,r('R',5,{managed:true}),mod),/géré/);
 assert.match(roleProblem(guild,r('R',12),mod),/au-dessus/,'rôle au-dessus de NexGuard');
 assert.match(roleProblem(guild,r('R',6),mod),/en dessous/,'rôle égal au rôle du modérateur');
 assert.match(roleProblem(guild,r('R',3,{permissions:{has:()=>true}}),mod),/administrateur/);
 assert.equal(roleProblem(guild,r('R',8,{permissions:{has:()=>true}}),{id:'OWN',roles:{highest:{position:1}}}),null,'le propriétaire peut tout donner sous NexGuard');
 assert.match(roleProblem({...guild,members:{me:{...me,permissions:{has:()=>false}}}},r('R',5),mod),/Gérer les rôles/);
});

test('V41 : enregistrement, remplacement, prolongation et limites',()=>{
 const now=Date.UTC(2026,11,27,18,0);const v=settings({});
 assert.ok(plan(v,{user:'A',role:'R',ms:H,by:'M',hasRole:true},now).error,'rôle déjà permanent : refusé');
 assert.ok(plan(v,{user:'A',role:'R',ms:H,extend:true,by:'M'},now).error,'rien à prolonger');
 const a=plan(v,{user:'A',role:'R',ms:2*H,by:'M',reason:'  Événement   VIP '},now);
 assert.equal(a.state,'new');assert.equal(a.entry.until,now+2*H);assert.equal(a.entry.reason,'Événement VIP');assert.equal(a.entry.id,1);
 const b=plan(v,{user:'A',role:'R',ms:H,by:'M2',hasRole:true},now);assert.equal(b.state,'replaced');assert.equal(b.entry.until,now+H);assert.equal(v.list.length,1);
 const c=plan(v,{user:'A',role:'R',ms:3*DAY,extend:true,by:'M'},now);assert.equal(c.state,'extended');assert.equal(c.entry.until,now+H+3*DAY);
 assert.ok(plan(v,{user:'A',role:'R',ms:364*DAY,extend:true,by:'M'},now).error,'365 jours au total au maximum');
 assert.equal(active(v,now).length,1);
 const full=settings({});for(let k=0;k<MAX_ACTIVE;k++)plan(full,{user:'U'+k,role:'R',ms:H,by:'M'},now);
 assert.match(plan(full,{user:'X',role:'R',ms:H,by:'M'},now).error,/maximum/);
 // Données abîmées réparées.
 const s={tempRoles:{list:[{id:7,user:'A',role:'R',until:1}]}};assert.equal(settings(s).seq,7);
 assert.deepEqual(settings({tempRoles:[1,2]}).list,[]);
});

test('V41 : panneau dans les limites de Discord, bouton dans /config panneau',()=>{
 const now=Date.now();const s={config:{}};const v=settings(s);
 for(let k=0;k<60;k++)plan(v,{user:String(10**17+k),role:String(2*10**17+k),ms:(k+1)*H,by:'M',reason:'r'.repeat(200)},now);
 const p=panelView({id:'G',members:{cache:new Map()},roles:{cache:new Map()}},s,'✅ ok',now);checkMessage(p);
 assert.deepEqual(ids(p),['ngtrole:del','ngtrole:open','ngcfg:page:accueil']);
 assert.deepEqual(ids(panelView({id:'G'},{config:{}})),['ngtrole:open','ngcfg:page:accueil'],'pas de menu vide');
 const g=getGuild('G41-view');const cfg=view({id:'G41-view'},g,'accueil');checkMessage(cfg);
 for(const k of ['ngtrole:open','ngevt:open','ngapp:open','ngsched:open','ngstar:open'])assert.ok(ids(cfg).includes(k),k);
});

// ---------- Parcours complet ----------
function setup(gid){
 const s=getGuild(gid);s.config={logs:'LOGS'};delete s.tempRoles;
 const logs=[],dms={};
 const roles=new Map([['VIP',{id:'VIP',name:'VIP',position:3,permissions:{has:()=>false}}],['TOP',{id:'TOP',name:'Top',position:20,permissions:{has:()=>false}}]]);
 const members=new Map();
 const mkMember=(id,list=[])=>{const set=new Set(list);const m={id,displayName:'M'+id,guild:null,roles:{cache:set,highest:{position:id==='MOD'?6:1},
  add:async r=>{if(m.refuse)throw new Error('Missing Permissions');set.add(r);},remove:async r=>{if(m.refuse)throw new Error('Missing Permissions');set.delete(r);}}};members.set(id,m);return m;};
 const guild={id:gid,name:'Serveur test',ownerId:'OWN',roles:{cache:roles,fetch:async id=>roles.get(id)||null},
  members:{me:{permissions:{has:()=>true},roles:{highest:{position:10}}},cache:members,fetch:async id=>members.get(id)||Promise.reject(new Error('Unknown Member'))},
  channels:{cache:new Map([['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]])},
  client:{users:{fetch:async id=>({send:async p=>{if(id==='CLOSED')throw new Error('Cannot send');(dms[id]??=[]).push(p.content);}})}}};
 for(const m of members.values())m.guild=guild;
 const client={guilds:{cache:new Map([[gid,guild]])}};
 return {s,guild,logs,dms,roles,members,mkMember:(id,l)=>{const m=mkMember(id,l);m.guild=guild;return m;},client};
}
function cmd(guild,{sub='temporaire',user='MOD',perms=true,opts={}}={}){
 const out={replies:[],updates:[]};
 const i={commandName:'role',guildId:guild.id,guild,user:{id:user,tag:user,toString:()=>`<@${user}>`},member:guild.members.cache.get(user)||{roles:{highest:{position:0}}},
  memberPermissions:{has:()=>perms},isChatInputCommand:()=>true,isMessageComponent:()=>false,deferred:false,replied:false,
  options:{getSubcommand:()=>sub,getUser:k=>opts[k]?{id:opts[k],bot:opts.bot}:null,getRole:k=>opts[k]?guild.roles.cache.get(opts[k])||null:null,getString:k=>opts[k]??null,getBoolean:k=>opts[k]??null},
  reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);}};
 return {i,out};
}
function comp(guild,{customId,values=[],user='MOD',perms=true}){
 const out={replies:[],updates:[]};
 const i={customId,values,guildId:guild.id,guild,user:{id:user,tag:user,toString:()=>`<@${user}>`},member:guild.members.cache.get(user),
  memberPermissions:{has:()=>perms},isChatInputCommand:()=>false,isMessageComponent:()=>true,
  reply:async p=>{i.replied=true;out.replies.push(p);},followUp:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);}};
 return {i,out};
}

test('V41 : donner un rôle temporaire avec la commande',async()=>{
 const ctx=setup('G41-give');const {guild,s,logs,dms,mkMember}=ctx;
 mkMember('MOD');const a=mkMember('A');mkMember('CLOSED');
 let {i,out}=cmd(guild,{perms:false,opts:{membre:'A',role:'VIP',duree:'2h'}});
 assert.equal(await handleTempRoles(i),true);assert.match(out.replies[0].content,/Gérer les rôles/);assert.ok(!a.roles.cache.has('VIP'));
 ({i,out}=cmd(guild,{opts:{membre:'A',role:'VIP',duree:'demain'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/Durée non comprise/);
 ({i,out}=cmd(guild,{opts:{membre:'A',role:'TOP',duree:'2h'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/au-dessus/);assert.ok(!a.roles.cache.has('TOP'));
 ({i,out}=cmd(guild,{opts:{membre:'ZZ',role:'VIP',duree:'2h'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/pas sur le serveur/);
 ({i,out}=cmd(guild,{opts:{membre:'A',bot:true,role:'VIP',duree:'2h'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/bots/);
 ({i,out}=cmd(guild,{opts:{membre:'A',role:'VIP',duree:'2h',raison:'Gagnant du tournoi'}}));await handleTempRoles(i);
 assert.match(out.replies[0].content,/✅ Rôle <@&VIP> donné/);assert.ok(a.roles.cache.has('VIP'));
 const v=settings(s);assert.equal(v.list.length,1);assert.equal(v.list[0].reason,'Gagnant du tournoi');
 assert.equal(logs.length,1);assert.match(logs[0],/donné le rôle temporaire/);assert.match(dms.A[0],/Tu as reçu un rôle temporaire/);
 ({i,out}=cmd(guild,{opts:{membre:'A',role:'VIP',duree:'+1j'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/prolongé/);
 assert.ok(v.list[0].until>Date.now()+DAY);assert.match(dms.A[1],/prolongé/);
 // Rôle déjà permanent : refusé, rien n'est enregistré.
 const b=mkMember('B',['VIP']);({i,out}=cmd(guild,{opts:{membre:'B',role:'VIP',duree:'2h'}}));await handleTempRoles(i);
 assert.match(out.replies[0].content,/permanente/);assert.equal(v.list.length,1);assert.ok(b.roles.cache.has('VIP'));
 // Messages privés fermés, et prévenir:false.
 ({i,out}=cmd(guild,{opts:{membre:'CLOSED',role:'VIP',duree:'2h'}}));await handleTempRoles(i);assert.match(out.replies[0].content,/messages privés fermés/);
 const c=mkMember('C');({i,out}=cmd(guild,{opts:{membre:'C',role:'VIP',duree:'2h',prevenir:false}}));await handleTempRoles(i);assert.ok(!dms.C);assert.ok(c.roles.cache.has('VIP'));
 // Discord refuse : rien n'est gardé.
 const d=mkMember('D');d.refuse=true;({i,out}=cmd(guild,{opts:{membre:'D',role:'VIP',duree:'2h'}}));await handleTempRoles(i);
 assert.match(out.replies[0].content,/Discord a refusé/);assert.ok(!v.list.some(e=>e.user==='D'));
});

test('V41 : retrait automatique à la fin, une seule fois, même après redémarrage',async()=>{
 const ctx=setup('G41-scan');const {guild,s,logs,dms,mkMember,client}=ctx;
 const a=mkMember('A',['VIP']);const b=mkMember('B',['VIP']);
 const now=Date.now();const v=settings(s);
 plan(v,{user:'A',role:'VIP',ms:H,by:'M',dm:true},now-2*H);    // déjà fini (bot hors ligne pendant la fin)
 v.list[0].until=now-H;
 plan(v,{user:'B',role:'VIP',ms:2*H,by:'M',dm:false},now);                 // pas encore fini
 plan(v,{user:'GONE',role:'VIP',ms:H,by:'M'},now-2*H);v.list[2].until=now-1; // membre parti
 plan(v,{user:'A',role:'DELETED',ms:H,by:'M'},now-2*H);v.list[3].until=now-1; // rôle supprimé
 // Simule un redémarrage : les données sont relues depuis l'objet sauvegardé.
 s.tempRoles=JSON.parse(JSON.stringify(s.tempRoles));
 assert.equal(await scanTempRoles(client,now),3);
 assert.ok(!a.roles.cache.has('VIP'));assert.ok(b.roles.cache.has('VIP'));
 assert.deepEqual(settings(s).list.map(e=>e.user),['B']);
 assert.equal(logs.filter(l=>/Fin du rôle temporaire/.test(l)).length,1);assert.match(dms.A[0],/terminé/);
 assert.equal(await scanTempRoles(client,now+60e3),0,'rien deux fois');
 await scanTempRoles(client,now+3*H);assert.ok(!b.roles.cache.has('VIP'));assert.ok(!dms.B,'prevenir:false respecté');
 assert.equal(settings(s).list.length,0);
});

test('V41 : retrait impossible signalé une fois, abandon après 7 jours',async()=>{
 const ctx=setup('G41-fail');const {s,logs,mkMember,client}=ctx;
 const a=mkMember('A',['VIP']);a.refuse=true;const now=Date.now();const v=settings(s);
 plan(v,{user:'A',role:'VIP',ms:H,by:'M'},now-2*H);v.list[0].until=now-1;
 await scanTempRoles(client,now);await scanTempRoles(client,now+60e3);
 assert.equal(logs.filter(l=>/Impossible de retirer/.test(l)).length,1);assert.equal(settings(s).list.length,1);assert.ok(settings(s).list[0].failed);
 await scanTempRoles(client,now+GIVE_UP_MS+60e3);assert.equal(settings(s).list.length,0);assert.ok(logs.some(l=>/Abandon/.test(l)));
 a.refuse=false;
});

test('V41 : partir et revenir avant la fin rend le rôle ; retrait manuel arrête le suivi',async()=>{
 const ctx=setup('G41-join');const {guild,s,logs,mkMember}=ctx;
 const now=Date.now();const v=settings(s);
 plan(v,{user:'A',role:'VIP',ms:DAY,by:'M'},now);plan(v,{user:'A',role:'OLD',ms:H,by:'M'},now-2*H);
 const back=mkMember('A');
 assert.equal(await onTempRoleMemberJoin(back,now),1);assert.ok(back.roles.cache.has('VIP'));assert.ok(!back.roles.cache.has('OLD'),'fini : pas remis');
 assert.ok(logs.some(l=>/est revenu/.test(l)));
 // Retrait à la main par le staff.
 const before={id:'A',roles:{cache:new Set(['VIP'])}};const after={id:'A',guild,roles:{cache:new Set()}};
 assert.equal(await onTempRoleMemberUpdate({...before,partial:true},after,now),false,'ancien état inconnu : rien');
 assert.equal(await onTempRoleMemberUpdate(before,after,now),true);
 assert.ok(!settings(s).list.some(e=>e.role==='VIP'));assert.ok(logs.some(l=>/retiré à la main/.test(l)));
 // Pendant le retrait par NexGuard, pas de faux « retiré à la main ».
 plan(v,{user:'A',role:'VIP',ms:H,by:'M'},now);settings(s).list.find(e=>e.role==='VIP').removing=true;
 assert.equal(await onTempRoleMemberUpdate(before,after,now),false);
});

test('V41 : liste du staff et retrait anticipé avec le menu',async()=>{
 const ctx=setup('G41-panel');const {guild,s,logs,mkMember}=ctx;
 mkMember('MOD');const a=mkMember('A');
 let {i,out}=cmd(guild,{opts:{membre:'A',role:'VIP',duree:'7j'}});await handleTempRoles(i);
 ({i,out}=cmd(guild,{sub:'temporaires'}));await handleTempRoles(i);
 checkMessage(out.replies[0]);assert.match(json(out.replies[0].embeds[0]).description,/En cours \(1\//);
 ({i,out}=comp(guild,{customId:'ngtrole:open',perms:false}));await handleTempRoles(i);assert.match(out.replies[0].content,/Gérer les rôles/);
 const id=String(settings(s).list[0].id);
 ({i,out}=comp(guild,{customId:'ngtrole:del',values:[id]}));await handleTempRoles(i);
 assert.match(out.updates[0].content,/retiré/);assert.ok(!a.roles.cache.has('VIP'));assert.equal(settings(s).list.length,0);
 assert.ok(logs.some(l=>/avant la fin/.test(l)));
 ({i,out}=comp(guild,{customId:'ngtrole:del',values:[id]}));await handleTempRoles(i);assert.match(out.updates[0].content,/déjà terminé/);
 // Une autre commande /role n'est pas interceptée.
 ({i}=cmd(guild,{sub:'ajouter'}));assert.equal(await handleTempRoles(i),false);
 assert.equal(await handleTempRoles({customId:'ngevt:open',isChatInputCommand:()=>false}),false);
});
