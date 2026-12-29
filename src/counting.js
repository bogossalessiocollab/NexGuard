// V46 — Jeu du compteur : les membres comptent à tour de rôle dans un salon (1, 2, 3…).
// Réglage dans /config panneau → « Jeu du compteur ». Identifiants des composants : ngcnt:
// - le message doit commencer par le bon nombre (« 12 », « 12 bravo ! », « 1 000 ») ;
// - un membre ne peut pas compter deux fois de suite (réglable) ;
// - mode « Classique » : une erreur et tout recommence à 1 ; mode « Indulgent » : le mauvais nombre est retiré,
//   le membre est prévenu et la série continue ;
// - record du serveur, paliers tous les 100, classement des meilleurs compteurs (bouton visible par tous) ;
// - un nombre supprimé ou modifié pour piéger les autres : NexGuard rappelle le bon nombre ;
// - option « salon propre » : les messages qui ne sont pas des nombres sont supprimés (sauf ceux du staff) ;
// - l'état est modifié tout de suite, avant tout envoi : deux messages en même temps ne peuvent pas compter deux fois.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngcnt:';
export const MILESTONE=100;
export const MAX_NUMBER=1_000_000_000;
export const NOTICE_LIFE=6000;      // durée d'un rappel du mode indulgent avant suppression (ms)
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const NO_MENTIONS={parse:[]};
export const isCountingId=id=>typeof id==='string'&&id.startsWith(PREFIX);
export const MODES={
 reset:{emoji:'💥',label:'Classique',text:'une erreur et tout recommence à 1'},
 soft:{emoji:'🛟',label:'Indulgent',text:'le mauvais nombre est retiré et la série continue'},
};
const CHANNEL_TYPES=[ChannelType.GuildText,ChannelType.GuildAnnouncement];
const nf=n=>Number(n||0).toLocaleString('fr-FR');

// ---------- Données ----------
const int=(n,def=0)=>Number.isInteger(n)&&n>=0&&n<=MAX_NUMBER?n:def;
const sid=x=>typeof x==='string'&&x?x:null;
export function settings(s){
 const v=(s.counting&&typeof s.counting==='object'&&!Array.isArray(s.counting))?s.counting:(s.counting={});
 v.on=v.on===true;v.channel=sid(v.channel);
 if(!MODES[v.mode])v.mode='reset';
 v.twice=v.twice===true;v.clean=v.clean===true;
 v.current=int(v.current);v.record=Math.max(int(v.record),v.current);
 v.lastUser=sid(v.lastUser);v.lastMsg=sid(v.lastMsg);v.recordBy=sid(v.recordBy);
 v.fails=int(v.fails);v.total=int(v.total);v.runRecord=v.runRecord===true;
 if(!v.users||typeof v.users!=='object'||Array.isArray(v.users))v.users={};
 for(const [k,u] of Object.entries(v.users)){
  if(!u||typeof u!=='object'){delete v.users[k];continue;}
  u.ok=int(u.ok);u.fails=int(u.fails);
 }
 return v;
}
export const isActive=s=>!!(s?.counting?.on&&s.counting.channel);

/** Lit le nombre au début d'un message : « 12 », « 12 bravo », « 12. », « 1 000 », « 1.000 ». Renvoie null sinon. */
export function parseCount(content){
 const t=String(content??'').trim();
 const m=/^(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d{1,10})(?![\p{L}\p{N}_,]|\.[\p{L}\p{N}])/u.exec(t);   // V47 : « 12. » (point final) est accepté, « 1.5 » non
 if(!m)return null;
 const n=Number(m[1].replace(/[ .\u00a0\u202f]/g,''));
 return Number.isSafeInteger(n)&&n>=0&&n<=MAX_NUMBER?n:null;
}

const stat=(v,id)=>v.users[id]??={ok:0,fails:0};

/**
 * Applique un nombre envoyé par un membre (sans rien envoyer à Discord).
 * Renvoie {ok:true, n, record, milestone} ou {ok:false, reason:'wrong'|'twice', expected, broken, ...}.
 */
export function applyCount(v,userId,n,msgId,now=Date.now()){
 const expected=v.current+1;
 const twice=!v.twice&&v.current>0&&v.lastUser===userId;
 if(twice||n!==expected){
  const reason=twice?'twice':'wrong';
  if(v.current===0&&reason==='wrong')return {ok:false,reason,expected,broken:0,start:true};   // personne n'a encore compté
  stat(v,userId).fails++;v.fails++;
  if(v.mode==='soft'){save();return {ok:false,reason,expected,broken:null,soft:true};}
  const broken=v.current,wasRecord=v.runRecord;
  v.current=0;v.lastUser=null;v.lastMsg=null;v.runRecord=false;save();
  return {ok:false,reason,expected,broken,newRecord:wasRecord&&broken===v.record};
 }
 const firstAbove=v.record>0&&!v.runRecord&&n>v.record;
 v.current=n;v.lastUser=userId;v.lastMsg=msgId?String(msgId):null;v.total++;stat(v,userId).ok++;
 if(n>v.record){v.record=n;v.recordAt=now;v.recordBy=userId;v.runRecord=true;}
 save();
 return {ok:true,n,record:firstAbove,milestone:n%MILESTONE===0};
}

// ---------- Permissions ----------
/** Ce qui manque à NexGuard dans le salon du jeu ('' si rien). */
export function missingPerms(channel,guild,v={}){
 if(!channel||typeof channel.send!=='function')return 'ce salon ne reçoit pas de messages';
 const me=guild?.members?.me;
 if(!me||typeof channel.permissionsFor!=='function')return '';
 const p=channel.permissionsFor(me);const miss=[];
 if(!p?.has?.(P.ViewChannel))miss.push('« Voir le salon »');
 if(!p?.has?.(P.SendMessages))miss.push('« Envoyer des messages »');
 if(!p?.has?.(P.ReadMessageHistory))miss.push('« Voir les anciens messages »');
 if(!p?.has?.(P.AddReactions))miss.push('« Ajouter des réactions »');
 if(!p?.has?.(P.EmbedLinks))miss.push('« Intégrer des liens »');
 if((v.clean||v.mode==='soft')&&!p?.has?.(P.ManageMessages))miss.push('« Gérer les messages »');
 return miss.length?`il manque à NexGuard ${miss.join(', ')}`:'';
}
const canManage=(channel,guild)=>{const me=guild?.members?.me;if(!me||typeof channel?.permissionsFor!=='function')return true;return !!channel.permissionsFor(me)?.has?.(P.ManageMessages);};
const isStaff=m=>!!(m?.member?.permissions?.has?.(P.ManageMessages));

// ---------- Messages du jeu ----------
const topButton=()=>new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}top`).setEmoji('🏆').setLabel('Classement').setStyle(ButtonStyle.Secondary));
export function breakPayload(v,userId,r){
 const why=r.reason==='twice'?'a compté **deux fois de suite**':`a écrit un mauvais nombre (il fallait **${nf(r.expected)}**)`;
 const lines=[`<@${userId}> ${why} et a cassé la série à **${nf(r.broken)}** !`,
  r.newRecord?`🏆 **Nouveau record du serveur : ${nf(r.broken)} !** Bravo à tous.`:`🏆 Record du serveur : **${nf(v.record)}**`,
  '','🔁 On repart de zéro : le prochain nombre est **1**.'];
 return {embeds:[new EmbedBuilder().setColor(0xed4245).setTitle('💥 Série cassée !').setDescription(lines.join('\n')).setFooter({text:'Jeu du compteur • NexGuard'})],components:[topButton()],allowedMentions:NO_MENTIONS};
}
export function milestonePayload(v,n){
 return {embeds:[new EmbedBuilder().setColor(0x57f287).setTitle(`🎉 ${nf(n)} !`).setDescription(`Le serveur a atteint **${nf(n)}** ! Continuez comme ça.\n🏆 Record : **${nf(v.record)}**`).setFooter({text:'Jeu du compteur • NexGuard'})],components:[topButton()],allowedMentions:NO_MENTIONS};
}
export function rulesPayload(v){
 return {embeds:[new EmbedBuilder().setColor(0x5865f2).setTitle('🔢 Jeu du compteur').setDescription([
  'Comptez ensemble, un nombre à la fois : **1**, **2**, **3**…',
  '',
  '📏 **Règles**',
  '• Ton message doit **commencer** par le bon nombre (tu peux ajouter du texte après).',
  v.twice?'• Tu peux compter plusieurs fois de suite.':'• Tu ne peux pas compter **deux fois de suite** : laisse jouer les autres.',
  v.mode==='soft'?'• Mauvais nombre ? Il est retiré et la série continue.':'• Une erreur et **tout recommence à 1** !',
  v.clean?'• Seuls les nombres sont acceptés dans ce salon.':'',
  '',`🏆 Record du serveur : **${nf(v.record)}** · prochain nombre : **${nf(v.current+1)}**`].filter(x=>x!=='').join('\n')).setFooter({text:'Jeu du compteur • NexGuard'})],components:[topButton()],allowedMentions:NO_MENTIONS};
}

const noteError=(v,text,now=Date.now())=>{if(!v.lastError||now-v.lastError.at>3600e3||v.lastError.text!==text){v.lastError={at:now,text:String(text).slice(0,300)};save();}};
const react=(m,e)=>m?.react?.(e)?.catch?.(()=>{});
let later=(fn,ms)=>{const t=setTimeout(fn,ms);t?.unref?.();return t;};
export const _setLater=fn=>{later=fn;};

/** Appelé pour chaque message d'un membre (pas les bots). Renvoie true si le message était dans le salon du jeu. */
export async function onCountingMessage(m,now=Date.now()){
 if(!m?.guild||!m.channelId||m.author?.bot||m.webhookId)return false;
 const s=getGuild(m.guild.id);const raw=s.counting;
 if(!raw||raw.on!==true||raw.channel!==m.channelId)return false;
 const v=settings(s);
 const n=parseCount(m.content);
 if(n===null){
  // Pas un nombre : on laisse parler, sauf en mode « salon propre » (le staff peut toujours écrire).
  if(v.clean&&!isStaff(m)&&canManage(m.channel,m.guild))await m.delete?.().catch(()=>{});
  return true;
 }
 const r=applyCount(v,m.author.id,n,m.id,now);   // état modifié tout de suite, avant tout envoi
 const ch=m.channel;
 if(r.ok){
  await react(m,r.record?'🏆':'✅');
  if(r.milestone)await ch?.send?.(milestonePayload(v,r.n)).catch(e=>noteError(v,`palier non annoncé : ${String(e?.message||e).slice(0,150)}`,now));
  return true;
 }
 if(r.start){
  await react(m,'❌');
  await ch?.send?.({content:`🔢 <@${m.author.id}>, le jeu commence à **1** !`,allowedMentions:NO_MENTIONS}).catch(()=>{});
  return true;
 }
 if(r.soft){
  const text=r.reason==='twice'?`⚠️ <@${m.author.id}>, tu ne peux pas compter deux fois de suite. Le prochain nombre est **${nf(r.expected)}**.`:`⚠️ <@${m.author.id}>, ce n’est pas le bon nombre : le prochain est **${nf(r.expected)}**.`;
  if(canManage(ch,m.guild))await m.delete?.().catch(()=>{});else await react(m,'❌');
  const notice=await ch?.send?.({content:text,allowedMentions:NO_MENTIONS}).catch(()=>null);
  if(notice?.delete)later(()=>notice.delete().catch(()=>{}),NOTICE_LIFE);
  return true;
 }
 await react(m,'❌');
 await ch?.send?.(breakPayload(v,m.author.id,r)).catch(e=>noteError(v,`série cassée non annoncée : ${String(e?.message||e).slice(0,150)}`,now));
 return true;
}

/** Le dernier bon nombre a été supprimé : NexGuard rappelle où en est le compteur (anti-piège). */
export async function onCountingDelete(m){
 if(!m?.guild||!m.id)return false;
 const v=getGuild(m.guild.id).counting;
 if(!v?.on||v.channel!==m.channelId||!v.lastMsg||v.lastMsg!==m.id)return false;
 v.lastMsg=null;save();
 const ch=m.channel||m.guild.channels?.cache?.get?.(v.channel);
 await ch?.send?.({content:`🔢 Le message de ${v.lastUser?`<@${v.lastUser}>`:'quelqu’un'} avec le nombre **${nf(v.current)}** a été supprimé. Le prochain nombre est **${nf(v.current+1)}**.`,allowedMentions:NO_MENTIONS}).catch(()=>{});
 return true;
}
/** Le dernier bon nombre a été modifié pour un autre : même rappel. */
export async function onCountingUpdate(before,after){
 const m=after||before;
 if(!m?.guild||!m.id)return false;
 const v=getGuild(m.guild.id).counting;
 if(!v?.on||v.channel!==m.channelId||!v.lastMsg||v.lastMsg!==m.id)return false;
 if(typeof after?.content!=='string'||parseCount(after.content)===v.current)return false;
 v.lastMsg=null;save();
 await m.channel?.send?.({content:`🔢 ${v.lastUser?`<@${v.lastUser}>`:'Quelqu’un'} a modifié son nombre. Le dernier nombre valable est **${nf(v.current)}**, le prochain est **${nf(v.current+1)}**.`,allowedMentions:NO_MENTIONS}).catch(()=>{});
 return true;
}

// ---------- Vues ----------
const onOff=b=>b?'🟢':'🔴';
export function ranking(v,limit=10){
 return Object.entries(v.users).filter(([,u])=>u.ok>0).sort((a,b)=>b[1].ok-a[1].ok||a[1].fails-b[1].fails).slice(0,limit);
}
export function topView(s,userId){
 const v=settings(s);const medals=['🥇','🥈','🥉'];
 const lines=ranking(v).map(([id,u],k)=>`${medals[k]||`**${k+1}.**`} <@${id}> — **${nf(u.ok)}** nombre(s)${u.fails?` · ${nf(u.fails)} erreur(s)`:''}`);
 const me=v.users[userId];
 const d=[`🏆 **Record du serveur** : ${nf(v.record)}${v.recordBy?` · dernier nombre du record : <@${v.recordBy}>`:''}${v.recordAt?` · <t:${Math.floor(v.recordAt/1000)}:R>`:''}`,
  `🔢 **Prochain nombre** : ${nf(v.current+1)}${v.channel?` dans <#${v.channel}>`:''}`,
  `📊 ${nf(v.total)} nombre(s) comptés · ${nf(v.fails)} erreur(s) au total`,
  '',lines.length?'**Meilleurs compteurs**':'_Personne n’a encore compté._',...lines,
  '',me?`👤 **Toi** : ${nf(me.ok)} nombre(s) · ${nf(me.fails)} erreur(s)`:'👤 Tu n’as pas encore compté.'].join('\n');
 return {embeds:[new EmbedBuilder().setColor(0xfee75c).setTitle('🏆 Jeu du compteur — Classement').setDescription(d.slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'})],components:[]};
}

export function panelView(guild,s,notice='',{confirmReset=false}={}){
 const v=settings(s);
 const ch=v.channel?guild?.channels?.cache?.get?.(v.channel):null;
 const miss=v.channel&&ch?missingPerms(ch,guild,v):'';
 const lines=[
  'Les membres comptent **à tour de rôle** dans un salon : 1, 2, 3… Le serveur essaie de battre son **record**. Simple, mais très efficace pour animer un serveur.','',
  `${onOff(v.on)} **État** : ${v.on?'actif':'désactivé'}`,
  `📍 **Salon** : ${v.channel?`<#${v.channel}>`:'_aucun — choisis-en un ci-dessous_'}`,
  `🔢 **Prochain nombre** : ${nf(v.current+1)}${v.lastUser?` · dernier : <@${v.lastUser}>`:''}`,
  `🏆 **Record** : ${nf(v.record)}${v.recordAt?` · <t:${Math.floor(v.recordAt/1000)}:R>`:''}`,
  `${MODES[v.mode].emoji} **Mode** : ${MODES[v.mode].label} — ${MODES[v.mode].text}`,
  `👥 **Deux fois de suite** : ${v.twice?'autorisé':'interdit (un autre membre doit compter)'}`,
  `🧹 **Salon propre** : ${v.clean?'oui — les messages qui ne sont pas des nombres sont supprimés (sauf le staff)':'non — on peut discuter entre deux nombres'}`,
  `📊 ${nf(v.total)} nombre(s) comptés · ${nf(v.fails)} erreur(s) · ${ranking(v,1000).length} joueur(s)`];
 if(v.channel&&!ch)lines.push('','⚠️ Le salon du jeu est introuvable (supprimé ?) : choisis-en un autre.');
 if(miss)lines.push('',`⚠️ **Permissions** : ${miss}.`);
 if(v.lastError?.text)lines.push('',`⚠️ **Dernier problème** (<t:${Math.floor(v.lastError.at/1000)}:R>) : ${v.lastError.text}`);
 const e=new EmbedBuilder().setColor(v.on?0x57f287:0x99aab5).setTitle('🔢 Jeu du compteur').setDescription(lines.join('\n').slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'});
 if(confirmReset)return {content:notice||`⚠️ Remettre le compteur à zéro ? La série en cours (**${nf(v.current)}**) sera perdue. Le record et le classement sont gardés.`,embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}resetok`).setEmoji('🔁').setLabel('Oui, remettre à zéro').setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`${PREFIX}open`).setEmoji('↩️').setLabel('Annuler').setStyle(ButtonStyle.Secondary))]};
 const other=v.mode==='reset'?MODES.soft:MODES.reset;
 const select=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch`).setPlaceholder('📍 Choisis le salon du jeu').setChannelTypes(...CHANNEL_TYPES).setMinValues(1).setMaxValues(1);
 if(v.channel)select.setDefaultChannels(v.channel);
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(select),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}mode`).setEmoji(other.emoji).setLabel(`Passer en mode « ${other.label} »`).setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}twice`).setEmoji('👥').setLabel(v.twice?'Interdire 2 fois de suite':'Autoriser 2 fois de suite').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}clean`).setEmoji('🧹').setLabel(v.clean?'Autoriser la discussion':'Salon propre').setStyle(ButtonStyle.Secondary)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}rules`).setEmoji('📏').setLabel('Publier les règles').setStyle(ButtonStyle.Primary).setDisabled(!v.channel),
   new ButtonBuilder().setCustomId(`${PREFIX}set`).setEmoji('✏️').setLabel('Corriger le nombre').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}reset`).setEmoji('🔁').setLabel('Remettre à zéro').setStyle(ButtonStyle.Danger).setDisabled(v.current===0),
   new ButtonBuilder().setCustomId(`${PREFIX}top`).setEmoji('🏆').setLabel('Classement').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))]};
}

export function setModal(v){
 return new ModalBuilder().setCustomId(`${PREFIX}setsave`).setTitle('Corriger le compteur').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('n').setLabel('Dernier nombre compté (0 = recommencer)')
   .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(13).setValue(String(v.current)).setPlaceholder('0')),
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('record').setLabel('Record du serveur (facultatif)')
   .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(13).setValue(String(v.record)).setPlaceholder('Ex. record d’un ancien bot')));
}
export function parseNumber(raw,{optional=false}={}){
 const t=String(raw??'').trim().replace(/[ .\u00a0\u202f]/g,'');
 if(t===''&&optional)return {n:null};
 if(!/^\d{1,10}$/.test(t)||Number(t)>MAX_NUMBER)return {error:`Écris un nombre entier entre 0 et ${nf(MAX_NUMBER)}.`};
 return {n:Number(t)};
}

// ---------- Discord ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS}).catch(()=>{});
}
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}
async function resolveChannel(guild,id){
 if(!id)return null;
 return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;
}

// ---------- Point d'entrée ----------
export async function handleCounting(i){
 const id=i.customId;if(!isCountingId(id))return false;
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 // Le classement est ouvert à tous (bouton sous les messages du jeu).
 if(kind==='top'){await i.reply({...topView(s,i.user.id),...E}).catch(()=>{});return true;}
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler le jeu du compteur.',...E}).catch(()=>{});return true;}
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
 const panel=(n='',o)=>show(i,panelView(i.guild,s,n,o));
 const log=t=>logTo(i.guild,s,`🔢 ${i.user} ${t}`);

 if(kind==='open'){await panel();return true;}
 if(kind==='ch'){
  const cid=i.values?.[0];
  if(!cid){await panel('⛔ Choisis un salon.');return true;}
  const ch=await resolveChannel(i.guild,cid);
  const miss=ch?missingPerms(ch,i.guild,v):'';
  const before=v.channel;v.channel=cid;
  if(before!==cid){v.lastMsg=null;v.lastUser=null;}
  const first=!before&&!v.on;if(first)v.on=true;     // premier réglage : le jeu démarre tout de suite
  save();await log(`a choisi <#${cid}> pour le jeu du compteur.`);
  await panel(`✅ Salon du jeu : <#${cid}>.${first?' Le jeu est **activé** : clique sur **Publier les règles** pour l’expliquer aux membres.':''}${miss?`\n⚠️ Attention : ${miss}.`:''}`);return true;
 }
 if(kind==='on'){
  if(!v.on&&!v.channel){await panel('⛔ Choisis d’abord le salon du jeu.');return true;}
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} le jeu du compteur.`);
  await panel(v.on?`▶️ Jeu activé dans <#${v.channel}>. Prochain nombre : **${nf(v.current+1)}**.`:'⏸️ Jeu désactivé : les messages du salon ne sont plus comptés. La série et le record sont gardés.');return true;
 }
 if(kind==='mode'){
  v.mode=v.mode==='reset'?'soft':'reset';save();await log(`a passé le jeu du compteur en mode ${MODES[v.mode].label}.`);
  await panel(`${MODES[v.mode].emoji} Mode **${MODES[v.mode].label}** : ${MODES[v.mode].text}.`);return true;
 }
 if(kind==='twice'){v.twice=!v.twice;save();await panel(v.twice?'👥 Un membre peut maintenant compter plusieurs fois de suite.':'👥 Un membre ne peut plus compter deux fois de suite.');return true;}
 if(kind==='clean'){v.clean=!v.clean;save();await panel(v.clean?'🧹 Salon propre : les messages qui ne sont pas des nombres seront supprimés (le staff peut toujours écrire).':'💬 Les membres peuvent de nouveau discuter entre deux nombres.');return true;}
 if(kind==='rules'){
  if(!v.channel){await panel('⛔ Choisis d’abord le salon du jeu.');return true;}
  if(typeof i.deferUpdate==='function'&&fromMessage(i))await i.deferUpdate().catch(()=>{});
  const ch=await resolveChannel(i.guild,v.channel);
  const miss=ch?missingPerms(ch,i.guild,{}):'salon introuvable';
  if(miss){await panel(`⛔ Règles non publiées : ${miss}.`);return true;}
  const ok=await ch.send(rulesPayload(v)).then(()=>true,()=>false);
  await panel(ok?`📏 Règles publiées dans <#${v.channel}>.`:'⛔ Discord a refusé l’envoi des règles. Vérifie les permissions de NexGuard.');return true;
 }
 if(kind==='set'){await i.showModal(setModal(v));return true;}
 if(kind==='setsave'){
  const a=parseNumber(f('n'));const b=parseNumber(f('record'),{optional:true});
  const err=a.error||b.error;
  if(err){await panel(`⛔ ${err} Rien n’a changé.`);return true;}
  const old=v.current;v.current=a.n;v.lastUser=null;v.lastMsg=null;v.runRecord=false;
  if(b.n!==null&&b.n!==v.record){v.record=b.n;v.recordAt=Date.now();v.recordBy=null;}
  if(v.current>v.record){v.record=v.current;v.recordAt=Date.now();v.recordBy=null;}
  save();await log(`a corrigé le jeu du compteur : ${nf(old)} → ${nf(v.current)} (record ${nf(v.record)}).`);
  await panel(`✏️ Compteur corrigé : le prochain nombre est **${nf(v.current+1)}** · record **${nf(v.record)}**.`);return true;
 }
 if(kind==='reset'){await panel('',{confirmReset:true});return true;}
 if(kind==='resetok'){
  const old=v.current;v.current=0;v.lastUser=null;v.lastMsg=null;v.runRecord=false;save();
  await log(`a remis le jeu du compteur à zéro (série de ${nf(old)}).`);
  await panel(`🔁 Compteur remis à zéro (la série était à **${nf(old)}**). Le prochain nombre est **1**.`);return true;
 }
 await panel();return true;
}
