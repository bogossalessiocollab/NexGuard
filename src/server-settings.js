// V31 — Réglages du serveur : /config panneau
// Un panneau interactif (visible uniquement par l'administrateur) pour régler NexGuard
// serveur par serveur, sans retenir de commandes : Bienvenue & rôles, Modération & sécurité,
// Tickets, Économie & jeux. Chaque réglage modifie les mêmes valeurs que les commandes existantes.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,RoleSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';
import {addFaq,removeFaq,FAQ_MAX} from './tickets-faq.js';
import {isExclusive,limitFor,roleOf} from './exclusive.js';
import {planFromGuild,planText,applyRoles} from './roles-organizer.js';
import {planKit,planKitText,applyKit,kitAllowed} from './studio-kit.js';
import {upcoming as upcomingEvents} from './events.js';
import {active as activeTempRoles} from './temp-roles.js';
import {isActive as suggestionsActive} from './suggestions-plus.js';
import {isActive as autoRepliesActive} from './auto-replies.js';
import {activeCount as stickyCount} from './sticky-messages.js';
import {isActive as countingActive} from './counting.js';
import {isActive as tempVoiceActive} from './temp-voice.js';
import {isActive as colorRolesActive} from './color-roles.js';
import {isActive as welcomeDmActive} from './welcome-dm.js';
import {isActive as phishingActive} from './anti-phishing.js';
import {isActive as ghostActive} from './ghost-ping.js';
import {isActive as capsActive} from './caps-emoji.js';
import {COUNTERS,activeCounters,createCounter,removeCounter,updateCounters} from './counters.js';
import {settings as sanctionSettings,stepText,stepInput,buildSteps,DEFAULT_STEPS} from './auto-sanctions.js';
import {StringSelectMenuBuilder} from 'discord.js';
import {list as scheduledList} from './scheduled-messages.js';
import {statsLine as casinoStatsLine} from './casino-plus.js';

const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
export const PAGES={
 accueil:{emoji:'⚙️',label:'Accueil'},
 bienvenue:{emoji:'👋',label:'Bienvenue & rôles'},
 moderation:{emoji:'🛡️',label:'Modération & sécurité'},
 tickets:{emoji:'🎫',label:'Tickets'},
 economie:{emoji:'🪙',label:'Économie & jeux'}
};
const CHANNEL_KEYS={welcome:'bienvenue',goodbye:'bienvenue',logs:'moderation',ticketCategory:'tickets',ticketLogs:'tickets'};
const ROLE_KEYS={autoRole:'bienvenue',staffRole:'tickets'};
const TOGGLES={
 antispam:{page:'moderation',label:'Anti-spam'},
 antiraid:{page:'moderation',label:'Alerte anti-raid'},
 automod:{page:'moderation',label:'AutoMod'},
 antinuke:{page:'moderation',label:'Anti-nuke'},
 raidauto:{page:'moderation',label:'Raid auto'},
 invites:{page:'moderation',label:'Bloquer invitations'},
 autosanctions:{page:'sanctions',label:'Sanctions auto'},
 weekly:{page:'tickets',label:'Rapport du lundi'},
 ping:{page:'tickets2',label:'Mention du staff'},
 dmtranscript:{page:'tickets2',label:'Copie en MP'},
 faq:{page:'tickets2',label:'FAQ auto'},
 anon:{page:'tickets2',label:'Nom officiel'},
 economie:{page:'economie',label:'Économie'},
 jeux:{page:'economie',label:'Jeux'},
 casino:{page:'economie',label:'Casino'},
 fun:{page:'economie',label:'Fun'},
 niveaux:{page:'economie',label:'Niveaux'}
};
export const LABELS={welcome:'salon de bienvenue',goodbye:'salon de départ',logs:'salon des journaux',ticketCategory:'catégorie des tickets',ticketLogs:'salon des journaux de tickets',autoRole:'rôle automatique',staffRole:'rôle du staff'};

export const isCfgId=id=>typeof id==='string'&&id.startsWith('ngcfg:');
const on=v=>v?'🟢':'🔴';
const ch=id=>id?`<#${id}>`:'—';
const rl=id=>id?`<@&${id}>`:'—';
const clampInt=(v,min,max)=>{const n=Number.parseInt(String(v??'').trim(),10);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):null;};

/** Lit l'état d'un interrupteur. */
export function getToggle(s,key){
 const c=s.config??={},p=s.protection||{};
 switch(key){
  case 'antispam':return !!c.antispam;
  case 'antiraid':return !!c.antiraid;
  case 'automod':return !!c.autoModEnabled;
  case 'antinuke':return !!p.antinuke?.on;
  case 'raidauto':return !!p.raidAuto?.on;
  case 'invites':return !!p.blockInvites;
  case 'autosanctions':return !!c.autoSanctions?.on;
  case 'weekly':return !c.weeklyReportOff;
  case 'ping':return c.ticketPingStaff!==false;
  case 'dmtranscript':return c.ticketDmTranscript!==false;
  case 'faq':return !c.ticketFaqOff;
  case 'anon':return c.ticketStaffAnonymous!==false;
  case 'economie':return s.modules?.economie!==false&&s.features?.economy!==false;
  case 'jeux':return s.modules?.jeux!==false&&s.features?.games!==false;
  case 'casino':return !c.casinoOff;
  case 'fun':return s.modules?.fun!==false;
  case 'niveaux':return s.modules?.niveaux!==false;
 }
 return false;
}
/** Inverse un interrupteur et renvoie le nouvel état. */
export function flipToggle(s,key){
 const c=s.config??={};const next=!getToggle(s,key);
 const p=()=>s.protection??={};
 switch(key){
  case 'antispam':c.antispam=next;break;
  case 'antiraid':c.antiraid=next;break;
  case 'automod':c.autoModEnabled=next;c.autoModWords??=[];break;
  case 'antinuke':{const a=p().antinuke??={whitelist:[]};a.whitelist??=[];a.on=next;break;}
  case 'raidauto':{const r=p().raidAuto??={};r.on=next;r.joins??=8;r.seconds??=15;break;}
  case 'invites':p().blockInvites=next;break;
  case 'autosanctions':{const a=c.autoSanctions??={};a.on=next;if(!a.steps?.length)a.steps=DEFAULT_STEPS.map(x=>({...x}));a.expiryDays??=30;break;}
  case 'weekly':c.weeklyReportOff=!next;break;
  case 'ping':c.ticketPingStaff=next;break;
  case 'dmtranscript':c.ticketDmTranscript=next;break;
  case 'faq':c.ticketFaqOff=!next;break;
  case 'anon':c.ticketStaffAnonymous=next;break;
  case 'casino':c.casinoOff=!next;break;
  case 'economie':case 'jeux':case 'fun':case 'niveaux':{
   s.modules??={};s.modules[key]=next;
   if(key==='economie'){s.features??={};s.features.economy=next;}
   if(key==='jeux'){s.features??={};s.features.games=next;}
   break;}
 }
 return next;
}
/** Applique les réglages chiffrés de la page Modération. Renvoie la liste des changements. */
export function applyModNumbers(s,f){
 const p=s.protection??={};const out=[];
 const m=clampInt(f.mentions,0,50);if(m!==null){p.maxMentions=m||0;out.push(m?`mentions max ${m}`:'limite de mentions désactivée');}
 const d=clampInt(f.jours,0,365);if(d!==null){p.minAccountDays=d||0;p.newAccountAction??='alerte';out.push(d?`comptes de moins de ${d} j signalés`:'filtre des comptes récents désactivé');}
 const t=clampInt(f.seuil,2,20);if(t!==null){const a=p.antinuke??={whitelist:[]};a.whitelist??=[];a.threshold=t;out.push(`seuil anti-nuke ${t}`);}
 const j=clampInt(f.arrivees,3,50);if(j!==null){const r=p.raidAuto??={};r.joins=j;out.push(`raid auto ${j} arrivées`);}
 const sec=clampInt(f.secondes,5,120);if(sec!==null){const r=p.raidAuto??={};r.seconds=sec;out.push(`en ${sec} s`);}
 return out;
}
export function setTicketLimit(s,delta,max=5){const c=s.config??={};c.ticketLimit=Math.min(max,Math.max(1,(c.ticketLimit||1)+delta));return c.ticketLimit;}
export function render(text,guildName,userId){return String(text).replaceAll('{user}',`<@${userId}>`).replaceAll('{server}',guildName);}

// ---------- Vérifications des permissions du bot ----------
function canSend(guild,id){
 if(!id)return true;const c=guild?.channels?.cache?.get?.(id);const me=guild?.members?.me;
 if(!c||!me||typeof c.permissionsFor!=='function')return true;
 return !!c.permissionsFor(me)?.has?.([P.ViewChannel,P.SendMessages]);
}
function roleOk(guild,id){
 if(!id)return true;const me=guild?.members?.me;const r=guild?.roles?.cache?.get?.(id);
 if(!me||!r)return true;
 return !!me.permissions?.has?.(P.ManageRoles)&&(me.roles?.highest?.position??0)>r.position;
}
const has=(guild,flag)=>guild?.members?.me?.permissions?.has?.(flag)!==false;
const warn=ok=>ok?'':' ⚠️';

// ---------- Vues ----------
function nav(page){
 if(page==='tickets2')page='tickets';
 if(page==='sanctions')page='moderation';
 if(page==='compteurs'||page==='roles'||page==='kit')page='accueil';
 return new ActionRowBuilder().addComponents(Object.entries(PAGES).map(([k,v])=>
  new ButtonBuilder().setCustomId(`ngcfg:page:${k}`).setEmoji(v.emoji).setLabel(k==='accueil'?'Accueil':v.label.split(' ')[0]).setStyle(k===page?ButtonStyle.Primary:ButtonStyle.Secondary).setDisabled(k===page)));
}
function tg(s,key){
 const v=getToggle(s,key);
 return new ButtonBuilder().setCustomId(`ngcfg:tg:${key}`).setLabel(TOGGLES[key].label).setEmoji(v?'🟢':'🔴').setStyle(v?ButtonStyle.Success:ButtonStyle.Secondary);
}
function chSelect(key,placeholder,types,current){
 const m=new ChannelSelectMenuBuilder().setCustomId(`ngcfg:ch:${key}`).setPlaceholder(placeholder).setChannelTypes(...types).setMinValues(0).setMaxValues(1);
 if(current)m.setDefaultChannels(current);
 return new ActionRowBuilder().addComponents(m);
}
function roleSelect(key,placeholder,current){
 const m=new RoleSelectMenuBuilder().setCustomId(`ngcfg:role:${key}`).setPlaceholder(placeholder).setMinValues(0).setMaxValues(1);
 if(current)m.setDefaultRoles(current);
 return new ActionRowBuilder().addComponents(m);
}
const TEXT=[ChannelType.GuildText,ChannelType.GuildAnnouncement];

export function view(guild,s,page='accueil',notice=''){
 const c=s.config??={};const p=s.protection||{};
 const e=new EmbedBuilder().setColor(0x2f7bff).setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[];
 if(page==='bienvenue'){
  e.setTitle('👋 Bienvenue & rôles').setDescription([
   `**Salon de bienvenue** : ${ch(c.welcome)}${warn(canSend(guild,c.welcome))}`,
   `**Message** : ${(c.welcomeText||'Bienvenue {user} sur **{server}** !').slice(0,300)}`,
   `**Salon de départ** : ${ch(c.goodbye)}${warn(canSend(guild,c.goodbye))}`,
   `**Message** : ${(c.goodbyeText||'{user} a quitté le serveur.').slice(0,300)}`,
   `**Rôle donné à l’arrivée** : ${rl(c.autoRole)}${warn(roleOk(guild,c.autoRole))}`,
   `**Message privé aux nouveaux** : ${welcomeDmActive(s)?'🟢 actif':'🔴 désactivé'} (bouton 📨 ci-dessous)`,
   '','Variables : `{user}` (le membre) et `{server}` (le nom du serveur).','Pour retirer un salon ou un rôle, ouvre le menu et désélectionne-le.'].join('\n'));
  rows.push(chSelect('welcome','Salon de bienvenue',TEXT,c.welcome),chSelect('goodbye','Salon de départ',TEXT,c.goodbye),roleSelect('autoRole','Rôle donné automatiquement à l’arrivée',c.autoRole),
   new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ngcfg:modal:welcome').setEmoji('✏️').setLabel('Message de bienvenue').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ngcfg:modal:goodbye').setEmoji('✏️').setLabel('Message de départ').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ngcfg:preview').setEmoji('👀').setLabel('Aperçu').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngwdm:open').setEmoji('📨').setLabel(`Message privé ${welcomeDmActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary)));
 }
 else if(page==='moderation'){
  const audit=has(guild,P.ViewAuditLog);
  e.setTitle('🛡️ Modération & sécurité').setDescription([
   `**Salon des journaux** : ${ch(c.logs)}${warn(canSend(guild,c.logs))}`,
   `${on(c.antispam)} Anti-spam · ${on(c.antiraid)} Alerte anti-raid (${s.security?.threshold||8} arrivées/30 s)`,
   `${on(c.autoModEnabled)} AutoMod : liens et ${(c.autoModWords||[]).length} mot(s) interdit(s)`,
   `${on(p.antinuke?.on)} Anti-nuke : seuil ${p.antinuke?.threshold||3} actions en 60 s${p.antinuke?.on&&!audit?' ⚠️ il manque la permission **Voir les logs du serveur**':''}`,
   `${on(p.raidAuto?.on)} Raid auto : verrouillage si ${p.raidAuto?.joins||8} arrivées en ${p.raidAuto?.seconds||15} s`,
   `${on(p.blockInvites)} Invitations Discord bloquées (staff autorisé)`,
   `${on(phishingActive(s))} Anti-phishing : liens d’arnaque supprimés (bouton 🎣 ci-dessous)`,
   `${on(ghostActive(s))} Mentions fantômes : mention puis message supprimé, signalée (bouton 👻 ci-dessous)`,
   `${on(capsActive(s))} AutoMod+ : messages en MAJUSCULES et trop d’émojis (bouton 🔠 ci-dessous)`,
   `Mentions max : ${p.maxMentions||'illimité'} · Comptes récents : ${p.minAccountDays?`< ${p.minAccountDays} j (${p.newAccountAction||'alerte'})`:'désactivé'}`,
   '','Mots interdits : `/automod mot` · Exemptions anti-nuke : `/protection antinuke`'].join('\n'));
  rows.push(chSelect('logs','Salon des journaux de modération',TEXT,c.logs),
   new ActionRowBuilder().addComponents(['antispam','antiraid','automod','antinuke','raidauto'].map(k=>tg(s,k))),
   new ActionRowBuilder().addComponents(tg(s,'invites'),new ButtonBuilder().setCustomId('ngcfg:modal:mod').setEmoji('🔢').setLabel('Seuils et limites').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('ngcfg:page:sanctions').setEmoji('⚖️').setLabel(`Sanctions auto ${getToggle(s,'autosanctions')?'🟢':'🔴'}`).setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('ngphish:open').setEmoji('🎣').setLabel(`Anti-phishing ${phishingActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('ngghost:open').setEmoji('👻').setLabel(`Mentions fantômes ${ghostActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary)),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcaps:open').setEmoji('🔠').setLabel(`AutoMod+ : majuscules et émojis ${capsActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary)));
 }
 else if(page==='tickets'){
  const days=Object.keys(c.ticketHours||{}).length;
  e.setTitle('🎫 Tickets').setDescription([
   `**Rôle du staff** : ${rl(c.staffRole)}`,
   `**Catégorie des tickets** : ${ch(c.ticketCategory)}${warn(has(guild,P.ManageChannels))}`,
   `**Journaux des tickets** : ${ch(c.ticketLogs)}${c.ticketLogs?warn(canSend(guild,c.ticketLogs)):' (sinon le salon des journaux)'}`,
   `**Tickets ouverts par membre** : ${c.ticketLimit||1}`,
   `${on(!c.weeklyReportOff)} Rapport du support chaque lundi`,
   `**Rôle d’escalade** : ${rl(c.ticketEscalationRole)} · **Horaires** : ${days?'définis':'non définis'}`,
   '','Questions, horaires, escalade et panneau : `/ticketpanel`'].join('\n'));
  rows.push(roleSelect('staffRole','Rôle du staff (voit et gère les tickets)',c.staffRole),
   chSelect('ticketCategory','Catégorie où créer les tickets',[ChannelType.GuildCategory],c.ticketCategory),
   chSelect('ticketLogs','Salon des journaux de tickets',TEXT,c.ticketLogs),
   new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ngcfg:limit:-1').setLabel('−').setStyle(ButtonStyle.Secondary).setDisabled((c.ticketLimit||1)<=1),
    new ButtonBuilder().setCustomId('ngcfg:limitinfo').setLabel(`${c.ticketLimit||1} ticket(s) max par membre`).setStyle(ButtonStyle.Secondary).setDisabled(true),
    new ButtonBuilder().setCustomId('ngcfg:limit:1').setLabel('+').setStyle(ButtonStyle.Secondary).setDisabled((c.ticketLimit||1)>=limitFor('tickets',guild?.id)),
    tg(s,'weekly'),
    new ButtonBuilder().setCustomId('ngcfg:page:tickets2').setEmoji('➕').setLabel('Plus d’options').setStyle(ButtonStyle.Primary)));
 }
 else if(page==='kit'&&kitAllowed(guild?.id)){
  let plan=null;try{plan=guild?.roles?.cache?planKit(guild):null;}catch{}
  const k=s.config.studioKit;
  e.setTitle('🏗️ Kit studio Roblox').setDescription([
   'Complète le serveur d’un studio Roblox **avec peu de salons** : bouton d’acceptation du règlement, rôles **Règlement accepté** et **Joueur·euse**, signature de la charte par les développeurs, support par tickets prêt à l’emploi, espace staff et journaux, salons tâches / bugs / ressources.',
   '**Rien n’est supprimé** : les permissions existantes sont seulement complétées, et une sauvegarde est faite avant.',
   k?.at?`\n✅ Déjà installé le <t:${Math.floor(k.at/1000)}:f> — tu peux le relancer pour compléter ce qui manque.`:'','',
   plan?planKitText(plan):'Aperçu indisponible.'].join('\n').slice(0,4000));
  rows.push(new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('ngcfg:kitapply').setEmoji('🏗️').setLabel(k?.at?'Compléter le serveur':'Installer le kit').setStyle(ButtonStyle.Success).setDisabled(!plan),
   new ButtonBuilder().setCustomId('ngcfg:page:kit').setEmoji('🔄').setLabel('Actualiser l’aperçu').setStyle(ButtonStyle.Secondary)));
 }
 else if(page==='roles'){
  let plan=null;try{plan=guild?.roles?.cache?planFromGuild(guild):null;}catch{}
  e.setTitle('🧩 Organiser les rôles de l’équipe').setDescription([
   'NexGuard range les rôles dans un ordre logique : **Fondateurs → Gérants → Développeurs → Spécialités** (builder, design, son, scénario, tests…), et les **affiche séparément** dans la liste des membres.',
   'Les autres rôles gardent leur ordre, en dessous. Une **sauvegarde** est faite avant (restauration avec `/structure`).','',
   plan?planText(plan):'Aperçu indisponible.',
   has(guild,P.ManageRoles)?'':'\n⚠️ NexGuard a besoin de la permission **Gérer les rôles**, et son rôle doit être tout en haut.'].join('\n').slice(0,4000));
  rows.push(new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('ngcfg:rolesapply').setEmoji('✅').setLabel('Organiser maintenant').setStyle(ButtonStyle.Success).setDisabled(!plan||(!plan.moves.length&&!plan.hoist.length)),
   new ButtonBuilder().setCustomId('ngcfg:page:roles').setEmoji('🔄').setLabel('Actualiser l’aperçu').setStyle(ButtonStyle.Secondary)));
 }
 else if(page==='compteurs'){
  const cs=s.config.counters||{};
  e.setTitle('📊 Salons compteurs').setDescription([
   'Des salons vocaux verrouillés affichent tes statistiques en direct, en haut du serveur (catégorie « 📊 Statistiques »).','',
   ...Object.entries(COUNTERS).map(([k,v])=>`${cs[k]?.channel?'🟢':'⚪'} ${v.emoji} **${v.label}** ${cs[k]?.channel?`→ <#${cs[k].channel}> (${cs[k].last??'…'})`:'— non affiché'}`),
   '','Clique sur un compteur pour l’ajouter ou le retirer.',
   'Discord limite les renommages : les nombres se mettent à jour toutes les **10 minutes**.',
   `${has(guild,P.ManageChannels)?'':'⚠️ NexGuard a besoin de la permission **Gérer les salons**.'}`].join('\n'));
  rows.push(new ActionRowBuilder().addComponents(Object.entries(COUNTERS).map(([k,v])=>new ButtonBuilder().setCustomId(`ngcfg:counter:${k}`).setEmoji(v.emoji).setLabel(v.label).setStyle(cs[k]?.channel?ButtonStyle.Success:ButtonStyle.Secondary))),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcfg:counterrefresh').setEmoji('🔄').setLabel('Actualiser maintenant').setStyle(ButtonStyle.Primary).setDisabled(!activeCounters(s).length)));
 }
 else if(page==='sanctions'){
  const a=sanctionSettings(s);
  e.setTitle('⚖️ Sanctions automatiques').setDescription([
   `${on(a.on)} **${a.on?'Activées':'Désactivées'}** : quand un membre atteint un palier d’avertissements, NexGuard le sanctionne tout seul.`,
   '',...a.steps.map(st=>`• ${stepText(st)}`),
   '',`Les avertissements comptent pendant **${a.expiryDays?`${a.expiryDays} jours`:'toujours'}**.`,
   'Le membre est prévenu en privé, la sanction est notée dans les cas et le salon des journaux.',
   'Le propriétaire, les administrateurs et le rôle du staff ne sont jamais sanctionnés automatiquement.',
   'Compte : `/warn`, AutoMod et les avertissements donnés dans les tickets.'].join('\n'));
  rows.push(new ActionRowBuilder().addComponents(tg(s,'autosanctions'),
   new ButtonBuilder().setCustomId('ngcfg:modal:sanctions').setEmoji('✏️').setLabel('Modifier les paliers').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId('ngcfg:page:moderation:back').setEmoji('⬅️').setLabel('Retour').setStyle(ButtonStyle.Secondary)));
 }
 else if(page==='tickets2'){
  const faq=s.ticketFaq||[];const faqMax=limitFor('faq',guild?.id);
  e.setTitle('🎫 Tickets — plus d’options').setDescription([
   `${on(c.ticketPingStaff!==false)} Mentionner le rôle du staff à chaque nouveau ticket (toujours fait pour les tickets urgents)`,
   `${on(c.ticketDmTranscript!==false)} Envoyer au membre une copie de la conversation quand son ticket est supprimé`,
   `${on(!c.ticketFaqOff)} FAQ automatique : NexGuard propose une réponse quand la demande contient tes mots-clés`,
   `${on(c.ticketStaffAnonymous!==false)} Nom officiel : les réponses rapides et messages du staff s’affichent au nom de « NexGuard Officiel » (pseudo caché)`,
   '',`**Réponses FAQ** (${faq.length}/${faqMax}) :`,
   ...(faq.length?faq.map(x=>`• **${x.title}** — ${x.keys.slice(0,5).join(', ')} · proposée ${x.used||0} fois, utile ${x.solved||0} fois`):['Aucune pour l’instant. Ajoute la première avec le bouton ➕.'])].join('\n').slice(0,4000));
  rows.push(new ActionRowBuilder().addComponents(['ping','dmtranscript','faq','anon'].map(k=>tg(s,k))),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcfg:modal:faq').setEmoji('➕').setLabel('Ajouter une réponse FAQ').setStyle(ButtonStyle.Primary).setDisabled(faq.length>=faqMax),
    new ButtonBuilder().setCustomId('ngcfg:page:tickets:back').setEmoji('⬅️').setLabel('Retour aux tickets').setStyle(ButtonStyle.Secondary)));
  if(faq.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('ngcfg:faqdel').setPlaceholder('🗑️ Supprimer une réponse FAQ…').addOptions(faq.slice(0,25).map(x=>({label:x.title.slice(0,100),value:x.id,description:x.keys.join(', ').slice(0,100)})))));
 }
 else if(page==='economie'){
  e.setTitle('🪙 Économie & jeux').setDescription([
   `${on(getToggle(s,'economie'))} Économie (pièces, boutique, quêtes)`,
   `${on(getToggle(s,'casino'))} Casino${getToggle(s,'economie')?'':' (coupé avec l’économie)'} · mise max : ${c.casinoMaxBet?c.casinoMaxBet.toLocaleString('fr-FR'):'illimitée'}`,
   `${on(getToggle(s,'jeux'))} Jeux · ${on(getToggle(s,'fun'))} Fun · ${on(getToggle(s,'niveaux'))} Niveaux`,
   '',casinoStatsLine(s),
   '','Un module coupé désactive ses commandes sur ce serveur uniquement. Les pièces et l’XP des membres sont conservés.'].join('\n'));
  rows.push(new ActionRowBuilder().addComponents(['economie','casino','jeux','fun','niveaux'].map(k=>tg(s,k))),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcfg:modal:casino').setEmoji('🎰').setLabel('Mise maximale au casino').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ngbank:cfg:open').setEmoji('🏦').setLabel('Banque et métiers').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ngxp:open').setEmoji('⭐').setLabel('Niveaux+ (vocal, paliers)').setStyle(ButtonStyle.Primary)));
 }
 else {
  page='accueil';
  const count=keys=>`${keys.filter(k=>getToggle(s,k)).length}/${keys.length} actifs`;
  e.setTitle(`⚙️ Réglages du serveur${isExclusive(guild?.id)?' • 💎 '+roleOf(guild.id):''}`).setDescription(`Choisis une catégorie. Tout se règle avec des boutons et des menus, et ne concerne que **ce serveur**.${isExclusive(guild?.id)?'\n💎 Ce serveur a des **fonctions exclusives** NexGuard : `/exclusif statut`.':''}`)
   .addFields(
    {name:'👋 Bienvenue & rôles',value:`Bienvenue : ${ch(c.welcome)}\nDépart : ${ch(c.goodbye)}\nRôle auto : ${rl(c.autoRole)}`,inline:true},
    {name:'🛡️ Modération & sécurité',value:`Journaux : ${ch(c.logs)}\nProtections : ${count(['antispam','antiraid','automod','antinuke','raidauto','invites'])}`,inline:true},
    {name:'\u200b',value:'\u200b',inline:false},
    {name:'🎫 Tickets',value:`Staff : ${rl(c.staffRole)}\nCatégorie : ${ch(c.ticketCategory)}\nLimite : ${c.ticketLimit||1} par membre`,inline:true},
    {name:'🪙 Économie & jeux',value:`Modules : ${count(['economie','casino','jeux','fun','niveaux'])}`,inline:true});
  rows.push(new ActionRowBuilder().addComponents(['bienvenue','moderation','tickets','economie'].map(k=>
   new ButtonBuilder().setCustomId(`ngcfg:page:${k}`).setEmoji(PAGES[k].emoji).setLabel(PAGES[k].label).setStyle(ButtonStyle.Primary))),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngcfg:page:compteurs').setEmoji('📊').setLabel(`Salons compteurs (${activeCounters(s).length})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngcfg:page:roles').setEmoji('🧩').setLabel('Organiser les rôles').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngsched:open').setEmoji('⏰').setLabel(`Messages programmés (${scheduledList(s).length})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngstar:open').setEmoji('⭐').setLabel(`Starboard ${s.starboard?.enabled?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
    ...(kitAllowed(guild?.id)?[new ButtonBuilder().setCustomId('ngcfg:page:kit').setEmoji('🏗️').setLabel('Kit studio Roblox').setStyle(ButtonStyle.Secondary)]:[])),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngapp:open').setEmoji('📋').setLabel(`Candidatures staff ${s.applications?.enabled?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngevt:open').setEmoji('📅').setLabel(`Événements (${upcomingEvents({list:Array.isArray(s.eventsPlus?.list)?s.eventsPlus.list:[]}).length})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngtrole:open').setEmoji('⏳').setLabel(`Rôles temporaires (${activeTempRoles({list:Array.isArray(s.tempRoles?.list)?s.tempRoles.list:[]}).length})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngidea:open').setEmoji('💡').setLabel(`Suggestions+ ${suggestionsActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngar:open').setEmoji('🤖').setLabel(`Réponses auto ${autoRepliesActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary)),
   new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngpin:open').setEmoji('📌').setLabel(`Messages épinglés (${stickyCount(s)})`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngvoc:open').setEmoji('🎙️').setLabel(`Vocaux temporaires ${tempVoiceActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngcnt:open').setEmoji('🔢').setLabel(`Jeu du compteur ${countingActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ngcol:open').setEmoji('🎨').setLabel(`Rôles de couleur ${colorRolesActive(s)?'🟢':'🔴'}`).setStyle(ButtonStyle.Secondary)));
  return {content:notice||null,embeds:[e],components:rows};
 }
 rows.push(nav(page));
 return {content:notice||null,embeds:[e],components:rows};
}

// ---------- Fenêtres (modals) ----------
function input(id,label,value,{style=TextInputStyle.Short,max=4,placeholder}={}){
 const t=new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(false).setMaxLength(max);
 if(value!==undefined&&value!==null&&String(value)!=='')t.setValue(String(value).slice(0,max));
 if(placeholder)t.setPlaceholder(placeholder);
 return new ActionRowBuilder().addComponents(t);
}
export function modalFor(name,s){
 const c=s.config||{},p=s.protection||{};
 if(name==='welcome'||name==='goodbye'){
  const key=name==='welcome'?'welcomeText':'goodbyeText';
  return new ModalBuilder().setCustomId(`ngcfg:submit:${name}`).setTitle(name==='welcome'?'Message de bienvenue':'Message de départ')
   .addComponents(input('text','Texte ({user} et {server} possibles)',c[key]||'',{style:TextInputStyle.Paragraph,max:1000,placeholder:name==='welcome'?'Bienvenue {user} sur **{server}** !':'{user} a quitté le serveur.'}));
 }
 if(name==='mod')return new ModalBuilder().setCustomId('ngcfg:submit:mod').setTitle('Seuils et limites')
  .addComponents(
   input('mentions','Mentions max par message (0 = illimité)',p.maxMentions||0,{max:2}),
   input('jours','Âge min. du compte en jours (0 = off)',p.minAccountDays||0,{max:3}),
   input('seuil','Seuil anti-nuke en 60 s (2 à 20)',p.antinuke?.threshold||3,{max:2}),
   input('arrivees','Raid auto : nombre d’arrivées (3 à 50)',p.raidAuto?.joins||8,{max:2}),
   input('secondes','Raid auto : en combien de secondes (5-120)',p.raidAuto?.seconds||15,{max:3}));
 if(name==='sanctions'){const a=sanctionSettings(s);return new ModalBuilder().setCustomId('ngcfg:submit:sanctions').setTitle('Paliers des sanctions')
  .addComponents(
   input('p1','Palier 1 (ex. : 3 exclusion 1h)',stepInput(a.steps[0]),{max:40}),
   input('p2','Palier 2 (ex. : 5 exclusion 1j)',stepInput(a.steps[1]),{max:40}),
   input('p3','Palier 3 (ex. : 7 expulsion)',stepInput(a.steps[2]),{max:40}),
   input('p4','Palier 4 (ex. : 10 ban) — facultatif',stepInput(a.steps[3]),{max:40}),
   input('exp','Avertissements valables (jours, 0=toujours)',a.expiryDays,{max:3}));}
 if(name==='faq')return new ModalBuilder().setCustomId('ngcfg:submit:faq').setTitle('Nouvelle réponse FAQ')
  .addComponents(
   input('keys','Mots-clés séparés par des virgules','',{max:300,placeholder:'remboursement, rembourser, paiement'}),
   input('title','Titre de la réponse','',{max:80,placeholder:'Comment obtenir un remboursement ?'}),
   input('answer','Réponse proposée au membre','',{style:TextInputStyle.Paragraph,max:1500}));
 if(name==='casino')return new ModalBuilder().setCustomId('ngcfg:submit:casino').setTitle('Casino')
  .addComponents(input('max','Mise maximale (0 = illimitée)',c.casinoMaxBet||0,{max:7}));
 return null;
}

async function logChange(guild,s,user,text){
 const id=s.config?.logs;if(!id)return;
 const c=await guild.channels.fetch(id).catch(()=>null);
 await c?.send?.({content:`⚙️ ${user} a modifié les réglages : ${text}`,allowedMentions:{parse:[]}}).catch(()=>{});
}
async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}

/** Point d'entrée : /config panneau et tous les composants ngcfg:. */
export async function handleServerSettings(i){
 const isCmd=i.isChatInputCommand?.()&&i.commandName==='config'&&i.options.getSubcommand(false)==='panneau';
 const id=i.customId;
 if(!isCmd&&!isCfgId(id))return false;
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour modifier les réglages.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};
 if(isCmd){const v=view(i.guild,s,'accueil');delete v.content;await i.reply({...v,...E});return true;}
 const [,kind,a]=id.split(':');
 if(kind==='page'){await show(i,view(i.guild,s,a));return true;}
 if(kind==='ch'&&CHANNEL_KEYS[a]){
  const v=i.values?.[0]||null;
  if(v)s.config[a]=v;else delete s.config[a];save();
  const warning=v&&a!=='ticketCategory'&&!canSend(i.guild,v)?` ⚠️ NexGuard ne peut pas écrire dans <#${v}> : vérifie ses permissions.`:'';
  await logChange(i.guild,s,i.user,`${LABELS[a]} → ${v?`<#${v}>`:'aucun'}`);
  await show(i,view(i.guild,s,CHANNEL_KEYS[a],`✅ ${LABELS[a][0].toUpperCase()+LABELS[a].slice(1)} : ${v?`<#${v}>`:'retiré'}.${warning}`));return true;
 }
 if(kind==='role'&&ROLE_KEYS[a]){
  const r=i.roles?.first?.()||null;const v=i.values?.[0]||null;
  if(r?.managed||v===i.guildId){await show(i,view(i.guild,s,ROLE_KEYS[a],'⛔ Ce rôle est géré par Discord ou un bot : choisis un autre rôle.'));return true;}
  if(a==='autoRole'&&v&&r&&!roleOk(i.guild,v)){await show(i,view(i.guild,s,'bienvenue',`⛔ NexGuard ne peut pas donner <@&${v}> : place le rôle de NexGuard au-dessus et donne-lui « Gérer les rôles ».`));return true;}
  if(a==='autoRole'&&v&&r?.permissions?.has?.(P.Administrator)){await show(i,view(i.guild,s,'bienvenue','⛔ Par sécurité, un rôle administrateur ne peut pas être donné automatiquement.'));return true;}
  if(v)s.config[a]=v;else delete s.config[a];save();
  await logChange(i.guild,s,i.user,`${LABELS[a]} → ${v?`<@&${v}>`:'aucun'}`);
  await show(i,view(i.guild,s,ROLE_KEYS[a],`✅ ${LABELS[a][0].toUpperCase()+LABELS[a].slice(1)} : ${v?`<@&${v}>`:'retiré'}.`));return true;
 }
 if(kind==='tg'&&TOGGLES[a]){
  const next=flipToggle(s,a);save();
  let extra='';
  if(a==='antinuke'&&next&&!has(i.guild,P.ViewAuditLog))extra=' ⚠️ Donne à NexGuard la permission **Voir les logs du serveur**, sinon l’anti-nuke ne voit rien.';
  if(a==='automod'&&next&&!(s.config.autoModWords||[]).length)extra=' Les liens sont filtrés ; ajoute des mots avec `/automod mot`.';
  await logChange(i.guild,s,i.user,`${TOGGLES[a].label} ${next?'activé':'désactivé'}`);
  await show(i,view(i.guild,s,TOGGLES[a].page,`${next?'🟢':'🔴'} ${TOGGLES[a].label} : ${next?'activé':'désactivé'}.${extra}`));return true;
 }
 if(kind==='limit'){
  const n=setTicketLimit(s,a==='1'?1:-1,limitFor('tickets',i.guildId));save();
  await logChange(i.guild,s,i.user,`limite de tickets → ${n}`);
  await show(i,view(i.guild,s,'tickets',`✅ Chaque membre peut avoir ${n} ticket(s) ouvert(s) en même temps.`));return true;
 }
 if(kind==='counter'&&COUNTERS[a]){
  await i.deferUpdate();
  const on=!!s.config.counters?.[a]?.channel;
  const r=on?await removeCounter(i.guild,s,a).catch(e=>({ok:false,error:e.message})):await createCounter(i.guild,s,a).catch(e=>({ok:false,error:e.message}));
  if(r.ok)await logChange(i.guild,s,i.user,`compteur ${COUNTERS[a].label} ${on?'retiré':'ajouté'}`);
  await i.editReply(view(i.guild,s,'compteurs',r.ok?(on?`🗑️ Compteur ${COUNTERS[a].label} retiré.`:`✅ Compteur ${COUNTERS[a].label} ajouté : <#${r.channel}>.`):`⛔ ${String(r.error).slice(0,300)}`));return true;
 }
 if(kind==='kitapply'){
  await i.deferUpdate();
  const r=await applyKit(i.guild).catch(e=>({ok:false,error:e.message}));
  if(r.ok)await logChange(i.guild,s,i.user,'kit studio Roblox installé');
  const msg=r.error?`⛔ ${r.error}`:`✅ Kit installé : ${r.done.join(', ')}.${r.errors?.length?`\n⚠️ ${r.errors.slice(0,4).join('\n⚠️ ')}`:''}`.slice(0,1900);
  await i.editReply(view(i.guild,getGuild(i.guildId),'kit',msg));return true;
 }
 if(kind==='rolesapply'){
  await i.deferUpdate();
  const r=await applyRoles(i.guild,s).catch(e=>({ok:false,error:e.message}));
  if(r.ok&&(r.moved||r.hoisted))await logChange(i.guild,s,i.user,`rôles organisés (${r.moved} déplacé(s), ${r.hoisted} affiché(s) séparément)`);
  const msg=r.error?`⛔ ${r.error}`:`✅ Rôles organisés : ${r.moved} déplacé(s), ${r.hoisted} affiché(s) séparément.${r.errors?.length?`\n⚠️ ${r.errors.slice(0,3).join(' ; ').slice(0,500)}`:''}`;
  await i.editReply(view(i.guild,s,'roles',msg));return true;
 }
 if(kind==='counterrefresh'){
  await i.deferUpdate();const n=await updateCounters(i.guild,{force:true}).catch(()=>0);
  await i.editReply(view(i.guild,s,'compteurs',n?`🔄 ${n} compteur(s) mis à jour.`:'🔄 Compteurs déjà à jour (Discord autorise un renommage toutes les 5 minutes par salon).'));return true;
 }
 if(kind==='faqdel'){
  const v=i.values?.[0];const e=(s.ticketFaq||[]).find(x=>x.id===v);const ok=removeFaq(s,v);save();
  if(ok)await logChange(i.guild,s,i.user,`réponse FAQ supprimée : ${e?.title}`);
  await show(i,view(i.guild,s,'tickets2',ok?`🗑️ Réponse « ${e?.title} » supprimée.`:'Cette réponse n’existe plus.'));return true;
 }
 if(kind==='preview'){
  const c=s.config;
  const w=render(c.welcomeText||'Bienvenue {user} sur **{server}** !',i.guild.name,i.user.id);
  const g=(c.goodbyeText||'{user} a quitté le serveur.').replaceAll('{user}',i.user.username).replaceAll('{server}',i.guild.name);
  await i.reply({content:`👀 **Aperçu** (rien n’a été publié)\n\n**Arrivée** ${c.welcome?`dans <#${c.welcome}>`:'(aucun salon choisi)'} :\n${w}\n\n**Départ** ${c.goodbye?`dans <#${c.goodbye}>`:'(aucun salon choisi)'} :\n${g}`.slice(0,2000),...E});return true;
 }
 if(kind==='modal'){const m=modalFor(a,s);if(m){await i.showModal(m);return true;}}
 if(kind==='submit'){
  const f=k=>{try{return i.fields.getTextInputValue(k);}catch{return '';}};
  if(a==='welcome'||a==='goodbye'){
   const key=a==='welcome'?'welcomeText':'goodbyeText';const t=f('text').trim();
   if(t)s.config[key]=t.slice(0,1000);else delete s.config[key];save();
   await logChange(i.guild,s,i.user,`message ${a==='welcome'?'de bienvenue':'de départ'} modifié`);
   await show(i,view(i.guild,s,'bienvenue',t?'✅ Message enregistré. Utilise **Aperçu** pour le voir.':'✅ Message par défaut rétabli.'));return true;
  }
  if(a==='mod'){
   const changes=applyModNumbers(s,{mentions:f('mentions'),jours:f('jours'),seuil:f('seuil'),arrivees:f('arrivees'),secondes:f('secondes')});save();
   if(changes.length)await logChange(i.guild,s,i.user,changes.join(', '));
   await show(i,view(i.guild,s,'moderation',changes.length?'✅ Seuils enregistrés.':'Aucun nombre valide : rien n’a changé.'));return true;
  }
  if(a==='sanctions'){
   const {steps,errors}=buildSteps(['p1','p2','p3','p4'].map(f));
   if(errors.length){await show(i,view(i.guild,s,'sanctions',`⛔ Rien n’a changé :\n${errors.slice(0,4).join('\n')}`));return true;}
   if(!steps.length){await show(i,view(i.guild,s,'sanctions','⛔ Il faut au moins un palier.'));return true;}
   const cfg=s.config.autoSanctions??={};cfg.steps=steps;const d=clampInt(f('exp'),0,365);if(d!==null)cfg.expiryDays=d;save();
   await logChange(i.guild,s,i.user,`paliers des sanctions automatiques : ${steps.map(stepText).join(' ; ')}`);
   await show(i,view(i.guild,s,'sanctions',`✅ Paliers enregistrés.${cfg.on?'':' Pense à activer les sanctions automatiques.'}`));return true;
  }
  if(a==='faq'){
   const r=addFaq(s,{keys:f('keys'),title:f('title'),answer:f('answer')},limitFor('faq',i.guildId));if(r.ok)save();
   if(r.ok)await logChange(i.guild,s,i.user,`réponse FAQ ajoutée : ${f('title').trim().slice(0,80)}`);
   await show(i,view(i.guild,s,'tickets2',r.ok?'✅ Réponse FAQ ajoutée. Elle sera proposée dans les nouveaux tickets qui contiennent ces mots-clés.':`⛔ ${r.error}`));return true;
  }
  if(a==='casino'){
   const n=clampInt(f('max'),0,1000000);
   if(n===null){await show(i,view(i.guild,s,'economie','Nombre invalide : rien n’a changé.'));return true;}
   if(n)s.config.casinoMaxBet=n;else delete s.config.casinoMaxBet;save();
   await logChange(i.guild,s,i.user,`mise max du casino → ${n||'illimitée'}`);
   await show(i,view(i.guild,s,'economie',n?`✅ Mise maximale au casino : ${n.toLocaleString('fr-FR')} pièces.`:'✅ Mise au casino illimitée.'));return true;
  }
 }
 await show(i,view(i.guild,s,'accueil'));return true;
}
