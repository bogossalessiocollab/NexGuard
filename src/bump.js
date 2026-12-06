import {SlashCommandBuilder,ChannelType,PermissionFlagsBits,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';

const TWO_HOURS=2*60*60*1000;
const ephemeral=MessageFlags.Ephemeral;
const urlPattern=/^https:\/\/(?:discord\.gg|discord(?:app)?\.com\/invite)\/([a-zA-Z0-9-]{2,40})\/?$/i;
const noMentions={parse:[]};
const plain=s=>String(s||'').replace(/@everyone|@here|<@!?\d+>|<@&\d+>/gi,'[mention retirée]').trim();
const settings=id=>getGuild(id).worldBump;
function validInvite(url){return urlPattern.test(url||'');}
function bumpEmbed(guild,config){return new EmbedBuilder().setColor(0x3b82f6).setTitle('🌍 NexGuard World Bump — '+plain(guild.name).slice(0,120)).setDescription(plain(config.description).slice(0,500)).addFields({name:'🔗 Rejoindre le serveur',value:config.invite},{name:'👥 Membres',value:String(guild.memberCount||'Non disponible'),inline:true}).setFooter({text:'NexGuard • Publicité interserveurs • Aucun ping'}).setTimestamp();}
async function destination(guild){
 const cfg=settings(guild.id);if(!cfg?.enabled||!cfg.channelId)return null;
 const channel=await guild.channels.fetch(cfg.channelId).catch(()=>null);
 if(!channel||channel.type!==ChannelType.GuildText)return null;
 const me=await guild.members.fetchMe().catch(()=>null);
 if(!me||!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))return null;
 return channel;
}
export const bumpJSON=[new SlashCommandBuilder().setName('bump').setDescription('🌍 World Bump : diffuser votre serveur dans le réseau NexGuard')
 .addSubcommand(s=>s.setName('configurer').setDescription('Activer le réseau dans un salon (administrateurs)').addChannelOption(o=>o.setName('salon').setDescription('Salon qui reçoit les publicités et sert aux bumps').addChannelTypes(ChannelType.GuildText).setRequired(true)).addStringOption(o=>o.setName('invitation').setDescription('Invitation Discord permanente de votre serveur').setRequired(true)).addStringOption(o=>o.setName('description').setDescription('Présentation du serveur (max. 500 caractères)').setRequired(true).setMinLength(10).setMaxLength(500)))
 .addSubcommand(s=>s.setName('rappels').setDescription('Activer ou désactiver les rappels automatiques (administrateurs)').addBooleanOption(o=>o.setName('activer').setDescription('Recevoir un rappel dans le salon bump toutes les 2 heures après un bump').setRequired(true)).addRoleOption(o=>o.setName('role').setDescription('Rôle à mentionner dans les rappels (facultatif ; omettre pour conserver le rôle actuel)')))
 .addSubcommand(s=>s.setName('rappelsrole').setDescription('Retirer la mention de rôle des rappels (administrateurs)').addStringOption(o=>o.setName('action').setDescription('Retirer le rôle').setRequired(true).addChoices({name:'Retirer',value:'retirer'})))
 .addSubcommand(s=>s.setName('envoyer').setDescription('Publier votre serveur dans les autres salons World Bump'))
 .addSubcommand(s=>s.setName('statistiques').setDescription('Consulter les statistiques et le prochain bump'))
 .addSubcommand(s=>s.setName('classement').setDescription('Voir le classement des serveurs participants'))
 .addSubcommand(s=>s.setName('desactiver').setDescription('Quitter le réseau World Bump (administrateurs)'))
 .addSubcommand(s=>s.setName('aide').setDescription('Commandes populaires et guide World Bump')).toJSON()];

// Garde-fou en mémoire contre deux bumps simultanés sur un même serveur.
const busy=new Set();
export async function handleBump(i,client){
 if(!i.isChatInputCommand()||i.commandName!=='bump')return false;
 const sub=i.options.getSubcommand(),guild=i.guild,config=settings(guild.id);
 if(sub==='aide'){
  await i.reply({content:'🌍 **NexGuard World Bump — Commandes populaires**\n`/bump configurer` : choisir le salon, une invitation et une description (administrateur)\n`/bump envoyer` : diffuser votre publicité sur les serveurs participants\n`/bump statistiques` : délai restant et résultats\n`/bump classement` : classement des bumps\n`/bump rappels` : activer/désactiver les rappels et choisir le rôle à notifier (administrateur)\n`/bump desactiver` : quitter le réseau\n⏱️ Un bump toutes les 2 heures par serveur. Les publicités sont reçues uniquement dans les salons volontairement configurés.',flags:ephemeral});return true;
 }
 if(sub==='configurer'||sub==='desactiver'){
  if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){
   await i.reply({content:'⛔ Permission Gérer le serveur requise.',flags:ephemeral});return true;
  }
  if(sub==='desactiver'){
   if(config){config.enabled=false;save();}
   await i.reply({content:'✅ World Bump désactivé sur ce serveur. Vous ne recevrez plus de publicités.',flags:ephemeral});return true;
  }
  const channel=i.options.getChannel('salon'),invite=i.options.getString('invitation').trim(),description=plain(i.options.getString('description'));
  if(!validInvite(invite)||!description||description.length>500){await i.reply({content:'❌ Invitation Discord invalide ou description incorrecte. Utilise une invitation https://discord.gg/... et une description de 10 à 500 caractères.',flags:ephemeral});return true;}
  const me=await guild.members.fetchMe().catch(()=>null);
  if(!me||!channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])){await i.reply({content:'❌ NexGuard doit pouvoir voir le salon, envoyer des messages et intégrer des liens.',flags:ephemeral});return true;}
  const prior=getGuild(guild.id).worldBump||{};
  getGuild(guild.id).worldBump={...prior,enabled:true,channelId:channel.id,invite,description,reminders:prior.reminders??true};save();
  await i.reply({content:`✅ **World Bump activé dans ${channel}.**\nCe même salon recevra les publicités des autres serveurs. Pour diffuser la vôtre, utilise **/bump envoyer** dans ce salon.`,flags:ephemeral,allowedMentions:noMentions});return true;
 }
 if(sub==='rappels'){
  if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Permission Gérer le serveur requise.',flags:ephemeral});return true;}
  if(!config?.enabled){await i.reply({content:'❌ Configure d’abord World Bump avec `/bump configurer`.',flags:ephemeral});return true;}
  const role=i.options.getRole('role');
  if(role?.managed||role?.id===guild.id){await i.reply({content:'❌ Choisis un rôle normal (pas @everyone ni un rôle géré par une intégration).',flags:ephemeral});return true;}
  config.reminders=i.options.getBoolean('activer');
  if(role)config.reminderRoleId=role.id;
  save();
  await i.reply({content:`🔔 Rappels automatiques ${config.reminders?'activés':'désactivés'}. ${config.reminderRoleId?`Rôle ciblé : <@&${config.reminderRoleId}>.`:'Aucune mention de rôle.'} Pour retirer le rôle, utilise /bump rappelsrole retirer.`,flags:ephemeral,allowedMentions:noMentions});return true;
 }
 if(sub==='rappelsrole'){
  if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Permission Gérer le serveur requise.',flags:ephemeral});return true;}
  if(!config?.enabled){await i.reply({content:'❌ Configure d’abord World Bump.',flags:ephemeral});return true;}
  delete config.reminderRoleId;save();
  await i.reply({content:'✅ Les rappels ne mentionneront plus aucun rôle.',flags:ephemeral});return true;
 }
 if(sub==='statistiques'){
  const remain=Math.max(0,TWO_HOURS-(Date.now()-(config?.lastBump||0)));
  await i.reply({content:`🌍 **World Bump**\nStatut : ${config?.enabled?'Activé':'Non configuré'}\nBumps : ${config?.count||0}\nDernière diffusion : ${config?.lastDelivered||0} serveurs atteints\nProchain bump : ${remain?`dans ${Math.ceil(remain/60000)} minutes`:'Disponible'}`,flags:ephemeral});return true;
 }
 if(sub==='classement'){
  const list=[...client.guilds.cache.values()].map(g=>({name:plain(g.name),cfg:settings(g.id)})).filter(x=>x.cfg?.enabled).sort((a,b)=>(b.cfg.count||0)-(a.cfg.count||0)).slice(0,10);
  await i.reply({content:'🏆 **Classement World Bump**\n'+(list.map((x,n)=>`${n+1}. ${x.name.slice(0,80)} — ${x.cfg.count||0} bumps`).join('\n')||'Aucun serveur participant.'),flags:ephemeral,allowedMentions:noMentions});return true;
 }
 if(sub==='envoyer'){
  if(!config?.enabled||!config.channelId){await i.reply({content:'❌ Un administrateur doit d’abord utiliser `/bump configurer`.',flags:ephemeral});return true;}
  if(i.channelId!==config.channelId){await i.reply({content:`❌ Utilise cette commande dans <#${config.channelId}>.`,flags:ephemeral});return true;}
  if(!validInvite(config.invite)){await i.reply({content:'❌ Invitation non valide. Demande à un administrateur de reconfigurer World Bump.',flags:ephemeral});return true;}
  if(busy.has(guild.id)){await i.reply({content:'⏳ Un bump est déjà en cours sur ce serveur.',flags:ephemeral});return true;}
  const remain=TWO_HOURS-(Date.now()-(config.lastBump||0));
  if(remain>0){await i.reply({content:`⏳ Prochain bump dans **${Math.ceil(remain/60000)} minutes**.`,flags:ephemeral});return true;}
  busy.add(guild.id);
  try{
   await i.deferReply({flags:ephemeral});
   const embed=bumpEmbed(guild,config);let sent=0,failed=0;
   for(const targetGuild of client.guilds.cache.values()){
    if(targetGuild.id===guild.id)continue;
    const targetConfig=settings(targetGuild.id);if(!targetConfig?.enabled)continue;
    const channel=await destination(targetGuild);
    if(!channel){failed++;continue;}
    try{await channel.send({embeds:[embed],allowedMentions:noMentions});sent++;}
    catch(e){failed++;console.warn(`[World Bump] ${targetGuild.id}:`,e.code||e.message);}
   }
   // Le cooldown s'applique après une diffusion tentée, y compris si aucun destinataire n'est accessible.
   config.lastBump=Date.now();config.lastReminderFor=0;config.count=(config.count||0)+1;config.lastDelivered=sent;config.lastFailed=failed;
   const g=getGuild(guild.id);g.xp??={};g.xp[i.user.id]=(g.xp[i.user.id]||0)+20;g.v4??={};g.v4.users??={};const player=g.v4.users[i.user.id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};player.coins=(Number(player.coins)||0)+10;
   save();
   await i.editReply({content:`🌍 **Bump effectué !**\n📨 Publicité envoyée à **${sent} serveur(s)**.\n⚠️ ${failed} destination(s) inaccessible(s).\n🎁 +20 XP et +10 coins.\n⏱️ Prochain bump dans 2 heures.`,allowedMentions:noMentions});
  }finally{busy.delete(guild.id);}
  return true;
 }
 return false;
}

// Vérification périodique ; les rappels sont persistants après redémarrage.
// Une notification maximum par bump, envoyée uniquement dans le salon configuré.
let reminderRunning=false;
export async function checkBumpReminders(client,now=Date.now()){
 if(reminderRunning)return {sent:0,failed:0};
 reminderRunning=true;let sent=0,failed=0;
 try{
  for(const guild of client.guilds.cache.values()){
   const cfg=settings(guild.id);
   if(!cfg?.enabled||cfg.reminders===false||!cfg.channelId||!cfg.lastBump)continue;
   if(now-cfg.lastBump<TWO_HOURS||cfg.lastReminderFor===cfg.lastBump)continue;
   const channel=await destination(guild);
   if(!channel){failed++;continue;}
   try{
    // Sauvegarder après succès ; si échec, le prochain passage retentera.
    const role=cfg.reminderRoleId?await guild.roles.fetch(cfg.reminderRoleId).catch(()=>null):null;
    const me=await guild.members.fetchMe().catch(()=>null);
    const canPing=Boolean(role&&!role.managed&&(role.mentionable||channel.permissionsFor(me)?.has(PermissionFlagsBits.MentionEveryone)));
    const mention=canPing?`<@&${role.id}> `:'';
    await channel.send({content:`${mention}🔔 **NexGuard World Bump** : votre serveur peut à nouveau faire un bump ! Utilisez \`/bump envoyer\` dans ce salon pour promouvoir votre communauté. 🌍`,allowedMentions:{parse:[],roles:canPing?[role.id]:[]}});
    cfg.lastReminderFor=cfg.lastBump;save();sent++;
   }catch(e){failed++;console.warn(`[World Bump rappel] ${guild.id}:`,e.code||e.message);}
  }
 }finally{reminderRunning=false;}
 return {sent,failed};
}
