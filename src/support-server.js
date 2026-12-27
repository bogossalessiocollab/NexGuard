// V40.2 — Organisation du serveur officiel en serveur de support NexGuard.
// Règle du propriétaire : ne rien supprimer, ne rien renommer. On complète seulement ce qui manque,
// puis 5 vocaux dont un vocal d'attente : le staff est prévenu et déplace le membre d'un clic.
import {ChannelType,PermissionFlagsBits as P,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {tierOf} from './roles-organizer.js';
import {snapshotGuild} from './security-v30.js';

export const SUPPORT_GUILD='1500230360448106747';
export const LAYOUT_VERSION=1;
const T=ChannelType.GuildText,V=ChannelType.GuildVoice;
const INVITE='https://discord.com/oauth2/authorize?client_id=1534873630842949693';
const SITE='https://nexguard-bot.netlify.app';

export const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export const hasWords=(name,words)=>{const n=` ${norm(name)} `;return words.every(w=>n.includes(w));};
const matches=(name,m,not=[])=>m.some(w=>hasWords(name,w))&&!not.some(w=>hasWords(name,[w]));

export const LAYOUT=[
 {key:'info',name:'📌 INFORMATIONS',match:[['information'],['infos'],['info']],channels:[
  {key:'bienvenue',name:'👋・bienvenue',match:[['bienvenue'],['welcome']],readonly:true},
  {key:'reglement',name:'📜・règlement',match:[['reglement'],['regles'],['rules']],readonly:true},
  {key:'annonces',name:'📢・annonces',match:[['annonce']],readonly:true},
  {key:'maj',name:'🆕・mises-à-jour',match:[['mise','jour'],['mises','jour'],['update'],['changelog']],readonly:true},
  {key:'presentation',name:'🤖・présentation-nexguard',match:[['presentation']],readonly:true,intro:true}]},
 {key:'support',name:'🆘 SUPPORT',match:[['support'],['aide'],['help']],not:['vocal','voc'],channels:[
  {key:'faq',name:'❓・faq',match:[['faq']],readonly:true,faq:true},
  {key:'ticket',name:'📩・ouvrir-un-ticket',match:[['ouvrir','ticket'],['creer','ticket'],['open','ticket'],['tickets']],readonly:true},
  {key:'bug',name:'🐛・signaler-un-bug',match:[['bug']]},
  {key:'suggestions',name:'💡・suggestions',match:[['suggestion']]}]},
 {key:'communaute',name:'💬 COMMUNAUTÉ',match:[['communaute'],['community']],channels:[
  {key:'discussion',name:'💬・discussion',match:[['discussion'],['general'],['chat']]},
  {key:'partenariats',name:'🤝・partenariats',match:[['partenariat'],['partner']]}]},
 {key:'vocal',name:'🎧 SUPPORT VOCAL',match:[['support','vocal'],['vocal','support'],['support','voc']],channels:[
  {key:'attente',name:'🕓・attente-support',match:[['attente']],type:V,waiting:true},
  {key:'room1',name:'🎧・support-1',match:[['support',' 1 ']],type:V,room:true},
  {key:'room2',name:'🎧・support-2',match:[['support',' 2 ']],type:V,room:true},
  {key:'vcom',name:'🗣️・vocal-communauté',match:[['vocal','communaute'],['general','vocal'],['vocal','general']],type:V},
  {key:'vstaff',name:'🔒・vocal-staff',match:[['vocal','staff'],['voc','staff']],type:V,staffOnly:true}]},
 {key:'staff',name:'🔒 STAFF',match:[['staff']],staffOnly:true,channels:[
  {key:'staffchat',name:'💼・staff',match:[['staff']],not:['vocal','voc','appel']},
  {key:'appels',name:'📞・appels-support',match:[['appel','support'],['appels']],notify:true},
  {key:'logs',name:'📜・logs',match:[['log']]}]}
];

export function staffRoles(guild,s){
 const ids=new Set();if(s.config?.staffRole&&guild.roles.cache.get(s.config.staffRole))ids.add(s.config.staffRole);
 for(const r of guild.roles.cache.values())if(!r.managed&&r.id!==guild.id&&((tierOf(r.name)>=0&&tierOf(r.name)<=1)||['staff','modo','moderateur','moderatrice','moderation','support','helper'].some(w=>hasWords(r.name,[w]))))ids.add(r.id);
 return [...ids];
}
const findCat=(guild,c)=>[...guild.channels.cache.values()].find(x=>x.type===ChannelType.GuildCategory&&matches(x.name,c.match,c.not));
const findChan=(guild,ch)=>[...guild.channels.cache.values()].find(x=>x.type===(ch.type||T)&&matches(x.name,ch.match,ch.not));

// Les tickets sont déjà en place : leur panel existe quelque part, on n'en recrée pas.
const hasTickets=s=>Boolean(s.config?.ticketCategory||Object.keys(s.tickets||{}).length||s.ticketSeq);
/** Ce qui manque (rien n'est modifié ici). */
export function planSupport(guild){
 const out=[];
 const s=getGuild(guild.id);
 for(const c of LAYOUT){const miss=c.channels.filter(ch=>!findChan(guild,ch)&&!(ch.key==='ticket'&&hasTickets(s)));if(miss.length)out.push({cat:c,exists:Boolean(findCat(guild,c)),missing:miss});}
 return out;
}

export function introEmbed(){return new EmbedBuilder().setColor(0x2f7bff).setTitle('🤖 NexGuard — le bot Discord multifonctions et 100 % gratuit')
 .setDescription(['Bienvenue sur le **support officiel** de NexGuard !','','🛡️ Sécurité : anti-raid, anti-spam, anti-nuke, automod','🎫 Tickets complets avec outils du staff','👋 Bienvenue, rôles, niveaux, économie, jeux','⚙️ Tout se règle avec `/config panneau` ou sur le tableau de bord','',`➕ **Ajouter NexGuard :** ${INVITE}`,`🌐 **Site et tableau de bord :** ${SITE}`].join('\n'))
 .setFooter({text:'© BGYT INC GAME STUDIO™'});}
export function faqEmbed(){return new EmbedBuilder().setColor(0x22c55e).setTitle('❓ Questions fréquentes').addFields(
 {name:'Comment ajouter NexGuard ?',value:`Clique ici : ${INVITE}`},
 {name:'Comment le configurer ?',value:'Tape `/config panneau` sur ton serveur : tout se règle avec des boutons. Tu peux aussi utiliser le tableau de bord du site.'},
 {name:'NexGuard est-il payant ?',value:'Non, NexGuard est **100 % gratuit**.'},
 {name:'Une commande ne marche pas ?',value:'Vérifie que NexGuard a les permissions nécessaires et que son rôle est assez haut. Sinon, ouvre un ticket dans 📩・ouvrir-un-ticket.'},
 {name:'Besoin de parler à quelqu’un ?',value:'Rejoins le vocal 🕓・attente-support : un membre du staff est prévenu et vient te chercher.'});}

/** Complète le serveur. Ne supprime, ne renomme et ne déplace rien d'existant. */
export async function applySupport(guild){
 const s=getGuild(guild.id);s.config??={};const me=guild.members.me;
 if(!me?.permissions?.has?.(P.ManageChannels))return {ok:false,error:'NexGuard a besoin de la permission « Gérer les salons ».'};
 try{const data=snapshotGuild(guild);s.backups??=[];const entry={name:`Avant l’organisation support (${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})})`,at:Date.now(),by:'NexGuard',auto:true,data};
  const k=s.backups.findIndex(b=>b.auto);if(k>=0)s.backups[k]=entry;else if(s.backups.length<3)s.backups.push(entry);save();}catch{}
 const everyone=guild.roles.everyone.id;const staff=staffRoles(guild,s);const created=[],kept=[],errors=[];
 const ids={};
 const botOw={id:me.id,allow:[P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory,P.ManageChannels,P.Connect,P.MoveMembers]};
 const staffOw=staff.map(id=>({id,allow:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.Connect,P.Speak,P.MoveMembers]}));
 for(const c of LAYOUT){
  let cat=findCat(guild,c);
  for(const ch of c.channels){
   const ex=findChan(guild,ch);if(ex){ids[ch.key]=ex.id;kept.push(ex.name);continue;}
   if(ch.key==='ticket'&&hasTickets(s))continue;
   try{
    if(!cat){cat=await guild.channels.create({name:c.name,type:ChannelType.GuildCategory,permissionOverwrites:c.staffOnly?[{id:everyone,deny:[P.ViewChannel]},botOw,...staffOw]:[],reason:'Organisation du support NexGuard'});created.push(c.name);}
    let ow;
    if(c.staffOnly||ch.staffOnly)ow=[{id:everyone,deny:[P.ViewChannel]},botOw,...staffOw];
    else if(ch.readonly)ow=[{id:everyone,allow:[P.ViewChannel,P.ReadMessageHistory],deny:[P.SendMessages]},botOw,...staffOw];
    else if(ch.waiting)ow=[{id:everyone,allow:[P.ViewChannel,P.Connect],deny:[P.Speak]},botOw,...staffOw];
    else if(ch.room)ow=[{id:everyone,allow:[P.ViewChannel],deny:[P.Connect]},botOw,...staffOw];
    const opts={name:ch.name,type:ch.type||T,parent:cat.id,reason:'Organisation du support NexGuard'};if(ow)opts.permissionOverwrites=ow;
    if(ch.waiting)opts.userLimit=0;if(ch.room)opts.userLimit=4;
    const n=await guild.channels.create(opts);ids[ch.key]=n.id;created.push(ch.name);
    if(ch.intro)await n.send({embeds:[introEmbed()]}).catch(()=>{});
    if(ch.faq)await n.send({embeds:[faqEmbed()]}).catch(()=>{});
    if(ch.waiting)await n.send?.({content:'🕓 **Vocal d’attente du support** : rejoins ce vocal, un membre du staff est prévenu automatiquement et vient te chercher.'}).catch(()=>{});
   }catch(e){errors.push(`${ch.name} : ${String(e.message||e).slice(0,100)}`);}
  }
 }
 s.config.supportVoice={waiting:ids.attente||null,rooms:[ids.room1,ids.room2].filter(Boolean),notify:ids.appels||ids.staffchat||s.config.ticketLogs||null};
 s.config.supportLayout={version:LAYOUT_VERSION,at:Date.now(),created:created.length};save();
 return {ok:true,created,kept,errors};
}

// ---------- Vocal d'attente ----------
const cooldown=new Map();
export const isWaitingJoin=(cfg,oldId,newId)=>Boolean(cfg?.waiting)&&newId===cfg.waiting&&oldId!==cfg.waiting;
export const isWaitingLeave=(cfg,oldId,newId)=>Boolean(cfg?.waiting)&&oldId===cfg.waiting&&newId!==cfg.waiting;
export function freeRoom(guild,cfg){for(const id of cfg?.rooms||[]){const c=guild.channels.cache.get(id);if(c&&![...(c.members?.values?.()||[])].some(m=>!m.user?.bot))return c;}return null;}
const isStaffMember=(m,s)=>m.id===m.guild.ownerId||m.permissions?.has?.(P.MoveMembers)||staffRoles(m.guild,s).some(r=>m.roles?.cache?.has(r));

export async function onSupportVoice(oldState,newState){
 const guild=newState.guild||oldState.guild;if(!guild)return;const s=getGuild(guild.id);const cfg=s.config?.supportVoice;if(!cfg?.waiting)return;
 const member=newState.member||oldState.member;if(!member||member.user?.bot)return;
 s.supportWaiting??={};
 if(isWaitingJoin(cfg,oldState.channelId,newState.channelId)){
  if(isStaffMember(member,s))return;
  const last=cooldown.get(member.id)||0;if(Date.now()-last<5*60000&&s.supportWaiting[member.id])return;cooldown.set(member.id,Date.now());
  const notify=cfg.notify&&await guild.channels.fetch(cfg.notify).catch(()=>null);
  const roles=staffRoles(guild,s).slice(0,3);
  const msg=await notify?.send?.({content:roles.map(r=>`<@&${r}>`).join(' ')||undefined,embeds:[new EmbedBuilder().setColor(0xf59e0b).setTitle('🕓 Un membre attend dans le vocal du support').setDescription(`<@${member.id}> attend dans <#${cfg.waiting}> depuis <t:${Math.floor(Date.now()/1000)}:R>.`)],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ngsv:take:${member.id}`).setLabel('📞 Prendre en charge').setStyle(ButtonStyle.Success))],allowedMentions:{roles}}).catch(()=>null);
  s.supportWaiting[member.id]={msg:msg?.id||null,at:Date.now()};save();
  const wc=newState.channel;await wc?.send?.({content:`👋 <@${member.id}>, le staff est prévenu : reste dans ce vocal, quelqu’un va te déplacer dans une salle de support.`,allowedMentions:{users:[member.id]}}).catch(()=>{});
  return;
 }
 if(isWaitingLeave(cfg,oldState.channelId,newState.channelId)){
  const w=s.supportWaiting[member.id];if(!w)return;delete s.supportWaiting[member.id];save();
  if(w.taken||!w.msg||!cfg.notify)return;
  const notify=await guild.channels.fetch(cfg.notify).catch(()=>null);const m=await notify?.messages?.fetch(w.msg).catch(()=>null);
  await m?.edit({embeds:[new EmbedBuilder().setColor(0x6b7280).setTitle('⚪ Plus en attente').setDescription(`<@${member.id}> a quitté le vocal d’attente.`)],components:[]}).catch(()=>{});
 }
}

export async function handleSupportVoiceButtons(i){
 if(!i.isButton?.()||!i.customId?.startsWith('ngsv:take:'))return false;
 const s=getGuild(i.guildId);const cfg=s.config?.supportVoice;const uid=i.customId.split(':')[2];
 if(!isStaffMember(i.member,s)){await i.reply({content:'Réservé au staff.',flags:MessageFlags.Ephemeral});return true;}
 const member=await i.guild.members.fetch(uid).catch(()=>null);
 if(!member?.voice?.channelId||member.voice.channelId!==cfg?.waiting){await i.update({embeds:[new EmbedBuilder().setColor(0x6b7280).setTitle('⚪ Plus en attente').setDescription(`<@${uid}> n’est plus dans le vocal d’attente.`)],components:[]});return true;}
 const room=freeRoom(i.guild,cfg);
 if(!room){await i.reply({content:'Toutes les salles de support sont occupées. Libère une salle ou déplace le membre à la main.',flags:MessageFlags.Ephemeral});return true;}
 const moved=await member.voice.setChannel(room,'Support NexGuard').then(()=>true).catch(()=>false);
 if(!moved){await i.reply({content:`Je n’ai pas pu déplacer <@${uid}> : donne à NexGuard la permission « Déplacer des membres ».`,flags:MessageFlags.Ephemeral});return true;}
 let staffMoved=false;if(i.member?.voice?.channelId)staffMoved=await i.member.voice.setChannel(room,'Support NexGuard').then(()=>true).catch(()=>false);
 if(s.supportWaiting?.[uid])s.supportWaiting[uid].taken=true;save();
 await i.update({embeds:[new EmbedBuilder().setColor(0x22c55e).setTitle('✅ Pris en charge').setDescription(`<@${uid}> a été déplacé dans <#${room.id}> par <@${i.user.id}>.${staffMoved?'':`\nRejoins <#${room.id}> pour lui parler.`}`)],components:[]});
 return true;
}

/** Au démarrage : organise le serveur officiel une seule fois. */
export async function runSupportSetup(client){
 const guild=client.guilds.cache.get(SUPPORT_GUILD);if(!guild)return null;
 const s=getGuild(guild.id);if(s.config?.supportLayout?.version>=LAYOUT_VERSION)return null;
 await guild.channels.fetch().catch(()=>{});await guild.roles.fetch().catch(()=>{});
 const r=await applySupport(guild);
 if(r.ok){const n=s.config.supportVoice?.notify&&await guild.channels.fetch(s.config.supportVoice.notify).catch(()=>null);
  await n?.send?.({embeds:[new EmbedBuilder().setColor(0x2f7bff).setTitle('✅ Serveur support organisé par NexGuard').setDescription(`Aucun salon ni rôle supprimé.\n\n**Créé (${r.created.length}) :** ${r.created.join(', ')||'rien, tout existait déjà'}\n**Déjà présent, gardé tel quel (${r.kept.length})**${r.errors.length?`\n\n⚠️ ${r.errors.join('\n')}`:''}\n\n🕓 Quand un membre rejoint le vocal d’attente, une alerte arrive ici avec un bouton **📞 Prendre en charge**.`.slice(0,4000))]}).catch(()=>{});}
 else console.error('Organisation support :',r.error);
 return r;
}
