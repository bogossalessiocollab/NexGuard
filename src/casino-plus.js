// V37 — Casino+ : blackjack et roulette.
// - /casino blackjack : une vraie partie contre NexGuard avec boutons (tirer, rester, doubler, rejouer).
//   Règles classiques : le croupier tire jusqu'à 17, un blackjack paie 3 pour 2, égalité = mise rendue.
//   La mise est retirée au début de la partie et la partie est enregistrée : un redémarrage ne fait rien perdre.
//   Une partie abandonnée plus de 10 minutes est terminée automatiquement (« rester »), les gains sont versés.
// - /casino roulette : roulette européenne (un seul zéro) — rouge, noir, pair, impair, 1-18, 19-36,
//   douzaines ou numéro plein (×36).
// - Toujours la mise maximale réglable par le staff (/config panneau → Économie & jeux) et le casino désactivable.
// - Statistiques pour le staff dans /config panneau → Économie & jeux.
// Identifiants des boutons : ngbj:
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {randomInt} from 'node:crypto';
import {getGuild,save} from './store.js';
import {account,economyOn} from './bank.js';

export const PREFIX='ngbj:';
export const IDLE_MS=10*60000;
export const COOLDOWN_MS=3000;
export const SUBS=['blackjack','roulette'];
const SUITS=['♠','♥','♦','♣'];
const RANKS=['A','2','3','4','5','6','7','8','9','10','V','D','R'];
export const RED=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export const BETS={
 rouge:{label:'Rouge 🔴',mult:2},noir:{label:'Noir ⚫',mult:2},pair:{label:'Pair',mult:2},impair:{label:'Impair',mult:2},
 manque:{label:'1 à 18',mult:2},passe:{label:'19 à 36',mult:2},
 douzaine1:{label:'1re douzaine (1-12)',mult:3},douzaine2:{label:'2e douzaine (13-24)',mult:3},douzaine3:{label:'3e douzaine (25-36)',mult:3},
 numero:{label:'Numéro plein',mult:36},
};
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const fmt=n=>Math.floor(Number(n)||0).toLocaleString('fr-FR');
const cooldown=new Map();
export const isCasinoId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Données ----------
export function data(s){
 const c=(s.casinoPlus&&typeof s.casinoPlus==='object')?s.casinoPlus:(s.casinoPlus={});
 if(!c.games||typeof c.games!=='object')c.games={};
 c.stats??={};
 for(const k of ['blackjack','roulette']){const x=c.stats[k]??={};for(const f of ['games','wagered','paid','wins'])x[f]=Math.max(0,Number(x[f])||0);}
 return c;
}
function record(s,game,wagered,paid){
 const x=data(s).stats[game];x.games++;x.wagered+=wagered;x.paid+=paid;if(paid>wagered)x.wins++;
}
/** Vérifie que le casino est ouvert et que la mise est possible. Renvoie un message d'erreur ou null. */
export function checkBet(s,u,mise){
 if(!economyOn(s))return '⛔ L’économie est désactivée sur ce serveur.';
 if(s.config?.casinoOff)return '⛔ Le casino est désactivé sur ce serveur.';
 if(!Number.isInteger(mise)||mise<10)return 'La mise minimale est de 10 pièces.';
 if(mise>5000)return 'La mise maximale est de 5 000 pièces.';
 if(s.config?.casinoMaxBet&&mise>s.config.casinoMaxBet)return `La mise maximale sur ce serveur est de ${fmt(s.config.casinoMaxBet)} pièces.`;
 if(u.coins<mise)return `Solde insuffisant : tu as ${fmt(u.coins)} pièces sur toi${u.bank?` (et ${fmt(u.bank)} en banque : retire-les avec /economie banque)`:''}.`;
 return null;
}

// ---------- Cartes ----------
export function newDeck(rand=randomInt){
 const d=[];for(const s of SUITS)for(const r of RANKS)d.push(r+s);
 for(let k=d.length-1;k>0;k--){const j=rand(k+1);[d[k],d[j]]=[d[j],d[k]];}
 return d;
}
const rankOf=c=>c.slice(0,-1);
/** Valeur d'une main : les as valent 11 ou 1. */
export function handValue(cards){
 let t=0,aces=0;
 for(const c of cards){const r=rankOf(c);if(r==='A'){aces++;t+=11;}else if(['V','D','R'].includes(r))t+=10;else t+=Number(r);}
 while(t>21&&aces){t-=10;aces--;}
 return t;
}
export const isBlackjack=cards=>cards.length===2&&handValue(cards)===21;
const showHand=cards=>cards.map(c=>`\`${c}\``).join(' ');

/** Démarre une partie (la mise doit déjà être retirée). */
export function startGame(bet,now=Date.now(),deck=newDeck()){
 const g={bet,deck,player:[],dealer:[],at:now,doubled:false,done:false};
 g.player.push(g.deck.pop());g.dealer.push(g.deck.pop());g.player.push(g.deck.pop());g.dealer.push(g.deck.pop());
 if(isBlackjack(g.player)||isBlackjack(g.dealer))finish(g);
 return g;
}
function dealerPlay(g){while(handValue(g.dealer)<17)g.dealer.push(g.deck.pop());}
/** Termine la partie et calcule ce qui est rendu au joueur (mise comprise). */
export function finish(g){
 if(g.done)return g;
 const p=handValue(g.player);
 if(isBlackjack(g.player)&&!g.doubled&&g.player.length===2){
  g.result=isBlackjack(g.dealer)?'push':'blackjack';
 } else if(p>21)g.result='bust';
 else if(isBlackjack(g.dealer))g.result='lose';
 else {
  dealerPlay(g);const d=handValue(g.dealer);
  g.result=d>21||p>d?'win':p===d?'push':'lose';
 }
 g.payout=g.result==='blackjack'?g.bet+Math.floor(g.bet*1.5):g.result==='win'?g.bet*2:g.result==='push'?g.bet:0;
 g.done=true;return g;
}
export function hit(g){
 if(g.done)return g;g.player.push(g.deck.pop());
 if(handValue(g.player)>=21)finish(g);
 return g;
}
export function canDouble(g,u,max){return !g.done&&g.player.length===2&&!g.doubled&&u.coins>=g.bet&&(!max||g.bet*2<=max);}
export function double(g){
 g.doubled=true;g.bet*=2;g.player.push(g.deck.pop());return finish(g);
}

// ---------- Roulette ----------
export function wins(pari,numero,n){
 if(n===0)return pari==='numero'&&numero===0;
 switch(pari){
  case 'rouge':return RED.has(n);case 'noir':return !RED.has(n);
  case 'pair':return n%2===0;case 'impair':return n%2===1;
  case 'manque':return n<=18;case 'passe':return n>=19;
  case 'douzaine1':return n<=12;case 'douzaine2':return n>=13&&n<=24;case 'douzaine3':return n>=25;
  case 'numero':return numero===n;
 }
 return false;
}
/** Somme rendue au joueur (mise comprise) pour un pari. */
export function roulettePayout(pari,numero,n,mise){return wins(pari,numero,n)?mise*BETS[pari].mult:0;}
export const colorOf=n=>n===0?'🟢':RED.has(n)?'🔴':'⚫';

// ---------- Vues ----------
const RESULT={
 blackjack:['🎉 Blackjack !',0x2ecc71],win:['✅ Gagné !',0x2ecc71],push:['🤝 Égalité : mise rendue',0x95a5a6],
 lose:['❌ Perdu',0xe74c3c],bust:['💥 Plus de 21 : perdu',0xe74c3c],
};
export function gameView(s,uid,g,notice=''){
 const u=account(s,uid);const max=s.config?.casinoMaxBet||0;
 const hidden=!g.done;
 const dealer=hidden?`${showHand([g.dealer[0]])} \`🂠\` (${handValue([g.dealer[0]])} + ?)`:`${showHand(g.dealer)} (**${handValue(g.dealer)}**)`;
 const e=new EmbedBuilder().setTitle('🃏 Blackjack contre NexGuard')
  .setColor(g.done?RESULT[g.result][1]:0x5865f2)
  .setDescription([
   notice,
   `**NexGuard** : ${dealer}`,
   `**Toi** : ${showHand(g.player)} (**${handValue(g.player)}**)`,
   '',
   `💰 Mise : **${fmt(g.bet)}**${g.doubled?' (doublée)':''}`,
   g.done?`${RESULT[g.result][0]}${g.payout>g.bet?` **+${fmt(g.payout-g.bet)}** pièces`:g.payout===0?` **-${fmt(g.bet)}** pièces`:''}`:'Tire une carte ou reste. Le croupier tire jusqu’à 17.',
   `👛 Sur toi : ${fmt(u.coins)} pièces`,
  ].filter(x=>x!=='').join('\n').slice(0,4000))
  .setFooter({text:g.done?'Blackjack payé 3 pour 2 · égalité = mise rendue':'Partie terminée automatiquement après 10 minutes sans action'});
 const row=new ActionRowBuilder();
 if(!g.done){
  row.addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}hit:${uid}`).setEmoji('➕').setLabel('Tirer').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}stand:${uid}`).setEmoji('✋').setLabel('Rester').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}double:${uid}`).setEmoji('✖️').setLabel(`Doubler (${fmt(g.bet)})`).setStyle(ButtonStyle.Success).setDisabled(!canDouble(g,u,max)));
 } else {
  const bet=Math.min(g.doubled?g.bet/2:g.bet,5000);
  row.addComponents(new ButtonBuilder().setCustomId(`${PREFIX}again:${uid}:${bet}`).setEmoji('🔁').setLabel(`Rejouer (${fmt(bet)})`).setStyle(ButtonStyle.Primary).setDisabled(u.coins<bet||Boolean(max&&bet>max)||Boolean(s.config?.casinoOff)));
 }
 return {content:null,embeds:[e],components:[row]};
}
export function statsLine(s){
 const z={games:0,wagered:0,paid:0};const st=s.casinoPlus?.stats||{};
 const bj={...z,...st.blackjack},ro={...z,...st.roulette};
 const net=(bj.wagered+ro.wagered)-(bj.paid+ro.paid);
 return `🃏 Blackjack : ${fmt(bj.games)} partie(s) · 🎡 Roulette : ${fmt(ro.games)} partie(s) · bilan du casino : ${net>=0?'+':''}${fmt(net)} pièces`;
}

// ---------- Tâche régulière ----------
/** Termine les parties abandonnées (comme « rester ») et verse les gains. Renvoie le nombre de parties terminées. */
export function settleIdle(s,now=Date.now()){
 const c=s.casinoPlus;if(!c?.games)return 0;let n=0;
 for(const [uid,g] of Object.entries(c.games)){
  if(!g||typeof g!=='object'||!Array.isArray(g.player)){delete c.games[uid];continue;}
  if(now-(g.at||0)<IDLE_MS)continue;
  settle(s,uid,g.done?g:finish(g));n++;
 }
 return n;
}
export async function scanCasinoPlus(client,now=Date.now()){
 let changed=false;
 for(const guild of client.guilds.cache.values()){const s=getGuild(guild.id);if(s.casinoPlus?.games&&Object.keys(s.casinoPlus.games).length&&settleIdle(s,now))changed=true;}
 if(changed)save();
}
function settle(s,uid,g){
 const u=account(s,uid);u.coins+=g.payout||0;record(s,'blackjack',g.bet,g.payout||0);delete data(s).games[uid];
}

// ---------- Gestionnaire ----------
const say=(i,content)=>i.reply({content:String(content).slice(0,1900),...E});
async function show(i,payload){
 if(i.isMessageComponent?.())return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
function onCooldown(i,now){
 const k=i.guildId+':'+i.user.id,last=cooldown.get(k)||0;
 if(now-last<COOLDOWN_MS)return true;
 cooldown.set(k,now);if(cooldown.size>5000)cooldown.clear();return false;
}
async function newBlackjack(i,s,mise,now){
 const u=account(s,i.user.id);const c=data(s);
 const old=c.games[i.user.id];
 if(old&&!old.done&&now-(old.at||0)<IDLE_MS){await show(i,gameView(s,i.user.id,old,'⚠️ Tu as déjà une partie en cours : termine-la d’abord.'));return;}
 if(old)settle(s,i.user.id,finish(old));
 const err=checkBet(s,u,mise);if(err){save();await say(i,err);return;}
 u.coins-=mise;
 const g=startGame(mise,now);
 if(g.done){settle(s,i.user.id,g);}else c.games[i.user.id]=g;
 save();await show(i,gameView(s,i.user.id,g));
}
export async function handleCasinoPlus(i){
 if(i.isChatInputCommand?.()){
  if(i.commandName!=='casino')return false;
  const sub=i.options.getSubcommand(false);if(!SUBS.includes(sub))return false;
  const s=getGuild(i.guildId);s.config??={};const now=Date.now();
  const mise=i.options.getInteger('mise');
  if(sub==='blackjack'){
   if(onCooldown(i,now)){await say(i,'Attends quelques secondes entre deux parties.');return true;}
   await newBlackjack(i,s,mise,now);return true;
  }
  const pari=i.options.getString('pari');let numero=i.options.getInteger('numero');
  if(!BETS[pari]){await say(i,'Pari inconnu.');return true;}
  if(pari==='numero'&&(numero==null||numero<0||numero>36)){await say(i,'Pour un numéro plein, choisis aussi l’option **numero** (0 à 36).');return true;}
  if(pari!=='numero')numero=null;
  const u=account(s,i.user.id);const err=checkBet(s,u,mise);if(err){await say(i,err);return true;}
  if(onCooldown(i,now)){await say(i,'Attends quelques secondes entre deux parties.');return true;}
  const n=randomInt(37);const back=roulettePayout(pari,numero,n,mise);
  u.coins+=back-mise;record(s,'roulette',mise,back);save();
  const label=pari==='numero'?`numéro ${numero}`:BETS[pari].label;
  const e=new EmbedBuilder().setTitle('🎡 Roulette').setColor(back?0x2ecc71:0xe74c3c).setDescription([
   `La bille s’arrête sur **${n} ${colorOf(n)}**`,'',
   `Ton pari : **${label}** · mise ${fmt(mise)}`,
   back?`✅ Gagné : **+${fmt(back-mise)}** pièces (×${BETS[pari].mult})`:`❌ Perdu : **-${fmt(mise)}** pièces${n===0&&pari!=='numero'?' (le zéro fait perdre les paris simples)':''}`,
   `👛 Sur toi : ${fmt(u.coins)} pièces`,
  ].join('\n')).setFooter({text:'Roulette européenne : 37 cases (0 à 36)'});
  await i.reply({embeds:[e],...E});return true;
 }
 const id=i.customId;if(!isCasinoId(id))return false;
 const [,action,owner,arg]=id.split(':');
 if(owner!==i.user.id){await say(i,'🃏 Cette partie n’est pas la tienne. Lance la tienne avec `/casino blackjack`.');return true;}
 const s=getGuild(i.guildId);s.config??={};const c=data(s);const now=Date.now();
 if(action==='again'){
  if(onCooldown(i,now)){await say(i,'Attends quelques secondes entre deux parties.');return true;}
  await newBlackjack(i,s,Number(arg),now);return true;
 }
 const g=c.games[i.user.id];
 if(!g||g.done){await say(i,'⌛ Cette partie est terminée. Relance avec `/casino blackjack`.');return true;}
 const u=account(s,i.user.id);
 if(action==='hit')hit(g);
 else if(action==='stand')finish(g);
 else if(action==='double'){
  if(!canDouble(g,u,s.config.casinoMaxBet||0)){await say(i,'Impossible de doubler : il faut 2 cartes, assez de pièces sur toi et rester sous la mise maximale.');return true;}
  u.coins-=g.bet;double(g);
 } else return false;
 g.at=now;
 if(g.done)settle(s,i.user.id,g);
 save();await show(i,gameView(s,i.user.id,g));return true;
}
