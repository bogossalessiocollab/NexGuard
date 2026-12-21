// V33.5 — Programme partenaire : fonctionnalités réservées au serveur officiel et au serveur partenaire.
// La commande /exclusif est enregistrée UNIQUEMENT sur ces serveurs (elle n'existe pas ailleurs)
// et ne compte pas dans la limite des 100 commandes globales.
import {SlashCommandBuilder,PermissionFlagsBits as P,ChannelType,EmbedBuilder,MessageFlags,REST,Routes} from 'discord.js';
import {getGuild,save} from './store.js';

export const OFFICIAL_GUILD='1500230360448106747';
export const PARTNER_GUILDS=['1582134123793752236'];
export const EXCLUSIVE_GUILDS=[OFFICIAL_GUILD,...PARTNER_GUILDS];
export const isExclusive=id=>EXCLUSIVE_GUILDS.includes(String(id||''));
export const roleOf=id=>String(id)===OFFICIAL_GUILD?'Serveur officiel':'Serveur partenaire';

// Limites relevées pour les serveurs exclusifs.
export const LIMITS={faq:{normal:15,exclusive:40},tickets:{normal:5,exclusive:10}};
export const limitFor=(kind,guildId)=>isExclusive(guildId)?LIMITS[kind].exclusive:LIMITS[kind].normal;
/** Multiplicateur d'XP et de pièces (×2 si le boost exclusif est actif). */
export function boostOf(guildId,s=getGuild(guildId)){return isExclusive(guildId)&&s.config?.exclusiveBoost!==false?2:1;}

const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
export const CROSS_COOLDOWN=10*60000;

export const exclusiveJSON=new SlashCommandBuilder().setName('exclusif').setDescription('💎 Fonctions exclusives NexGuard (serveurs partenaires)')
 .setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>s.setName('statut').setDescription('Voir les avantages exclusifs de ce serveur'))
 .addSubcommand(s=>s.setName('annonce').setDescription('Publier une annonce premium (encadré, couleur, image)')
  .addChannelOption(o=>o.setName('salon').setDescription('Salon où publier').addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setRequired(true))
  .addStringOption(o=>o.setName('titre').setDescription('Titre').setMaxLength(200).setRequired(true))
  .addStringOption(o=>o.setName('message').setDescription('Texte (\\n pour aller à la ligne)').setMaxLength(3500).setRequired(true))
  .addStringOption(o=>o.setName('couleur').setDescription('Couleur, ex. #ff9900').setMaxLength(7))
  .addAttachmentOption(o=>o.setName('image').setDescription('Grande image en bas de l’annonce'))
  .addStringOption(o=>o.setName('mention').setDescription('Mentionner').addChoices({name:'Personne',value:'none'},{name:'@here',value:'here'},{name:'@everyone',value:'everyone'})))
 .addSubcommand(s=>s.setName('salon').setDescription('Choisir le salon des annonces croisées de ce serveur')
  .addChannelOption(o=>o.setName('salon').setDescription('Salon').addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setRequired(true)))
 .addSubcommand(s=>s.setName('croisee').setDescription('Publier la même annonce sur le serveur officiel ET le serveur partenaire')
  .addStringOption(o=>o.setName('titre').setDescription('Titre').setMaxLength(200).setRequired(true))
  .addStringOption(o=>o.setName('message').setDescription('Texte (\\n pour aller à la ligne)').setMaxLength(3500).setRequired(true)))
 .addSubcommand(s=>s.setName('boost').setDescription('Activer ou couper le bonus ×2 (XP et pièces)')
  .addBooleanOption(o=>o.setName('actif').setDescription('Bonus ×2 actif').setRequired(true)))
 .toJSON();

/** Enregistre /exclusif sur les serveurs exclusifs où NexGuard est présent. */
export async function registerExclusiveCommands(client,token,clientId){
 const rest=new REST({version:'10'}).setToken(token);let n=0;
 for(const id of EXCLUSIVE_GUILDS){
  if(!client.guilds.cache.has(id))continue;
  try{await rest.put(Routes.applicationGuildCommands(clientId,id),{body:[exclusiveJSON]});n++;}
  catch(e){console.error(`Commande /exclusif impossible sur ${id}:`,e.message);}
 }
 if(n)console.log(`Commande /exclusif enregistrée sur ${n} serveur(s) exclusif(s).`);
 return n;
}

export function parseColor(text,fallback=0xf1c40f){
 const m=String(text||'').trim().match(/^#?([0-9a-f]{6})$/i);return m?parseInt(m[1],16):fallback;
}
const nl=t=>String(t||'').replaceAll('\\n','\n');
function premiumEmbed(guild,{title,text,color,image}){
 const e=new EmbedBuilder().setColor(color).setTitle(String(title).slice(0,256)).setDescription(nl(text).slice(0,4000))
  .setFooter({text:`💎 ${guild.name} • ${roleOf(guild.id)} NexGuard`.slice(0,2048),iconURL:guild.iconURL?.()||undefined}).setTimestamp();
 if(image)e.setImage(image);
 return e;
}
function canPost(guild,channel){
 const me=guild.members?.me;return !!channel?.permissionsFor?.(me)?.has?.([P.ViewChannel,P.SendMessages,P.EmbedLinks]);
}

export async function handleExclusive(i){
 if(!i.isChatInputCommand?.()||i.commandName!=='exclusif')return false;
 if(!isExclusive(i.guildId)){await i.reply({content:'💎 Cette commande est réservée aux serveurs partenaires de NexGuard.',...E});return true;}
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur**.',...E});return true;}
 const s=getGuild(i.guildId);s.config??={};const sub=i.options.getSubcommand();
 if(sub==='statut'){
  const others=EXCLUSIVE_GUILDS.filter(x=>x!==i.guildId).map(x=>i.client.guilds.cache.get(x)?.name||'(NexGuard n’y est pas encore)');
  const e=new EmbedBuilder().setColor(0xf1c40f).setTitle(`💎 ${roleOf(i.guildId)} NexGuard`).setDescription([
   `**${i.guild.name}** fait partie du programme partenaire de NexGuard.`,
   `🤝 En collaboration avec : ${others.join(', ')}`,'',
   '**Avantages exclusifs**',
   `${boostOf(i.guildId,s)===2?'🟢':'🔴'} **Bonus ×2** : XP des messages et récompenses de \`/economie\` doublées (\`/exclusif boost\`)`,
   '📣 **Annonces premium** : encadré coloré, grande image, mention (`/exclusif annonce`)',
   `🌐 **Annonces croisées** : un message publié sur les deux serveurs à la fois (\`/exclusif croisee\`) — salon : ${s.config.exclusiveCrossChannel?`<#${s.config.exclusiveCrossChannel}>`:'non choisi (`/exclusif salon`)'}`,
   `🎫 **Limites relevées** : ${LIMITS.tickets.exclusive} tickets ouverts par membre (au lieu de ${LIMITS.tickets.normal}), ${LIMITS.faq.exclusive} réponses FAQ (au lieu de ${LIMITS.faq.normal})`,
   '🏅 **Badge** « Serveur partenaire » dans `/config panneau`'].join('\n')).setFooter({text:'Réservé au serveur officiel et aux partenaires de BGYT INC GAME STUDIO™'});
  await i.reply({embeds:[e],...E});return true;
 }
 if(sub==='boost'){
  const on=i.options.getBoolean('actif');s.config.exclusiveBoost=on;save();
  await i.reply({content:on?'🟢 Bonus ×2 activé : XP des messages et récompenses `/economie` doublées sur ce serveur.':'🔴 Bonus ×2 coupé.',...E});return true;
 }
 if(sub==='salon'){
  const c=i.options.getChannel('salon');
  if(!canPost(i.guild,c)){await i.reply({content:`⛔ NexGuard ne peut pas écrire dans <#${c.id}> (il lui faut Voir, Envoyer des messages et Intégrer des liens).`,...E});return true;}
  s.config.exclusiveCrossChannel=c.id;save();
  await i.reply({content:`✅ Les annonces croisées arriveront dans <#${c.id}>.`,...E});return true;
 }
 if(sub==='annonce'){
  const c=i.options.getChannel('salon');
  if(!canPost(i.guild,c)){await i.reply({content:`⛔ NexGuard ne peut pas écrire dans <#${c.id}>.`,...E});return true;}
  const att=i.options.getAttachment('image');
  if(att&&!String(att.contentType||'').startsWith('image/')){await i.reply({content:'⛔ Le fichier doit être une image.',...E});return true;}
  const mention=i.options.getString('mention')||'none';
  if(mention!=='none'&&!i.memberPermissions?.has(P.MentionEveryone)){await i.reply({content:'⛔ Tu n’as pas la permission de mentionner @everyone / @here.',...E});return true;}
  const embed=premiumEmbed(i.guild,{title:i.options.getString('titre'),text:i.options.getString('message'),color:parseColor(i.options.getString('couleur')),image:att?.url});
  await c.send({content:mention==='none'?undefined:`@${mention}`,embeds:[embed],allowedMentions:{parse:mention==='none'?[]:['everyone']}});
  await i.reply({content:`✅ Annonce premium publiée dans <#${c.id}>.`,...E});return true;
 }
 if(sub==='croisee'){
  const last=s.config.exclusiveCrossAt||0;
  if(Date.now()-last<CROSS_COOLDOWN){await i.reply({content:`⏳ Une annonce croisée est possible toutes les 10 minutes. Réessaie <t:${Math.ceil((last+CROSS_COOLDOWN)/1000)}:R>.`,...E});return true;}
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const title=i.options.getString('titre'),text=i.options.getString('message');const results=[];
  for(const gid of EXCLUSIVE_GUILDS){
   const guild=i.client.guilds.cache.get(gid);if(!guild){results.push(`⚪ Serveur ${gid} : NexGuard n’y est pas.`);continue;}
   const cid=getGuild(gid).config?.exclusiveCrossChannel;
   if(!cid){results.push(`⚠️ **${guild.name}** : aucun salon choisi (\`/exclusif salon\` sur ce serveur).`);continue;}
   const c=await guild.channels.fetch(cid).catch(()=>null);
   if(!canPost(guild,c)){results.push(`⚠️ **${guild.name}** : NexGuard ne peut pas écrire dans le salon choisi.`);continue;}
   const embed=premiumEmbed(guild,{title,text,color:0x5865f2}).setAuthor({name:`🤝 Annonce commune • depuis ${i.guild.name}`.slice(0,256)});
   const ok=await c.send({embeds:[embed],allowedMentions:{parse:[]}}).then(()=>true).catch(()=>false);
   results.push(ok?`✅ **${guild.name}** : publiée dans <#${cid}>.`:`⚠️ **${guild.name}** : envoi refusé.`);
  }
  if(results.some(r=>r.startsWith('✅'))){s.config.exclusiveCrossAt=Date.now();save();}
  await i.editReply({content:`🌐 **Annonce croisée**\n${results.join('\n')}`});return true;
 }
 return false;
}
