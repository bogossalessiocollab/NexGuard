import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder, MessageFlags } from 'discord.js';
import { getGuild, save } from './store.js';
import { VERSION, HISTORY, UPCOMING, MAINTENANCE } from './release.js';
import { announcementChannelId } from './v21.js';

export const updateAnnouncementJSON = [new SlashCommandBuilder()
 .setName('updateannonces').setDescription('Configurer les annonces automatiques des versions')
 .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
 .addSubcommand(s=>s.setName('activer').setDescription('Choisir le salon des annonces')
  .addChannelOption(o=>o.setName('salon').setDescription('Salon de publication').addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setRequired(true))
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
  await i.reply({content:s.config.updateAnnouncementsChannel?`📢 Salon : <#${s.config.updateAnnouncementsChannel}>\nMention @everyone : ${s.config.updateAnnouncementsEveryone?'oui':'non'}\nDernière version annoncée : ${s.config.updateAnnouncementsLastVersion||'aucune'}`:(s.config.updateAnnouncementsDisabled?'Annonces automatiques désactivées.':`📢 Aucun salon choisi : les patch notes vont dans le salon système, sinon dans un salon comme #annonces ou #général${s.config.updateAnnouncementsLastChannel?` (dernier envoi : <#${s.config.updateAnnouncementsLastChannel}>)`:''}. Choisis un salon avec /updateannonces activer ou coupe-les avec /updateannonces desactiver.`),flags:MessageFlags.Ephemeral});return true;
 }
 if(sub==='publier'){
  if(!s.config.updateAnnouncementsChannel){await i.reply({content:'❌ Configure d’abord /updateannonces activer.',flags:MessageFlags.Ephemeral});return true;}
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const result=await announceReleaseToGuild(i.guild,VERSION,true);
  await i.editReply({content:result?'✅ Annonce de la version actuelle publiée sans mention.':'❌ Publication impossible : vérifie le salon et les permissions du bot (Voir le salon, Envoyer des messages, Intégrer des liens).'});return true;
 }
 if(sub==='desactiver'){
  delete s.config.updateAnnouncementsChannel;delete s.config.updateAnnouncementsEveryone;s.config.updateAnnouncementsDisabled=true;save();
  await i.reply({content:'✅ Annonces automatiques désactivées sur ce serveur.',flags:MessageFlags.Ephemeral});return true;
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

// V24 : ordre de préférence des salons pour qu'AUCUN serveur ne rate un patch note.
const PREFERRED=/annonce|news|nouveaut|update|mise-?a-?jour|g[eé]n[eé]ral|general|chat|discussion|bienvenue|accueil|lobby/i;
export function rankAnnouncementChannels(cfg,guild,channels){
 if(cfg?.updateAnnouncementsDisabled)return [];
 const ids=[];const add=id=>{if(id&&!ids.includes(id))ids.push(id);};
 add(cfg?.updateAnnouncementsChannel);add(guild?.systemChannelId);
 const text=channels.filter(c=>c.text&&c.canSend).sort((a,b)=>a.position-b.position);
 for(const c of text.filter(c=>PREFERRED.test(c.name)))add(c.id);
 for(const c of text)add(c.id);
 return ids;
}
export async function announceReleaseToGuild(guild, version=VERSION, force=false){
 const s=getGuild(guild.id), cfg=s.config;
 if(cfg.updateAnnouncementsDisabled||(!force&&cfg.updateAnnouncementsLastVersion===version))return false;
 const me=await guild.members.fetchMe().catch(()=>null);if(!me)return false;
 const need=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks];
 const all=await guild.channels.fetch().catch(()=>guild.channels.cache);
 const list=[...(all?.values?.()||[])].filter(Boolean).map(c=>({id:c.id,name:c.name||'',position:c.rawPosition??c.position??0,text:c.type===ChannelType.GuildText||c.type===ChannelType.GuildAnnouncement,canSend:Boolean(c.permissionsFor?.(me)?.has(need))}));
 const ids=rankAnnouncementChannels(cfg,guild,list).slice(0,8);
 for(const id of ids){
  const channel=await guild.channels.fetch(id).catch(()=>null);
  if(!channel?.isTextBased?.()||typeof channel.send!=='function'||!channel.permissionsFor?.(me)?.has(need))continue;
  try{
   await channel.send({content:'📢 **Nouvelle mise à jour NexGuard !**',embeds:[releaseAnnouncement(version)],allowedMentions:{parse:[]}});
   cfg.updateAnnouncementsLastVersion=version;cfg.updateAnnouncementsLastChannel=channel.id;save();
   console.log(`Patch note V${version} publié sur ${guild.name} (#${channel.name})`);return true;
  }catch(e){console.warn(`Patch note : envoi refusé dans ${guild.id}/${channel.id} : ${e.message}`);}
 }
 console.warn(`Patch note V${version} impossible sur ${guild.name} (${guild.id}) : aucun salon où NexGuard peut écrire.`);return false;
}

export async function announceReleaseToAll(client,version=VERSION){
 let ok=0,total=0;
 for(const guild of client.guilds.cache.values()){const s=getGuild(guild.id);if(s.config?.updateAnnouncementsLastVersion===version||s.config?.updateAnnouncementsDisabled)continue;total++;if(await announceReleaseToGuild(guild,version).catch(()=>false))ok++;await new Promise(r=>setTimeout(r,1500));}
 if(total)console.log(`Patch note V${version} : ${ok}/${total} serveur(s) restant(s) atteint(s).`);
}

// Publish each upcoming release announcement at most once per guild and version.
// V24.1 : les annonces « à venir » suivent le même chemin que les patch notes (tous les serveurs).
async function announcementTargets(guild,cfg){
 const me=await guild.members.fetchMe().catch(()=>null);if(!me)return {me:null,ids:[]};
 const need=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks];
 const all=await guild.channels.fetch().catch(()=>guild.channels.cache);
 const list=[...(all?.values?.()||[])].filter(Boolean).map(c=>({id:c.id,name:c.name||'',position:c.rawPosition??c.position??0,text:c.type===ChannelType.GuildText||c.type===ChannelType.GuildAnnouncement,canSend:Boolean(c.permissionsFor?.(me)?.has(need))}));
 return {me,need,ids:rankAnnouncementChannels(cfg,guild,list).slice(0,8)};
}
export async function announceUpcomingToGuild(guild){
 const state=getGuild(guild.id), cfg=state.config;
 cfg.updateAnnouncementsUpcomingSent ??= [];
 const todo=UPCOMING.filter(u=>!u.silent&&!cfg.updateAnnouncementsUpcomingSent.includes(u.version));// silent : visible dans /updates, sans message sur les serveurs
 if(!todo.length||cfg.updateAnnouncementsDisabled)return 0;
 const {me,need,ids}=await announcementTargets(guild,cfg);if(!me)return 0;
 let channel=null;
 for(const id of [cfg.updateAnnouncementsChannel,cfg.updateAnnouncementsLastChannel,...ids].filter(Boolean)){const c=await guild.channels.fetch(id).catch(()=>null);if(c?.isTextBased?.()&&typeof c.send==='function'&&c.permissionsFor?.(me)?.has(need)){channel=c;break;}}
 if(!channel){console.warn(`Annonce « à venir » impossible sur ${guild.name} : aucun salon où NexGuard peut écrire.`);return 0;}
 let published=0;
 // Plusieurs annonces d'un coup : un seul message récapitulatif, pour ne pas inonder le salon.
 if(todo.length>2){
  const embed=new EmbedBuilder().setColor(0xf1c40f).setTitle(`📅 Feuille de route — ${todo.length} mises à jour à venir`)
   .setDescription((todo.map(u=>`**V${u.version.split('.')[0]} — ${u.title}**\n${u.details.split('\n')[0]}`).join('\n\n')+'\n\n⚠️ Ces versions ne sont **pas encore disponibles** : elles arrivent une par une dans les prochains jours. Détails : `/updates`.').slice(0,4000))
   .setFooter({text:'BGYT INC GAME STUDIO™ • Annonce officielle'}).setTimestamp();
  try{await channel.send({content:'📢 **Mises à jour à venir !**',embeds:[embed],allowedMentions:{parse:[]}});cfg.updateAnnouncementsUpcomingSent.push(...todo.map(u=>u.version));save();return todo.length;}
  catch(e){console.error(`Annonce future impossible (${guild.id}):`,e.message);return 0;}
 }
 for(const upcoming of todo){
  const embed=new EmbedBuilder().setColor(0xf1c40f)
   .setTitle(`📅 À venir — NexGuard V${upcoming.version}`)
   .setDescription(`**${upcoming.title}**\n\n${upcoming.details}\n\n⚠️ Cette version n'est **pas encore disponible**.`)
   .setFooter({text:'BGYT INC GAME STUDIO™ • Annonce officielle'}).setTimestamp();
  try{
   await channel.send({content:'📢 **Mise à jour à venir !**',embeds:[embed],allowedMentions:{parse:[]}});
   cfg.updateAnnouncementsUpcomingSent.push(upcoming.version);save();published++;
  }catch(e){console.error(`Annonce future impossible (${guild.id}):`,e.message);break;}
 }
 return published;
}

/** Annonce de maintenance (une seule fois par id et par serveur). */
export function pendingMaintenance(cfg,list=MAINTENANCE){cfg.maintenanceSent??=[];return list.filter(m=>m?.id&&!cfg.maintenanceSent.includes(m.id));}
export function maintenanceEmbed(m){
 return new EmbedBuilder().setColor(0xe67e22).setTitle(`🛠️ Maintenance — ${m.title}`.slice(0,256))
  .setDescription(`${m.when?`🕒 **Quand :** ${m.when}\n`:''}${m.duration?`⏱️ **Durée prévue :** ${m.duration}\n`:''}\n${m.details||''}\n\nPendant la maintenance, NexGuard peut ne pas répondre pendant quelques minutes. Merci de votre patience !`.slice(0,4000))
  .setFooter({text:'BGYT INC GAME STUDIO™ • Annonce officielle'}).setTimestamp();
}
export async function announceMaintenanceToGuild(guild){
 const cfg=getGuild(guild.id).config;const todo=pendingMaintenance(cfg);
 if(!todo.length||cfg.updateAnnouncementsDisabled)return 0;
 const {me,need,ids}=await announcementTargets(guild,cfg);if(!me)return 0;
 let channel=null;
 for(const id of [cfg.updateAnnouncementsChannel,cfg.updateAnnouncementsLastChannel,...ids].filter(Boolean)){const c=await guild.channels.fetch(id).catch(()=>null);if(c?.isTextBased?.()&&typeof c.send==='function'&&c.permissionsFor?.(me)?.has(need)){channel=c;break;}}
 if(!channel)return 0;
 let n=0;
 for(const m of todo){try{await channel.send({content:'🛠️ **Maintenance de NexGuard**',embeds:[maintenanceEmbed(m)],allowedMentions:{parse:[]}});cfg.maintenanceSent.push(m.id);if(cfg.maintenanceSent.length>50)cfg.maintenanceSent.shift();save();n++;}catch(e){console.error(`Annonce de maintenance impossible (${guild.id}):`,e.message);break;}}
 return n;
}
export async function announceMaintenanceToAll(client){
 let n=0;for(const guild of client.guilds.cache.values()){const k=await announceMaintenanceToGuild(guild).catch(()=>0);if(k){n++;await new Promise(r=>setTimeout(r,1500));}}
 if(n)console.log(`Annonce de maintenance publiée sur ${n} serveur(s).`);
}
export async function announceUpcomingToAll(client){
 await announceMaintenanceToAll(client).catch(e=>console.error('Maintenance:',e.message));
 let n=0;for(const guild of client.guilds.cache.values()){const k=await announceUpcomingToGuild(guild).catch(()=>0);if(k){n++;await new Promise(r=>setTimeout(r,1500));}}
 if(n)console.log(`Annonces « à venir » publiées sur ${n} serveur(s).`);
}
