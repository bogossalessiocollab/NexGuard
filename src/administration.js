import {panelV9} from './v9.js';
import {SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionFlagsBits, MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';

export const SPECIAL_USER_ID='1425886381988774001';
const flags=MessageFlags.Ephemeral;
export const administrationJSON=[
 new SlashCommandBuilder().setName('administration').setDescription('Ouvrir le panel de gestion NexGuard'),
 new SlashCommandBuilder().setName('adminisitration').setDescription('Alias du panel administration NexGuard'),
 new SlashCommandBuilder().setName('admincredit').setDescription('Crédit personnel réservé au compte autorisé')
 .addStringOption(o=>o.setName('type').setDescription('Ressource').setRequired(true).addChoices({name:'Pièces',value:'pieces'},{name:'XP',value:'xp'}))
 .addIntegerOption(o=>o.setName('montant').setDescription('Quantité à ajouter (1 à 100 000)').setMinValue(1).setMaxValue(100000).setRequired(true))
].map(c=>c.toJSON());

function staff(i){
 return i.user.id===i.guild.ownerId ||
 i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
 i.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
 (getGuild(i.guildId).config.staffRole && i.member?.roles?.cache?.has(getGuild(i.guildId).config.staffRole));
}
function panel(i){
 const settings=getGuild(i.guildId).features??={games:true,economy:true};
 const embed=new EmbedBuilder().setColor(0x188cdb).setTitle('🛡️ NexGuard — Administration')
 .setDescription('Gère les fonctionnalités de ce serveur depuis les boutons ci-dessous.\nLes commandes de modération restent soumises aux permissions Discord.')
 .addFields(
 {name:'🎮 Jeux',value:settings.games===false?'🔴 Désactivés':'🟢 Activés',inline:true},
 {name:'🪙 Économie',value:settings.economy===false?'🔴 Désactivée':'🟢 Activée',inline:true},
 {name:'⚙️ Commandes',value:'`/config panneau` ⚙️ · `/bump` 🌍 · `/automod` · `/ticketpanel` · `/updateannonces` · `/config` · `/changelog`'},
 {name:'🔐 Crédit personnel',value:'Seul le compte autorisé peut utiliser `/admincredit` (XP et pièces).'}
 );
 const row=new ActionRowBuilder().addComponents(
 new ButtonBuilder().setCustomId('ngadm:games').setLabel('Activer / désactiver jeux').setStyle(ButtonStyle.Primary),
 new ButtonBuilder().setCustomId('ngadm:economy').setLabel('Activer / désactiver économie').setStyle(ButtonStyle.Secondary),
 new ButtonBuilder().setCustomId('ngadm:refresh').setLabel('Actualiser').setStyle(ButtonStyle.Success));
 return {embeds:[embed],components:[row],allowedMentions:{parse:[]}};
}
export async function handleAdministration(i){
 if(!i.inGuild())return false;
 if(i.isChatInputCommand()&&i.commandName==='admincredit'){
  if(i.user.id!==SPECIAL_USER_ID){await i.reply({content:'⛔ Cette commande est réservée au compte autorisé.',flags});return true;}
  const amount=i.options.getInteger('montant'),type=i.options.getString('type'),g=getGuild(i.guildId);
  if(type==='pieces'){
   g.v4??={};g.v4.users??={};
   const u=g.v4.users[i.user.id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};
   u.coins=Math.min(1000000000,Math.max(0,Number(u.coins)||0)+amount);
  }else g.xp[i.user.id]=Math.min(1000000000,Math.max(0,Number(g.xp[i.user.id])||0)+amount);
  save();
  await i.reply({content:`✅ ${amount.toLocaleString('fr-FR')} ${type==='pieces'?'pièces':'XP'} ajoutés à ton profil sur ce serveur.`,flags});
  return true;
 }
 if(i.isChatInputCommand()&&['administration','adminisitration'].includes(i.commandName)){
  if(!staff(i)){await i.reply({content:'⛔ Panel réservé au staff autorisé.',flags});return true;}
  await i.reply({...panelV9(i),flags});return true;
 }
 if(i.isButton()&&i.customId.startsWith('ngadm:')){
  if(!staff(i)){await i.reply({content:'⛔ Accès réservé au staff.',flags});return true;}
  const action=i.customId.slice(6),g=getGuild(i.guildId);
  g.features??={games:true,economy:true};
  if(action==='games'||action==='economy'){g.features[action]=g.features[action]===false;save();}
  await i.update(panel(i));return true;
 }
 return false;
}
