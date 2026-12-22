// Chartes affichées dans le message du règlement (kit studio), par serveur.
// Le texte est celui fourni par le studio ; seule la consigne de signature renvoie vers le bouton du bot.
export const CHARTERS={
 '1582134123793752236':[
  {color:0x8e44ad,title:'📜 CHARTE OFFICIELLE DE DÉVELOPPEMENT — NOCTURN - INTERACTIVE STUDIO (1/2)',description:[
   'En rejoignant officiellement le développement du projet au sein de **NOCTURN - Interactive Studio**, tu acceptes des règles strictes. Tout manquement entraîne des conséquences lourdes et immédiates.','',
   '🔒 **1. Confidentialité totale & Anti-Leak**',
   '• Tout le projet est strictement secret jusqu’à sa sortie officielle (maps, bâtiments, scripts, systèmes, UI, modèles 3D, musiques, idées et avancement).',
   '• Il est strictement interdit d’envoyer des captures d’écran, vidéos, extraits de code, fichiers ou informations à des personnes extérieures à l’équipe.',
   '• Seuls les extraits ou « leaks » expressément autorisés par écrit ou validation officielle du **Créateur du projet** ou d’un **Gérant** sont permis.','',
   '🛡️ **2. Intégrité du projet & Interdiction de nuire (Anti-Sabotage)**',
   '• Tu t’engages à ne jamais nuire au projet ni au studio : aucune suppression volontaire, aucune destruction de map ou de script, aucune dégradation de travail et aucune insertion de virus, backdoor, malware ou faille cachée.',
   '• Il est strictement interdit de copier, télécharger, exporter, voler, divulguer ou revendre les fichiers, maps, scripts ou assets du jeu pour un autre projet ou un autre studio.','',
   '🛠️ **3. Règles de travail dans Roblox Studio**',
   '• Préviens l’équipe avant de modifier un système majeur ou le travail d’un autre développeur.',
   '• Garde l’espace de travail et l’Explorateur propres et signale immédiatement toute erreur ou fausse manipulation.'].join('\n')},
  {color:0xc0392b,title:'⚖️ CHARTE OFFICIELLE DE DÉVELOPPEMENT — SANCTIONS & VALIDATION (2/2)',description:[
   '**4. Conséquences sévères en cas de non-respect**',
   'En cas de leak non autorisé, sabotage, destruction, insertion de backdoor, vol de contenu ou manquement grave, les sanctions suivantes s’appliquent **immédiatement, sans avertissement ni préavis** :',
   '• **Retrait immédiat** de tous les accès à Roblox Studio et révocation du rôle dans le groupe **NOCTURN - Interactive Studio**.',
   '• **Exclusion définitive** de l’équipe et du serveur Discord, avec inscription sur la **liste noire (blacklist)** du studio (aucun retour possible et signalement aux autres créateurs/studios partenaires).',
   '• **Perte totale et définitive** de tout avantage, rôle, crédit ou part éventuelle liée au projet.',
   '• **Signalement officiel** auprès de la modération Roblox (et démarches de retrait / DMCA si du contenu du studio est publié ou réutilisé sans autorisation), avec **conservation intégrale des preuves** (messages, captures, historiques et identifiants).','',
   '✍️ **Pour valider ton entrée :** clique sur **Signer la charte** ci-dessous et remplis ta signature. Elle est envoyée aux fondateurs et gérants, qui te donnent ton rôle après validation.','',
   '> *Je soussigné(e) [Pseudo Roblox] (Discord : [Pseudo Discord]), déclare avoir lu, compris et accepté sans réserve les deux parties de la Charte Officielle de Développement de NOCTURN - Interactive Studio pour le projet [Nom du jeu]. Je m’engage à garder le projet strictement secret jusqu’à sa sortie (aucun leak sans autorisation du créateur ou du gérant) et à ne jamais nuire, saboter, détruire ou voler le travail du studio. En cas de non-respect, j’accepte mon exclusion immédiate sans préavis, la perte de tout avantage ou part éventuelle, mon inscription en blacklist, le signalement officiel sur les plateformes concernées et la conservation des preuves à mon encontre.*'].join('\n')}
 ]
};
export const charterOf=id=>CHARTERS[String(id||'')]||null;
