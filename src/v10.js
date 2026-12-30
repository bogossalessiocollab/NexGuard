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
  .addSubcommand(s=>s.setName('restaurer').setDescription('Récupérer les avis perdus depuis le salon de réception (propriétaire)').addChannelOption(o=>o.setName('salon').setDescription('Salon où les avis ont été reçus (facultatif)').addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(s=>s.setName('corriger').setDescription('Indiquer le nombre et la note des avis d’avant une remise à zéro (propriétaire)').addIntegerOption(o=>o.setName('nombre').setDescription('Nombre d’avis').setRequired(true).setMinValue(0).setMaxValue(100000)).addNumberOption(o=>o.setName('note').setDescription('Note moyenne (1 à 5)').setRequired(true).setMinValue(1).setMaxValue(5)))
  .addSubcommand(s=>s.setName('reception').setDescription('Définir le salon officiel de réception des avis').addChannelOption(o=>o.setName('salon').setDescription('Salon des avis').addChannelTypes(ChannelType.GuildText).setRequired(true)))
].map(c=>c.toJSON());
function owner(i){return i.guildId===SUPPORT_GUILD_ID&&i.user.id===i.guild.ownerId;}
function store(){const g=getGuild(SUPPORT_GUILD_ID);g.v10??={reviews:{},reviewChannel:null,broadcasts:[]};return g.v10;}
// Avis d'avant la réinitialisation, indiqués par le propriétaire (/avis corriger) : ils s'ajoutent aux avis reçus après cette date.
export const REVIEW_BASELINE={count:76,average:5,at:Date.parse('2026-12-30T01:25:00Z')};
export function baselineOf(v){return v.baseline===undefined?REVIEW_BASELINE:v.baseline;}
export function reviewStats(){const v=store();const all=Object.values(v.reviews);const b=baselineOf(v);const fresh=b?all.filter(r=>!r.restored&&r.at>b.at):all;const reviews=all;const bc=b?.count||0;const count=bc+fresh.length;const average=count?(bc*(b?.average||0)+fresh.reduce((a,r)=>a+r.rating,0))/count:0;return {count,average,reviews};}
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
   const pm=await c.send({embeds:[reviewEmbed()],components:[reviewButton()]});const v=store();v.panels??=[];if(!v.panels.some(x=>x.message===pm.id)){v.panels.push({channel:c.id,message:pm.id});if(v.panels.length>20)v.panels.shift();save();}await i.reply({content:`Panel d’avis publié dans ${c}.`,flags:ephemeral});return true;
  }
  if(!owner(i)){await i.reply({content:'⛔ Réservé au propriétaire du support officiel.',flags:ephemeral});return true;}
  if(sub==='restaurer'){await i.deferReply({flags:ephemeral});const r=await restoreReviews(i.client,{channel:i.options.getChannel('salon')});const {count,average}=reviewStats();await i.editReply(`♻️ ${r.added} avis récupéré(s) dans ${r.scanned} salon(s), ${r.panels} panel(s) mis à jour.\n⭐ Total : **${count} avis** • moyenne **${count?average.toFixed(2):'—'}/5**${r.added?'':'\nAucun nouvel avis trouvé : les messages « Nouvel avis NexGuard » sont introuvables ou déjà comptés.'}`);return true;}
  if(sub==='corriger'){const v=store();v.baseline={count:i.options.getInteger('nombre'),average:i.options.getNumber('note'),at:Date.now(),by:i.user.id};save();const n=await refreshPanels(i.client);const {count,average}=reviewStats();await i.reply({content:`✅ Avis corrigés : **${count} avis** • moyenne **${count?average.toFixed(2):'—'}/5**. ${n} panel(s) mis à jour.`,flags:ephemeral});return true;}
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
  await i.reply({content:`Merci ! Ton avis ${stars(draft.rating)} a été enregistré.`,flags:ephemeral});refreshPanels(client).catch(()=>{});return true;
 }
 return false;
}

// ---------- Récupération des avis (V47.1) ----------
// Les avis ne sont jamais inventés : on les relit dans les messages « Nouvel avis NexGuard » envoyés par le bot.
const PANEL_TITLE='⭐ NexGuard — Donnez votre avis';
export function parseReviewMessage(m,botId){
 if(!m||m.author?.id!==botId)return null;const e=m.embeds?.[0];const title=e?.title||'';
 if(!title.startsWith('Nouvel avis NexGuard'))return null;
 const rating=(title.match(/⭐/g)||[]).length;if(rating<1||rating>5)return null;
 const f=(e.fields||[]).find(x=>x.name==='Utilisateur');const uid=f?.value?.match(/<@!?(\d+)>/)?.[1];if(!uid)return null;
 const at=e.timestamp?Date.parse(e.timestamp):m.createdTimestamp;
 return {userId:uid,rating,reason:String(e.description||'').slice(0,800),at:Number.isFinite(at)?at:Date.now(),guildId:null,restored:true};
}
async function readChannel(c,botId,found,panels,maxPages=15){
 let before;let n=0;
 for(let p=0;p<maxPages;p++){
  const batch=await c.messages.fetch({limit:100,...(before?{before}:{})}).catch(()=>null);if(!batch||!batch.size)break;
  for(const m of batch.values()){
   const r=parseReviewMessage(m,botId);if(r){n++;const old=found.get(r.userId);if(!old||r.at>old.at)found.set(r.userId,{...r,channel:c.id});}
   if(m.author?.id===botId&&m.embeds?.[0]?.title===PANEL_TITLE)panels.push({channel:c.id,message:m.id});
  }
  before=[...batch.values()].at(-1)?.id;if(batch.size<100)break;
 }
 return n;
}
export async function restoreReviews(client,{channel}={}){
 const v=store();const botId=client.user?.id;const found=new Map();const panels=[];let scanned=0;
 const support=client.guilds.cache.get(SUPPORT_GUILD_ID);
 let list=[];
 if(channel)list=[channel];
 else{
  const all=support?[...(await support.channels.fetch().catch(()=>new Map())).values()].filter(c=>c?.isTextBased?.()&&c.messages):[];
  const rc=v.reviewChannel&&all.find(c=>c.id===v.reviewChannel);
  list=rc?[rc,...all.filter(c=>c!==rc)]:all;
 }
 for(const c of list){const n=await readChannel(c,botId,found,panels);scanned++;if(n&&!v.reviewChannel)v.reviewChannel=c.id;}
 let added=0;for(const [uid,r] of found){if(!v.reviews[uid]){const {channel:_c,...rest}=r;v.reviews[uid]=rest;added++;}}
 v.panels??=[];for(const p of panels)if(!v.panels.some(x=>x.message===p.message))v.panels.push(p);
 save();const updated=await refreshPanels(client);
 return {added,scanned,found:found.size,panels:updated};
}
/** Met à jour le nombre d'avis et la moyenne sur tous les panels publiés. */
export async function refreshPanels(client){
 const v=store();let ok=0;const keep=[];
 for(const p of v.panels||[]){
  const c=await client.channels.fetch(p.channel).catch(()=>null);const m=c&&await c.messages?.fetch(p.message).catch(()=>null);
  if(!m){if(c)continue;keep.push(p);continue;}
  keep.push(p);if(await m.edit({embeds:[reviewEmbed()],components:[reviewButton()]}).then(()=>true).catch(()=>false))ok++;
 }
 v.panels=keep;save();return ok;
}
/** Au démarrage : si les avis ont disparu, on les relit ; puis les panels affichent le vrai total. */
export async function startReviews(client){
 const v=store();const real=Object.keys(v.reviews).length;
 if(!(v.panels||[]).length||(!real&&!baselineOf(v))){const r=await restoreReviews(client);console.log(`Avis NexGuard : ${r.added} récupéré(s), ${r.panels} panel(s) mis à jour.`);return r;}
 await refreshPanels(client);return null;
}
