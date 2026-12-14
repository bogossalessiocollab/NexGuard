import {SlashCommandBuilder,PermissionFlagsBits,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {archiveTicket,bumpStaffStat} from './v21.js';
const categories={partenariat:'🤝 Partenariat',question:'❓ Question',signalement:'🚨 Signalement',moderation:'🛡️ Modération',projet:'💻 Commander un projet',autre:'📩 Autre'};
const priorities={faible:'🟢 Faible',moyen:'🟡 Moyen',urgent:'🔴 Urgent'};
const ephemeral={flags:MessageFlags.Ephemeral};
// Discord emoji use varying UTF-16 lengths; never slice a fixed number of characters.
const displayLabel=label=>label.substring(label.indexOf(' ')+1).trim();
const btn=(id,label,style)=>new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row=(...buttons)=>new ActionRowBuilder().addComponents(...buttons);
const staff=(i,s)=>i.user.id===i.guild.ownerId||i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)||Boolean(s.config.staffRole&&i.member.roles.cache.has(s.config.staffRole));
const admin=i=>i.user.id===i.guild.ownerId||i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
const alert=async(i,s,message)=>{const id=s.config.ticketLogs||s.config.logs;if(!id)return;const c=await i.guild.channels.fetch(id).catch(()=>null);if(c?.isTextBased?.())await c.send({content:message,allowedMentions:{parse:[]}}).catch(()=>{});};
export const ticketV3JSON=[new SlashCommandBuilder().setName('ticketpanel').setDescription('Configurer et publier le panel de tickets')
 .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
 .addSubcommand(s=>s.setName('staff').setDescription('Définir le rôle de support').addRoleOption(o=>o.setName('role').setDescription('Rôle staff').setRequired(true)))
 .addSubcommand(s=>s.setName('logs').setDescription('Définir le salon des journaux').addChannelOption(o=>o.setName('salon').setDescription('Salon').addChannelTypes(ChannelType.GuildText).setRequired(true)))
 .addSubcommand(s=>s.setName('publier').setDescription('Publier le panel dans un salon').addChannelOption(o=>o.setName('salon').setDescription('Salon public').addChannelTypes(ChannelType.GuildText).setRequired(true)))
 .addSubcommand(s=>s.setName('statut').setDescription('Afficher la configuration'))
 .toJSON()];
export async function handleTicketV3(i,client){
 if(!i.inGuild())return false;
 const s=getGuild(i.guildId);s.tickets??={};s.config??={};
 if(i.isChatInputCommand()&&i.commandName==='ticketpanel'){
  if(!admin(i)){await i.reply({content:'Permission Gérer le serveur requise.',...ephemeral});return true;}
  const sub=i.options.getSubcommand();
  if(sub==='staff'){const r=i.options.getRole('role');if(r.id===i.guild.id){await i.reply({content:'Choisis un rôle staff, pas @everyone.',...ephemeral});return true;}s.config.staffRole=r.id;save();await i.reply({content:`Rôle staff défini : ${r}`,allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='logs'){s.config.ticketLogs=i.options.getChannel('salon').id;save();await i.reply({content:'Salon de journaux enregistré.',...ephemeral});return true;}
  if(sub==='statut'){await i.reply({content:`Rôle staff : ${s.config.staffRole?`<@&${s.config.staffRole}>`:'non défini'}\nLogs : ${s.config.ticketLogs?`<#${s.config.ticketLogs}>`:'non défini'}`,allowedMentions:{parse:[]},...ephemeral});return true;}
  if(!s.config.staffRole){await i.reply({content:'Configure d’abord le rôle avec /ticketpanel staff.',...ephemeral});return true;}
  const channel=i.options.getChannel('salon');const embed=new EmbedBuilder().setColor(0x1976ff).setTitle('🛡️ NexGuard | Centre de support').setDescription('Bienvenue au support BGYT INC GAME STUDIO™. Cliquez sur le bouton pour choisir votre catégorie, votre priorité, décrire votre demande et contacter directement notre équipe humaine.').setFooter({text:'NexGuard • Support officiel'});
  await channel.send({embeds:[embed],components:[row(btn('ng:open','🎫 Ouvrir un ticket',ButtonStyle.Primary))]});await i.reply({content:`Panel publié dans ${channel}.`,...ephemeral});return true;
 }
 if(!i.isButton()&&!i.isStringSelectMenu()&&!i.isModalSubmit())return false;
 if(!i.customId.startsWith('ng:'))return false;
 try{
  if(i.customId==='ng:open'){
   const existing=Object.entries(s.tickets).find(([,t])=>t.owner===i.user.id&&t.status!=='closed');
   if(existing){await i.reply({content:`Tu as déjà un ticket : <#${existing[0]}>`,...ephemeral});return true;}
   const select=new StringSelectMenuBuilder().setCustomId('ng:category').setPlaceholder('Choisir la catégorie').addOptions(Object.entries(categories).map(([value,label])=>({label:displayLabel(label),value,emoji:label.split(' ')[0]})));
   await i.reply({content:'**Étape 1/3 — Choisis le motif du ticket**',components:[new ActionRowBuilder().addComponents(select)],...ephemeral});return true;
  }
  if(i.customId==='ng:category'){
   const cat=i.values[0];if(!categories[cat]){await i.reply({content:'Catégorie invalide, recommence depuis le panel.',...ephemeral});return true;}const select=new StringSelectMenuBuilder().setCustomId(`ng:priority:${cat}`).setPlaceholder('Choisir la priorité').addOptions(Object.entries(priorities).map(([value,label])=>({label:displayLabel(label),value,emoji:label.split(' ')[0]})));
   await i.update({content:`**Étape 2/3 — ${categories[cat]}**\nChoisis la priorité.`,components:[new ActionRowBuilder().addComponents(select)]});return true;
  }
  if(i.customId.startsWith('ng:priority:')){
   const cat=i.customId.split(':')[2],p=i.values[0];if(!categories[cat]||!priorities[p]){await i.reply({content:'Choix invalide, recommence depuis le panel.',...ephemeral});return true;}
   const {ModalBuilder,TextInputBuilder,TextInputStyle}=await import('discord.js');
   const modal=new ModalBuilder().setCustomId(`ng:submit:${cat}:${p}`).setTitle('Étape 3/3 — Ta demande');
   modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Pourquoi ouvres-tu ce ticket ?').setStyle(TextInputStyle.Paragraph).setMinLength(5).setMaxLength(1000).setRequired(true)));
   await i.showModal(modal);return true;
  }
  if(i.customId.startsWith('ng:submit:')){
   const [, ,cat,p]=i.customId.split(':');const reason=i.fields.getTextInputValue('reason');
   if(!categories[cat]||!priorities[p]){await i.reply({content:'Choix invalide.',...ephemeral});return true;}
   // V12: un seul interlocuteur : le staff humain. Aucun menu IA.
   await createHumanTicket(i,client,s,{cat,p,reason});return true;
  }
  // Compatibilité : anciens menus de sélection encore visibles dans Discord.
  if(i.customId==='ng:contact'){
   await i.reply({content:'Le support automatique a été supprimé. Ouvre un nouveau ticket depuis le panel : seul le staff répond désormais.',...ephemeral});return true;
  }
  async function createHumanTicket(i,client,s,draft){
   await i.deferReply(ephemeral);
   const {cat,p,reason}=draft,contact='staff';

   if(!categories[cat]||!priorities[p]){await i.editReply('Choix invalide.');return true;}
   if(Object.values(s.tickets).some(t=>t.owner===i.user.id&&t.status!=='closed')){await i.editReply('Tu as déjà un ticket ouvert.');return true;}
   const bot=await i.guild.members.fetchMe();
   if(!bot.permissions.has(PermissionFlagsBits.ManageChannels)){await i.editReply('Le bot a besoin de la permission Gérer les salons.');return true;}
   const overwrites=[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.EmbedLinks]}];
   if(s.config.staffRole){const r=await i.guild.roles.fetch(s.config.staffRole).catch(()=>null);if(r)overwrites.push({id:r.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]});}
   const c=await i.guild.channels.create({name:`ticket-${cat}-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,90),type:ChannelType.GuildText,permissionOverwrites:overwrites,reason:'NexGuard ticket'});
   s.tickets[c.id]={owner:i.user.id,category:cat,priority:p,reason,contact:'staff',created:Date.now(),status:'open',claimedBy:null};save();
   const embed=new EmbedBuilder().setColor(p==='urgent'?0xed4245:p==='moyen'?0xfee75c:0x57f287).setTitle('🎫 NexGuard — Nouveau ticket').addFields({name:'Demandeur',value:`<@${i.user.id}>`,inline:true},{name:'Catégorie',value:categories[cat],inline:true},{name:'Priorité',value:priorities[p],inline:true},{name:'Description',value:reason},{name:'Contact',value:'👥 Staff humain',inline:true},{name:'Statut',value:'🟡 En attente'}).setTimestamp().setFooter({text:'BGYT INC GAME STUDIO™'});
   await c.send({content:s.config.staffRole?`<@&${s.config.staffRole}> • Nouveau ticket ${p==='urgent'?'🚨 URGENT':''}`:'🎫 Nouveau ticket — en attente du staff humain.',allowedMentions:{roles:s.config.staffRole?[s.config.staffRole]:[]},embeds:[embed],components:[row(btn('ng:claim','Prendre en charge',ButtonStyle.Success),btn('ng:close','Fermer',ButtonStyle.Danger))]});
   if(cat==='partenariat'){await c.send({content:'🤝 **Partenariats NexGuard**\nIl n’y a **aucun minimum de membres** pour proposer un partenariat. Tu peux partager ici ta **publicité**, ton **lien d’invitation Discord** et une courte présentation de ton serveur. Le staff étudiera ta demande avant toute validation.',allowedMentions:{parse:[]}});}
   await alert(i,s,`Ticket ouvert : ${c.name} • ${i.user.tag} • ${cat} • ${p}`);await i.editReply(`Ton ticket a été créé : ${c}. Un membre du staff te répondra.`);return true;
  }
  const t=s.tickets[i.channelId];if(!t){await i.reply({content:'Ce salon ne correspond pas à un ticket actif.',...ephemeral});return true;}
  if(i.customId==='ng:human'){
   // Boutons historiques : aucun retour vers un assistant automatique.
   await i.reply({content:'👥 Ce ticket est désormais pris en charge uniquement par le staff humain.',...ephemeral});return true;
  }
  if(i.customId==='ng:claim'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   if(t.claimedBy){await i.reply({content:`Déjà pris en charge par <@${t.claimedBy}>.`,...ephemeral});return true;}
   t.claimedBy=i.user.id;t.status='claimed';save();bumpStaffStat(i.guildId,i.user.id,'claimed');await i.reply({content:`✅ Ticket pris en charge par <@${i.user.id}>.`});await alert(i,s,`Ticket ${i.channel.name} pris en charge par ${i.user.tag}`);return true;
  }
  if(i.customId==='ng:close'){
   if(t.owner!==i.user.id&&!staff(i,s)){await i.reply({content:'Tu ne peux pas fermer ce ticket.',...ephemeral});return true;}
   try{await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:false});}catch(e){await i.reply({content:'Impossible de fermer : NexGuard doit avoir la permission Gérer les salons.',...ephemeral});return true;}
   t.status='closed';t.closedAt=Date.now();t.closedBy=i.user.id;save();if(i.user.id!==t.owner)bumpStaffStat(i.guildId,i.user.id,'closed');
   await i.reply({content:'🔒 Ticket fermé. Le staff peut le rouvrir ou le supprimer.',components:[row(btn('ng:reopen','Réouvrir',ButtonStyle.Success),btn('ng:delete','Supprimer',ButtonStyle.Danger))]});await alert(i,s,`Ticket ${i.channel.name} fermé par ${i.user.tag}`);return true;
  }
  if(i.customId==='ng:reopen'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:true});t.status='open';save();await i.reply({content:'🔓 Ticket réouvert.',components:[row(btn('ng:claim','Prendre en charge',ButtonStyle.Success),btn('ng:close','Fermer',ButtonStyle.Danger))]});return true;
  }
  if(i.customId==='ng:delete'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   await i.reply({content:'Archivage puis suppression du salon…',...ephemeral});await archiveTicket(i.channel,t,i.user.id).catch(()=>{});await alert(i,s,`Ticket ${i.channel.name} supprimé par ${i.user.tag}`);await i.channel.delete('Suppression ticket NexGuard');delete s.tickets[i.channelId];save();return true;
  }
 }catch(e){console.error('Tickets v3:',e);if(i.deferred||i.replied)await i.followUp({content:'Une erreur est survenue. Vérifie les permissions et la console.',...ephemeral}).catch(()=>{});else await i.reply({content:'Une erreur est survenue. Vérifie les permissions et la console.',...ephemeral}).catch(()=>{});return true;}
 return false;
}
