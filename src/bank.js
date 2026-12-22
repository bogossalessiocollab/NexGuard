// V36 — Banque et métiers.
// - Banque : les pièces déposées sont à l'abri (le casino et la boutique utilisent seulement les pièces sur soi)
//   et rapportent des intérêts chaque jour (taux et plafond réglables par serveur).
//   Anti-abus : l'intérêt d'une journée est calculé sur le plus petit solde de la journée
//   (déposer juste avant le versement ne rapporte rien).
// - Métiers : /economie travail paie selon le métier choisi ; on débloque de meilleurs métiers en travaillant,
//   et l'ancienneté dans un métier augmente le salaire (+5 % tous les 10 services, jusqu'à +50 %).
// - Classement des plus riches (pièces + banque).
// Réglage staff : /config panneau → Économie & jeux → « Banque et métiers ». Identifiants : ngbank:
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {boostOf} from './exclusive.js';

export const PREFIX='ngbank:';
export const DAY=86400000;
export const WORK_COOLDOWN=3600000;
export const MAX_BANK=1000000000;
export const MAX_CATCHUP_DAYS=30;
export const DEFAULTS={interest:true,rate:1,cap:500,jobs:true,salaryPct:100};
export const JOBS=[
 {id:'stagiaire',name:'Stagiaire',emoji:'🧹',pay:20,need:0},
 {id:'livreur',name:'Livreur·euse',emoji:'🛵',pay:30,need:10},
 {id:'cuisinier',name:'Cuisinier·ère',emoji:'🍳',pay:42,need:30},
 {id:'technicien',name:'Technicien·ne',emoji:'🔧',pay:56,need:60},
 {id:'developpeur',name:'Développeur·euse',emoji:'💻',pay:72,need:100},
 {id:'architecte',name:'Architecte',emoji:'📐',pay:90,need:160},
 {id:'directeur',name:'Directeur·rice',emoji:'💼',pay:115,need:250},
];
const BANK_SUBS=['banque','fortune','solde','depot','retrait','travail','classement'];
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const fmt=n=>Math.floor(Number(n)||0).toLocaleString('fr-FR');
const ts=(ms,f='R')=>`<t:${Math.floor(ms/1000)}:${f}>`;
export const isBankId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Réglages et données ----------
export function settings(s){
 const b=(s.bank&&typeof s.bank==='object')?s.bank:(s.bank={});
 for(const [k,v] of Object.entries(DEFAULTS))b[k]??=v;
 b.paid??=0;
 return b;
}
export function economyOn(s){return s.features?.economy!==false&&s.modules?.economie!==false;}
export function account(s,id){
 s.v4??={};s.v4.users??={};
 const u=s.v4.users[id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};
 u.inventory??={};u.last??={};
 u.coins=Math.max(0,Math.floor(Number(u.coins)||0));
 u.bank=Math.max(0,Math.floor(Number(u.bank)||0));
 return u;
}
export function work(u){
 const w=(u.work&&typeof u.work==='object')?u.work:(u.work={});
 w.job??='stagiaire';w.total=Math.max(0,Number(w.total)||0);w.inJob=Math.max(0,Number(w.inJob)||0);w.earned=Math.max(0,Number(w.earned)||0);
 if(!JOBS.some(j=>j.id===w.job))w.job='stagiaire';
 return w;
}

/**
 * Verse les intérêts des journées complètes écoulées. L'intérêt d'une journée porte sur le plus petit solde
 * de la journée (bankMin) plus les intérêts déjà versés : un dépôt fait en cours de journée ne compte qu'à partir
 * de la journée suivante. Rattrapage limité à 30 jours. Renvoie le montant versé.
 */
export function accrue(u,b,now=Date.now()){
 if(!u.bankAt){if(u.bank>0){u.bankAt=now;u.bankMin=u.bank;}return 0;}
 const days=Math.floor((now-u.bankAt)/DAY);
 if(days<1)return 0;
 let base=Math.max(0,Math.min(Number(u.bankMin??u.bank)||0,u.bank));
 let total=0;
 const rate=b.interest?Math.max(0,Math.min(5,Number(b.rate)||0)):0;
 if(rate>0)for(let k=0;k<Math.min(days,MAX_CATCHUP_DAYS);k++){
  let gain=Math.floor(base*rate/100);
  if(b.cap>0)gain=Math.min(gain,b.cap);
  gain=Math.min(gain,MAX_BANK-u.bank-total);
  if(gain<=0)break;
  total+=gain;base+=gain;
 }
 u.bank+=total;u.bankAt+=days*DAY;u.bankMin=u.bank;
 if(total){u.bankEarned=(Number(u.bankEarned)||0)+total;b.paid=(Number(b.paid)||0)+total;}
 return total;
}
export function deposit(u,b,n,now=Date.now()){
 accrue(u,b,now);
 const room=MAX_BANK-u.bank;
 if(!Number.isInteger(n)||n<1)return {error:'Montant invalide.'};
 if(n>u.coins)return {error:`Tu n’as que **${fmt(u.coins)}** pièces sur toi.`};
 if(n>room)return {error:`La banque est pleine (maximum ${fmt(MAX_BANK)} pièces).`};
 u.coins-=n;u.bank+=n;
 if(!u.bankAt){u.bankAt=now;u.bankMin=u.bank;}
 return {ok:true,n};
}
export function withdraw(u,b,n,now=Date.now()){
 accrue(u,b,now);
 if(!Number.isInteger(n)||n<1)return {error:'Montant invalide.'};
 if(n>u.bank)return {error:`Tu n’as que **${fmt(u.bank)}** pièces en banque.`};
 u.bank-=n;u.coins+=n;u.bankMin=Math.min(Number(u.bankMin??u.bank),u.bank);
 return {ok:true,n};
}
/** Lit un montant : vide ou « tout » = tout, « 50% » = la moitié, espaces et points acceptés. */
export function parseAmount(text,max){
 const t=String(text??'').trim().toLowerCase().replace(/[\s.\u202f\u00a0]/g,'');
 if(!t||t==='tout'||t==='all'||t==='max')return max>0?{n:max}:{error:'Rien à déplacer.'};
 const pct=/^(\d{1,3})%$/.exec(t);
 if(pct){const p=Number(pct[1]);if(p<1||p>100)return {error:'Pourcentage entre 1 et 100 %.'};const n=Math.floor(max*p/100);return n>0?{n}:{error:'Montant trop petit.'};}
 if(!/^\d{1,10}$/.test(t))return {error:'Écris un nombre (ex. : 500), un pourcentage (50%) ou « tout ».'};
 const n=Number(t);if(n<1)return {error:'Le montant doit être au moins 1.'};
 return {n};
}
/** Prochain versement d'intérêts (timestamp). */
export const nextInterest=u=>u.bankAt?u.bankAt+DAY:null;

// ---------- Métiers ----------
export const jobOf=id=>JOBS.find(j=>j.id===id)||JOBS[0];
export const unlocked=(w,job)=>w.total>=job.need;
export const echelon=w=>Math.min(10,Math.floor(w.inJob/10));
export function salary(s,u,guildId){
 const b=settings(s);const w=work(u);
 const mult=boostOf(guildId,s);
 const pct=Math.max(50,Math.min(300,Number(b.salaryPct)||100))/100;
 if(!b.jobs)return Math.round(20*pct)*mult;
 const j=jobOf(w.job);
 return Math.round(j.pay*(1+0.05*echelon(w))*pct)*mult;
}
export function doWork(s,u,guildId,now=Date.now()){
 const w=work(u);const left=(u.last.travail||0)+WORK_COOLDOWN-now;
 if(left>0)return {wait:left};
 const pay=salary(s,u,guildId);
 const before=echelon(w);
 u.last.travail=now;u.coins+=pay;w.earned+=pay;w.total++;w.inJob++;
 const promoted=settings(s).jobs&&echelon(w)>before;
 const newly=settings(s).jobs?JOBS.filter(j=>j.need===w.total):[];
 return {pay,promoted,newly};
}
export function changeJob(u,id){
 const w=work(u);const j=JOBS.find(x=>x.id===id);
 if(!j)return {error:'Métier inconnu.'};
 if(j.id===w.job)return {error:`Tu es déjà ${j.name}.`};
 if(!unlocked(w,j))return {error:`${j.emoji} ${j.name} se débloque après **${j.need}** services (tu en as ${w.total}).`};
 w.job=j.id;w.inJob=0;return {ok:true,job:j};
}

// ---------- Classement ----------
export function richest(s,now=Date.now()){
 const b=settings(s);
 const list=Object.entries(s.v4?.users||{}).map(([id])=>{const u=account(s,id);if(u.bank)accrue(u,b,now);return {id,coins:u.coins,bank:u.bank,total:u.coins+u.bank};}).filter(x=>x.total>0);
 return list.sort((a,c)=>c.total-a.total||a.id.localeCompare(c.id));
}
/** Verse les intérêts de tous les membres d'un serveur (au plus une fois par heure). */
export function accrueGuild(s,now=Date.now()){
 const b=settings(s);if(b.scanAt&&now-b.scanAt<3600000)return 0;
 b.scanAt=now;let paid=0;
 for(const id of Object.keys(s.v4?.users||{})){const u=account(s,id);if(u.bank>0||u.bankAt)paid+=accrue(u,b,now);}
 return paid;
}
export async function scanBank(client,now=Date.now()){
 let changed=false;
 for(const guild of client.guilds.cache.values()){const s=getGuild(guild.id);if(!s.v4?.users)continue;const before=s.bank?.scanAt;accrueGuild(s,now);if(s.bank?.scanAt!==before)changed=true;}
 if(changed)save();
}

// ---------- Vues membres ----------
export function bankView(s,user,guildId,notice='',now=Date.now()){
 const b=settings(s);const u=account(s,user.id);accrue(u,b,now);const w=work(u);const j=jobOf(w.job);
 const left=(u.last.travail||0)+WORK_COOLDOWN-now;
 const next=nextInterest(u);
 const daily=b.interest&&b.rate>0?Math.min(Math.floor(u.bank*b.rate/100),b.cap>0?b.cap:Infinity):0;
 const e=new EmbedBuilder().setColor(0x2fb36b).setTitle('🏦 Ta banque').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   `👛 **Sur toi** : ${fmt(u.coins)} pièces`,
   `🏦 **En banque** : ${fmt(u.bank)} pièces`,
   `💰 **Total** : ${fmt(u.coins+u.bank)} pièces`,'',
   b.interest&&b.rate>0
    ?`📈 **Intérêts** : ${String(b.rate).replace('.',',')} % par jour${b.cap>0?` (maximum ${fmt(b.cap)} par jour)`:''} · environ **+${fmt(daily)}** demain${next&&u.bank?` · prochain versement ${ts(next)}`:''}`
    :'📈 **Intérêts** : désactivés sur ce serveur',
   `🧾 Intérêts reçus au total : ${fmt(u.bankEarned||0)} pièces`,
   '🛡️ Les pièces en banque sont à l’abri : le casino et les achats utilisent seulement les pièces sur toi.','',
   b.jobs?`${j.emoji} **Métier** : ${j.name} · échelon ${echelon(w)}/10 · salaire **${fmt(salary(s,u,guildId))}** pièces`:`💼 **Travail** : salaire **${fmt(salary(s,u,guildId))}** pièces`,
   left>0?`⏳ Prochain service ${ts(now+left)} avec \`/economie travail\``:'✅ Tu peux travailler maintenant : `/economie travail`',
   'ℹ️ Une somme déposée rapporte à partir de la journée complète suivante.'].join('\n'));
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}dep`).setEmoji('📥').setLabel('Déposer').setStyle(ButtonStyle.Success).setDisabled(!u.coins),
  new ButtonBuilder().setCustomId(`${PREFIX}all`).setEmoji('🏦').setLabel('Tout déposer').setStyle(ButtonStyle.Secondary).setDisabled(!u.coins),
  new ButtonBuilder().setCustomId(`${PREFIX}wd`).setEmoji('📤').setLabel('Retirer').setStyle(ButtonStyle.Primary).setDisabled(!u.bank),
  ...(b.jobs?[new ButtonBuilder().setCustomId(`${PREFIX}jobs`).setEmoji('💼').setLabel('Métiers').setStyle(ButtonStyle.Secondary)]:[]),
  new ButtonBuilder().setCustomId(`${PREFIX}top`).setEmoji('🏆').setLabel('Les plus riches').setStyle(ButtonStyle.Secondary))];
 return {content:notice||null,embeds:[e],components:rows};
}
export function jobsView(s,user,guildId,notice=''){
 const u=account(s,user.id);const w=work(u);const cur=jobOf(w.job);
 const pct=Math.max(50,Math.min(300,Number(settings(s).salaryPct)||100))/100;const mult=boostOf(guildId,s);
 const e=new EmbedBuilder().setColor(0x2f7bff).setTitle('💼 Métiers').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   `Tu es **${cur.emoji} ${cur.name}** · échelon ${echelon(w)}/10 (+${echelon(w)*5} %) · ${w.inJob} service(s) dans ce métier`,
   `🧮 ${w.total} service(s) au total · ${fmt(w.earned)} pièces gagnées en travaillant${mult>1?' · 💎 salaire ×2 (serveur partenaire)':''}`,'',
   ...JOBS.map(j=>`${unlocked(w,j)?(j.id===w.job?'👉':'✅'):'🔒'} ${j.emoji} **${j.name}** — ${fmt(Math.round(j.pay*pct)*mult)} pièces/h${unlocked(w,j)?'':` · débloqué à ${j.need} services`}`),'',
   '📈 Tous les 10 services dans le même métier : +5 % de salaire (jusqu’à +50 %).',
   '⚠️ Changer de métier remet ton échelon à 0.'].join('\n'));
 const options=JOBS.filter(j=>unlocked(w,j)&&j.id!==w.job).map(j=>({label:j.name.slice(0,100),value:j.id,emoji:j.emoji,description:`${Math.round(j.pay*pct)*mult} pièces par service`}));
 const rows=[];
 if(options.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('🔁 Changer de métier…').addOptions(options)));
 rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}me`).setEmoji('⬅️').setLabel('Ma banque').setStyle(ButtonStyle.Secondary)));
 return {content:notice||null,embeds:[e],components:rows};
}
export function topView(s,user,now=Date.now()){
 const list=richest(s,now);const pos=list.findIndex(x=>x.id===user.id);
 const medal=k=>['🥇','🥈','🥉'][k]||`**${k+1}.**`;
 const e=new EmbedBuilder().setColor(0xf5b301).setTitle('🏆 Les plus riches du serveur').setFooter({text:'Pièces sur soi + banque • NexGuard'})
  .setDescription([
   ...(list.length?list.slice(0,10).map((x,k)=>`${medal(k)} <@${x.id}> — **${fmt(x.total)}** pièces (🏦 ${fmt(x.bank)})`):['Personne n’a encore de pièces. Commence avec `/economie quotidien` ou `/economie travail` !']),'',
   pos>=0?`📍 Ta place : **${pos+1}** sur ${list.length} avec ${fmt(list[pos].total)} pièces`:'📍 Tu n’es pas encore classé·e.'].join('\n'));
 return {content:null,embeds:[e],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}me`).setEmoji('🏦').setLabel('Ma banque').setStyle(ButtonStyle.Secondary))]};
}
export function amountModal(kind,u){
 const dep=kind==='dep';
 return new ModalBuilder().setCustomId(`${PREFIX}${kind}submit`).setTitle(dep?'Déposer à la banque':'Retirer de la banque').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('amount').setLabel(dep?`Montant (tu as ${fmt(u.coins)})`.slice(0,45):`Montant (en banque : ${fmt(u.bank)})`.slice(0,45))
   .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(14).setPlaceholder('500, 50% ou tout')));
}

// ---------- Vue staff ----------
const on=v=>v?'🟢':'🔴';
export function staffView(s,guildId,notice=''){
 const b=settings(s);
 const users=Object.values(s.v4?.users||{});
 const savers=users.filter(u=>(Number(u.bank)||0)>0);
 const stored=savers.reduce((a,u)=>a+(Number(u.bank)||0),0);
 const byJob={};for(const u of users)if(u.work?.total)byJob[u.work.job||'stagiaire']=(byJob[u.work.job||'stagiaire']||0)+1;
 const e=new EmbedBuilder().setColor(0x2fb36b).setTitle('🏦 Banque et métiers — réglages').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'Les membres mettent leurs pièces à l’abri à la banque, gagnent des intérêts chaque jour et progressent dans un métier avec `/economie travail`.','',
   `${on(b.interest)} **Intérêts** : ${String(b.rate).replace('.',',')} % par jour · plafond ${b.cap>0?`${fmt(b.cap)} pièces par membre et par jour`:'aucun'}`,
   `${on(b.jobs)} **Métiers** : ${b.jobs?`${JOBS.length} métiers, de ${JOBS[0].pay} à ${JOBS.at(-1).pay} pièces par service`:'désactivés (salaire fixe de 20 pièces)'}`,
   `💵 **Salaires** : ${b.salaryPct} % du salaire de base${boostOf(guildId,s)>1?' · 💎 ×2 partenaire':''}`,
   `${on(economyOn(s))} **Économie du serveur** : ${economyOn(s)?'active':'coupée (rien ne fonctionne tant qu’elle est coupée)'}`,'',
   `📊 **${fmt(savers.length)}** épargnant(s) · **${fmt(stored)}** pièces en banque · **${fmt(b.paid)}** pièces d’intérêts versées`,
   Object.keys(byJob).length?`💼 ${Object.entries(byJob).sort((a,c)=>c[1]-a[1]).map(([id,n])=>`${jobOf(id).emoji} ${n}`).join(' · ')}`:'💼 Personne n’a encore travaillé.',
   '','ℹ️ Conseil : un taux de 0,5 à 2 % garde l’économie équilibrée. Le plafond évite que les plus riches s’envolent.'].join('\n').slice(0,4000));
 return {content:notice||null,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}cfg:interest`).setEmoji('📈').setLabel(b.interest?'Intérêts : activés':'Intérêts : désactivés').setStyle(b.interest?ButtonStyle.Success:ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}cfg:jobs`).setEmoji('💼').setLabel(b.jobs?'Métiers : activés':'Métiers : désactivés').setStyle(b.jobs?ButtonStyle.Success:ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}cfg:set`).setEmoji('🔢').setLabel('Taux, plafond et salaires').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('ngcfg:page:economie').setEmoji('⬅️').setLabel('Économie & jeux').setStyle(ButtonStyle.Secondary))]};
}
export function staffModal(s){
 const b=settings(s);
 const f=(id,label,value,max,ph)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max).setValue(String(value)).setPlaceholder(ph));
 return new ModalBuilder().setCustomId(`${PREFIX}cfg:submit`).setTitle('Banque : taux, plafond, salaires').addComponents(
  f('rate','Intérêts par jour en % (0 à 5)',String(b.rate).replace('.',','),4,'1'),
  f('cap','Plafond par jour et par membre (0 = aucun)',b.cap,7,'500'),
  f('salary','Salaires en % du salaire de base (50-300)',b.salaryPct,3,'100'));
}
export function parseStaff(fields){
 const rate=Number(String(fields.rate??'').trim().replace(',','.')||DEFAULTS.rate);
 if(!Number.isFinite(rate)||rate<0||rate>5||Math.round(rate*100)!==rate*100)return {error:'Le taux doit être entre 0 et 5 % (deux décimales au plus, ex. : 1,5).'};
 const capRaw=String(fields.cap??'').trim().replace(/\s/g,'');const cap=capRaw===''?DEFAULTS.cap:Number(capRaw);
 if(!Number.isInteger(cap)||cap<0||cap>1000000)return {error:'Le plafond doit être un nombre entier entre 0 et 1 000 000.'};
 const salRaw=String(fields.salary??'').trim().replace('%','');const sal=salRaw===''?DEFAULTS.salaryPct:Number(salRaw);
 if(!Number.isInteger(sal)||sal<50||sal>300)return {error:'Les salaires doivent être entre 50 et 300 %.'};
 return {rate,cap,salaryPct:sal};
}

// ---------- Interactions ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
const say=(i,content)=>i.reply({content:String(content).slice(0,1900),...E});

export async function handleBank(i){
 // Sous-commandes de /economie reprises par la banque.
 if(i.isChatInputCommand?.()){
  if(i.commandName!=='economie')return false;
  const sub=i.options.getSubcommand(false);if(!BANK_SUBS.includes(sub))return false;
  const s=getGuild(i.guildId);
  if(!economyOn(s)){await say(i,'⛔ L’économie est désactivée sur ce serveur.');return true;}
  const b=settings(s);const u=account(s,i.user.id);const now=Date.now();
  if(sub==='banque'||sub==='fortune'){await show(i,bankView(s,i.user,i.guildId,'',now));save();return true;}
  if(sub==='solde'){accrue(u,b,now);save();await say(i,`💰 Sur toi : **${fmt(u.coins)}** pièces · 🏦 en banque : **${fmt(u.bank)}** · total : **${fmt(u.coins+u.bank)}**.\nGère ta banque avec \`/economie banque\`.`);return true;}
  if(sub==='classement'){await show(i,topView(s,i.user,now));save();return true;}
  if(sub==='depot'||sub==='retrait'){
   const dep=sub==='depot';accrue(u,b,now);
   const n=i.options.getInteger('montant')??(dep?u.coins:u.bank);
   if(!n){await say(i,dep?'👛 Tu n’as aucune pièce sur toi à déposer.':'🏦 Ta banque est vide.');save();return true;}
   const r=dep?deposit(u,b,n,now):withdraw(u,b,n,now);
   if(r.error){await say(i,`⛔ ${r.error}`);save();return true;}
   save();await say(i,`🏦 ${dep?'Déposé':'Retiré'} : **${fmt(n)}** pièces. Sur toi : ${fmt(u.coins)} · banque : ${fmt(u.bank)}.${dep&&b.interest&&b.rate>0?`\n📈 Elles rapporteront ${String(b.rate).replace('.',',')} % par jour à partir de la prochaine journée complète.`:''}`);return true;
  }
  if(sub==='travail'){
   const r=doWork(s,u,i.guildId,now);
   if(r.wait){await say(i,`⏳ Tu as déjà travaillé. Prochain service ${ts(now+r.wait)}.`);return true;}
   save();const w=work(u);const j=jobOf(w.job);
   const lines=[b.jobs?`${j.emoji} Service terminé comme **${j.name}** : **+${fmt(r.pay)}** pièces !`:`💼 Service terminé : **+${fmt(r.pay)}** pièces !`];
   if(boostOf(i.guildId,s)>1)lines.push('💎 Salaire ×2 (serveur partenaire).');
   if(r.promoted)lines.push(`📈 Promotion : échelon **${echelon(w)}/10**, ton salaire augmente de 5 % !`);
   for(const n of r.newly)lines.push(`🔓 Nouveau métier débloqué : ${n.emoji} **${n.name}** (${n.pay} pièces de base). Change avec \`/economie banque\` → Métiers.`);
   lines.push(`👛 Sur toi : ${fmt(u.coins)} pièces · prochain service ${ts(now+WORK_COOLDOWN)}.`);
   await say(i,lines.join('\n'));return true;
  }
  return false;
 }
 const id=i.customId;if(!isBankId(id))return false;
 const s=getGuild(i.guildId);const b=settings(s);
 const [,kind,a]=id.split(':');
 if(kind==='cfg'){
  if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler la banque.');return true;}
  if(a==='set'){await i.showModal(staffModal(s));return true;}
  if(a==='submit'){
   const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
   const r=parseStaff({rate:f('rate'),cap:f('cap'),salary:f('salary')});
   if(r.error){await show(i,staffView(s,i.guildId,`⛔ ${r.error} Rien n’a changé.`));return true;}
   Object.assign(b,r);save();
   await logTo(i.guild,s,`🏦 ${i.user} a réglé la banque : ${String(r.rate).replace('.',',')} % par jour, plafond ${r.cap||'aucun'}, salaires ${r.salaryPct} %.`);
   await show(i,staffView(s,i.guildId,'✅ Réglages enregistrés. Ils s’appliquent dès le prochain versement et le prochain service.'));return true;
  }
  if(a==='interest'||a==='jobs'){
   // Verse d'abord ce qui est dû avec l'ancien réglage, pour être juste.
   if(a==='interest'){b.scanAt=0;accrueGuild(s);}
   b[a]=!b[a];save();
   const name=a==='interest'?'les intérêts':'les métiers';
   await logTo(i.guild,s,`🏦 ${i.user} a ${b[a]?'activé':'désactivé'} ${name} (banque).`);
   await show(i,staffView(s,i.guildId,`✅ ${a==='interest'?'Intérêts':'Métiers'} ${b[a]?'activés':'désactivés'}.${a==='jobs'&&!b[a]?' La progression des membres est gardée pour plus tard.':''}`));return true;
  }
  await show(i,staffView(s,i.guildId));return true;
 }
 if(!economyOn(s)){await say(i,'⛔ L’économie est désactivée sur ce serveur.');return true;}
 const u=account(s,i.user.id);const now=Date.now();
 if(kind==='me'){await show(i,bankView(s,i.user,i.guildId,'',now));save();return true;}
 if(kind==='top'){await show(i,topView(s,i.user,now));save();return true;}
 if(kind==='jobs'){await show(i,jobsView(s,i.user,i.guildId));return true;}
 if(kind==='pick'){
  if(!b.jobs){await show(i,bankView(s,i.user,i.guildId,'⛔ Les métiers sont désactivés sur ce serveur.',now));return true;}
  const r=changeJob(u,i.values?.[0]);
  if(r.error){await show(i,jobsView(s,i.user,i.guildId,`⛔ ${r.error}`));return true;}
  save();await show(i,jobsView(s,i.user,i.guildId,`✅ Tu es maintenant **${r.job.emoji} ${r.job.name}**. Ton prochain \`/economie travail\` paiera ${fmt(salary(s,u,i.guildId))} pièces.`));return true;
 }
 if(kind==='dep'||kind==='wd'){accrue(u,b,now);save();await i.showModal(amountModal(kind,u));return true;}
 if(kind==='all'||kind==='depsubmit'||kind==='wdsubmit'){
  const dep=kind!=='wdsubmit';accrue(u,b,now);
  let n;
  if(kind==='all')n=u.coins;
  else{let raw='';try{raw=i.fields.getTextInputValue('amount')??'';}catch{}const p=parseAmount(raw,dep?u.coins:u.bank);if(p.error){save();await show(i,bankView(s,i.user,i.guildId,`⛔ ${p.error}`,now));return true;}n=p.n;}
  const r=dep?deposit(u,b,n,now):withdraw(u,b,n,now);
  save();
  await show(i,bankView(s,i.user,i.guildId,r.error?`⛔ ${r.error}`:`✅ ${dep?'Déposé':'Retiré'} : **${fmt(n)}** pièces.`,now));return true;
 }
 await show(i,bankView(s,i.user,i.guildId,'',now));return true;
}
