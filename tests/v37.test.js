import test from 'node:test';
import assert from 'node:assert/strict';
import {handValue,isBlackjack,startGame,finish,hit,double,canDouble,newDeck,wins,roulettePayout,colorOf,checkBet,settleIdle,gameView,statsLine,handleCasinoPlus,data,BETS,IDLE_MS,RED} from '../src/casino-plus.js';
import {account} from '../src/bank.js';
import {view} from '../src/server-settings.js';
import {getGuild} from '../src/store.js';
import {VERSION,HISTORY,UPCOMING} from '../src/release.js';
import {v21JSON} from '../src/v21.js';

const json=x=>x?.toJSON?x.toJSON():x;
const T0=Date.UTC(2027,0,1,12);
// Paquet « truqué » : les cartes sont tirées par la fin (pop), donc on écrit l'ordre de tirage puis on inverse.
const deck=(...draws)=>draws.reverse();

test('V37 : version publiée et annonce tenue',()=>{
 assert.ok(Number(VERSION.split('.')[0])>=37);assert.ok(HISTORY.some(h=>h.version==='37.0.0'));
 assert.ok(!UPCOMING.some(u=>u.version==='37.0.0'));
 const h=HISTORY.find(x=>x.version==='37.0.0');assert.ok(h.changes.length>=3&&h.changes.length<=7);
 for(const c of h.changes)assert.ok(c.length<=200,c);
});

test('V37 : /casino garde ses anciens jeux et gagne blackjack et roulette (pas de nouvelle commande)',()=>{
 const c=v21JSON.find(x=>x.name==='casino');const subs=c.options.map(o=>o.name);
 for(const n of ['pileface','des','machine','solde','blackjack','roulette'])assert.ok(subs.includes(n),n);
 const r=c.options.find(o=>o.name==='roulette');const pari=r.options.find(o=>o.name==='pari');
 assert.deepEqual(pari.choices.map(x=>x.value).sort(),Object.keys(BETS).sort());
 assert.ok(pari.choices.length<=25);for(const x of pari.choices)assert.ok(x.name.length<=100);
 for(const s of c.options)assert.ok(s.description.length<=100,s.description);
});

test('V37 : valeur des mains (as à 11 ou 1, figures à 10)',()=>{
 assert.equal(handValue(['A♠','R♥']),21);assert.ok(isBlackjack(['A♠','R♥']));
 assert.equal(handValue(['A♠','A♥']),12);assert.equal(handValue(['A♠','A♥','9♣']),21);
 assert.equal(handValue(['10♠','D♥','2♣']),22);assert.equal(handValue(['5♠','V♥']),15);
 assert.ok(!isBlackjack(['7♠','7♥','7♣']));
 const d=newDeck();assert.equal(d.length,52);assert.equal(new Set(d).size,52);
});

test('V37 : blackjack naturel payé 3 pour 2, égalité si le croupier a aussi un blackjack',()=>{
 let g=startGame(100,T0,deck('A♠','9♥','R♣','7♦'));assert.ok(g.done);assert.equal(g.result,'blackjack');assert.equal(g.payout,250);
 g=startGame(100,T0,deck('A♠','A♥','R♣','D♦'));assert.equal(g.result,'push');assert.equal(g.payout,100);
 g=startGame(100,T0,deck('9♠','A♥','R♣','D♦'));assert.equal(g.result,'lose');assert.equal(g.payout,0);
 g=startGame(15,T0,deck('A♠','9♥','R♣','7♦'));assert.equal(g.payout,37,'arrondi vers le bas');
});

test('V37 : tirer, dépasser 21, rester et le croupier qui tire jusqu’à 17',()=>{
 let g=startGame(100,T0,deck('10♠','6♥','5♣','10♦','R♥'));
 assert.ok(!g.done);hit(g);assert.ok(g.done);assert.equal(g.result,'bust');assert.equal(g.payout,0);
 assert.equal(g.dealer.length,2,'le croupier ne joue pas quand le joueur a sauté');
 g=startGame(100,T0,deck('10♠','6♥','8♣','10♦','5♥'));finish(g);
 assert.equal(handValue(g.dealer),21);assert.equal(g.result,'lose');
 g=startGame(100,T0,deck('10♠','6♥','9♣','10♦','10♥'));finish(g);
 assert.equal(g.result,'win');assert.equal(g.payout,200,'le croupier saute');
 g=startGame(100,T0,deck('10♠','10♥','7♣','7♦'));finish(g);assert.equal(g.result,'push');assert.equal(g.payout,100);
 g=startGame(100,T0,deck('10♠','10♥','9♣','8♦'));finish(g);assert.equal(g.result,'win');assert.equal(g.dealer.length,2,'reste à 18');
 g=startGame(100,T0,deck('10♠','5♥','6♣','4♦','5♣','8♥'));hit(g);assert.ok(g.done,'21 termine la main');assert.equal(handValue(g.player),21);
 const before=JSON.stringify(g);finish(g);hit(g);assert.equal(JSON.stringify(g),before,'une partie finie ne bouge plus');
});

test('V37 : doubler (2 cartes, assez de pièces, sous la mise maximale)',()=>{
 const u={coins:100};
 let g=startGame(100,T0,deck('5♠','10♥','6♣','7♦','10♣','5♥'));
 assert.ok(canDouble(g,u,0));assert.ok(!canDouble(g,u,150),'mise max 150 : pas de doublement à 200');assert.ok(!canDouble(g,{coins:99},0));
 double(g);assert.ok(g.done);assert.equal(g.bet,200);assert.equal(handValue(g.player),21);assert.equal(g.result,'win');assert.equal(g.payout,400);
 g=startGame(100,T0,deck('5♠','10♥','6♣','7♦','2♣'));hit(g);assert.ok(!canDouble(g,u,0),'plus que 2 cartes');
});

test('V37 : roulette européenne',()=>{
 assert.equal(RED.size,18);
 assert.ok(wins('rouge',null,1));assert.ok(!wins('noir',null,1));assert.ok(wins('noir',null,2));
 assert.ok(wins('pair',null,36));assert.ok(wins('impair',null,35));
 assert.ok(wins('manque',null,18));assert.ok(!wins('manque',null,19));assert.ok(wins('passe',null,19));
 assert.ok(wins('douzaine1',null,12));assert.ok(wins('douzaine2',null,13));assert.ok(wins('douzaine2',null,24));assert.ok(wins('douzaine3',null,25));
 for(const p of Object.keys(BETS).filter(p=>p!=='numero'))assert.ok(!wins(p,null,0),'le zéro fait perdre '+p);
 assert.equal(roulettePayout('numero',0,0,10),360);assert.equal(roulettePayout('numero',17,17,10),360);assert.equal(roulettePayout('numero',17,18,10),0);
 assert.equal(roulettePayout('rouge',null,3,50),100);assert.equal(roulettePayout('douzaine3',null,30,50),150);
 assert.equal(colorOf(0),'🟢');assert.equal(colorOf(1),'🔴');assert.equal(colorOf(2),'⚫');
 // espérance : la maison garde un petit avantage (1/37), jamais l'inverse
 for(const p of Object.keys(BETS)){let t=0;for(let n=0;n<=36;n++)t+=roulettePayout(p,p==='numero'?7:null,n,1);assert.equal(t,36,p);}
});

test('V37 : contrôles de mise (économie, casino coupé, mise max, solde)',()=>{
 const s={config:{}};const u={coins:1000,bank:0};
 assert.equal(checkBet(s,u,100),null);assert.match(checkBet(s,u,5),/minimale/);assert.match(checkBet(s,u,6000),/5 000/);
 assert.match(checkBet(s,{coins:50,bank:900},100),/banque/);
 s.config.casinoMaxBet=50;assert.match(checkBet(s,u,100),/maximale sur ce serveur/);s.config.casinoMaxBet=0;
 s.config.casinoOff=true;assert.match(checkBet(s,u,100),/casino est désactivé/);s.config.casinoOff=false;
 s.features={economy:false};assert.match(checkBet(s,u,100),/économie est désactivée/);
});

function limits(v){
 const ids=[];
 for(const row of v.components.map(json)){assert.ok(row.components.length<=5);for(const c of row.components){if(c.customId){ids.push(c.customId);assert.ok(c.customId.length<=100);}if(c.label)assert.ok(c.label.length<=80,c.label);}}
 assert.ok(v.components.length<=5);assert.equal(new Set(ids).size,ids.length,'jamais deux fois le même identifiant');
 for(const e of v.embeds.map(json)){assert.ok((e.description||'').length<=4096);assert.ok((e.title||'').length<=256);}
}

test('V37 : vues dans les limites Discord et carte cachée du croupier',()=>{
 const s={config:{},v4:{users:{A:{coins:99999}}}};
 let g=startGame(5000,T0,deck('5♠','10♥','6♣','7♦'));const v=gameView(s,'A',g);limits(v);
 const d=json(v.embeds[0]).description;assert.match(d,/🂠/);assert.ok(!d.includes('7♦'),'carte cachée');
 assert.deepEqual(json(v.components[0]).components.map(c=>c.customId),['ngbj:hit:A','ngbj:stand:A','ngbj:double:A']);
 finish(g);const w=gameView(s,'A',g);limits(w);assert.ok(json(w.embeds[0]).description.includes('7♦'));
 assert.equal(json(w.components[0]).components[0].customId,'ngbj:again:A:5000');
 g=startGame(5000,T0,deck('5♠','10♥','6♣','7♦','10♣','5♥'));double(g);assert.equal(json(gameView(s,'A',g).components[0]).components[0].customId,'ngbj:again:A:5000','rejouer avec la mise de départ');
 const p=view({id:'X'},{config:{}},'economie');limits(p);assert.match(json(p.embeds[0]).description,/Blackjack : 0 partie/);
 assert.match(statsLine({casinoPlus:{stats:{blackjack:{games:2,wagered:200,paid:50},roulette:{games:1,wagered:100,paid:0}}}}),/\+250/);
});

test('V37 : partie abandonnée terminée seule après 10 minutes, gains versés',()=>{
 const s={config:{},v4:{users:{A:{coins:0}}}};
 data(s).games.A=startGame(100,T0,deck('10♠','10♥','10♣','7♦'));
 assert.equal(settleIdle(s,T0+IDLE_MS-1),0);
 assert.equal(settleIdle(s,T0+IDLE_MS),1);assert.equal(account(s,'A').coins,200,'20 contre 17 : gagné');
 assert.ok(!s.casinoPlus.games.A);assert.equal(s.casinoPlus.stats.blackjack.games,1);
 s.casinoPlus.games.B={broken:true};settleIdle(s,T0);assert.ok(!s.casinoPlus.games.B,'donnée abîmée nettoyée');
});

function inter(over={}){
 const out={};
 const i={guildId:'G37',user:{id:'M1'},memberPermissions:{has:()=>false},
  isChatInputCommand:()=>false,isMessageComponent:()=>true,
  reply:async p=>{out.reply=p;},update:async p=>{out.update=p;},...over};
 return {i,out};
}
const cmd=(sub,opts={},user='M1')=>inter({user:{id:user},isChatInputCommand:()=>true,isMessageComponent:()=>false,commandName:'casino',options:{getSubcommand:()=>sub,getInteger:k=>opts[k]??null,getString:k=>opts[k]??null}});

test('V37 : partie de blackjack complète avec les boutons',async()=>{
 const s=getGuild('G37');s.v4={users:{M1:{coins:1000,bank:500,inventory:{},last:{}}}};s.config={};
 let {i,out}=cmd('blackjack',{mise:100});assert.equal(await handleCasinoPlus(i),true);
 const u=s.v4.users.M1;const g=s.casinoPlus.games.M1;
 if(g){
  assert.equal(u.coins,900,'mise retirée au début');assert.equal(u.bank,500,'banque intacte');assert.equal(out.reply.flags,64);
  ({i,out}=cmd('blackjack',{mise:100}));await handleCasinoPlus(i);
  assert.match(out.reply.content||json(out.reply.embeds[0]).description,/déjà une partie|Attends/);
  ({i,out}=inter({customId:'ngbj:stand:M1',user:{id:'M2'}}));await handleCasinoPlus(i);assert.match(out.reply.content,/pas la tienne/);
  ({i,out}=inter({customId:'ngbj:stand:M1'}));await handleCasinoPlus(i);
  assert.ok(!s.casinoPlus.games.M1,'partie terminée');assert.ok(out.update.embeds);
 } else assert.ok(json(out.reply.embeds[0]).description,'blackjack immédiat');
 const st=s.casinoPlus.stats.blackjack;assert.equal(st.games,1);assert.equal(st.wagered,100);
 assert.equal(u.coins,900+st.paid,'pièces versées = gains enregistrés');
 ({i,out}=inter({customId:'ngbj:hit:M1'}));await handleCasinoPlus(i);assert.match(out.reply.content,/terminée/);
 ({i,out}=inter({customId:'autre:x'}));assert.equal(await handleCasinoPlus(i),false);
 ({i,out}=cmd('machine',{mise:10}));assert.equal(await handleCasinoPlus(i),false,'les anciens jeux restent dans V21');
});

test('V37 : roulette par commande et refus clairs',async()=>{
 const s=getGuild('G37b');s.v4={users:{R1:{coins:100,inventory:{},last:{}}}};s.config={};
 const run=async(o,user='R1')=>{const {i,out}=cmd('roulette',o,user);i.guildId='G37b';await handleCasinoPlus(i);return out.reply;};
 let r=await run({mise:10,pari:'numero'});assert.match(r.content,/numero/);
 r=await run({mise:1000,pari:'rouge'});assert.match(r.content,/insuffisant/);
 s.config.casinoMaxBet=20;r=await run({mise:50,pari:'rouge'});assert.match(r.content,/maximale/);s.config.casinoMaxBet=0;
 r=await run({mise:10,pari:'rouge'});assert.ok(r.embeds);assert.equal(r.flags,64);
 const coins=s.v4.users.R1.coins;assert.ok(coins===90||coins===110,String(coins));
 assert.equal(s.casinoPlus.stats.roulette.games,1);
 r=await run({mise:10,pari:'noir'});assert.match(r.content,/Attends/,'petit délai entre deux parties');
 s.config.casinoOff=true;r=await run({mise:10,pari:'rouge'},'R2');assert.match(r.content,/désactivé/);
});
