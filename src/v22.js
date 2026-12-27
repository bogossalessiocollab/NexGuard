// NexGuard V22 — les sous-commandes de /communaute, /jeux, /fun, /profil et /economie
// deviennent de vraies fonctions (anniversaires, événements, rappels, sondages, quiz, banque…).
import {PermissionFlagsBits as P,ChannelType,EmbedBuilder,MessageFlags} from 'discord.js';
import {salary} from './bank.js';
import {getGuild,save} from './store.js';
import {parseDuree,dureeTexte,dayKey} from './v21.js';

const pick=a=>a[Math.floor(Math.random()*a.length)];
const rnd=n=>Math.floor(Math.random()*n)+1;
const fmt=n=>Number(n||0).toLocaleString('fr-FR');
const ts=(t,f='f')=>`<t:${Math.floor(t/1000)}:${f}>`;
const NOMENTION={parse:[]};
const say=(i,content,pub=false,extra={})=>i.reply({content:content?String(content).slice(0,1900):undefined,allowedMentions:NOMENTION,...(pub?{}:{flags:MessageFlags.Ephemeral}),...extra});
const coinUser=(g,id)=>{g.v4??={};g.v4.users??={};const u=g.v4.users[id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};u.inventory??={};u.last??={};u.bank??=0;return u;};

// ---------- Options ajoutées aux sous-commandes V4 ----------
const str=(n,d,req=false,max=300)=>s=>s.addStringOption(o=>o.setName(n).setDescription(d).setRequired(req).setMaxLength(max));
export const SUB_OPTIONS={
 communaute:{
  anniversaire:s=>s.addIntegerOption(o=>o.setName('jour').setDescription('Jour de ton anniversaire (1-31)').setMinValue(1).setMaxValue(31))
   .addIntegerOption(o=>o.setName('mois').setDescription('Mois (1-12)').setMinValue(1).setMaxValue(12))
   .addChannelOption(o=>o.setName('salon').setDescription('(Staff) Salon où souhaiter les anniversaires').addChannelTypes(ChannelType.GuildText)),
  rappel:s=>s.addStringOption(o=>o.setName('duree').setDescription('Dans combien de temps : 10m, 2h, 3j').setRequired(true).setMaxLength(10))
   .addStringOption(o=>o.setName('texte').setDescription('De quoi te rappeler').setRequired(true).setMaxLength(300)),
  presentation:str('texte','Présente-toi en quelques phrases',true,900),
  remerciement:s=>s.addUserOption(o=>o.setName('membre').setDescription('Membre à remercier').setRequired(true)).addStringOption(o=>o.setName('raison').setDescription('Pourquoi ?').setMaxLength(200)),
  evenement:s=>s.addStringOption(o=>o.setName('titre').setDescription('Nom de l’événement').setRequired(true).setMaxLength(100))
   .addStringOption(o=>o.setName('dans').setDescription('Quand : 30m, 2h, 3j…').setRequired(true).setMaxLength(10))
   .addStringOption(o=>o.setName('details').setDescription('Détails').setMaxLength(500)),
  suggestion:str('texte','Ta suggestion pour le serveur',true,900),
  idee:str('texte','Ton idée',true,900),
  sondage:s=>s.addStringOption(o=>o.setName('question').setDescription('La question').setRequired(true).setMaxLength(200)).addStringOption(o=>o.setName('choix').setDescription('Choix séparés par | (2 à 10), sinon Oui/Non').setMaxLength(400)),
 },
 jeux:{
  duel:s=>s.addUserOption(o=>o.setName('adversaire').setDescription('Ton adversaire')),
  devine:s=>s.addIntegerOption(o=>o.setName('nombre').setDescription('Ton nombre entre 1 et 10').setMinValue(1).setMaxValue(10)),
 },
 profil:{bio:str('texte','Nouvelle bio (vide = afficher)',false,200),titre:str('texte','Nouveau titre (vide = afficher)',false,40)},
 economie:{
  cadeau:s=>s.addUserOption(o=>o.setName('membre').setDescription('Qui reçoit ?').setRequired(true)).addIntegerOption(o=>o.setName('montant').setDescription('Pièces à offrir').setRequired(true).setMinValue(1).setMaxValue(1000000)),
  depot:s=>s.addIntegerOption(o=>o.setName('montant').setDescription('Pièces à déposer (vide = tout)').setMinValue(1)),
  retrait:s=>s.addIntegerOption(o=>o.setName('montant').setDescription('Pièces à retirer (vide = tout)').setMinValue(1)),
 },
};

export const SUB_DESC={"jeux": {"pileface": "Pile ou face", "de": "Lancer un dé", "nombre": "Nombre mystère à faire deviner", "pierre": "Jouer pierre contre NexGuard", "papier": "Jouer papier contre NexGuard", "ciseaux": "Jouer ciseaux contre NexGuard", "chance": "Ta chance du jour", "humeur": "Ton humeur du moment", "oracle": "Pose une question à l’oracle", "enigme": "Une énigme avec sa réponse cachée", "calcul": "Un calcul mental", "anagramme": "Retrouve le mot mélangé", "mot": "Le mot du jour", "lettre": "Le jeu du petit bac", "couleur": "Ta couleur du jour", "animal": "Ton animal totem", "pays": "Le pays mystère", "capitale": "Trouve la capitale", "vraioufaux": "Vrai ou faux ?", "devine": "Devine le nombre (gagne 25 pièces)", "duel": "Duel contre un membre", "quiz": "Question de culture générale", "memoire": "Jeu de mémoire", "roulette": "Roulette pour rire", "defi": "Un défi à relever"}, "fun": {"blague": "Une blague", "citation": "Une citation inspirante", "compliment": "Un compliment", "motivation": "Un message de motivation", "fait": "Un fait étonnant", "question": "Une question pour discuter", "choix": "NexGuard choisit pour toi", "pourquoi": "Le pourquoi du comment", "idee": "Une idée d’activité", "surnom": "Ton surnom", "meteoimaginaire": "La météo du serveur", "superpouvoir": "Ton superpouvoir", "mission": "Ta mission du jour", "emoji": "Un combo d’emojis", "phrase": "Une phrase absurde", "histoire": "Une mini-histoire", "poeme": "Un petit poème", "devise": "Ta devise", "slogan": "Un slogan", "cri": "Un cri de guerre", "mystere": "Un mystère à résoudre", "prediction": "Une prédiction", "conseil": "Un conseil utile", "salutation": "Dire bonjour", "surprise": "Une surprise"}, "communaute": {"sondage": "Créer un sondage avec réactions", "question": "Une question pour la communauté", "idee": "Publier une idée avec votes", "suggestion": "Publier une suggestion avec votes", "vote": "Lancer un vote rapide", "evenement": "Planifier un événement annoncé automatiquement", "agenda": "Voir les prochains événements", "rappel": "Programmer un rappel", "remerciement": "Remercier un membre (+1 réputation)", "bienvenue": "Voir le salon de bienvenue", "regles": "Rappel des règles", "roles": "Voir les rôles du serveur", "salons": "Nombre de salons", "membres": "Nombre de membres", "serveur": "Infos du serveur", "anniversaire": "Enregistrer ou voir les anniversaires", "presentation": "Te présenter à la communauté", "activite": "Activité des 7 derniers jours", "top": "Membres les plus actifs", "participation": "Tes messages et ton rang", "defi": "Un défi communautaire", "entraide": "Obtenir de l’aide", "faq": "Questions fréquentes", "contact": "Contacter le staff", "aide": "Aide sur /communaute"}, "profil": {"carte": "Ta carte de profil complète", "xp": "Ton XP", "niveau": "Ton niveau", "rang": "Ton rang XP", "pieces": "Tes pièces", "inventaire": "Ton inventaire", "succes": "Tes succès débloqués", "serie": "Ta série de quêtes", "statistiques": "Tes statistiques", "reputation": "Ta réputation", "bio": "Voir ou changer ta bio", "titre": "Voir ou changer ton titre", "badge": "Tes badges", "couleur": "Ton profil", "score": "Tes victoires", "records": "Tes records", "activite": "Tes messages", "date": "Tes dates Discord et serveur", "progression": "Ta progression", "objectifs": "XP pour le prochain niveau", "cadeaux": "Ton profil", "collection": "Ta collection", "historique": "Ton profil", "bilan": "Ton bilan", "aide": "Aide sur /profil"}, "economie": {"solde": "Ton solde", "quotidien": "Récompense quotidienne (50 pièces)", "travail": "Travailler à ton métier (salaire selon le métier)", "explorer": "Explorer", "fouiller": "Fouiller", "pecher": "Pêcher", "miner": "Miner", "recolter": "Récolter", "fabriquer": "Fabriquer une couronne (3 trophées)", "vendre": "Vendre un trophée", "acheter": "Acheter un trophée", "boutique": "Voir les boutiques", "sac": "Ton sac", "cadeau": "Offrir des pièces à un membre", "classement": "Les plus riches (pièces + banque)", "coffre": "Ouvrir le coffre", "bonus": "Bonus horaire", "missions": "Ce que tu peux gagner maintenant", "recompense": "Récompense", "depot": "Déposer en banque", "retrait": "Retirer de la banque", "banque": "Ta banque : intérêts, dépôts, retraits et métiers", "fortune": "Ta fortune totale", "actualites": "L’économie du serveur", "aide": "Aide sur /economie"}};
export const GROUP_DESC={jeux:'Mini-jeux : quiz, énigmes, duels, devinettes…',fun:'Blagues, faits étonnants, histoires et surprises',communaute:'Sondages, événements, anniversaires, rappels et activité',profil:'Ta carte de profil, tes succès et ta progression',economie:'Pièces, banque, cadeaux et missions'};

// ---------- Contenus ----------
const QUIZ=[['Quelle est la planète la plus proche du Soleil ?','Mercure'],['Combien de côtés a un hexagone ?','6'],['Quel est le plus grand océan du monde ?','Le Pacifique'],['Qui a peint la Joconde ?','Léonard de Vinci'],['Quel gaz les plantes absorbent-elles pour la photosynthèse ?','Le dioxyde de carbone (CO₂)'],['En quelle année l’Homme a-t-il marché sur la Lune pour la première fois ?','1969'],['Quel est l’animal terrestre le plus rapide ?','Le guépard'],['Combien y a-t-il de minutes dans une journée ?','1 440'],['Quelle langue parle-t-on principalement au Brésil ?','Le portugais'],['Quel est le symbole chimique de l’or ?','Au'],['Combien de joueurs par équipe sur un terrain de football ?','11'],['Quel est le plus long fleuve de France ?','La Loire'],['Combien de pattes a une araignée ?','8'],['Quelle est la plus grande planète du système solaire ?','Jupiter'],['Combien font 12 × 12 ?','144']];
const VF=[['Le Soleil est une étoile.',true],['Les chauves-souris sont des oiseaux.',false],['L’eau bout à 100 °C au niveau de la mer.',true],['La Grande Muraille de Chine est visible à l’œil nu depuis la Lune.',false],['Les dauphins sont des mammifères.',true],['Le diamant est fait de carbone.',true],['Un kilo de plumes est plus léger qu’un kilo de fer.',false],['Les manchots vivent dans l’hémisphère sud.',true],['La Lune produit sa propre lumière.',false],['Les pieuvres ont trois cœurs.',true]];
const CAPITALES=[['la France','Paris'],['la Belgique','Bruxelles'],['la Suisse','Berne'],['le Canada','Ottawa'],['l’Australie','Canberra'],['le Japon','Tokyo'],['le Brésil','Brasília'],['le Maroc','Rabat'],['l’Italie','Rome'],['l’Espagne','Madrid'],['l’Allemagne','Berlin'],['le Portugal','Lisbonne'],['l’Égypte','Le Caire'],['l’Argentine','Buenos Aires'],['la Norvège','Oslo'],['la Turquie','Ankara'],['la Corée du Sud','Séoul'],['le Sénégal','Dakar'],['le Mexique','Mexico'],['l’Inde','New Delhi']];
const ENIGMES=[['Plus j’ai de gardiens, moins je suis gardé. Qui suis-je ?','Un secret'],['Je commence la nuit et je termine le matin. Qui suis-je ?','La lettre N'],['Qu’est-ce qui monte et ne redescend jamais ?','L’âge'],['J’ai des touches mais je n’ouvre aucune porte. Qui suis-je ?','Un clavier'],['Plus je sèche, plus je suis mouillée. Qui suis-je ?','Une serviette'],['Je fais le tour du monde en restant dans un coin. Qui suis-je ?','Un timbre'],['J’ai un cou mais pas de tête. Qui suis-je ?','Une bouteille'],['Que faut-il casser avant de pouvoir l’utiliser ?','Un œuf'],['Je suis plein de trous mais je retiens l’eau. Qui suis-je ?','Une éponge'],['Je parle sans bouche et j’entends sans oreilles. Qui suis-je ?','Un écho']];
const MOTS=['discord','serveur','bouclier','guerrier','planete','musique','chocolat','aventure','dragon','galaxie','chateau','pirate','tresor','robot','montagne','jardin','tempete','licorne','fusee','volcan'];
const PAYS=['Japon','Canada','Islande','Pérou','Kenya','Norvège','Vietnam','Australie','Maroc','Mexique','Nouvelle-Zélande','Grèce'];
const ANIMAUX=['🦊 renard','🐧 manchot','🦁 lion','🐢 tortue','🦉 hibou','🐬 dauphin','🐼 panda','🦄 licorne (presque réelle)','🐙 pieuvre','🦜 perroquet','🐺 loup','🦒 girafe'];
const COULEURS=['🔴 rouge passion','🟠 orange énergie','🟡 jaune soleil','🟢 vert nature','🔵 bleu NexGuard','🟣 violet mystère','⚫ noir élégant','⚪ blanc pur'];
const DEFIS=['Écris un compliment sincère à quelqu’un du serveur.','Partage ta chanson du moment.','Raconte ton meilleur souvenir de jeu vidéo.','Fais une phrase avec les mots « dragon », « pizza » et « bouclier ».','Propose une idée pour améliorer le serveur.','Décris ta journée en 3 emojis.','Trouve un mot qui rime avec « NexGuard ».','Pose une question originale à la communauté.'];
const HUMEURS=['😄 Rayonnant','😎 Détendu','🤩 Surexcité','😴 Un peu fatigué','🤔 Pensif','🔥 Motivé à fond','😇 Zen','🥳 En mode fête'];
const ORACLE=['Oui, sans aucun doute.','C’est très probable.','Les signes disent oui.','Repose la question plus tard.','Difficile à dire pour l’instant.','Je ne compterais pas dessus.','Mes sources disent non.','C’est peu probable.'];
const BLAGUES=['Pourquoi les plongeurs plongent-ils toujours en arrière ? Parce que sinon, ils tombent dans le bateau.','Que fait une fraise sur un cheval ? Tagada, tagada…','Quel est le comble pour un électricien ? Ne pas être au courant.','Que dit une imprimante dans l’eau ? « J’ai papier ! »','Pourquoi les canards sont-ils toujours à l’heure ? Parce qu’ils sont dans l’étang.','Qu’est-ce qui est jaune et qui attend ? Jonathan.','Pourquoi le livre de maths est-il triste ? Parce qu’il a trop de problèmes.','Comment appelle-t-on un chien sans pattes ? On ne l’appelle pas, on va le chercher.','Pourquoi les développeurs confondent-ils Halloween et Noël ? Parce que Oct 31 = Dec 25.','Un octet entre dans un bar et commande… huit bits.'];
const FAITS=['Les pieuvres ont trois cœurs.','Une journée sur Vénus dure plus longtemps qu’une année sur Vénus.','Les koalas peuvent dormir jusqu’à 20 heures par jour.','La tour Eiffel peut grandir d’une quinzaine de centimètres en été à cause de la chaleur.','Les flamants roses doivent leur couleur à leur alimentation.','Les bananes sont très légèrement radioactives, à cause du potassium qu’elles contiennent.','Un éclair est environ cinq fois plus chaud que la surface du Soleil.','Les loutres de mer se tiennent parfois la patte en dormant pour ne pas dériver.','Le mot « robot » vient du tchèque « robota », qui signifie travail.','Les abeilles communiquent entre elles en dansant.','On estime qu’il y a plus d’arbres sur Terre que d’étoiles dans la Voie lactée.','Le cœur d’une crevette se trouve dans sa tête.'];
const CITATIONS=['Chaque grand projet commence par une petite idée.','Le meilleur moment pour commencer, c’est maintenant.','On progresse un pas à la fois, mais on progresse.','Une communauté forte, c’est des gens qui s’entraident.','L’échec n’est qu’un essai de plus avant la réussite.','Sois la personne que tu aimerais rencontrer.','Le travail d’équipe transforme les rêves en réalité.','La curiosité est le moteur des grandes découvertes.'];
const COMPLIMENTS=['Ta présence rend ce serveur meilleur.','Tu as des idées géniales, continue !','Ton énergie est contagieuse.','Tu es quelqu’un sur qui on peut compter.','Ta bonne humeur fait du bien à tout le monde.','Tu progresses à vue d’œil, bravo !'];
const CONSEILS=['Bois un verre d’eau, ton cerveau te dira merci.','Fais une pause de 5 minutes toutes les heures d’écran.','Note tes idées dès qu’elles arrivent.','Commence par la tâche la plus difficile de la journée.','Dis merci plus souvent, ça change tout.','Range ton bureau : esprit clair, travail clair.'];
const POURQUOI=['Pourquoi le ciel est bleu ? Parce que l’air diffuse davantage la lumière bleue du Soleil que la rouge.','Pourquoi on baille ? Les scientifiques pensent que ça aide à réguler la température du cerveau.','Pourquoi les chats ronronnent ? Souvent pour montrer qu’ils sont bien… mais aussi pour se calmer.','Pourquoi la mer est salée ? Les rivières y apportent des minéraux depuis des millions d’années.'];
const IDEES=['Organise une soirée jeux sur le serveur.','Crée un salon pour partager vos créations.','Lance un concours de dessin avec un thème surprise.','Fais un quiz de culture générale entre membres.','Propose un défi photo de la semaine.','Organise un tournoi amical.'];
const SUPERPOUVOIRS=['téléportation','invisibilité','parler aux animaux','voler','arrêter le temps','lire dans les pensées','super vitesse','contrôler la météo'];
const MISSIONS=['Dire bonjour à 3 membres du serveur.','Trouver le salon le plus actif.','Gagner une partie de /jeux pierre.','Faire rire quelqu’un avec /fun blague.','Terminer ta /quete du jour.','Remercier quelqu’un avec /communaute remerciement.'];
const PREDICTIONS=['Une bonne nouvelle t’attend cette semaine.','Tu vas apprendre quelque chose d’étonnant aujourd’hui.','Quelqu’un va te faire sourire très bientôt.','Ta prochaine partie sera une victoire.','Une idée brillante va te venir ce soir.'];
const SURPRISES=['🎁 Tu as trouvé un trésor imaginaire !','🎉 Confettis virtuels pour toi !','🍪 Un cookie virtuel apparaît.','🌈 Un arc-en-ciel traverse le salon.','🦄 Une licorne te fait coucou.'];
const METEO=['☀️ Grand soleil de bonne humeur','🌈 Averses de compliments','⛈️ Orage de mèmes','🌪️ Tornade de fous rires','❄️ Flocons de calme','🌤️ Éclaircies de motivation'];
const ADJ=['Brave','Rapide','Malin','Lumineux','Mystérieux','Légendaire','Cosmique','Rusé'],NOM=['Dragon','Phénix','Loup','Ninja','Pixel','Gardien','Comète','Titan'];
const FUN_TEXT={
 blague:()=>`😂 ${pick(BLAGUES)}`,citation:()=>`💬 « ${pick(CITATIONS)} »`,compliment:(i)=>`💖 <@${i.user.id}>, ${pick(COMPLIMENTS).toLowerCase()}`,motivation:()=>`🔥 ${pick(CITATIONS)}`,fait:()=>`🧠 Le savais-tu ? ${pick(FAITS)}`,
 question:()=>`❓ ${pick(['Quel est ton jeu préféré et pourquoi ?','Si tu pouvais vivre dans un film, lequel ?','Quelle est la meilleure appli de ton téléphone ?','Plutôt mer ou montagne ?','Quel talent aimerais-tu avoir ?','Quel est ton plat préféré ?'])}`,
 choix:()=>`🎯 Je choisis… ${pick(['A !','B !','les deux !','aucun des deux !'])}`,pourquoi:()=>`🤓 ${pick(POURQUOI)}`,idee:()=>`💡 ${pick(IDEES)}`,
 surnom:(i)=>`🏷️ Ton surnom : **${pick(ADJ)} ${pick(NOM)}**`,meteoimaginaire:()=>`🌦️ Météo du serveur : ${pick(METEO)}`,superpouvoir:()=>`🦸 Ton superpouvoir : **${pick(SUPERPOUVOIRS)}** !`,
 mission:()=>`🎯 Ta mission : ${pick(MISSIONS)}`,emoji:()=>pick(['🎉🛡️✨','🚀💻🌟','🎮🏆🎲','🐉🔥⚔️','🌈🦄🍭']),
 phrase:()=>`✍️ ${pick(['Le dragon','Le robot','Le pirate','La licorne'])} ${pick(['a mangé','a caché','a découvert','a volé'])} ${pick(['une pizza géante','le trésor du serveur','un bouclier magique','la dernière part de gâteau'])} ${pick(['pendant la nuit.','sur la Lune.','sans que personne ne le voie.','en chantant.'])}`,
 histoire:(i)=>`📖 Il était une fois ${pick(['un chevalier','une exploratrice','un robot','un pirate'])} qui ${pick(['cherchait un trésor oublié','voulait protéger son serveur','rêvait de voler','avait perdu sa boussole'])}. Après ${pick(['mille aventures','une tempête terrible','un long voyage'])}, il découvrit que ${pick(['le vrai trésor, c’était ses amis','la clé était dans sa poche depuis le début','NexGuard veillait sur lui'])}. Fin.`,
 poeme:()=>pick(['🌙 Sous la lune argentée,\nle serveur s’est réveillé,\nles amis sont arrivés,\net la fête a commencé.','🛡️ Un bouclier bleu brille,\ndans la nuit qui scintille,\nNexGuard veille et sourit,\nsur tous ses amis.','🌱 Une idée, une graine,\nqui pousse chaque semaine,\nensemble on la soigne,\net le rêve se dessine.']),
 devise:()=>`🏳️ Ta devise : « ${pick(['Toujours plus loin','Ensemble, on est plus forts','Jamais sans mon bouclier','Un jour, un défi','Rire avant tout'])} »`,
 slogan:()=>`📢 ${pick(['Ton serveur, notre mission.','La sécurité avec le sourire.','Protégé, animé, uni.','Un bot pour les gouverner tous.'])}`,
 cri:()=>`📣 ${pick(['POUR NEXGUARD !','EN AVANT !','VICTOIRE !','ON NE LÂCHE RIEN !'])}`,mystere:()=>`🔮 ${pick(ENIGMES)[0]} ||${pick(ENIGMES)[1]}||`,
 prediction:()=>`🔮 ${pick(PREDICTIONS)}`,conseil:()=>`💡 ${pick(CONSEILS)}`,salutation:(i)=>`👋 ${pick(['Salut','Hey','Coucou','Bonjour'])} <@${i.user.id}> !`,surprise:()=>pick(SURPRISES),
};
const shuffle=w=>{const a=[...w];for(let k=a.length-1;k>0;k--){const j=Math.floor(Math.random()*(k+1));[a[k],a[j]]=[a[j],a[k]];}const s=a.join('');return s===w&&w.length>1?shuffle(w):s;};

// ---------- Utilitaires purs (testés) ----------
export function parseChoices(txt){const c=String(txt||'').split('|').map(s=>s.trim()).filter(Boolean);return c.length>=2&&c.length<=10?c:null;}
export function nextBirthday(day,month,now=new Date()){
 const y=now.getUTCFullYear();let d=Date.UTC(y,month-1,day);const today=Date.UTC(y,now.getUTCMonth(),now.getUTCDate());
 if(d<today)d=Date.UTC(y+1,month-1,day);return d;
}
export function validDate(day,month){const d=new Date(Date.UTC(2024,month-1,day));return d.getUTCMonth()===month-1&&d.getUTCDate()===day;}
export function achievements(u,g,id){
 const xp=g.xp?.[id]||0,msgs=g.activity?.[id]?.total||0,rep=g.rep?.[id]||0,streak=g.quests?.[id]?.streak||0;
 return [[msgs>=100,'💬 Bavard (100 messages)'],[msgs>=1000,'🗣️ Pilier du serveur (1 000 messages)'],[xp>=1000,'⭐ Expérimenté (1 000 XP)'],[(u.coins+(u.bank||0))>=1000,'💰 Riche (1 000 pièces)'],[(u.wins||0)>=10,'🏆 Champion (10 victoires)'],[rep>=5,'🤝 Apprécié (5 remerciements)'],[streak>=7,'🔥 Assidu (7 jours de quêtes)']].filter(x=>x[0]).map(x=>x[1]);
}
const level=xp=>Math.floor(Math.sqrt(xp/100));

// ---------- Suivi d'activité ----------
export function trackActivity(m){
 if(!m.guild||m.author.bot)return;const g=getGuild(m.guild.id);g.activity??={};
 const a=g.activity[m.author.id]??={total:0,last:0};a.total++;a.last=Date.now();
 const d=dayKey();g.activityDays??={};g.activityDays[d]=(g.activityDays[d]||0)+1;
 const keys=Object.keys(g.activityDays);if(keys.length>35)for(const k of keys.sort().slice(0,keys.length-35))delete g.activityDays[k];
}

// ---------- Gestionnaire ----------
const IMPLEMENTED={
 communaute:['anniversaire','rappel','presentation','remerciement','evenement','agenda','suggestion','idee','sondage','top','activite','participation','bienvenue','defi','faq','roles'],
 jeux:['quiz','vraioufaux','enigme','anagramme','capitale','pays','animal','couleur','mot','lettre','memoire','roulette','duel','devine','chance','humeur','oracle','defi','calcul','nombre'],
 fun:Object.keys(FUN_TEXT),
 profil:['carte','bio','titre','reputation','succes','statistiques','activite','date','objectifs','aide','badge','historique','bilan','serie'],
 economie:['cadeau','depot','retrait','banque','fortune','missions','actualites','aide','boutique','fabriquer'],
};
export async function handleV22(i){
 if(!i.isChatInputCommand()||!IMPLEMENTED[i.commandName])return false;
 const sub=i.options.getSubcommand(false);if(!IMPLEMENTED[i.commandName].includes(sub))return false;
 const g=getGuild(i.guildId);g.config??={};
 if((i.commandName==='jeux'&&g.features?.games===false)||(i.commandName==='economie'&&g.features?.economy===false)){await say(i,'⛔ Cette fonctionnalité est désactivée par le staff de ce serveur.');return true;}
 const fn={communaute,jeux,fun:funCmd,profil,economie}[i.commandName];
 await fn(i,g,sub);return true;
}

async function funCmd(i,g,sub){await say(i,FUN_TEXT[sub](i),true);}

async function jeux(i,g,sub){
 const u=coinUser(g,i.user.id);let msg;
 if(sub==='quiz'){const [q,a]=pick(QUIZ);msg=`❓ **Quiz** : ${q}\nRéponse : ||${a}||`;}
 else if(sub==='vraioufaux'){const [q,a]=pick(VF);msg=`🤔 **Vrai ou faux ?** ${q}\nRéponse : ||${a?'VRAI':'FAUX'}||`;}
 else if(sub==='enigme'){const [q,a]=pick(ENIGMES);msg=`🧩 ${q}\nRéponse : ||${a}||`;}
 else if(sub==='anagramme'){const w=pick(MOTS);msg=`🔤 Remets les lettres dans l’ordre : **${shuffle(w).toUpperCase()}**\nRéponse : ||${w.toUpperCase()}||`;}
 else if(sub==='capitale'){const [p,c]=pick(CAPITALES);msg=`🏛️ Quelle est la capitale de ${p} ?\nRéponse : ||${c}||`;}
 else if(sub==='pays')msg=`🌍 Pays mystère du jour : **${pick(PAYS)}**. Cite une chose que tu connais sur ce pays !`;
 else if(sub==='animal')msg=`🐾 Ton animal totem : **${pick(ANIMAUX)}**`;
 else if(sub==='couleur')msg=`🎨 Ta couleur du jour : **${pick(COULEURS)}**`;
 else if(sub==='mot'){const w=pick(MOTS);msg=`📝 Mot du jour : **${w}**. Fais une phrase avec !`;}
 else if(sub==='lettre'){const l=pick([...'ABCDEFGHIJLMNOPRSTV']);msg=`🔠 Lettre : **${l}**. Trouve un pays, un animal et un prénom qui commencent par ${l} !`;}
 else if(sub==='memoire'){const seq=Array.from({length:5},()=>pick(['🍎','🍌','🍇','🍒','🍋','🥝']));msg=`🧠 Retiens cette suite, puis cache-la : ${seq.join(' ')}\nCombien de fois apparaît ${seq[0]} ? ||${seq.filter(x=>x===seq[0]).length}||`;}
 else if(sub==='roulette')msg=rnd(6)===1?'🔫 *Clic…* 💥 Perdu ! (c’est pour rire)':'🔫 *Clic…* Rien. Tu as survécu ! 😅';
 else if(sub==='duel'){const adv=i.options.getUser('adversaire');const a=rnd(100),b=rnd(100);const name=adv?`<@${adv.id}>`:'NexGuard';msg=`⚔️ Duel : <@${i.user.id}> (${a}) contre ${name} (${b}) → ${a===b?'Égalité !':a>b?`<@${i.user.id}> gagne !`:`${name} gagne !`}`;if(a>b){u.wins=(u.wins||0)+1;save();}}
 else if(sub==='devine'){const n=i.options.getInteger('nombre');if(!n)return say(i,'🔢 Choisis un nombre entre 1 et 10 : `/jeux devine nombre:7`. Si tu trouves, tu gagnes 25 pièces !');const s=rnd(10);if(n===s){u.coins+=25;u.wins=(u.wins||0)+1;save();msg=`🎉 C’était bien **${s}** ! +25 pièces (solde : ${fmt(u.coins)}).`;}else msg=`❌ Raté, c’était **${s}**. Retente ta chance !`;}
 else if(sub==='chance')msg=`🍀 Ta chance aujourd’hui : **${rnd(100)} %**`;
 else if(sub==='humeur')msg=`🌡️ Humeur du moment : **${pick(HUMEURS)}**`;
 else if(sub==='oracle')msg=`🔮 L’oracle répond : *${pick(ORACLE)}*`;
 else if(sub==='defi')msg=`🎯 Défi : ${pick(DEFIS)}`;
 else if(sub==='calcul'){const op=pick(['+','−','×']);const a=rnd(op==='×'?12:50),b=rnd(op==='×'?12:50);const r=op==='+'?a+b:op==='−'?a-b:a*b;msg=`🧮 Combien font ${a} ${op} ${b} ?\nRéponse : ||${r}||`;}
 else if(sub==='nombre')msg=`🔢 Nombre mystère entre 1 et 100 : ||${rnd(100)}||. Faites deviner aux autres !`;
 await say(i,msg,true);
}

async function communaute(i,g,sub){
 const o=i.options;
 if(sub==='anniversaire'){
  g.birthdays??={};const ch=o.getChannel('salon');
  if(ch){if(!i.memberPermissions?.has(P.ManageGuild))return say(i,'Seul le staff (Gérer le serveur) peut choisir le salon des anniversaires.');g.config.birthdayChannel=ch.id;save();if(!o.getInteger('jour'))return say(i,`🎂 Les anniversaires seront souhaités dans <#${ch.id}> à 9 h.`);}
  const j=o.getInteger('jour'),m=o.getInteger('mois');
  if(j||m){if(!j||!m||!validDate(j,m))return say(i,'Date invalide. Exemple : `/communaute anniversaire jour:14 mois:12`.');g.birthdays[i.user.id]={d:j,m};save();return say(i,`🎂 Anniversaire enregistré : ${String(j).padStart(2,'0')}/${String(m).padStart(2,'0')}.${g.config.birthdayChannel?'':' (Le staff doit encore choisir un salon avec l’option salon.)'}`);}
  const list=Object.entries(g.birthdays).map(([id,b])=>[id,nextBirthday(b.d,b.m)]).sort((a,b)=>a[1]-b[1]).slice(0,10);
  return say(i,`🎂 **Prochains anniversaires**\n${list.map(([id,t])=>`<@${id}> — ${ts(t,'D')}`).join('\n')||'Aucun anniversaire enregistré. Ajoute le tien avec les options jour et mois !'}`);
 }
 if(sub==='rappel'){const ms=parseDuree(o.getString('duree'));if(!ms)return say(i,'Durée invalide. Exemples : 10m, 2h, 3j (max 365 j).');(g.reminders??=[]).push({user:i.user.id,channel:i.channelId,text:o.getString('texte'),due:Date.now()+ms});save();return say(i,`⏰ Je te le rappelle ${ts(Date.now()+ms,'R')} dans ce salon.`);}
 if(sub==='presentation'){(g.presentations??={})[i.user.id]=o.getString('texte');save();return say(i,'',true,{embeds:[new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:i.user.username,iconURL:i.user.displayAvatarURL()}).setTitle('👋 Présentation').setDescription(o.getString('texte'))]});}
 if(sub==='remerciement'){const m=o.getUser('membre');if(m.id===i.user.id||m.bot)return say(i,'Tu ne peux remercier que d’autres membres.');g.rep??={};g.repLast??={};const k=i.user.id+':'+m.id;if(Date.now()-(g.repLast[k]||0)<86400e3)return say(i,'Tu as déjà remercié ce membre aujourd’hui.');g.repLast[k]=Date.now();g.rep[m.id]=(g.rep[m.id]||0)+1;save();return i.reply({content:`🤝 <@${i.user.id}> remercie <@${m.id}>${o.getString('raison')?` : ${o.getString('raison')}`:' !'} (réputation : ${g.rep[m.id]})`,allowedMentions:{users:[m.id]}});}
 if(sub==='evenement'){const ms=parseDuree(o.getString('dans'));if(!ms)return say(i,'Délai invalide. Exemples : 30m, 2h, 3j.');const ev={id:Date.now().toString(36),title:o.getString('titre'),details:o.getString('details')||'',at:Date.now()+ms,channel:i.channelId,by:i.user.id,announced:false};(g.events??=[]).push(ev);g.events=g.events.filter(e=>e.at>Date.now()-86400e3).slice(-50);save();return say(i,'',true,{embeds:[new EmbedBuilder().setColor(0x38d6ff).setTitle(`📅 ${ev.title}`).setDescription(`${ev.details?ev.details+'\n\n':''}🕒 ${ts(ev.at)} (${ts(ev.at,'R')})\nOrganisé par <@${ev.by}> — je l’annoncerai ici au début.`)]});}
 if(sub==='agenda'){const plus=(Array.isArray(g.eventsPlus?.list)?g.eventsPlus.list:[]).filter(e=>e.status==='open').map(e=>({...e,places:e.max>0?` · 🎟️ ${(e.going||[]).length}/${e.max}`:` · 🙋 ${(e.going||[]).length} inscrit(s)`}));const up=[...(g.events||[]).filter(e=>!e.announced),...plus].filter(e=>e.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,10);return say(i,`📅 **Agenda**\n${up.map(e=>`• **${e.title}** — ${ts(e.at)} (${ts(e.at,'R')})${e.places||''}`).join('\n')||'Aucun événement prévu. Crée-en un avec /communaute evenement ou, avec inscriptions, dans /config panneau → Événements.'}`);}
 if(sub==='suggestion'||sub==='idee'){const ch=i.channel;const emb=new EmbedBuilder().setColor(0xf1c40f).setAuthor({name:i.user.username,iconURL:i.user.displayAvatarURL()}).setTitle(sub==='idee'?'💡 Nouvelle idée':'📮 Nouvelle suggestion').setDescription(o.getString('texte')).setFooter({text:'Votez avec 👍 ou 👎'});const msg=await ch?.send?.({embeds:[emb]}).catch(()=>null);if(!msg)return say(i,'Je ne peux pas écrire dans le salon des suggestions.');await msg.react('👍').catch(()=>{});await msg.react('👎').catch(()=>{});return say(i,'✅ Publiée ! Les membres peuvent voter avec 👍 ou 👎.');}
 if(sub==='sondage'){const choix=o.getString('choix');const opts=choix?parseChoices(choix):['Oui','Non'];if(!opts)return say(i,'Donne entre 2 et 10 choix séparés par | (exemple : Pizza | Burger | Sushi).');const em=opts.length===2&&!choix?['👍','👎']:['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];await i.reply({embeds:[new EmbedBuilder().setColor(0x5b5bff).setTitle(`📊 ${o.getString('question')}`).setDescription(opts.map((c,k)=>`${em[k]} ${c}`).join('\n')).setFooter({text:`Sondage de ${i.user.username}`})]});const msg=await i.fetchReply().catch(()=>null);for(let k=0;k<opts.length;k++)await msg?.react(em[k]).catch(()=>{});return;}
 if(sub==='top'){const top=Object.entries(g.activity||{}).sort((a,b)=>b[1].total-a[1].total).slice(0,10);return say(i,`🏆 **Membres les plus actifs** (messages depuis la V22)\n${top.map(([id,a],k)=>`${k+1}. <@${id}> — ${fmt(a.total)}`).join('\n')||'Pas encore de données : discutez !'}`,true);}
 if(sub==='activite'){const days=[...Array(7)].map((_,k)=>dayKey(Date.now()-k*86400e3)).reverse();const vals=days.map(d=>g.activityDays?.[d]||0),max=Math.max(1,...vals);return say(i,`📈 **Activité des 7 derniers jours**\n${days.map((d,k)=>`\`${d.slice(5).split('-').reverse().join('/')}\` ${'█'.repeat(Math.round(vals[k]/max*15))||'·'} ${vals[k]}`).join('\n')}\nTotal : ${fmt(vals.reduce((a,b)=>a+b,0))} messages`,true);}
 if(sub==='participation'){const a=g.activity?.[i.user.id];const arr=Object.entries(g.activity||{}).sort((x,y)=>y[1].total-x[1].total);const r=arr.findIndex(x=>x[0]===i.user.id)+1;return say(i,`📊 Tu as envoyé **${fmt(a?.total||0)}** messages depuis la V22${r?` (rang ${r}/${arr.length})`:''}.`);}
 if(sub==='bienvenue')return say(i,g.config.welcome?`👋 Les nouveaux sont accueillis dans <#${g.config.welcome}>.${g.config.welcomeText?`\nMessage : ${g.config.welcomeText}`:''}`:'👋 Aucun salon de bienvenue configuré. Le staff peut le régler avec /config ou /outils setwelcome.');
 if(sub==='defi')return say(i,`🎯 Défi communautaire : ${pick(DEFIS)}`,true);
 if(sub==='faq')return say(i,'❓ **FAQ rapide**\n• Besoin d’aide ? Ouvre un ticket avec le panel du serveur.\n• Règles : /communaute regles ou /reglement.\n• Gagner des pièces : /economie quotidien, /quete voir.\n• Voir toutes les commandes : /help.');
 if(sub==='roles'){const shop=Object.keys(g.shop||{});return say(i,`🎭 Ce serveur a ${i.guild.roles.cache.size-1} rôles.${shop.length?`\nRôles à acheter : ${shop.map(r=>`<@&${r}>`).join(', ')} (/boutique liste)`:''}${g.levelRoles&&Object.keys(g.levelRoles).length?'\nDes rôles se débloquent aussi avec les niveaux.':''}`);}
}

async function profil(i,g,sub){
 const u=coinUser(g,i.user.id),id=i.user.id,xp=g.xp?.[id]||0,lv=level(xp),o=i.options;
 if(sub==='bio'||sub==='titre'){const t=o.getString('texte');if(t){u[sub==='bio'?'bio':'title']=t;save();return say(i,`✅ ${sub==='bio'?'Bio':'Titre'} mis à jour.`);}return say(i,`${sub==='bio'?'📝 Bio':'🏷️ Titre'} : ${(sub==='bio'?u.bio:u.title)||'non renseigné(e). Ajoute l’option texte pour le définir.'}`);}
 if(sub==='reputation')return say(i,`🤝 Réputation : **${g.rep?.[id]||0}** remerciement(s).`);
 if(sub==='succes'||sub==='badge'){const a=achievements(u,g,id);return say(i,`🏅 **Succès débloqués (${a.length}/7)**\n${a.join('\n')||'Aucun pour l’instant. Discute, joue et termine tes quêtes !'}`);}
 if(sub==='date'){const m=await i.guild.members.fetch(id).catch(()=>null);return say(i,`📅 Compte créé ${ts(i.user.createdTimestamp,'D')}${m?.joinedTimestamp?`, arrivé sur le serveur ${ts(m.joinedTimestamp,'D')}`:''}.`);}
 if(sub==='objectifs'){const next=(lv+1)**2*100;return say(i,`🎯 Niveau ${lv} → ${lv+1} : il te manque **${fmt(next-xp)} XP** (${fmt(xp)}/${fmt(next)}).`);}
 if(sub==='activite')return say(i,`💬 ${fmt(g.activity?.[id]?.total||0)} messages depuis la V22.`);
 if(sub==='serie'){const q=g.quests?.[id];return say(i,`🔥 Série de quêtes : **${q?.streak||0}** jour(s).`);}
 if(sub==='aide')return say(i,'👤 **Profil** : /profil carte (ta carte complète), bio et titre (avec l’option texte pour les changer), succes, objectifs, reputation, date, activite.');
 const a=achievements(u,g,id);
 const emb=new EmbedBuilder().setColor(0x2f7bff).setAuthor({name:`${i.user.username}${u.title?` • ${u.title}`:''}`,iconURL:i.user.displayAvatarURL()}).setThumbnail(i.user.displayAvatarURL({size:256}))
  .setDescription(u.bio||'*Pas encore de bio : /profil bio texte:…*')
  .addFields({name:'⭐ Niveau',value:`${lv} (${fmt(xp)} XP)`,inline:true},{name:'💰 Pièces',value:`${fmt(u.coins)} + ${fmt(u.bank)} en banque`,inline:true},{name:'🏆 Victoires',value:fmt(u.wins||0),inline:true},{name:'🤝 Réputation',value:fmt(g.rep?.[id]||0),inline:true},{name:'💬 Messages',value:fmt(g.activity?.[id]?.total||0),inline:true},{name:'🏅 Succès',value:`${a.length}/7`,inline:true});
 return say(i,'',sub==='carte',{embeds:[emb]});
}

async function economie(i,g,sub){
 const u=coinUser(g,i.user.id),o=i.options;
 if(sub==='cadeau'){const m=o.getUser('membre'),n=o.getInteger('montant');if(m.bot||m.id===i.user.id)return say(i,'Choisis un autre membre (pas un bot).');if(u.coins<n)return say(i,`Solde insuffisant : ${fmt(u.coins)} pièces.`);const t=coinUser(g,m.id);u.coins-=n;t.coins+=n;save();return i.reply({content:`🎁 <@${i.user.id}> offre **${fmt(n)} pièces** à <@${m.id}> !`,allowedMentions:{users:[m.id]}});}
 if(sub==='depot'||sub==='retrait'){const from=sub==='depot'?'coins':'bank',to=sub==='depot'?'bank':'coins';const n=o.getInteger('montant')??u[from];if(!n||u[from]<n)return say(i,`Montant impossible : tu as ${fmt(u[from])} pièces ${sub==='depot'?'sur toi':'en banque'}.`);u[from]-=n;u[to]+=n;save();return say(i,`🏦 ${sub==='depot'?'Déposé':'Retiré'} : ${fmt(n)}. Sur toi : ${fmt(u.coins)} • Banque : ${fmt(u.bank)}.`);}
 if(sub==='banque'||sub==='fortune')return say(i,`🏦 Sur toi : **${fmt(u.coins)}** • En banque : **${fmt(u.bank)}** • Total : **${fmt(u.coins+u.bank)}** pièces.\nℹ️ Le casino et la boutique utilisent les pièces sur toi.`);
 if(sub==='missions'){const R={quotidien:[50,86400e3],travail:[salary(g,u,i.guildId),3600e3],explorer:[12,900e3],fouiller:[8,900e3],pecher:[10,900e3],miner:[14,900e3],recolter:[9,900e3],coffre:[30,43200e3],bonus:[5,3600e3],recompense:[15,21600e3]};return say(i,`📋 **Tes gains disponibles**\n${Object.entries(R).map(([k,[c,t]])=>{const left=(u.last[k]||0)+t-Date.now();return `${left>0?'⏳':'✅'} /economie ${k} — ${c} pièces${left>0?` (${ts(Date.now()+left,'R')})`:' — prêt !'}`;}).join('\n')}`);}
 if(sub==='actualites'){const users=Object.values(g.v4?.users||{});const total=users.reduce((a,x)=>a+(x.coins||0)+(x.bank||0),0);return say(i,`📰 **Économie du serveur** : ${fmt(users.length)} joueurs, ${fmt(total)} pièces en circulation, ${Object.keys(g.shop||{}).length} rôle(s) en vente dans /boutique.`);}
 if(sub==='boutique')return say(i,'🛒 **Boutiques**\n• Objets : trophée (100 pièces) avec /economie acheter, revente 50 pièces avec /economie vendre.\n• Rôles du serveur : /boutique liste et /boutique acheter.\n• Fabrication : 3 trophées → 1 couronne avec /economie fabriquer.');
 if(sub==='fabriquer'){if((u.inventory.trophee||0)<3)return say(i,`🔨 Il faut 3 trophées pour fabriquer une couronne (tu en as ${u.inventory.trophee||0}).`);u.inventory.trophee-=3;u.inventory.couronne=(u.inventory.couronne||0)+1;save();return say(i,'👑 Tu as fabriqué une **couronne** avec 3 trophées !');}
 return say(i,'💰 **Économie** : /economie quotidien, travail, miner… pour gagner des pièces • missions (ce qui est prêt) • banque, depot, retrait • cadeau • boutique • /casino • /quete.');
}

// ---------- Tâches planifiées : anniversaires et événements ----------
export async function scanV22(client,now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
 const hour=Number(parts.hour),mm=Number(parts.month),dd=Number(parts.day),local=`${parts.year}-${parts.month}-${parts.day}`;
 for(const guild of client.guilds.cache.values()){
  const g=getGuild(guild.id);
  for(const ev of g.events||[]){if(ev.announced||ev.at>Date.now())continue;ev.announced=true;save();const ch=await guild.channels.fetch(ev.channel).catch(()=>null);await ch?.send?.({content:`📅 **${ev.title}** commence maintenant ! ${ev.details?`\n${ev.details}`:''}`,allowedMentions:{parse:[]}}).catch(()=>{});}
  if(hour>=9&&g.config?.birthdayChannel&&g.birthdayLast!==local){
   const today=Object.entries(g.birthdays||{}).filter(([,b])=>b.d===dd&&b.m===mm).map(([id])=>id);
   g.birthdayLast=local;save();
   if(today.length){const ch=await guild.channels.fetch(g.config.birthdayChannel).catch(()=>null);await ch?.send?.({content:`🎂 Joyeux anniversaire ${today.map(id=>`<@${id}>`).join(', ')} ! Toute la communauté te souhaite une super journée 🎉`,allowedMentions:{users:today}}).catch(()=>{});}
  }
 }
}
