// NexGuard DM assistant: offline, deterministic, no paid AI or extra credentials.
const sessions = new Map();
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’'-]/g,' ').replace(/\s+/g,' ').trim();
const help = `🛡️ **NexGuard — Assistant privé**
Je peux discuter simplement et t'aider à utiliser le bot.
• **salut**, **ça va**, **merci** : discussion
• **aide**, **commandes** : découvrir les fonctions
• **à quoi tu sers**, **que peux-tu faire** : découvrir NexGuard
• **ticket**, **support du bot** : choisir le bon service d’aide
• **jeux**, **quiz**, **défi** : activités disponibles sur un serveur
• **version**, **mise à jour** : informations sur le bot
• **confidentialité** : informations sur les messages privés
🔗 Support officiel : https://discord.gg/ZaFAB3CyTa
⚠️ Je réponds aux demandes courantes grâce à des règles, pas à une IA générative : je peux parfois demander une reformulation.`;
const answers = [
 {pattern:/\b(salut|bonjour|bonsoir|coucou|hello|hey|yo)\b/, response:'Salut ! 👋 Bienvenue dans les messages privés de NexGuard. Comment puis-je t’aider ? Écris **aide** pour découvrir mes fonctions.'},
 {pattern:/\b(ca va|comment vas tu|tu vas bien)\b/,response:'Ça va, merci ! 😊 Et toi ? Je peux aussi t’aider avec les tickets, la modération ou les jeux sur ton serveur.'},
 {pattern:/\b(merci|super|genial|parfait)\b/,response:'Avec plaisir ! 💙 Si tu as besoin de quelque chose, écris **aide**.'},
 {pattern:/\b(au revoir|bye|a bientot|bonne nuit)\b/,response:'À bientôt ! 👋 Prends soin de toi.'},
 {pattern:/\b(support|aide|probleme|bug|question|ticket|assistance|contacter)\b.*\b(nexguard|bot|ton bot|toi|developpeur|equipe|fonctionne pas|marche pas)\b|\b(nexguard|bot|ton bot|toi|developpeur|equipe)\b.*\b(support|aide|probleme|bug|question|ticket|assistance|contacter|fonctionne pas|marche pas)\b/,response:'🛠️ **Besoin d’aide concernant NexGuard ?** Rejoins le **serveur officiel de support du bot** : https://discord.gg/ZaFAB3CyTa. Tu pourras y contacter l’équipe pour signaler un bug, poser une question ou demander de l’assistance. Les tickets des autres serveurs ne sont pas destinés au support de NexGuard.'},
 {pattern:/\b(ticket|support|assistance|probleme|bug|signaler|signalement|plainte)\b/,response:'🎫 **Tu as besoin d’aide dans un serveur Discord ?** Si ce serveur utilise NexGuard et a configuré les tickets, ouvre un ticket depuis **son panel de tickets**, dans le serveur concerné. Choisis la catégorie et l’urgence, puis décris ta demande. 🛠️ **Si ton problème concerne NexGuard lui-même**, contacte notre support officiel : https://discord.gg/ZaFAB3CyTa. Je ne peux pas ouvrir un ticket dans un serveur directement depuis ce DM.'},
 {pattern:/\b(a quoi tu sers|tu sers a quoi|quelle est ton utilite|pourquoi utiliser|que fais tu|que peux tu faire|qu est ce que tu peux faire|quelles sont tes fonctions|tes fonctionnalites|presente toi)\b/,response:'🛡️ **Je suis NexGuard !** Je sers à **protéger et animer les serveurs Discord** : modération, anti-raid, tickets d’assistance, bienvenue, rôles, annonces, XP, classements et jeux pour les membres. Les administrateurs peuvent configurer les fonctions, les modérateurs gérer les incidents et les membres participer aux activités. En DM, je peux t’expliquer comment utiliser mes fonctions et t’orienter vers le bon support. Écris **aide** pour en savoir plus.'},
 {pattern:/\b(jeu|jeux|jouer|quiz|defi|divertissement|pile ou face)\b/,response:'🎮 NexGuard propose des jeux et activités via les **commandes slash dans les serveurs** où il est installé. Écris `/` dans un salon pour voir les commandes disponibles.'},
 {pattern:/\b(version|changelog|mise a jour|nouveaute|historique)\b/,response:'📦 Tu peux consulter les nouveautés dans les annonces du serveur officiel : https://discord.gg/ZaFAB3CyTa. Dans un serveur où NexGuard est installé, utilise **/version** ou **/changelog** pour consulter les nouveautés.'},
 {pattern:/\b(ajouter|inviter|installation|installer)\b/,response:'🔗 Pour inviter NexGuard sur un serveur que tu gères : https://discord.com/oauth2/authorize?client_id=1534873630842949693. Vérifie les permissions avant de confirmer.'},
 {pattern:/\b(confidentialite|donnee|prive|secret|token|mot de passe)\b/,response:'🔐 Ne m’envoie jamais de token, mot de passe ou information sensible. Je traite les messages privés pour y répondre, sans les transmettre au staff automatiquement. Les journaux de l’hébergeur et Discord peuvent toutefois conserver certaines métadonnées.'},
 {pattern:/\b(commande|help|aide|fonctionnalite|que peux tu faire)\b/,response:help},
 {pattern:/\b(qui es tu|ton nom|createur)\b/,response:'🛡️ Je suis **NexGuard**, bot Discord développé par **BGYT INC GAME STUDIO™**. Je peux t’aider à trouver les bonnes commandes et le support.'},
];
export function dmResponse(content,userId='anonymous'){
 const input=normalize(String(content||'').slice(0,1000));
 if(!input)return 'Écris-moi un message, par exemple **salut** ou **aide**.';
 if(input.length>950)return 'Ton message est trop long. Peux-tu résumer ta demande en quelques phrases ?';
 if(/(?:discord(?:_token)?|mfa\.[\w-]{20,}|[\w-]{24,}\.[\w-]{6,}\.[\w-]{25,})/i.test(input))return '🔐 Attention : ne partage pas de token ou de secret. Si tu viens d’en envoyer un, révoque-le immédiatement.';
 const last=sessions.get(userId);
 if(last && Date.now()-last.time<180000 && /\b(oui|non)\b/.test(input))return 'Merci pour ta réponse ! Dis-moi ce dont tu as besoin, ou écris **aide** pour voir les possibilités.';
 for(const a of answers)if(a.pattern.test(input)){sessions.set(userId,{time:Date.now()});return a.response;}
 return 'Je n’ai pas bien compris ta demande. 🤔 Peux-tu la reformuler ? Je peux aider pour les **tickets**, les **jeux**, les **commandes** et le **support**. Écris **aide** pour voir les options.';
}
