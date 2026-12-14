import {SlashCommandBuilder,PermissionFlagsBits,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,StringSelectMenuBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
export const SUPPORT_GUILD_ID='1500230360448106747';
const ephemeral=MessageFlags.Ephemeral;
const pendingBroadcasts=new Map();
const feedbackDrafts=new Map();
const stars=n=>'⭐'.repeat(n);
const row=(...buttons)=>new ActionRowBuilder().addComponents(...buttons);
export const v10JSON=[
 new SlashCommandBuilder().setName('maintenance').setDescription('Annonce officielle sur tous les serveurs (propriétaire du support uniquement)')
  .addStringOption(o=>o.setName('message').setDescription('Annonce de maintenance').setRequired(true).setMinLength(10).setMaxLength(1500))
  .addStringOption(o=>o.setName('type').setDescription('Type d’annonce').addChoices({name:'Maintenance',value:'maintenance'},{name:'Incident',value:'incident'},{name:'Fin de maintenance',value:'retour'},{name:'Information',value:'info'})),
 new SlashCommandBuilder().setName('avis').setDescription('Avis et évaluations de NexGuard')
  .addSubcommand(s=>s.setName('panel').setDescription('Publier le panel pour donner un avis').addChannelOption(o=>o.setName('salon').setDescription('Salon public').addChannelTypes(ChannelType.GuildText).setRequired(true)))
  .addSubcommand(s=>s.setName('statistiques').setDescription('Afficher les statistiques des avis'))
  .addSubcommand(s=>s.setName('consulter').setDescription('Voir les derniers avis (support officiel uniquement)'))
  .addSubcommand(s=>s.setName('reception').setDescription('Définir le salon officiel de réception des avis').addChannelOption(o=>o.setName('salon').setDescription('Salon des avis').addChannelTypes(ChannelType.GuildText).setRequired(true)))
].map(c=>c.toJSON());
function owner(i){return i.guildId===SUPPORT_GUILD_ID&&i.user.id===i.guild.ownerId;}
function store(){const g=getGuild(SUPPORT_GUILD_ID);g.v10??={reviews:{},reviewChannel:null,broadcasts:[]};return g.v10;}
function reviewStats(){const reviews=Object.values(store().reviews);const count=reviews.length;const average=count?reviews.reduce((a,r)=>a+r.rating,0)/count:0;return {count,average,reviews};}
function reviewEmbed(){const {count,average}=reviewStats();return new EmbedBuilder().setColor(0x2589e9).setTitle('⭐ NexGuard — Donnez votre avis').setDescription('Votre expérience nous intéresse. Cliquez pour choisir une note de 1 à 5 étoiles et expliquer votre avis. **Un seul avis par compte Discord**, tous serveurs confondus.').addFields({name:'Avis reçus',value:String(count),inline:true},{name:'Note moyenne',value:count?`${average.toFixed(2)}/5`:'Aucune note',inline:true}).setFooter({text:'NexGuard • BGYT INC GAME STUDIO™'});}
function reviewButton(){return row(new ButtonBuilder().setCustomId('ng10:review:start').setLabel('Donner un avis').setStyle(ButtonStyle.Primary));}
// Une maintenance est globale : aucune configuration /updateannonces n'est requise.
async function broadcastCandidates(guild){
 const state=getGuild(guild.id);
 const configured=[state.config?.updateAnnouncementsChannel,guild.systemChannelId,state.config?.welcome,state.config?.logs].filter(Boolean);
 const me=await guild.members.fetchMe().catch(()=>null);
 if(!me)return [];
 const all=await guild.channels.fetch().catch(()=>new Map());
 const channels=[...all.values()].filter(c=>c?.type===ChannelType.GuildText && c.send);
 const preferred=[...new Set([...configured,...channels.map(c=>c.id)])];
 return preferred.map(id=>channels.find(c=>c.id===id)).filter(c=>{
  if(!c)return false;
  const perms=c.permissionsFor(me);
  return perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]);
 });
}
async function deliverMaintenance(guild,embed,message){
 const channels=await broadcastCandidates(guild);
 if(!channels.length)return {status:'missing',reason:'Aucun salon textuel accessible'};
 let lastError='';
 for(const channel of channels){
  const perms=channel.permissionsFor(await guild.members.fetchMe().catch(()=>null));
  const canEmbed=perms?.has(PermissionFlagsBits.EmbedLinks);
  try{
   await channel.send(canEmbed
    ?{embeds:[embed],allowedMentions:{parse:[]}}
    :{content:`📢 **${embed.data.title}**\\n${message}`,allowedMentions:{parse:[]}});
   return {status:'sent',channelId:channel.id};
  }catch(error){
   lastError=`${channel.id}: ${error.code||error.message}`;
   console.warn(`[NexGuard maintenance] ${guild.id}: échec salon ${lastError}`);
  }
 }
 return {status:'failed',reason:lastError};
}
export async function handleV10(i,client){
 if(!i.inGuild())return false;
 if(i.isChatInputCommand()&&i.commandName==='maintenance'){
  if(!owner(i)){await i.reply({content:'⛔ Seul le propriétaire du serveur de support officiel peut publier ces annonces.',flags:ephemeral});return true;}
  const message=i.options.getString('message'),type=i.options.getString('type')||'maintenance';const id=`${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;
  pendingBroadcasts.set(i.user.id,{id,message,type,expires:Date.now()+300000});
  await i.reply({content:`📣 **Aperçu de l’annonce globale** (${client.guilds.cache.size} serveurs au maximum)\n**${type.toUpperCase()}**\n${message}\n\nAucune mention @everyone. Envoi dans un salon accessible de chaque serveur, même sans configuration d’annonces. Les serveurs sans salon accessible seront ignorés.`,components:[row(new ButtonBuilder().setCustomId(`ng10:broadcast:yes:${id}`).setLabel('Confirmer l’envoi global').setStyle(ButtonStyle.Danger),new ButtonBuilder().setCustomId(`ng10:broadcast:no:${id}`).setLabel('Annuler').setStyle(ButtonStyle.Secondary))],flags:ephemeral,allowedMentions:{parse:[]}});return true;
 }
 if(i.isButton()&&i.customId.startsWith('ng10:broadcast:')){
  if(!owner(i)){await i.reply({content:'⛔ Accès refusé.',flags:ephemeral});return true;}
  const [, ,action,id]=i.customId.split(':');const d=pendingBroadcasts.get(i.user.id);
  if(!d||d.id!==id||d.expires<Date.now()){await i.reply({content:'Confirmation expirée.',flags:ephemeral});return true;}
  pendingBroadcasts.delete(i.user.id);
  if(action==='no'){await i.update({content:'Annonce annulée.',components:[]});return true;}
  await i.update({content:'📣 Diffusion en cours…',components:[]});
  const headings={maintenance:'🔧 Maintenance NexGuard',incident:'⚠️ Incident NexGuard',retour:'✅ NexGuard — Fin de maintenance',info:'📢 Information officielle NexGuard'};
  const embed=new EmbedBuilder().setColor(d.type==='incident'?0xed4245:0x2679dd).setTitle(headings[d.type]||headings.info).setDescription(d.message).setFooter({text:'BGYT INC GAME STUDIO™ • Communication officielle'}).setTimestamp();
  let sent=0,failed=0,missing=0;const failures=[];
  const guilds=[...client.guilds.cache.values()];
  for(const guild of guilds){
   try{
    const result=await deliverMaintenance(guild,embed,d.message);
    if(result.status==='sent')sent++;
    else{
     if(result.status==='missing')missing++;else failed++;
     failures.push(`${guild.name} (${guild.id}): ${result.reason}`);
    }
   }catch(e){
    failed++;failures.push(`${guild.name} (${guild.id}): ${e.code||e.message}`);
    console.error('[NexGuard maintenance] erreur inattendue:',guild.id,e);
   }
  }
  if(failures.length)console.warn('[NexGuard maintenance] serveurs non atteints:\\n'+failures.join('\\n'));
  const v=store();v.broadcasts.push({by:i.user.id,type:d.type,message:d.message,at:Date.now(),sent,failed,missing});v.broadcasts=v.broadcasts.slice(-30);save();
  await i.editReply({content:`📣 Diffusion terminée : **${sent}/${guilds.length} serveurs atteints**, ${missing} sans salon accessible, ${failed} échecs.\\n${failures.length?`⚠️ Exemples : ${failures.slice(0,5).join(" ; ").slice(0,1000)}\\n`:""}Aucune configuration d’annonces requise. Aucun membre mentionné.`});return true;
 }
 if(i.isChatInputCommand()&&i.commandName==='avis'){
  const sub=i.options.getSubcommand();
  if(sub==='statistiques'){const {count,average}=reviewStats();await i.reply({content:`⭐ **NexGuard — Avis**\n${count} avis uniques • Note moyenne : ${count?average.toFixed(2)+'/5':'aucune'}`,flags:ephemeral});return true;}
  if(sub==='panel'){
   if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Gérer le serveur requis.',flags:ephemeral});return true;}
   const c=i.options.getChannel('salon');if(!c.permissionsFor(i.guild.members.me)?.has([PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])){await i.reply({content:'Permission Envoyer des messages / Intégrer des liens manquante.',flags:ephemeral});return true;}
   await c.send({embeds:[reviewEmbed()],components:[reviewButton()]});await i.reply({content:`Panel d’avis publié dans ${c}.`,flags:ephemeral});return true;
  }
  if(!owner(i)){await i.reply({content:'⛔ Réservé au propriétaire du support officiel.',flags:ephemeral});return true;}
  if(sub==='reception'){store().reviewChannel=i.options.getChannel('salon').id;save();await i.reply({content:'Salon officiel de réception enregistré.',flags:ephemeral});return true;}
  if(sub==='consulter'){
   const {count,average,reviews}=reviewStats();const recent=reviews.sort((a,b)=>b.at-a.at).slice(0,10).map(r=>`${stars(r.rating)} <@${r.userId}> — ${r.reason.slice(0,130)}`).join('\n\n');
   await i.reply({content:`📊 **${count} avis** • moyenne ${average.toFixed(2)}/5\n\n${recent||'Aucun avis.'}`.slice(0,1900),flags:ephemeral,allowedMentions:{parse:[]}});return true;
  }
 }
 if(i.isButton()&&i.customId==='ng10:review:start'){
  if(store().reviews[i.user.id]){await i.reply({content:'Tu as déjà donné ton avis sur NexGuard. Un seul avis est accepté par compte.',flags:ephemeral});return true;}
  const menu=new StringSelectMenuBuilder().setCustomId('ng10:review:rating').setPlaceholder('Choisir ta note').addOptions([1,2,3,4,5].map(n=>({label:`${n} étoile${n>1?'s':''}`,value:String(n),emoji:'⭐'})));
  await i.reply({content:'⭐ Choisis une note pour NexGuard.',components:[new ActionRowBuilder().addComponents(menu)],flags:ephemeral});return true;
 }
 if(i.isStringSelectMenu()&&i.customId==='ng10:review:rating'){
  if(store().reviews[i.user.id]){await i.reply({content:'Avis déjà enregistré.',flags:ephemeral});return true;}
  const rating=Number(i.values[0]);if(!Number.isInteger(rating)||rating<1||rating>5)return true;
  feedbackDrafts.set(i.user.id,{rating,expires:Date.now()+300000});
  const modal=new ModalBuilder().setCustomId('ng10:review:submit').setTitle('Ton avis sur NexGuard').addComponents(row(new TextInputBuilder().setCustomId('reason').setLabel('Pourquoi cette note ?').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(800).setRequired(true)));
  await i.showModal(modal);return true;
 }
 if(i.isModalSubmit()&&i.customId==='ng10:review:submit'){
  const draft=feedbackDrafts.get(i.user.id);feedbackDrafts.delete(i.user.id);
  if(!draft||draft.expires<Date.now()){await i.reply({content:'Session expirée. Recommence.',flags:ephemeral});return true;}
  const v=store();if(v.reviews[i.user.id]){await i.reply({content:'Tu as déjà donné ton avis.',flags:ephemeral});return true;}
  const reason=i.fields.getTextInputValue('reason').trim();v.reviews[i.user.id]={userId:i.user.id,rating:draft.rating,reason,at:Date.now(),guildId:i.guildId};save();
  const support=client.guilds.cache.get(SUPPORT_GUILD_ID);const c=v.reviewChannel&&await support?.channels.fetch(v.reviewChannel).catch(()=>null);
  if(c?.isTextBased?.())await c.send({embeds:[new EmbedBuilder().setColor(0x2679dd).setTitle(`Nouvel avis NexGuard — ${stars(draft.rating)}`).setDescription(reason).addFields({name:'Utilisateur',value:`<@${i.user.id}>`},{name:'Total des avis',value:String(reviewStats().count)}).setTimestamp()],allowedMentions:{parse:[]}}).catch(e=>console.warn('Avis notification:',e.message));
  await i.reply({content:`Merci ! Ton avis ${stars(draft.rating)} a été enregistré.`,flags:ephemeral});return true;
 }
 return false;
}
