// NexGuard V23 — boîte à outils du staff dans les tickets et panel personnalisable.
import {PermissionFlagsBits as P,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,UserSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {archiveTicket,bumpStaffStat,addCase,parseDuree,dureeTexte} from './v21.js';
import {refreshQueue} from './tickets-faq.js';
import {handleStaffV30,isV30Id,announce,archiveHistory,isRequesterId,handleRequester,onDuty} from './ticket-staff-v30.js';
import {onWarning} from './auto-sanctions.js';
export {archiveHistory};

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
 ['list','📋 Tickets ouverts','Tous les tickets en cours du serveur'],
 ['tags','🔖 Étiquettes','Classer le ticket (bug, paiement, VIP…)'],
 ['status','⏸️ Statut','En cours, en attente du membre, d’un tiers…'],
 ['remind','⏰ Me rappeler','Rappel pour toi dans ce ticket'],
 ['stats','📊 Statistiques du ticket','Durée, messages, temps de première réponse'],
 ['dm','✉️ Message privé','Écrire au demandeur en MP'],
 ['sanction','⚖️ Sanctionner le demandeur','Avertissement ou exclusion temporaire'],
 ['escalate','🚨 Escalader','Appeler les responsables sur ce ticket'],
 ['closereason','🔒 Fermer avec une raison','Raison envoyée au demandeur en MP'],
];
export const TAGS={bug:'🐞 Bug',paiement:'💳 Paiement',partenariat:'🤝 Partenariat',moderation:'🛡️ Modération',question:'❓ Question',suivi:'⏳ Suivi',vip:'⭐ VIP',resolu:'✅ Résolu'};
export const STATUSES={encours:'🟢 En cours',membre:'⏸️ En attente du membre',tiers:'⏸️ En attente d’un tiers',resolu:'✅ Résolu, à confirmer'};
const PRIO_ORDER={urgent:0,moyen:1,faible:2};
/** Délai avant alerte si un ticket n'est pas pris en charge (minutes). */
export const SLA_MINUTES={urgent:15,moyen:120,faible:360};
export function sortOpenTickets(tickets){return Object.entries(tickets||{}).filter(([,t])=>t.status!=='closed').sort((a,b)=>(PRIO_ORDER[a[1].priority]??3)-(PRIO_ORDER[b[1].priority]??3)||a[1].created-b[1].created);}
export function minutesBetween(a,b){return a!=null&&b!=null?Math.max(0,Math.round((b-a)/60000)):null;}

export function isStaff(i,s){return i.user.id===i.guild.ownerId||i.memberPermissions?.has(P.ManageChannels)||Boolean(s.config.staffRole&&i.member?.roles?.cache?.has(s.config.staffRole));}

/** Gère les interactions de la boîte à outils. Retourne true si l'interaction est traitée. */
export async function handleTicketTools(i,s,t,client){
 const id=i.customId;
 if(id.startsWith('ng:rate:'))return rate(i,s,id);
 if(isRequesterId(id))return handleRequester(i,s,t);
 if(!isV30Id(id)&&!['ng:adduser','ng:remuser','ng:transfer','ng:prio','ng:quick','ng:notesubmit','ng:renamesubmit','ng:tags','ng:status','ng:remindsubmit','ng:dmsubmit','ng:sanction','ng:closesubmit'].includes(id))return false;
 if(!isStaff(i,s)){await i.reply({content:'Réservé au staff.',...E});return true;}
 if(await handleStaffV30(i,s,t))return true;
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
  if(a==='autoclose'){t.autoCloseAt=Date.now()+86400e3;t.autoCloseFirm=false;t.autoCloseBy=i.user.id;save();await i.update({content:'⏳ Fermeture automatique programmée.',components:[]});await i.channel.send({content:`⏳ <@${t.owner}>, sans réponse de ta part ${ts(t.autoCloseAt,'R')}, ce ticket sera fermé automatiquement.`,allowedMentions:{users:[t.owner]}});return true;}
  if(a==='transcript'){await i.update({content:'📄 Transcription en cours…',components:[]});const ok=await archiveTicket(i.channel,t,null).catch(()=>false);await i.editReply({content:ok?'📄 Transcription envoyée dans le salon des journaux.':'Aucun salon de journaux : configure-le avec /ticketpanel logs.'});return true;}
  if(a==='list'){const open=sortOpenTickets(s.tickets).slice(0,20);await i.update({content:`📋 **Tickets ouverts (${sortOpenTickets(s.tickets).length})**\n${open.map(([cid,x])=>`${(PRIORITIES[x.priority]||'').split(' ')[0]} ${x.number?`#${x.number} `:''}<#${cid}> • <@${x.owner}> • ${x.claimedBy?`pris par <@${x.claimedBy}>`:'**non pris**'} • ${ts(x.created,'R')}${x.waiting?` • ${STATUSES[x.waiting]}`:''}${x.tags?.length?` • ${x.tags.map(k=>TAGS[k]?.split(' ')[0]).join('')}`:''}`).join('\n').slice(0,1900)||'Aucun ticket ouvert. 🎉'}`,components:[]});return true;}
  if(a==='tags'){const menu=new StringSelectMenuBuilder().setCustomId('ng:tags').setPlaceholder('Étiquettes du ticket').setMinValues(0).setMaxValues(Object.keys(TAGS).length).addOptions(Object.entries(TAGS).map(([value,label])=>({label:label.substring(label.indexOf(' ')+1),value,emoji:label.split(' ')[0],default:(t.tags||[]).includes(value)})));await i.update({content:'🔖 Choisis les étiquettes (tu peux en cocher plusieurs) :',components:[row(menu)]});return true;}
  if(a==='status'){const menu=new StringSelectMenuBuilder().setCustomId('ng:status').setPlaceholder('Statut du ticket').addOptions(Object.entries(STATUSES).map(([value,label])=>({label:label.substring(label.indexOf(' ')+1),value,emoji:label.split(' ')[0]})));await i.update({content:'⏸️ Nouveau statut :',components:[row(menu)]});return true;}
  if(a==='remind'){const m=new ModalBuilder().setCustomId('ng:remindsubmit').setTitle('Me rappeler');m.addComponents(row(new TextInputBuilder().setCustomId('duree').setLabel('Dans combien de temps ? (30m, 2h, 1j)').setStyle(TextInputStyle.Short).setMaxLength(10).setRequired(true)),row(new TextInputBuilder().setCustomId('text').setLabel('De quoi te rappeler ?').setStyle(TextInputStyle.Paragraph).setMaxLength(300).setRequired(false)));await i.showModal(m);return true;}
  if(a==='dm'){const m=new ModalBuilder().setCustomId('ng:dmsubmit').setTitle('Message privé au demandeur');m.addComponents(row(new TextInputBuilder().setCustomId('text').setLabel('Message').setStyle(TextInputStyle.Paragraph).setMaxLength(1500).setRequired(true)));await i.showModal(m);return true;}
  if(a==='closereason'){const m=new ModalBuilder().setCustomId('ng:closesubmit').setTitle('Fermer le ticket');m.addComponents(row(new TextInputBuilder().setCustomId('reason').setLabel('Raison (envoyée au demandeur)').setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(true)));await i.showModal(m);return true;}
  if(a==='sanction'){if(!i.memberPermissions?.has(P.ModerateMembers)){await i.update({content:'Il faut la permission Modérer les membres.',components:[]});return true;}const menu=new StringSelectMenuBuilder().setCustomId('ng:sanction').setPlaceholder('Sanction').addOptions([{label:'Avertissement',value:'warn',emoji:'⚠️'},{label:'Exclusion 10 minutes',value:'10',emoji:'⏱️'},{label:'Exclusion 1 heure',value:'60',emoji:'⏱️'},{label:'Exclusion 24 heures',value:'1440',emoji:'⏱️'}]);await i.update({content:`⚖️ Sanction pour <@${t.owner}> (motif : abus dans le ticket) :`,components:[row(menu)]});return true;}
  if(a==='stats')return ticketStats(i,s,t);
  if(a==='escalate'){const role=s.config.ticketEscalationRole;if(role)await i.channel.permissionOverwrites.edit(role,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true}).catch(()=>{});t.priority='urgent';t.escalated={by:i.user.id,at:Date.now()};save();await i.update({content:'🚨 Escalade envoyée.',components:[]});await i.channel.send({content:`🚨 **Escalade** demandée par <@${i.user.id}> ${role?`— <@&${role}>`:'— les responsables sont appelés'}. Priorité passée en 🔴 urgent.`,allowedMentions:{roles:role?[role]:[]}});await logTicket(i.guild,s,`🚨 Escalade du ticket ${i.channel.name} par ${i.user.tag}`);return true;}
  if(a==='unclaim'){if(t.claimedBy!==i.user.id&&!i.memberPermissions?.has(P.ManageGuild)){await i.update({content:`Ce ticket est en charge de ${t.claimedBy?`<@${t.claimedBy}>`:'personne'}.`,components:[]});return true;}t.claimedBy=null;t.status='open';save();await i.update({content:'↩️ Ticket libéré.',components:[]});await announce(i.channel,t,`↩️ <@${i.user.id}> a libéré ce ticket : un autre membre du staff peut le prendre en charge.`);return true;}
  return false;
 }
 if(id==='ng:tags'){t.tags=i.values.filter(v=>TAGS[v]);save();await i.update({content:`🔖 Étiquettes : ${t.tags.map(k=>TAGS[k]).join(', ')||'aucune'}.`,components:[]});return true;}
 if(id==='ng:status'){const v=i.values[0];if(!STATUSES[v])return true;t.waiting=v==='encours'?null:v;save();await i.update({content:'⏸️ Statut mis à jour.',components:[]});await i.channel.send({content:`Statut du ticket : **${STATUSES[v]}**${v==='membre'?` — <@${t.owner}>, on attend ta réponse.`:''}`,allowedMentions:{users:v==='membre'?[t.owner]:[]}});return true;}
 if(id==='ng:remindsubmit'){const ms=parseDuree(i.fields.getTextInputValue('duree'));if(!ms){await i.reply({content:'Durée invalide. Exemples : 30m, 2h, 1j.',...E});return true;}(t.reminders??=[]).push({by:i.user.id,at:Date.now()+ms,text:i.fields.getTextInputValue('text')||''});save();await i.reply({content:`⏰ Je te le rappelle ${ts(Date.now()+ms,'R')} dans ce ticket.`,...E});return true;}
 if(id==='ng:dmsubmit'){const u=await i.client.users.fetch(t.owner).catch(()=>null);const ok=await u?.send({embeds:[new EmbedBuilder().setColor(0x2f7bff).setTitle(`✉️ Message de l’équipe de ${i.guild.name}`).setDescription(i.fields.getTextInputValue('text')).setFooter({text:`À propos de ton ticket${t.number?` #${t.number}`:''}`})]}).then(()=>true).catch(()=>false);(t.notes??=[]).push({by:i.user.id,text:`✉️ MP envoyé : ${i.fields.getTextInputValue('text').slice(0,200)}`,at:Date.now()});save();await i.reply({content:ok?'✉️ Message privé envoyé (copie gardée dans les notes internes).':'Impossible d’envoyer le MP : le membre bloque probablement ses messages privés.',...E});return true;}
 if(id==='ng:sanction'){const v=i.values[0];const m=await i.guild.members.fetch(t.owner).catch(()=>null);const reason=`Abus dans le ticket${t.number?` #${t.number}`:''}`;
  if(v==='warn'){s.warnings??={};(s.warnings[t.owner]??=[]).push({by:i.user.id,reason,at:Date.now()});save();const c=addCase(i.guildId,{type:'warn',user:t.owner,mod:i.user.id,reason});(t.notes??=[]).push({by:i.user.id,text:`⚖️ Avertissement (cas #${c.id})`,at:Date.now()});save();await i.update({content:`⚠️ Avertissement enregistré (cas #${c.id}).`,components:[]});const auto=await onWarning(i.guild,t.owner).catch(()=>'');if(auto)await i.followUp({content:auto,flags:64,allowedMentions:{parse:[]}}).catch(()=>{});return true;}
  const min=Number(v);if(!m?.moderatable){await i.update({content:'Impossible d’exclure ce membre (rôle trop haut ou parti).',components:[]});return true;}
  await m.timeout(min*60000,reason);const c=addCase(i.guildId,{type:'timeout',user:t.owner,mod:i.user.id,reason,until:Date.now()+min*60000});(t.notes??=[]).push({by:i.user.id,text:`⚖️ Exclusion ${dureeTexte(min*60000)} (cas #${c.id})`,at:Date.now()});save();await i.update({content:`⏱️ <@${t.owner}> exclu ${dureeTexte(min*60000)} (cas #${c.id}).`,components:[]});return true;}
 if(id==='ng:closesubmit'){const reason=i.fields.getTextInputValue('reason');await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:false}).catch(()=>{});t.status='closed';t.closedAt=Date.now();t.closedBy=i.user.id;t.closeReason=reason;t.autoCloseAt=null;save();if(i.user.id!==t.owner)bumpStaffStat(i.guildId,i.user.id,'closed');
  await i.reply({content:'🔒 Ticket fermé avec une raison.',...E});await i.channel.send({content:`🔒 Ticket fermé par <@${i.user.id}>.\n**Raison :** ${reason}`,components:[row(btn('ng:reopen','Réouvrir',ButtonStyle.Success),btn('ng:delete','Supprimer',ButtonStyle.Danger))],allowedMentions:{parse:[]}});
  if(!t.rating)await i.channel.send({content:`<@${t.owner}>, comment s’est passé ton ticket ?`,components:[ratingRow(i.channelId)],allowedMentions:{users:[t.owner]}}).catch(()=>{});
  const u=await i.client.users.fetch(t.owner).catch(()=>null);await u?.send({embeds:[new EmbedBuilder().setColor(0x57f287).setTitle(`🔒 Ton ticket${t.number?` #${t.number}`:''} sur ${i.guild.name} est fermé`).setDescription(`**Raison :** ${reason}\n\nMerci d’avoir contacté l’équipe ! Tu peux ouvrir un nouveau ticket à tout moment depuis le panel.`)]}).catch(()=>{});
  await logTicket(i.guild,s,`Ticket ${i.channel.name} fermé par ${i.user.tag} : ${reason}`);return true;}
 if(id==='ng:quick'){const list=(s.config.ticketReplies?.length?s.config.ticketReplies:DEFAULT_REPLIES);const text=list[Number(i.values[0])];if(!text){await i.update({content:'Réponse introuvable.',components:[]});return true;}await i.update({content:'💬 Envoyé.',components:[]});await i.channel.send({embeds:[new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:`${i.member?.displayName||i.user.username} • Équipe`,iconURL:i.user.displayAvatarURL()}).setDescription(text)]});return true;}
 if(id==='ng:notesubmit'){(t.notes??=[]).push({by:i.user.id,text:i.fields.getTextInputValue('text'),at:Date.now()});if(t.notes.length>30)t.notes.shift();save();await i.reply({content:'📝 Note interne enregistrée (visible dans « Infos du ticket »).',...E});return true;}
 if(id==='ng:renamesubmit'){const name=i.fields.getTextInputValue('name').toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9\-àâäéèêëïîôöùûüç]/g,'').slice(0,90)||'ticket';await i.channel.setName(name,'Renommé par le staff').catch(()=>{});await i.reply({content:`🏷️ Salon renommé : **${name}**.`,...E});return true;}
 if(id==='ng:prio'){const p=i.values[0];if(!PRIORITIES[p])return true;t.priority=p;save();await i.update({content:'⚡ Priorité modifiée.',components:[]});await announce(i.channel,t,`⚡ Priorité du ticket : **${PRIORITIES[p]}** (par <@${i.user.id}>)`);return true;}
 const uid=i.values?.[0];if(!uid)return true;
 if(id==='ng:adduser'){await i.channel.permissionOverwrites.edit(uid,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,AttachFiles:true});(t.members??=[]).includes(uid)||t.members.push(uid);save();await i.update({content:'➕ Membre ajouté.',components:[]});await announce(i.channel,t,{content:`➕ <@${uid}> a été ajouté au ticket par <@${i.user.id}>.`,allowedMentions:{users:[uid]}});return true;}
 if(id==='ng:remuser'){if(uid===t.owner){await i.update({content:'Impossible de retirer le demandeur. Ferme plutôt le ticket.',components:[]});return true;}await i.channel.permissionOverwrites.delete(uid).catch(()=>{});t.members=(t.members||[]).filter(x=>x!==uid);save();await i.update({content:'➖ Membre retiré.',components:[]});await announce(i.channel,t,`➖ <@${uid}> a été retiré du ticket.`);return true;}
 if(id==='ng:transfer'){const m=await i.guild.members.fetch(uid).catch(()=>null);const ok=m&&(m.permissions.has(P.ManageChannels)||(s.config.staffRole&&m.roles.cache.has(s.config.staffRole))||m.id===i.guild.ownerId);if(!ok||m.user.bot){await i.update({content:'Choisis un membre du staff.',components:[]});return true;}t.claimedBy=uid;t.status='claimed';save();bumpStaffStat(i.guildId,uid,'claimed');await i.update({content:'🔁 Ticket transféré.',components:[]});await announce(i.channel,t,{content:`🔁 Ticket transféré par <@${i.user.id}> à <@${uid}>.`,allowedMentions:{users:[uid]}});return true;}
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

async function logTicket(guild,s,text){const id=s.config.ticketLogs||s.config.logs;if(!id)return;const c=await guild.channels.fetch(id).catch(()=>null);await c?.send?.({content:text.slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});}
async function ticketStats(i,s,t){
 await i.update({content:'📊 Calcul en cours…',components:[]});
 const msgs=[];let before;while(msgs.length<500){const b=await i.channel.messages.fetch({limit:100,...(before?{before}:{})}).catch(()=>null);if(!b?.size)break;msgs.push(...b.values());before=b.last().id;if(b.size<100)break;}
 const per={};for(const m of msgs){if(m.author.bot)continue;per[m.author.id]=(per[m.author.id]||0)+1;}
 const first=minutesBetween(t.created,t.firstResponseAt);
 const emb=new EmbedBuilder().setColor(0x5b5bff).setTitle(`📊 Statistiques du ticket${t.number?` #${t.number}`:''}`).addFields(
  {name:'Ouvert depuis',value:dureeTexte(Date.now()-t.created),inline:true},{name:'Première réponse du staff',value:first==null?'Pas encore':dureeTexte(first*60000),inline:true},{name:'Messages',value:String(Object.values(per).reduce((a,b)=>a+b,0)),inline:true},
  {name:'Participants',value:Object.entries(per).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([u,n])=>`<@${u}> — ${n}${u===t.owner?' (demandeur)':''}`).join('\n')||'—'},
  {name:'Notes internes',value:String((t.notes||[]).length),inline:true},{name:'Étiquettes',value:(t.tags||[]).map(k=>TAGS[k]).join(', ')||'—',inline:true},{name:'Statut',value:t.waiting?STATUSES[t.waiting]:'🟢 En cours',inline:true});
 await i.editReply({content:'',embeds:[emb]});return true;
}
async function rate(i,s,id){
 const [, , chan,n]=id.split(':');const note=Number(n);const t=s.tickets?.[chan];
 if(!t||t.owner!==i.user.id){await i.reply({content:'Seul le demandeur peut noter ce ticket.',...E});return true;}
 if(t.rating){await i.reply({content:'Merci, tu as déjà noté ce ticket.',...E});return true;}
 if(!(note>=1&&note<=5))return true;
 t.rating=note;s.ticketRatings??=[];s.ticketRatings.push(note);(s.ticketRatingLog??=[]).push({n:note,at:Date.now()});if(s.ticketRatingLog.length>1000)s.ticketRatingLog.shift();if(s.ticketRatings.length>500)s.ticketRatings.shift();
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
 if(!t.firstResponseAt&&m.author.id!==t.owner){const st=s.config.staffRole;const isSt=m.member?.permissions?.has(P.ManageChannels)||(st&&m.member?.roles?.cache?.has(st));if(isSt){t.firstResponseAt=Date.now();s.staffStats??={};const x=s.staffStats[m.author.id]??={};(x.firstResponses??=[]).push(minutesBetween(t.created,t.firstResponseAt));if(x.firstResponses.length>200)x.firstResponses.shift();save();}}
 if(t.waiting==='membre'&&m.author.id===t.owner){t.waiting=null;save();}
 if(t.autoCloseAt&&!t.autoCloseFirm&&m.author.id===t.owner){t.autoCloseAt=null;save();await m.channel.send({content:'✅ Merci pour ta réponse : la fermeture automatique est annulée.',allowedMentions:{parse:[]}}).catch(()=>{});}
}
/** Rappels du staff, alertes de délai et fermetures automatiques. */
export async function scanTicketAutoClose(client){
 for(const guild of client.guilds.cache.values()){
  const s=getGuild(guild.id);
  await refreshQueue(guild,s).catch(()=>{});
  for(const [cid,t] of Object.entries(s.tickets||{})){
   const due=(t.reminders||[]).filter(r=>r.at<=Date.now());
   if(due.length){t.reminders=t.reminders.filter(r=>r.at>Date.now());save();const c=await guild.channels.fetch(cid).catch(()=>null);for(const r of due)await c?.send?.({content:`⏰ <@${r.by}>, rappel pour ce ticket${r.text?` : ${r.text}`:'.'}`,allowedMentions:{users:[r.by]}}).catch(()=>{});}
   if(t.status==='open'&&!t.claimedBy&&!t.slaAlerted&&s.config.staffRole&&Date.now()-t.created>(SLA_MINUTES[t.priority]||120)*60000){t.slaAlerted=true;save();const c=await guild.channels.fetch(cid).catch(()=>null);const duty=onDuty(s);await c?.send?.({content:`⏱️ ${duty.length?duty.map(u=>`<@${u}>`).join(' '):`<@&${s.config.staffRole}>`} ce ticket ${PRIORITIES[t.priority]||''} attend depuis ${dureeTexte(Date.now()-t.created)} sans prise en charge.`,allowedMentions:duty.length?{users:duty}:{roles:[s.config.staffRole]}}).catch(()=>{});}
   if(!t.autoCloseAt||t.autoCloseAt>Date.now()||t.status==='closed')continue;
   const firm=t.autoCloseFirm;t.autoCloseAt=null;t.autoCloseFirm=false;t.status='closed';t.closedAt=Date.now();t.closedBy=t.autoCloseBy||null;save();
   const c=await guild.channels.fetch(cid).catch(()=>null);if(!c)continue;
   await c.permissionOverwrites.edit(t.owner,{SendMessages:false}).catch(()=>{});
   await c.send({content:firm?'🔒 Ticket fermé : le demandeur a confirmé que son problème est résolu. Le staff':'🔒 Ticket fermé automatiquement (pas de réponse sous 24 h). Le staff peut le rouvrir ou le supprimer.',components:[row(btn('ng:reopen','Réouvrir',ButtonStyle.Success),btn('ng:delete','Supprimer',ButtonStyle.Danger))]}).catch(()=>{});
   if(!t.rating)await c.send({content:`<@${t.owner}>, comment s’est passé ton ticket ?`,components:[ratingRow(cid)],allowedMentions:{users:[t.owner]}}).catch(()=>{});
  }
 }
}
