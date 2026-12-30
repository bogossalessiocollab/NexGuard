import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,isActive,dot,hex,planPick,botProblem,checkCandidate,dangerousPerms,staffCanManage,onCooldown,_resetCooldown,
 menuPayload,panelView,refreshMenu,onColorMemberUpdate,handleColorRoles,MAX_COLORS,PRESETS} from '../src/color-roles.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const ids=p=>(p.components||[]).flatMap(r=>(json(r).components||[]).map(c=>c.customId).filter(Boolean));
function checkMessage(p){
 const rows=p.components||[];assert.ok(rows.length<=5,'5 rangées max');
 for(const r of rows){const c=json(r).components||[];assert.ok(c.length<=5,'5 composants max');
  for(const b of c){if(b.label)assert.ok(b.label.length<=80,b.label);if(b.placeholder)assert.ok(b.placeholder.length<=150);
   if(b.options){assert.ok(b.options.length<=25,'25 choix max');for(const o of b.options){assert.ok(o.label.length<=100);if(o.description)assert.ok(o.description.length<=100);}
    assert.equal(new Set(b.options.map(o=>o.value)).size,b.options.length,'valeurs uniques');}}}
 const all=ids(p);assert.equal(new Set(all).size,all.length,'pas deux fois le même customId');
 for(const e of p.embeds||[]){const j=json(e);if(j.description)assert.ok(j.description.length<=4096);if(j.title)assert.ok(j.title.length<=256);}
 if(p.content)assert.ok(p.content.length<=2000);
 if(p.allowedMentions)assert.deepEqual(p.allowedMentions,{parse:[]});
}

test('V48 : version publiée et feuille de route',()=>{
 assert.ok(VERSION.startsWith('48.')||Number(VERSION.split('.')[0])>48);
 const h=HISTORY.find(x=>x.version==='48.0.0');assert.ok(h);assert.ok(h.changes.length>=3&&h.changes.length<=7);
 assert.ok(!UPCOMING.some(u=>u.version==='48.0.0'));assert.ok(UPCOMING.length>=5);
});

test('V48 : données abîmées réparées',()=>{
 const v=settings({colorRoles:{on:'oui',roles:['1','1','a b',5,'2',''],required:7,panel:{channel:''},uses:{'1':3,'9':2,'2':-1}}});
 assert.deepEqual([v.on,v.roles,v.required,v.panel],[false,['1','2'],null,null]);assert.deepEqual(v.uses,{'1':3});
 assert.deepEqual(settings({colorRoles:[1]}).roles,[]);
 assert.equal(settings({colorRoles:{roles:Array.from({length:40},(_,k)=>String(100+k))}}).roles.length,MAX_COLORS);
 assert.equal(isActive({colorRoles:{on:true,roles:[]}}),false);assert.equal(isActive({colorRoles:{on:true,roles:['1']}}),true);
});

test('V48 : ronds de couleur et code hexadécimal',()=>{
 assert.equal(dot(0xe74c3c),'🔴');assert.equal(dot(0xe67e22),'🟠');assert.equal(dot(0xf1c40f),'🟡');assert.equal(dot(0x2ecc71),'🟢');
 assert.equal(dot(0x3498db),'🔵');assert.equal(dot(0x9b59b6),'🟣');assert.equal(dot(0xfffffe),'⚪');assert.equal(dot(0x111111),'⚫');assert.equal(dot(0),'⚪');
 assert.equal(hex(0xff),'#0000ff');assert.equal(PRESETS.length,10);
});

test('V48 : une seule couleur à la fois',()=>{
 const v=settings({colorRoles:{roles:['R','G','B']}});
 assert.deepEqual(planPick(v,['X','R'],'G'),{add:'G',remove:['R']});
 assert.deepEqual(planPick(v,['R','B'],'R'),{add:null,remove:['B']},'deux couleurs : on garde la choisie');
 assert.deepEqual(planPick(v,['R','X'],'none'),{add:null,remove:['R']},'les autres rôles ne sont jamais touchés');
 assert.deepEqual(planPick(v,[],'none'),{add:null,remove:[]});
 assert.ok(planPick(v,[],'Z').error,'rôle hors liste refusé');
});

test('V48 : contrôles de sécurité des rôles',()=>{
 const me={permissions:{has:()=>true},roles:{highest:{position:10}}};
 const g={id:'G',ownerId:'OWN',members:{me}};
 const safe={id:'R',position:5,permissions:{has:()=>false}};
 assert.equal(botProblem(g,safe),'');
 assert.match(botProblem(g,null),/introuvable/);
 assert.match(botProblem(g,{id:'G',position:0}),/@everyone/);
 assert.match(botProblem(g,{id:'X',managed:true,position:1}),/géré/);
 assert.match(botProblem(g,{id:'X',position:10}),/au-dessus/);
 assert.match(botProblem({...g,members:{me:{permissions:{has:()=>false},roles:{highest:{position:10}}}}},safe),/Gérer les rôles/);
 const admin={id:'A',position:2,permissions:{has:()=>true}};
 assert.ok(dangerousPerms(admin).includes('Administrator'));assert.deepEqual(dangerousPerms(safe),[]);
 const staff={id:'S',roles:{highest:{position:4}}};
 assert.match(checkCandidate(g,staff,admin),/permissions de staff/);
 assert.match(checkCandidate(g,staff,safe),/au-dessus de ton rôle/,'le staff ne donne pas un rôle plus haut que lui');
 assert.equal(staffCanManage(g,{id:'OWN',roles:{highest:{position:0}}},safe),true,'le propriétaire peut tout');
 assert.equal(checkCandidate(g,{id:'S2',roles:{highest:{position:8}}},safe),'');
});

test('V48 : anti-spam de 3 secondes',()=>{
 _resetCooldown();
 assert.equal(onCooldown('G','U',1000),false);assert.equal(onCooldown('G','U',2000),true);assert.equal(onCooldown('G','U',4500),false);
 assert.equal(onCooldown('G','V',2000),false,'chaque membre a son propre délai');
});

// ---------- Serveur imité ----------
function setup(gid,{botPerms=true}={}){
 _resetCooldown();
 const s=getGuild(gid);s.config={logs:'LOGS'};delete s.colorRoles;
 const roles=new Map();let n=0;
 const mkRole=(id,name,color,position,{danger=false}={})=>{const r={id,name,color,position,managed:false,permissions:{has:()=>danger},setPosition:async p=>{r.position=p;}};roles.set(id,r);return r;};
 mkRole('R1','Rouge',0xe74c3c,3);mkRole('R2','Bleu',0x3498db,4);mkRole('ADM','Admin',0,6,{danger:true});mkRole('HIGH','Tout en haut',0x123456,50);mkRole('VIP','VIP',0,2);
 const created=[];
 const sent=[],logs=[];const messages=new Map();
 const mkChannel=id=>({id,send:async p=>{const m={id:'MSG'+(++n),...p,edits:[],deleted:false,edit:async q=>{m.edits.push(q);return m;},delete:async()=>{m.deleted=true;messages.delete(m.id);}};messages.set(m.id,m);sent.push({where:id,...p,msg:m});return m;},
  permissionsFor:()=>({has:()=>true}),messages:{fetch:async mid=>{const m=messages.get(mid);if(!m)throw new Error('Unknown Message');return m;}}});
 const channels=new Map([['C1',mkChannel('C1')],['C2',mkChannel('C2')],['LOGS',{id:'LOGS',send:async p=>{logs.push(p.content);}}]]);
 const me={id:'BOT',permissions:{has:()=>botPerms},roles:{highest:{position:20}}};
 const guild={id:gid,ownerId:'OWNER',name:'Serveur test',members:{me},channels:{cache:channels,fetch:async()=>null},
  roles:{cache:roles,create:async o=>{const r=mkRole('NEW'+(++n),o.name,o.color,1);created.push(o);return r;}}};
 const mkMember=(id,start=[],top=1)=>{const c=new Map(start.map(r=>[r,roles.get(r)||{id:r}]));const m={id,guild,roles:{cache:c,highest:{position:top},
  add:async r=>{c.set(r,roles.get(r));},remove:async list=>{for(const r of [].concat(list))c.delete(r);}}};return m;};
 return {s,guild,sent,logs,roles,created,channels,mkMember,messages};
}
function inter(ctx,{customId,perms=true,values=[],user='ADMIN',member=null}={}){
 const out={replies:[],updates:[],edits:[]};
 const i={customId,values,guildId:ctx.guild.id,guild:ctx.guild,user:{id:user,toString:()=>`<@${user}>`},member:member||ctx.mkMember(user,[],30),memberPermissions:{has:()=>perms},deferred:false,
  isMessageComponent:()=>true,isModalSubmit:()=>false,reply:async p=>{out.replies.push(p);},update:async p=>{out.updates.push(p);},deferUpdate:async()=>{i.deferred=true;},editReply:async p=>{out.edits.push(p);}};
 return {i,out};
}
const last=out=>out.edits.at(-1)||out.updates.at(-1)||out.replies.at(-1);
const run=async(ctx,o)=>{const r=inter(ctx,o);assert.equal(await handleColorRoles(r.i),true);return r;};

test('V48 : parcours complet du staff',async()=>{
 const ctx=setup('G48-staff');const {s,sent,logs,created,roles}=ctx;
 assert.equal(await handleColorRoles(inter(ctx,{customId:'ngcnt:open'}).i),false,'autre module : pas pour nous');
 let r=await run(ctx,{customId:'ngcol:open',perms:false});assert.match(r.out.replies[0].content,/Gérer le serveur/);assert.equal(r.out.replies[0].flags,64);
 r=await run(ctx,{customId:'ngcol:open'});checkMessage(last(r.out));
 assert.deepEqual(ids(last(r.out)),['ngcol:add','ngcol:req','ngcol:pub','ngcol:on','ngcol:presets','ngcol:refresh','ngcfg:page:accueil']);
 r=await run(ctx,{customId:'ngcol:pub',values:['C1']});assert.match(last(r.out).content,/Ajoute d’abord/);
 // Ajout : un rôle sûr accepté, un rôle admin et un rôle au-dessus de NexGuard refusés.
 r=await run(ctx,{customId:'ngcol:add',values:['R1','ADM','HIGH']});const v=settings(s);
 assert.deepEqual(v.roles,['R1']);assert.match(last(r.out).content,/Ajouté : <@&R1>/);assert.match(last(r.out).content,/ADM> : il donne des permissions de staff/);assert.match(last(r.out).content,/HIGH> : le rôle est au-dessus/);
 assert.ok(logs.some(l=>/ajouté <@&R1>/.test(l)));
 // Couleurs prêtes : créées sans permission et placées sous NexGuard.
 r=await run(ctx,{customId:'ngcol:presets'});assert.match(last(r.out).content,/10 couleur\(s\) créée\(s\)/);
 assert.equal(created.length,10);assert.ok(created.every(o=>Array.isArray(o.permissions)&&!o.permissions.length&&o.mentionable===false));
 assert.equal(v.roles.length,11);assert.equal(roles.get(v.roles[1]).position,19,'juste sous NexGuard');assert.equal(v.on,true);
 checkMessage(last(r.out));
 // Une 2e fois : les rôles existants sont repris, pas recréés.
 r=await run(ctx,{customId:'ngcol:presets'});assert.equal(created.length,10,'pas de doublon');
 // Publication.
 r=await run(ctx,{customId:'ngcol:pub',values:['C1']});assert.match(last(r.out).content,/Menu publié dans <#C1>/);
 const menu=sent.at(-1);checkMessage(menu);assert.deepEqual(ids(menu),['ngcol:pick']);
 const opts=json(menu.components[0]).components[0].options;assert.equal(opts.length,12);assert.equal(opts.at(-1).value,'none');
 assert.deepEqual(v.panel,{channel:'C1',message:menu.msg.id});
 // Retirer une couleur : le menu publié se met à jour tout seul.
 r=await run(ctx,{customId:'ngcol:del',values:['R1']});assert.ok(!v.roles.includes('R1'));assert.match(last(r.out).content,/menu publié a été mis à jour/);
 assert.equal(menu.msg.edits.length,1);assert.ok(!json(menu.msg.edits[0].components[0]).components[0].options.some(o=>o.value==='R1'));
 // Republier ailleurs : l'ancien menu est supprimé.
 r=await run(ctx,{customId:'ngcol:pub',values:['C2']});assert.equal(menu.msg.deleted,true);assert.equal(v.panel.channel,'C2');
 // Rôle requis.
 r=await run(ctx,{customId:'ngcol:req',values:[v.roles[0]]});assert.match(last(r.out).content,/Choisis un autre rôle requis/);
 r=await run(ctx,{customId:'ngcol:req',values:['VIP']});assert.equal(v.required,'VIP');
 r=await run(ctx,{customId:'ngcol:add',values:['VIP']});assert.match(last(r.out).content,/c’est le rôle requis/);
 r=await run(ctx,{customId:'ngcol:req',values:[]});assert.equal(v.required,null);
 // Menu supprimé à la main : signalé, puis oublié.
 ctx.messages.clear();r=await run(ctx,{customId:'ngcol:refresh'});assert.match(last(r.out).content,/introuvable/);assert.equal(v.panel,null);
 r=await run(ctx,{customId:'ngcol:on'});assert.equal(v.on,false);
 checkMessage(panelView(ctx.guild,s,'x'.repeat(1900)));
});

test('V48 : un membre choisit sa couleur',async()=>{
 const ctx=setup('G48-pick');const {s,logs}=ctx;const v=settings(s);v.roles=['R1','R2'];
 const m=ctx.mkMember('U',['R1','AUTRE']);
 let r=await run(ctx,{customId:'ngcol:pick',values:['R2'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/désactivés/);
 v.on=true;
 r=await run(ctx,{customId:'ngcol:pick',values:['R2'],perms:false,user:'U',member:m});
 assert.match(r.out.replies[0].content,/Nouvelle couleur : <@&R2>.*ancienne a été retirée/);assert.equal(r.out.replies[0].flags,64);assert.deepEqual(r.out.replies[0].allowedMentions,{parse:[]});
 assert.deepEqual([...m.roles.cache.keys()].sort(),['AUTRE','R2'],'les autres rôles du membre sont gardés');assert.equal(v.uses.R2,1);
 r=await run(ctx,{customId:'ngcol:pick',values:['none'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/Doucement/,'anti-spam');
 _resetCooldown();
 r=await run(ctx,{customId:'ngcol:pick',values:['none'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/retirée/);assert.deepEqual([...m.roles.cache.keys()],['AUTRE']);
 _resetCooldown();r=await run(ctx,{customId:'ngcol:pick',values:['ADM'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/plus proposée/);
 // Rôle requis.
 v.required='VIP';_resetCooldown();
 r=await run(ctx,{customId:'ngcol:pick',values:['R1'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/réservées.*VIP/);
 const vip=ctx.mkMember('W',['VIP']);
 r=await run(ctx,{customId:'ngcol:pick',values:['R1'],perms:false,user:'W',member:vip});assert.ok(vip.roles.cache.has('R1'));
 // Le membre perd le rôle requis : sa couleur part avec.
 const before={roles:{cache:new Map([['VIP',1],['R1',1]])}};vip.roles.cache.delete('VIP');
 assert.equal(await onColorMemberUpdate(before,vip),true);assert.equal(vip.roles.cache.has('R1'),false);assert.ok(logs.some(l=>/plus le rôle requis/.test(l)));
 assert.equal(await onColorMemberUpdate(before,vip),false,'plus rien à retirer');
 // Rôle devenu dangereux après coup : jamais donné.
 v.required=null;ctx.roles.get('R2').permissions={has:()=>true};_resetCooldown();
 r=await run(ctx,{customId:'ngcol:pick',values:['R2'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/permissions de staff/);assert.equal(m.roles.cache.has('R2'),false);
});

test('V48 : sans « Gérer les rôles », NexGuard refuse proprement',async()=>{
 const ctx=setup('G48-noperm',{botPerms:false});const {s}=ctx;
 let r=await run(ctx,{customId:'ngcol:presets'});assert.match(last(r.out).content,/Gérer les rôles/);assert.equal(ctx.created.length,0);
 r=await run(ctx,{customId:'ngcol:add',values:['R1']});assert.match(last(r.out).content,/Gérer les rôles/);assert.deepEqual(settings(s).roles,[]);
 const v=settings(s);v.on=true;v.roles=['R1'];const m=ctx.mkMember('U');
 r=await run(ctx,{customId:'ngcol:pick',values:['R1'],perms:false,user:'U',member:m});assert.match(r.out.replies[0].content,/Je ne peux pas/);assert.equal(m.roles.cache.size,0);
});

test('V48 : vues dans les limites de Discord et bouton du panneau',async()=>{
 const ctx=setup('G48-view');const {s,guild,roles}=ctx;const v=settings(s);
 for(let k=0;k<MAX_COLORS;k++){roles.set('C'+k,{id:'C'+k,name:'Couleur très longue '.repeat(8)+k,color:k*99999,position:3,permissions:{has:()=>false}});v.roles.push('C'+k);}
 v.required='VIP';v.on=true;v.panel={channel:'C1',message:'GONE'};
 const p=panelView(guild,s,'✅ ok');checkMessage(p);assert.equal(p.components.length,5);
 assert.ok(json(p.components[4]).components.find(b=>b.customId==='ngcol:presets').disabled,'liste pleine');
 const m=menuPayload(guild,s);checkMessage(m);assert.equal(json(m.components[0]).components[0].options.length,25);
 assert.equal(await refreshMenu(guild,s),'gone');
 const cfg=view({id:'G48-cfg'},getGuild('G48-cfg'),'accueil');checkMessage(cfg);
 for(const k of ['ngcol:open','ngcnt:open','ngvoc:open','ngpin:open'])assert.ok(ids(cfg).includes(k),k);
 const empty=menuPayload({id:'X'},{});assert.deepEqual(empty.components,[]);
});
