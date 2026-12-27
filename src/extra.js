import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
const P=PermissionFlagsBits;
const user=o=>o.addUserOption(x=>x.setName('membre').setDescription('Membre concerné').setRequired(true));
const str=(o,name,desc,req=true)=>o.addStringOption(x=>x.setName(name).setDescription(desc).setRequired(req));
const num=(o,name,desc,min=1,max=100)=>o.addIntegerOption(x=>x.setName(name).setDescription(desc).setMinValue(min).setMaxValue(max).setRequired(true));
const cmd=(name,desc,perm,fn)=>{let c=new SlashCommandBuilder().setName(name).setDescription(desc);if(perm)c.setDefaultMemberPermissions(perm);return fn?fn(c):c;};
export const extraDefinitions=[
cmd('unban','Débannir un utilisateur',P.BanMembers,c=>str(c,'identifiant','Identifiant Discord')),
cmd('nick','Changer le surnom d’un membre',P.ManageNicknames,c=>str(user(c),'surnom','Nouveau surnom')),
cmd('salon','Gérer le salon : verrouiller, mode lent, sujet, renommer, créer, supprimer, infos',P.ManageChannels,c=>c
 .addSubcommand(x=>x.setName('verrouiller').setDescription('Verrouiller le salon actuel'))
 .addSubcommand(x=>x.setName('deverrouiller').setDescription('Déverrouiller le salon actuel'))
 .addSubcommand(x=>num(x.setName('modelent').setDescription('Définir le mode lent'),'secondes','Secondes (0 désactive)',0,21600))
 .addSubcommand(x=>str(x.setName('sujet').setDescription('Modifier le sujet du salon'),'texte','Nouveau sujet'))
 .addSubcommand(x=>str(x.setName('renommer').setDescription('Renommer le salon actuel'),'nom','Nouveau nom'))
 .addSubcommand(x=>str(x.setName('creer').setDescription('Créer un salon texte'),'nom','Nom du salon'))
 .addSubcommand(x=>x.setName('supprimer').setDescription('Supprimer le salon actuel'))
 .addSubcommand(x=>x.setName('info').setDescription('Informations sur un salon').addChannelOption(y=>y.setName('salon').setDescription('Salon')))),
cmd('role','Gérer les rôles : ajouter, retirer, temporaire, créer, supprimer, infos',P.ManageRoles,c=>c
 .addSubcommand(x=>user(x.setName('ajouter').setDescription('Ajouter un rôle à un membre')).addRoleOption(y=>y.setName('role').setDescription('Rôle').setRequired(true)))
 .addSubcommand(x=>user(x.setName('retirer').setDescription('Retirer un rôle à un membre')).addRoleOption(y=>y.setName('role').setDescription('Rôle').setRequired(true)))
 .addSubcommand(x=>str(x.setName('creer').setDescription('Créer un rôle'),'nom','Nom du rôle'))
 .addSubcommand(x=>x.setName('supprimer').setDescription('Supprimer un rôle').addRoleOption(y=>y.setName('role').setDescription('Rôle').setRequired(true)))
 .addSubcommand(x=>x.setName('info').setDescription('Informations sur un rôle').addRoleOption(y=>y.setName('role').setDescription('Rôle').setRequired(true)))
 .addSubcommand(x=>user(x.setName('temporaire').setDescription('Donner un rôle pour une durée : NexGuard le retire tout seul à la fin')).addRoleOption(y=>y.setName('role').setDescription('Rôle à donner').setRequired(true)).addStringOption(y=>y.setName('duree').setDescription('Durée : 30min, 2h, 7j, 1j12h, 1mois… (+3j pour prolonger)').setRequired(true).setMaxLength(30)).addStringOption(y=>y.setName('raison').setDescription('Raison (journaux et message au membre)').setMaxLength(200)).addBooleanOption(y=>y.setName('prevenir').setDescription('Prévenir le membre en privé (oui par défaut)')))
 .addSubcommand(x=>x.setName('temporaires').setDescription('Liste des rôles temporaires en cours (retrait anticipé possible)'))),
cmd('avatar','Afficher le lien de l’avatar',null,c=>c.addUserOption(x=>x.setName('membre').setDescription('Membre'))),
cmd('uptime','Durée de fonctionnement'),cmd('botinfo','Informations sur NexGuard'),
cmd('say','Faire parler le bot',P.ManageMessages,c=>str(c,'texte','Message à envoyer')),
cmd('poll','Créer un sondage',P.ManageGuild,c=>str(str(c,'question','Question'),'choix','Choix séparés par |')),
cmd('remind','Créer un rappel personnel',null,c=>str(num(c,'minutes','Dans combien de minutes',1,1440),'texte','Message du rappel')),
cmd('purgewarnings','Effacer les avertissements',P.ModerateMembers,user),
cmd('xpadd','Ajouter de l’XP',P.ManageGuild,c=>num(user(c),'quantite','XP à ajouter',1,10000)),
cmd('xpremove','Retirer de l’XP',P.ManageGuild,c=>num(user(c),'quantite','XP à retirer',1,10000)),
cmd('xpreset','Réinitialiser l’XP',P.ManageGuild,user),
cmd('ticketadd','Ajouter un membre au ticket',P.ManageChannels,user),
cmd('ticketremove','Retirer un membre du ticket',P.ManageChannels,user),
cmd('ticketclaim','Prendre en charge le ticket'),
cmd('ticketrename','Renommer le ticket',null,c=>str(c,'nom','Nom du ticket')),
cmd('ticketlist','Afficher les tickets actifs',P.ManageChannels),
cmd('stafflist','Afficher le rôle du staff'),
cmd('configview','Voir les réglages NexGuard',P.ManageGuild),
cmd('setprefix','Définir une étiquette de serveur',P.ManageGuild,c=>str(c,'texte','Étiquette (max 32 caractères)')),
cmd('servericon','Lien de l’icône du serveur'),
cmd('membercount','Nombre de membres'),
cmd('outils','Outils : hasard, règles, messages, statistiques et état du bot',null,c=>c
 .addSubcommand(x=>x.setName('random').setDescription('Nombre aléatoire').addIntegerOption(y=>y.setName('maximum').setDescription('Maximum').setMinValue(2).setMaxValue(1000000).setRequired(true)))
 .addSubcommand(x=>x.setName('coinflip').setDescription('Pile ou face'))
 .addSubcommand(x=>x.setName('choose').setDescription('Choisir une option').addStringOption(y=>y.setName('options').setDescription('Options séparées par |').setRequired(true)))
 .addSubcommand(x=>x.setName('eightball').setDescription('Réponse ludique').addStringOption(y=>y.setName('question').setDescription('Ta question').setRequired(true)))
 .addSubcommand(x=>x.setName('timestamp').setDescription('Afficher la date et l’heure UTC'))
 .addSubcommand(x=>x.setName('rules').setDescription('Afficher les règles du serveur'))
 .addSubcommand(x=>x.setName('setrules').setDescription('Définir les règles (Gérer le serveur)').addStringOption(y=>y.setName('texte').setDescription('Règles (max 1800 caractères)').setRequired(true)))
 .addSubcommand(x=>x.setName('setwelcome').setDescription('Message de bienvenue (Gérer le serveur)').addStringOption(y=>y.setName('texte').setDescription('Texte avec {user} et {server}').setRequired(true)))
 .addSubcommand(x=>x.setName('setgoodbye').setDescription('Message de départ (Gérer le serveur)').addStringOption(y=>y.setName('texte').setDescription('Texte avec {user} et {server}').setRequired(true)))
 .addSubcommand(x=>x.setName('ticketstats').setDescription('Statistiques des tickets (Gérer les salons)'))
 .addSubcommand(x=>x.setName('warnstats').setDescription('Statistiques des avertissements (Modérer les membres)'))
 .addSubcommand(x=>x.setName('health').setDescription('État du bot')))
];
// V20.1 : les 12 anciennes commandes au-delà de la limite Discord (100) sont regroupées dans /outils.
// V21 : /salon et /role regroupent 13 anciennes commandes pour libérer de la place sous la limite Discord.
export const GROUPED={salon:{verrouiller:'lock',deverrouiller:'unlock',modelent:'slowmode',sujet:'topic',renommer:'renamechannel',creer:'createchannel',supprimer:'deletechannel',info:'channelinfo'},role:{ajouter:'addrole',retirer:'removerole',creer:'createrole',supprimer:'deleterole',info:'roleinfo',temporaire:'temprole',temporaires:'temproles'}};
export const OUTILS_SUBCOMMANDS=['random','coinflip','choose','eightball','timestamp','rules','setrules','setwelcome','setgoodbye','ticketstats','warnstats','health'];
export const extraJSON=extraDefinitions.map(x=>x.toJSON());
