import {SlashCommandBuilder,ChannelType,PermissionFlagsBits,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
const E=MessageFlags.Ephemeral;
const nomentions={parse:[]};
export const reactionRolesJSON=[new SlashCommandBuilder().setName('rolesreaction').setDescription('Configurer les rôles à obtenir avec des boutons')
 .addSubcommand(s=>s.setName('ajouter').setDescription('Ajouter un rôle au panel').addRoleOption(o=>o.setName('role').setDescription('Rôle à proposer').setRequired(true)).addStringOption(o=>o.setName('description').setDescription('Description du rôle').setMaxLength(80)))
 .addSubcommand(s=>s.setName('retirer').setDescription('Retirer un rôle du panel').addRoleOption(o=>o.setName('role').setDescription('Rôle à retirer').setRequired(true)))
 .addSubcommand(s=>s.setName('publier').setDescription('Publier ou mettre à jour le panel').addChannelOption(o=>o.setName('salon').setDescription('Salon des rôles').addChannelTypes(ChannelType.GuildText).setRequired(true)))
 .addSubcommand(s=>s.setName('liste').setDescription('Voir les rôles disponibles'))].map(c=>c.toJSON());
const state=g=>{const s=getGuild(g.id);s.reactionRoles??={roles:[],channelId:null,messageId:null};return s.reactionRoles;};
const validRole=(guild,role,me)=>role&&role.id!==guild.id&&!role.managed&&role.position<me.roles.highest.position;
export async function publishRolePanel(guild,channel,client){
 const cfg=state(guild),me=await guild.members.fetchMe();
 if(!channel?.isTextBased?.()||!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))throw Error('Permissions insuffisantes pour publier le panel.');
 const choices=cfg.roles.slice(0,20);
 if(!choices.length)throw Error('Aucun rôle configuré. Utilise /rolesreaction ajouter.');
 const rows=[];for(let j=0;j<choices.length;j+=5){
  rows.push(new ActionRowBuilder().addComponents(choices.slice(j,j+5).map(r=>new ButtonBuilder().setCustomId(`ngrole:${r.id}`).setLabel(r.label.slice(0,80)).setStyle(ButtonStyle.Secondary))));
 }
 const embed=new EmbedBuilder().setColor(0x3479ff).setTitle('🎭 Choisissez vos rôles').setDescription('Cliquez sur un bouton pour obtenir ou retirer un rôle. Vous pouvez changer votre choix à tout moment.\n\n'+choices.map(r=>`• **${r.label}** — ${r.description||'Rôle communautaire'}`).join('\n').slice(0,3800));
 let message=null;
 if(cfg.messageId&&cfg.channelId===channel.id)message=await channel.messages.fetch(cfg.messageId).catch(()=>null);
 if(message?.author.id===client.user.id)await message.edit({embeds:[embed],components:rows,allowedMentions:nomentions});
 else {message=await channel.send({embeds:[embed],components:rows,allowedMentions:nomentions});cfg.messageId=message.id;cfg.channelId=channel.id;save();}
 return message;
}
export async function autoRolePanel(guild,client){
 const cfg=state(guild);
 const roles=await guild.roles.fetch(),me=await guild.members.fetchMe();
 if(!cfg.roles.length){
  const names=['membre','joueur','gamer','partenaire','createur','créateur','developpeur','développeur','notifications','evenements','événements'];
  cfg.roles=[...roles.values()].filter(r=>names.some(n=>r.name.toLowerCase().includes(n))&&validRole(guild,r,me)&&!r.permissions.has([PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.BanMembers,PermissionFlagsBits.KickMembers])).slice(0,15).map(r=>({id:r.id,label:r.name,description:'Rôle facultatif'}));
  save();
 }
 const channels=await guild.channels.fetch();
 const channel=[...channels.values()].find(c=>c?.type===ChannelType.GuildText&&['roles','roles-reaction','choisir-ses-roles','auto-roles','role-reaction'].includes(c.name.toLowerCase()));
 if(!channel||!cfg.roles.length)return 'salon ou rôles non disponibles';
 await publishRolePanel(guild,channel,client);return 'panel publié';
}
export async function handleReactionRoles(i){
 const isCommand=i.isChatInputCommand()&&i.commandName==='rolesreaction';
 const isButton=i.isButton()&&i.customId.startsWith('ngrole:');
 if(!isCommand&&!isButton)return false;
 if(!i.inGuild())return true;
 const cfg=state(i.guild);
 if(isButton){
  const roleId=i.customId.slice(7);
  if(!cfg.roles.some(r=>r.id===roleId)){await i.reply({content:'Ce rôle n’est plus proposé.',flags:E});return true;}
  const role=await i.guild.roles.fetch(roleId).catch(()=>null),me=await i.guild.members.fetchMe();
  if(!validRole(i.guild,role,me)||!me.permissions.has(PermissionFlagsBits.ManageRoles)){await i.reply({content:'❌ NexGuard ne peut pas attribuer ce rôle. Vérifiez sa position et les permissions du bot.',flags:E});return true;}
  const member=await i.guild.members.fetch(i.user.id);
  try{
   if(member.roles.cache.has(roleId)){await member.roles.remove(role,'Rôle communautaire retiré par son membre');await i.reply({content:`✅ Rôle **${role.name}** retiré.`,flags:E});}
   else {await member.roles.add(role,'Rôle communautaire choisi par son membre');await i.reply({content:`✅ Rôle **${role.name}** ajouté.`,flags:E});}
  }catch(e){await i.reply({content:`❌ Impossible de modifier le rôle : ${e.message}`,flags:E});}
  return true;
 }
 if(!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Permission Gérer le serveur requise.',flags:E});return true;}
 const sub=i.options.getSubcommand();
 if(sub==='liste'){await i.reply({content:cfg.roles.length?cfg.roles.map(r=>`• ${r.label} — ${r.description||'Sans description'}`).join('\n'):'Aucun rôle. Utilise /rolesreaction ajouter.',flags:E});return true;}
 if(sub==='ajouter'){
  const role=i.options.getRole('role'),me=await i.guild.members.fetchMe();
  if(!validRole(i.guild,role,me)||role.permissions.has([PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.BanMembers,PermissionFlagsBits.KickMembers])){await i.reply({content:'❌ Ce rôle est trop élevé ou possède des permissions sensibles. Choisissez un rôle communautaire ordinaire.',flags:E});return true;}
  if(cfg.roles.length>=20&&!cfg.roles.some(r=>r.id===role.id)){await i.reply({content:'Maximum 20 rôles par panel.',flags:E});return true;}
  cfg.roles=cfg.roles.filter(r=>r.id!==role.id);cfg.roles.push({id:role.id,label:role.name,description:i.options.getString('description')||''});save();
 }else if(sub==='retirer'){cfg.roles=cfg.roles.filter(r=>r.id!==i.options.getRole('role').id);save();}
 if(sub==='publier'){try{const message=await publishRolePanel(i.guild,i.options.getChannel('salon'),i.client);await i.reply({content:`✅ Panel publié : ${message.url}`,flags:E});}catch(e){await i.reply({content:`❌ ${e.message}`,flags:E});}return true;}
 if(cfg.channelId&&cfg.messageId&&cfg.roles.length){
  const channel=await i.guild.channels.fetch(cfg.channelId).catch(()=>null);
  if(channel)await publishRolePanel(i.guild,channel,i.client).catch(()=>{});
 }
 await i.reply({content:`✅ Liste mise à jour (${cfg.roles.length} rôles). ${cfg.channelId?'Panel synchronisé.':'Utilise /rolesreaction publier pour installer le panel.'}`,flags:E});return true;
}
