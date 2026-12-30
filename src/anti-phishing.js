// V50 — Anti-phishing : les liens d'arnaque (faux Nitro, faux Steam, faux Roblox…) sont supprimés tout de suite.
// Réglage dans /config panneau → « Modération & sécurité » → « Anti-phishing ». Identifiants des composants : ngphish:
// - détection sans internet : imitations des sites officiels (dlscord, disc0rd, steamcommunlty, lettres cyrilliques…),
//   nom de marque + appât (discord-nitro.gift, steam-gift.com, roblox-free-robux…), message type « Nitro gratuit » + lien,
//   sites ajoutés par le staff ; les vrais sites (discord.com, discord.gift, steampowered.com, roblox.com…) ne sont jamais bloqués ;
// - fonctionne même si l'AutoMod est désactivé, et vérifie aussi les messages modifiés ;
// - tout le monde est vérifié (un compte du staff piraté envoie les mêmes liens), sauf les bots ;
// - message supprimé, membre prévenu en privé, sanction au choix (aucune, avertissement, exclusion temporaire 10 min / 1 h / 1 j),
//   une seule sanction et un seul message privé par membre et par minute (un compte piraté qui inonde tous les salons) ;
// - liens « désamorcés » dans les journaux (discord-nitro[.]gift) pour que personne ne clique dessus ;
// - liste des sites bloqués / autorisés par le staff, « Tester un lien » sans rien supprimer, statistiques.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {domainToUnicode} from 'node:url';
import {getGuild,save} from './store.js';

export const PREFIX='ngphish:';
export const MAX_DOMAINS=50;      // sites bloqués par le staff
export const MAX_SAFE=25;         // sites autorisés par le staff
export const MAX_RECENT=5;        // dernières détections affichées
export const USER_WINDOW=60*1000; // une seule sanction / message privé par membre et par minute
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const NO_MENTIONS={parse:[]};
export const isPhishingId=id=>typeof id==='string'&&id.startsWith(PREFIX);

export const SANCTIONS={
 none:{label:'Aucune (suppression seule)',ms:0},
 warn:{label:'Avertissement',ms:0},
 to10m:{label:'Exclusion 10 min',ms:10*60*1000},
 to1h:{label:'Exclusion 1 h',ms:60*60*1000},
 to1d:{label:'Exclusion 1 jour',ms:24*60*60*1000},
};
const ORDER=Object.keys(SANCTIONS);

// ---------- Sites officiels : jamais bloqués (le site et ses sous-domaines) ----------
export const OFFICIAL=[
 'discord.com','discord.gg','discord.gift','discord.new','discord.media','discord.co','discord.dev','discord.store','discord.design',
 'discordapp.com','discordapp.net','discordstatus.com','discordmerch.com','dis.gd',
 'steamcommunity.com','steampowered.com','steamstatic.com','steamgames.com','steam.tv','steamchina.com','valvesoftware.com','steamdeck.com',
 'roblox.com','rbxcdn.com','robloxlabs.com','roblox.qq.com',
 'epicgames.com','unrealengine.com','minecraft.net','mojang.com','xbox.com','microsoft.com','live.com','playstation.com','paypal.com','google.com','youtube.com','youtu.be',
];
// Sites officiels souvent utilisés comme « début » d'une adresse piégée (discord.com.verify-login.ru).
const TRAP=OFFICIAL.filter(d=>/^(discord|dis\.gd|steam|roblox|rbx|epicgames)/.test(d));
// Marques imitées par les arnaques, avec leur nom « squelette » (voir skeleton()).
const BRANDS=['discord','discordapp','discordnitro','steamcommunity','steampowered','roblox','epicgames','paypal'];
const BRAND_NAMES={discord:'Discord',discordapp:'Discord',discordnitro:'Discord Nitro',steamcommunity:'Steam',steampowered:'Steam',roblox:'Roblox',epicgames:'Epic Games',paypal:'PayPal'};
// Mots d'appât qui, collés à une marque dans l'adresse, trahissent une arnaque (discord-nitro.gift, steam-gift…).
const LURES=['nitro','gift','gifts','free','freenitro','airdrop','promo','drop','drops','claim','giveaway','giveaways','robux','freerobux','trade','trades','tradeoffer','gratuit','cadeau','cadeaux','verify','verification','login','auth','oauth','bonus','reward','rewards','event','boost','skins','skin','case','cases','csgo','cs2','offer','premium','qr','captcha','support','security','account','appeal'];
// Appâts cherchés à l'intérieur d'un mot (discordgift, freenitro, steamtrade…).
const INSIDE_LURES=['nitro','gift','free','airdrop','promo','claim','giveaway','robux','trade','gratuit','cadeau','verify','login','oauth','bonus','reward','premium','captcha','appeal'];
// Marques « courtes » : seule leur présence exacte + un appât compte (pas de recherche de faute de frappe).
const SHORT_BRANDS=['steam','nitro'];

// Lettres de remplacement utilisées pour imiter un nom (chiffres, cyrillique, rn → m…).
const HOMO={'0':'o','1':'l','3':'e','4':'a','5':'s','7':'t','8':'b','@':'a','$':'s','i':'l','|':'l','!':'l',
 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'l','ӏ':'l','ѕ':'s','ԁ':'d','ԛ':'q','ԝ':'w','ј':'j','һ':'h','ɡ':'g','ı':'l','ℓ':'l','ο':'o','ν':'v','κ':'k'};
/** Le « squelette » d'un mot : ce à quoi il ressemble à l'œil (disc0rd et dlscord → dlscord, comme discord). */
export function skeleton(w){
 let s=String(w||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 s=[...s].map(ch=>HOMO[ch]??ch).join('');
 return s.replace(/rn/g,'m').replace(/vv/g,'w').replace(/cl/g,'d').replace(/[^a-z]/g,'');
}
/** Distance de Damerau-Levenshtein limitée (lettre en trop, en moins, changée ou deux lettres inversées). */
export function distance(a,b){
 const m=a.length,n=b.length;if(Math.abs(m-n)>2)return 3;
 const d=Array.from({length:m+1},(_,i)=>Array.from({length:n+1},(_,j)=>i===0?j:j===0?i:0));
 for(let i=1;i<=m;i++)for(let j=1;j<=n;j++){
  const cost=a[i-1]===b[j-1]?0:1;
  d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+cost);
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
 }
 return d[m][n];
}

// ---------- Adresses ----------
/** Nettoie un nom de site : minuscules, sans www., sans port, sans point final ; null si invalide. */
export function cleanDomain(raw){
 let h=String(raw||'').trim().toLowerCase();
 h=h.replace(/^[a-z][a-z0-9+.-]*:\/\//,'').replace(/^[^/?#]*@/,'').split(/[/?#\\]/)[0].replace(/:\d+$/,'').replace(/\.+$/,'').replace(/^www\./,'');
 if(!h||h.length>253||!/^[\p{L}\p{N}.-]+$/u.test(h)||!h.includes('.')||h.startsWith('.')||h.includes('..'))return null;
 const labels=h.split('.');const tld=labels.at(-1);
 if(!/^(?:[\p{L}]{2,24}|xn--[a-z0-9-]{2,59})$/u.test(tld))return null;
 if(labels.some(l=>!l||l.length>63||l.startsWith('-')||l.endsWith('-')))return null;
 return h;
}
const inList=(host,list)=>list.some(d=>host===d||host.endsWith('.'+d));
export const isOfficial=host=>inList(host,OFFICIAL);

/** Tous les sites cités dans un message (liens complets, masqués [texte](lien), www.… et adresses nues). */
export function extractDomains(text){
 const t=String(text||'').slice(0,6000);const out=new Set();
 for(const m of t.matchAll(/\b[a-z][a-z0-9+.-]{1,15}:\/\/([^\s<>()"'`]+)/giu)){
  let host=m[1];
  try{host=new URL('http://'+host).hostname;}catch{}
  const d=cleanDomain(host);if(d)out.add(d);
 }
 const bare=t.replace(/\b[a-z][a-z0-9+.-]{1,15}:\/\/[^\s<>()"'`]+/giu,' ');
 for(const m of bare.matchAll(/(?:^|[\s<(\["'`*_~|>])((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}]{2,24})(?=$|[\s/?#:>)\]"'`*_~|,;!])/gu)){
  const d=cleanDomain(m[1]);if(d&&!/^\d+(\.\d+)*$/.test(d))out.add(d);
 }
 return [...out].slice(0,25);
}

/** Version lisible et non cliquable d'un site (discord-nitro[.]gift). */
export const defang=d=>String(d||'').replace(/\./g,'[.]').slice(0,120);

function unicodeOf(host){try{const u=domainToUnicode(host);return u||host;}catch{return host;}}

/**
 * Analyse un site. Renvoie null s'il est sûr, sinon {domain, reason}.
 * blocked / safe : listes du staff (sites bloqués / autorisés).
 */
export function checkDomain(host,{blocked=[],safe=[]}={}){
 const h=cleanDomain(host);if(!h)return null;
 if(inList(h,blocked))return {domain:h,reason:'site bloqué par le staff'};
 if(isOfficial(h)||inList(h,safe))return null;
 const uni=unicodeOf(h);
 // Morceaux du nom (sans l'extension), en version d'origine et en squelette.
 const labels=uni.split('.');const name=labels.slice(0,-1).join('.');
 const parts=name.split(/[.\-_]+/).filter(Boolean);
 const raw=name.replace(/[.\-_]+/g,'');
 const tokens=uni.split(/[.\-_]+/).filter(Boolean).map(x=>x.toLowerCase());
 // Appât à côté de la marque : un morceau de l'adresse est un appât, ou le nom sans la marque en contient un.
 const lured=brand=>tokens.some(t=>t!==brand&&LURES.includes(t))||INSIDE_LURES.some(l=>raw.toLowerCase().replace(brand,'').includes(l));
 // Un site officiel suivi d'autre chose : discord.com.verify-login.ru, steamcommunity.com-trade.ru
 for(const d of TRAP)if(uni.startsWith(d+'.')||uni.startsWith(d+'-')||uni.includes('.'+d+'.')||uni.includes('.'+d+'-'))return {domain:h,reason:`imitation de ${d} (adresse piégée)`};
 for(const brand of BRANDS){
  const name_=BRAND_NAMES[brand];
  // 1) Marque exacte dans l'adresse + appât : discord-nitro.gift, steamcommunity-trade.ru, roblox-free-robux.com
  if(raw.toLowerCase().includes(brand)){
   if(lured(brand))return {domain:h,reason:`imitation de ${name_} (nom de la marque + appât)`};
   continue; // ex. discordbotlist.com, discord.js.org : un vrai site lié à Discord, pas une imitation
  }
  // 2) Imitation à l'œil : disc0rd, dlscord, discorcl, dіscord (cyrillique), steamcommunlty, stearncommunity
  const sk=skeleton(brand);
  for(const piece of [raw,...parts]){
   const ps=skeleton(piece);if(ps.length<4)continue;
   if(ps.includes(sk))return {domain:h,reason:`imitation de ${name_} (lettres remplacées)`};
   if(sk.length>=6){
    for(let len=sk.length-1;len<=sk.length+1;len++)for(let k=0;k+len<=ps.length;k++){
     if(distance(ps.slice(k,k+len),sk)<=1)return {domain:h,reason:`imitation de ${name_} (faute de frappe volontaire)`};
    }
   }
  }
 }
 // 3) Marques courtes (steam, nitro) collées à un appât : steam-gift.com, nitro-drop.xyz, freenitro.ru
 for(const b of SHORT_BRANDS){
  if(parts.some(p=>{p=p.toLowerCase();return p.startsWith(b)||p.endsWith(b);})&&lured(b))
   return {domain:h,reason:`arnaque ${b==='steam'?'Steam':'Nitro'} (nom + appât)`};
 }
 return null;
}

// Messages types des arnaques (avec un lien vers un site non officiel).
const SCAM_TEXT=[
 /(free|gratuit|offert|giveaway|gift|cadeau)[^\n]{0,40}nitro|nitro[^\n]{0,40}(free|gratuit|offert|giveaway|for\s+free|pour\s+tous|3\s*months?|3\s*mois|1\s*month|1\s*mois)/i,
 /steam[^\n]{0,40}(gift|cadeau|\$\s?\d+|\d+\s?\$|\d+\s?€|free|gratuit)/i,
 /(free|gratuit|offert)[^\n]{0,30}robux|robux[^\n]{0,30}(free|gratuit|offert|generator|générateur)/i,
 /(@everyone|@here)[^\n]{0,200}(nitro|steam|airdrop|crypto|giveaway)/i,
];
/** Analyse un message entier. Renvoie null ou {domain, reason}. */
export function checkMessage(content,lists={}){
 const domains=extractDomains(content);if(!domains.length)return null;
 for(const d of domains){const r=checkDomain(d,lists);if(r)return r;}
 const suspicious=domains.filter(d=>!isOfficial(d)&&!inList(d,lists.safe||[]));
 if(suspicious.length&&SCAM_TEXT.some(re=>re.test(String(content).normalize('NFKD'))))
  return {domain:suspicious[0],reason:'message d’arnaque (Nitro / Steam / Robux gratuits) avec un lien'};
 return null;
}

// ---------- Données ----------
const nat=x=>Number.isInteger(x)&&x>=0?x:0;
export function settings(s){
 const v=(s.antiPhishing&&typeof s.antiPhishing==='object'&&!Array.isArray(s.antiPhishing))?s.antiPhishing:(s.antiPhishing={});
 v.on=v.on===true;
 v.sanction=ORDER.includes(v.sanction)?v.sanction:'to1h';
 const list=(x,max)=>[...new Set((Array.isArray(x)?x:[]).map(cleanDomain).filter(Boolean))].slice(0,max);
 v.blocked=list(v.blocked,MAX_DOMAINS).filter(d=>!isOfficial(d));
 v.safe=list(v.safe,MAX_SAFE).filter(d=>!v.blocked.includes(d));
 v.count=nat(v.count);
 v.recent=(Array.isArray(v.recent)?v.recent:[]).filter(r=>r&&typeof r.domain==='string'&&Number.isFinite(r.at)&&/^\d{1,25}$/.test(String(r.user))).slice(0,MAX_RECENT);
 return v;
}
export const isActive=s=>s?.antiPhishing?.on===true;

/** Ajoute des sites à une liste ('blocked' ou 'safe'). Renvoie {added, refused, full}. */
export function addDomains(v,kind,text){
 const max=kind==='blocked'?MAX_DOMAINS:MAX_SAFE;const added=[],refused=[];let full=false;
 for(const part of String(text||'').split(/[\s,;]+/).filter(Boolean).slice(0,20)){
  const d=cleanDomain(part);
  if(!d){refused.push(part.slice(0,60));continue;}
  if(kind==='blocked'&&isOfficial(d)){refused.push(`${d} (site officiel)`);continue;}
  if(v[kind].includes(d))continue;
  if(v[kind].length>=max){full=true;break;}
  v[kind].push(d);added.push(d);
  const other=kind==='blocked'?'safe':'blocked';v[other]=v[other].filter(x=>x!==d);
 }
 return {added,refused,full};
}
export function removeDomains(v,text){
 const removed=[];
 for(const part of String(text||'').split(/[\s,;]+/).filter(Boolean).slice(0,20)){
  const d=cleanDomain(part);if(!d)continue;
  for(const k of ['blocked','safe'])if(v[k].includes(d)){v[k]=v[k].filter(x=>x!==d);removed.push(d);}
 }
 return [...new Set(removed)];
}

// ---------- Action sur un message ----------
const lastHit=new Map();
export const _resetHits=()=>lastHit.clear();
function firstHitThisMinute(guildId,userId,now){
 const k=guildId+':'+userId;const t=lastHit.get(k);
 lastHit.set(k,now);
 if(lastHit.size>10000)for(const [kk,tt] of lastHit)if(now-tt>USER_WINDOW)lastHit.delete(kk);
 return !(Number.isFinite(t)&&now-t<USER_WINDOW);
}
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS}).catch(()=>{});
}

/** Vérifie un message (nouveau ou modifié). Renvoie true si c'était une arnaque (message traité). */
export async function onPhishingMessage(m,now=Date.now()){
 if(!m?.guild||!m.author||m.author.bot||m.webhookId)return false;
 const raw=getGuild(m.guild.id).antiPhishing;if(raw?.on!==true)return false;
 const s=getGuild(m.guild.id);const v=settings(s);
 const text=[m.content,...(m.embeds||[]).flatMap(e=>[e?.url,e?.title,e?.description])].filter(Boolean).join('\n');
 const hit=checkMessage(text,v);if(!hit)return false;
 const deleted=await Promise.resolve().then(()=>m.delete()).then(()=>true,()=>false);
 v.count++;
 v.recent.unshift({domain:hit.domain,user:String(m.author.id),at:now,reason:hit.reason.slice(0,120)});v.recent=v.recent.slice(0,MAX_RECENT);
 const first=firstHitThisMinute(m.guild.id,m.author.id,now);
 let sanction='';
 if(first){
  const kind=v.sanction;
  if(kind==='warn'){
   s.warnings??={};s.warnings[m.author.id]??=[];s.warnings[m.author.id].push({reason:'Anti-phishing : lien d’arnaque',date:now,moderator:'NexGuard'});
   sanction='avertissement';
  } else if(SANCTIONS[kind]?.ms){
   const member=m.member;
   if(member?.moderatable&&typeof member.timeout==='function'){
    const ok=await member.timeout(SANCTIONS[kind].ms,'Anti-phishing NexGuard : lien d’arnaque').then(()=>true,()=>false);
    sanction=ok?SANCTIONS[kind].label.toLowerCase():'exclusion impossible (permission ou rôle trop haut)';
   } else sanction='exclusion impossible (permission ou rôle trop haut)';
  }
 }
 save();
 if(first){
  const dm=[`🎣 **NexGuard — lien d’arnaque supprimé sur ${String(m.guild.name).slice(0,100)}**`,'',
   `Ton message contenait un lien dangereux (${defang(hit.domain)} : ${hit.reason}).`,
   sanction&&!sanction.startsWith('exclusion impossible')?`Sanction : **${sanction}**.`:'',
   '','🔐 Si tu n’as pas envoyé ce lien toi-même, **ton compte est peut-être piraté** : change ton mot de passe Discord, active la double authentification et déconnecte les appareils inconnus (Paramètres → Appareils).',
   'Ne clique jamais sur un lien « Nitro gratuit » ou « cadeau Steam » : ce sont des arnaques pour voler les comptes.'].filter(x=>x!=='').join('\n');
  await Promise.resolve().then(()=>m.author.send({content:dm.slice(0,2000),allowedMentions:NO_MENTIONS})).catch(()=>{});
  await logTo(m.guild,s,[`🎣 **Anti-phishing** : lien d’arnaque de <@${m.author.id}> dans <#${m.channelId}>`,
   `Site : \`${defang(hit.domain)}\` — ${hit.reason}`,
   `Message ${deleted?'supprimé ✅':'**non supprimé** ⚠️ (il manque la permission Gérer les messages dans ce salon)'}${sanction?` · Sanction : ${sanction}`:''}`].join('\n'));
 }
 return true;
}

// ---------- Vues ----------
export function panelView(guild,s,notice=''){
 const v=settings(s);
 const me=guild?.members?.me?.permissions;
 const canDelete=me?.has?.(P.ManageMessages)!==false;
 const canTimeout=me?.has?.(P.ModerateMembers)!==false;
 const timeoutChosen=SANCTIONS[v.sanction].ms>0;
 const lines=[
  'NexGuard supprime tout de suite les **liens d’arnaque** : faux Nitro, faux cadeaux Steam, faux Robux, sites qui imitent Discord pour voler les comptes.','',
  `${v.on?'🟢':'🔴'} **État** : ${v.on?'actif':'désactivé'}${v.on&&!canDelete?' ⚠️ il manque la permission **Gérer les messages**':''}`,
  `⚖️ **Sanction** : ${SANCTIONS[v.sanction].label}${timeoutChosen&&!canTimeout?' ⚠️ il manque la permission **Exclure temporairement des membres**':''}`,
  `🚫 **Sites bloqués par le staff** (${v.blocked.length}/${MAX_DOMAINS}) : ${v.blocked.length?v.blocked.map(d=>`\`${defang(d)}\``).join(', ').slice(0,700):'aucun'}`,
  `✅ **Sites autorisés par le staff** (${v.safe.length}/${MAX_SAFE}) : ${v.safe.length?v.safe.map(d=>`\`${d}\``).join(', ').slice(0,500):'aucun'}`,
  s.config?.logs?`📝 Journaux : <#${s.config.logs}>`:'📝 Journaux : aucun salon (choisis-le dans Modération & sécurité)'];
 const recent=v.recent.length?v.recent.map(r=>`<t:${Math.floor(r.at/1000)}:R> <@${r.user}> — \`${defang(r.domain)}\``).join('\n'):'Aucune pour le moment.';
 const e=new EmbedBuilder().setColor(v.on?0x2ecc71:0x99aab5).setTitle('🎣 Anti-phishing').setDescription(lines.join('\n').slice(0,3800))
  .addFields({name:`Liens d’arnaque bloqués : ${v.count}`,value:recent.slice(0,1024)},
   {name:'Bon à savoir',value:['Les vrais sites (discord.com, discord.gift, steampowered.com, roblox.com…) ne sont **jamais** bloqués.',
    'Tout le monde est vérifié, même le staff : un compte piraté envoie les mêmes liens. Les messages modifiés aussi.',
    'Une seule sanction et un seul message privé par membre et par minute, même s’il inonde tous les salons.',
    'Les liens sont « désamorcés » dans les journaux (exemple[.]com) pour que personne ne clique dessus.'].join('\n')})
  .setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`${PREFIX}sanction`).setEmoji('⚖️').setLabel(`Sanction : ${SANCTIONS[v.sanction].label}`.slice(0,80)).setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`${PREFIX}test`).setEmoji('🧪').setLabel('Tester un lien').setStyle(ButtonStyle.Secondary)),
 new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}block`).setEmoji('🚫').setLabel('Bloquer un site').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`${PREFIX}allow`).setEmoji('✅').setLabel('Autoriser un site').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}remove`).setEmoji('🗑️').setLabel('Retirer un site').setStyle(ButtonStyle.Secondary).setDisabled(!v.blocked.length&&!v.safe.length),
  new ButtonBuilder().setCustomId('ngcfg:page:moderation').setEmoji('⬅️').setLabel('Modération & sécurité').setStyle(ButtonStyle.Secondary))];
 return {content:notice||null,embeds:[e],components:rows};
}
function modal(id,title,label,placeholder,{paragraph=false,max=500}={}){
 const t=new TextInputBuilder().setCustomId('value').setLabel(label.slice(0,45)).setStyle(paragraph?TextInputStyle.Paragraph:TextInputStyle.Short).setRequired(true).setMaxLength(max).setPlaceholder(placeholder.slice(0,100));
 return new ModalBuilder().setCustomId(`${PREFIX}${id}`).setTitle(title.slice(0,45)).addComponents(new ActionRowBuilder().addComponents(t));
}
export const MODALS={
 test:()=>modal('dotest','Tester un lien','Lien ou message à vérifier','https://discord-nitro.gift/abc',{paragraph:true,max:1000}),
 block:()=>modal('doblock','Bloquer des sites','Sites à bloquer (séparés par des espaces)','arnaque-exemple.com autre-site.xyz'),
 allow:()=>modal('doallow','Autoriser des sites','Sites à autoriser (séparés par des espaces)','mon-site.fr'),
 remove:()=>modal('doremove','Retirer des sites','Sites à retirer des listes','arnaque-exemple.com'),
};

// ---------- Discord ----------
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}
const valueOf=i=>{try{return String(i.fields.getTextInputValue('value')??'');}catch{return '';}};

export async function handlePhishing(i){
 const id=i.customId;if(!isPhishingId(id))return false;
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler l’anti-phishing.',...E}).catch(()=>{});return true;}
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 const panel=n=>show(i,panelView(i.guild,s,n));
 const log=t=>logTo(i.guild,s,`🎣 ${i.user} ${t}`);
 if(kind==='open'){await panel();return true;}
 if(kind==='on'){
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} l’anti-phishing.`);
  await panel(v.on?'▶️ Anti-phishing **activé** : les liens d’arnaque seront supprimés tout de suite. Essaie « Tester un lien » pour voir.':'⏸️ Anti-phishing désactivé.');return true;
 }
 if(kind==='sanction'){
  v.sanction=ORDER[(ORDER.indexOf(v.sanction)+1)%ORDER.length];save();
  await log(`a choisi la sanction anti-phishing : ${SANCTIONS[v.sanction].label}.`);
  await panel(`⚖️ Sanction : **${SANCTIONS[v.sanction].label}**.`);return true;
 }
 if(MODALS[kind]){await i.showModal(MODALS[kind]());return true;}
 if(kind==='dotest'){
  const text=valueOf(i).slice(0,1000);const r=checkMessage(text,v);
  const domains=extractDomains(text);
  const msg=r?`🎣 **Arnaque détectée** : \`${defang(r.domain)}\` — ${r.reason}.\n${v.on?'Ce message serait supprimé.':'L’anti-phishing est **désactivé** : active-le pour supprimer ces liens.'}`
   :domains.length?`✅ Aucun lien d’arnaque reconnu (${domains.slice(0,5).map(d=>`\`${defang(d)}\``).join(', ')}).\nUn site douteux qui passe ? Ajoute-le avec « Bloquer un site ».`
   :'ℹ️ Aucun lien trouvé dans ce texte.';
  await i.reply({content:msg.slice(0,2000),...E}).catch(()=>{});return true;
 }
 if(kind==='doblock'||kind==='doallow'){
  const list=kind==='doblock'?'blocked':'safe';const r=addDomains(v,list,valueOf(i));save();
  if(r.added.length)await log(`a ${list==='blocked'?'bloqué':'autorisé'} : ${r.added.map(defang).join(', ')}.`);
  const parts=[r.added.length?`✅ ${list==='blocked'?'Bloqué':'Autorisé'} : ${r.added.map(d=>`\`${defang(d)}\``).join(', ')}`:'Aucun site ajouté.'];
  if(r.refused.length)parts.push(`⛔ Refusé : ${r.refused.slice(0,8).map(x=>`\`${defang(x)}\``).join(', ')}`);
  if(r.full)parts.push(`⚠️ Liste pleine (${list==='blocked'?MAX_DOMAINS:MAX_SAFE} sites maximum).`);
  await panel(parts.join('\n').slice(0,1900));return true;
 }
 if(kind==='doremove'){
  const removed=removeDomains(v,valueOf(i));save();
  if(removed.length)await log(`a retiré des listes anti-phishing : ${removed.map(defang).join(', ')}.`);
  await panel(removed.length?`🗑️ Retiré : ${removed.map(d=>`\`${defang(d)}\``).join(', ')}`.slice(0,1900):'Aucun de ces sites n’était dans les listes.');return true;
 }
 await panel();return true;
}
