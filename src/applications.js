// V39 — Candidatures pour recruter le staff.
// Réglage dans /config panneau → « Candidatures ». Identifiants : ngapp:
// - le staff écrit ses propres questions (5 au maximum, limite des fenêtres Discord) ;
// - les membres postulent avec un bouton publié dans le salon de son choix ;
// - les candidatures arrivent dans un salon du staff avec les boutons Accepter / Refuser ;
// - acceptée : le rôle choisi est donné automatiquement ; dans les deux cas le candidat reçoit la réponse en privé ;
// - sans abus : une seule candidature en attente par membre, délai après un refus, ancienneté minimale sur le serveur.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,ChannelType,EmbedBuilder,ModalBuilder,RoleSelectMenuBuilder,TextInputBuilder,TextInputStyle,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngapp:';
export const MAX_QUESTIONS=5;
export const MAX_KEEP=300;          // candidatures traitées gardées par serveur (celles en attente ne sont jamais oubliées)
export const ANSWER_MAX=1000;
export const LOCK_MS=120000;        // une décision interrompue (redémarrage…) se débloque après 2 minutes
export const DEFAULT_QUESTIONS=[
 'Présente-toi en quelques mots',
 'Tes disponibilités (jours et heures)',
 'Ton expérience de modération',
 'Pourquoi veux-tu rejoindre l’équipe ?',
 'Que ferais-tu face à un membre insultant ?',
];
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const DAY=864e5;
export const isAppId=id=>typeof id==='string'&&id.startsWith(PREFIX);

// ---------- Réglages ----------
export function settings(s){
 const a=(s.applications&&typeof s.applications==='object')?s.applications:(s.applications={});
 a.enabled??=false;a.open??=true;a.channel??=null;a.role??=null;
 if(!Array.isArray(a.questions)||!a.questions.length)a.questions=[...DEFAULT_QUESTIONS];
 a.cooldownDays??=7;a.minDays??=0;a.seq??=0;
 if(!Array.isArray(a.list))a.list=[];
 return a;
}

/** Lit les questions de la fenêtre (q0…q4). Renvoie {questions} ou {error}. */
export function parseQuestions(fields){
 const qs=[];
 for(let k=0;k<MAX_QUESTIONS;k++){
  const t=String(fields[`q${k}`]??'').replace(/\s+/g,' ').trim();
  if(!t)continue;
  if(t.length>45)return {error:`La question ${k+1} est trop longue (45 caractères maximum, limite de Discord).`};
  qs.push(t);
 }
 if(!qs.length)return {error:'Écris au moins une question.'};
 return {questions:qs};
}
/** Lit le délai après refus et l'ancienneté minimale. Renvoie {cooldownDays,minDays} ou {error}. */
export function parseLimits(fields){
 const num=(raw,def)=>{const t=String(raw??'').trim();return t===''?def:Number(t);};
 const cd=num(fields.cooldown,7),md=num(fields.minDays,0);
 if(!Number.isInteger(cd)||cd<0||cd>365)return {error:'Le délai après un refus doit être un nombre entier de jours entre 0 et 365.'};
 if(!Number.isInteger(md)||md<0||md>365)return {error:'L’ancienneté minimale doit être un nombre entier de jours entre 0 et 365.'};
 return {cooldownDays:cd,minDays:md};
}

// ---------- Règles ----------
const decidable=(app,now=Date.now())=>app&&(app.status==='pending'||(app.status==='processing'&&now-(app.lockAt||0)>LOCK_MS));
export const findApp=(a,id)=>a.list.find(x=>String(x.id)===String(id))||null;
export function pendingOf(a,userId,now=Date.now()){return a.list.find(x=>x.user===userId&&(x.status==='pending'||x.status==='processing'))||null;}

/** Raison pour laquelle ce membre ne peut pas postuler, ou null. */
export function cannotApply(a,member,now=Date.now()){
 if(!a.enabled)return 'Les candidatures ne sont pas activées sur ce serveur.';
 if(!a.open)return 'Les candidatures sont **fermées** pour le moment. Reviens plus tard !';
 if(!a.channel)return 'Les candidatures ne sont pas encore prêtes (aucun salon du staff choisi). Préviens un administrateur.';
 const uid=member?.id||member?.user?.id;
 if(!uid)return 'Membre introuvable.';
 const p=pendingOf(a,uid,now);
 if(p)return `Tu as déjà une candidature **en attente** (n°${p.id}). Le staff te répondra en message privé.`;
 if(a.role&&member?.roles?.cache?.has?.(a.role))return 'Tu as déjà le rôle donné par les candidatures.';
 if(a.minDays>0&&member?.joinedTimestamp){
  const ready=member.joinedTimestamp+a.minDays*DAY;
  if(ready>now)return `Il faut être sur le serveur depuis au moins **${a.minDays} jour(s)** pour postuler. Tu pourras le faire <t:${Math.ceil(ready/1000)}:R>.`;
 }
 if(a.cooldownDays>0){
  const last=a.list.filter(x=>x.user===uid&&x.status==='refused').sort((x,y)=>(y.decidedAt||0)-(x.decidedAt||0))[0];
  const ready=last?(last.decidedAt||0)+a.cooldownDays*DAY:0;
  if(ready>now)return `Ta dernière candidature a été refusée. Tu pourras en envoyer une nouvelle <t:${Math.ceil(ready/1000)}:R>.`;
 }
 return null;
}

/** Problème qui empêche de donner ce rôle, ou null. `member` = la personne qui règle (vérifie sa hiérarchie). */
export function roleProblem(role,guild,member=null){
 if(!role)return 'rôle introuvable (supprimé ?)';
 if(role.id===guild?.id||role.id===guild?.roles?.everyone?.id)return 'le rôle @everyone ne peut pas être donné';
 if(role.managed)return 'ce rôle est géré par une intégration (bot, boost…)';
 if(role.permissions?.has?.(P.Administrator))return 'ce rôle a la permission Administrateur : par sécurité NexGuard ne le donne jamais automatiquement';
 const me=guild?.members?.me;
 if(me){
  if(me.permissions?.has&&!me.permissions.has(P.ManageRoles))return 'il manque à NexGuard la permission Gérer les rôles';
  const top=me.roles?.highest?.position;
  if(Number.isFinite(top)&&Number.isFinite(role.position)&&role.position>=top)return 'ce rôle est au-dessus (ou au niveau) du rôle de NexGuard : monte le rôle de NexGuard dans la liste';
 }
 if(member&&member.id!==guild?.ownerId){
  const top=member.roles?.highest?.position;
  if(Number.isFinite(top)&&Number.isFinite(role.position)&&role.position>=top)return 'ce rôle est au-dessus (ou au niveau) de ton rôle le plus haut';
 }
 return null;
}

/** Peut accepter ou refuser : Gérer le serveur, Gérer les rôles, ou rôle du staff du serveur. */
export function isReviewer(i,s){
 const p=i.memberPermissions;
 if(p?.has?.(P.ManageGuild)||p?.has?.(P.ManageRoles))return true;
 const staff=s.config?.staffRole;
 const roles=i.member?.roles;
 if(!staff||!roles)return false;
 return Array.isArray(roles)?roles.includes(staff):!!roles.cache?.has?.(staff);
}

function botCan(channel,guild){
 const me=guild?.members?.me;if(!channel)return {ok:false,error:'salon introuvable'};
 if(typeof channel.send!=='function')return {ok:false,error:'ce salon ne reçoit pas de messages'};
 if(!me||typeof channel.permissionsFor!=='function')return {ok:true};
 const perms=channel.permissionsFor(me);
 const miss=[[P.ViewChannel,'Voir le salon'],[P.SendMessages,'Envoyer des messages'],[P.EmbedLinks,'Intégrer des liens']].filter(([f])=>!perms?.has?.(f)).map(([,n])=>n);
 return miss.length?{ok:false,error:`il manque à NexGuard : ${miss.join(', ')}`}:{ok:true};
}
async function getChannel(guild,id){if(!id)return null;return guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null;}
async function getRole(guild,id){if(!id)return null;return guild?.roles?.cache?.get?.(id)||await guild?.roles?.fetch?.(id).catch(()=>null)||null;}
async function logTo(guild,s,text){
 const c=await getChannel(guild,s.config?.logs);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:{parse:[]}}).catch(()=>{});
}
export function prune(a){
 const done=a.list.filter(x=>x.status==='accepted'||x.status==='refused'||x.status==='left');
 if(done.length<=MAX_KEEP)return;
 const drop=new Set(done.sort((x,y)=>(x.decidedAt||x.at||0)-(y.decidedAt||y.at||0)).slice(0,done.length-MAX_KEEP));
 a.list=a.list.filter(x=>!drop.has(x));
}
export function stats(a){
 const c={pending:0,accepted:0,refused:0};
 for(const x of a.list){if(x.status==='pending'||x.status==='processing')c.pending++;else if(x.status==='accepted')c.accepted++;else if(x.status==='refused')c.refused++;}
 return c;
}

// ---------- Vues ----------
const STATUS={pending:['🕒','En attente',0x5865f2],processing:['⏳','En cours de traitement',0x5865f2],accepted:['✅','Acceptée',0x57f287],refused:['❌','Refusée',0xed4245],left:['🚪','Annulée : le membre a quitté le serveur',0x99aab5]};

/** Message de la candidature dans le salon du staff. */
export function reviewView(app){
 const [emo,label,color]=STATUS[app.status]||STATUS.pending;
 const lines=[`👤 **Candidat** : <@${app.user}>${app.tag?` (${app.tag})`:''}`,`📅 **Envoyée** : <t:${Math.floor((app.at||Date.now())/1000)}:f>`,`${emo} **Statut** : ${label}`];
 if(app.by&&app.status!=='pending')lines.push(`🧑‍⚖️ **Décision de** : <@${app.by}>${app.decidedAt?` · <t:${Math.floor(app.decidedAt/1000)}:R>`:''}`);
 if(app.status==='accepted'&&app.roleGiven)lines.push(`🎖️ **Rôle donné** : <@&${app.roleGiven}>`);
 if(app.reason)lines.push(`📝 **Raison** : ${String(app.reason).slice(0,500)}`);
 if(app.status==='accepted'||app.status==='refused')lines.push(app.dm===false?'📭 Réponse privée **non reçue** (messages privés fermés) : préviens le membre toi-même.':'📨 Le candidat a reçu la réponse en privé.');
 const e=new EmbedBuilder().setColor(color).setTitle(`📋 Candidature n°${app.id}`).setDescription(lines.join('\n').slice(0,4096))
  .setFooter({text:`Candidatures • NexGuard • membre ${app.user}`});
 const fields=(app.answers||[]).slice(0,MAX_QUESTIONS).map(([q,r])=>({name:String(q||'Question').slice(0,256),value:(String(r||'').trim()||'—').slice(0,1024)}));
 if(fields.length)e.setFields(fields);
 const components=decidable(app)||app.status==='processing'?[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}acc:${app.id}`).setEmoji('✅').setLabel('Accepter').setStyle(ButtonStyle.Success).setDisabled(app.status==='processing'),
  new ButtonBuilder().setCustomId(`${PREFIX}ref:${app.id}`).setEmoji('❌').setLabel('Refuser').setStyle(ButtonStyle.Danger).setDisabled(app.status==='processing'))]:[];
 return {embeds:[e],components,allowedMentions:{parse:[]}};
}

/** Message public avec le bouton « Postuler ». */
export function publicView(a,guildName=''){
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('📋 Rejoins l’équipe du staff !')
  .setDescription([
   `${guildName?`**${guildName}** recrute.`:'Le serveur recrute.'} Clique sur **Postuler** et réponds aux questions : le staff lira ta candidature.`,'',
   `❓ **${a.questions.length} question(s)** à remplir dans une fenêtre`,
   '📨 Tu recevras la réponse **en message privé** : garde tes MP ouverts',
   a.minDays>0?`⏳ Il faut être sur le serveur depuis au moins ${a.minDays} jour(s)`:'',
   a.cooldownDays>0?`🔁 Après un refus, tu pourras repostuler au bout de ${a.cooldownDays} jour(s)`:''].filter(Boolean).join('\n'))
  .setFooter({text:'Candidatures • NexGuard'});
 return {embeds:[e],components:[new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}apply`).setEmoji('📋').setLabel('Postuler').setStyle(ButtonStyle.Success))],allowedMentions:{parse:[]}};
}

export function applyModal(a){
 const m=new ModalBuilder().setCustomId(`${PREFIX}submit`).setTitle('Candidature staff');
 a.questions.slice(0,MAX_QUESTIONS).forEach((q,k)=>m.addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId(`q${k}`).setLabel(String(q).slice(0,45)).setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(2).setMaxLength(ANSWER_MAX))));
 return m;
}
export function refuseModal(id){
 return new ModalBuilder().setCustomId(`${PREFIX}refsubmit:${id}`).setTitle(`Refuser la candidature n°${id}`.slice(0,45)).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Raison (envoyée au candidat, facultatif)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500).setPlaceholder('Merci pour ta candidature ! Pas assez d’expérience pour le moment.')));
}
export function questionsModal(a){
 const m=new ModalBuilder().setCustomId(`${PREFIX}qsubmit`).setTitle('Questions de la candidature');
 for(let k=0;k<MAX_QUESTIONS;k++){
  const t=new TextInputBuilder().setCustomId(`q${k}`).setLabel(`Question ${k+1}${k===0?'':' (vide = aucune)'}`).setStyle(TextInputStyle.Short).setRequired(k===0).setMaxLength(45);
  if(a.questions[k])t.setValue(a.questions[k]);
  m.addComponents(new ActionRowBuilder().addComponents(t));
 }
 return m;
}
export function limitsModal(a){
 const f=(id,label,value)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(3).setValue(String(value)));
 return new ModalBuilder().setCustomId(`${PREFIX}limsubmit`).setTitle('Candidatures : délais').addComponents(
  f('cooldown','Jours d’attente après un refus (0 à 365)',a.cooldownDays),
  f('minDays','Jours sur le serveur pour postuler (0 à 365)',a.minDays));
}

const on=v=>v?'🟢':'🔴';
export function panelView(guild,s,notice=''){
 const a=settings(s);const st=stats(a);
 const waiting=a.list.filter(x=>x.status==='pending'||x.status==='processing').slice(-5);
 const link=x=>x.review?.message&&x.review?.channel?`https://discord.com/channels/${guild?.id}/${x.review.channel}/${x.review.message}`:null;
 const e=new EmbedBuilder().setColor(0x5865f2).setTitle('📋 Candidatures — recruter le staff').setFooter({text:'Visible uniquement par toi • NexGuard'})
  .setDescription([
   'Les membres postulent avec un bouton et répondent à **tes questions**. Le staff accepte ou refuse en un clic : le **rôle est donné automatiquement** et le candidat reçoit la réponse **en privé**.','',
   `${on(a.enabled)} **État** : ${a.enabled?(a.channel?(a.open?'actif, candidatures ouvertes':'actif, candidatures **fermées**'):'actif, mais **aucun salon du staff choisi**'):'désactivé'}`,
   `📥 **Salon du staff (réception)** : ${a.channel?`<#${a.channel}>`:'aucun — choisis-le ci-dessous'}`,
   `🎖️ **Rôle donné si acceptée** : ${a.role?`<@&${a.role}>`:'aucun (le candidat est seulement prévenu)'}`,
   `🧑‍⚖️ **Qui décide** : Gérer le serveur, Gérer les rôles${s.config?.staffRole?` ou <@&${s.config.staffRole}>`:''}`,
   `🔁 **Après un refus** : ${a.cooldownDays?`${a.cooldownDays} jour(s) avant de repostuler`:'peut repostuler tout de suite'} · ⏳ **Ancienneté** : ${a.minDays?`${a.minDays} jour(s) minimum`:'aucune'}`,
   '',`❓ **Questions (${a.questions.length}/${MAX_QUESTIONS})**`,...a.questions.map((q,k)=>`${k+1}. ${q}`),
   '',`📊 **${st.pending}** en attente · **${st.accepted}** acceptée(s) · **${st.refused}** refusée(s)`,
   ...waiting.map(x=>`🕒 n°${x.id} — <@${x.user}>${link(x)?` · [voir](${link(x)})`:''}`),
   a.lastError?`⚠️ **Dernier problème** : ${a.lastError}`:'',
   '','💡 Va dans le salon où les membres doivent postuler, ouvre ce panneau et clique sur **Publier le bouton**.'].filter(x=>x!=='').join('\n').slice(0,4000));
 const ch=new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}ch`).setPlaceholder('📥 Salon du staff qui reçoit les candidatures').setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
 if(a.channel)ch.setDefaultChannels(a.channel);
 const rl=new RoleSelectMenuBuilder().setCustomId(`${PREFIX}role`).setPlaceholder('🎖️ Rôle donné quand la candidature est acceptée').setMinValues(0).setMaxValues(1);
 if(a.role)rl.setDefaultRoles(a.role);
 return {content:notice||null,embeds:[e],components:[
  new ActionRowBuilder().addComponents(ch),
  new ActionRowBuilder().addComponents(rl),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`${PREFIX}toggle`).setEmoji(a.enabled?'⏸️':'▶️').setLabel(a.enabled?'Désactiver':'Activer').setStyle(a.enabled?ButtonStyle.Secondary:ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`${PREFIX}state`).setEmoji(a.open?'🔓':'🔒').setLabel(a.open?'Ouvertes : fermer':'Fermées : ouvrir').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId(`${PREFIX}qs`).setEmoji('❓').setLabel('Questions').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}lim`).setEmoji('⏳').setLabel('Délais').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId(`${PREFIX}post`).setEmoji('📢').setLabel('Publier le bouton ici').setStyle(ButtonStyle.Success)),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary))]};
}

async function show(i,payload){
 if(i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.()))return i.update(payload);
 const v={...payload};if(v.content==null)delete v.content;return i.reply({...v,...E});
}
const say=(i,content)=>(i.deferred||i.replied?i.followUp({content,...E}):i.reply({content,...E})).catch(()=>{});
async function dmUser(client,guild,userId,text){
 try{
  const user=await (guild?.client||client)?.users?.fetch?.(userId);
  if(!user?.send)return false;
  await user.send({content:String(text).slice(0,1900),allowedMentions:{parse:[]}});return true;
 }catch{return false;}
}

// ---------- Décisions ----------
/** Accepte une candidature : donne le rôle, prévient le candidat. Renvoie {ok,text}. */
export async function acceptApp(guild,s,app,by,now=Date.now()){
 const a=settings(s);
 if(!decidable(app,now))return {ok:false,text:`Cette candidature est déjà traitée (${(STATUS[app?.status]||STATUS.pending)[1].toLowerCase()}).`};
 app.status='processing';app.lockAt=now;save();
 const member=await guild?.members?.fetch?.(app.user).catch(()=>null);
 if(!member){app.status='left';app.by=by;app.decidedAt=now;delete app.lockAt;save();return {ok:true,text:`🚪 <@${app.user}> a quitté le serveur : candidature n°${app.id} annulée.`};}
 let roleName='';
 if(a.role){
  const role=await getRole(guild,a.role);
  const why=roleProblem(role,guild);
  if(why){app.status='pending';delete app.lockAt;save();return {ok:false,text:`⛔ Impossible de donner le rôle : ${why}. La candidature reste en attente.`};}
  try{await member.roles.add(role.id,`Candidature n°${app.id} acceptée par ${by}`);}
  catch(e){app.status='pending';delete app.lockAt;save();return {ok:false,text:`⛔ Le rôle n’a pas pu être donné (${String(e?.message||e).slice(0,150)}). La candidature reste en attente.`};}
  app.roleGiven=role.id;roleName=role.name||'';
 }
 app.status='accepted';app.by=by;app.decidedAt=now;delete app.lockAt;save();
 app.dm=await dmUser(null,guild,app.user,`🎉 **Bonne nouvelle !** Ta candidature sur **${guild?.name||'le serveur'}** a été **acceptée**.${roleName?` Tu as reçu le rôle **${roleName}**.`:''}\nBienvenue dans l’équipe !`);
 save();
 return {ok:true,text:`✅ Candidature n°${app.id} de <@${app.user}> acceptée.${roleName?` Rôle **${roleName}** donné.`:''}${app.dm?'':' ⚠️ Ses messages privés sont fermés : préviens-le toi-même.'}`};
}
/** Refuse une candidature et prévient le candidat. Renvoie {ok,text}. */
export async function refuseApp(guild,s,app,by,reason='',now=Date.now()){
 const a=settings(s);
 if(!decidable(app,now))return {ok:false,text:`Cette candidature est déjà traitée (${(STATUS[app?.status]||STATUS.pending)[1].toLowerCase()}).`};
 app.status='refused';app.by=by;app.decidedAt=now;app.reason=String(reason||'').trim().slice(0,500)||null;delete app.lockAt;save();
 app.dm=await dmUser(null,guild,app.user,[`Ta candidature sur **${guild?.name||'le serveur'}** n’a **pas été retenue** cette fois.`,
  app.reason?`📝 Raison : ${app.reason}`:'',
  a.cooldownDays?`🔁 Tu pourras en envoyer une nouvelle dans ${a.cooldownDays} jour(s).`:'🔁 Tu peux retenter quand tu veux.','Merci de ton intérêt !'].filter(Boolean).join('\n'));
 save();
 return {ok:true,text:`❌ Candidature n°${app.id} de <@${app.user}> refusée.${app.dm?'':' ⚠️ Ses messages privés sont fermés : préviens-le toi-même.'}`};
}

// ---------- Point d'entrée de tous les composants ngapp: ----------
export async function handleApplications(i){
 const id=i.customId;if(!isAppId(id))return false;
 const s=getGuild(i.guildId);s.config??={};const a=settings(s);
 const [,kind,arg]=id.split(':');
 const f=k=>{try{return i.fields.getTextInputValue(k)??'';}catch{return '';}};

 // --- Membres : postuler ---
 if(kind==='apply'){
  const why=cannotApply(a,i.member);
  if(why){await say(i,`⛔ ${why}`);return true;}
  await i.showModal(applyModal(a));return true;
 }
 if(kind==='submit'){
  const why=cannotApply(a,i.member);
  if(why){await say(i,`⛔ ${why}`);return true;}
  const answers=a.questions.slice(0,MAX_QUESTIONS).map((q,k)=>[q,String(f(`q${k}`)).trim().slice(0,ANSWER_MAX)]);
  if(!answers.some(([,r])=>r)){await say(i,'⛔ Ta candidature est vide.');return true;}
  // Enregistrée AVANT l'envoi : deux envois rapides ne créent jamais deux candidatures.
  const app={id:++a.seq,user:i.user.id,tag:String(i.user.username||'').slice(0,40),answers,at:Date.now(),status:'pending'};
  a.list.push(app);save();
  await i.deferReply?.({flags:MessageFlags.Ephemeral});
  const ch=await getChannel(i.guild,a.channel);
  const can=botCan(ch,i.guild);
  const fail=async err=>{a.list=a.list.filter(x=>x!==app);a.lastError=err;save();await i.editReply({content:'⛔ Ta candidature n’a pas pu être transmise au staff (problème de réglage du serveur). Préviens un administrateur et réessaie plus tard.'}).catch(()=>{});return true;};
  if(!can.ok)return fail(`salon du staff : ${can.error}`);
  try{
   const msg=await ch.send(reviewView(app));
   app.review={channel:ch.id,message:msg?.id||null};delete a.lastError;prune(a);save();
  }catch(e){return fail(`envoi impossible : ${String(e?.message||e).slice(0,150)}`);}
  await logTo(i.guild,s,`📋 Nouvelle candidature n°${app.id} de ${i.user} (à traiter dans <#${a.channel}>).`);
  await i.editReply({content:`✅ **Candidature envoyée** (n°${app.id}) ! Le staff va la lire. Tu recevras la réponse **en message privé** : garde tes MP ouverts.`}).catch(()=>{});
  return true;
 }

 // --- Staff : décider ---
 if(kind==='acc'||kind==='ref'||kind==='refsubmit'){
  if(!isReviewer(i,s)){await say(i,'⛔ Seul le staff (rôle du staff, **Gérer les rôles** ou **Gérer le serveur**) peut traiter une candidature.');return true;}
  const app=findApp(a,arg);
  if(!app){await say(i,'⛔ Candidature introuvable (trop ancienne ?).');return true;}
  if(!decidable(app)){await say(i,`ℹ️ Candidature n°${app.id} déjà traitée${app.by?` par <@${app.by}>`:''}.`);
   if(i.message?.edit)await i.message.edit(reviewView(app)).catch(()=>{});return true;}
  if(kind==='ref'){await i.showModal(refuseModal(app.id));return true;}
  if(kind==='refsubmit'){
   const r=await refuseApp(i.guild,s,app,i.user.id,f('reason'));
   if(i.isFromMessage?.())await i.update(reviewView(app)).catch(()=>{});else if(i.message?.edit)await i.message.edit(reviewView(app)).catch(()=>{});
   await say(i,r.text);
   if(r.ok)await logTo(i.guild,s,`❌ ${i.user} a refusé la candidature n°${app.id} de <@${app.user}>${app.reason?` — ${app.reason}`:''}.`);
   return true;
  }
  await i.deferUpdate?.();
  const r=await acceptApp(i.guild,s,app,i.user.id);
  await (i.editReply?i.editReply(reviewView(app)):i.message?.edit?.(reviewView(app)))?.catch?.(()=>{});
  await say(i,r.text);
  if(r.ok)await logTo(i.guild,s,`✅ ${i.user} a accepté la candidature n°${app.id} de <@${app.user}>${app.roleGiven?` (rôle <@&${app.roleGiven}> donné)`:''}.`);
  return true;
 }

 // --- Administrateurs : réglages ---
 if(!i.memberPermissions?.has?.(P.ManageGuild)){await say(i,'⛔ Il faut la permission **Gérer le serveur** pour régler les candidatures.');return true;}
 if(kind==='open'){await show(i,panelView(i.guild,s));return true;}
 if(kind==='qs'){await i.showModal(questionsModal(a));return true;}
 if(kind==='lim'){await i.showModal(limitsModal(a));return true;}
 if(kind==='qsubmit'){
  const r=parseQuestions({q0:f('q0'),q1:f('q1'),q2:f('q2'),q3:f('q3'),q4:f('q4')});
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  a.questions=r.questions;save();
  await logTo(i.guild,s,`📋 ${i.user} a modifié les questions des candidatures (${r.questions.length}).`);
  await show(i,panelView(i.guild,s,`✅ ${r.questions.length} question(s) enregistrée(s). Elles s’appliquent aux prochaines candidatures.`));return true;
 }
 if(kind==='limsubmit'){
  const r=parseLimits({cooldown:f('cooldown'),minDays:f('minDays')});
  if(r.error){await show(i,panelView(i.guild,s,`⛔ ${r.error} Rien n’a changé.`));return true;}
  a.cooldownDays=r.cooldownDays;a.minDays=r.minDays;save();
  await show(i,panelView(i.guild,s,'✅ Délais enregistrés.'));return true;
 }
 if(kind==='ch'){
  const cid=i.values?.[0];const c=await getChannel(i.guild,cid);const can=botCan(c,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible d’utiliser <#${cid}> : ${can.error}.`));return true;}
  a.channel=cid;delete a.lastError;save();
  await logTo(i.guild,s,`📋 ${i.user} a choisi <#${cid}> pour recevoir les candidatures.`);
  const pub=c.permissionsFor&&i.guild?.roles?.everyone?c.permissionsFor(i.guild.roles.everyone)?.has?.(P.ViewChannel):false;
  await show(i,panelView(i.guild,s,`✅ Les candidatures arriveront dans <#${cid}>.${pub?' ⚠️ Ce salon est visible par tout le monde : les réponses des candidats seraient publiques. Choisis plutôt un salon du staff.':''}${a.enabled?'':' Clique sur **Activer** quand tout est prêt.'}`));return true;
 }
 if(kind==='role'){
  const rid=i.values?.[0]||null;
  if(!rid){a.role=null;save();await show(i,panelView(i.guild,s,'✅ Aucun rôle ne sera donné : le candidat accepté sera seulement prévenu.'));return true;}
  const role=await getRole(i.guild,rid);const why=roleProblem(role,i.guild,i.member);
  if(why){await show(i,panelView(i.guild,s,`⛔ Impossible d’utiliser <@&${rid}> : ${why}.`));return true;}
  a.role=rid;save();
  await logTo(i.guild,s,`📋 ${i.user} a choisi <@&${rid}> comme rôle donné aux candidatures acceptées.`);
  await show(i,panelView(i.guild,s,`✅ Rôle donné aux candidatures acceptées : <@&${rid}>.`));return true;
 }
 if(kind==='toggle'){
  if(!a.enabled&&!a.channel){await show(i,panelView(i.guild,s,'⛔ Choisis d’abord le salon du staff qui reçoit les candidatures (premier menu).'));return true;}
  a.enabled=!a.enabled;save();
  await logTo(i.guild,s,`📋 ${i.user} a ${a.enabled?'activé':'désactivé'} les candidatures.`);
  await show(i,panelView(i.guild,s,a.enabled?'▶️ Candidatures actives. Publie le bouton **Postuler** dans le salon de ton choix.':'⏸️ Candidatures désactivées. Les candidatures en attente restent visibles par le staff.'));return true;
 }
 if(kind==='state'){
  a.open=!a.open;save();
  await logTo(i.guild,s,`📋 ${i.user} a ${a.open?'ouvert':'fermé'} les candidatures.`);
  await show(i,panelView(i.guild,s,a.open?'🔓 Candidatures ouvertes.':'🔒 Candidatures fermées : le bouton Postuler affiche « fermées » jusqu’à réouverture.'));return true;
 }
 if(kind==='post'){
  if(!a.channel){await show(i,panelView(i.guild,s,'⛔ Choisis d’abord le salon du staff qui reçoit les candidatures.'));return true;}
  const target=i.channel;const can=botCan(target,i.guild);
  if(!can.ok){await show(i,panelView(i.guild,s,`⛔ Impossible de publier ici : ${can.error}.`));return true;}
  try{await target.send(publicView(a,i.guild?.name||''));}
  catch(e){await show(i,panelView(i.guild,s,`⛔ Publication impossible : ${String(e?.message||e).slice(0,150)}.`));return true;}
  await logTo(i.guild,s,`📋 ${i.user} a publié le bouton des candidatures dans <#${target.id}>.`);
  await show(i,panelView(i.guild,s,`✅ Bouton **Postuler** publié dans <#${target.id}>.${a.enabled?'':' ⚠️ Les candidatures sont désactivées : clique sur **Activer**.'}`));return true;
 }
 await show(i,panelView(i.guild,s));return true;
}
