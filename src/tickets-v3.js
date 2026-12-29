import {SlashCommandBuilder,PermissionFlagsBits,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {archiveTicket,bumpStaffStat} from './v21.js';
import {suggestFaq,queuePosition,refreshQueue} from './tickets-faq.js';
import {limitFor,OFFICIAL_GUILD} from './exclusive.js';
import {parseDays,isSupportOpen,hoursText,computeReport,reportEmbed} from './tickets-plus.js';
import {handleTicketTools,ticketButtons,nextTicketNumber,ratingRow,ratingAverage,DEFAULT_REPLIES,archiveHistory} from './ticket-tools.js';
// Serveur BGYT INC GAME STUDIO™ uniquement : message automatique des tickets « Commander un projet ».
export const PROJECT_MESSAGE="👋 Bonjour {client}, merci pour ta demande !\n\n💻 **Pour préparer ton devis, réponds ici à ces questions :**\n1. Roblox ou Unreal Engine 5 ?\n2. Quel type de jeu ? (tycoon, simulator, obby…)\n3. Décris ton idée en quelques phrases\n4. Un jeu qui t'inspire ?\n5. Ton budget ?\n6. Ta date limite ?\n7. Qui t'a parrainé ? (pseudo, ou « personne »)\n\n📎 Tu peux aussi envoyer des images ou des croquis.\n\n📌 **Ensuite :**\n• Un membre de l'équipe étudie ta demande\n• Tu reçois un devis avec le prix, le contenu et le délai\n• On commence seulement quand tu as accepté le devis\n\n⚠️ Moins de 18 ans : il faut l'accord d'un parent avant de payer.\n🔒 Ne donne jamais ton mot de passe, même à l'équipe.";
export function projectTicketMessage(guildId,cat,userId){if(String(guildId)!==OFFICIAL_GUILD||cat!=='projet'||!userId)return null;return {content:PROJECT_MESSAGE.replace('{client}',`<@${userId}>`),allowedMentions:{parse:[],users:[String(userId)]}};}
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
 .addSubcommand(s=>s.setName('categorie').setDescription('Catégorie Discord où créer les tickets').addChannelOption(o=>o.setName('categorie').setDescription('Catégorie (vide = aucune)').addChannelTypes(ChannelType.GuildCategory)))
 .addSubcommand(s=>s.setName('personnaliser').setDescription('Titre, texte et couleur du panel').addStringOption(o=>o.setName('titre').setDescription('Titre du panel').setMaxLength(100)).addStringOption(o=>o.setName('texte').setDescription('Texte du panel').setMaxLength(1500)).addStringOption(o=>o.setName('couleur').setDescription('Couleur hexadécimale, ex. #2f7bff').setMaxLength(7)))
 .addSubcommand(s=>s.setName('escalade').setDescription('Rôle appelé quand le staff escalade un ticket').addRoleOption(o=>o.setName('role').setDescription('Rôle des responsables (vide = retirer)')))
 .addSubcommand(s=>s.setName('questions').setDescription('Questions posées à l’ouverture pour une catégorie (vide = aucune)').addStringOption(o=>o.setName('categorie').setDescription('Catégorie').setRequired(true).addChoices(...Object.entries(categories).map(([value,label])=>({name:displayLabel(label),value})))).addStringOption(o=>o.setName('question1').setDescription('Question 1 (45 caractères max)').setMaxLength(45)).addStringOption(o=>o.setName('question2').setDescription('Question 2').setMaxLength(45)).addStringOption(o=>o.setName('question3').setDescription('Question 3').setMaxLength(45)).addStringOption(o=>o.setName('question4').setDescription('Question 4').setMaxLength(45)))
 .addSubcommand(s=>s.setName('horaires').setDescription('Horaires du support (sans option = toujours ouvert)').addIntegerOption(o=>o.setName('debut').setDescription('Heure d’ouverture (0-23)').setMinValue(0).setMaxValue(23)).addIntegerOption(o=>o.setName('fin').setDescription('Heure de fermeture (1-24)').setMinValue(1).setMaxValue(24)).addStringOption(o=>o.setName('jours').setDescription('Jours : lun-ven, tous, sam-dim, lun,mer,ven…').setMaxLength(40)).addStringOption(o=>o.setName('message').setDescription('Message hors horaires').setMaxLength(500)))
 .addSubcommand(s=>s.setName('rapport').setDescription('Voir le rapport du support des 7 derniers jours').addBooleanOption(o=>o.setName('automatique').setDescription('Envoyer aussi le rapport chaque lundi ? (oui par défaut)')))
 .addSubcommand(s=>s.setName('listenoire').setDescription('Bloquer ou débloquer un membre des tickets (sans membre = voir la liste)').addUserOption(o=>o.setName('membre').setDescription('Membre')).addStringOption(o=>o.setName('raison').setDescription('Raison').setMaxLength(200)))
 .addSubcommand(s=>s.setName('limite').setDescription('Nombre de tickets ouverts en même temps par membre').addIntegerOption(o=>o.setName('nombre').setDescription('1 à 5 (10 sur les serveurs partenaires)').setRequired(true).setMinValue(1).setMaxValue(10)))
 .addSubcommand(s=>s.setName('reponses').setDescription('Réponses rapides du staff : ajouter, supprimer ou voir').addStringOption(o=>o.setName('ajouter').setDescription('Nouvelle réponse rapide').setMaxLength(500)).addIntegerOption(o=>o.setName('supprimer').setDescription('Numéro à supprimer').setMinValue(1).setMaxValue(25)))
 .toJSON()];
export async function handleTicketV3(i,client){
 if(!i.inGuild())return false;
 const s=getGuild(i.guildId);s.tickets??={};s.config??={};
 if(i.isChatInputCommand()&&i.commandName==='ticketpanel'){
  if(!admin(i)){await i.reply({content:'Permission Gérer le serveur requise.',...ephemeral});return true;}
  const sub=i.options.getSubcommand();
  if(sub==='staff'){const r=i.options.getRole('role');if(r.id===i.guild.id){await i.reply({content:'Choisis un rôle staff, pas @everyone.',...ephemeral});return true;}s.config.staffRole=r.id;save();await i.reply({content:`Rôle staff défini : ${r}`,allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='logs'){s.config.ticketLogs=i.options.getChannel('salon').id;save();await i.reply({content:'Salon de journaux enregistré.',...ephemeral});return true;}
  if(sub==='statut'){const open=Object.values(s.tickets).filter(t=>t.status!=='closed').length,avg=ratingAverage(s.ticketRatings);await i.reply({content:`🎫 **Tickets**\nRôle staff : ${s.config.staffRole?`<@&${s.config.staffRole}>`:'non défini'}\nLogs : ${s.config.ticketLogs?`<#${s.config.ticketLogs}>`:'non défini'}\nCatégorie : ${s.config.ticketCategory?`<#${s.config.ticketCategory}>`:'aucune'}\nTickets ouverts : ${open} • Total créés : ${s.ticketSeq||0}\nNote moyenne : ${avg?`${avg}/5 (${s.ticketRatings.length} avis)`:'aucune'}\nPremière réponse moyenne : ${(()=>{const r=Object.values(s.staffStats||{}).flatMap(x=>x.firstResponses||[]);return r.length?`${Math.round(r.reduce((a,b)=>a+b,0)/r.length)} min`:'pas encore de données';})()}\nRôle d’escalade : ${s.config.ticketEscalationRole?`<@&${s.config.ticketEscalationRole}>`:'aucun'}\nRéponses rapides : ${(s.config.ticketReplies||[]).length||'par défaut'}`,allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='questions'){const cat=i.options.getString('categorie');const q=[1,2,3,4].map(n=>i.options.getString('question'+n)).filter(Boolean);s.config.ticketQuestions??={};if(q.length)s.config.ticketQuestions[cat]=q;else delete s.config.ticketQuestions[cat];save();await i.reply({content:q.length?`📝 Questions pour **${categories[cat]}** :\n${q.map((x,n)=>`${n+1}. ${x}`).join('\n')}`:`📝 Plus de questions pour **${categories[cat]}**.`,...ephemeral});return true;}
  if(sub==='horaires'){const d=i.options.getInteger('debut'),f=i.options.getInteger('fin'),j=i.options.getString('jours'),m=i.options.getString('message');
   if(d==null&&f==null&&!j&&!m){delete s.config.ticketHours;save();await i.reply({content:'🕒 Horaires retirés : le support est considéré comme toujours ouvert.',...ephemeral});return true;}
   const days=parseDays(j||'tous');if(!days||d==null||f==null||d===f){await i.reply({content:'Indique debut, fin (différents) et des jours valides, par exemple debut:9 fin:22 jours:lun-ven.',...ephemeral});return true;}
   s.config.ticketHours={start:d,end:f,days,message:m||null};save();await i.reply({content:`🕒 Support ouvert : ${hoursText(s.config.ticketHours)}.\nEn dehors, le membre est prévenu à l’ouverture de son ticket.`,...ephemeral});return true;}
  if(sub==='rapport'){const auto=i.options.getBoolean('automatique');if(auto!=null){s.config.weeklyReportOff=!auto;save();}await i.reply({content:`Rapport automatique du lundi : ${s.config.weeklyReportOff?'désactivé':`activé (dans ${s.config.ticketLogs?`<#${s.config.ticketLogs}>`:'le salon des journaux, à définir avec /ticketpanel logs'})`}`,embeds:[reportEmbed(computeReport(s),i.guild.name)],allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='listenoire'){const u=i.options.getUser('membre');s.ticketBlacklist??={};
   if(!u){const l=Object.entries(s.ticketBlacklist);await i.reply({content:`🚫 **Liste noire des tickets** (${l.length})\n${l.map(([id,x])=>`<@${id}> — ${x.reason||'sans raison'}`).join('\n').slice(0,1800)||'Personne.'}`,allowedMentions:{parse:[]},...ephemeral});return true;}
   if(s.ticketBlacklist[u.id]){delete s.ticketBlacklist[u.id];save();await i.reply({content:`✅ ${u} peut de nouveau ouvrir des tickets.`,allowedMentions:{parse:[]},...ephemeral});return true;}
   s.ticketBlacklist[u.id]={by:i.user.id,reason:i.options.getString('raison')||null,at:Date.now()};save();await i.reply({content:`🚫 ${u} ne peut plus ouvrir de ticket.`,allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='limite'){const max=limitFor('tickets',i.guildId);s.config.ticketLimit=Math.min(max,i.options.getInteger('nombre'));save();await i.reply({content:`🎫 Chaque membre peut avoir ${s.config.ticketLimit} ticket(s) ouvert(s) en même temps.`,...ephemeral});return true;}
  if(sub==='escalade'){const r=i.options.getRole('role');if(r&&r.id!==i.guild.id)s.config.ticketEscalationRole=r.id;else delete s.config.ticketEscalationRole;save();await i.reply({content:r?`🚨 Les escalades appelleront ${r}.`:'🚨 Rôle d’escalade retiré.',allowedMentions:{parse:[]},...ephemeral});return true;}
  if(sub==='categorie'){const c=i.options.getChannel('categorie');if(c)s.config.ticketCategory=c.id;else delete s.config.ticketCategory;save();await i.reply({content:c?`📁 Les nouveaux tickets seront créés dans **${c.name}**.`:'📁 Les tickets seront créés sans catégorie.',...ephemeral});return true;}
  if(sub==='personnaliser'){const pc=s.config.ticketPanel??={};const t=i.options.getString('titre'),x=i.options.getString('texte'),col=i.options.getString('couleur');if(col&&!/^#?[0-9a-f]{6}$/i.test(col)){await i.reply({content:'Couleur invalide : utilise un code comme #2f7bff.',...ephemeral});return true;}if(t)pc.title=t;if(x)pc.text=x;if(col)pc.color=parseInt(col.replace('#',''),16);save();await i.reply({content:'🎨 Panel personnalisé. Republie-le avec /ticketpanel publier pour voir le résultat.',...ephemeral});return true;}
  if(sub==='reponses'){const list=s.config.ticketReplies??=[...DEFAULT_REPLIES];const add=i.options.getString('ajouter'),del=i.options.getInteger('supprimer');if(add){if(list.length>=25){await i.reply({content:'Maximum 25 réponses rapides.',...ephemeral});return true;}list.push(add);}if(del){if(!list[del-1]){await i.reply({content:'Numéro introuvable.',...ephemeral});return true;}list.splice(del-1,1);}save();await i.reply({content:`💬 **Réponses rapides** (utilisables via 🛠️ Outils du staff)\n${list.map((r,k)=>`${k+1}. ${r}`).join('\n').slice(0,1800)||'Aucune.'}`,...ephemeral});return true;}
  if(!s.config.staffRole){await i.reply({content:'Configure d’abord le rôle avec /ticketpanel staff.',...ephemeral});return true;}
  const channel=i.options.getChannel('salon');const pc=s.config.ticketPanel||{};const embed=new EmbedBuilder().setColor(pc.color??0x1976ff).setTitle(pc.title||'🛡️ Centre de support').setDescription(pc.text||`Bienvenue au support de **${i.guild.name}**.\nClique sur le bouton pour choisir ta catégorie et ta priorité, puis décris ta demande : notre équipe te répond dans un salon privé.`).setFooter({text:'NexGuard • Support'});if(i.guild.iconURL())embed.setThumbnail(i.guild.iconURL());
  await channel.send({embeds:[embed],components:[row(btn('ng:open','🎫 Ouvrir un ticket',ButtonStyle.Primary))]});await i.reply({content:`Panel publié dans ${channel}.`,...ephemeral});return true;
 }
 if(!i.isButton()&&!i.isStringSelectMenu()&&!i.isModalSubmit()&&!i.isUserSelectMenu?.()&&!i.isChannelSelectMenu?.())return false;
 if(!i.customId.startsWith('ng:'))return false;
 try{
  if(i.customId==='ng:open'){
   const bl=s.ticketBlacklist?.[i.user.id];if(bl){await i.reply({content:`🚫 Tu ne peux pas ouvrir de ticket sur ce serveur${bl.reason?` (raison : ${bl.reason})`:''}. Contacte un membre du staff si c’est une erreur.`,...ephemeral});return true;}
   const mine=Object.entries(s.tickets).filter(([,t])=>t.owner===i.user.id&&t.status!=='closed');
   if(mine.length>=(s.config.ticketLimit||1)){await i.reply({content:`Tu as déjà ${mine.length>1?`${mine.length} tickets ouverts`:'un ticket ouvert'} : ${mine.map(([c])=>`<#${c}>`).join(', ')}`,...ephemeral});return true;}
   const select=new StringSelectMenuBuilder().setCustomId('ng:category').setPlaceholder('Choisir la catégorie').addOptions(Object.entries(categories).map(([value,label])=>({label:displayLabel(label),value,emoji:label.split(' ')[0]})));
   await i.reply({content:`**Étape 1/3 — Choisis le motif du ticket**${isSupportOpen(s.config.ticketHours)?'':`\n🕒 Le support est actuellement fermé. Horaires : ${hoursText(s.config.ticketHours)}. Tu peux ouvrir ton ticket, l’équipe te répondra à la réouverture.`}`,components:[new ActionRowBuilder().addComponents(select)],...ephemeral});return true;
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
   (s.config.ticketQuestions?.[cat]||[]).slice(0,4).forEach((q,n)=>modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('q'+n).setLabel(q.slice(0,45)).setStyle(TextInputStyle.Short).setMaxLength(300).setRequired(true))));
   await i.showModal(modal);return true;
  }
  if(i.customId.startsWith('ng:submit:')){
   const [, ,cat,p]=i.customId.split(':');const reason=i.fields.getTextInputValue('reason');const answers=(s.config.ticketQuestions?.[cat]||[]).slice(0,4).map((q,n)=>({q,a:(()=>{try{return i.fields.getTextInputValue('q'+n);}catch{return '';}})()})).filter(x=>x.a);
   if(!categories[cat]||!priorities[p]){await i.reply({content:'Choix invalide.',...ephemeral});return true;}
   // V12: un seul interlocuteur : le staff humain. Aucun menu IA.
   await createHumanTicket(i,client,s,{cat,p,reason,answers});return true;
  }
  // Compatibilité : anciens menus de sélection encore visibles dans Discord.
  if(i.customId==='ng:contact'){
   await i.reply({content:'Le support automatique a été supprimé. Ouvre un nouveau ticket depuis le panel : seul le staff répond désormais.',...ephemeral});return true;
  }
  async function createHumanTicket(i,client,s,draft){
   await i.deferReply(ephemeral);
   const {cat,p,reason,answers=[]}=draft,contact='staff';

   if(!categories[cat]||!priorities[p]){await i.editReply('Choix invalide.');return true;}
   if(s.ticketBlacklist?.[i.user.id]){await i.editReply('🚫 Tu ne peux pas ouvrir de ticket sur ce serveur.');return true;}
   if(Object.values(s.tickets).filter(t=>t.owner===i.user.id&&t.status!=='closed').length>=(s.config.ticketLimit||1)){await i.editReply('Tu as déjà atteint le nombre maximum de tickets ouverts.');return true;}
   const bot=await i.guild.members.fetchMe();
   if(!bot.permissions.has(PermissionFlagsBits.ManageChannels)){await i.editReply('Le bot a besoin de la permission Gérer les salons.');return true;}
   const overwrites=[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.EmbedLinks]}];
   if(s.config.staffRole){const r=await i.guild.roles.fetch(s.config.staffRole).catch(()=>null);if(r)overwrites.push({id:r.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]});}
   const num=nextTicketNumber(s);let parent=null;if(s.config.ticketCategory){const pc=await i.guild.channels.fetch(s.config.ticketCategory).catch(()=>null);if(pc)parent=pc.id;}
   const c=await i.guild.channels.create({name:`ticket-${num}-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,90),type:ChannelType.GuildText,parent,permissionOverwrites:overwrites,reason:'NexGuard ticket'});
   s.tickets[c.id]={number:num,owner:i.user.id,category:cat,priority:p,reason,answers,contact:'staff',created:Date.now(),status:'open',claimedBy:null};save();
   const embed=new EmbedBuilder().setColor(p==='urgent'?0xed4245:p==='moyen'?0xfee75c:0x57f287).setTitle(`🎫 Ticket #${num}`).addFields({name:'Demandeur',value:`<@${i.user.id}>`,inline:true},{name:'Catégorie',value:categories[cat],inline:true},{name:'Priorité',value:priorities[p],inline:true},{name:'Description',value:reason},{name:'Contact',value:'👥 Staff humain',inline:true},{name:'Statut',value:'🟡 En attente'}).setTimestamp().setFooter({text:'BGYT INC GAME STUDIO™'});
   for(const x of answers)embed.addFields({name:`📝 ${x.q}`.slice(0,256),value:x.a.slice(0,1024)});
   const ping=s.config.staffRole&&(s.config.ticketPingStaff!==false||p==='urgent');await c.send({content:ping?`<@&${s.config.staffRole}> • Nouveau ticket ${p==='urgent'?'🚨 URGENT':''}`:`🎫 Nouveau ticket${p==='urgent'?' 🚨 URGENT':''} — en attente du staff.`,allowedMentions:{roles:ping?[s.config.staffRole]:[]},embeds:[embed],components:[ticketButtons()]});
   if(cat==='partenariat'){await c.send({content:'🤝 **Partenariats NexGuard**\nIl n’y a **aucun minimum de membres** pour proposer un partenariat. Tu peux partager ici ta **publicité**, ton **lien d’invitation Discord** et une courte présentation de ton serveur. Le staff étudiera ta demande avant toute validation.',allowedMentions:{parse:[]}});}
   {const pm=projectTicketMessage(i.guildId,cat,i.user.id);if(pm)await c.send(pm).catch(()=>{});}
   if(!isSupportOpen(s.config.ticketHours))await c.send({content:`🕒 <@${i.user.id}>, ${s.config.ticketHours.message||'le support est actuellement fermé.'}\nHoraires : ${hoursText(s.config.ticketHours)}. Ton ticket est bien enregistré, l’équipe te répondra dès que possible.`,allowedMentions:{users:[i.user.id]}}).catch(()=>{});
   await refreshQueue(i.guild,s).catch(()=>{});
   await suggestFaq(c,s,s.tickets[c.id]).catch(()=>{});
   await alert(i,s,`Ticket ouvert : ${c.name} • ${i.user.tag} • ${cat} • ${p}`);await i.editReply(`Ton ticket a été créé : ${c}. Un membre du staff te répondra.`);return true;
  }
  const t=s.tickets[i.channelId];if(!t){await i.reply({content:'Ce salon ne correspond pas à un ticket actif.',...ephemeral});return true;}
  if(await handleTicketTools(i,s,t,client))return true;
  if(i.customId==='ng:human'){
   // Boutons historiques : aucun retour vers un assistant automatique.
   await i.reply({content:'👥 Ce ticket est désormais pris en charge uniquement par le staff humain.',...ephemeral});return true;
  }
  if(i.customId==='ng:claim'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   if(t.claimedBy){await i.reply({content:`Déjà pris en charge par <@${t.claimedBy}>.`,...ephemeral});return true;}
   t.claimedBy=i.user.id;t.status='claimed';save();bumpStaffStat(i.guildId,i.user.id,'claimed');await i.reply({content:`✅ Ticket pris en charge par <@${i.user.id}>. Utilise **🛠️ Outils du staff** pour les réponses rapides, notes, transferts et plus.`,allowedMentions:{parse:[]}});await alert(i,s,`Ticket ${i.channel.name} pris en charge par ${i.user.tag}`);await refreshQueue(i.guild,s).catch(()=>{});return true;
  }
  if(i.customId==='ng:close'){
   if(t.owner!==i.user.id&&!staff(i,s)){await i.reply({content:'Tu ne peux pas fermer ce ticket.',...ephemeral});return true;}
   try{await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:false});}catch(e){await i.reply({content:'Impossible de fermer : NexGuard doit avoir la permission Gérer les salons.',...ephemeral});return true;}
   t.status='closed';t.closedAt=Date.now();t.closedBy=i.user.id;save();if(i.user.id!==t.owner)bumpStaffStat(i.guildId,i.user.id,'closed');
   t.autoCloseAt=null;save();await i.reply({content:'🔒 Ticket fermé. Le staff peut le rouvrir ou le supprimer.',components:[row(btn('ng:reopen','Réouvrir',ButtonStyle.Success),btn('ng:delete','Supprimer',ButtonStyle.Danger))]});if(!t.rating)await i.channel.send({content:`<@${t.owner}>, comment s’est passé ton ticket ? Ta note aide l’équipe à s’améliorer.`,components:[ratingRow(i.channelId)],allowedMentions:{users:[t.owner]}}).catch(()=>{});await alert(i,s,`Ticket ${i.channel.name} fermé par ${i.user.tag}`);return true;
  }
  if(i.customId==='ng:reopen'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:true});t.status='open';save();await i.reply({content:'🔓 Ticket réouvert.',components:[ticketButtons()]});return true;
  }
  if(i.customId==='ng:delete'){
   if(!staff(i,s)){await i.reply({content:'Réservé au staff.',...ephemeral});return true;}
   await i.reply({content:'Archivage puis suppression du salon…',...ephemeral});await archiveTicket(i.channel,t,i.user.id).catch(()=>{});await alert(i,s,`Ticket ${i.channel.name} supprimé par ${i.user.tag}`);archiveHistory(s,t);await i.channel.delete('Suppression ticket NexGuard');delete s.tickets[i.channelId];save();return true;
  }
 }catch(e){console.error('Tickets v3:',e);if(i.deferred||i.replied)await i.followUp({content:'Une erreur est survenue. Vérifie les permissions et la console.',...ephemeral}).catch(()=>{});else await i.reply({content:'Une erreur est survenue. Vérifie les permissions et la console.',...ephemeral}).catch(()=>{});return true;}
 return false;
}
