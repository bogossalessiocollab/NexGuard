import {SlashCommandBuilder,PermissionFlagsBits,MessageFlags} from 'discord.js';
import {getGuild} from './store.js';

export const healthJSON=[
 new SlashCommandBuilder().setName('diagnostic').setDescription('Vérifier la configuration et les permissions de NexGuard'),
 new SlashCommandBuilder().setName('botstats').setDescription('Statistiques et état de fonctionnement du bot')
].map(x=>x.toJSON());

export function diagnosticReport({permissions,config={},guildName='Serveur'}){
 const checks=[
  ['Voir les salons',PermissionFlagsBits.ViewChannel],
  ['Envoyer des messages',PermissionFlagsBits.SendMessages],
  ['Intégrer des liens',PermissionFlagsBits.EmbedLinks],
  ['Gérer les salons (tickets)',PermissionFlagsBits.ManageChannels],
  ['Gérer les messages (modération)',PermissionFlagsBits.ManageMessages],
  ['Gérer les rôles (rôles à réaction)',PermissionFlagsBits.ManageRoles]
 ];
 const lines=checks.map(([label,flag])=>`${permissions?.has(flag)?'✅':'⚠️'} ${label}`);
 lines.push(`🎫 Rôle staff : ${config.staffRole?'configuré':'non configuré'}`);
 lines.push(`📢 Salon des logs : ${config.logs?'configuré':'non configuré'}`);
 return `🛡️ **Diagnostic NexGuard — ${guildName}**\n${lines.join('\n')}\n\nℹ️ Les permissions ci-dessus sont celles du bot au niveau du serveur. Les permissions propres à chaque salon peuvent différer.`;
}
export async function handleHealth(i,client){
 if(!i.isChatInputCommand()||!['diagnostic','botstats'].includes(i.commandName))return false;
 const ephemeral={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
 if(i.commandName==='diagnostic'){
  if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
   await i.reply({...ephemeral,content:'⛔ Le diagnostic est réservé aux membres ayant la permission Gérer le serveur.'});return true;
  }
  const member=i.guild.members.me||await i.guild.members.fetchMe().catch(()=>null);
  const permissions=member?.permissions;
  await i.reply({...ephemeral,content:diagnosticReport({permissions,config:getGuild(i.guildId).config,guildName:i.guild.name}).slice(0,1900)});return true;
 }
 const uptime=Math.floor(process.uptime());
 const memory=Math.round(process.memoryUsage().rss/1024/1024);
 await i.reply({...ephemeral,content:`📊 **NexGuard — État du bot**\n🏓 Latence Discord : ${client.ws.ping} ms\n⏱️ Fonctionnement : ${Math.floor(uptime/3600)} h ${Math.floor(uptime%3600/60)} min\n🌐 Serveurs : ${client.guilds.cache.size}\n💾 Mémoire utilisée : ${memory} Mo\n🎫 Tickets : support humain uniquement\n🔒 Aucune API OpenAI requise.`});return true;
}
