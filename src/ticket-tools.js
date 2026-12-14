// NexGuard V23 — boîte à outils du staff dans les tickets et panel personnalisable.
import {PermissionFlagsBits as P,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,UserSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {archiveTicket,bumpStaffStat} from './v21.js';

const E={flags:MessageFlags.Ephemeral};
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
const btn=(id,label,style)=>new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row=(...c)=>new ActionRowBuilder().addComponents(...c);
export const PRIORITIES={faible:'🟢 Faible',moyen:'🟡 Moyen',urgent:'🔴 Urgent'};
export const DEFAULT_REPLIES=[
 'Bonjour ! Merci pour ton message, un membre de l’équipe regarde ta demande.',
 'Peux-tu nous donner plus de détails (captures d’écran, pseudo, date) ?',
 'Nous transmettons ta demande à la bonne personne, merci de patienter.',
 'Ton problème est-il résolu ? Réponds-nous pour que l’on puisse fermer le ticket.',
 'Merci pour ta patience ! Ce ticket va être fermé. N’hésite pas à en rouvrir un si besoin.',
];
export const ticketButtons=()=>row(btn('ng:claim','Prendre en charge',ButtonStyle.Success),btn('ng:tools','🛠️ Outils du staff',ButtonStyle.Secondary),btn('ng:close','Fermer',ButtonStyle.Danger));
export const nextTicketNumber=s=>{s.ticketSeq=(s.ticketSeq||0)+1;return String(s.ticketSeq).padStart(4,'0');};
export const ratingAverage=list=>list?.length?Math.round(list.reduce((a,b)=>a+b,0)/list.length*10)/10:null;

const TOOLS=[
 ['info','ℹ️ Infos du ticket','Demandeur, historique, notes internes'],
 ['reply','💬 Réponse rapide','Envoyer un message préparé'],
 ['note','📝 Note interne','Visible seulement par le staff'],
 ['add','➕ Ajouter un membre','Donner accès au ticket'],
 ['remove','➖ Retirer un membre','Retirer l’accès au ticket'],
 ['transfer','🔁 Transférer','Confier le ticket à un autre membre du staff'],
 ['priority','⚡ Changer la priorité','Faible, moyen ou urgent'],
 ['rename','🏷️ Renommer le salon','Nouveau nom du ticket'],
 ['ping','🔔 Relancer le demandeur','Le mentionner pour qu’il réponde'],
 ['autoclose','⏳ Fermeture auto 24 h','Fermer si le demandeur ne répond pas sous 24 h'],
 ['transcript','📄 Transcription','Envoyer la conversation dans les journaux'],
 ['unclaim','↩️ Libérer le ticket','Ne plus être en charge'],
];

export function isStaff(i,s){return i.user.id===i.guild.ownerId||i.memberPermissions?.has(P.ManageChannels)||Boolean(s.config.staffRole&&i.member?.roles?.cache?.has(s.config.staffRole));}

/** Gère les interactions de la boîte à outils. Retourne true si l'interaction est traitée. */
export async function handleTicketTools(i,s,t,client){
 const id=i.customId;
 if(id.startsWith('ng:rate:'))return rate(i,s,id);
 if(!['ng:tools','ng:tool','ng:adduser','ng:remuser','ng:transfer','ng:prio','ng:quick','ng:notesubmit','ng:renamesubmit'].includes(id))return false;
 if(!isStaff(i,s)){await i.reply({content:'Réservé au staff.',...E});return true;}
 if(id==='ng:tools'){
  const menu=new StringSelectMenuBuilder().setCustomId('ng:tool').setPlaceholder('Choisis une action').addOptions(TOOLS.map(([value,label,description])=>({label:label.substring(label.indexOf(' ')+1),value,description,emoji:label.split(' ')[0]})));
  await i.reply({content:'🛠️ **Outils du staff** — seul toi vois ce menu.',components:[row(menu)],...E});return true;
 }
 if(id==='ng:tool'){
  const a=i.values[0];
  if(a==='info')return info(i,s,t);
  if(a==='reply'){const list=(s.config.ticketReplies?.length?s.config.ticketReplies:DEFAULT_REPLIES);const menu=new StringSelectMenuBuilder().setCustomId('ng:quick').setPlaceholder('Choisis une réponse').addOptions(list.slice(0,25).map((r,k)=>({label:r.slice(0,95),value:String(k)})));await i.update({content:'💬 Quelle réponse envoyer ?',components:[row(menu)]});return true;}
  if(a==='note'){const m=new ModalBuilder().setCustomId('ng:notesubmit').setTitle('Note interne');m.addComponents(row(new TextInputBuilder().setCustomId('text').setLabel('Note (visible seulement par le staff)').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true)));await i.showModal(m);return true;}
  if(a==='rename'){const m=new ModalBuilder().setCustomId('ng:renamesubmit').setTitle('Renommer le ticket');m.addComponents(row(new TextInputBuilder().setCustomId('name').setLabel('Nouveau nom').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)));await i.showModal(m);return true;}
  if(a==='add'||a==='remove'||a==='transfer'){const sel=new UserSelectMenuBuilder().setCustomId(a==='add'?'ng:adduser':a==='remove'?'ng:remuser':'ng:transfer').setPlaceholder(a==='transfer'?'Membre du staff':'Choisis un membre').setMinValues(1).setMaxValues(1);await i.update({content:a==='add'?'➕ Qui ajouter au ticket ?':a==='remove'?'➖ Qui retirer du ticket ?':'🔁 À qui confier le ticket ?',components:[row(sel)]});return true;}
  if(a==='priority'){const menu=new StringSelectMenuBuilder().setCustomId('ng:prio').setPlaceholder('Nouvelle priorité').addOptions(Object.entries(PRIORITIES).map(([value,label])=>({label:label.substring(label.indexOf(' ')+1),value,emoji:label.split(' ')[0]})));await i.update({content:'⚡ Nouvelle priorité :',components:[row(menu)]});return true;}
  if(a==='ping'){await i.update({content:'🔔 Relance envoyée.',components:[]});await i.channel.send({content:`🔔 <@${t.owner}>, l’équipe attend ta réponse pour continuer.`,allowedMentions:{users:[t.owner]}});return true;}
  if(a==='autoclose'){t.autoCloseAt=Date.now()+86400e3;t.autoCloseBy=i.user.id;save();await i.update({content:'⏳ Fermeture automatique programmée.',components:[]});await i.channel.send({content:`⏳ <@${t.owner}>, sans réponse de ta part ${ts(t.autoCloseAt,'R')}, ce ticket sera fermé automatiquement.`,allowedMentions:{users:[t.owner]}});return true;}
  if(a==='transcript'){await i.update({content:'📄 Transcription en cours…',components:[]});const ok=await archiveTicket(i.channel,t,null).catch(()=>false);await i.editReply({content:ok?'📄 Transcription envoyée dans le salon des journaux.':'Aucun salon de journaux : configure-le avec /ticketpanel logs.'});return true;}
  if(a==='unclaim'){if(t.claimedBy!==i.user.id&&!i.memberPermissions?.has(P.ManageGuild)){await i.update({content:`Ce ticket est en charge de ${t.claimedBy?`<@${t.claimedBy}>`:'personne'}.`,components:[]});return true;}t.claimedBy=null;t.status='open';save();await i.update({content:'↩️ Ticket libéré.',components:[]});await i.channel.send({content:`↩️ <@${i.user.id}> a libéré ce ticket : un autre membre du staff peut le prendre en charge.`,allowedMentions:{parse:[]}});return true;}
  return false;
 }
 if(id==='ng:quick'){const list=(s.config.ticketReplies?.length?s.config.ticketReplies:DEFAULT_REPLIES);const text=list[Number(i.values[0])];if(!text){await i.update({content:'Réponse introuvable.',components:[]});return true;}await i.update({content:'💬 Envoyé.',components:[]});await i.channel.send({embeds:[new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:`${i.member?.displayName||i.user.username} • Équipe`,iconURL:i.user.displayAvatarURL()}).setDescription(text)]});return true;}
 if(id==='ng:notesubmit'){(t.notes??=[]).push({by:i.user.id,text:i.fields.getTextInputValue('text'),at:Date.now()});if(t.notes.length>30)t.notes.shift();save();await i.reply({content:'📝 Note interne enregistrée (visible dans « Infos du ticket »).',...E});return true;}
 if(id==='ng:renamesubmit'){const name=i.fields.getTextInputValue('name').toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9\-àâäéèêëïîôöùûüç]/g,'').slice(0,90)||'ticket';await i.channel.setName(name,'Renommé par le staff').catch(()=>{});await i.reply({content:`🏷️ Salon renommé : **${name}**.`,...E});return true;}
 if(id==='ng:prio'){const p=i.values[0];if(!PRIORITIES[p])return true;t.priority=p;save();await i.update({content:'⚡ Priorité modifiée.',components:[]});await i.channel.send({content:`⚡ Priorité du ticket : **${PRIORITIES[p]}** (par <@${i.user.id}>)`,allowedMentions:{parse:[]}});return true;}
 const uid=i.values?.[0];if(!uid)return true;
 if(id==='ng:adduser'){await i.channel.permissionOverwrites.edit(uid,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,AttachFiles:true});(t.members??=[]).includes(uid)||t.members.push(uid);save();await i.update({content:'➕ Membre ajouté.',components:[]});await i.channel.send({content:`➕ <@${uid}> a été ajouté au ticket par <@${i.user.id}>.`,allowedMentions:{users:[uid]}});return true;}
 if(id==='ng:remuser'){if(uid===t.owner){await i.update({content:'Impossible de retirer le demandeur. Ferme plutôt le ticket.',components:[]});return true;}await i.channel.permissionOverwrites.delete(uid).catch(()=>{});t.members=(t.members||[]).filter(x=>x!==uid);save();await i.update({content:'➖ Membre retiré.',components:[]});await i.channel.send({content:`➖ <@${uid}> a été retiré du ticket.`,allowedMentions:{parse:[]}});return true;}
 if(id==='ng:transfer'){const m=await i.guild.members.fetch(uid).catch(()=>null);const ok=m&&(m.permissions.has(P.ManageChannels)||(s.config.staffRole&&m.roles.cache.has(s.config.staffRole))||m.id===i.guild.ownerId);if(!ok||m.user.bot){await i.update({content:'Choisis un membre du staff.',components:[]});return true;}t.claimedBy=uid;t.status='claimed';save();bumpStaffStat(i.guildId,uid,'claimed');await i.update({content:'🔁 Ticket transféré.',components:[]});await i.channel.send({content:`🔁 Ticket transféré par <@${i.user.id}> à <@${uid}>.`,allowedMentions:{users:[uid]}});return true;}
 return false;
}

async function info(i,s,t){
 const past=Object.values(s.tickets||{}).filter(x=>x.owner===t.owner).length;
 const cases=(s.cases||[]).filter(c=>c.user===t.owner).length,warns=(s.warnings?.[t.owner]||[]).length;
 const notes=(t.notes||[]).slice(-8).map(n=>`• <@${n.by}> ${ts(n.at,'R')} : ${n.text}`).join('\n')||'Aucune note.';
 const emb=new EmbedBuilder().setColor(0x2f7bff).setTitle('ℹ️ Infos du ticket').addFields(
  {name:'Demandeur',value:`<@${t.owner}>`,inline:true},{name:'Priorité',value:PRIORITIES[t.priority]||t.priority||'—',inline:true},{name:'En charge',value:t.claimedBy?`<@${t.claimedBy}>`:'Personne',inline:true},
  {name:'Ouvert',value:ts(t.created,'R'),inline:true},{name:'Tickets du membre',value:String(past),inline:true},{name:'Sanctions / avert.',value:`${cases} / ${warns}`,inline:true},
  {name:'Motif',value:String(t.reason||'—').slice(0,1000)},{name:'📝 Notes internes',value:notes.slice(0,1000)});
 if(t.autoCloseAt)emb.addFields({name:'⏳ Fermeture auto',value:ts(t.autoCloseAt,'R')});
 await i.update({content:'',embeds:[emb],components:[]});return true;
}

async function rate(i,s,id){
 const [, , chan,n]=id.split(':');const note=Number(n);const t=s.tickets?.[chan];
 if(!t||t.owner!==i.user.id){await i.reply({content:'Seul le demandeur peut noter ce ticket.',...E});return true;}
 if(t.rating){await i.reply({content:'Merci, tu as déjà noté ce ticket.',...E});return true;}
 if(!(note>=1&&note<=5))return true;
 t.rating=note;s.ticketRatings??=[];s.ticketRatings.push(note);if(s.ticketRatings.length>500)s.ticketRatings.shift();
 const who=t.claimedBy||t.closedBy;if(who&&who!==t.owner){s.staffStats??={};const st=s.staffStats[who]??={};(st.ratings??=[]).push(note);if(st.ratings.length>200)st.ratings.shift();}
 save();await i.update({content:`Merci pour ta note : ${'⭐'.repeat(note)}`,components:[]});
 const lid=s.config.ticketLogs||s.config.logs;if(lid){const c=await i.guild.channels.fetch(lid).catch(()=>null);await c?.send?.({content:`⭐ Ticket noté ${note}/5 par <@${t.owner}>${who?` (traité par <@${who}>)`:''}.`,allowedMentions:{parse:[]}}).catch(()=>{});}
 return true;
}
export const ratingRow=chan=>row(...[1,2,3,4,5].map(n=>btn(`ng:rate:${chan}:${n}`,'⭐'.repeat(n),n>=4?ButtonStyle.Success:ButtonStyle.Secondary)));

/** Messages dans un ticket : le demandeur qui répond annule la fermeture automatique. */
export async function onTicketMessage(m){
 if(!m.guild||m.author.bot)return;const s=getGuild(m.guild.id);const t=s.tickets?.[m.channelId];if(!t)return;
 t.lastMessage=Date.now();
 if(t.autoCloseAt&&m.author.id===t.owner){t.autoCloseAt=null;save();await m.channel.send({content:'✅ Merci pour ta réponse : la fermeture automatique est annulée.',allowedMentions:{parse:[]}}).catch(()=>{});}
}
/** Ferme les tickets dont la fermeture automatique est arrivée. */
export async function scanTicketAutoClose(client){
 for(const guild of client.guilds.cache.values()){
  const s=getGuild(guild.id);
  for(const [cid,t] of Object.entries(s.tickets||{})){
   if(!t.autoCloseAt||t.autoCloseAt>Date.now()||t.status==='closed')continue;
   t.autoCloseAt=null;t.status='closed';t.closedAt=Date.now();t.closedBy=t.autoCloseBy||null;save();
   const c=await guild.channels.fetch(cid).catch(()=>null);if(!c)continue;
   await c.permissionOverwrites.edit(t.owner,{SendMessages:false}).catch(()=>{});
   await c.send({content:'🔒 Ticket fermé automatiquement (pas de réponse sous 24 h). Le staff peut le rouvrir ou le supprimer.',components:[row(btn('ng:reopen','Réouvrir',ButtonStyle.Success),btn('ng:delete','Supprimer',ButtonStyle.Danger))]}).catch(()=>{});
   if(!t.rating)await c.send({content:`<@${t.owner}>, comment s’est passé ton ticket ?`,components:[ratingRow(cid)],allowedMentions:{users:[t.owner]}}).catch(()=>{});
  }
 }
}
