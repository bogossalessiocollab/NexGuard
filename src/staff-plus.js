import {SlashCommandBuilder,PermissionFlagsBits,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
const P=PermissionFlagsBits;
export const staffPlusJSON=[new SlashCommandBuilder().setName('staffplus').setDescription('Outils avancés de gestion du staff').setDefaultMemberPermissions(P.ManageGuild)
 .addSubcommand(s=>s.setName('tableau').setDescription('Résumé du serveur et de la modération'))
 .addSubcommand(s=>s.setName('effectifs').setDescription('Liste des membres de l’équipe').addRoleOption(o=>o.setName('role').setDescription('Rôle du staff').setRequired(true)))
 .addSubcommand(s=>s.setName('alerte').setDescription('Envoyer une alerte staff dans un salon').addChannelOption(o=>o.setName('salon').setDescription('Salon cible').setRequired(true)).addStringOption(o=>o.setName('message').setDescription('Texte de l’alerte').setRequired(true).setMaxLength(1500)))
 .addSubcommand(s=>s.setName('journal').setDescription('Dernières actions du module staff'))
 .addSubcommand(s=>s.setName('tickets').setDescription('Résumé des tickets actifs'))
 .addSubcommand(s=>s.setName('controle').setDescription('Vérifier les permissions essentielles du bot'))
 .addSubcommand(s=>s.setName('stats').setDescription('Statistiques de chaque membre du staff'))
 .addSubcommand(s=>s.setName('commandes').setDescription('Catalogue des commandes publiées et non publiées'))
 .toJSON()];
const safe=(i,content)=>i.reply({content:String(content).slice(0,1900),flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
export async function handleStaffPlus(i,catalog){
 if(!i.isChatInputCommand()||i.commandName!=='staffplus')return false;
 if(!i.memberPermissions?.has(P.ManageGuild)){await safe(i,'⛔ Permission Gérer le serveur requise.');return true;}
 const s=getGuild(i.guildId),sub=i.options.getSubcommand();
 if(sub==='commandes'){await i.reply({content:'Catalogue des commandes (publication prévue par la configuration locale).',files:[{attachment:Buffer.from(catalog,'utf8'),name:'commandes-nexguard.txt'}],flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});}
 else if(sub==='stats'){const rows=Object.entries(s.staffStats||{}).map(([id,v])=>[id,v,(v.claimed||0)+(v.closed||0)+(v.sanctions||0)]).sort((a,b)=>b[2]-a[2]).slice(0,20);await safe(i,`📊 **Statistiques du staff**\n${rows.map(([id,v],n)=>`${n+1}. <@${id}> — 🎫 ${v.claimed||0} pris · ✅ ${v.closed||0} fermés · 💬 ${v.replies||0} réponses · ⚖️ ${v.sanctions||0} sanctions${v.ratings?.length?` · ⭐ ${(v.ratings.reduce((x,y)=>x+y,0)/v.ratings.length).toFixed(1)}/5`:''}${v.firstResponses?.length?` · ⏱️ ${Math.round(v.firstResponses.reduce((x,y)=>x+y,0)/v.firstResponses.length)} min`:''}`).join('\n')||'Aucune donnée pour le moment (les stats démarrent avec la V21).'}`);}
 else if(sub==='tableau')await safe(i,`🛡️ **${i.guild.name}**\nMembres : ${i.guild.memberCount}\nTickets enregistrés : ${Object.keys(s.tickets||{}).length}\nAvertissements : ${Object.values(s.warnings||{}).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)}\nNotes staff : ${Object.values(s.staffSuite?.notes||{}).reduce((n,a)=>n+a.length,0)}\nLatence : ${i.client.ws.ping} ms`);
 else if(sub==='effectifs'){
  const role=i.options.getRole('role');const members=await i.guild.members.fetch().catch(()=>null);
  if(!members)await safe(i,'Impossible de récupérer les membres. Vérifie l’intent Guild Members.');
  else {const found=members.filter(m=>m.roles.cache.has(role.id));await safe(i,`👥 **${role.name}** — ${found.size} membre(s)\n${found.first(30).map(m=>`• ${m.user.username}`).join('\n')||'Aucun membre.'}`);}
 }else if(sub==='alerte'){
  const channel=i.options.getChannel('salon'),msg=i.options.getString('message');
  if(!channel?.isTextBased?.()||!channel.send)await safe(i,'Ce salon ne permet pas l’envoi de messages.');
  else {try{await channel.send({content:`📣 **Information du staff**\n${msg}`,allowedMentions:{parse:[]}});await safe(i,'✅ Alerte envoyée.');}catch{await safe(i,'⛔ Impossible d’envoyer le message : vérifie les permissions du salon.');}}
 }else if(sub==='journal')await safe(i,`📜 **Dernières actions staff**\n${(s.staffSuite?.history||[]).slice(-12).map(h=>`• ${h.action||'Action'} — ${h.reason||'Sans motif'}`).join('\n')||'Aucune action enregistrée.'}`);
 else if(sub==='tickets')await safe(i,`🎫 **Tickets enregistrés** : ${Object.keys(s.tickets||{}).length}\n${Object.entries(s.tickets||{}).slice(0,15).map(([id,t])=>`• <#${id}> — ${t.status||'ouvert'}`).join('\n')||'Aucun ticket.'}`);
 else if(sub==='controle'){
  const me=await i.guild.members.fetchMe().catch(()=>null);
  if(!me)await safe(i,'Impossible de vérifier les permissions du bot.');
  else await safe(i,`🔍 **Permissions NexGuard**\n${[['Voir les salons',P.ViewChannel],['Envoyer des messages',P.SendMessages],['Gérer les messages',P.ManageMessages],['Gérer les salons',P.ManageChannels],['Gérer les rôles',P.ManageRoles],['Modérer les membres',P.ModerateMembers]].map(([name,p])=>`${me.permissions.has(p)?'✅':'❌'} ${name}`).join('\n')}`);
 }
 return true;
}
