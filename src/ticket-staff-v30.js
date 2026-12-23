// NexGuard V30 — Outils du staff dans les tickets : menu par catégories, bibliothèque de réponses rapides
// avec aperçu complet, réponses personnelles, « faire parler le bot » et nouveaux outils.
import {PermissionFlagsBits as P,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,ChannelSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,EmbedBuilder,MessageFlags} from 'discord.js';
import {save,getGuild} from './store.js';

const E={flags:MessageFlags.Ephemeral};
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
const btn=(id,label,style)=>new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row=(...c)=>new ActionRowBuilder().addComponents(...c);
const input=(id,label,style=TextInputStyle.Short,{req=true,max=1000,value,placeholder}={})=>{const x=new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(req).setMaxLength(max);if(value)x.setValue(String(value).slice(0,max));if(placeholder)x.setPlaceholder(placeholder);return x;};
const modal=(id,title,...inputs)=>{const m=new ModalBuilder().setCustomId(id).setTitle(title);for(const x of inputs)m.addComponents(row(x));return m;};
const cut=(s,n)=>{s=String(s);return s.length>n?s.slice(0,n-1)+'…':s;};

// ---------- Bibliothèque de réponses rapides (6 thèmes) ----------
export const REPLY_THEMES=[
 {key:'accueil',label:'👋 Accueil',replies:[
  'Bonjour {membre} ! Merci d’avoir ouvert un ticket, l’équipe s’occupe de ta demande.',
  'Bienvenue sur le support de {serveur} ! Explique-nous ta situation en détail, on lit tout attentivement.',
  'Salut {membre} ! Ton ticket {ticket} est bien pris en charge. Je reviens vers toi très vite.',
  'Merci pour ton message {membre} ! Je regarde ça tout de suite.',
  'Bonjour ! Avant de commencer, peux-tu nous dire depuis quand tu rencontres ce problème ?',
  'Hello {membre} 👋 Un membre de l’équipe est maintenant avec toi. Pose toutes tes questions ici.',
  'Merci d’avoir patienté {membre} ! On peut commencer : qu’est-ce qu’on peut faire pour toi ?']},
 {key:'infos',label:'❓ Infos manquantes',replies:[
  'Peux-tu nous donner plus de détails ? Que s’est-il passé exactement, et quand ?',
  'Peux-tu nous envoyer une capture d’écran du problème ? Ça nous aidera beaucoup.',
  'Quel est ton pseudo exact (en jeu ou sur la plateforme concernée) ?',
  'Peux-tu nous indiquer la date et l’heure approximatives de l’incident ?',
  'Qui est concerné ? Mentionne le ou les membres, ou donne leur pseudo exact.',
  'As-tu déjà essayé de redémarrer, de te déconnecter puis te reconnecter ? Dis-nous ce que tu as déjà testé.',
  'Peux-tu copier-coller le message d’erreur exact que tu vois ?']},
 {key:'attente',label:'⏳ Attente et suivi',replies:[
  'Merci {membre}, on transmet ta demande à la bonne personne. Merci de patienter un peu.',
  'On vérifie les informations de notre côté, on revient vers toi dès que possible.',
  'Ta demande demande un peu plus de temps que prévu, désolé pour l’attente. On ne t’oublie pas !',
  'Un responsable va prendre le relais sur ton ticket, il te répondra ici.',
  'On attend ta réponse pour continuer {membre}. Sans nouvelles, le ticket pourra être fermé.',
  'Petite mise à jour : on avance sur ta demande, merci pour ta patience.',
  'L’équipe est moins disponible en ce moment, mais ton ticket sera traité dans l’ordre d’arrivée.']},
 {key:'commande',label:'💳 Paiement et commande',replies:[
  'Peux-tu nous envoyer ton numéro de commande ou la preuve de paiement (en masquant tes informations personnelles) ?',
  'Ton paiement est en cours de vérification. Ne refais pas d’achat en attendant notre réponse.',
  'Nous avons bien reçu ta commande, elle est en préparation. On te tient au courant ici.',
  'Ta commande est terminée et livrée ! Vérifie que tout est bon et dis-nous si quelque chose manque.',
  'Pour un remboursement, explique-nous la raison et envoie la preuve d’achat. Le staff étudiera ta demande.',
  'Les délais habituels sont indiqués dans nos conditions. Ta commande est dans la file d’attente.',
  'Ne partage jamais tes mots de passe ou codes de connexion, même avec le staff : on ne te les demandera jamais.']},
 {key:'moderation',label:'🛡️ Modération',replies:[
  'Merci pour ton signalement {membre}. Envoie-nous les preuves (captures, liens vers les messages).',
  'Nous avons pris les mesures nécessaires concernant le membre signalé. Merci de nous avoir prévenus.',
  'Après vérification, nous n’avons pas trouvé d’infraction aux règles. Merci quand même pour ta vigilance.',
  'Ta sanction a été réexaminée. La décision du staff est maintenue.',
  'Ta sanction a été réexaminée et allégée. Merci de respecter les règles à l’avenir.',
  'Merci de rester respectueux dans ce ticket. Le staff est là pour t’aider.',
  'Rappel : les règles du serveur s’appliquent aussi dans les tickets. Merci de les relire.']},
 {key:'fermeture',label:'🔒 Fermeture',replies:[
  'Ton problème est-il résolu {membre} ? Réponds-nous pour qu’on puisse fermer le ticket.',
  'Super, tout est réglé ! On va fermer le ticket. N’hésite pas à en rouvrir un si besoin.',
  'Merci pour ta patience {membre} ! Ce ticket va être fermé. Pense à noter le support ⭐',
  'Sans réponse de ta part, ce ticket sera fermé prochainement.',
  'Ce ticket est un doublon d’une autre demande : on le ferme et on continue dans l’autre.',
  'Ta demande ne concerne pas le support de {serveur}. On ferme ce ticket, merci de ta compréhension.',
  'Bonne journée {membre} et merci d’avoir contacté l’équipe de {serveur} ! 💙']},
];
export const REPLY_COUNT=REPLY_THEMES.reduce((a,t)=>a+t.replies.length,0);
/** Remplace {membre}, {staff}, {serveur}, {ticket}. */
export function fillReply(text,{owner,staff,staffName,guild,number}){return String(text).replaceAll('{membre}',owner?`<@${owner}>`:'').replaceAll('{staff}',staff?`<@${staff}>`:(staffName||'l’équipe')).replaceAll('{serveur}',guild||'').replaceAll('{ticket}',number?`#${number}`:'');}
/** Retrouve une réponse à partir de sa clé : b:<thème>:<n>, s:<n> (serveur) ou p:<n> (perso). */
export function replyByKey(key,s,userId){
 const [k,a,b]=String(key).split(':');
 if(k==='b')return REPLY_THEMES[Number(a)]?.replies[Number(b)]??null;
 if(k==='s')return s.config.ticketReplies?.[Number(a)]??null;
 if(k==='p')return s.staffReplies?.[userId]?.[Number(a)]??null;
 return null;
}

// ---------- Menu des outils, rangé par catégories ----------
export const TOOL_GROUPS={
 communication:{label:'💬 Communication',tools:[
  ['reply','💬 Réponses rapides',`${REPLY_COUNT}+ réponses prêtes, texte complet avant envoi`],
  ['myreplies','⭐ Mes réponses','Tes propres réponses rapides'],
  ['speak','🗣️ Faire parler le bot','NexGuard envoie ton message dans le ticket'],
  ['editbot','✏️ Modifier le dernier message du bot','Corriger ce que NexGuard a dit'],
  ['delbot','🗑️ Supprimer le dernier message du bot','Retirer le dernier message de NexGuard'],
  ['ping','🔔 Relancer le demandeur','Le mentionner pour qu’il réponde'],
  ['screenshot','📎 Demander une capture','Message prêt pour obtenir une capture d’écran'],
  ['dm','✉️ Message privé','Écrire au demandeur en MP'],
  ['colleague','🆘 Appeler un collègue','Demander de l’aide au reste du staff'],
  ['pin','📌 Épingler un message','Épingler un message important du ticket']]},
 gestion:{label:'🗂️ Gestion',tools:[
  ['info','ℹ️ Infos du ticket','Demandeur, historique, notes internes'],
  ['note','📝 Note interne','Visible seulement par le staff'],
  ['list','📋 Tickets ouverts','Tous les tickets en cours du serveur'],
  ['stats','📊 Statistiques du ticket','Durée, messages, première réponse'],
  ['tags','🔖 Étiquettes','Bug, paiement, VIP, résolu…'],
  ['status','⏸️ Statut','En cours, en attente du membre…'],
  ['priority','⚡ Changer la priorité','Faible, moyen ou urgent'],
  ['rename','🏷️ Renommer le salon','Nouveau nom du ticket'],
  ['move','⏩ Déplacer','Ranger le ticket dans une autre catégorie'],
  ['transfer','🔁 Transférer','Confier le ticket à un collègue'],
  ['unclaim','↩️ Libérer le ticket','Ne plus être en charge'],
  ['remind','⏰ Me rappeler','Rappel pour toi dans ce ticket'],
  ['transcript','📄 Transcription','Envoyer la conversation dans les journaux'],
  ['clean','🧹 Nettoyer','Supprimer les anciens messages du bot'],
  ['silent','🕵️ Mode discret','Les actions ne sont plus annoncées dans le ticket']]},
 membre:{label:'👤 Membre',tools:[
  ['history','🗂️ Historique du membre','Ses anciens tickets, notes et sanctions'],
  ['add','➕ Ajouter un membre','Donner accès au ticket'],
  ['remove','➖ Retirer un membre','Retirer l’accès au ticket'],
  ['lock','🔒 Verrouiller / déverrouiller','Le demandeur lit mais ne peut plus écrire'],
  ['sanction','⚖️ Sanctionner le demandeur','Avertissement ou exclusion'],
  ['blacklist','🚫 Liste noire des tickets','Empêcher ce membre d’ouvrir des tickets']]},
 cloture:{label:'🔒 Clôture',tools:[
  ['autoclose','⏳ Fermeture auto 24 h','Fermer sans réponse sous 24 h'],
  ['closereason','🔒 Fermer avec une raison','Raison envoyée en MP au demandeur'],
  ['escalate','🚨 Escalader','Appeler les responsables']]},
};
export const ALL_TOOLS=Object.values(TOOL_GROUPS).flatMap(g=>g.tools.map(t=>t[0]));
const emojiOf=l=>l.split(' ')[0],textOf=l=>l.substring(l.indexOf(' ')+1);
const toolMenu=g=>new StringSelectMenuBuilder().setCustomId('ng:tool').setPlaceholder(`${textOf(TOOL_GROUPS[g].label)} — choisis une action`).addOptions(TOOL_GROUPS[g].tools.map(([value,label,description])=>({label:cut(textOf(label),100),value,description:cut(description,100),emoji:emojiOf(label)})));
const groupButtons=()=>row(...Object.entries(TOOL_GROUPS).map(([k,g])=>btn(`ng:toolcat:${k}`,g.label,ButtonStyle.Secondary)));

/** Envoie un message dans le ticket, sauf en mode discret. */
export async function announce(channel,t,payload){if(t.silent)return null;return channel.send(typeof payload==='string'?{content:payload,allowedMentions:{parse:[]}}:payload).catch(()=>null);}
/** Garde un résumé du ticket dans l'historique du membre (appelé avant la suppression du salon). */
export function archiveHistory(s,t){
 if(!t?.owner)return;s.ticketHistory??={};const h=s.ticketHistory[t.owner]??=[];
 h.push({number:t.number||null,category:t.category,priority:t.priority,created:t.created,closedAt:t.closedAt||Date.now(),closedBy:t.closedBy||null,claimedBy:t.claimedBy||null,reason:String(t.reason||'').slice(0,200),closeReason:t.closeReason||null,rating:t.rating||null,firstResponseAt:t.firstResponseAt||null,notes:(t.notes||[]).slice(-5),tags:t.tags||[]});
 if(h.length>25)h.splice(0,h.length-25);save();
}

const OWN=['ng:toolcat:','ng:rtheme','ng:rpick','ng:rsend:','ng:redit:','ng:reditsubmit:','ng:speaksubmit','ng:editbotsubmit','ng:myadd','ng:myaddsubmit','ng:mydel','ng:pinsubmit','ng:movecat','ng:blsubmit'];
const NEW_TOOLS=['reply','myreplies','speak','editbot','delbot','screenshot','colleague','pin','move','clean','silent','history','lock','blacklist'];

/** Outils V30. Retourne true si l'interaction est traitée (sinon les outils V23/V24 prennent le relais). */
export const isV30Id=id=>id==='ng:tools'||id==='ng:tool'||OWN.some(p=>id.startsWith(p));
export async function handleStaffV30(i,s,t){
 const id=i.customId;
 if(id==='ng:tools'){await i.reply({content:'🛠️ **Outils du staff** — seul toi vois ce menu. Choisis une catégorie :',components:[groupButtons(),row(toolMenu('communication'))],...E});return true;}
 if(id.startsWith('ng:toolcat:')){const g=id.split(':')[2];if(!TOOL_GROUPS[g])return true;await i.update({content:`🛠️ **${TOOL_GROUPS[g].label}**`,components:[groupButtons(),row(toolMenu(g))],embeds:[]});return true;}
 if(id==='ng:tool'&&!NEW_TOOLS.includes(i.values[0]))return false;
 if(id!=='ng:tool'&&!OWN.some(p=>id.startsWith(p)))return false;
 const ctx={owner:t.owner,staff:isAnonymous(s)?null:i.user.id,staffName:OFFICIAL_NAME,guild:i.guild.name,number:t.number};
 const a=id==='ng:tool'?i.values[0]:null;

 // ----- Réponses rapides -----
 if(a==='reply'){
  const themes=REPLY_THEMES.map((th,k)=>({label:`${textOf(th.label)} (${th.replies.length})`,value:`b:${k}`,emoji:emojiOf(th.label)}));
  if(s.config.ticketReplies?.length)themes.push({label:`Réponses du serveur (${s.config.ticketReplies.length})`,value:'s',emoji:'🏠'});
  if(s.staffReplies?.[i.user.id]?.length)themes.push({label:`Mes réponses (${s.staffReplies[i.user.id].length})`,value:'p',emoji:'⭐'});
  await i.update({content:`💬 **Réponses rapides** — ${REPLY_COUNT} réponses prêtes. Choisis un thème :`,components:[row(new StringSelectMenuBuilder().setCustomId('ng:rtheme').setPlaceholder('Thème').addOptions(themes))],embeds:[]});return true;
 }
 if(id==='ng:rtheme'){
  const v=i.values[0];let list=[],prefix;
  if(v.startsWith('b:')){const k=Number(v.split(':')[1]);list=REPLY_THEMES[k]?.replies||[];prefix=`b:${k}`;}
  else if(v==='s'){list=s.config.ticketReplies||[];prefix='s';}else{list=s.staffReplies?.[i.user.id]||[];prefix='p';}
  if(!list.length){await i.update({content:'Aucune réponse dans ce thème.',components:[]});return true;}
  const opts=list.slice(0,25).map((r,n)=>{const full=fillReply(r,ctx).replace(/<@\d+>/g,'@membre');return {label:cut(full,100),description:full.length>100?cut(full.slice(99),100):undefined,value:`${prefix}:${n}`};});
  const emb=new EmbedBuilder().setColor(0x2f7bff).setTitle('📖 Toutes les réponses de ce thème').setDescription(list.slice(0,25).map((r,n)=>`**${n+1}.** ${r}`).join('\n').slice(0,4000));
  await i.update({content:'Choisis la réponse : tu verras le texte complet avant de l’envoyer.',embeds:[emb],components:[row(new StringSelectMenuBuilder().setCustomId('ng:rpick').setPlaceholder('Réponse').addOptions(opts))]});return true;
 }
 if(id==='ng:rpick'){
  const key=i.values[0];const text=replyByKey(key,s,i.user.id);
  if(!text){await i.update({content:'Réponse introuvable.',components:[],embeds:[]});return true;}
  const k=key.replaceAll(':','.');
  await i.update({content:'👀 **Aperçu** — voici exactement ce qui sera envoyé :',embeds:[new EmbedBuilder().setColor(0x2f7bff).setAuthor(staffAuthor(i,s)).setDescription(fillReply(text,ctx))],components:[row(btn(`ng:rsend:${k}`,'✅ Envoyer',ButtonStyle.Success),btn(`ng:redit:${k}`,'✏️ Modifier avant d’envoyer',ButtonStyle.Primary),btn('ng:toolcat:communication','↩️ Retour',ButtonStyle.Secondary))]});return true;
 }
 if(id.startsWith('ng:rsend:')||id.startsWith('ng:redit:')){
  const key=id.split(':')[2].replaceAll('.',':');const text=replyByKey(key,s,i.user.id);if(!text){await i.update({content:'Réponse introuvable.',components:[],embeds:[]});return true;}
  if(id.startsWith('ng:redit:')){await i.showModal(modal(`ng:reditsubmit:${id.split(':')[2]}`,'Modifier la réponse',input('text','Message',TextInputStyle.Paragraph,{max:4000,value:fillReply(text,ctx)})));return true;}
  await i.update({content:'💬 Réponse envoyée.',components:[],embeds:[]});await sendAsStaff(i,fillReply(text,ctx));return true;
 }
 if(id.startsWith('ng:reditsubmit:')){await i.reply({content:'💬 Réponse envoyée.',...E});await sendAsStaff(i,i.fields.getTextInputValue('text'));return true;}

 // ----- Réponses personnelles -----
 if(a==='myreplies'){const list=s.staffReplies?.[i.user.id]||[];await i.update({content:`⭐ **Mes réponses** (${list.length}/15) — utilisables dans 💬 Réponses rapides.\n${list.map((r,n)=>`**${n+1}.** ${r}`).join('\n').slice(0,1700)||'_Aucune pour l’instant._'}\nVariables possibles : {membre} {staff} {serveur} {ticket}`,embeds:[],components:[row(btn('ng:myadd','➕ Ajouter',ButtonStyle.Success),...(list.length?[btn('ng:mydel','🗑️ Supprimer',ButtonStyle.Danger)]:[]))]});return true;}
 if(id==='ng:myadd'){await i.showModal(modal('ng:myaddsubmit','Nouvelle réponse perso',input('text','Texte (variables : {membre} {staff}…)',TextInputStyle.Paragraph,{max:1500})));return true;}
 if(id==='ng:myaddsubmit'){s.staffReplies??={};const l=s.staffReplies[i.user.id]??=[];if(l.length>=15){await i.reply({content:'Maximum 15 réponses personnelles.',...E});return true;}l.push(i.fields.getTextInputValue('text'));save();await i.reply({content:`⭐ Réponse ajoutée (${l.length}/15).`,...E});return true;}
 if(id==='ng:mydel'){const l=s.staffReplies?.[i.user.id]||[];if(i.isStringSelectMenu?.()){l.splice(Number(i.values[0]),1);save();await i.update({content:'🗑️ Réponse supprimée.',components:[]});return true;}await i.update({content:'Quelle réponse supprimer ?',components:[row(new StringSelectMenuBuilder().setCustomId('ng:mydel').addOptions(l.map((r,n)=>({label:cut(`${n+1}. ${r}`,100),value:String(n)}))))]});return true;}

 // ----- Faire parler le bot -----
 if(a==='speak'){await i.showModal(modal('ng:speaksubmit','Faire parler NexGuard',input('text','Message de NexGuard',TextInputStyle.Paragraph,{max:2000}),input('title','Titre (rempli = message encadré)',TextInputStyle.Short,{req:false,max:200}),input('color','Couleur de l’encadré (ex. #2f7bff)',TextInputStyle.Short,{req:false,max:7}),input('sign','Signer avec ton nom ? (oui / non)',TextInputStyle.Short,{req:false,max:3,placeholder:'non'})));return true;}
 if(id==='ng:speaksubmit'){
  const text=i.fields.getTextInputValue('text'),title=i.fields.getTextInputValue('title'),color=i.fields.getTextInputValue('color'),sign=/^o/i.test(i.fields.getTextInputValue('sign')||'');
  if(color&&!/^#?[0-9a-f]{6}$/i.test(color)){await i.reply({content:'Couleur invalide : utilise un code comme #2f7bff.',...E});return true;}
  const payload=title?{embeds:[new EmbedBuilder().setColor(color?parseInt(color.replace('#',''),16):0x2f7bff).setTitle(title).setDescription(text).setFooter(sign?{text:isAnonymous(s)?`— ${OFFICIAL_NAME}, ${i.guild.name}`:`— ${i.member?.displayName||i.user.username}, équipe ${i.guild.name}`}:null)]}:{content:sign?`${text}\n\n— *${i.member?.displayName||i.user.username}, équipe ${i.guild.name}*`:text};
  const m=await i.channel.send({...payload,allowedMentions:{users:[t.owner]}});(t.botMessages??=[]).push(m.id);if(t.botMessages.length>20)t.botMessages.shift();(t.notes??=[]).push({by:i.user.id,text:`🗣️ A fait parler le bot : ${cut(title||text,150)}`,at:Date.now()});save();
  await i.reply({content:'🗣️ Message envoyé par NexGuard.',...E});return true;
 }
 if(a==='editbot'||a==='delbot'){
  const mid=t.botMessages?.at(-1);const m=mid?await i.channel.messages.fetch(mid).catch(()=>null):null;
  if(!m){await i.update({content:'Aucun message récent envoyé avec 🗣️ Faire parler le bot.',components:[],embeds:[]});return true;}
  if(a==='delbot'){await m.delete().catch(()=>{});t.botMessages.pop();save();await i.update({content:'🗑️ Dernier message du bot supprimé.',components:[],embeds:[]});return true;}
  await i.showModal(modal('ng:editbotsubmit','Modifier le message du bot',input('text','Nouveau texte',TextInputStyle.Paragraph,{max:2000,value:m.embeds[0]?.description||m.content})));return true;
 }
 if(id==='ng:editbotsubmit'){const m=await i.channel.messages.fetch(t.botMessages?.at(-1)).catch(()=>null);if(!m){await i.reply({content:'Message introuvable.',...E});return true;}const text=i.fields.getTextInputValue('text');await(m.embeds[0]?m.edit({embeds:[EmbedBuilder.from(m.embeds[0]).setDescription(text)]}):m.edit({content:text}));await i.reply({content:'✏️ Message du bot modifié.',...E});return true;}

 // ----- Autres outils -----
 if(a==='screenshot'){await i.update({content:'📎 Demande envoyée.',components:[],embeds:[]});await i.channel.send({content:`📎 <@${t.owner}>, peux-tu envoyer une **capture d’écran** du problème ? Fais glisser l’image dans ce salon ou utilise le bouton ➕ à gauche de la zone de message. Pense à masquer tes informations personnelles.`,allowedMentions:{users:[t.owner]}});return true;}
 if(a==='colleague'){const r=s.config.staffRole;await i.update({content:'🆘 Tes collègues sont prévenus.',components:[],embeds:[]});await i.channel.send({content:`🆘 <@${i.user.id}> demande l’aide d’un collègue sur ce ticket${r?` — <@&${r}>`:''}.`,allowedMentions:{roles:r?[r]:[]}});return true;}
 if(a==='pin'){await i.showModal(modal('ng:pinsubmit','Épingler un message',input('msg','Lien ou ID du message (vide = dernier)',TextInputStyle.Short,{req:false,max:200})));return true;}
 if(id==='ng:pinsubmit'){
  const raw=i.fields.getTextInputValue('msg').trim();let m=null;
  if(raw){const mid=raw.split('/').pop().replace(/\D/g,'');m=await i.channel.messages.fetch(mid).catch(()=>null);}
  else{const b=await i.channel.messages.fetch({limit:50}).catch(()=>null);m=b?.find(x=>x.author.id===t.owner)||null;}
  if(!m){await i.reply({content:'Message introuvable dans ce ticket.',...E});return true;}
  const ok=await m.pin().then(()=>true).catch(()=>false);await i.reply({content:ok?'📌 Message épinglé.':'Impossible d’épingler (permission Gérer les messages nécessaire, 50 épingles maximum).',...E});return true;
 }
 if(a==='move'){await i.update({content:'⏩ Dans quelle catégorie ranger ce ticket ?',embeds:[],components:[row(new ChannelSelectMenuBuilder().setCustomId('ng:movecat').setChannelTypes(ChannelType.GuildCategory).setPlaceholder('Catégorie').setMinValues(1).setMaxValues(1))]});return true;}
 if(id==='ng:movecat'){const cat=i.values[0];const ok=await i.channel.setParent(cat,{lockPermissions:false}).then(()=>true).catch(()=>false);await i.update({content:ok?'⏩ Ticket déplacé.':'Impossible de déplacer le ticket (permissions de la catégorie ?).',components:[]});if(ok)await announce(i.channel,t,`⏩ Ticket déplacé par <@${i.user.id}>.`);return true;}
 if(a==='clean'){
  const b=await i.channel.messages.fetch({limit:100}).catch(()=>null);const first=b?[...b.values()].at(-1)?.id:null;
  const old=b?[...b.values()].filter(m=>m.author.id===i.client.user.id&&m.id!==first&&!m.components.length&&!m.pinned&&Date.now()-m.createdTimestamp<13*86400e3&&!(t.botMessages||[]).includes(m.id)):[];
  const n=old.length?await i.channel.bulkDelete(old.map(m=>m.id),true).then(c=>c.size).catch(()=>0):0;
  await i.update({content:`🧹 ${n} ancien(s) message(s) du bot supprimé(s). Le message d’ouverture, les boutons et les messages de 🗣️ Faire parler le bot sont gardés.`,components:[],embeds:[]});return true;
 }
 if(a==='silent'){t.silent=!t.silent;save();await i.update({content:t.silent?'🕵️ Mode discret **activé** : ajouts, retraits, priorité, statut, transferts et verrouillage ne sont plus annoncés dans le ticket.':'🕵️ Mode discret **désactivé**.',components:[],embeds:[]});return true;}
 if(a==='history'){
  const past=(s.ticketHistory?.[t.owner]||[]).slice(-10).reverse();const open=Object.entries(s.tickets||{}).filter(([cid,x])=>x.owner===t.owner&&cid!==i.channelId);
  const cases=(s.cases||[]).filter(c=>c.user===t.owner).slice(-5).reverse();
  const emb=new EmbedBuilder().setColor(0x5b5bff).setTitle('🗂️ Historique du membre').setDescription(`<@${t.owner}> • ${past.length+open.length+1} ticket(s) au total${s.ticketBlacklist?.[t.owner]?' • 🚫 en liste noire':''}`)
   .addFields({name:'Anciens tickets',value:past.map(h=>`${h.number?`#${h.number} `:''}${h.category||''} • ${ts(h.created,'d')}${h.rating?` • ${'⭐'.repeat(h.rating)}`:''}${h.closeReason?` • ${cut(h.closeReason,60)}`:''}`).join('\n').slice(0,1024)||'Aucun ticket archivé (l’historique démarre avec la V30).'},
    {name:'Autres tickets ouverts',value:open.map(([cid])=>`<#${cid}>`).join(', ')||'Aucun',inline:true},{name:'Sanctions récentes',value:cases.map(c=>`#${c.id} ${c.type} • ${ts(c.at,'d')}`).join('\n')||'Aucune',inline:true},
    {name:'Dernières notes',value:past.flatMap(h=>h.notes||[]).slice(-4).map(n=>`• ${cut(n.text,120)}`).join('\n')||'Aucune'});
  await i.update({content:'',embeds:[emb],components:[]});return true;
 }
 if(a==='lock'){t.locked=!t.locked;save();await i.channel.permissionOverwrites.edit(t.owner,{SendMessages:!t.locked}).catch(()=>{});await i.update({content:t.locked?'🔒 Le demandeur ne peut plus écrire.':'🔓 Le demandeur peut de nouveau écrire.',components:[],embeds:[]});await announce(i.channel,t,t.locked?'🔒 Le ticket est verrouillé : seul le staff peut écrire pour le moment.':'🔓 Le ticket est déverrouillé, tu peux de nouveau écrire.');return true;}
 if(a==='blacklist'){
  if(!i.memberPermissions?.has(P.ModerateMembers)&&!i.memberPermissions?.has(P.ManageGuild)){await i.update({content:'Il faut la permission Modérer les membres.',components:[],embeds:[]});return true;}
  s.ticketBlacklist??={};if(s.ticketBlacklist[t.owner]){delete s.ticketBlacklist[t.owner];save();await i.update({content:'✅ Membre retiré de la liste noire des tickets.',components:[],embeds:[]});return true;}
  await i.showModal(modal('ng:blsubmit','Liste noire des tickets',input('reason','Raison',TextInputStyle.Short,{max:200})));return true;
 }
 if(id==='ng:blsubmit'){s.ticketBlacklist??={};s.ticketBlacklist[t.owner]={by:i.user.id,reason:i.fields.getTextInputValue('reason'),at:Date.now()};(t.notes??=[]).push({by:i.user.id,text:`🚫 Mis en liste noire : ${i.fields.getTextInputValue('reason')}`,at:Date.now()});save();await i.reply({content:'🚫 Ce membre ne pourra plus ouvrir de ticket (retire-le avec le même outil ou /ticketpanel listenoire).',...E});return true;}
 return false;
}
/** V37.1 : par défaut, les réponses du staff s'affichent au nom de « NexGuard Officiel » (pseudo du staff caché). */
export const OFFICIAL_NAME='NexGuard Officiel';
export const isAnonymous=s=>s?.config?.ticketStaffAnonymous!==false;
export function staffAuthor(i,s){return isAnonymous(s)?{name:OFFICIAL_NAME,iconURL:i.client?.user?.displayAvatarURL?.()||undefined}:{name:`${i.member?.displayName||i.user.username} • Équipe`,iconURL:i.user.displayAvatarURL()};}
async function sendAsStaff(i,text){
 const s=getGuild(i.guildId);
 await i.channel.send({embeds:[new EmbedBuilder().setColor(0x2f7bff).setAuthor(staffAuthor(i,s)).setDescription(String(text).slice(0,4000))],allowedMentions:{parse:['users']}});
 // Le staff reste identifiable pour l'équipe : réponse notée dans le ticket (visible dans les outils du staff).
 const t=s.tickets?.[i.channelId];if(t){t.staffReplies??=[];t.staffReplies.push({by:i.user.id,at:Date.now()});if(t.staffReplies.length>50)t.staffReplies.shift();if(!t.firstResponse)t.firstResponse=Date.now();save();}
}
