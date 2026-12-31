import {commandCatalog} from './catalog.js';
import {handleV22,trackActivity,scanV22} from './v22.js';
import {onTicketMessage,scanTicketAutoClose} from './ticket-tools.js';
import {scanWeeklyReport} from './tickets-plus.js';
import {securityJSON,handleSecurity,onAuditLogEntry,onJoinRaid,scanRaidAuto} from './security-v30.js';
import {startAutoUpdate,isUpdating,UPDATING_MESSAGE} from './auto-update.js';
import {handleServerSettings} from './server-settings.js';
import {onWarning} from './auto-sanctions.js';
import {handleFaqButtons} from './tickets-faq.js';
import {scanCounters} from './counters.js';
import {handleRulesButtons} from './studio-kit.js';
import {startWebServer} from './web.js';
import {handleScheduled,scanScheduled} from './scheduled-messages.js';
import {handleBank,scanBank} from './bank.js';
import {handleCasinoPlus,scanCasinoPlus} from './casino-plus.js';
import {handleLevelsPlus,scanVoiceXp,addXp,noXpHere,voiceLine} from './levels-plus.js';
import {handleApplications} from './applications.js';
import {handleEvents,scanEvents,onEventMemberLeave} from './events.js';
import {handleTempRoles,scanTempRoles,onTempRoleMemberJoin,onTempRoleMemberUpdate} from './temp-roles.js';
import {handleSuggestionsPlus} from './suggestions-plus.js';
import {handleAutoReplies,onAutoReply} from './auto-replies.js';
import {handleStickies,onStickyMessage,onStickyDelete} from './sticky-messages.js';
import {handleTempVoice,onTempVoiceState,scanTempVoice} from './temp-voice.js';
import {handleCounting,onCountingMessage,onCountingDelete,onCountingUpdate} from './counting.js';
import {handleColorRoles,onColorMemberUpdate} from './color-roles.js';
import {handleWelcomeDm,onWelcomeDmJoin} from './welcome-dm.js';
import {handlePhishing,onPhishingMessage} from './anti-phishing.js';
import {handleGhostPing,onGhostDelete,onGhostUpdate} from './ghost-ping.js';
import {handleCapsEmoji,onCapsMessage,onCapsUpdate} from './caps-emoji.js';
import {handleStarboard,onStarReaction,onStarReactionsCleared,onStarMessageDelete} from './starboard.js';
import {trackJoin,trackLeave,trackMessage} from './activity.js';
import {onLogMessage,onLogDelete,onLogUpdate,handleLogButtons} from './message-logs.js';
import {runSupportSetup,onSupportVoice,handleSupportVoiceButtons} from './support-server.js';
import {handleExclusive,registerExclusiveCommands,boostOf,handleExclusiveButtons,onPartnerBan,onPartnerJoin,onBridgeMessage,scanExclusive} from './exclusive.js';
import {v21JSON,handleV21,addCase,bumpStaffStat,checkProtection,onJoinProtection,onQuestMessage,scanTempbans,archiveTicket,logMessageDelete,logMessageUpdate,logMemberJoin,logMemberLeave,logMemberUpdate} from './v21.js';
import {staffPlusJSON,handleStaffPlus} from './staff-plus.js';
import {onboardingJSON,handleOnboarding,sendOwnerGuide} from './onboarding.js';
import {staffJSON,handleStaff} from './staff-suite.js';
import {controlJSON,handleControl} from './control-center.js';
import {healthJSON,handleHealth} from './health.js';
import {reactionRolesJSON,handleReactionRoles} from './reaction-roles.js';
import {bumpJSON,handleBump,checkBumpReminders} from './bump.js';
import {v10JSON,handleV10,startReviews} from './v10.js';
import {serverGeneratorJSON,handleServerGenerator} from './server-generator.js';
import {v9JSON,handleV9,handleV9Panel,commandEnabled,finishDueGiveaways,awardLevelRoles} from './v9.js';
import {administrationJSON,handleAdministration} from './administration.js';
import {automodJSON,handleAutomod,moderateMessage} from './automod.js';
import {updateAnnouncementJSON,handleUpdateAnnouncement,announceReleaseToAll,announceReleaseToGuild,announceUpcomingToAll,announceUpcomingToGuild} from './update-announcements.js';
import {VERSION,releaseJSON,handleRelease} from './release.js';
import {dmResponse} from './dm.js';
import {v4JSON,handleV4} from './v4.js';
import { Client, GatewayIntentBits, Events, REST, Routes, PermissionFlagsBits, ChannelType, ActivityType, PresenceUpdateStatus, Partials } from 'discord.js';
import { commandJSON as baseJSON } from './commands.js';
import { extraJSON } from './extra.js';
import { handleExtra } from './extra-handler.js';
import {ticketV3JSON,handleTicketV3} from './tickets-v3.js';
// Discord limite les commandes globales de premier niveau à 100.
// Priorité à la modération, au staff, au support et à la configuration.
// Les commandes supplémentaires sont ajoutées tant que la limite le permet.
const allCommandJSON=[...baseJSON,...v21JSON,...securityJSON,...staffPlusJSON,...staffJSON,...ticketV3JSON,...v4JSON,...releaseJSON,...updateAnnouncementJSON,...automodJSON,...administrationJSON,...v9JSON,...serverGeneratorJSON,...reactionRolesJSON,...v10JSON,...bumpJSON,...healthJSON,...controlJSON,...onboardingJSON,...extraJSON];
const commandJSON=allCommandJSON.slice(0,100);
const excludedCommandNames=allCommandJSON.slice(100).map(c=>c.name);
if(excludedCommandNames.length)console.warn(`[NexGuard] Limite Discord de 100 commandes : ${excludedCommandNames.length} commandes secondaires non publiées : ${excludedCommandNames.join(', ')}`);
import { getGuild, save } from './store.js';
const duplicateCommands=allCommandJSON.map(c=>c.name).filter((name,index,all)=>all.indexOf(name)!==index);
if(duplicateCommands.length)throw new Error('Commandes Discord dupliquées : '+[...new Set(duplicateCommands)].join(', '));
// Hébergeurs (Wispbyte…) : charge .env même si le démarrage n'utilise pas --env-file.
try{if(!process.env.DISCORD_TOKEN&&typeof process.loadEnvFile==='function')process.loadEnvFile('.env');}catch{}
const token=process.env.DISCORD_TOKEN, clientId=process.env.CLIENT_ID;
if (!token || !clientId) { console.error('Configurer DISCORD_TOKEN et CLIENT_ID dans les variables secrètes.'); process.exit(1); }
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent,GatewayIntentBits.DirectMessages,GatewayIntentBits.GuildModeration,GatewayIntentBits.GuildMessageReactions,GatewayIntentBits.GuildVoiceStates],partials:[Partials.Channel,Partials.Message,Partials.Reaction,Partials.User],sweepers:{messages:{interval:900,lifetime:3600}}});
const recent=new Map(), cooldown=new Map();
let reminderScanRunning=false;
let presenceUpdating=false;
// Nettoyage périodique des caches temporaires pour éviter leur croissance sans limite.
setInterval(()=>{const now=Date.now();for(const [key,items] of recent)if(!items.some(t=>now-t<7000))recent.delete(key);for(const [key,at] of cooldown)if(now-at>120000)cooldown.delete(key);},300000).unref();
const reply=async(i,text)=>i.deferred?i.editReply({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}):i.reply({content:String(text).slice(0,1900),flags:64,allowedMentions:{parse:[]}});
async function log(g,text){const id=getGuild(g.id).config.logs;if(!id)return;const c=await g.channels.fetch(id).catch(()=>null);if(c?.isTextBased?.())await c.send(String(text).slice(0,1900)).catch(()=>{});}
// Presence rotation: guild.memberCount includes human users AND bots.
// V23 : statut personnalisé (la bulle sur le profil du bot), avec la version affichée en permanence.
const V=`V${String(VERSION).split('.')[0]}`;
const bubble=state=>({name:'Custom Status',state:`${state} • ${V}`.slice(0,128),type:ActivityType.Custom});
const presenceMessages=[
  ()=>bubble('🆕 Nouveautés : /changelog'),
  (count,servers)=>bubble(`🛡️ Protège ${servers} serveurs`),
  (count)=>bubble(`👥 ${count.toLocaleString('fr-FR')} utilisateurs`),
  ()=>bubble('🎫 Tickets avec outils du staff'),
  ()=>bubble('🎮 /help pour toutes les commandes')
];
let presenceIndex=0;
// Total de toutes les adhésions aux serveurs : humains + bots, sans dédoublonnage.
export function totalReach(guilds){return [...guilds].reduce((sum,g)=>sum+(Number.isFinite(g.memberCount)?g.memberCount:0),0);}
function updatePresence(){
  if(!client.user||presenceUpdating)return;
  presenceUpdating=true;
  const count=totalReach(client.guilds.cache.values());
  const servers=client.guilds.cache.size;
  const activity=presenceMessages[presenceIndex++%presenceMessages.length](count,servers);
  Promise.resolve(client.user.setPresence({status:PresenceUpdateStatus.Online,activities:[activity]})).catch(e=>console.error('Présence:',e.message)).finally(()=>{presenceUpdating=false;});
}
client.once(Events.ClientReady,async()=>{console.log(`NexGuard connecté : ${client.user.tag}`);setTimeout(()=>startReviews(client).catch(e=>console.error('Avis:',e.message)),60000);setTimeout(()=>runSupportSetup(client).catch(e=>console.error('Organisation support:',e.message)),45000);startAutoUpdate(client);try{startWebServer(client);}catch(e){console.error('Serveur web:',e.message);}setInterval(()=>announceReleaseToAll(client).catch(e=>console.error('Patch notes:',e.message)),6*3600e3).unref();setInterval(()=>{scanTempbans(client).catch(e=>console.error('Tempbans:',e));scanV22(client).catch(e=>console.error('Anniversaires/événements:',e));scanTicketAutoClose(client).catch(e=>console.error('Tickets auto:',e));scanWeeklyReport(client).catch(e=>console.error('Rapport hebdo:',e));scanRaidAuto(client).catch(e=>console.error('Mode raid:',e));scanCounters(client).catch(e=>console.error('Compteurs:',e));scanExclusive(client).catch(e=>console.error('Partenaires:',e));scanScheduled(client).catch(e=>console.error('Messages programmés:',e));scanBank(client).catch(e=>console.error('Banque:',e));scanCasinoPlus(client).catch(e=>console.error('Casino:',e));scanVoiceXp(client).catch(e=>console.error('XP vocal:',e));scanEvents(client).catch(e=>console.error('Événements:',e));scanTempRoles(client).catch(e=>console.error('Rôles temporaires:',e));scanTempVoice(client).catch(e=>console.error('Vocaux temporaires:',e));},60000).unref();scanTempbans(client).catch(e=>console.error('Tempbans:',e));updatePresence();setInterval(updatePresence,60000).unref();setInterval(()=>checkBumpReminders(client).catch(e=>console.error('Rappels bump:',e)),60000).unref();checkBumpReminders(client).catch(e=>console.error('Rappels bump:',e));try{const rest=new REST({version:'10'}).setToken(token);const guild=process.env.GUILD_ID;if(guild)await rest.put(Routes.applicationGuildCommands(clientId,guild),{body:commandJSON});else await rest.put(Routes.applicationCommands(clientId),{body:commandJSON});console.log(`${commandJSON.length} commandes slash enregistrées sur ${allCommandJSON.length} disponibles (limite Discord : 100).`);}catch(e){console.error('Enregistrement des commandes impossible:',e.message);}
 try{if(!process.env.GUILD_ID)await registerExclusiveCommands(client,token,clientId);}catch(e){console.error('Commande /exclusif:',e.message);}finally{try{await announceReleaseToAll(client);await announceUpcomingToAll(client);}catch(e){console.error('Annonces de versions :',e);}}});
async function sendOwnerWelcome(guild){
  return sendOwnerGuide(guild);
}

client.on(Events.GuildCreate,async g=>{await Promise.allSettled([announceReleaseToGuild(g),announceUpcomingToGuild(g),sendOwnerWelcome(g)]);});
client.on(Events.GuildBanAdd,ban=>{onPartnerBan(ban).catch(e=>console.error('Ban partagé:',e.message));});
client.on(Events.MessageCreate,m=>{onLogMessage(m).catch(e=>console.error('Logs messages :',e?.message||e));});
client.on(Events.MessageDelete,m=>{onLogDelete(m).catch(e=>console.error('Logs messages :',e?.message||e));});
client.on(Events.MessageDelete,m=>{onGhostDelete(m).catch(e=>console.error('Mentions fantômes :',e?.message||e));});
client.on(Events.MessageUpdate,(a,b)=>{onGhostUpdate(a,b).catch(e=>console.error('Mentions fantômes :',e?.message||e));});
client.on(Events.MessageUpdate,(a,b)=>{onCapsUpdate(a,b).catch(e=>console.error('AutoMod+ :',e?.message||e));});
client.on(Events.MessageUpdate,(a,b)=>{onLogUpdate(a,b).catch(e=>console.error('Logs messages :',e?.message||e));});
client.on(Events.VoiceStateUpdate,(o,n)=>{onSupportVoice(o,n).catch(e=>console.error('Vocal support:',e.message));onTempVoiceState(o,n).catch(e=>console.error('Vocaux temporaires:',e?.message||e));});
client.on(Events.GuildMemberAdd,async m=>{logMemberJoin(m).catch(()=>{});onTempRoleMemberJoin(m).catch(e=>console.error('Rôles temporaires arrivée:',e?.message));onWelcomeDmJoin(m).catch(e=>console.error('Bienvenue en privé:',e?.message));try{trackJoin(m.guild.id);}catch{}onPartnerJoin(m).catch(e=>console.error('Partenaire arrivée:',e.message));onJoinRaid(m).catch(e=>console.error('Mode raid:',e.message));onJoinProtection(m).catch(e=>console.error('Protection arrivée:',e.message));const s=getGuild(m.guild.id), now=Date.now();s.joins=s.joins.filter(t=>now-t<30000);s.joins.push(now);save();if(s.config.antiraid&&s.joins.length>=(s.security?.threshold||8))await log(m.guild,'⚠️ Alerte anti-raid : 8 arrivées en 30 secondes. Vérification humaine recommandée.');if(s.config.autoRole){const role=await m.guild.roles.fetch(s.config.autoRole).catch(()=>null);if(role&&role.position<m.guild.members.me.roles.highest.position)await m.roles.add(role).catch(()=>{});}const c=await m.guild.channels.fetch(s.config.welcome).catch(()=>null);if(c?.isTextBased?.())await c.send({content:(s.config.welcomeText||'Bienvenue {user} sur **{server}** !').replaceAll('{user}',`<@${m.id}>`).replaceAll('{server}',m.guild.name),allowedMentions:{users:[m.id]}}).catch(()=>{});});
client.on(Events.GuildMemberRemove,async m=>{logMemberLeave(m).catch(()=>{});onEventMemberLeave(m).catch(e=>console.error('Événements départ:',e?.message));try{trackLeave(m.guild.id);}catch{}const c=await m.guild.channels.fetch(getGuild(m.guild.id).config.goodbye).catch(()=>null);if(c?.isTextBased?.())await c.send({content:(getGuild(m.guild.id).config.goodbyeText||'{user} a quitté le serveur.').replaceAll('{user}',m.user.username).replaceAll('{server}',m.guild.name),allowedMentions:{parse:[]}}).catch(()=>{});});
client.on(Events.MessageCreate,async m=>{if(m.author.bot)return;if(!m.guild){const answer=dmResponse(m.content,m.author.id);await m.reply({content:answer,allowedMentions:{parse:[]}}).catch(e=>console.error('DM reply:',e.message));return;}try{trackMessage(m.guild.id);}catch{}onBridgeMessage(m).catch(e=>console.error('Pont partenaire:',e.message));try{if(await onPhishingMessage(m))return;if(await moderateMessage(m))return;if(await onCapsMessage(m))return;if(await checkProtection(m))return;}catch(e){console.error('AutoMod :',e);}onCountingMessage(m).catch(e=>console.error('Jeu du compteur :',e?.message||e));onQuestMessage(m);trackActivity(m);onTicketMessage(m).catch(()=>{});onAutoReply(m).catch(e=>console.error('Réponses auto :',e?.message||e));const s=getGuild(m.guild.id),now=Date.now();s.stats??={};s.stats.messages=(s.stats.messages||0)+1;if(s.config.antispam&&!m.member?.permissions.has(PermissionFlagsBits.ManageMessages)){const k=m.guild.id+':'+m.author.id,arr=(recent.get(k)||[]).filter(t=>now-t<7000);arr.push(now);recent.set(k,arr);if(arr.length>=6){await m.delete().catch(()=>{});await m.member.timeout(60000,'Anti-spam NexGuard').catch(()=>{});await log(m.guild,`Anti-spam : ${m.author.tag} (6 messages / 7 secondes)`);recent.set(k,[]);return;}}if(noXpHere(s,m.channel))return;const k=m.guild.id+':'+m.author.id;if(now-(cooldown.get(k)||0)<60000)return;cooldown.set(k,now);try{if(m.member)await addXp(m.member,s,10*boostOf(m.guild.id,s),m.channel);else{s.xp[m.author.id]=(s.xp[m.author.id]||0)+10*boostOf(m.guild.id,s);save();}}catch(e){console.error('Niveaux+ :',e?.message||e);}if(s.levelRoles&&m.member)await awardLevelRoles(m.member,s).catch(()=>{});});
client.on(Events.InteractionCreate,async i=>{try{if(!i.inGuild())return; if(isUpdating()){if(i.isRepliable?.())await i.reply({content:UPDATING_MESSAGE,flags:64}).catch(()=>{});return;} if(i.isChatInputCommand()&&!commandEnabled(getGuild(i.guildId),i.commandName)&&!(["config","module","administration","help","diagnostic","botstats","centre","auditserveur","etatmodules","sauvegarde","ticketpanel","generermonserveur","codeserveur","prompts","updateannonces","demarrage","version","changelog","updates"].includes(i.commandName)&&i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)))return i.reply({content:"⛔ Commande désactivée sur ce serveur. Un administrateur peut la réactiver avec /module.",flags:64}); if(await handleSecurity(i))return; if(await handleServerSettings(i))return; if(await handleScheduled(i))return; if(await handleStarboard(i))return; if(await handleApplications(i))return;if(await handleEvents(i))return; if(await handleTempRoles(i))return;if(await handleSuggestionsPlus(i))return;if(await handleAutoReplies(i))return;if(await handleStickies(i))return;if(await handleTempVoice(i))return;if(await handleCounting(i))return;if(await handleColorRoles(i))return;if(await handleWelcomeDm(i))return;if(await handlePhishing(i))return;if(await handleGhostPing(i))return;if(await handleCapsEmoji(i))return;if(await handleBank(i))return;if(await handleCasinoPlus(i))return;if(await handleLevelsPlus(i))return; if(await handleFaqButtons(i))return; if(await handleExclusive(i))return; if(await handleExclusiveButtons(i))return; if(await handleSupportVoiceButtons(i))return; if(await handleLogButtons(i))return; if(await handleRulesButtons(i))return; if(await handleV21(i,client))return; if(await handleV22(i))return; if(await handleStaffPlus(i,commandCatalog(allCommandJSON,commandJSON)))return; if(await handleOnboarding(i))return; if(await handleStaff(i))return; if(await handleControl(i,client))return; if(await handleHealth(i,client))return; if(await handleBump(i,client))return; if(await handleV10(i,client))return; if(await handleReactionRoles(i))return; if(await handleServerGenerator(i))return; if(await handleV9Panel(i))return; if(await handleV9(i))return; if(await handleAdministration(i))return; if(await handleAutomod(i))return; if(await handleTicketV3(i,client))return; if(await handleRelease(i))return; if(await handleUpdateAnnouncement(i))return;  if(await handleV4(i))return; if(!i.isChatInputCommand())return;const s=getGuild(i.guildId),o=i.options,u=o.getUser('membre'),member=u?await i.guild.members.fetch(u.id).catch(()=>null):null;try{if(extraJSON.some(c=>c.name===i.commandName))return await handleExtra(i,client,log);await i.deferReply({flags:64});switch(i.commandName){
case 'help':return reply(i,`🛡️ **NexGuard — Centre des commandes**
🚀 **PREMIERS PAS** : /config panneau · /demarrage · /centre · /auditserveur\n🛡️ **STAFF** : /staffpanel · /staffnote · /staffhistorique · /staffrapport · /staffsalon · /stafflent · /staffsignalement · /staffpurge
🌟 **POPULAIRES** : /bump envoyer · /generermonserveur · /ticket · /administration
🌍 **WORLD BUMP** : /bump configurer · /bump envoyer · /bump statistiques · /bump classement · /bump rappels · /bump rappelsrole
🏗️ **GÉNÉRATION & PANELS** : /generermonserveur · /reglement modifier · /suggestions panel
🎫 **SUPPORT** : /ticket · /avis · /tickets
🛡️ **MODÉRATION** : /ban · /kick · /timeout · /untimeout · /warn · /warnings · /clear · /automod
⚙️ **ADMINISTRATION** : /administration · /config · /maintenance · /updateannonces
⚙️ **/config panneau** : ⏰ Programmés · ⭐ Starboard · 📋 Candidatures · 💡 Suggestions+ · 🤖 Réponses auto · 📌 Messages épinglés · 🎙️ Vocaux temporaires · 🔢 Jeu du compteur
🎙️ **NIVEAUX+** : /config panneau → Économie & jeux → Niveaux+
🏦 **ÉCONOMIE** : /economie banque · travail · classement · /casino blackjack · roulette
🎮 **COMMUNAUTÉ & ÉCONOMIE** : /level · /leaderboard · /event · /announce
🚀 **CENTRE DE CONTRÔLE** : /centre · /etatmodules
📋 **INFORMATIONS** : /help · /ping · /botstats · /diagnostic · /server · /user · /version · /changelog
🎫 **Tickets** : 🛠️ Outils du staff (34 actions, 42 réponses rapides) · /ticketpanel questions · horaires · rapport · listenoire · limite
🛡️ **V30** : /protection antinuke · raidauto · /verification · /structure
🆕 **V22** : /communaute (sondage, evenement, anniversaire, rappel…) · /profil carte · /economie banque
⚖️ **V21** : /sanction · /journaux · /protection · /boutique · /quete · /casino · /salon · /role (temporaire)
🧰 **OUTILS** : /outils random · coinflip · choose · eightball · timestamp · rules · setrules · setwelcome · setgoodbye · ticketstats · warnstats · health
ℹ️ Les sous-commandes s'affichent quand tu tapes une commande.`);
case 'ping':return reply(i,`Pong ! ${client.ws.ping} ms`);
case 'server':return reply(i,`${i.guild.name} • ${i.guild.memberCount} membres • ID ${i.guild.id}`);
case 'user':return reply(i,`${(u||i.user).username} • ID ${(u||i.user).id}`);
case 'level':{const id=(u||i.user).id,xp=s.xp[id]||0;return reply(i,`XP : ${xp} • Niveau : ${Math.floor(Math.sqrt(xp/100))}${voiceLine(s,id)}`);}
case 'leaderboard':return reply(i,Object.entries(s.xp).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([id,xp],n)=>`${n+1}. <@${id}> : ${xp} XP`).join('\n')||'Aucune donnée.');
case 'ban':case 'kick':case 'timeout':case 'untimeout':{const perm={ban:PermissionFlagsBits.BanMembers,kick:PermissionFlagsBits.KickMembers,timeout:PermissionFlagsBits.ModerateMembers,untimeout:PermissionFlagsBits.ModerateMembers}[i.commandName];if(!i.memberPermissions.has(perm)||!i.appPermissions.has(perm))return reply(i,'Permissions insuffisantes.');if(!member)return reply(i,'Membre introuvable.');if(member.id===i.guild.ownerId||member.roles.highest.position>=i.member.roles.highest.position&&i.user.id!==i.guild.ownerId)return reply(i,'Hiérarchie des rôles : action interdite.');if(member.id===client.user.id)return reply(i,'Impossible de sanctionner NexGuard.');if(i.commandName==='ban'){if(!member.bannable)return reply(i,'Bannissement impossible.');await member.ban({reason:o.getString('raison')||'NexGuard'});}if(i.commandName==='kick'){if(!member.kickable)return reply(i,'Expulsion impossible.');await member.kick(o.getString('raison')||'NexGuard');}if(['timeout','untimeout'].includes(i.commandName)){if(!member.moderatable)return reply(i,'Modération impossible.');await member.timeout(i.commandName==='timeout'?o.getInteger('minutes')*60000:null,'NexGuard');}await log(i.guild,`${i.commandName} : ${u.tag} par ${i.user.tag}`);const cs=addCase(i.guildId,{type:i.commandName,user:u.id,mod:i.user.id,reason:o.getString('raison')||(i.commandName==='timeout'?`${o.getInteger('minutes')} min`:null),until:i.commandName==='timeout'?Date.now()+o.getInteger('minutes')*60000:null});if(i.commandName==='untimeout')cs.active=false;return reply(i,`Action effectuée (cas #${cs.id}).`);}
case 'warn':{if(!i.memberPermissions.has(PermissionFlagsBits.ModerateMembers))return reply(i,'Permission refusée.');(s.warnings[u.id]??=[]).push({by:i.user.id,reason:o.getString('raison'),at:Date.now()});save();await log(i.guild,`Avertissement : ${u.tag} par ${i.user.tag} — ${o.getString('raison')}`);const cw=addCase(i.guildId,{type:'warn',user:u.id,mod:i.user.id,reason:o.getString('raison')});const auto=await onWarning(i.guild,u.id).catch(()=>'');return reply(i,`Avertissement enregistré (cas #${cw.id}).${auto?`\n${auto}`:''}`);}
case 'warnings':{if(!i.memberPermissions.has(PermissionFlagsBits.ModerateMembers))return reply(i,'Permission refusée.');return reply(i,(s.warnings[u.id]||[]).map((w,n)=>`${n+1}. ${w.reason}`).join('\n')||'Aucun avertissement.');}
case 'clear':{if(!i.memberPermissions.has(PermissionFlagsBits.ManageMessages)||!i.appPermissions.has(PermissionFlagsBits.ManageMessages))return reply(i,'Permission refusée.');const n=await i.channel.bulkDelete(o.getInteger('nombre'),true);await log(i.guild,`${n.size} messages supprimés par ${i.user.tag}`);return reply(i,`${n.size} messages supprimés (messages de plus de 14 jours exclus).`);}
case 'announce':case 'event':{const perm=i.commandName==='event'?PermissionFlagsBits.ManageEvents:PermissionFlagsBits.ManageGuild;if(!i.memberPermissions.has(perm))return reply(i,'Permission refusée.');const msg=i.commandName==='event'?`📅 **${o.getString('titre')}** — ${o.getString('date')}`:`📢 **Annonce**\n${o.getString('texte')}`;await i.channel.send({content:msg,allowedMentions:{parse:[]}});return reply(i,'Publication effectuée.');}
case 'config':{if(!i.memberPermissions.has(PermissionFlagsBits.ManageGuild))return reply(i,'Permission refusée.');const sub=o.getSubcommand();if(sub==='channel')s.config[o.getString('type')]=o.getChannel('salon').id;else if(sub==='role')s.config[o.getString('type')]=o.getRole('role').id;else s.config[sub]=o.getBoolean('actif');save();return reply(i,'Configuration enregistrée.');}
case 'ticket':{const sub=o.getSubcommand();if(sub==='open'){const existing=Object.entries(s.tickets).find(([,v])=>v.owner===i.user.id);if(existing)return reply(i,`Tu as déjà un ticket : <#${existing[0]}>`);const staff=s.config.staffRole;const overwrites=[{id:i.guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels]}];if(staff)overwrites.push({id:staff,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]});const c=await i.guild.channels.create({name:`ticket-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,80),type:ChannelType.GuildText,permissionOverwrites:overwrites,reason:'Ticket NexGuard'});s.tickets[c.id]={owner:i.user.id,created:Date.now()};save();await c.send(`Ticket de <@${i.user.id}> : ${o.getString('sujet')||'Assistance'}`);return reply(i,`Ticket ouvert : ${c}`);}const t=s.tickets[i.channelId];if(!t)return reply(i,'Ce salon n’est pas un ticket.');if(t.owner!==i.user.id&&!i.memberPermissions.has(PermissionFlagsBits.ManageChannels)&&!(s.config.staffRole&&i.member.roles.cache.has(s.config.staffRole)))return reply(i,'Accès refusé.');delete s.tickets[i.channelId];save();await reply(i,'Ticket fermé. Le salon sera supprimé.');await archiveTicket(i.channel,t,i.user.id).catch(()=>{});if(t.owner!==i.user.id)bumpStaffStat(i.guildId,i.user.id,'closed');await log(i.guild,`Ticket fermé par ${i.user.tag}`);return i.channel.delete('Fermeture NexGuard');}
}}catch(e){console.error('Commande',i.commandName,e);if(i.deferred&&!i.replied)await i.editReply({content:'Une erreur est survenue. Vérifie les permissions du bot.'}).catch(()=>{});else if(i.replied||i.deferred)await i.followUp({content:'Une erreur est survenue. Vérifie les permissions du bot.',flags:64}).catch(()=>{});else await reply(i,'Une erreur est survenue. Vérifie les permissions du bot.').catch(()=>{});}}catch(e){console.error('Interaction non gérée:',i.commandName||i.customId,e);const msg=`Erreur interne NexGuard.${e?.code?` (code ${e.code})`:''}`;if(i.isRepliable())await (i.deferred&&!i.replied?i.editReply({content:msg}):i.replied?i.followUp({content:msg,flags:64}):i.reply({content:msg,flags:64})).catch(()=>{});}});
client.on(Events.GuildAuditLogEntryCreate,(entry,guild)=>onAuditLogEntry(entry,guild).catch(e=>console.error('Anti-nuke:',e.message)));
client.on(Events.MessageDelete,m=>{logMessageDelete(m).catch(()=>{});onStarMessageDelete(m).catch(()=>{});try{onStickyDelete(m);}catch(e){console.error('Messages épinglés :',e?.message||e);}onCountingDelete(m).catch(e=>console.error('Jeu du compteur :',e?.message||e));});
// V44 — Messages épinglés : tous les messages comptent (bots et webhooks compris), sauf le message épinglé lui-même.
client.on(Events.MessageCreate,m=>{try{onStickyMessage(m);}catch(e){console.error('Messages épinglés :',e?.message||e);}});
// V35 — Starboard (les partiels Message/Reaction/User permettent de compter les réactions sur les anciens messages).
client.on(Events.MessageReactionAdd,r=>{onStarReaction(r).catch(e=>console.error('Starboard:',e?.message));});
client.on(Events.MessageReactionRemove,r=>{onStarReaction(r).catch(e=>console.error('Starboard:',e?.message));});
client.on(Events.MessageReactionRemoveEmoji,r=>{onStarReaction(r).catch(e=>console.error('Starboard:',e?.message));});
client.on(Events.MessageReactionRemoveAll,m=>{onStarReactionsCleared(m).catch(e=>console.error('Starboard:',e?.message));});
client.on(Events.MessageUpdate,(a,b)=>{logMessageUpdate(a,b).catch(()=>{});if(b?.guild&&b.content!==a?.content)onPhishingMessage(b).catch(e=>console.error('Anti-phishing :',e?.message||e));onCountingUpdate(a,b).catch(e=>console.error('Jeu du compteur :',e?.message||e));});
client.on(Events.GuildMemberUpdate,(a,b)=>{logMemberUpdate(a,b).catch(()=>{});onTempRoleMemberUpdate(a,b).catch(e=>console.error('Rôles temporaires:',e?.message));onColorMemberUpdate(a,b).catch(e=>console.error('Rôles de couleur:',e?.message));});
client.on('error',e=>console.error('Client:',e.message));
process.on('uncaughtException',e=>console.error('Erreur non gérée (le bot continue):',e));
process.on('unhandledRejection',e=>console.error('Unhandled rejection:',e));
client.login(token).catch(e=>{console.error('Connexion Discord impossible:',e.message);process.exitCode=1;});

// Rappels persistants (livraison lorsque le processus fonctionne).
async function scanReminders(){
 if(reminderScanRunning)return;
 reminderScanRunning=true;
 try{
  for(const guild of client.guilds.cache.values()){
   const s=getGuild(guild.id);
   if(!Array.isArray(s.reminders)||!s.reminders.length)continue;
   const due=s.reminders.filter(r=>r&&Number(r.due)<=Date.now());
   if(!due.length)continue;
   s.reminders=s.reminders.filter(r=>!due.includes(r));
   save(); // retire avant l'envoi : évite les doublons lors d'un second scan
   for(const r of due){
    try{
     const c=await guild.channels.fetch(r.channel).catch(()=>null);
     if(c?.isTextBased?.())await c.send({content:`⏰ <@${r.user}> : ${String(r.text||'').slice(0,1600)}`,allowedMentions:{users:[r.user]}});
    }catch(e){console.error('Rappel non envoyé:',guild.id,e.message);}
   }
  }
 }finally{reminderScanRunning=false;}
}
setInterval(()=>scanReminders().catch(e=>console.error('Scan rappels:',e)),30000).unref();

setInterval(()=>finishDueGiveaways(client).catch(e=>console.error("Giveaway:",e)),30000).unref();
