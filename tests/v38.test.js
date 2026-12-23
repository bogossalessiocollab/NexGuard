import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,level,xpFor,addXp,voiceGains,scanVoiceXp,noXpHere,tiers,parseVoice,parseTier,panelView,voiceModal,tierModal,handleLevelsPlus,roleProblem,activeInVoice,levelUpText,voiceLine,dayKey,DEFAULTS} from '../src/levels-plus.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
let n=0;const gid=()=>`G38_${++n}`;

function makeGuild(id,{rolePos=10,canManage=true,channels={}}={}){
 const sent=[];
 const roles=new Map([['R1',{id:'R1',position:5,managed:false}],['RHIGH',{id:'RHIGH',position:50,managed:false}],['RBOT',{id:'RBOT',position:1,managed:true}]]);
 const chans=new Map(Object.entries(channels));
 const guild={id,afkChannelId:'AFK',roles:{cache:roles},channels:{cache:chans,fetch:async x=>chans.get(x)||null},
  members:{me:{permissions:{has:()=>canManage},roles:{highest:{position:rolePos}}}},voiceStates:{cache:new Map()},sent};
 return guild;
}
function member(guild,id,{bot=false}={}){
 const have=new Set();
 return {id,guild,user:{id,bot},roles:{cache:{has:r=>have.has(r)},add:async r=>{have.add(r.id||r);}},have};
}
function textChannel(id,sent){return {id,send:async p=>{sent.push(p);return {id:'MSG'};},permissionsFor:()=>({has:()=>true})};}
function voice(guild,channelId,m,over={}){guild.voiceStates.cache.set(m.id,{channelId,member:m,selfDeaf:false,serverDeaf:false,selfMute:false,serverMute:false,suppress:false,...over});}

test('V38 : version publiée et annonce tenue',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=38);
 const h=HISTORY.find(x=>x.version==='38.0.0');assert.ok(h,'V38 dans l’historique');
 assert.ok(h.changes.length>=3&&h.changes.length<=7);for(const c of h.changes)assert.ok(c.length<=200,c);
 assert.ok(!UPCOMING.some(u=>u.version==='38.0.0'));
 assert.ok(UPCOMING.length>=5,'au moins 5 versions à venir');
});

test('V38 : réglages par défaut et formule de niveau inchangée',()=>{
 const l=settings({});
 assert.equal(l.voice,true);assert.equal(l.voiceXp,DEFAULTS.voiceXp);assert.equal(l.voiceCap,180);assert.equal(l.minHumans,2);assert.equal(l.announce,'ici');
 assert.deepEqual(l.noXp,[]);assert.deepEqual(l.rewards,{});
 assert.equal(level(0),0);assert.equal(level(99),0);assert.equal(level(100),1);assert.equal(level(400),2);assert.equal(xpFor(3),900);
 assert.match(dayKey(Date.UTC(2027,0,1,23,30)),/^2027-01-02$/,'jour de Bruxelles');
});

test('V38 : lecture des fenêtres',()=>{
 assert.deepEqual(parseVoice({rate:'5',cap:'0',min:'1'}),{voiceXp:5,voiceCap:0,minHumans:1});
 for(const bad of [{rate:'0',cap:'1',min:'2'},{rate:'21',cap:'1',min:'2'},{rate:'2.5',cap:'1',min:'2'},{rate:'3',cap:'5001',min:'2'},{rate:'3',cap:'10',min:'6'},{rate:'x',cap:'1',min:'2'}])assert.ok(parseVoice(bad).error,JSON.stringify(bad));
 assert.deepEqual(parseTier({level:'5',coins:'500'}),{level:5,coins:500});
 assert.deepEqual(parseTier({level:'10',coins:''}),{level:10,coins:0});
 for(const bad of [{level:'0',coins:'1'},{level:'201',coins:'1'},{level:'5',coins:'-1'},{level:'5',coins:'100001'},{level:'',coins:'1'}])assert.ok(parseTier(bad).error,JSON.stringify(bad));
});

test('V38 : salons sans XP (salon, catégorie, salon parent d’un fil)',()=>{
 const s={levelsPlus:{noXp:['C1','CAT']}};
 assert.ok(noXpHere(s,{id:'C1'}));assert.ok(noXpHere(s,{id:'C2',parentId:'CAT'}));
 assert.ok(noXpHere(s,{id:'T',parentId:'C1'}),'fil du salon exclu');
 assert.ok(noXpHere(s,{id:'T',parentId:'C3',parent:{parentId:'CAT'}}),'fil d’un salon de la catégorie exclue');
 assert.ok(!noXpHere(s,{id:'C3'}));assert.ok(!noXpHere({},{id:'C1'}));
});

test('V38 : paliers = pièces Niveaux+ et rôles de niveau existants',()=>{
 const s={levelRoles:{'10':'R1'},levelsPlus:{rewards:{'5':500,'10':1000}}};
 assert.deepEqual(tiers(s),[{level:5,coins:500,role:null},{level:10,coins:1000,role:'R1'}]);
});

test('V38 : passage de niveau → pièces + rôle + annonce, jamais versés deux fois',async()=>{
 const id=gid();const g=makeGuild(id);const s=getGuild(id);const ch=textChannel('TXT',g.sent);
 s.levelRoles={'2':'R1'};settings(s).rewards={'1':100,'2':200};
 const m=member(g,'U1');
 let r=await addXp(m,s,90,ch);assert.deepEqual(r.levels,[]);assert.equal(g.sent.length,0);
 r=await addXp(m,s,320,ch);// 410 XP → niveau 2 (depuis 0)
 assert.deepEqual(r.levels,[1,2]);assert.equal(r.coins,300);assert.deepEqual(r.roles,['R1']);
 assert.equal(s.v4.users.U1.coins,300);assert.ok(m.have.has('R1'));
 assert.equal(g.sent.length,1);assert.match(g.sent[0].content,/niveau 2/);assert.deepEqual(g.sent[0].allowedMentions,{users:['U1']});
 // Le staff retire de l'XP puis le membre regagne les niveaux : pas de deuxième versement.
 s.xp.U1=0;r=await addXp(m,s,450,ch);assert.deepEqual(r.levels,[]);assert.equal(s.v4.users.U1.coins,300);assert.equal(g.sent.length,1);
});

test('V38 : première fois = pas de rattrapage des anciens niveaux',async()=>{
 const id=gid();const g=makeGuild(id);const s=getGuild(id);settings(s).rewards={'1':100,'2':200,'3':300};
 s.xp.OLD=850;// niveau 2 avant la V38
 const r=await addXp(member(g,'OLD'),s,100,null);// 950 → niveau 3
 assert.deepEqual(r.levels,[3]);assert.equal(r.coins,300);
});

test('V38 : économie coupée = pas de pièces ; module niveaux coupé = rien',async()=>{
 const id=gid();const g=makeGuild(id);const s=getGuild(id);settings(s).rewards={'1':100};s.features={economy:false};
 let r=await addXp(member(g,'A'),s,100,null);assert.deepEqual(r.levels,[1]);assert.equal(r.coins,0);
 const id2=gid();const g2=makeGuild(id2);const s2=getGuild(id2);settings(s2).rewards={'1':100};s2.modules={niveaux:false};
 r=await addXp(member(g2,'A'),s2,100,textChannel('T',g2.sent));assert.equal(r.coins,0);assert.equal(g2.sent.length,0);
});

test('V38 : rôle trop haut ou sans permission jamais forcé',async()=>{
 const id=gid();const g=makeGuild(id,{rolePos:3});const s=getGuild(id);s.levelRoles={'1':'R1'};
 const m=member(g,'U');const r=await addXp(m,s,100,null);assert.deepEqual(r.roles,[]);assert.ok(!m.have.has('R1'));
 assert.match(roleProblem(g,g.roles.cache.get('R1')),/au-dessus/);
 assert.match(roleProblem(makeGuild('x',{canManage:false}),{id:'R1',position:1}),/Gérer les rôles/);
 assert.match(roleProblem(g,{id:'RBOT',position:1,managed:true}),/intégration/);
 assert.match(roleProblem(g,{id:g.id,position:0}),/everyone/);
 assert.equal(roleProblem(makeGuild('y'),{id:'R1',position:5}),null);
});

test('V38 : annonce dans un salon choisi ou désactivée',async()=>{
 const id=gid();const sent=[];const g=makeGuild(id,{channels:{ANN:textChannel('ANN',sent)}});const s=getGuild(id);
 settings(s).announce='salon';s.levelsPlus.announceChannel='ANN';
 const here=[];await addXp(member(g,'A'),s,100,textChannel('ICI',here));
 assert.equal(sent.length,1);assert.equal(here.length,0);
 s.levelsPlus.announce='off';await addXp(member(g,'B'),s,100,textChannel('ICI',here));assert.equal(here.length+sent.length,1);
 assert.equal(levelUpText('Z',{after:4,coins:0,roles:[]}),'🎉 <@Z> passe au **niveau 4** !');
});

test('V38 : XP vocal — 2 humains actifs minimum, ni muet ni sourd, AFK et salons sans XP exclus',()=>{
 const id=gid();const g=makeGuild(id);const s=getGuild(id);settings(s);
 const a=member(g,'A'),b=member(g,'B'),c=member(g,'C'),bot=member(g,'BOT',{bot:true}),d=member(g,'D'),e=member(g,'E'),f=member(g,'F'),h=member(g,'H');
 voice(g,'V1',a);voice(g,'V1',b);voice(g,'V1',c,{selfDeaf:true});voice(g,'V1',bot);
 voice(g,'V2',d);voice(g,'V2',bot);// seul avec un bot
 voice(g,'AFK',e);voice(g,'AFK',f);
 voice(g,'V3',h,{selfMute:true});
 const gains=voiceGains(g,s,Date.UTC(2027,0,1,12));
 assert.deepEqual(gains.map(x=>x.member.id).sort(),['A','B']);assert.ok(gains.every(x=>x.xp===3));
 assert.equal(activeInVoice({member:a,suppress:true}),false,'audience d’une conférence');
 s.levelsPlus.noXp=['V1'];assert.equal(voiceGains(g,s).length,0);
 s.levelsPlus.noXp=[];s.levelsPlus.minHumans=1;assert.ok(voiceGains(g,s).some(x=>x.member.id==='D'));
 s.levelsPlus.voice=false;assert.equal(voiceGains(g,s).length,0);
});

test('V38 : plafond d’XP vocal par jour, remis à zéro le lendemain',()=>{
 const id=gid();const g=makeGuild(id);const s=getGuild(id);const l=settings(s);l.voiceXp=10;l.voiceCap=25;
 voice(g,'V',member(g,'A'));voice(g,'V',member(g,'B'));
 const T=Date.UTC(2027,0,5,10);
 const got=[0,1,2,3].map(k=>voiceGains(g,s,T+k*60000).find(x=>x.member.id==='A')?.xp||0);
 assert.deepEqual(got,[10,10,5,0]);assert.equal(l.users.A.voiceMin,4,'les minutes comptent même au plafond');
 assert.equal(voiceGains(g,s,T+86400000).find(x=>x.member.id==='A').xp,10);
 assert.match(voiceLine(s,'A'),/5 min en vocal/);assert.equal(voiceLine(s,'nobody'),'');
});

test('V38 : boucle de 60 s — XP vocal versé et palier atteint',async()=>{
 const id=gid();const sent=[];const g=makeGuild(id,{channels:{V:textChannel('V',sent)}});const s=getGuild(id);
 const l=settings(s);l.voiceXp=20;l.rewards={'1':50};
 const a=member(g,'A'),b=member(g,'B');voice(g,'V',a);voice(g,'V',b);
 for(const st of g.voiceStates.cache.values())st.channel=g.channels.cache.get('V');
 s.xp.A=90;
 const client={guilds:{cache:new Map([[id,g]])}};
 const T=Date.now()+1e9;
 assert.equal(await scanVoiceXp(client,T),2);assert.equal(s.xp.A,110);assert.equal(s.v4.users.A.coins,50);
 assert.equal(sent.length,1,'annonce dans le chat du salon vocal');
 assert.equal(await scanVoiceXp(client,T+1000),0,'pas deux fois dans la même minute');
});

function inter(guildId,customId,over={}){
 const out={};
 const i={guildId,customId,guild:makeGuild(guildId),user:{id:'ADMIN',toString:()=>'<@ADMIN>'},memberPermissions:{has:()=>true},
  isMessageComponent:()=>true,isModalSubmit:()=>false,update:async p=>{out.update=p;},reply:async p=>{out.reply=p;},showModal:async m=>{out.modal=m;},out,...over};
 return i;
}
test('V38 : panneau — permissions, limites Discord et réglages',async()=>{
 const id=gid();const s=getGuild(id);
 const denied=inter(id,'ngxp:open',{memberPermissions:{has:()=>false}});
 assert.equal(await handleLevelsPlus(denied),true);assert.match(denied.out.reply.content,/Gérer le serveur/);
 assert.equal(await handleLevelsPlus(inter(id,'autre:open')),false);
 const open=inter(id,'ngxp:open');await handleLevelsPlus(open);
 const check=p=>{
  const rows=p.components.map(json);assert.ok(rows.length<=5);const ids=new Set();
  for(const r of rows){assert.ok(r.components.length<=5);for(const c of r.components){if(c.customId){assert.ok(!ids.has(c.customId),c.customId);ids.add(c.customId);}if(c.label)assert.ok(c.label.length<=80,c.label);if(c.placeholder)assert.ok(c.placeholder.length<=150);}}
  assert.ok(json(p.embeds[0]).description.length<=4096);
 };
 check(open.out.update);
 // Modales : titres ≤ 45, libellés ≤ 45
 for(const m of [voiceModal(s),tierModal()]){const j=json(m);assert.ok(j.title.length<=45,j.title);for(const r of j.components)for(const c of r.components)assert.ok(c.label.length<=45,c.label);}
 // Réglages du vocal
 const vs=inter(id,'ngxp:vsubmit',{fields:{getTextInputValue:k=>({rate:'6',cap:'300',min:'3'})[k]}});await handleLevelsPlus(vs);
 assert.equal(s.levelsPlus.voiceXp,6);assert.equal(s.levelsPlus.voiceCap,300);assert.equal(s.levelsPlus.minHumans,3);
 const bad=inter(id,'ngxp:vsubmit',{fields:{getTextInputValue:k=>({rate:'99',cap:'300',min:'3'})[k]}});await handleLevelsPlus(bad);
 assert.equal(s.levelsPlus.voiceXp,6);assert.match(bad.out.update.content,/Rien n’a changé/);
 // Palier : pièces puis rôle
 const ts=inter(id,'ngxp:tsubmit',{fields:{getTextInputValue:k=>({level:'5',coins:'500'})[k]}});await handleLevelsPlus(ts);
 assert.equal(s.levelsPlus.rewards[5],500);assert.equal(s.levelsPlus.pending,5);check(ts.out.update);
 const tooHigh=inter(id,'ngxp:role',{values:['RHIGH']});await handleLevelsPlus(tooHigh);
 assert.ok(!s.levelRoles?.[5]);assert.match(tooHigh.out.update.content,/refusé/);
 const ok=inter(id,'ngxp:role',{values:['R1']});await handleLevelsPlus(ok);
 assert.equal(s.levelRoles[5],'R1');assert.equal(s.levelsPlus.pending,undefined);
 assert.deepEqual(tiers(s),[{level:5,coins:500,role:'R1'}]);
 // Salons sans XP, annonces
 await handleLevelsPlus(inter(id,'ngxp:noxp',{values:['C1','C1','C2']}));assert.deepEqual(s.levelsPlus.noXp,['C1','C2']);
 const m1=inter(id,'ngxp:mode');await handleLevelsPlus(m1);assert.equal(s.levelsPlus.announce,'off','pas de salon choisi : ici → non');
 await handleLevelsPlus(inter(id,'ngxp:ann',{values:['ANN']}));assert.equal(s.levelsPlus.announce,'salon');assert.equal(s.levelsPlus.announceChannel,'ANN');
 await handleLevelsPlus(inter(id,'ngxp:mode'));assert.equal(s.levelsPlus.announce,'off');
 await handleLevelsPlus(inter(id,'ngxp:mode'));assert.equal(s.levelsPlus.announce,'ici');
 await handleLevelsPlus(inter(id,'ngxp:voice'));assert.equal(s.levelsPlus.voice,false);
 // Suppression d'un palier (pièces + rôle de niveau)
 await handleLevelsPlus(inter(id,'ngxp:del',{values:['5']}));assert.deepEqual(tiers(s),[]);
 // 25 paliers maximum
 for(let k=1;k<=25;k++)s.levelsPlus.rewards[k]=k;
 const full=inter(id,'ngxp:tsubmit',{fields:{getTextInputValue:k=>({level:'30',coins:'5'})[k]}});await handleLevelsPlus(full);
 assert.ok(!s.levelsPlus.rewards[30]);assert.match(full.out.update.content,/25 paliers/);
 const p=panelView({id},s);check(p);
});

test('V38 : bouton Niveaux+ dans /config panneau → Économie & jeux',()=>{
 const id=gid();const p=view({id,members:{me:null}},getGuild(id),'economie');
 const ids=p.components.map(json).flatMap(r=>r.components.map(c=>c.customId));
 assert.ok(ids.includes('ngxp:open'));assert.ok(ids.includes('ngbank:cfg:open'));assert.equal(new Set(ids).size,ids.length);
 for(const r of p.components.map(json))assert.ok(r.components.length<=5);
});
