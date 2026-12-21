import {SlashCommandBuilder,PermissionFlagsBits,MessageFlags} from 'discord.js';
import {getGuild,save} from './store.js';
import {boostOf} from './exclusive.js';
import {SUB_OPTIONS,SUB_DESC,GROUP_DESC} from './v22.js';
const GROUPS={"jeux": ["pileface", "de", "nombre", "pierre", "papier", "ciseaux", "chance", "humeur", "oracle", "enigme", "calcul", "anagramme", "mot", "lettre", "couleur", "animal", "pays", "capitale", "vraioufaux", "devine", "duel", "quiz", "memoire", "roulette", "defi"], "fun": ["blague", "citation", "compliment", "motivation", "fait", "question", "choix", "pourquoi", "idee", "surnom", "meteoimaginaire", "superpouvoir", "mission", "emoji", "phrase", "histoire", "poeme", "devise", "slogan", "cri", "mystere", "prediction", "conseil", "salutation", "surprise"], "profil": ["carte", "xp", "niveau", "rang", "pieces", "inventaire", "succes", "serie", "statistiques", "reputation", "bio", "titre", "badge", "couleur", "score", "records", "activite", "date", "progression", "objectifs", "cadeaux", "collection", "historique", "bilan", "aide"], "economie": ["solde", "quotidien", "travail", "explorer", "fouiller", "pecher", "miner", "recolter", "fabriquer", "vendre", "acheter", "boutique", "sac", "cadeau", "classement", "coffre", "bonus", "missions", "recompense", "depot", "retrait", "banque", "fortune", "actualites", "aide"], "communaute": ["sondage", "question", "idee", "suggestion", "vote", "evenement", "agenda", "rappel", "remerciement", "bienvenue", "regles", "roles", "salons", "membres", "serveur", "anniversaire", "presentation", "activite", "top", "participation", "defi", "entraide", "faq", "contact", "aide"]};
export const v4JSON=Object.entries(GROUPS).map(([name,items])=>{const c=new SlashCommandBuilder().setName(name).setDescription(GROUP_DESC[name]||'NexGuard • '+name);for(const item of items)c.addSubcommand(s=>{s.setName(item).setDescription(SUB_DESC[name]?.[item]||'Utiliser '+item+' avec NexGuard');SUB_OPTIONS[name]?.[item]?.(s);return s;});return c.toJSON();});
const pick=a=>a[Math.floor(Math.random()*a.length)];
const safe=(v)=>String(v).slice(0,1800);
const number=(n)=>Math.floor(Math.random()*n)+1;
const questions=['Quel est ton jeu préféré ?','Quelle fonctionnalité veux-tu sur le serveur ?','Quel est ton meilleur souvenir ici ?','Quel projet aimerais-tu créer ?'];
const jokes=['Pourquoi les développeurs aiment-ils le noir ? Parce que la lumière attire les bugs.','Un octet entre dans un bar et commande huit bits.','Un bot ne dort jamais, sauf pendant les mises à jour.'];
const rewards={quotidien:50,travail:20,explorer:12,fouiller:8,pecher:10,miner:14,recolter:9,coffre:30,bonus:5,recompense:15};
const times={quotidien:86400000,travail:3600000,explorer:900000,fouiller:900000,pecher:900000,miner:900000,recolter:900000,coffre:43200000,bonus:3600000,recompense:21600000};
export async function handleV4(i){if(!i.isChatInputCommand()||!GROUPS[i.commandName])return false;
await i.deferReply({flags:MessageFlags.Ephemeral});
const started=Date.now();
const g=getGuild(i.guildId);if((i.commandName==='jeux'&&g.features?.games===false)||(i.commandName==='economie'&&g.features?.economy===false)){await i.editReply({content:'⛔ Cette fonctionnalité est désactivée par le staff de ce serveur.'});return true;}g.v4??={};const state=g.v4;state.users??={};const u=state.users[i.user.id]??={coins:0,inventory:{},last:{},wins:0,bio:'',title:''};const group=i.commandName,sub=i.options.getSubcommand(),now=Date.now();let msg='';
if(group==='jeux'){
if(sub==='pileface')msg=pick(['🪙 Pile !','🪙 Face !']);
else if(sub==='de')msg='🎲 Dé : '+number(6);
else if(sub==='nombre')msg='🔢 Nombre : '+number(100);
else if(['pierre','papier','ciseaux'].includes(sub)){const bot=pick(['pierre','papier','ciseaux']);msg=`✊ Tu joues ${sub}, NexGuard joue ${bot}. `+(sub===bot?'Égalité !':({pierre:'ciseaux',papier:'pierre',ciseaux:'papier'}[sub]===bot?'Tu gagnes !':'NexGuard gagne !'));if(msg.includes('Tu gagnes'))u.wins++;}
else if(sub==='calcul'){const a=number(20),b=number(20);msg=`🧮 Combien font ${a} + ${b} ? Réponse : ||${a+b}||`;}
else if(sub==='quiz'||sub==='vraioufaux')msg=pick(['🌍 La Terre tourne autour du Soleil : vrai.','🧠 Un octet contient 8 bits : vrai.','🐙 Une pieuvre a trois cœurs : vrai.']);
else if(sub==='enigme')msg='🧩 Je suis plein de trous mais retiens l’eau. Qui suis-je ? ||Une éponge||';
else if(sub==='duel')msg='⚔️ Duel amical : score '+number(10)+' contre '+number(10)+' !';
else msg='🎮 '+sub+' : '+pick(['Défi réussi !','Nouvelle partie !','Bonus de chance !','À toi de jouer !']);
}
if(group==='fun'){
if(sub==='blague')msg=pick(jokes);
else if(sub==='question')msg=pick(questions);
else if(sub==='choix')msg=pick(['Je choisis A !','Je choisis B !']);
else if(sub==='citation'||sub==='motivation'||sub==='conseil')msg=pick(['Chaque projet commence par une idée.','Continue à apprendre, une étape à la fois.','La coopération fait avancer les communautés.']);
else if(sub==='emoji')msg=pick(['🎉🛡️✨','🚀💻🌟','🎮🏆🎲']);
else msg='✨ '+sub+' : '+pick(['Aujourd’hui est une bonne journée pour créer !','La communauté NexGuard te souhaite la bienvenue !','Un nouveau défi t’attend !']);
}
if(group==='profil'){
const xp=g.xp?.[i.user.id]||0;
if(sub==='xp'||sub==='niveau'||sub==='progression')msg=`⭐ ${xp} XP • niveau ${Math.floor(Math.sqrt(xp/100))}`;
else if(sub==='pieces')msg=`🪙 ${u.coins} pièces virtuelles`;
else if(sub==='inventaire'||sub==='collection')msg='🎒 Inventaire : '+(Object.entries(u.inventory).map(([k,v])=>`${k} ×${v}`).join(', ')||'vide');
else if(sub==='rang'){const arr=Object.entries(g.xp||{}).sort((a,b)=>b[1]-a[1]);msg='🏆 Rang XP : '+(arr.findIndex(x=>x[0]===i.user.id)+1||'non classé');}
else if(sub==='score'||sub==='records')msg=`🏅 Victoires : ${u.wins}`;
else if(sub==='bio')msg='📝 Bio : '+(u.bio||'Non renseignée');
else msg=`👤 ${i.user.username} • ${u.coins} pièces • ${xp} XP • ${u.wins} victoires`;
}
if(group==='economie'){
if(Object.hasOwn(rewards,sub)){const remaining=(u.last[sub]||0)+times[sub]-now;if(remaining>0)msg=`⏳ Réessaie dans ${Math.ceil(remaining/60000)} minute(s).`;else{u.last[sub]=now;const mult=boostOf(i.guildId);const gain=rewards[sub]*mult;u.coins+=gain;msg=`🪙 +${gain} pièces virtuelles${mult>1?' (💎 bonus ×2)':''} ! Solde : ${u.coins}`;}}
else if(sub==='solde'||sub==='banque'||sub==='fortune')msg=`🏦 Solde : ${u.coins} pièces virtuelles`;
else if(sub==='boutique')msg='🛒 Boutique : trophée (100 pièces), étoile (75 pièces), coffre décoratif (50 pièces). Utilise /economie acheter pour un trophée.';
else if(sub==='acheter'){if(u.coins<100)msg='❌ Il faut 100 pièces pour un trophée.';else{u.coins-=100;u.inventory.trophee=(u.inventory.trophee||0)+1;msg='🏆 Trophée acheté !';}}
else if(sub==='vendre'){if(!u.inventory.trophee)msg='Aucun trophée à vendre.';else{u.inventory.trophee--;u.coins+=50;msg='Trophée vendu pour 50 pièces.';}}
else if(sub==='sac')msg='🎒 '+(Object.entries(u.inventory).map(([k,v])=>`${k} ×${v}`).join(', ')||'Sac vide');
else if(sub==='classement'){const top=Object.entries(state.users).sort((a,b)=>b[1].coins-a[1].coins).slice(0,10);msg='🏆 '+top.map(([id,x],j)=>`${j+1}. <@${id}> : ${x.coins}`).join('\n');}
else msg='💰 '+sub+' : consulte /economie solde, /economie quotidien et /economie boutique.';
}
if(group==='communaute'){
if(sub==='serveur'||sub==='membres')msg=`🏠 ${i.guild.name} • ${i.guild.memberCount} membres`;
else if(sub==='salons')msg=`💬 ${i.guild.channels.cache.size} salons`;
else if(sub==='question'||sub==='sondage'||sub==='vote')msg='🗳️ '+pick(questions)+' Répondez dans le salon !';
else if(sub==='regles')msg='📜 Respectez les autres, évitez le spam et suivez les règles du serveur.';
else if(sub==='contact'||sub==='entraide')msg='🛡️ Pour obtenir de l’aide, utilisez le panel de tickets du serveur.';
else msg='🌐 '+sub+' : participe à la communauté et échange avec les membres !';
}
save();
// Acknowledge instantly, show Discord's thinking indicator for ~2 seconds.
const wait=Math.max(0,2000-(Date.now()-started));
if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
await i.editReply({content:safe(msg),allowedMentions:{parse:[]}});return true;
}
