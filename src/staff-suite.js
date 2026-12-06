import {SlashCommandBuilder,PermissionFlagsBits,ChannelType} from 'discord.js';
import {getGuild,save} from './store.js';
const P=PermissionFlagsBits;
const staff=(name,description,permission=P.ManageMessages)=>new SlashCommandBuilder().setName(name).setDescription(description).setDefaultMemberPermissions(permission);
const user=o=>o.addUserOption(x=>x.setName('membre').setDescription('Membre concerné').setRequired(true));
const reason=o=>o.addStringOption(x=>x.setName('raison').setDescription('Motif').setRequired(true).setMaxLength(400));
export const staffJSON=[
 staff('staffpanel','Tableau de bord du personnel',P.ManageGuild),
 staff('staffnote','Notes internes sur un membre').addSubcommand(s=>reason(user(s.setName('ajouter').setDescription('Ajouter une note')))).addSubcommand(s=>user(s.setName('voir').setDescription('Consulter les notes'))).addSubcommand(s=>user(s.setName('effacer').setDescription('Effacer les notes'))),
 staff('staffhistorique','Historique de modération').addSubcommand(s=>user(s.setName('voir').setDescription('Afficher les sanctions'))).addSubcommand(s=>user(s.setName('effacer').setDescription('Effacer les sanctions'))),
 staff('staffrapport','Rapport de modération',P.ManageGuild),
 staff('staffsalon','Verrouiller ou déverrouiller un salon').addSubcommand(s=>s.setName('verrouiller').setDescription('Bloquer les messages publics').addChannelOption(o=>o.setName('salon').setDescription('Salon texte').addChannelTypes(ChannelType.GuildText).setRequired(true))).addSubcommand(s=>s.setName('deverrouiller').setDescription('Restaurer les permissions précédentes').addChannelOption(o=>o.setName('salon').setDescription('Salon texte').addChannelTypes(ChannelType.GuildText).setRequired(true))),
 staff('stafflent','Configurer le mode lent').addChannelOption(o=>o.setName('salon').setDescription('Salon texte').addChannelTypes(ChannelType.GuildText).setRequired(true)).addIntegerOption(o=>o.setName('secondes').setDescription('0 pour désactiver, max 21600').setRequired(true).setMinValue(0).setMaxValue(21600)),
 staff('staffsignalement','Signaler un membre au staff').addSubcommand(s=>reason(user(s.setName('envoyer').setDescription('Envoyer un signalement')))).addSubcommand(s=>s.setName('liste').setDescription('Voir les signalements')),
 staff('staffpurge','Supprimer des messages récents avec confirmation').addIntegerOption(o=>o.setName('nombre').setDescription('2 à 100').setRequired(true).setMinValue(2).setMaxValue(100)).addStringOption(o=>o.setName('confirmation').setDescription('Écrire CONFIRMER').setRequired(true)),
].map(c=>c.toJSON());
function data(g){const s=getGuild(g);s.staffSuite??={notes:{},history:[],reports:[],locks:{}};return s.staffSuite;}
const respond=(i,msg)=>i.reply({content:String(msg).slice(0,1900),flags:64,allowedMentions:{parse:[]}});
export async function handleStaff(i){
 if(!i.isChatInputCommand()||!staffJSON.some(c=>c.name===i.commandName))return false;
 const d=data(i.guildId),c=i.commandName,o=i.options;
 const manageGuild=i.memberPermissions?.has(P.ManageGuild);
 if(!i.memberPermissions?.has(P.ManageMessages)) {await respond(i,'⛔ Permission Gérer les messages requise.');return true;}
 if(['staffpanel','staffrapport'].includes(c)&&!manageGuild){await respond(i,'⛔ Permission Gérer le serveur requise.');return true;}
 if(c==='staffpanel')await respond(i,`🛡️ **Centre du staff — ${i.guild.name}**\n📋 Notes : ${Object.values(d.notes).reduce((n,a)=>n+a.length,0)}\n🚨 Signalements : ${d.reports.length}\n🔒 Salons verrouillés : ${Object.keys(d.locks).length}\n📜 Actions enregistrées : ${d.history.length}\nCommandes : /staffnote, /staffhistorique, /staffrapport, /staffsalon, /stafflent, /staffsignalement, /staffpurge.`);
 else if(c==='staffnote'){
  const sub=o.getSubcommand(),id=o.getUser('membre').id;
  if(sub==='ajouter'){(d.notes[id]??=[]).push({by:i.user.id,at:Date.now(),reason:o.getString('raison')});d.notes[id]=d.notes[id].slice(-30);save();await respond(i,'✅ Note interne enregistrée.');}
  else if(sub==='effacer'){if(!manageGuild)await respond(i,'⛔ Gérer le serveur requis pour effacer.');else{delete d.notes[id];save();await respond(i,'✅ Notes effacées.');}}
  else await respond(i,`📋 Notes de <@${id}> :\n${(d.notes[id]||[]).slice(-12).map(n=>`• ${new Date(n.at).toLocaleDateString('fr-FR')} — ${n.reason}`).join('\n')||'Aucune note.'}`);
 }else if(c==='staffhistorique'){
  const sub=o.getSubcommand(),id=o.getUser('membre').id;
  if(sub==='effacer'){if(!manageGuild)await respond(i,'⛔ Gérer le serveur requis.');else{d.history=d.history.filter(h=>h.target!==id);save();await respond(i,'Historique effacé.');}}
  else await respond(i,`📜 Historique :\n${d.history.filter(h=>h.target===id).slice(-12).map(h=>`• ${h.action} — ${h.reason||'sans motif'}`).join('\n')||'Aucune action enregistrée par le module staff.'}`);
 }else if(c==='staffrapport')await respond(i,`📊 **Rapport staff**\nSignalements : ${d.reports.length}\nNotes : ${Object.values(d.notes).reduce((n,a)=>n+a.length,0)}\nActions : ${d.history.length}\nSalons verrouillés : ${Object.keys(d.locks).length}`);
 else if(c==='staffsalon'){
  if(!i.memberPermissions.has(P.ManageChannels)||!i.appPermissions?.has(P.ManageChannels)){await respond(i,'⛔ Permission Gérer les salons requise pour toi et le bot.');return true;}
  const ch=o.getChannel('salon'),sub=o.getSubcommand();
  if(sub==='verrouiller'){
   if(Object.hasOwn(d.locks,ch.id)){await respond(i,'Salon déjà verrouillé par NexGuard.');return true;}
   const previous=ch.permissionOverwrites.cache.get(i.guild.roles.everyone.id)?.allow.has(P.SendMessages)??null;
   const denied=ch.permissionOverwrites.cache.get(i.guild.roles.everyone.id)?.deny.has(P.SendMessages)??false;
   d.locks[ch.id]={previous:denied?false:previous};save();
   try{await ch.permissionOverwrites.edit(i.guild.roles.everyone,{SendMessages:false},{reason:`Verrouillage par ${i.user.tag}`});await respond(i,'🔒 Salon verrouillé.');}catch(e){delete d.locks[ch.id];save();await respond(i,'Impossible de verrouiller : '+e.message);}
  }else{
   if(!Object.hasOwn(d.locks,ch.id)){await respond(i,'Ce salon n’a pas été verrouillé par NexGuard.');return true;}
   try{await ch.permissionOverwrites.edit(i.guild.roles.everyone,{SendMessages:d.locks[ch.id].previous},{reason:`Déverrouillage par ${i.user.tag}`});delete d.locks[ch.id];save();await respond(i,'🔓 Permission précédente restaurée.');}catch(e){await respond(i,'Impossible de déverrouiller : '+e.message);}
  }
 }else if(c==='stafflent'){
  if(!i.memberPermissions.has(P.ManageChannels)||!i.appPermissions?.has(P.ManageChannels)){await respond(i,'⛔ Gérer les salons requis pour toi et le bot.');return true;}
  await o.getChannel('salon').setRateLimitPerUser(o.getInteger('secondes'),`Mode lent par ${i.user.tag}`);await respond(i,'✅ Mode lent modifié.');
 }else if(c==='staffsignalement'){
  if(o.getSubcommand()==='envoyer'){d.reports.push({target:o.getUser('membre').id,by:i.user.id,reason:o.getString('raison'),at:Date.now()});d.reports=d.reports.slice(-200);save();await respond(i,'✅ Signalement interne enregistré.');}
  else await respond(i,`🚨 Signalements récents :\n${d.reports.slice(-12).map(r=>`• <@${r.target}> — ${r.reason}`).join('\n')||'Aucun.'}`);
 }else if(c==='staffpurge'){
  if(o.getString('confirmation')!=='CONFIRMER'){await respond(i,'⛔ Écris exactement CONFIRMER pour supprimer les messages.');return true;}
  if(!i.appPermissions?.has(P.ManageMessages)){await respond(i,'Le bot doit avoir Gérer les messages.');return true;}
  const removed=await i.channel.bulkDelete(o.getInteger('nombre'),true);d.history.push({action:'purge',target:i.user.id,reason:`${removed.size} messages`,at:Date.now()});d.history=d.history.slice(-500);save();await respond(i,`🧹 ${removed.size} messages récents supprimés. Les messages de plus de 14 jours sont exclus.`);
 }
 return true;
}
