import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,account,work,accrue,deposit,withdraw,parseAmount,salary,doWork,changeJob,richest,accrueGuild,bankView,jobsView,topView,staffView,staffModal,amountModal,parseStaff,handleBank,JOBS,DAY,WORK_COOLDOWN,MAX_BANK} from '../src/bank.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';

const json=x=>x?.toJSON?x.toJSON():x;
const T0=Date.UTC(2027,0,1,12);
const fresh=()=>({config:{},v4:{users:{}}});

test('V36 : version publiée et annonce tenue',()=>{
 const h=HISTORY.find(x=>x.version==='36.0.0');assert.ok(h,'V36 dans l’historique');assert.ok(Number(VERSION.split('.')[0])>=36);
 assert.ok(!UPCOMING.some(u=>u.version==='36.0.0'));
 assert.ok(h.changes.length>=3&&h.changes.length<=7);
 for(const c of h.changes)assert.ok(c.length<=200,c);
});

test('V36 : réglages par défaut',()=>{
 const b=settings({});
 assert.equal(b.interest,true);assert.equal(b.rate,1);assert.equal(b.cap,500);assert.equal(b.jobs,true);assert.equal(b.salaryPct,100);assert.equal(b.paid,0);
 const u=account({},'A');assert.equal(u.coins,0);assert.equal(u.bank,0);
 const w=work(u);assert.equal(w.job,'stagiaire');assert.equal(w.total,0);
});

test('V36 : intérêts journaliers, plafond et rattrapage limité',()=>{
 const s=fresh();const b=settings(s);const u=account(s,'A');u.coins=10000;
 assert.ok(deposit(u,b,10000,T0).ok);assert.equal(u.bank,10000);assert.equal(u.coins,0);
 assert.equal(accrue(u,b,T0+DAY-1),0,'pas avant une journée complète');
 assert.equal(accrue(u,b,T0+DAY),100,'1 % de 10 000');assert.equal(u.bank,10100);
 assert.equal(accrue(u,b,T0+3*DAY),203,'composé : 101 + 102');
 assert.equal(u.bankEarned,303);assert.equal(b.paid,303);
 // plafond
 const v=account(s,'B');v.coins=1000000;deposit(v,b,1000000,T0);
 assert.equal(accrue(v,b,T0+DAY),500,'plafond de 500 par jour');
 // rattrapage limité à 30 jours
 const w=account(s,'C');w.coins=1000;deposit(w,b,1000,T0);
 const before=w.bank;accrue(w,b,T0+400*DAY);
 assert.ok(w.bank-before<=1000*(1.01**30),'au plus 30 jours');assert.equal(w.bankAt,T0+400*DAY);
});

test('V36 : un dépôt juste avant le versement ne rapporte rien (anti-abus)',()=>{
 const s=fresh();const b=settings(s);const u=account(s,'A');u.coins=100000;
 deposit(u,b,100,T0);
 deposit(u,b,90000,T0+DAY-1000);
 assert.equal(accrue(u,b,T0+DAY),1,'intérêt sur le plus petit solde de la journée (100)');
 assert.equal(accrue(u,b,T0+2*DAY),500,'la journée suivante compte tout (plafond)');
 // un retrait baisse le solde minimum de la journée
 const v=account(s,'B');v.coins=10000;deposit(v,b,10000,T0);
 withdraw(v,b,9000,T0+1000);deposit(v,b,9000,T0+2000);
 assert.equal(accrue(v,b,T0+DAY),10,'intérêt sur 1 000 seulement');
});

test('V36 : intérêts désactivés ou taux 0',()=>{
 const s=fresh();const b=settings(s);b.interest=false;const u=account(s,'A');u.coins=5000;deposit(u,b,5000,T0);
 assert.equal(accrue(u,b,T0+5*DAY),0);assert.equal(u.bank,5000);assert.equal(u.bankAt,T0+5*DAY);
 b.interest=true;b.rate=0;assert.equal(accrue(u,b,T0+6*DAY),0);
});

test('V36 : dépôt et retrait vérifient les montants',()=>{
 const s=fresh();const b=settings(s);const u=account(s,'A');u.coins=100;
 assert.ok(deposit(u,b,101,T0).error);assert.ok(deposit(u,b,0,T0).error);assert.ok(deposit(u,b,1.5,T0).error);
 assert.ok(deposit(u,b,60,T0).ok);assert.ok(withdraw(u,b,61,T0).error);assert.ok(withdraw(u,b,60,T0).ok);
 assert.equal(u.coins,100);assert.equal(u.bank,0);
 u.coins=10;u.bank=MAX_BANK;assert.ok(deposit(u,b,10,T0).error,'banque pleine');
 // anciennes données (banque sans date) : la période démarre au premier passage
 const old=account(s,'OLD');old.bank=1000;assert.equal(accrue(old,b,T0),0);assert.equal(old.bankAt,T0);assert.equal(accrue(old,b,T0+DAY),10);
});

test('V36 : lecture des montants',()=>{
 assert.deepEqual(parseAmount('',50),{n:50});assert.deepEqual(parseAmount('tout',50),{n:50});
 assert.deepEqual(parseAmount('50%',200),{n:100});assert.deepEqual(parseAmount('1 500',2000),{n:1500});assert.deepEqual(parseAmount('1.500',2000),{n:1500});
 assert.ok(parseAmount('abc',10).error);assert.ok(parseAmount('0',10).error);assert.ok(parseAmount('150%',10).error);assert.ok(parseAmount('',0).error);assert.ok(parseAmount('-5',10).error);
});

test('V36 : métiers, salaire, échelons et déblocages',()=>{
 const s=fresh();const u=account(s,'A');
 assert.equal(salary(s,u,'X'),20);
 let t=T0;const r=doWork(s,u,'X',t);assert.equal(r.pay,20);assert.equal(u.coins,20);
 assert.ok(doWork(s,u,'X',t+1000).wait>0,'une fois par heure');
 for(let k=1;k<10;k++){t+=WORK_COOLDOWN;const x=doWork(s,u,'X',t);if(k===9){assert.ok(x.promoted,'échelon 1 au 10e service');assert.deepEqual(x.newly.map(j=>j.id),['livreur']);}}
 assert.equal(work(u).total,10);assert.equal(salary(s,u,'X'),21,'+5 %');
 assert.ok(changeJob(u,'cuisinier').error,'pas encore débloqué');
 assert.ok(changeJob(u,'inconnu').error);assert.ok(changeJob(u,'stagiaire').error,'déjà ce métier');
 assert.ok(changeJob(u,'livreur').ok);assert.equal(work(u).inJob,0,'échelon remis à 0');assert.equal(salary(s,u,'X'),30);
 settings(s).salaryPct=200;assert.equal(salary(s,u,'X'),60);
 settings(s).jobs=false;assert.equal(salary(s,u,'X'),40,'salaire fixe de 20 × 200 %');
 assert.equal(JOBS.length,7);assert.ok(JOBS.every((j,k)=>k===0||j.need>JOBS[k-1].need&&j.pay>JOBS[k-1].pay));
 // échelon maximum : +50 %
 const v=account(s,'B');settings(s).jobs=true;settings(s).salaryPct=100;work(v).inJob=500;assert.equal(salary(s,v,'X'),30);
});

test('V36 : salaires ×2 sur le serveur partenaire',()=>{
 const s=getGuild('1582134123793752236');const u=account(s,'P1');
 assert.equal(salary(s,u,'1582134123793752236'),40);
});

test('V36 : classement des plus riches (pièces + banque)',()=>{
 const s=fresh();account(s,'A').coins=100;const b=account(s,'B');b.coins=10;b.bank=500;account(s,'C');
 const r=richest(s,T0);assert.deepEqual(r.map(x=>x.id),['B','A']);assert.equal(r[0].total,510);
 const v=json(topView(s,{id:'A'},T0).embeds[0]);assert.match(v.description,/Ta place : \*\*2\*\* sur 2/);
 const empty=json(topView(fresh(),{id:'A'},T0).embeds[0]);assert.match(empty.description,/Personne/);
});

test('V36 : versement pour tout le serveur au plus une fois par heure',()=>{
 const s=fresh();const b=settings(s);const u=account(s,'A');u.coins=1000;deposit(u,b,1000,T0);b.scanAt=0;
 assert.equal(accrueGuild(s,T0+DAY),10);assert.equal(accrueGuild(s,T0+DAY+1000),0,'déjà fait il y a moins d’une heure');
});

function limits(view){
 const ids=[];
 for(const row of view.components.map(json)){
  assert.ok(row.components.length<=5);
  for(const c of row.components){if(c.customId){ids.push(c.customId);assert.ok(c.customId.length<=100);}if(c.label)assert.ok(c.label.length<=80,c.label);if(c.options)assert.ok(c.options.length<=25);}
 }
 assert.ok(view.components.length<=5);
 assert.equal(new Set(ids).size,ids.length,'jamais deux fois le même identifiant');
 for(const e of view.embeds.map(json))assert.ok((e.description||'').length<=4096);
 if(view.content)assert.ok(view.content.length<=2000);
}

test('V36 : vues dans les limites Discord',()=>{
 const s=fresh();const u=account(s,'A');u.coins=1234;u.bank=5000;work(u).total=300;
 limits(bankView(s,{id:'A'},'X','✅ test',T0));limits(jobsView(s,{id:'A'},'X'));limits(topView(s,{id:'A'},T0));limits(staffView(s,'X'));
 for(let k=0;k<40;k++)account(s,'U'+k).coins=k*10;limits(topView(s,{id:'A'},T0));
 settings(s).jobs=false;const v=json(bankView(s,{id:'A'},'X','',T0).components[0]);assert.ok(!v.components.some(c=>c.customId==='ngbank:jobs'));
 for(const m of [staffModal(s),amountModal('dep',u),amountModal('wd',u)]){const j=json(m);assert.ok(j.title.length<=45,j.title);for(const r of j.components)for(const c of r.components)assert.ok(c.label.length<=45,c.label);}
 const p=view({id:'X'},s,'economie');limits(p);
 const ids=p.components.map(json).flatMap(r=>r.components.map(c=>c.customId));
 assert.ok(ids.includes('ngbank:cfg:open'),'bouton dans la page Économie du panneau');
});

test('V36 : réglages staff',()=>{
 assert.deepEqual(parseStaff({rate:'1,5',cap:'1000',salary:'150'}),{rate:1.5,cap:1000,salaryPct:150});
 assert.deepEqual(parseStaff({rate:'',cap:'',salary:''}),{rate:1,cap:500,salaryPct:100});
 for(const bad of [{rate:'6'},{rate:'-1'},{rate:'abc'},{rate:'1.234'},{cap:'-1'},{cap:'2.5'},{salary:'20'},{salary:'400'}])assert.ok(parseStaff({rate:'1',cap:'0',salary:'100',...bad}).error,JSON.stringify(bad));
});

function inter(over={}){
 const out={};
 const i={guildId:'G36',user:{id:'M1'},guild:{channels:{cache:new Map(),fetch:async()=>null}},memberPermissions:{has:()=>false},
  isChatInputCommand:()=>false,isMessageComponent:()=>true,isModalSubmit:()=>false,
  reply:async p=>{out.reply=p;},update:async p=>{out.update=p;},showModal:async m=>{out.modal=json(m);},...over};
 return {i,out};
}
function cmd(sub,opts={},over={}){return inter({isChatInputCommand:()=>true,isMessageComponent:()=>false,commandName:'economie',options:{getSubcommand:()=>sub,getInteger:k=>opts[k]??null},...over});}

test('V36 : commandes /economie reprises par la banque',async()=>{
 const s=getGuild('G36');s.v4={users:{M1:{coins:300,inventory:{},last:{}}}};
 let {i,out}=cmd('depot',{montant:200});assert.equal(await handleBank(i),true);assert.match(out.reply.content,/Déposé : \*\*200\*\*/);
 assert.equal(s.v4.users.M1.bank,200);assert.equal(s.v4.users.M1.coins,100);
 ({i,out}=cmd('retrait',{montant:999}));await handleBank(i);assert.match(out.reply.content,/⛔/);
 ({i,out}=cmd('retrait'));await handleBank(i);assert.equal(s.v4.users.M1.bank,0,'vide = tout');
 ({i,out}=cmd('travail'));await handleBank(i);assert.match(out.reply.content,/\+20/);
 ({i,out}=cmd('travail'));await handleBank(i);assert.match(out.reply.content,/déjà travaillé/);
 ({i,out}=cmd('banque'));await handleBank(i);assert.ok(out.reply.embeds?.length);assert.equal(out.reply.flags,64);
 ({i,out}=cmd('classement'));await handleBank(i);assert.match(json(out.reply.embeds[0]).description,/<@M1>/);
 ({i,out}=cmd('solde'));await handleBank(i);assert.match(out.reply.content,/en banque/);
 ({i,out}=cmd('quotidien'));assert.equal(await handleBank(i),false,'les autres sous-commandes restent inchangées');
 ({i,out}=inter({isChatInputCommand:()=>true,commandName:'jeux',options:{getSubcommand:()=>'quiz'}}));assert.equal(await handleBank(i),false);
 s.features={economy:false};({i,out}=cmd('banque'));await handleBank(i);assert.match(out.reply.content,/désactivée/);s.features={economy:true};
});

test('V36 : boutons membres (dépôt, retrait, métiers)',async()=>{
 const s=getGuild('G36');s.v4={users:{M1:{coins:1000,inventory:{},last:{},work:{job:'stagiaire',total:12,inJob:0}}}};
 let {i,out}=inter({customId:'ngbank:dep'});await handleBank(i);assert.equal(out.modal.customId,'ngbank:depsubmit');
 ({i,out}=inter({customId:'ngbank:depsubmit',isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,fields:{getTextInputValue:()=>'50%'}}));await handleBank(i);
 assert.equal(s.v4.users.M1.bank,500);assert.match(out.update.content,/Déposé/);
 ({i,out}=inter({customId:'ngbank:wdsubmit',isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,fields:{getTextInputValue:()=>'abc'}}));await handleBank(i);
 assert.match(out.update.content,/⛔/);assert.equal(s.v4.users.M1.bank,500);
 ({i,out}=inter({customId:'ngbank:all'}));await handleBank(i);assert.equal(s.v4.users.M1.coins,0);assert.equal(s.v4.users.M1.bank,1000);
 ({i,out}=inter({customId:'ngbank:pick',values:['directeur']}));await handleBank(i);assert.match(out.update.content,/⛔/);
 ({i,out}=inter({customId:'ngbank:pick',values:['livreur']}));await handleBank(i);assert.equal(s.v4.users.M1.work.job,'livreur');
 ({i,out}=inter({customId:'ngbank:jobs'}));await handleBank(i);assert.match(json(out.update.embeds[0]).description,/Livreur/);
 ({i,out}=inter({customId:'ngbank:top'}));await handleBank(i);assert.ok(out.update.embeds);
});

test('V36 : réglages staff protégés par la permission Gérer le serveur',async()=>{
 const s=getGuild('G36');const logs=[];
 const guild={channels:{cache:new Map([['L',{send:async p=>logs.push(p.content)}]]),fetch:async()=>null}};s.config.logs='L';
 let {i,out}=inter({customId:'ngbank:cfg:interest',guild});await handleBank(i);assert.match(out.reply.content,/Gérer le serveur/);assert.equal(settings(s).interest,true);
 ({i,out}=inter({customId:'ngbank:cfg:interest',guild,memberPermissions:{has:()=>true}}));await handleBank(i);assert.equal(settings(s).interest,false);assert.match(logs.at(-1),/désactivé les intérêts/);
 ({i,out}=inter({customId:'ngbank:cfg:set',guild,memberPermissions:{has:()=>true}}));await handleBank(i);assert.equal(out.modal.customId,'ngbank:cfg:submit');
 ({i,out}=inter({customId:'ngbank:cfg:submit',guild,memberPermissions:{has:()=>true},isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,fields:{getTextInputValue:k=>({rate:'2',cap:'0',salary:'120'})[k]}}));await handleBank(i);
 assert.equal(settings(s).rate,2);assert.equal(settings(s).cap,0);assert.equal(settings(s).salaryPct,120);assert.match(logs.at(-1),/2 % par jour/);
 ({i,out}=inter({customId:'ngbank:cfg:submit',guild,memberPermissions:{has:()=>true},isMessageComponent:()=>false,isModalSubmit:()=>true,isFromMessage:()=>true,fields:{getTextInputValue:k=>({rate:'9'})[k]??''}}));await handleBank(i);
 assert.match(out.update.content,/Rien n’a changé/);assert.equal(settings(s).rate,2);
 ({i,out}=inter({customId:'ngbank:cfg:open',guild,memberPermissions:{has:()=>true}}));await handleBank(i);assert.match(json(out.update.embeds[0]).title,/Banque/);
});
