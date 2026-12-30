// V33.5 — Programme partenaire : fonctionnalités réservées au serveur officiel et au serveur partenaire.
// La commande /exclusif est enregistrée UNIQUEMENT sur ces serveurs (elle n'existe pas ailleurs)
// et ne compte pas dans la limite des 100 commandes globales.
import {panel as logPanel,isLogGuild} from './message-logs.js';
import {SlashCommandBuilder,PermissionFlagsBits as P,ChannelType,EmbedBuilder,MessageFlags,REST,Routes,ActionRowBuilder,ButtonBuilder,ButtonStyle} from 'discord.js';
import {getGuild,save} from './store.js';
import {snapshotGuild} from './security-v30.js';

export const OFFICIAL_GUILD='1500230360448106747';
export const PARTNER_GUILDS=['1582134123793752236'];
export const EXCLUSIVE_GUILDS=[OFFICIAL_GUILD,...PARTNER_GUILDS];
export const isExclusive=id=>EXCLUSIVE_GUILDS.includes(String(id||''));
export const roleOf=id=>String(id)===OFFICIAL_GUILD?'Serveur officiel':'Serveur partenaire';

// Limites relevées pour les serveurs exclusifs.
export const LIMITS={faq:{normal:15,exclusive:40},tickets:{normal:5,exclusive:10},scheduled:{normal:10,exclusive:25}};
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
 .addSubcommand(s=>s.setName('bans').setDescription('Bannissements partagés entre les serveurs partenaires')
  .addStringOption(o=>o.setName('mode').setDescription('Que faire quand quelqu’un est banni chez le partenaire').setRequired(true)
   .addChoices({name:'Alerte avec bouton « Bannir aussi ici » (conseillé)',value:'alerte'},{name:'Bannir automatiquement ici aussi',value:'auto'},{name:'Désactivé',value:'off'})))
 .addSubcommand(s=>s.setName('pont').setDescription('Salon relié entre les serveurs : les messages sont recopiés chez le partenaire')
  .addChannelOption(o=>o.setName('salon').setDescription('Salon du pont sur ce serveur (vide = désactiver)').addChannelTypes(ChannelType.GuildText)))
 .addSubcommand(s=>s.setName('role').setDescription('Rôle donné aux membres qui sont aussi sur le serveur partenaire')
  .addRoleOption(o=>o.setName('role').setDescription('Rôle à donner (vide = désactiver)')))
 .addSubcommand(s=>s.setName('verifier').setDescription('Vérifier un membre : est-il banni ou présent chez le partenaire ?')
  .addUserOption(o=>o.setName('membre').setDescription('Membre ou utilisateur').setRequired(true)))
 .addSubcommand(s=>s.setName('sauvegarde').setDescription('Sauvegarde automatique quotidienne des rôles et salons')
  .addBooleanOption(o=>o.setName('actif').setDescription('Sauvegarde chaque jour').setRequired(true)))
 .addSubcommand(s=>s.setName('logs').setDescription('Journal des messages (serveur officiel) : générer le salon réservé au staff'))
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
 if(sub==='logs'){if(!isLogGuild(i.guildId)){await i.reply({content:'📜 Le journal des messages est réservé au serveur officiel NexGuard.',...E});return true;}await i.reply({...logPanel(s),...E});return true;}
 if(sub==='statut'){
  const others=EXCLUSIVE_GUILDS.filter(x=>x!==i.guildId).map(x=>i.client.guilds.cache.get(x)?.name||'(NexGuard n’y est pas encore)');
  const e=new EmbedBuilder().setColor(0xf1c40f).setTitle(`💎 ${roleOf(i.guildId)} NexGuard`).setDescription([
   `**${i.guild.name}** fait partie du programme partenaire de NexGuard.`,
   `🤝 En collaboration avec : ${others.join(', ')}`,'',
   '**Avantages exclusifs**',
   `${boostOf(i.guildId,s)===2?'🟢':'🔴'} **Bonus ×2** : XP des messages et récompenses de \`/economie\` doublées (\`/exclusif boost\`)`,
   '📣 **Annonces premium** : encadré coloré, grande image, mention (`/exclusif annonce`)',
   `🌐 **Annonces croisées** : un message publié sur les deux serveurs à la fois (\`/exclusif croisee\`) — salon : ${s.config.exclusiveCrossChannel?`<#${s.config.exclusiveCrossChannel}>`:'non choisi (`/exclusif salon`)'}`,
   `🎫 **Limites relevées** : ${LIMITS.tickets.exclusive} tickets ouverts par membre (au lieu de ${LIMITS.tickets.normal}), ${LIMITS.faq.exclusive} réponses FAQ (au lieu de ${LIMITS.faq.normal}), ${LIMITS.scheduled.exclusive} messages programmés (au lieu de ${LIMITS.scheduled.normal})`,
   `🚫 **Bannissements partagés** : ${({alerte:'alerte avec bouton',auto:'automatique'})[s.config.exclusiveBanSync]||'désactivés'} (\`/exclusif bans\`) + alerte quand un banni du partenaire arrive`,
   `🌉 **Pont entre staffs** : ${s.config.exclusiveBridge?`<#${s.config.exclusiveBridge}>`:'désactivé'} (\`/exclusif pont\`)`,
   `🤝 **Rôle partenaire** : ${s.config.exclusivePartnerRole?`<@&${s.config.exclusivePartnerRole}>`:'désactivé'} pour les membres présents sur les deux serveurs (\`/exclusif role\`)`,
   `🔎 **Vérification croisée** d’un membre (\`/exclusif verifier\`)`,
   `${s.config.exclusiveAutoBackup!==false?'🟢':'🔴'} **Sauvegarde automatique** chaque jour des rôles et salons (\`/exclusif sauvegarde\`, restauration avec \`/structure\`)`,
   '🏅 **Badge** « Serveur partenaire » dans `/config panneau`'].join('\n')).setFooter({text:'Réservé au serveur officiel et aux partenaires de BGYT INC GAME STUDIO™'});
  await i.reply({embeds:[e],...E});return true;
 }
 if(sub==='bans'){
  const mode=i.options.getString('mode');s.config.exclusiveBanSync=mode==='off'?null:mode;save();
  const warn=mode!=='off'&&!i.guild.members.me?.permissions?.has(P.BanMembers)?'\n⚠️ Donne à NexGuard la permission **Bannir des membres** sur ce serveur.':'';
  await i.reply({content:(mode==='off'?'🔴 Bannissements partagés désactivés sur ce serveur.':mode==='auto'?'🟢 Un membre banni chez le partenaire sera **banni automatiquement ici** (sauf le staff).':'🟢 Tu recevras une **alerte avec un bouton** quand un membre est banni chez le partenaire.')+`\nLes alertes arrivent dans ${alertChannelText(s)}.`+warn,...E});return true;
 }
 if(sub==='pont'){
  const c=i.options.getChannel('salon');
  if(!c){delete s.config.exclusiveBridge;save();await i.reply({content:'🔴 Pont désactivé sur ce serveur.',...E});return true;}
  if(!canPost(i.guild,c)){await i.reply({content:`⛔ NexGuard ne peut pas écrire dans <#${c.id}>.`,...E});return true;}
  s.config.exclusiveBridge=c.id;save();
  await i.reply({content:`🌉 Pont activé : les messages de <#${c.id}> seront recopiés dans le salon du pont du serveur partenaire, et inversement.\nLe partenaire doit aussi faire \`/exclusif pont\` de son côté. Conseil : un salon réservé au staff.`,...E});return true;
 }
 if(sub==='role'){
  const r=i.options.getRole('role');
  if(!r){delete s.config.exclusivePartnerRole;save();await i.reply({content:'🔴 Rôle partenaire désactivé.',...E});return true;}
  const me=i.guild.members.me;
  if(r.managed||r.id===i.guildId||r.permissions?.has?.(P.Administrator)||!me?.permissions?.has(P.ManageRoles)||(me.roles?.highest?.position??0)<=r.position){
   await i.reply({content:'⛔ NexGuard ne peut pas donner ce rôle (rôle géré, administrateur, ou placé au-dessus du rôle de NexGuard).',...E});return true;}
  s.config.exclusivePartnerRole=r.id;save();
  await i.reply({content:`🤝 Les membres présents aussi sur le serveur partenaire recevront <@&${r.id}> à leur arrivée. Les membres déjà présents le reçoivent au fil de l’heure.`,...E});return true;
 }
 if(sub==='verifier'){
  const u=i.options.getUser('membre');await i.deferReply({flags:MessageFlags.Ephemeral});
  const lines=[];
  for(const gid of EXCLUSIVE_GUILDS.filter(x=>x!==i.guildId)){
   const g=i.client.guilds.cache.get(gid);if(!g){lines.push(`⚪ Serveur ${gid} : NexGuard n’y est pas.`);continue;}
   const r=await crossStatus(g,u.id);
   lines.push(`**${g.name}** : ${r.banned?`🚫 **banni**${r.reason?` — ${r.reason}`:''}`:r.member?'✅ membre du serveur':'➖ pas membre'}${r.bansUnknown?' (bannissements non vérifiables : permission manquante)':''}`);
  }
  await i.editReply({content:`🔎 **Vérification croisée de ${u.tag}**\n${lines.join('\n')}`.slice(0,2000)});return true;
 }
 if(sub==='sauvegarde'){
  s.config.exclusiveAutoBackup=i.options.getBoolean('actif');save();
  await i.reply({content:s.config.exclusiveAutoBackup?'🟢 Sauvegarde automatique activée : une copie des rôles et salons chaque jour (visible avec `/structure liste`).':'🔴 Sauvegarde automatique coupée.',...E});return true;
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

// ---------- Fonctions automatiques des partenaires ----------
function alertChannelText(s){const id=s.config?.logs||s.config?.exclusiveCrossChannel;return id?`<#${id}>`:'le salon des journaux (à choisir dans /config panneau)';}
async function alertChannel(guild){
 const s=getGuild(guild.id);for(const id of [s.config?.logs,s.config?.exclusiveCrossChannel].filter(Boolean)){const c=await guild.channels.fetch(id).catch(()=>null);if(canPost(guild,c))return c;}
 return null;
}
/** Statut d'un utilisateur sur un serveur : banni ? membre ? */
export async function crossStatus(guild,userId){
 const out={banned:false,member:false,reason:null,bansUnknown:false};
 if(guild.members?.me?.permissions?.has?.(P.BanMembers)){
  const b=await guild.bans.fetch({user:userId,force:true}).catch(()=>null);if(b){out.banned=true;out.reason=b.reason||null;}
 } else out.bansUnknown=true;
 if(!out.banned)out.member=!!(await guild.members.fetch({user:userId,force:false}).catch(()=>null));
 return out;
}
const isProtected=(m,guild)=>!!m&&(m.id===guild.ownerId||m.permissions?.has?.(P.Administrator)||m.permissions?.has?.(P.ManageGuild)||m.permissions?.has?.(P.BanMembers));

/** Événement : quelqu'un est banni sur un serveur exclusif → alerte ou bannissement chez le partenaire. */
export async function onPartnerBan(ban){
 const src=ban.guild;if(!isExclusive(src.id))return 0;const user=ban.user;let n=0;
 for(const gid of EXCLUSIVE_GUILDS.filter(x=>x!==src.id)){
  const g=src.client?.guilds?.cache?.get(gid);if(!g)continue;const s=getGuild(gid);const mode=s.config?.exclusiveBanSync;if(!mode)continue;
  if(await g.bans.fetch({user:user.id,force:true}).catch(()=>null))continue;// déjà banni ici : pas de boucle
  const member=await g.members.fetch(user.id).catch(()=>null);
  const reason=`Banni sur ${src.name} (serveur partenaire)${ban.reason?` : ${ban.reason}`:''}`.slice(0,450);
  const c=await alertChannel(g);
  if(mode==='auto'&&!isProtected(member,g)&&g.members.me?.permissions?.has(P.BanMembers)){
   const ok=await g.members.ban(user.id,{reason}).then(()=>true).catch(()=>false);
   await c?.send({content:ok?`🚫 **Bannissement partagé** : ${user.tag} (\`${user.id}\`) a été banni automatiquement. ${reason}`:`⚠️ Bannissement partagé impossible pour ${user.tag} (permission ou rôle trop haut).`,allowedMentions:{parse:[]}}).catch(()=>{});
   n++;continue;
  }
  if(!c)continue;
  const row=new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`ngex:ban:${user.id}`).setEmoji('🚫').setLabel('Bannir aussi ici').setStyle(ButtonStyle.Danger).setDisabled(isProtected(member,g)),
   new ButtonBuilder().setCustomId(`ngex:ignore:${user.id}`).setLabel('Ignorer').setStyle(ButtonStyle.Secondary));
  const e=new EmbedBuilder().setColor(0xe74c3c).setTitle('🚫 Banni chez le serveur partenaire')
   .setDescription(`**${user.tag}** (\`${user.id}\`) vient d’être banni sur **${src.name}**.\n${ban.reason?`Raison : ${String(ban.reason).slice(0,500)}\n`:''}${member?'⚠️ **Cette personne est membre de ce serveur.**':'Cette personne n’est pas sur ce serveur : la bannir l’empêchera d’arriver.'}${isProtected(member,g)?'\n🛡️ C’est un membre du staff ici : bannissement désactivé.':''}`)
   .setThumbnail(user.displayAvatarURL?.()||null).setTimestamp();
  await c.send({embeds:[e],components:[row],allowedMentions:{parse:[]}}).catch(()=>{});n++;
 }
 return n;
}
/** Boutons des alertes de bannissement partagé. */
export async function handleExclusiveButtons(i){
 if(!i.isButton?.()||!String(i.customId||'').startsWith('ngex:'))return false;
 const [,kind,uid]=i.customId.split(':');
 if(!isExclusive(i.guildId)||!i.memberPermissions?.has(P.BanMembers)){await i.reply({content:'⛔ Il faut la permission **Bannir des membres**.',...E});return true;}
 if(kind==='ignore'){await i.update({content:`➖ Alerte ignorée par ${i.user}.`,components:[],allowedMentions:{parse:[]}});return true;}
 const member=await i.guild.members.fetch(uid).catch(()=>null);
 if(isProtected(member,i.guild)){await i.reply({content:'🛡️ Ce membre fait partie du staff ici : bannissement refusé.',...E});return true;}
 const ok=await i.guild.members.ban(uid,{reason:`Bannissement partagé (serveur partenaire) — confirmé par ${i.user.tag}`}).then(()=>true).catch(()=>false);
 await i.update({content:ok?`🚫 Banni ici aussi par ${i.user}.`:'⚠️ Impossible de bannir (permission ou rôle trop haut).',components:ok?[]:i.message.components,allowedMentions:{parse:[]}});
 return true;
}
/** Événement : arrivée d'un membre sur un serveur exclusif → alerte s'il est banni chez le partenaire, rôle partenaire s'il y est membre. */
export async function onPartnerJoin(member){
 const guild=member.guild;if(!isExclusive(guild.id)||member.user?.bot)return;
 const s=getGuild(guild.id);
 for(const gid of EXCLUSIVE_GUILDS.filter(x=>x!==guild.id)){
  const g=member.client?.guilds?.cache?.get(gid);if(!g)continue;
  const r=await crossStatus(g,member.id);
  if(r.banned){const c=await alertChannel(guild);await c?.send({content:`⚠️ **Arrivée à surveiller** : <@${member.id}> (${member.user.tag}) est **banni sur ${g.name}**${r.reason?` — ${String(r.reason).slice(0,300)}`:''}.`,allowedMentions:{parse:[]}}).catch(()=>{});}
  if(r.member&&s.config?.exclusivePartnerRole)await member.roles.add(s.config.exclusivePartnerRole,'Membre du serveur partenaire').catch(()=>{});
 }
}
/** Pont : recopie un message du salon relié vers le salon relié du partenaire. */
export async function onBridgeMessage(m){
 if(!m.guild||m.author?.bot||!isExclusive(m.guild.id))return false;
 const s=getGuild(m.guild.id);if(!s.config?.exclusiveBridge||m.channelId!==s.config.exclusiveBridge)return false;
 const files=[...(m.attachments?.values?.()||[])];const img=files.find(a=>String(a.contentType||'').startsWith('image/'));
 const text=[m.content||'',...files.filter(a=>a!==img).map(a=>`📎 ${a.url}`)].join('\n').trim();
 if(!text&&!img)return false;
 let n=0;
 for(const gid of EXCLUSIVE_GUILDS.filter(x=>x!==m.guild.id)){
  const g=m.client.guilds.cache.get(gid);const cid=g&&getGuild(gid).config?.exclusiveBridge;if(!cid)continue;
  const c=await g.channels.fetch(cid).catch(()=>null);if(!canPost(g,c))continue;
  const e=new EmbedBuilder().setColor(0x5865f2).setAuthor({name:`${m.member?.displayName||m.author.username} • ${m.guild.name}`.slice(0,256),iconURL:m.author.displayAvatarURL?.()||undefined}).setTimestamp();
  if(text)e.setDescription(text.slice(0,4000));if(img)e.setImage(img.url);
  if(await c.send({embeds:[e],allowedMentions:{parse:[]}}).then(()=>true).catch(()=>false))n++;
 }
 if(n)await m.react('🌉').catch(()=>{});
 return n>0;
}
const lastBackupScan={at:0};
/** Toutes les minutes : sauvegarde quotidienne + rôle partenaire pour les membres déjà présents (une fois par heure). */
export async function scanExclusive(client){
 const now=Date.now();
 for(const gid of EXCLUSIVE_GUILDS){
  const guild=client.guilds.cache.get(gid);if(!guild)continue;const s=getGuild(gid);s.config??={};
  if(s.config.exclusiveAutoBackup!==false&&now-(s.config.exclusiveBackupAt||0)>=86400e3){
   s.config.exclusiveBackupAt=now;
   try{const data=snapshotGuild(guild);s.backups??=[];const entry={name:`Sauvegarde automatique du ${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})}`,at:now,by:'NexGuard',auto:true,data};
    const k=s.backups.findIndex(b=>b.auto);if(k>=0)s.backups[k]=entry;else if(s.backups.length<3)s.backups.push(entry);}catch(e){console.error('Sauvegarde auto',gid,e.message);}
   save();
  }
 }
 if(now-lastBackupScan.at<3600e3)return;lastBackupScan.at=now;
 for(const gid of EXCLUSIVE_GUILDS){
  const guild=client.guilds.cache.get(gid);const roleId=guild&&getGuild(gid).config?.exclusivePartnerRole;if(!roleId)continue;
  const members=await guild.members.fetch().catch(()=>null);if(!members)continue;
  for(const other of EXCLUSIVE_GUILDS.filter(x=>x!==gid).map(x=>client.guilds.cache.get(x)).filter(Boolean)){
   const theirs=await other.members.fetch().catch(()=>null);if(!theirs)continue;
   let k=0;for(const m of members.values()){if(m.user.bot||m.roles.cache.has(roleId)||!theirs.has(m.id))continue;await m.roles.add(roleId,'Membre du serveur partenaire').catch(()=>{});if(++k>=50)break;}
  }
 }
}
