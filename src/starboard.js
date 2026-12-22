// V35 — Starboard : les messages qui reçoivent assez d'étoiles sont mis en avant dans un salon dédié.
// Réglage dans /config panneau → « Starboard ». Identifiants : ngstar:
// - seuil, émoji et salon réglables par serveur ; salons exclus ;
// - les étoiles de l'auteur et des bots ne comptent pas (sauf réglage) ;
// - les salons privés (staff…) et NSFW ne sont jamais recopiés dans un salon public ;
// - un message supprimé disparaît aussi du starboard ; le staff peut retirer un message.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngstar:';
export const DEFAULT_EMOJI='⭐';
export const DEFAULT_THRESHOLD=3;
export const MAX_POSTS=2000;        // historique gardé par serveur (les plus anciens sont oubliés)
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const TEXT=[ChannelType.GuildText,ChannelType.GuildAnnouncement];
export const isStarId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Réglages ----------
export function settings(s){
 const b=(s.starboard&&typeof s.starboard==='object')?s.starboard:(s.starboard={});
 b.enabled??=false;b.channel??=null;b.threshold??=DEFAULT_THRESHOLD;b.emoji??=DEFAULT_EMOJI;
 b.selfStar??=false;b.removeBelow??=true;b.allowPrivate??=false;
 if(!Array.isArray(b.excluded))b.excluded=[];
 if(!b.posts||typeof b.posts!=='object')b.posts={};
 return b;
}

/** Lit l'émoji choisi : un émoji Unicode ou un émoji du serveur <:nom:id>. Renvoie {emoji} ou {error}. */
export function parseEmoji(text){
 const t=String(text??'').trim();
 if(!t)return {emoji:DEFAULT_EMOJI};
 const custom=/^<a?:(\w{2,32}):(\d{15,22})>$/.exec(t);
 if(custom)return {emoji:t};
 const one=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('fr',{granularity:'grapheme'}).segment(t)].length===1:t.length<=8;
 if(one&&t.length<=16&&/\p{Extended_Pictographic}/u.test(t)&&!/[\s\w]/.test(t))return {emoji:t};
 return {error:'Émoji non compris : colle un seul émoji (⭐, 🌟, 🔥…) ou un émoji du serveur.'};
}
const emojiId=e=>/^<a?:\w+:(\d+)>$/.exec(String(e))?.[1]||null;
const stripVS=t=>String(t??'').replace(/\ufe0f/g,'');
/** La réaction correspond-elle à l'émoji du starboard ? */
export function sameEmoji(reactionEmoji,configured){
 const id=emojiId(configured);
 if(id)return reactionEmoji?.id===id;
 return !reactionEmoji?.id&&stripVS(reactionEmoji?.name)===stripVS(configured);
}

/** Lit seuil + émoji de la fenêtre. Renvoie {threshold,emoji} ou {error}. */
export function parseSettings(fields){
 const raw=String(fields.threshold??'').trim();
 const n=raw===''?DEFAULT_THRESHOLD:Number(raw);
 if(!Number.isInteger(n)||n<1||n>50)return {error:'Le nombre d’étoiles doit être un nombre entier entre 1 et 50.'};
 const e=parseEmoji(fields.emoji);if(e.error)return {error:e.error};
 return {threshold:n,emoji:e.emoji};
}

// ---------- Règles : ce message peut-il aller au starboard ? ----------
const parentOf=ch=>ch?.isThread?.()?ch.parent:null;
/** Salon visible par @everyone ? (les salons du staff et privés ne sont pas recopiés). */
export function isPublic(channel,guild){
 const target=parentOf(channel)||channel;
 if(channel?.type===ChannelType.PrivateThread)return false;
 if(!target||typeof target.permissionsFor!=='function'||!guild?.roles?.everyone)return true;
 return !!target.permissionsFor(guild.roles.everyone)?.has?.(P.ViewChannel);
}
/** Raison pour laquelle un message est ignoré, ou null s'il peut aller au starboard. */
export function skipReason(message,b){
 const ch=message?.channel;const guild=message?.guild;
 if(!b.enabled||!b.channel)return 'désactivé';
 if(!message?.author)return 'auteur inconnu';
 if(message.author.bot)return 'message de bot';
 if(message.channelId===b.channel)return 'salon du starboard';
 const parent=parentOf(ch);
 if(b.excluded.includes(message.channelId)||(parent&&b.excluded.includes(parent.id)))return 'salon exclu';
 if((ch?.nsfw||parent?.nsfw))return 'salon NSFW';
 if(!b.allowPrivate&&!isPublic(ch,guild))return 'salon privé';
 return null;
}

/** Nombre d'étoiles qui comptent (sans les bots, et sans l'auteur sauf réglage). */
export async function countStars(reaction,message,b){
 const raw=Number(reaction?.count)||0;
 if(raw<=0)return 0;
 let users=null;
 try{users=await reaction.users?.fetch?.({limit:100});}catch{users=null;}
 if(!users||typeof users.filter!=='function'||raw>100)return raw;
 return users.filter(u=>!u.bot&&(b.selfStar||u.id!==message.author?.id)).size;
}

// ---------- Contenu du message mis en avant ----------
const IMG=/\.(png|jpe?g|gif|webp)(\?|$)/i;
function firstImage(message){
 const atts=message?.attachments?.values?[...message.attachments.values()]:[];
 const a=atts.find(x=>String(x.contentType||'').startsWith('image/')||IMG.test(x.url||x.name||''));
 if(a)return a.url;
 const emb=(message?.embeds||[]).find(x=>x?.image?.url||x?.thumbnail?.url);
 return emb?.image?.url||emb?.thumbnail?.url||null;
}
export function header(count,b,channelId){return `${b.emoji} **${count}** · <#${channelId}>`;}
export function buildPost(message,count,b){
 const text=String(message.content||'').trim();
 const atts=message?.attachments?.size||0;
 const e=new EmbedBuilder().setColor(0xf5b301)
  .setAuthor({name:String(message.member?.displayName||message.author?.globalName||message.author?.username||'Membre').slice(0,256),iconURL:message.author?.displayAvatarURL?.()||undefined})
  .setDescription((text||(atts?'*(pièce jointe)*':'*(message sans texte)*')).slice(0,4096))
  .setFooter({text:`ID ${message.id}`});
 if(message.createdTimestamp)e.setTimestamp(message.createdTimestamp);
 const img=firstImage(message);if(img)e.setImage(img);
 if(atts>1||(atts===1&&!img))e.addFields({name:'Pièces jointes',value:`${atts} fichier(s) — voir le message d’origine`});
 const rows=[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Aller au message').setURL(message.url||`https://discord.com/channels/${message.guildId}/${message.channelId}/${message.id}`),
  new ButtonBuilder().setCustomId(`${PREFIX}rm:${message.id}`).setEmoji('🗑️').setLabel('Retirer (staff)').setStyle(ButtonStyle.Secondary))];
 return {content:header(count,b,message.channelId),embeds:[e],components:rows,allowedMentions:{parse:[]}};
}

async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
export function botCan(channel,guild){
 const me=guild?.members?.me;if(!channel)return {ok:false,error:'salon introuvable'};
 if(!me||typeof channel.permissionsFor!=='function')return {ok:true};
 const perms=channel.permissionsFor(me);
 const miss=[[P.ViewChannel,'Voir le salon'],[P.SendMessages,'Envoyer des messages'],[P.EmbedLinks,'Intégrer des liens']].filter(([f])=>!perms?.has?.(f)).map(([,n])=>n);
 return miss.length?{ok:false,error:`il manque à NexGuard : ${miss.join(', ')}`}:{ok:true};
}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
function prune(b){
 const keys=Object.keys(b.posts);if(keys.length<=MAX_POSTS)return;
 keys.sort((x,y)=>(b.posts[x].at||0)-(b.posts[y].at||0));
 for(const k of keys.slice(0,keys.length-MAX_POSTS))delete b.posts[k];
}

// File d'attente par message : deux réactions simultanées ne créent jamais deux publications.
const queues=new Map();
function queued(key,fn){
 const prev=queues.get(key)||Promise.resolve();
 const run=prev.catch(()=>{}).then(fn);
 const tail=run.finally(()=>{if(queues.get(key)===tail)queues.delete(key);});
 queues.set(key,tail);
 return run;
}

/** Met le starboard à jour pour un message (création, nouveau nombre, retrait). Renvoie l'action faite. */
export async function syncMessage(message,count,b,s){
 const guild=message.guild;const entry=b.posts[message.id];
 if(entry?.removed)return 'retiré par le staff';
 const board=await getChannel(guild,b.channel);
 if(count>=b.threshold){
  if(entry?.post){
   const ch=await getChannel(guild,entry.board||b.channel);
   const post=await ch?.messages?.fetch?.(entry.post).catch(()=>null);
   if(post){entry.count=count;save();await post.edit({content:header(count,b,message.channelId)}).catch(()=>{});return 'mis à jour';}
   // Copie supprimée à la main dans le salon du starboard : on respecte ce choix du staff.
   if(ch){entry.removed=true;entry.post=null;save();return 'retiré par le staff';}
  }
  const can=botCan(board,guild);if(!can.ok){b.lastError=can.error;save();return `impossible : ${can.error}`;}
  // Le message est noté AVANT l'envoi : un deuxième passage ne le republie pas.
  b.posts[message.id]={post:null,board:board.id,channel:message.channelId,author:message.author.id,count,at:Date.now()};save();
  try{
   const post=await board.send(buildPost(message,count,b));
   b.posts[message.id].post=post?.id||null;delete b.lastError;prune(b);save();return 'publié';
  }catch(e){delete b.posts[message.id];b.lastError=String(e?.message||e).slice(0,200);save();return `impossible : ${b.lastError}`;}
 }
 if(entry?.post){
  const ch=await getChannel(guild,entry.board||b.channel);
  const post=await ch?.messages?.fetch?.(entry.post).catch(()=>null);
  if(b.removeBelow){await post?.delete?.().catch(()=>{});delete b.posts[message.id];save();return 'retiré (pas assez d’étoiles)';}
  entry.count=count;save();await post?.edit?.({content:header(count,b,message.channelId)}).catch(()=>{});return 'mis à jour';
 }
 return 'rien';
}

/** Événements MessageReactionAdd / MessageReactionRemove / RemoveAll / RemoveEmoji. */
export async function onStarReaction(reaction){
 try{
  if(reaction?.partial)await reaction.fetch();
  let message=reaction?.message;
  if(!message?.guildId)return 'hors serveur';
  const s=getGuild(message.guildId);const b=settings(s);
  if(!b.enabled||!b.channel)return 'désactivé';
  if(!sameEmoji(reaction.emoji,b.emoji))return 'autre émoji';
  if(message.partial)message=await message.fetch();
  const why=skipReason(message,b);if(why)return why;
  return await queued(`${message.guildId}:${message.id}`,async()=>syncMessage(message,await countStars(reaction,message,b),b,s));
 }catch(e){return `erreur : ${e?.message||e}`;}
}
/** Toutes les réactions retirées d'un message : on remet le compteur à zéro. */
export async function onStarReactionsCleared(message){
 try{
  if(!message?.guildId)return 'hors serveur';
  const s=getGuild(message.guildId);const b=settings(s);
  if(!b.posts[message.id]?.post)return 'rien';
  if(message.partial)message=await message.fetch().catch(()=>message);
  return await queued(`${message.guildId}:${message.id}`,()=>syncMessage(message,0,b,s));
 }catch(e){return `erreur : ${e?.message||e}`;}
}
/** Message d'origine supprimé (modération…) : la copie du starboard disparaît aussi. */
export async function onStarMessageDelete(message){
 try{
  if(!message?.guildId)return false;
  const s=getGuild(message.guildId);const b=s.starboard;if(!b?.posts)return false;
  const entry=b.posts[message.id];if(!entry)return false;
  delete b.posts[message.id];save();
  if(entry.post){const ch=await getChannel(message.guild,entry.board||b.channel);const post=await ch?.messages?.fetch?.(entry.post).catch(()=>null);await post?.delete?.().catch(()=>{});}
  return true;
 }catch{return false;}
}

// ---------- Statistiques ----------
export function stats(b){
 const live=Object.values(b.posts).filter(x=>x&&!x.removed&&x.post);
 const by={};for(const x of live)by[x.author]=(by[x.author]||0)+1;
 const top=Object.entries(by).sort((a,c)=>c[1]-a[1]).slice(0,3);
 const best=live.slice().sort((a,c)=>(c.count||0)-(a.count||0))[0]||null;
 return {posts:live.length,top,best};
}

// ---------- Vues ----------
const on=v=>v?'🟢':'🔴';
export function panelView(guild,s,notice=''){
 const b=settings(s);const st=stats(b);
 const e=new EmbedBuilder().setColor(0xf5b301).setTitle('⭐ Starboard — les meilleurs messages').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'Quand un message reçoit assez de réactions, NexGuard le **met en avant** dans un salon dédié. Idéal pour garder les meilleurs moments, créations et blagues du serveur.','',
   `${on(b.enabled)} **État** : ${b.enabled?(b.channel?'actif':'actif, mais **aucun salon choisi**'):'désactivé'}`,
   `📌 **Salon** : ${b.channel?`<#${b.channel}>`:'aucun — choisis-le ci-dessous'}`,
   `${b.emoji} **Seuil** : ${b.threshold} réaction(s) ${b.emoji}`,
   `🙋 **Étoile de l’auteur** : ${b.selfStar?'compte':'ne compte pas'} · 🤖 les bots ne comptent jamais`,
   `📉 **Si les étoiles baissent sous le seuil** : ${b.removeBelow?'le message est retiré':'le message reste'}`,
   `🔒 **Salons privés (staff…)** : ${b.allowPrivate?'autorisés':'jamais recopiés'} · 🔞 NSFW jamais recopié`,
   `🚫 **Salons exclus** : ${b.excluded.length?b.excluded.map(x=>`<#${x}>`).join(', '):'aucun'}`,
   '',`📊 **${st.posts}** message(s) mis en avant${st.best?` · record : ${st.best.count} ${b.emoji}`:''}`,
   st.top.length?`🏆 ${st.top.map(([id,n],k)=>`${['🥇','🥈','🥉'][k]} <@${id}> (${n})`).join(' · ')}`:'',
   b.lastError?`⚠️ **Dernier problème** : ${b.lastError}`:''].filter(x=>x!=='').join('\n').slice(0,4000));
 const ch=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch`).setPlaceholder('📌 Salon du starboard').setChannelTypes(...TEXT).setMinValues(1).setMaxValues(1);
 if(b.channel)ch.setDefaultChannels(b.channel);
 const ex=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ex`).setPlaceholder('🚫 Salons exclus (aucun = tous comptent)').setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildForum,ChannelType.GuildVoice).setMinValues(0).setMaxValues(25);
 if(b.excluded.length)ex.setDefaultChannels(...b.excluded.slice(0,25));
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(ch),
  new ActionRowBuilder().addComponents(ex),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}toggle`).setEmoji(b.enabled?'⏸️':'▶️').setLabel(b.enabled?'Désactiver':'Activer').setStyle(b.enabled?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}set`).setEmoji('🔢').setLabel('Seuil et émoji').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}self`).setEmoji('🙋').setLabel(b.selfStar?'Étoile de l’auteur : oui':'Étoile de l’auteur : non').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}below`).setEmoji('📉').setLabel(b.removeBelow?'Sous le seuil : retirer':'Sous le seuil : garder').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}priv`).setEmoji('🔒').setLabel(b.allowPrivate?'Salons privés : oui':'Salons privés : non').setStyle(ButtonStyle.Secondary)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))]};
}
export function settingsModal(s){
 const b=settings(s);
 const f=(id,label,value,max,ph)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max).setValue(String(value)).setPlaceholder(ph));
 return new ModalBuilder().setCustomId(`${PREFIX}setsubmit`).setTitle('Starboard : seuil et émoji').addComponents(
  f('threshold','Nombre de réactions (1 à 50)',b.threshold,2,'3'),
  f('emoji','Émoji (⭐ ou un émoji du serveur)',b.emoji,64,'⭐'));
}

async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}

/** Point d'entrée de tous les composants ngstar:. */
export async function handleStarboard(i){
 const id=i.customId;if(!isStarId(id))return false;
 const s=getGuild(i.guildId);s.config??={};const b=settings(s);
 const [,kind,a]=id.split(':');
 // Bouton « Retirer » sur un message du starboard : réservé au staff (Gérer les messages).
 if(kind==='rm'){
  if(!i.memberPermissions?.has?.(P.ManageMessages)){await i.reply({content:'⛔ Seul le staff (permission **Gérer les messages**) peut retirer un message du starboard.',...E}).catch(()=>{});return true;}
  const entry=b.posts[a];
  b.posts[a]={...(entry||{}),removed:true,post:null,at:entry?.at||Date.now()};save();
  await i.message?.delete?.().catch(()=>{});
  await logTo(i.guild,s,`⭐ ${i.user} a retiré un message du starboard (message ${a}${entry?.author?` de <@${entry.author}>`:''}). Il n’y reviendra pas.`);
  await i.reply({content:'🗑️ Message retiré du starboard. Il n’y reviendra pas, même avec de nouvelles réactions.',...E}).catch(()=>{});return true;
 }
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await i.reply({content:'⛔ Il faut la permission **Gérer le serveur** pour régler le starboard.',...E}).catch(()=>{});return true;}
 if(kind==='open'){await show(i,panelView(i.guild,s));return true;}
 if(kind==='set'){await i.showModal(settingsModal(s));return true;}
 if(kind==='setsubmit'){
  const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};
  const r=parseSettings({threshold:f('threshold'),emoji:f('emoji')});
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  const cid=emojiId(r.emoji);
  if(cid&&i.guild?.emojis?.cache&&typeof i.guild.emojis.cache.get==='function'&&!i.guild.emojis.cache.get(cid)){await show(i,panelView(i.guild,s,'⛔ Cet émoji ne vient pas de ce serveur : NexGuard ne pourrait pas le reconnaître. Rien n’a changé.'));return true;}
  b.threshold=r.threshold;b.emoji=r.emoji;save();
  await logTo(i.guild,s,`⭐ ${i.user} a réglé le starboard : ${r.threshold} × ${r.emoji}.`);
  await show(i,panelView(i.guild,s,`✅ Seuil : **${r.threshold}** × ${r.emoji}. S’applique aux prochaines réactions.`));return true;
 }
 if(kind==='ch'){
  const cid=i.values?.[0];const c=await getChannel(i.guild,cid);
  const can=botCan(c,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible d’utiliser <#${cid}> : ${can.error}.`));return true;}
  b.channel=cid;delete b.lastError;save();
  await logTo(i.guild,s,`⭐ ${i.user} a choisi <#${cid}> comme salon du starboard.`);
  await show(i,panelView(i.guild,s,`✅ Salon du starboard : <#${cid}>.${b.enabled?'':' Clique sur **Activer** pour commencer.'}`));return true;
 }
 if(kind==='ex'){
  b.excluded=[...new Set(i.values||[])].slice(0,25);save();
  await logTo(i.guild,s,`⭐ ${i.user} a modifié les salons exclus du starboard (${b.excluded.length}).`);
  await show(i,panelView(i.guild,s,b.excluded.length?`✅ ${b.excluded.length} salon(s) exclu(s).`:'✅ Plus aucun salon exclu.'));return true;
 }
 if(kind==='toggle'){
  if(!b.enabled&&!b.channel){await show(i,panelView(i.guild,s,'⛔ Choisis d’abord le salon du starboard dans le premier menu.'));return true;}
  b.enabled=!b.enabled;save();
  await logTo(i.guild,s,`⭐ ${i.user} a ${b.enabled?'activé':'désactivé'} le starboard.`);
  await show(i,panelView(i.guild,s,b.enabled?`▶️ Starboard actif : ${b.threshold} × ${b.emoji} et le message arrive dans <#${b.channel}>.`:'⏸️ Starboard désactivé. Les messages déjà publiés restent.'));return true;
 }
 const flips={self:['selfStar','l’étoile de l’auteur'],below:['removeBelow','le retrait sous le seuil'],priv:['allowPrivate','les salons privés']};
 if(flips[kind]){
  const [key,name]=flips[kind];b[key]=!b[key];save();
  await logTo(i.guild,s,`⭐ ${i.user} a ${b[key]?'activé':'désactivé'} ${name} (starboard).`);
  const warn=kind==='priv'&&b.allowPrivate?' ⚠️ Les messages des salons privés pourront être vus par tous ceux qui voient le salon du starboard.':'';
  await show(i,panelView(i.guild,s,`✅ Réglage enregistré.${warn}`));return true;
 }
 await show(i,panelView(i.guild,s));return true;
}
