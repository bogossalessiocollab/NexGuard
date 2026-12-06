import {autoRolePanel} from './reaction-roles.js';
import {SlashCommandBuilder,PermissionFlagsBits,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import {getGuild,save} from './store.js';
const drafts=new Map();
const E=MessageFlags.Ephemeral;
const normalize=s=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const slug=s=>normalize(s).replace(/[^a-z0-9 _-]/g,'').trim().replace(/[ _]+/g,'-').replace(/-+/g,'-').slice(0,75);
const roleKey=s=>normalize(s).trim();
const permissions={ManageMessages:PermissionFlagsBits.ManageMessages,ModerateMembers:PermissionFlagsBits.ModerateMembers,ManageThreads:PermissionFlagsBits.ManageThreads,ViewAuditLog:PermissionFlagsBits.ViewAuditLog,ManageNicknames:PermissionFlagsBits.ManageNicknames,ManageWebhooks:PermissionFlagsBits.ManageWebhooks,ManageEvents:PermissionFlagsBits.ManageEvents,ManageExpressions:PermissionFlagsBits.ManageGuildExpressions,MoveMembers:PermissionFlagsBits.MoveMembers,MuteMembers:PermissionFlagsBits.MuteMembers,DeafenMembers:PermissionFlagsBits.DeafenMembers,PrioritySpeaker:PermissionFlagsBits.PrioritySpeaker,CreatePublicThreads:PermissionFlagsBits.CreatePublicThreads,CreatePrivateThreads:PermissionFlagsBits.CreatePrivateThreads,SendMessagesInThreads:PermissionFlagsBits.SendMessagesInThreads,ManageGuildExpressions:PermissionFlagsBits.ManageGuildExpressions};
const noMentions={parse:[]};
export const serverGeneratorJSON=[
 new SlashCommandBuilder().setName('generermonserveur').setDescription('Créer un serveur adapté à 320+ formulations, sans API').addStringOption(o=>o.setName('prompt').setDescription('Décrivez les salons, rôles, permissions et fonctionnalités voulus').setRequired(true).setMinLength(10).setMaxLength(2000)),
 new SlashCommandBuilder().setName('codeserveur').setDescription('Installer la structure officielle NexGuard avec un code dédié').addStringOption(o=>o.setName('code').setDescription('Code de structure du support NexGuard').setRequired(true)),
 new SlashCommandBuilder().setName('prompts').setDescription('Publier le catalogue interactif des 320 exemples').addSubcommand(c=>c.setName('panel').setDescription('Publier le panel des exemples').addChannelOption(o=>o.setName('salon').setDescription('Salon où publier le panel').addChannelTypes(ChannelType.GuildText).setRequired(true))),
 new SlashCommandBuilder().setName('reglement').setDescription('Configurer le règlement publié par NexGuard').addSubcommand(s=>s.setName('modifier').setDescription('Modifier le règlement du serveur').addStringOption(o=>o.setName('texte').setDescription('Nouveau règlement (max 1900 caractères)').setRequired(true).setMaxLength(1900))),
 new SlashCommandBuilder().setName('suggestions').setDescription('Installer le panel de suggestions dans un salon').addSubcommand(s=>s.setName('panel').setDescription('Publier un panel de suggestions').addChannelOption(o=>o.setName('salon').setDescription('Salon cible').addChannelTypes(ChannelType.GuildText).setRequired(true)))
].map(c=>c.toJSON());

// 20 domaines x 16 formulations = 320 exemples pris en charge, sans API externe.
const DOMAIN_LIBRARY=[
 ['publicite','pub|publicit|promotion|promouvoir|annonce publicitaire|advertis|partage de serveur|autopromo|auto promo|serveur de pub',[
 ['📢 PUBLICITÉS',['publicites','publicite-discord','publicite-roblox','publicite-youtube','publicite-tiktok','publicite-twitch','publicite-sites','publicite-projets']],
 ['🤝 PARTENARIATS',['demandes-partenariats','partenaires-officiels','conditions-partenariats','recherche-partenaires']],
 ['🚀 VISIBILITÉ',['bump','boost','mise-en-avant','concours-pub']],
 ['💬 COMMUNAUTÉ',['general','presentations','questions','suggestions']],
 ['🔐 MODÉRATION',['staff-general','validation-pubs','signalements','logs']]]],
 ['gaming','gaming|jeux video|gamer|joueur|esport|e-sport',[['🎮 JEUX',['general-gaming','recherche-joueurs','clips','astuces','tournois','evenements','vocal-gaming']]]],
 ['roblox','roblox|blox|obby|tycoon',[['🕹️ ROBLOX',['discussion-roblox','creations','recherche-joueurs','codes','nouveautes','vocal-roblox']]]],
 ['minecraft','minecraft|survie minecraft|skyblock',[['⛏️ MINECRAFT',['discussion-minecraft','serveur-ip','constructions','entraide','evenements','vocal-minecraft']]]],
 ['fortnite','fortnite|battle royale|uefn',[['🏆 FORTNITE',['discussion-fortnite','recherche-equipe','creations-uefn','tournois','vocal-fortnite']]]],
 ['developpement','developp|programm|code|studio|script|logiciel',[['💻 DÉVELOPPEMENT',['projets','entraide-code','ressources','bugs','releases','vocal-dev']]]],
 ['art','artiste|dessin|illustration|graphisme|design',[['🎨 CRÉATION',['galerie','dessins','commandes','tutoriels','critiques-constructives']]]],
 ['musique','musique|chanson|artiste musical|concert',[['🎵 MUSIQUE',['discussions-musique','partages','productions','concerts','vocal-musique']]]],
 ['streaming','stream|twitch|live|youtubeur|createur de contenu',[['📺 CRÉATEURS',['annonces-lives','chaines','clips','collaborations','conseils']]]],
 ['etudes','etude|ecole|universite|devoir|revision|cours',[['📚 ÉTUDES',['entraide','devoirs','ressources','revision','vocal-travail']]]],
 ['entreprise','entreprise|business|societe|startup|professionnel',[['🏢 ENTREPRISE',['actualites','projets','recrutement','collaborations','reunions']]]],
 ['support','support|ticket|assistance|sav|aide client',[['🎫 ASSISTANCE',['support','faq','questions','signalements','suivi-demandes']]]],
 ['roleplay','roleplay|rp|role play|ville rp',[['🎭 ROLEPLAY',['regles-rp','personnages','scenarios','annonces-rp','vocal-rp']]]],
 ['vente','boutique|vente|commerce|marketplace|produit',[['🛍️ BOUTIQUE',['catalogue','commandes','avis-clients','questions-produits','support']]]],
 ['sport','sport|football|basket|fitness|competition',[['⚽ SPORT',['actualites-sport','resultats','equipes','evenements','vocal-sport']]]],
 ['actualites','actualite|information|journal|news|media',[['📰 ACTUALITÉS',['actualites','discussions','sources','debats','suggestions']]]],
 ['technologie','tech|informatique|hardware|ordinateur|smartphone',[['🖥️ TECHNOLOGIE',['actualites-tech','entraide-tech','materiel','projets-tech','vocal-tech']]]],
 ['photographie','photo|photograph|camera',[['📸 PHOTOGRAPHIE',['galerie-photo','conseils-photo','defis-photo','materiel-photo']]]],
 ['livres','lecture|livre|manga|roman|bibliotheque',[['📖 LECTURE',['lectures','recommandations','critiques','club-lecture']]]],
 ['communaute','communaut|amis|discussion|rencontre|social|detente',[['💬 COMMUNAUTÉ',['general','presentations','medias','memes','sondages','suggestions','vocal-general','vocal-detente']]]]
];
export const SUPPORTED_PROMPT_COUNT=DOMAIN_LIBRARY.length*16;
const INTENT_PHRASES=['cree un serveur','je veux un serveur','fais moi un serveur','construis un serveur','genere un serveur','organise un serveur','prepare un serveur','structure un serveur','cree une communaute','je souhaite un serveur','besoin dun serveur','un serveur pour','un serveur dedie a','je voudrais un serveur','mets en place un serveur','configuration dun serveur'];
export const PROMPT_EXAMPLES=DOMAIN_LIBRARY.flatMap(([id])=>INTENT_PHRASES.map(phrase=>`${phrase} ${id}`));
// Code réservé au serveur officiel. Ce n'est pas un prompt du générateur.
export const SUPPORT_GUILD_ID='1500230360448106747';
export const SUPPORT_SERVER_CODE='NEXGUARD-SUPPORT-2026';
// Compte Discord unique autorisé à installer la structure officielle.
export const SUPPORT_OWNER_USER_ID='1425886381988774001';
export function canInstallOfficialSupport({userId,guildId,guildOwnerId,code}){
 return userId===SUPPORT_OWNER_USER_ID && guildId===SUPPORT_GUILD_ID && guildOwnerId===SUPPORT_OWNER_USER_ID && code===SUPPORT_SERVER_CODE;
}

export function createOfficialSupportPlan(){
 const section=(name,names,staffOnly=false)=>({name,channels:names.map(n=>({name:n,type:n.startsWith('vocal-')?'voice':'text',staffOnly,readOnly:['reglement','annonces','patch-notes','faq','statut-du-bot','liens-officiels','bienvenue','informations','guide-des-commandes'].includes(n),allowedRoles:staffOnly?['Direction','Administrateur','Responsable support','Support','Modérateur']:[]}))});
 const role=(name,color,permissions=[])=>({name,color,permissions,hoist:['Direction','Administrateur','Responsable support','Support','Modérateur'].includes(name),mentionable:false});
 return {categories:[
 section('📌 ACCUEIL',['bienvenue','reglement','informations','roles','liens-officiels','exemples-prompts']),
 section('📢 ACTUALITÉS',['annonces','patch-notes','statut-du-bot','maintenance','evenements']),
 section('🛡️ NEXGUARD',['presentation-du-bot','guide-des-commandes','faq','nouveautes','suggestions']),
 section('🎫 ASSISTANCE',['support','questions','signalements','problemes-techniques','suivi-des-bugs']),
 section('🤝 COMMUNAUTÉ',['general','presentations','partenariats','publicites','bump','vocal-general','vocal-communaute']),
 section('🧪 TESTS',['beta-tests','retours-tests','rapports-de-bugs','idees-fonctionnalites']),
 section('🔐 ÉQUIPE',['staff-general','staff-annonces','tickets-staff','moderation','logs','reunions-staff','vocal-staff'],true),
 section('👑 DIRECTION',['direction','decisions','developpement-prive'],true)
 ],roles:[role('Direction','#ed4245'),role('Administrateur','#e67e22',['ManageMessages','ModerateMembers']),role('Responsable support','#9b59b6',['ManageMessages']),role('Support','#3498db'),role('Modérateur','#2ecc71',['ManageMessages','ModerateMembers']),role('Développeur','#1abc9c'),role('Bêta testeur','#f1c40f'),role('Partenaire','#e91e63'),role('Membre','#95a5a6'),role('Notifications','#5865f2'),role('VIP','#f39c12'),role('Bot','#7f8c8d')],rules:'Respectez chaque membre et le staff. Aucun spam, harcèlement ou lien malveillant. Ouvrez un ticket pour une demande privée. Les partenariats nécessitent une validation humaine. Respectez les règles de Discord.'};
}
const examplesPage=page=>{
 const pages=Math.ceil(PROMPT_EXAMPLES.length/10);const p=Math.max(0,Math.min(pages-1,page));
 const body=PROMPT_EXAMPLES.slice(p*10,p*10+10).map((x,j)=>`**${p*10+j+1}.** ${x}`).join('\n');
 return {embeds:[new EmbedBuilder().setColor(0x5865f2).setTitle('📚 NexGuard — 320 exemples de prompts').setDescription(body+'\n\nCopie un exemple et utilise `/generermonserveur`. Le catalogue est local et gratuit.').setFooter({text:`Page ${p+1}/${pages} · 320 exemples · Aucun abonnement API`})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ngprompts:prev:${p}`).setLabel('◀ Précédent').setStyle(ButtonStyle.Secondary).setDisabled(p===0),new ButtonBuilder().setCustomId(`ngprompts:next:${p}`).setLabel('Suivant ▶').setStyle(ButtonStyle.Primary).setDisabled(p===pages-1))]};
};

export async function createPlan(prompt){
 const text=normalize(prompt);const has=(...terms)=>terms.some(t=>text.includes(normalize(t)));
 const requested=(regex,fallback,cap)=>Math.min(cap,Math.max(1,Number(text.match(regex)?.[1]||fallback)));
 const complete=has('complet','grand','gros','professionnel','developpe','detaille','beaucoup','maximal');
 const matched=DOMAIN_LIBRARY.map(([id,keywords,groups])=>({id,groups,score:keywords.split('|').reduce((n,k)=>n+(text.includes(normalize(k))?Math.max(2,k.length):0),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
 const primary=matched[0]?.id||'communaute';
 const advertising=primary==='publicite';
 const categoryLimit=requested(/(\d{1,2})\s*categor/,complete?10:advertising?8:7,10);
 const channelLimit=requested(/(\d{1,2})\s*salon/,complete?45:advertising?34:26,45);
 const roleLimit=requested(/(\d{1,2})\s*r[oô]le/,complete?12:advertising?8:7,12);
 const sections=[];
 const add=(name,names,opts={})=>{
  if(sections.length>=categoryLimit)return;
  const staff=!!opts.staff;
  sections.push({name,channels:names.map(n=>({name:slug(n),type:n.startsWith('vocal-')||n==='reunions'?'voice':'text',staffOnly:staff,readOnly:['reglement','annonces','bienvenue','informations','conditions-partenariats','faq','catalogue','serveur-ip'].includes(n),allowedRoles:staff?['Modérateur','Support']:[]}))});
 };
 add('📌 INFORMATIONS',['bienvenue','reglement','annonces','roles','informations','exemples-prompts']);
 for(const group of matched.slice(0,3))for(const [name,names] of group.groups)add(name,names,{staff:name.includes('MODÉRATION')});
 if(!matched.length)add('💬 COMMUNAUTÉ',['general','presentations','suggestions','questions','vocal-general']);
 if(!sections.some(c=>c.channels.some(x=>x.name==='support')))add('🎫 SUPPORT',['support','faq','assistance']);
 if(!sections.some(c=>c.channels.some(x=>x.name==='suggestions')))add('💡 IDÉES',['suggestions','sondages']);
 if(!sections.some(c=>c.name.includes('STAFF')||c.name.includes('MODÉRATION')))add('🔐 STAFF',['staff-general','logs','signalements','reunions'],{staff:true});
 if(complete&&!sections.some(c=>c.name.includes('VOCAUX')))add('🔊 VOCAUX',['vocal-general','vocal-detente','vocal-prive']);
 const explicit=prompt.match(/(?:salons?|channels?)\s*:\s*([^\n.;]+)/i);
 if(explicit){const target=sections.find(c=>c.name.includes('PUBLICITÉS'))||sections.find(c=>c.name.includes('COMMUNAUTÉ'))||sections[0];for(const n of explicit[1].split(/[,|]/).map(slug).filter(Boolean).slice(0,15))if(!target.channels.some(c=>c.name===n))target.channels.push({name:n,type:'text',staffOnly:false,readOnly:false,allowedRoles:[]});}
 const baseRoles=advertising?['Modérateur','Support','Membre','Annonceur','Partenaire','Annonceur vérifié','Notifications','VIP','Staff','Créateur','Boosteur','Responsable pub']:['Modérateur','Support','Membre','Joueur','Partenaire','Créateur','Développeur','Notifications','Événements','VIP','Staff','Testeur'];
 const explicitRoles=prompt.match(/(?:roles?|rôles?)\s*:\s*([^\n.;]+)/i);
 if(explicitRoles)for(const name of explicitRoles[1].split(/[,|]/).map(x=>x.trim()).filter(Boolean).reverse())if(!baseRoles.some(r=>roleKey(r)===roleKey(name)))baseRoles.unshift(name.slice(0,80));
 const roles=baseRoles.slice(0,roleLimit).map((name,index)=>({name,permissions:roleKey(name)==='moderateur'?['ManageMessages','ModerateMembers']:[],color:['#3877ff','#31a57a','#a0a0a0','#f3a532','#aa6de2'][index%5],hoist:index<2,mentionable:false}));
 const seen=new Set();let total=0;
 const categories=sections.map(c=>({...c,channels:c.channels.filter(ch=>{const key=`${ch.type}:${ch.name}`;if(!ch.name||seen.has(key)||total>=channelLimit)return false;seen.add(key);total++;return true;})})).filter(c=>c.channels.length);
 return {categories,roles,rules:advertising?'Respectez les membres. Publicités uniquement dans les salons prévus. Pas de spam, mentions abusives, arnaques ou liens dangereux. Les partenariats sont soumis à validation du staff.':'Respectez les membres. Pas de spam, harcèlement ou publicité non autorisée. Respectez les consignes du staff. Ce règlement provisoire peut être modifié avec /reglement modifier.',matchedDomains:matched.map(x=>x.id),primaryDomain:primary};
}

function preview(plan,channels,roles){
 const lines=[];for(const c of plan.categories){lines.push(`**${c.name}**`);for(const ch of c.channels){const existing=[...channels.values()].some(x=>x&&x.type===(ch.type==='voice'?ChannelType.GuildVoice:ChannelType.GuildText)&&slug(x.name)===ch.name);lines.push(`${existing?'↪️':'➕'} ${ch.type==='voice'?'🔊':'#'}${ch.name}${ch.staffOnly?' 🔒':''}`);}}
 const all=lines.join('\n');return {description:all.slice(0,3500),extra:`${plan.categories.length} catégories · ${plan.categories.reduce((n,c)=>n+c.channels.length,0)} salons · ${plan.roles.length} rôles\nRôles : ${plan.roles.map(r=>roles.some(x=>x&&roleKey(x.name)===roleKey(r.name))?`${r.name} (existe)` :r.name).join(', ').slice(0,500)||'aucun'}\n${all.length>3500?'Aperçu abrégé ; certains salons ne sont pas affichés.':''}`};
}
const buttons=id=>[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`nggenerate:confirm:${id}`).setLabel('Confirmer la création').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`nggenerate:cancel:${id}`).setLabel('Annuler').setStyle(ButtonStyle.Danger))];
function panelSuggestions(){return {embeds:[new EmbedBuilder().setColor(0x4b85ff).setTitle('💡 Boîte à suggestions').setDescription('Vous avez une idée pour améliorer notre serveur ? Cliquez sur le bouton pour proposer une suggestion. Les membres pourront ensuite voter.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngsuggest:open').setLabel('Faire une suggestion').setStyle(ButtonStyle.Primary))]};}
function panelTickets(){return {embeds:[new EmbedBuilder().setColor(0x1976ff).setTitle('🎫 NexGuard | Support').setDescription('Ouvrez un ticket pour contacter notre équipe de support humain.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ng:open').setLabel('Ouvrir un ticket').setStyle(ButtonStyle.Primary))]};}
async function postOnce(channel,clientId,buttonId,payload){
 const perms=channel.permissionsFor(channel.guild.members.me);if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))return 'permissions manquantes';
 const messages=await channel.messages.fetch({limit:100}).catch(()=>new Map());
 if([...messages.values()].some(m=>m.author?.id===clientId&&m.components?.some(row=>row.components?.some(b=>b.customId===buttonId))))return 'déjà présent';
 await channel.send({...payload,allowedMentions:noMentions});return 'publié';
}
async function publishRules(channel,clientId,rules){
 const perms=channel.permissionsFor(channel.guild.members.me);if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]))return 'permissions manquantes';
 const state=getGuild(channel.guild.id);const stored=state.generatedRules||rules;
 if(state.generatedRulesMessageId){const old=await channel.messages.fetch(state.generatedRulesMessageId).catch(()=>null);if(old&&old.author.id===clientId){await old.edit({content:`📜 **Règlement du serveur**\n\n${stored}\n\n*Modifiable avec /reglement modifier*`,allowedMentions:noMentions});return 'mis à jour';}}
 const messages=await channel.messages.fetch({limit:100}).catch(()=>new Map());const previous=[...messages.values()].find(m=>m.author?.id===clientId&&m.content?.startsWith('📜 **Règlement du serveur**'));
 if(previous){state.generatedRulesMessageId=previous.id;save();return 'déjà présent';}
 const message=await channel.send({content:`📜 **Règlement du serveur**\n\n${stored}\n\n*Modifiable avec /reglement modifier*`,allowedMentions:noMentions});state.generatedRulesMessageId=message.id;state.generatedRules=stored;save();return 'publié';
}
async function generatedChannel(guild,name){const channels=await guild.channels.fetch();return [...channels.values()].find(c=>c?.type===ChannelType.GuildText&&slug(c.name)===name);}
export async function handleServerGenerator(i){
 const isCommand=i.isChatInputCommand()&&['generermonserveur','codeserveur','prompts','reglement','suggestions'].includes(i.commandName);
 const isGenerateButton=i.isButton()&&i.customId.startsWith('nggenerate:');
 const isPromptButton=i.isButton()&&i.customId.startsWith('ngprompts:');
 const isSuggestion=i.isButton()&&i.customId==='ngsuggest:open'||i.isModalSubmit()&&i.customId==='ngsuggest:submit';
 if(!isCommand&&!isGenerateButton&&!isSuggestion&&!isPromptButton)return false;
 if(!i.inGuild())return false;
 if(isPromptButton){const [,direction,raw]=i.customId.split(':');const p=Number(raw)||0;await i.reply({...examplesPage(p+(direction==='next'?1:-1)),flags:E});return true;}
 if(isCommand&&i.commandName==='prompts'){if(!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Gérer le serveur requis.',flags:E});return true;}const ch=i.options.getChannel('salon');const result=await postOnce(ch,i.client.user.id,'ngprompts:next:0',{embeds:[new EmbedBuilder().setColor(0x5865f2).setTitle('📚 Catalogue NexGuard — 320 exemples').setDescription('Découvre plus de 300 exemples pour générer ton serveur : publicité, gaming, Roblox, développement, entreprise, communauté et bien plus.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngprompts:next:0').setLabel('📚 Voir les 320 exemples').setStyle(ButtonStyle.Primary))]});await i.reply({content:`📚 Panel des prompts : ${result}.`,flags:E});return true;}
 if(isSuggestion){
  if(i.isButton()){const modal=new ModalBuilder().setCustomId('ngsuggest:submit').setTitle('Envoyer une suggestion').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('idea').setLabel('Votre suggestion').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1500).setRequired(true)));await i.showModal(modal);return true;}
  const content=i.fields.getTextInputValue('idea');const embed=new EmbedBuilder().setColor(0x4b85ff).setTitle('💡 Nouvelle suggestion').setDescription(content).setFooter({text:`Proposée par ${i.user.username} · ${i.user.id}`}).setTimestamp();
  const message=await i.channel.send({embeds:[embed],allowedMentions:noMentions});await Promise.allSettled([message.react('👍'),message.react('👎')]);await i.reply({content:'✅ Suggestion publiée !',flags:E});return true;
 }
 if(isCommand&&i.commandName==='suggestions'){
  if(!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Gérer le serveur requis.',flags:E});return true;}
  const channel=i.options.getChannel('salon');try{const result=await postOnce(channel,i.client.user.id,'ngsuggest:open',panelSuggestions());await i.reply({content:`💡 Panel de suggestions : ${result}.`,flags:E});}catch(e){await i.reply({content:`❌ ${e.message}`,flags:E});}return true;
 }
 if(isCommand&&i.commandName==='reglement'){
  if(!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)){await i.reply({content:'⛔ Gérer le serveur requis.',flags:E});return true;}
  const channel=await generatedChannel(i.guild,'reglement');if(!channel){await i.reply({content:'❌ Aucun salon #reglement trouvé.',flags:E});return true;}
  const rules=i.options.getString('texte');getGuild(i.guildId).generatedRules=rules;save();try{const result=await publishRules(channel,i.client.user.id,rules);await i.reply({content:`📜 Règlement : ${result}.`,flags:E});}catch(e){await i.reply({content:`❌ ${e.message}`,flags:E});}return true;
 }
 // Vérification AVANT tout aperçu ou création : le code seul ne donne aucun droit.
 if(isCommand&&i.commandName==='codeserveur'&&!canInstallOfficialSupport({userId:i.user.id,guildId:i.guildId,guildOwnerId:i.guild.ownerId,code:i.options.getString('code')})){
  await i.reply({content:'⛔ Accès strictement réservé au compte Discord propriétaire officiel NexGuard. Le code ne peut pas être utilisé par un administrateur, un membre du staff ou un autre compte.',flags:E});return true;
 }
 if(i.user.id!==i.guild.ownerId){await i.reply({content:'⛔ Seul le propriétaire du serveur peut générer sa structure.',flags:E});return true;}
 if(isCommand){
  await i.deferReply({flags:E});
  if(!i.appPermissions.has([PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageRoles])){await i.editReply('⛔ NexGuard a besoin des permissions Gérer les salons et Gérer les rôles.');return true;}
  let plan;try{plan=i.commandName==='codeserveur'?createOfficialSupportPlan():await createPlan(i.options.getString('prompt'));}catch(e){await i.editReply(`❌ Impossible de préparer le plan : ${e.message}`);return true;}
  const id=`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;drafts.set(i.guildId,{id,owner:i.user.id,plan,kind:i.commandName,expires:Date.now()+600000});
  const v=preview(plan,await i.guild.channels.fetch(),await i.guild.roles.fetch());const embed=new EmbedBuilder().setColor(0x1976ff).setTitle(i.commandName==='codeserveur'?'🛡️ Structure officielle du support NexGuard':'🏗️ Plan personnalisé — génération locale V15').setDescription(v.description||'Aucun salon').addFields({name:'Résumé',value:v.extra.slice(0,1024)},{name:'Sécurité',value:'Confirmation obligatoire · Pas de suppression · Les salons existants ne sont pas modifiés · Aperçu valable 10 minutes.'});
  await i.editReply({embeds:[embed],components:buttons(id)});return true;
 }
 const [,action,id]=i.customId.split(':');const draft=drafts.get(i.guildId);
 if(!draft||draft.id!==id||draft.owner!==i.user.id||draft.expires<Date.now()){await i.reply({content:'❌ Aperçu expiré. Relance /generermonserveur.',flags:E});return true;}
 // Nouvelle validation au clic : un aperçu transféré ne permet jamais d'usurper le propriétaire.
 if(draft.kind==='codeserveur'&&!canInstallOfficialSupport({userId:i.user.id,guildId:i.guildId,guildOwnerId:i.guild.ownerId,code:SUPPORT_SERVER_CODE})){
  drafts.delete(i.guildId);await i.reply({content:'⛔ Confirmation refusée : compte propriétaire officiel requis.',flags:E});return true;
 }
 if(action==='cancel'){drafts.delete(i.guildId);await i.update({content:'Création annulée.',embeds:[],components:[]});return true;}
 if(action!=='confirm')return false;
 drafts.delete(i.guildId);await i.update({content:'⏳ Création et configuration en cours…',embeds:[],components:[]});
 const errors=[];let rolesCreated=0,channelsCreated=0,categoriesCreated=0;const guild=i.guild;
 const me=await guild.members.fetchMe();const canRoles=me.permissions.has(PermissionFlagsBits.ManageRoles);const canChannels=me.permissions.has(PermissionFlagsBits.ManageChannels);
 if(!canChannels){await i.editReply('❌ NexGuard ne peut pas gérer les salons.');return true;}
 const existingRoles=await guild.roles.fetch();const roleMap=new Map([...existingRoles.values()].map(r=>[roleKey(r.name),r]));
 if(canRoles)for(const role of draft.plan.roles){if(roleMap.has(roleKey(role.name)))continue;try{const created=await guild.roles.create({name:role.name,permissions:role.permissions.reduce((a,p)=>a|permissions[p],0n),color:role.color,hoist:role.hoist,mentionable:false,reason:'Génération NexGuard confirmée par le propriétaire'});roleMap.set(roleKey(role.name),created);rolesCreated++;}catch(e){errors.push(`Rôle ${role.name} : ${e.message}`);}}else errors.push('Permission Gérer les rôles manquante');
 const staffRole=roleMap.get('responsable support')||roleMap.get('support')||roleMap.get('direction')||roleMap.get('staff')||roleMap.get('moderateur')||roleMap.get('moderator')||roleMap.get('support')||roleMap.get('administration');
 let all=await guild.channels.fetch();const categories=new Map([...all.values()].filter(c=>c?.type===ChannelType.GuildCategory).map(c=>[slug(c.name),c]));
 for(const group of draft.plan.categories){
  let cat=categories.get(slug(group.name));const pending=group.channels.filter(ch=>![...all.values()].some(c=>c?.type===(ch.type==='voice'?ChannelType.GuildVoice:ChannelType.GuildText)&&slug(c.name)===ch.name));
  if(!pending.length)continue;
  if(!cat){try{cat=await guild.channels.create({name:group.name,type:ChannelType.GuildCategory,reason:'Génération NexGuard'});categories.set(slug(group.name),cat);categoriesCreated++;}catch(e){errors.push(`Catégorie ${group.name}: ${e.message}`);continue;}}
  for(const ch of pending){if(all.size+channelsCreated+categoriesCreated>=490){errors.push('Limite Discord de salons approchée');break;}
   try{const allowed=[...new Set(ch.allowedRoles.map(n=>roleMap.get(roleKey(n))?.id).filter(Boolean))];
    if(ch.staffOnly&&staffRole&&!allowed.includes(staffRole.id))allowed.push(staffRole.id);
    const overwrites=[];
    if(ch.staffOnly){overwrites.push({id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]});for(const roleId of allowed)overwrites.push({id:roleId,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages]});}
    else if(ch.readOnly){overwrites.push({id:guild.roles.everyone.id,deny:[PermissionFlagsBits.SendMessages]});for(const roleId of allowed)overwrites.push({id:roleId,allow:[PermissionFlagsBits.SendMessages]});}
    const created=await guild.channels.create({name:ch.name,type:ch.type==='voice'?ChannelType.GuildVoice:ChannelType.GuildText,parent:cat.id,permissionOverwrites:overwrites,reason:'Génération NexGuard'});all.set(created.id,created);channelsCreated++;
   }catch(e){errors.push(`Salon ${ch.name}: ${e.message}`);}
  }
 }
 const automation=[];try{automation.push(`rolesreaction: ${await autoRolePanel(guild,i.client)}`);}catch(e){errors.push(`rolesreaction: ${e.message}`);}for(const [name,actionFn] of [['support',async c=>{if(staffRole){const state=getGuild(guild.id);state.config.staffRole??=staffRole.id;save();}return postOnce(c,i.client.user.id,'ng:open',panelTickets());}],['suggestions',c=>postOnce(c,i.client.user.id,'ngsuggest:open',panelSuggestions())],['reglement',c=>publishRules(c,i.client.user.id,draft.plan.rules)],['exemples-prompts',c=>postOnce(c,i.client.user.id,'ngprompts:next:0',{embeds:[new EmbedBuilder().setColor(0x5865f2).setTitle('📚 320 exemples de prompts NexGuard').setDescription('Explore les 320 exemples de création de serveurs Discord, sans API payante.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ngprompts:next:0').setLabel('📚 Voir les exemples').setStyle(ButtonStyle.Primary))]})]]){
  const channel=await generatedChannel(guild,name);if(!channel)continue;try{automation.push(`${name}: ${await actionFn(channel)}`);}catch(e){errors.push(`${name}: ${e.message}`);}
 }
 await i.editReply({content:`✅ **Génération terminée** : ${categoriesCreated} catégories, ${channelsCreated} salons et ${rolesCreated} rôles créés.\n📌 ${automation.join(' · ')||'Aucun panel automatique applicable'}.\n${errors.length?`⚠️ ${errors.length} problème(s) : ${errors.slice(0,5).join(' ; ').slice(0,800)}`:'Aucune erreur signalée.'}\nLes salons et rôles existants ont été conservés.`});return true;
}
