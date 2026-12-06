import {SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder} from 'discord.js';
import {getGuild} from './store.js';

const allowed={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const sectionIds=['overview','security','modules','support'];
export const controlJSON=[
 new SlashCommandBuilder().setName('centre').setDescription('Centre de contrôle interactif de NexGuard'),
 new SlashCommandBuilder().setName('auditserveur').setDescription('Audit rapide des permissions et de la sécurité'),
 new SlashCommandBuilder().setName('etatmodules').setDescription('Voir les modules et les commandes désactivés')
].map(c=>c.toJSON());

export function auditChecks(perms,config={}){
 const checks=[
  ['Lire les salons',PermissionFlagsBits.ViewChannel],
  ['Envoyer des messages',PermissionFlagsBits.SendMessages],
  ['Intégrer des liens',PermissionFlagsBits.EmbedLinks],
  ['Gérer les salons (tickets)',PermissionFlagsBits.ManageChannels],
  ['Gérer les rôles',PermissionFlagsBits.ManageRoles],
  ['Gérer les messages',PermissionFlagsBits.ManageMessages],
  ['Modérer les membres',PermissionFlagsBits.ModerateMembers]
 ];
 const lines=checks.map(([label,flag])=>`${perms?.has(flag)?'✅':'⚠️'} ${label}`);
 lines.push(`${config.staffRole?'✅':'⚠️'} Rôle staff ${config.staffRole?'configuré':'non configuré'}`);
 lines.push(`${config.logs?'✅':'ℹ️'} Salon des logs ${config.logs?'configuré':'non configuré'}`);
 return lines;
}
export function modulesSummary(state={}){
 const config=state.config||{};
 const switches=['automod','antiraid','antispam','games','economy','levels','tickets'];
 const values=switches.map(k=>`${config[k]===false?'🔴':config[k]===true?'🟢':'⚪'} ${k}: ${config[k]===false?'désactivé':config[k]===true?'activé':'défaut'}`);
 const disabled=Object.entries(state.commandSettings||state.disabledCommands||{}).filter(([,v])=>v===false).map(([k])=>k).slice(0,20);
 if(disabled.length)values.push('⛔ Commandes désactivées : '+disabled.join(', '));
 values.push('ℹ️ ⚪ = valeur par défaut ; utilisez /administration ou /module pour modifier les réglages.');
 return values.join('\n');
}
function nav(active){return new ActionRowBuilder().addComponents(sectionIds.map((id,index)=>new ButtonBuilder().setCustomId('ng17:'+id).setLabel(['Vue générale','Sécurité','Modules','Support'][index]).setStyle(active===id?ButtonStyle.Primary:ButtonStyle.Secondary)));}
async function view(i,client,section){
 const s=getGuild(i.guildId);
 let description,title;
 switch(section){
  case 'security':{
   const me=i.guild.members.me||await i.guild.members.fetchMe().catch(()=>null);
   title='🛡️ Audit de sécurité';description=auditChecks(me?.permissions,s.config).join('\n');break;
  }
  case 'modules':title='⚙️ État des modules';description=modulesSummary(s);break;
  case 'support':title='🎫 Support NexGuard';description='Support **100 % humain**, sans conversation automatique.\n• `/ticketpanel publier` : panneau de tickets\n• `/tickets` : gestion des demandes\n• `/updateannonces publier` : publier le patch note\n• `/diagnostic` : vérifier les permissions';break;
  default:title='🚀 Centre de contrôle NexGuard';description=`🏓 Latence : ${client.ws.ping} ms\n🌐 Serveurs : ${client.guilds.cache.size}\n⏱️ Uptime : ${Math.floor(process.uptime()/60)} min\n💾 Mémoire : ${Math.round(process.memoryUsage().rss/1048576)} Mo\n\nChoisissez une rubrique ci-dessous. Aucune modification n'est effectuée depuis ce panel.`;
 }
 const embed=new EmbedBuilder().setColor(0x2677e8).setTitle(title).setDescription(description.slice(0,3900)).setFooter({text:'NexGuard V17.0 • Consultation réservée aux administrateurs'});
 return {embeds:[embed],components:[nav(section)],allowedMentions:{parse:[]}};
}
export async function handleControl(i,client){
 const isCommand=i.isChatInputCommand()&&['centre','auditserveur','etatmodules'].includes(i.commandName);
 const isButton=i.isButton()&&i.customId.startsWith('ng17:');
 if(!isCommand&&!isButton)return false;
 if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
  await i.reply({...allowed,content:'⛔ Accès réservé aux membres autorisés à gérer le serveur.'});return true;
 }
 const section=isButton?i.customId.slice(5):i.commandName==='auditserveur'?'security':i.commandName==='etatmodules'?'modules':'overview';
 if(!sectionIds.includes(section)){await i.reply({...allowed,content:'Rubrique inconnue.'});return true;}
 if(isButton){await i.deferUpdate();await i.editReply(await view(i,client,section));}
 else {await i.deferReply({flags:MessageFlags.Ephemeral});await i.editReply(await view(i,client,section));}
 return true;
}
