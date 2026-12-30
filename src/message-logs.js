// Journal des messages du serveur officiel uniquement (pas le partenaire) :
// chaque message envoyé, modifié ou supprimé arrive dans un salon réservé au staff,
// avec l'auteur, le salon, le texte et l'heure précise (à la seconde).
import {ChannelType,PermissionFlagsBits as P,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,AuditLogEvent} from 'discord.js';
import {getGuild,save} from './store.js';
import {staffRoles} from './support-server.js';

export const LOG_GUILD='1500230360448106747';
export const LOG_CHANNEL_NAME='📜・logs-messages';
const E={flags:MessageFlags.Ephemeral};
const cfgOf=s=>s.config?.messageLogs||{};
export const isLogGuild=id=>String(id||'')===LOG_GUILD;

/** Heure de Bruxelles à la seconde, ex. « 30/12/2026 22:04:17 ». */
export function exactTime(ms){
 const d=new Date(ms);const p=Object.fromEntries(new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(d).map(x=>[x.type,x.value]));
 return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}
const when=ms=>`<t:${Math.floor(ms/1000)}:F> • **${exactTime(ms)}** (heure de Bruxelles)`;
const cut=(t,n)=>{t=String(t||'');return t.length>n?t.slice(0,n-1)+'…':t;};

// Copie des messages récents : on retrouve le texte d'un message supprimé même s'il n'est plus en mémoire chez Discord.
const recent=new Map();const MAX_RECENT=5000;
export function remember(m){
 recent.set(m.id,{author:m.author.id,tag:m.author.tag||m.author.username,avatar:m.author.displayAvatarURL?.(),channel:m.channelId,content:m.content||'',files:[...(m.attachments?.values?.()||[])].map(a=>a.name||a.url),at:m.createdTimestamp||Date.now()});
 if(recent.size>MAX_RECENT)recent.delete(recent.keys().next().value);
}
export const recall=id=>recent.get(id)||null;

export function shouldLog(s,m){
 const c=cfgOf(s);
 return Boolean(m?.guild&&isLogGuild(m.guild.id)&&c.on&&c.channel&&m.author&&!m.author.bot&&m.channelId!==c.channel);
}

export function sentEmbed(m){
 const files=[...(m.attachments?.values?.()||[])];
 const e=new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:`${m.author.tag||m.author.username} • ${m.author.id}`,iconURL:m.author.displayAvatarURL?.()}).setTitle('💬 Message envoyé')
  .setDescription(cut(m.content||'*(sans texte)*',3500)).addFields({name:'Auteur',value:`<@${m.author.id}>`,inline:true},{name:'Salon',value:`<#${m.channelId}>`,inline:true},{name:'Envoyé le',value:when(m.createdTimestamp||Date.now())});
 if(files.length)e.addFields({name:`📎 Pièces jointes (${files.length})`,value:cut(files.map(a=>a.url||a.name).join('\n'),1024)});
 if(m.url)e.addFields({name:'Lien',value:`[Aller au message](${m.url})`,inline:true});
 return e;
}
export function deletedEmbed(info,{channelId,deletedAt=Date.now(),by=null}={}){
 const e=new EmbedBuilder().setColor(0xe74c3c).setTitle('🗑️ Message supprimé');
 if(!info)return e.setDescription('*(message envoyé avant le démarrage du journal : texte inconnu)*').addFields({name:'Salon',value:`<#${channelId}>`,inline:true},{name:'Supprimé le',value:when(deletedAt)});
 e.setAuthor({name:`${info.tag} • ${info.author}`,iconURL:info.avatar||undefined}).setDescription(cut(info.content||'*(sans texte)*',3500)).addFields(
  {name:'Auteur',value:`<@${info.author}>`,inline:true},{name:'Salon',value:`<#${info.channel||channelId}>`,inline:true},
  {name:'Supprimé par',value:by?`<@${by}>`:'l’auteur lui-même (ou inconnu)',inline:true},
  {name:'Envoyé le',value:when(info.at)},{name:'Supprimé le',value:when(deletedAt)});
 if(info.files?.length)e.addFields({name:'📎 Pièces jointes',value:cut(info.files.join('\n'),1024)});
 return e;
}
export function editedEmbed(before,after){
 return new EmbedBuilder().setColor(0xf1c40f).setAuthor({name:`${after.author.tag||after.author.username} • ${after.author.id}`,iconURL:after.author.displayAvatarURL?.()}).setTitle('✏️ Message modifié').addFields(
  {name:'Auteur',value:`<@${after.author.id}>`,inline:true},{name:'Salon',value:`<#${after.channelId}>`,inline:true},
  {name:'Avant',value:cut(before||'*(inconnu)*',1024)},{name:'Après',value:cut(after.content||'*(sans texte)*',1024)},
  {name:'Envoyé le',value:when(after.createdTimestamp||Date.now())},{name:'Modifié le',value:when(after.editedTimestamp||Date.now())},
  {name:'Lien',value:`[Aller au message](${after.url})`});
}

// File d'envoi : jusqu'à 10 encadrés par message toutes les 3 s, pour ne pas dépasser les limites de Discord.
const queues=new Map();
export function enqueue(guild,channelId,embed){
 let q=queues.get(channelId);if(!q){q={guild,items:[],timer:null};queues.set(channelId,q);}
 q.items.push(embed);if(q.items.length>500)q.items.splice(0,q.items.length-500);
 if(!q.timer){q.timer=setTimeout(()=>flush(channelId).catch(()=>{}),3000);q.timer.unref?.();}
}
export async function flush(channelId){
 const q=queues.get(channelId);if(!q)return;q.timer=null;
 const c=q.guild.channels.cache.get(channelId)||await q.guild.channels.fetch(channelId).catch(()=>null);
 if(!c?.send){q.items=[];return;}
 while(q.items.length){const batch=q.items.splice(0,10);await c.send({embeds:batch,allowedMentions:{parse:[]}}).catch(e=>console.error('Logs messages :',e.message));}
}

export async function onLogMessage(m){
 if(!m?.guild||!isLogGuild(m.guild.id)||m.author?.bot)return;
 remember(m);const s=getGuild(m.guild.id);if(!shouldLog(s,m))return;
 enqueue(m.guild,cfgOf(s).channel,sentEmbed(m));
}
export async function onLogDelete(m){
 if(!m?.guild||!isLogGuild(m.guild.id))return;const s=getGuild(m.guild.id);const c=cfgOf(s);
 if(!c.on||!c.channel||m.channelId===c.channel)return;
 const info=recall(m.id)||(m.author&&!m.partial?{author:m.author.id,tag:m.author.tag||m.author.username,avatar:m.author.displayAvatarURL?.(),channel:m.channelId,content:m.content||'',files:[...(m.attachments?.values?.()||[])].map(a=>a.url),at:m.createdTimestamp}:null);
 if(info&&m.author?.bot)return;
 const deletedAt=Date.now();let by=null;
 if(info&&m.guild.members.me?.permissions?.has?.(P.ViewAuditLog)){
  await new Promise(r=>setTimeout(r,1500));
  const logs=await m.guild.fetchAuditLogs({type:AuditLogEvent.MessageDelete,limit:5}).catch(()=>null);
  const entry=logs?.entries?.find?.(x=>x.target?.id===info.author&&x.extra?.channel?.id===m.channelId&&Date.now()-x.createdTimestamp<20000);
  if(entry?.executor?.id&&entry.executor.id!==info.author)by=entry.executor.id;
 }
 recent.delete(m.id);
 enqueue(m.guild,c.channel,deletedEmbed(info,{channelId:m.channelId,deletedAt,by}));
}
export async function onLogUpdate(a,b){
 if(!b?.guild||!isLogGuild(b.guild.id)||b.author?.bot)return;const s=getGuild(b.guild.id);
 const before=a&&!a.partial?a.content:recall(b.id)?.content;
 if(before===b.content)return;
 remember(b);if(!shouldLog(s,b))return;
 enqueue(b.guild,cfgOf(s).channel,editedEmbed(before,b));
}

// ---------- Génération du salon ----------
export function panel(s){
 const c=cfgOf(s);
 const e=new EmbedBuilder().setColor(0x2f7bff).setTitle('📜 Journal des messages').setDescription([
  'Chaque **message envoyé**, **modifié** ou **supprimé** sur ce serveur est recopié dans un salon réservé au staff :',
  '• qui a envoyé le message,','• le texte et les pièces jointes,','• le salon,','• l’heure précise, à la seconde,','• pour une suppression : qui l’a supprimé, si ce n’est pas l’auteur.','',
  `**Salon :** ${c.channel?`<#${c.channel}>`:'pas encore créé'} • **État :** ${c.on?'🟢 actif':'🔴 désactivé'}`,'',
  'Visible seulement par le staff (fondateurs, gérants, modérateurs, rôle staff) et NexGuard. Personne ne peut y écrire.'].join('\n')).setFooter({text:'Réservé au serveur officiel NexGuard'});
 const b=[new ButtonBuilder().setCustomId('nglog:gen').setLabel(c.channel?'🔄 Régénérer les permissions':'📜 Générer le salon des logs').setStyle(ButtonStyle.Success)];
 if(c.channel)b.push(new ButtonBuilder().setCustomId('nglog:toggle').setLabel(c.on?'⏸️ Mettre en pause':'▶️ Réactiver').setStyle(c.on?ButtonStyle.Secondary:ButtonStyle.Primary));
 return {embeds:[e],components:[new ActionRowBuilder().addComponents(...b)]};
}
export function logOverwrites(guild,s){
 const me=guild.members.me;const staff=staffRoles(guild,s);
 return [{id:guild.roles.everyone.id,deny:[P.ViewChannel]},
  {id:me.id,allow:[P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory,P.AttachFiles]},
  ...staff.map(id=>({id,allow:[P.ViewChannel,P.ReadMessageHistory],deny:[P.SendMessages,P.AddReactions,P.CreatePublicThreads,P.CreatePrivateThreads]}))];
}
export async function generateLogChannel(guild){
 const s=getGuild(guild.id);s.config??={};const c=s.config.messageLogs??={};
 if(!guild.members.me?.permissions?.has?.(P.ManageChannels))return {ok:false,error:'NexGuard a besoin de la permission **Gérer les salons**.'};
 const ow=logOverwrites(guild,s);
 let ch=c.channel&&(guild.channels.cache.get(c.channel)||await guild.channels.fetch(c.channel).catch(()=>null));
 if(ch){await ch.permissionOverwrites.set(ow,'Journal des messages NexGuard');c.on=true;save();return {ok:true,channel:ch,created:false};}
 const cat=[...guild.channels.cache.values()].find(x=>x.type===ChannelType.GuildCategory&&/staff/i.test(x.name.normalize('NFKD')));
 ch=await guild.channels.create({name:LOG_CHANNEL_NAME,type:ChannelType.GuildText,parent:cat?.id,topic:'Journal automatique : messages envoyés, modifiés et supprimés. Réservé au staff.',permissionOverwrites:ow,reason:'Journal des messages NexGuard'});
 c.channel=ch.id;c.on=true;c.created=Date.now();save();
 await ch.send({embeds:[new EmbedBuilder().setColor(0x22c55e).setTitle('✅ Journal des messages activé').setDescription(`À partir de maintenant (${exactTime(Date.now())}), les messages envoyés, modifiés et supprimés sur le serveur arrivent ici.`)]}).catch(()=>{});
 return {ok:true,channel:ch,created:true};
}
export async function handleLogButtons(i){
 if(!i.customId?.startsWith('nglog:'))return false;
 if(!isLogGuild(i.guildId)){await i.reply({content:'Réservé au serveur officiel NexGuard.',...E});return true;}
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur**.',...E});return true;}
 const s=getGuild(i.guildId);
 if(i.customId==='nglog:gen'){const r=await generateLogChannel(i.guild);if(!r.ok){await i.reply({content:r.error,...E});return true;}await i.update(panel(s));await i.followUp({content:r.created?`✅ Salon ${r.channel} créé : visible seulement par le staff, le journal est actif.`:`🔄 Permissions de ${r.channel} remises en place, journal actif.`,...E});return true;}
 if(i.customId==='nglog:toggle'){const c=s.config.messageLogs??={};c.on=!c.on;save();await i.update(panel(s));return true;}
 return false;
}
