import {PermissionFlagsBits, EmbedBuilder, SlashCommandBuilder} from 'discord.js';

export const onboardingJSON=[new SlashCommandBuilder()
 .setName('demarrage').setDescription('Guide pratique pour configurer NexGuard, réservé à la gestion du serveur')
 .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
 .addStringOption(o=>o.setName('etape').setDescription('Afficher une étape du tutoriel').setRequired(false).addChoices(
  {name:'Vue générale',value:'tout'},{name:'1. Sécurité',value:'securite'},
  {name:'2. Support humain',value:'tickets'},{name:'3. Staff',value:'staff'},
  {name:'4. Annonces',value:'annonces'},{name:'5. Communauté',value:'communaute'}))
 .toJSON()];

export const GUIDE={
 securite:'🛡️ **1. Sécurité**\n• Lance `/auditserveur` pour contrôler les permissions.\n• Configure `/automod` selon tes besoins.\n• Utilise `/centre` pour consulter la configuration.\n• Donne au bot uniquement les permissions nécessaires.',
 tickets:'🎫 **2. Support humain**\n• Prépare un salon #support.\n• Configure le rôle staff et les permissions du bot.\n• Publie le panel avec `/ticketpanel publier`.\n• Teste un ticket avec un membre. NexGuard ne discute pas automatiquement dans les tickets.',
 staff:'👮 **3. Équipe de modération**\n• Utilise `/staffpanel` pour accéder aux outils.\n• `/staffnote`, `/staffsignalement`, `/staffhistorique` : suivi interne.\n• `/staffsalon`, `/stafflent`, `/staffpurge` : gestion des salons.\n• Vérifie la hiérarchie des rôles Discord.',
 annonces:'📢 **4. Annonces**\n• Choisis un salon réservé aux annonces.\n• Utilise `/updateannonces activer` pour recevoir les patch notes.\n• `/updateannonces publier` permet de publier la version actuelle.\n• Vérifie que NexGuard peut écrire et intégrer des liens.',
 communaute:'🌍 **5. Communauté**\n• `/bump aide` explique World Bump.\n• `/generermonserveur` prépare un serveur à confirmer.\n• `/prompts panel` présente des exemples.\n• Les jeux et l’économie sont facultatifs : NexGuard sert d’abord à gérer et sécuriser.'
};
export function guideText(step='tout'){
 const head='🛡️ **NexGuard — Tutoriel de démarrage**\nConfiguration conseillée pour les propriétaires de serveurs.\n\n';
 return head+(step==='tout'?Object.values(GUIDE).join('\n\n'):GUIDE[step]||Object.values(GUIDE).join('\n\n'))+'\n\n💬 Support officiel : https://discord.gg/ZaFAB3CyTa';
}
export async function handleOnboarding(i){
 if(!i.isChatInputCommand()||i.commandName!=='demarrage')return false;
 if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
  await i.reply({content:'⛔ Réservé aux membres autorisés à gérer le serveur.',flags:64});return true;
 }
 const step=i.options.getString('etape')||'tout';
 await i.reply({content:guideText(step),flags:64,allowedMentions:{parse:[]}});
 return true;
}
export async function sendOwnerGuide(guild){
 try{
  const owner=await guild.fetchOwner();
  if(owner.user.bot)return false;
  await owner.send({content:`👋 **Bienvenue ! NexGuard vient de rejoindre ${guild.name}.**\n\n${guideText('tout')}\n\n💡 Pour retrouver ce tutoriel à tout moment : **/demarrage** dans ton serveur.\n⚠️ Les commandes nécessitent des permissions Discord adaptées.`,allowedMentions:{parse:[]}});
  return true;
 }catch(e){
  console.warn('Tutoriel privé non délivré :',guild.id,e.code||e.message);
  return false;
 }
}
