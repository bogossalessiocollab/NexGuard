import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import {getGuild,save} from './store.js';
const allowed=(i,p)=>i.memberPermissions?.has(p)&&i.appPermissions?.has(p);
const out=async(i,msg)=>i.reply({content:String(msg).slice(0,1900),flags:64,allowedMentions:{parse:[]}});
const canManage=(i,member)=>i.user.id===i.guild.ownerId || (member.id!==i.guild.ownerId && i.member.roles.highest.comparePositionTo(member.roles.highest)>0);
const safeRole=(i,role)=>role&&role.id!==i.guild.id&&!role.managed&&i.guild.members.me.roles.highest.comparePositionTo(role)>0&&(i.user.id===i.guild.ownerId||i.member.roles.highest.comparePositionTo(role)>0);
import {GROUPED} from './extra.js';
import {addCase} from './v21.js';
export async function handleExtra(i,client,log){const n=i.commandName==='outils'?i.options.getSubcommand():GROUPED[i.commandName]?GROUPED[i.commandName][i.options.getSubcommand()]:i.commandName,o=i.options,s=getGuild(i.guildId),g=i.guild,memberId=o.getUser('membre')?.id;
const user=async()=>memberId?g.members.fetch(memberId).catch(()=>null):null;
const need=async(p)=>{if(!allowed(i,p)){await out(i,'Permissions Discord insuffisantes pour toi ou pour NexGuard.');return false;}return true;};
switch(n){
case 'unban':{if(!await need(P.BanMembers))return;const id=o.getString('identifiant');if(!/^\d{17,20}$/.test(id))return out(i,'Identifiant invalide.');await g.bans.remove(id,`Par ${i.user.tag}`);addCase(g.id,{type:'unban',user:id,mod:i.user.id,reason:'Débannissement manuel'});await log(g,`Débannissement ${id} par ${i.user.tag}`);return out(i,'Utilisateur débanni.');}
case 'nick':{if(!await need(P.ManageNicknames))return;const m=await user();if(!m||!canManage(i,m)||!m.manageable)return out(i,'Hiérarchie ou membre invalide.');await m.setNickname(o.getString('surnom').slice(0,32));return out(i,'Surnom modifié.');}
case 'lock':case 'unlock':{if(!await need(P.ManageChannels))return;await i.channel.permissionOverwrites.edit(g.roles.everyone,{SendMessages:n==='lock'?false:null});return out(i,n==='lock'?'Salon verrouillé.':'Salon déverrouillé.');}
case 'slowmode':{if(!await need(P.ManageChannels))return;await i.channel.setRateLimitPerUser(o.getInteger('secondes'));return out(i,'Mode lent modifié.');}
case 'topic':{if(!await need(P.ManageChannels))return;if(!i.channel.setTopic)return out(i,'Ce salon ne possède pas de sujet.');await i.channel.setTopic(o.getString('texte'));return out(i,'Sujet modifié.');}
case 'renamechannel':{if(!await need(P.ManageChannels))return;await i.channel.setName(o.getString('nom'));return out(i,'Salon renommé.');}
case 'createchannel':{if(!await need(P.ManageChannels))return;const c=await g.channels.create({name:o.getString('nom'),type:ChannelType.GuildText});return out(i,`Salon créé : ${c}`);}
case 'deletechannel':{if(!await need(P.ManageChannels))return;await out(i,'Suppression du salon demandée.');return i.channel.delete(`Par ${i.user.tag}`);}
case 'addrole':case 'removerole':{if(!await need(P.ManageRoles))return;const m=await user(),r=o.getRole('role');if(!m||!canManage(i,m)||!safeRole(i,r))return out(i,'Hiérarchie des rôles : action interdite.');await (n==='addrole'?m.roles.add(r):m.roles.remove(r));return out(i,'Rôle mis à jour.');}
case 'createrole':{if(!await need(P.ManageRoles))return;const r=await g.roles.create({name:o.getString('nom'),reason:`Par ${i.user.tag}`});return out(i,`Rôle créé : ${r}`);}
case 'deleterole':{if(!await need(P.ManageRoles))return;const r=o.getRole('role');if(!safeRole(i,r))return out(i,'Suppression interdite par la hiérarchie.');await r.delete(`Par ${i.user.tag}`);return out(i,'Rôle supprimé.');}
case 'roleinfo':{const r=o.getRole('role');return out(i,`${r.name} • ID ${r.id} • ${r.members.size} membres`);}
case 'channelinfo':{const c=o.getChannel('salon')||i.channel;return out(i,`${c.name} • ID ${c.id} • Type ${c.type}`);}
case 'avatar':return out(i,(o.getUser('membre')||i.user).displayAvatarURL({size:1024}));
case 'uptime':return out(i,`En ligne depuis ${Math.floor(process.uptime()/60)} minutes.`);
case 'botinfo':return out(i,`NexGuard • discord.js • ${client.user.tag} • Gestion, sécurité, support et XP.`);
case 'say':{if(!await need(P.ManageMessages))return;const txt=o.getString('texte');await i.channel.send(txt.length>2000?{embeds:[{description:txt.slice(0,4096),color:0x2f7bff}],allowedMentions:{parse:[]}}:{content:txt,allowedMentions:{parse:[]}});return out(i,'Message envoyé.');}
case 'poll':{if(!await need(P.ManageGuild))return;const choices=o.getString('choix').split('|').map(x=>x.trim()).filter(Boolean).slice(0,10);if(choices.length<2)return out(i,'Donne au moins deux choix séparés par |.');const emojis=['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];const m=await i.channel.send({content:`📊 **${o.getString('question')}**\n${choices.map((x,k)=>`${emojis[k]} ${x}`).join('\n')}`,allowedMentions:{parse:[]}});for(let k=0;k<choices.length;k++)await m.react(emojis[k]);return out(i,'Sondage publié.');}
case 'remind':{const minutes=o.getInteger('minutes'),text=o.getString('texte');const due=Date.now()+minutes*60000;(s.reminders??=[]).push({user:i.user.id,channel:i.channelId,text,due});save();return out(i,`Rappel enregistré dans ${minutes} minute(s).`);}
case 'purgewarnings':{if(!await need(P.ModerateMembers))return;delete s.warnings[memberId];save();return out(i,'Avertissements effacés.');}
case 'xpadd':case 'xpremove':case 'xpreset':{if(!i.memberPermissions.has(P.ManageGuild))return out(i,'Accès refusé.');const v=o.getInteger('quantite')||0;s.xp[memberId]=n==='xpreset'?0:Math.max(0,(s.xp[memberId]||0)+(n==='xpadd'?v:-v));save();return out(i,`XP mis à jour : ${s.xp[memberId]}.`);}
case 'ticketadd':case 'ticketremove':{if(!await need(P.ManageChannels))return;if(!s.tickets[i.channelId])return out(i,'Pas un ticket.');await i.channel.permissionOverwrites.edit(memberId,{ViewChannel:n==='ticketadd'?true:null,SendMessages:n==='ticketadd'?true:null});return out(i,'Accès au ticket modifié.');}
case 'ticketclaim':{const t=s.tickets[i.channelId];if(!t)return out(i,'Pas un ticket.');const staff=s.config.staffRole;if(!i.memberPermissions.has(P.ManageChannels)&&!(staff&&i.member.roles.cache.has(staff)))return out(i,'Réservé au staff.');t.claimed=i.user.id;save();return out(i,`Ticket pris en charge par ${i.user}.`);}
case 'ticketrename':{const t=s.tickets[i.channelId];if(!t)return out(i,'Pas un ticket.');const staff=s.config.staffRole;if(!i.memberPermissions.has(P.ManageChannels)&&!(staff&&i.member.roles.cache.has(staff)))return out(i,'Réservé au staff.');if(!await need(P.ManageChannels))return;await i.channel.setName(o.getString('nom'));return out(i,'Ticket renommé.');}
case 'ticketlist':{if(!i.memberPermissions.has(P.ManageChannels))return out(i,'Accès refusé.');return out(i,Object.entries(s.tickets).slice(0,40).map(([id,t])=>`<#${id}> • <@${t.owner}>`).join('\n')||'Aucun ticket.');}
case 'stafflist':return out(i,s.config.staffRole?`Rôle support : <@&${s.config.staffRole}>`:'Aucun rôle support configuré.');
case 'configview':{if(!i.memberPermissions.has(P.ManageGuild))return out(i,'Accès refusé.');return out(i,JSON.stringify(s.config,null,2));}
case 'setprefix':{if(!i.memberPermissions.has(P.ManageGuild))return out(i,'Accès refusé.');s.config.label=o.getString('texte').slice(0,32);save();return out(i,'Étiquette enregistrée.');}
case 'servericon':return out(i,g.iconURL({size:1024})||'Aucune icône.');
case 'membercount':return out(i,`${g.memberCount} membres.`);
case 'random':return out(i,`🎲 ${1+Math.floor(Math.random()*o.getInteger('maximum'))}`);
case 'coinflip':return out(i,Math.random()<.5?'Pile':'Face');
case 'choose':{const a=o.getString('options').split('|').map(x=>x.trim()).filter(Boolean);return out(i,a.length?a[Math.floor(Math.random()*a.length)]:'Aucune option.');}
case 'eightball':return out(i,['Oui','Non','Peut-être','Pas pour le moment','Probablement'][Math.floor(Math.random()*5)]);
case 'timestamp':return out(i,new Date().toISOString());
case 'rules':return out(i,s.config.rules||'Règles non configurées.');
case 'setrules':{if(!i.memberPermissions.has(P.ManageGuild))return out(i,'Accès refusé.');s.config.rules=o.getString('texte').slice(0,1800);save();return out(i,'Règles enregistrées.');}
case 'setwelcome':case 'setgoodbye':{if(!i.memberPermissions.has(P.ManageGuild))return out(i,'Accès refusé.');s.config[n==='setwelcome'?'welcomeText':'goodbyeText']=o.getString('texte');save();return out(i,'Message personnalisé enregistré.');}
case 'ticketstats':if(!i.memberPermissions?.has(P.ManageChannels))return out(i,'Accès refusé.');return out(i,`${Object.keys(s.tickets).length} tickets ouverts.`);
case 'warnstats':if(!i.memberPermissions?.has(P.ModerateMembers))return out(i,'Accès refusé.');return out(i,`${Object.values(s.warnings).reduce((a,b)=>a+b.length,0)} avertissements enregistrés.`);
case 'health':return out(i,`NexGuard en ligne • Latence ${client.ws.ping} ms • Mémoire ${Math.round(process.memoryUsage().rss/1024/1024)} Mo.`);
default:return false;
}}
