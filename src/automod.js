import {SlashCommandBuilder,PermissionFlagsBits,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {onWarning} from './auto-sanctions.js';
const ep={flags:MessageFlags.Ephemeral};
export const automodJSON=[new SlashCommandBuilder().setName('automod').setDescription('Configurer la modération automatique NexGuard').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
.addSubcommand(s=>s.setName('activer').setDescription('Activer les filtres de liens et insultes'))
.addSubcommand(s=>s.setName('desactiver').setDescription('Désactiver les filtres'))
.addSubcommand(s=>s.setName('statut').setDescription('Afficher la configuration'))
.addSubcommand(s=>s.setName('staff').setDescription('Exempter un rôle du filtre').addRoleOption(o=>o.setName('role').setDescription('Rôle du staff').setRequired(true)))
.addSubcommand(s=>s.setName('mot').setDescription('Ajouter un terme interdit').addStringOption(o=>o.setName('terme').setDescription('Mot exact, sans espace').setRequired(true).setMaxLength(40)))
.addSubcommand(s=>s.setName('retirermot').setDescription('Retirer un terme interdit').addStringOption(o=>o.setName('terme').setDescription('Mot exact').setRequired(true)))
.toJSON()];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const urls=/(?:https?:\/\/|www\.|discord\.gg\/|discord(?:app)?\.com\/invite\/|\b[a-z0-9-]+\.(?:com|net|org|gg|fr|be|io|dev|app)\b)/i;
function isStaff(m,c){return m.guild.ownerId===m.author.id||m.member?.permissions.has(PermissionFlagsBits.ManageMessages)||m.member?.permissions.has(PermissionFlagsBits.Administrator)||Boolean(c.staffRole&&m.member?.roles.cache.has(c.staffRole))||Boolean(c.autoModStaffRole&&m.member?.roles.cache.has(c.autoModStaffRole));}
export function assessMessage(m,c,tickets){if(!c.autoModEnabled||m.author.bot||isStaff(m,c))return null;
 const t=tickets?.[m.channelId];const partnership=t?.category==='partenariat'&&t?.status!=='closed';
 const content=norm(m.content);const banned=(c.autoModWords||[]).filter(w=>w&&new RegExp('(^|[^\\p{L}\\p{N}])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^\\p{L}\\p{N}])','iu').test(content));
 if(banned.length)return {type:'language',reason:'Langage interdit'};
 if(!partnership&&urls.test(content))return {type:'link',reason:'Lien non autorisé'};
 return null;
}
export async function moderateMessage(m){if(!m.guild||m.author.bot||!m.member)return false;const s=getGuild(m.guild.id),v=assessMessage(m,s.config,s.tickets);if(!v)return false;
 try{await m.delete();}catch(e){console.warn('AutoMod suppression impossible:',e.message);return false;}
 s.warnings??={};s.warnings[m.author.id]??=[];s.warnings[m.author.id].push({reason:'AutoMod : '+v.reason,date:Date.now(),moderator:'NexGuard'});save();
 await m.author.send(`🛡️ NexGuard : avertissement sur **${m.guild.name}**. Motif : ${v.reason}. Contacte le staff de ce serveur si tu souhaites contester.`).catch(()=>{});
 const id=s.config.logs;if(id){const c=await m.guild.channels.fetch(id).catch(()=>null);await c?.send?.({content:`🛡️ AutoMod : avertissement de <@${m.author.id}> — ${v.reason} dans <#${m.channelId}>.`,allowedMentions:{parse:[]}}).catch(()=>{});}
 await onWarning(m.guild,m.author.id).catch(e=>console.error('Sanction auto:',e.message));return true;
}
export async function handleAutomod(i){if(!i.isChatInputCommand()||i.commandName!=='automod')return false;
 if(!i.inGuild()||!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'Permissions insuffisantes.',...ep});return true;}
 const s=getGuild(i.guildId),c=s.config,sub=i.options.getSubcommand();c.autoModWords??=[];
 let response='';
 if(sub==='activer'){c.autoModEnabled=true;response='🛡️ AutoMod activé : liens réservés au staff (sauf tickets partenariat) et mots interdits configurés. Ajoute des mots avec `/automod mot`.';}
 else if(sub==='desactiver'){c.autoModEnabled=false;response='AutoMod désactivé.';}
 else if(sub==='staff'){c.autoModStaffRole=i.options.getRole('role').id;response='Rôle staff exempté enregistré.';}
 else if(sub==='mot'){const w=norm(i.options.getString('terme')).trim();if(!/^[\p{L}\p{N}-]{2,40}$/u.test(w))response='Choisis un mot de 2 à 40 caractères, sans espaces ni symboles.';else {if(!c.autoModWords.includes(w))c.autoModWords.push(w);response='Mot interdit ajouté.';}}
 else if(sub==='retirermot'){const w=norm(i.options.getString('terme')).trim();c.autoModWords=c.autoModWords.filter(x=>x!==w);response='Mot retiré.';}
 else response=`AutoMod : **${c.autoModEnabled?'activé':'désactivé'}**\nRôle exempté : ${c.autoModStaffRole?`<@&${c.autoModStaffRole}>`:'rôle staff des tickets + permissions de modération'}\nMots interdits : ${c.autoModWords.length}\nLiens autorisés dans les tickets partenariat ouverts.`;
 save();await i.reply({content:response,...ep,allowedMentions:{parse:[]}});return true;
}
