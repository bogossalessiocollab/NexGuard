// Journal des messages (V50.1 : disponible sur tous les serveurs, activé par le staff de chaque serveur) :
// chaque message envoyé, modifié ou supprimé arrive dans un salon réservé au staff,
// avec l'auteur, le salon, le texte et l'heure précise (à la seconde).
import {ChannelType,PermissionFlagsBits as P,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,AuditLogEvent,ChannelSelectMenuBuilder} from 'discord.js';
import {getGuild,save} from './store.js';
import {staffRoles} from './support-server.js';

export const LOG_GUILD='1500230360448106747';
export const LOG_CHANNEL_NAME='📜・logs-messages';
const E={flags:MessageFlags.Ephemeral};
const cfgOf=s=>s.config?.messageLogs||{};
export const isLogGuild=id=>Boolean(id);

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

export function sentEmbed(m,title='💬 Message envoyé'){
 const files=[...(m.attachments?.values?.()||[])];
 const e=new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:`${m.author.tag||m.author.username} • ${m.author.id}`,iconURL:m.author.displayAvatarURL?.()}).setTitle(title)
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
const embedSize=e=>{try{return JSON.stringify(e.toJSON?.()??e.data??e).length;}catch{return 6000;}};
export async function flush(channelId){
 const q=queues.get(channelId);if(!q)return;q.timer=null;
 const c=q.guild.channels.cache.get(channelId)||await q.guild.channels.fetch(channelId).catch(()=>null);
 if(!c?.send){q.items=[];return;}
 while(q.items.length){const batch=[];let size=0;while(q.items.length&&batch.length<10){const n=embedSize(q.items[0]);if(batch.length&&size+n>5500)break;batch.push(q.items.shift());size+=n;}await c.send({embeds:batch,allowedMentions:{parse:[]}}).catch(e=>console.error('Logs messages :',e.message));}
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
  `**Salon :** ${c.channel?`<#${c.channel}>`:'pas encore créé'} • **État :** ${c.on?'🟢 actif':'🔴 désactivé'}`,
  `**Anciens messages :** ${c.import?.running?`⏳ import en cours (${c.import.count||0} recopiés)`:c.import?.finished?`✅ ${c.import.count||0} recopiés`:'pas encore recopiés'}`,'',
  'Visible seulement par le staff (fondateurs, gérants, modérateurs, rôle staff) et NexGuard. Personne ne peut y écrire.',
  c.backfill?.running?'📥 Recopie de l’historique **en cours**…':c.backfill?.finished?`📥 Historique recopié (${c.backfill.count||0} messages).`:''].join('\n')).setFooter({text:'NexGuard • journal des messages'});
 const b=[new ButtonBuilder().setCustomId('nglog:gen').setLabel(c.channel?'🔄 Régénérer les permissions':'📜 Générer le salon des logs').setStyle(ButtonStyle.Success)];
 if(c.channel)b.push(new ButtonBuilder().setCustomId('nglog:import').setLabel(c.import?.running?'⏳ Import en cours…':c.import?.finished?'📥 Importer à nouveau les salons manquants':'📥 Recopier les anciens messages').setStyle(ButtonStyle.Primary).setDisabled(Boolean(c.import?.running)));
 if(c.channel&&!c.backfill?.running)b.push(new ButtonBuilder().setCustomId('nglog:history').setLabel('📥 Recopier l’historique').setStyle(ButtonStyle.Primary));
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
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur**.',...E});return true;}
 const s=getGuild(i.guildId);
 if(i.customId==='nglog:gen'){const r=await generateLogChannel(i.guild);if(!r.ok){await i.reply({content:r.error,...E});return true;}await i.update(panel(s));await i.followUp({content:r.created?`✅ Salon ${r.channel} créé : visible seulement par le staff, le journal est actif.`:`🔄 Permissions de ${r.channel} remises en place, journal actif.`,...E});return true;}
 if(i.customId==='nglog:import'){const c=s.config.messageLogs||{};if(!c.channel){await i.reply({content:'Génère d’abord le salon des logs.',...E});return true;}if(importing.has(i.guildId)){await i.reply({content:'⏳ L’import est déjà en cours.',...E});return true;}c.import={...(c.import||{}),running:true,finished:false,done:c.import?.done||{},count:c.import?.count||0,started:Date.now()};c.created??=Date.now();save();await i.update(panel(s));await i.followUp({content:'📥 Import lancé : les anciens messages de chaque salon sont recopiés dans le salon des logs, du plus ancien au plus récent. Ça peut prendre du temps s’il y en a beaucoup.',...E});importHistory(i.guild).catch(e=>console.error('Import logs :',e.message));return true;}
 if(i.customId==='nglog:history'){const c=s.config.messageLogs||{};if(!c.channel){await i.reply({content:'Génère d’abord le salon des logs.',...E});return true;}if(c.backfill?.running){await i.reply({content:'La recopie est déjà en cours.',...E});return true;}c.backfill={running:true,done:[],count:0,before:c.created||Date.now(),started:Date.now()};save();await i.update(panel(s));await i.followUp({content:'📥 Recopie lancée : les anciens messages (jusqu’à 500 par salon) arrivent dans le salon des logs, du plus ancien au plus récent. Ça peut prendre plusieurs minutes.',...E});runBackfill(i.guild).catch(e=>console.error('Historique logs :',e.message));return true;}
 if(i.customId==='nglog:toggle'){const c=s.config.messageLogs??={};c.on=!c.on;save();await i.update(panel(s));return true;}
 return false;
}

// ---------- Recopie des anciens messages ----------
export const MAX_PER_CHANNEL=5000;
const importing=new Set();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function importableChannels(guild,logId){
 const me=guild.members.me;
 return [...guild.channels.cache.values()].filter(c=>c.id!==logId&&(c.type===ChannelType.GuildText||c.type===ChannelType.GuildAnnouncement||c.type===ChannelType.GuildVoice)&&c.messages&&(!c.permissionsFor||c.permissionsFor(me)?.has?.([P.ViewChannel,P.ReadMessageHistory])!==false))
  .sort((a,b)=>(a.rawPosition??a.position??0)-(b.rawPosition??b.position??0));
}
/** Lit l'historique d'un salon (du plus récent au plus ancien) puis le renvoie dans l'ordre chronologique. */
export async function readHistory(ch,before,max=MAX_PER_CHANNEL){
 const out=[];let cursor;
 while(out.length<max){
  const batch=await ch.messages.fetch({limit:100,...(cursor?{before:cursor}:{})}).catch(()=>null);if(!batch?.size)break;
  for(const m of batch.values())if(!m.author?.bot&&(m.createdTimestamp||0)<before&&(m.content||m.attachments?.size))out.push(m);
  cursor=[...batch.values()].at(-1)?.id;if(batch.size<100)break;
 }
 return out.slice(0,max).sort((a,b)=>(a.createdTimestamp||0)-(b.createdTimestamp||0));
}
export async function importHistory(guild,{pause=1200}={}){
 if(importing.has(guild.id))return null;importing.add(guild.id);
 const s=getGuild(guild.id);const c=s.config.messageLogs;
 try{
  const log=guild.channels.cache.get(c.channel)||await guild.channels.fetch(c.channel).catch(()=>null);if(!log?.send)return null;
  await guild.channels.fetch().catch(()=>{});
  const imp=c.import??={done:{},count:0};imp.running=true;imp.done??={};
  const before=c.created||Date.now();
  for(const ch of importableChannels(guild,c.channel)){
   if(imp.done[ch.id])continue;
   imp.pos??={};const from=imp.pos[ch.id]||0;
   const msgs=(await readHistory(ch,before)).filter(m=>(m.createdTimestamp||0)>from);
   if(msgs.length){
    if(!from)await log.send({content:`📂 **Historique de <#${ch.id}>** — ${msgs.length} message(s)${msgs.length>=MAX_PER_CHANNEL?` (les ${MAX_PER_CHANNEL} plus récents)`:''}`,allowedMentions:{parse:[]}}).catch(()=>{});
    for(let k=0;k<msgs.length;k+=10){
     const batch=msgs.slice(k,k+10);for(const m of batch)remember(m);
     await log.send({embeds:batch.map(m=>sentEmbed(m,'🕰️ Ancien message')),allowedMentions:{parse:[]}}).catch(e=>console.error('Import logs :',e.message));
     imp.count=(imp.count||0)+batch.length;imp.pos[ch.id]=batch.at(-1).createdTimestamp||0;save();if(pause)await sleep(pause);
    }
   }
   imp.done[ch.id]=true;save();
  }
  imp.running=false;imp.finished=Date.now();save();
  await log.send({embeds:[new EmbedBuilder().setColor(0x22c55e).setTitle('✅ Anciens messages recopiés').setDescription(`${imp.count} message(s) recopié(s). Les messages supprimés avant l’activation du journal ne peuvent pas être récupérés.`)]}).catch(()=>{});
  return imp;
 }finally{importing.delete(guild.id);}
}
/** Après un redémarrage : reprend un import interrompu (les salons déjà faits ne sont pas recopiés deux fois). */
export async function resumeImport(client){
 const g=client.guilds.cache.get(LOG_GUILD);if(!g)return;const c=getGuild(g.id).config?.messageLogs;
 if(c?.import?.running)await importHistory(g);
}

// ---------- Recopie de l'historique (messages envoyés avant l'activation) ----------
export const BACKFILL_PER_CHANNEL=500;
const running=new Set();
export function historyLines(msgs){return msgs.filter(m=>!m.author?.bot).map(m=>{const files=[...(m.attachments?.values?.()||[])].map(a=>a.url).join(' ');return `\`${exactTime(m.createdTimestamp)}\` <@${m.author.id}> : ${cut((m.content||'')+(files?` 📎 ${files}`:''),900)||'*(sans texte)*'}`;});}
export function packLines(lines,max=3900){const out=[];let cur='';for(const l of lines){if(cur&&cur.length+l.length+1>max){out.push(cur);cur='';}cur+=(cur?'\n':'')+l;}if(cur)out.push(cur);return out;}
export async function runBackfill(guild,{pause=1300}={}){
 if(running.has(guild.id))return;running.add(guild.id);
 try{
  const s=getGuild(guild.id);const c=s.config?.messageLogs;const b=c?.backfill;if(!c?.channel||!b?.running)return;
  const logCh=guild.channels.cache.get(c.channel)||await guild.channels.fetch(c.channel).catch(()=>null);if(!logCh?.send){b.running=false;save();return;}
  const me=guild.members.me;
  const chans=[...(await guild.channels.fetch().catch(()=>guild.channels.cache)).values()].filter(x=>x&&[ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(x.type)&&x.id!==c.channel&&x.messages&&(!x.permissionsFor||x.permissionsFor(me)?.has?.([P.ViewChannel,P.ReadMessageHistory])));
  for(const ch of chans){
   if(b.done.includes(ch.id))continue;
   const all=[];let before;
   for(let p=0;p<Math.ceil(BACKFILL_PER_CHANNEL/100);p++){
    const batch=await ch.messages.fetch({limit:100,...(before?{before}:{})}).catch(()=>null);if(!batch?.size)break;
    const arr=[...batch.values()];all.push(...arr.filter(m=>(m.createdTimestamp||0)<b.before));before=arr.at(-1).id;if(batch.size<100)break;
   }
   const msgs=all.sort((x,y)=>x.createdTimestamp-y.createdTimestamp);const lines=historyLines(msgs);
   const parts=packLines(lines);
   for(let k=0;k<parts.length;k++){
    await logCh.send({embeds:[new EmbedBuilder().setColor(0x64748b).setTitle(`📥 Historique — #${ch.name}${parts.length>1?` (${k+1}/${parts.length})`:''}`).setDescription(parts[k])],allowedMentions:{parse:[]}}).catch(e=>console.error('Historique logs :',e.message));
    if(pause)await new Promise(r=>setTimeout(r,pause));
   }
   b.count=(b.count||0)+lines.length;b.done.push(ch.id);save();
  }
  b.running=false;b.finished=Date.now();save();
  await logCh.send({embeds:[new EmbedBuilder().setColor(0x22c55e).setTitle('📥 Historique recopié').setDescription(`${b.count} anciens messages recopiés (jusqu’à ${BACKFILL_PER_CHANNEL} par salon). Les messages supprimés avant l’activation du journal ne peuvent pas être retrouvés.`)]}).catch(()=>{});
 }finally{running.delete(guild.id);}
}
/** Au démarrage : reprend une recopie interrompue par un redémarrage. */
export async function resumeBackfills(client){for(const g of client.guilds.cache.values()){const b=getGuild(g.id).config?.messageLogs?.backfill;if(b?.running)runBackfill(g).catch(e=>console.error('Historique logs :',e.message));}}

// ---------- Commandes /config journal et /config vocal ----------
export async function handleConfigExtra(i){
 if(!i.isChatInputCommand?.()||i.commandName!=='config')return false;
 const sub=i.options.getSubcommand(false);if(sub!=='journal'&&sub!=='vocal')return false;
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur**.',...E});return true;}
 const s=getGuild(i.guildId);s.config??={};
 if(sub==='journal'){await i.reply({...panel(s),...E});return true;}
 await i.reply({...voicePanel(s),...E});return true;
}

// ---------- Vocal permanent : NexGuard reste connecté, revient après chaque redémarrage ----------
export const VOICE_NAME='🔊・NexGuard 24/7';
export function voicePanel(s){
 const v=s.config?.botVoice||{};
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('🔊 Vocal permanent de NexGuard').setDescription([
  'NexGuard reste connecté **en permanence** dans un salon vocal (micro et son coupés, il ne parle pas et n’écoute pas).',
  'Il ne se déconnecte que pendant un redémarrage, puis se **reconnecte tout seul**.','',
  `**Salon :** ${v.channel?`<#${v.channel}>`:'aucun'} • **État :** ${v.channel&&v.on!==false?'🟢 actif':'🔴 désactivé'}`].join('\n'));
 const r1=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngvoc:create').setLabel('🔊 Créer le salon vocal').setStyle(ButtonStyle.Success),...(v.channel?[new ButtonBuilder().setCustomId('ngvoc:off').setLabel(v.on===false?'▶️ Reconnecter':'⏹️ Déconnecter').setStyle(v.on===false?ButtonStyle.Primary:ButtonStyle.Danger)]:[]));
 const r2=new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId('ngvoc:pick').setPlaceholder('…ou choisir un salon vocal existant').setChannelTypes(ChannelType.GuildVoice,ChannelType.GuildStageVoice).setMinValues(1).setMaxValues(1));
 return {embeds:[e],components:[r1,r2]};
}
export function voicePayload(guildId,channelId){return {op:4,d:{guild_id:String(guildId),channel_id:channelId?String(channelId):null,self_mute:true,self_deaf:true}};}
export async function joinVoice(guild,channelId){
 const shard=guild.shard;if(!shard?.send)return false;
 try{await shard.send(voicePayload(guild.id,channelId));return true;}catch(e){console.error('Vocal permanent :',e.message);return false;}
}
export async function ensureVoices(client){
 for(const g of client.guilds.cache.values()){
  const v=getGuild(g.id).config?.botVoice;if(!v?.channel||v.on===false)continue;
  if(g.members.me?.voice?.channelId===v.channel)continue;
  const ch=g.channels.cache.get(v.channel)||await g.channels.fetch(v.channel).catch(()=>null);if(!ch)continue;
  if(ch.permissionsFor&&!ch.permissionsFor(g.members.me)?.has?.([P.ViewChannel,P.Connect]))continue;
  await joinVoice(g,v.channel);
 }
}
export function startVoiceKeeper(client){setTimeout(()=>ensureVoices(client).catch(()=>{}),15000);const t=setInterval(()=>ensureVoices(client).catch(()=>{}),3*60000);t.unref?.();}
export async function onBotVoiceState(o,n){
 if(n?.id!==n?.client?.user?.id)return;const v=getGuild(n.guild.id).config?.botVoice;
 if(v?.channel&&v.on!==false&&n.channelId!==v.channel)setTimeout(()=>ensureVoices(n.client).catch(()=>{}),20000);
}
export async function handleVoiceButtons(i){
 if(!i.customId?.startsWith('ngvoc:'))return false;
 if(!i.memberPermissions?.has(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur**.',...E});return true;}
 const s=getGuild(i.guildId);s.config??={};const v=s.config.botVoice??={};
 if(i.customId==='ngvoc:create'){
  if(!i.guild.members.me?.permissions?.has?.(P.ManageChannels)){await i.reply({content:'NexGuard a besoin de la permission **Gérer les salons**.',...E});return true;}
  const me=i.guild.members.me;
  const ch=await i.guild.channels.create({name:VOICE_NAME,type:ChannelType.GuildVoice,permissionOverwrites:[{id:i.guild.roles.everyone.id,allow:[P.ViewChannel],deny:[P.Speak]},{id:me.id,allow:[P.ViewChannel,P.Connect]}],reason:'Vocal permanent NexGuard'}).catch(()=>null);
  if(!ch){await i.reply({content:'Impossible de créer le salon vocal.',...E});return true;}
  v.channel=ch.id;v.on=true;save();await joinVoice(i.guild,ch.id);await i.update(voicePanel(s));await i.followUp({content:`🔊 ${ch} créé : NexGuard s’y connecte et y restera.`,...E});return true;
 }
 if(i.customId==='ngvoc:pick'){const id=i.values[0];v.channel=id;v.on=true;save();const ok=await joinVoice(i.guild,id);await i.update(voicePanel(s));await i.followUp({content:ok?`🔊 NexGuard se connecte dans <#${id}> et y restera.`:'Connexion impossible pour le moment : NexGuard réessaiera tout seul.',...E});return true;}
 if(i.customId==='ngvoc:off'){v.on=v.on===false;save();await joinVoice(i.guild,v.on?v.channel:null);await i.update(voicePanel(s));return true;}
 return false;
}
