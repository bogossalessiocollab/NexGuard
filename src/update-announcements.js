import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder, MessageFlags } from 'discord.js';
import { getGuild, save } from './store.js';
import { VERSION, HISTORY, UPCOMING } from './release.js';
import { announcementChannelId } from './v21.js';

export const updateAnnouncementJSON = [new SlashCommandBuilder()
 .setName('updateannonces').setDescription('Configurer les annonces automatiques des versions')
 .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
 .addSubcommand(s=>s.setName('activer').setDescription('Choisir le salon des annonces')
  .addChannelOption(o=>o.setName('salon').setDescription('Salon de publication').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addBooleanOption(o=>o.setName('mentionner_tous').setDescription('Mentionner @everyone à chaque version ? (non par défaut)')))
 .addSubcommand(s=>s.setName('desactiver').setDescription('Désactiver les annonces automatiques'))
 .addSubcommand(s=>s.setName('statut').setDescription('Afficher la configuration actuelle'))
 .addSubcommand(s=>s.setName('publier').setDescription('Publier maintenant la version actuelle, sans mention'))
 .toJSON()];

export function releaseAnnouncement(version=VERSION){
 const release=HISTORY.find(r=>r.version===version);
 if(!release)throw new Error(`Version sans historique : ${version}`);
 return new EmbedBuilder().setColor(0x5865f2).setTitle(`🚀 NexGuard V${release.version} — Mise à jour officielle`)
  .setDescription(`**${release.title}**\n\n**Correctifs et améliorations :**\n${release.changes.map(c=>'• '+c).join('\n')}`.slice(0,4096))
  .addFields({name:'📜 Historique',value:'Utilisez `/changelog` pour consulter les versions précédentes.'},
   {name:'📅 Prochaines mises à jour',value:'Utilisez `/updates` pour voir les annonces officielles.'})
  .setFooter({text:'BGYT INC GAME STUDIO™ • NexGuard'}).setTimestamp();
}

export async function handleUpdateAnnouncement(i){
 if(!i.isChatInputCommand()||i.commandName!=='updateannonces')return false;
 if(!i.inGuild()||!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
  await i.reply({content:'Permission Gérer le serveur requise.',flags:MessageFlags.Ephemeral});return true;
 }
 const s=getGuild(i.guildId),sub=i.options.getSubcommand();
 if(sub==='statut'){
  await i.reply({content:s.config.updateAnnouncementsChannel?`📢 Salon : <#${s.config.updateAnnouncementsChannel}>\nMention @everyone : ${s.config.updateAnnouncementsEveryone?'oui':'non'}\nDernière version annoncée : ${s.config.updateAnnouncementsLastVersion||'aucune'}`:(s.config.updateAnnouncementsDisabled?'Annonces automatiques désactivées.':`📢 Aucun salon choisi : les patch notes vont dans le salon système${i.guild.systemChannelId?` (<#${i.guild.systemChannelId}>)`:' (aucun salon système défini)'}. Choisis un salon avec /updateannonces activer ou coupe-les avec /updateannonces desactiver.`),flags:MessageFlags.Ephemeral});return true;
 }
 if(sub==='publier'){
  if(!s.config.updateAnnouncementsChannel){await i.reply({content:'❌ Configure d’abord /updateannonces activer.',flags:MessageFlags.Ephemeral});return true;}
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const result=await announceReleaseToGuild(i.guild,VERSION,true);
  await i.editReply({content:result?'✅ Annonce de la version actuelle publiée sans mention.':'❌ Publication impossible : vérifie le salon et les permissions du bot (Voir le salon, Envoyer des messages, Intégrer des liens).'});return true;
 }
 if(sub==='desactiver'){
  delete s.config.updateAnnouncementsChannel;delete s.config.updateAnnouncementsEveryone;s.config.updateAnnouncementsDisabled=true;save();
  await i.reply({content:'✅ Annonces automatiques désactivées (y compris dans le salon système).',flags:MessageFlags.Ephemeral});return true;
 }
 const channel=i.options.getChannel('salon');
 const me=await i.guild.members.fetchMe();
 const perms=channel.permissionsFor(me);
 if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])){
  await i.reply({content:'❌ NexGuard doit pouvoir voir le salon, envoyer des messages et intégrer des liens.',flags:MessageFlags.Ephemeral});return true;
 }
 s.config.updateAnnouncementsChannel=channel.id;delete s.config.updateAnnouncementsDisabled;
 s.config.updateAnnouncementsEveryone=false; // Politique sans mentions pour les annonces de versions.
 // Publier immédiatement la version courante à l'activation, puis mémoriser seulement après succès.
 save();
 await i.deferReply({flags:MessageFlags.Ephemeral});
 const published=await announceReleaseToGuild(i.guild,VERSION,true);
 await i.editReply({content:published?`✅ Annonces activées dans <#${channel.id}>. Le patch note V${VERSION} vient d'être publié. Les prochaines versions seront annoncées automatiquement, sans mention.`:`⚠️ Salon enregistré : <#${channel.id}>, mais le patch note n'a pas pu être envoyé. Vérifie les permissions de NexGuard puis utilise /updateannonces publier.`});
 await announceUpcomingToGuild(i.guild);return true;
}

export async function announceReleaseToGuild(guild, version=VERSION, force=false){
 const s=getGuild(guild.id), cfg=s.config;
 // V21 : sans salon configuré, publication dans le salon système (sauf si les annonces ont été désactivées).
 const targetId=announcementChannelId(cfg,guild);
 if(!targetId||(!force&&cfg.updateAnnouncementsLastVersion===version))return false;
 const channel=await guild.channels.fetch(targetId).catch(()=>null);
 if(!channel?.isTextBased?.()||!channel.send){console.warn(`Annonce impossible : salon introuvable ou non textuel (${guild.id})`);return false;}
 const content='📢 **Nouvelle mise à jour NexGuard !**';
 try{
  const me=await guild.members.fetchMe().catch(()=>null);
  const perms=me&&channel.permissionsFor(me);
  if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])){console.warn(`Patch note : permissions insuffisantes dans ${guild.id}/${channel.id}`);return false;}
  await channel.send({content,embeds:[releaseAnnouncement(version)],allowedMentions:{parse:[]}});
  cfg.updateAnnouncementsLastVersion=version;save();return true;
 }catch(e){console.error(`Annonce de mise à jour impossible (${guild.id}):`,e.message);return false;}
}

export async function announceReleaseToAll(client,version=VERSION){
 for(const guild of client.guilds.cache.values())await announceReleaseToGuild(guild,version);
}

// Publish each upcoming release announcement at most once per guild and version.
export async function announceUpcomingToGuild(guild){
 const state=getGuild(guild.id), cfg=state.config;
 if(!cfg.updateAnnouncementsChannel || !UPCOMING.length)return 0;
 const channel=await guild.channels.fetch(cfg.updateAnnouncementsChannel).catch(()=>null);
 if(!channel?.isTextBased?.() || typeof channel.send!=='function')return 0;
 cfg.updateAnnouncementsUpcomingSent ??= [];
 let published=0;
 for(const upcoming of UPCOMING){
  if(cfg.updateAnnouncementsUpcomingSent.includes(upcoming.version))continue;
  const embed=new EmbedBuilder().setColor(0xf1c40f)
   .setTitle(`📅 À venir — NexGuard V${upcoming.version}`)
   .setDescription(`**${upcoming.title}**\n\n${upcoming.details}\n\n⚠️ Cette version n'est **pas encore disponible**.`)
   .setFooter({text:'BGYT INC GAME STUDIO™ • Annonce officielle'}).setTimestamp();
  try{
   await channel.send({content:'📢 **Mise à jour à venir !**',embeds:[embed],allowedMentions:{parse:[]}});
   cfg.updateAnnouncementsUpcomingSent.push(upcoming.version);save();published++;
  }catch(e){console.error(`Annonce future impossible (${guild.id}):`,e.message);}
 }
 return published;
}
export async function announceUpcomingToAll(client){
 for(const guild of client.guilds.cache.values())await announceUpcomingToGuild(guild);
}
