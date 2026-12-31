# NexGuard — mises à jour automatiques (3 par jour, du 22 décembre 2026 au 21 mars 2027)

Ce fichier guide chaque publication programmée. Il est lu au début de chaque exécution.
Le propriétaire du bot (Alessio, BGYT INC GAME STUDIO™) parle français : tout ce qui lui est destiné est en français simple.

## Règles absolues (fixées par le propriétaire)

- Ne jamais afficher, journaliser ni publier le token Discord. Ne jamais le réinitialiser.
- Ne pas contourner de protection, ne rien acheter, ne publier aucun secret.
- Ne supprimer aucune donnée ni commande existante. Toujours garder un retour possible (git).
- Ne jamais dire qu'une mise à jour fonctionne sans l'avoir vérifiée. Si la vérification est impossible, le dire.
- Pas d'annonce de maintenance sauf demande explicite du propriétaire (liste `MAINTENANCE` dans `src/release.js`).
- Après le 21 mars 2027 : ne plus rien publier, prévenir le propriétaire que les 3 mois sont terminés.

## Déroulé d'une publication

1. `git pull`. Lire `src/release.js` : `VERSION` (version en ligne), `UPCOMING` (versions annoncées), `HISTORY`.
2. Choisir la mise à jour :
   - d'abord la plus petite version de `UPCOMING` (elles ont été annoncées aux serveurs, il faut les tenir) ;
   - quand `UPCOMING` est vide : la première idée non cochée du carnet ci-dessous, puis la cocher dans ce fichier.
   - Version suivante = majeure + 1 (ex. 41.0.0 → 42.0.0). La bulle du bot affiche « V » + la majeure.
3. Coder la fonctionnalité. Contraintes :
   - **100 commandes slash maximum** au premier niveau (97 utilisées) : ajouter des sous-commandes ou des pages au
     panneau `/config panneau` (`src/server-settings.js`) plutôt que de nouvelles commandes.
   - Limites Discord : 5 rangées × 5 boutons, **jamais deux boutons avec le même `customId` dans un message**,
     libellés ≤ 80, titres de fenêtre ≤ 45, champs de fenêtre ≤ 45 caractères, encadré ≤ 4096, message ≤ 2000.
   - Toute action sur un serveur vérifie les permissions de NexGuard et les permissions de l'utilisateur.
   - Préfixes d’identifiants déjà pris : `ng:`, `ngcfg:`, `ngadm:`, `ngfaq:`, `ngex:`, `ngrule:`, `vf:`, `ngpin:`, `ngvoc:`, `ngcnt:`, `ngar:`, `ngidea:`, `ngcol:`, `ngwdm:`, `ngphish:`, `ngghost:`, `ngcaps:`. En choisir un nouveau.
   - Les réglages d'un serveur vivent dans `getGuild(id)` (`src/store.js`) et sont sauvegardés avec `save()`.
   - Tâches régulières : les ajouter à la boucle de 60 s dans `src/index.js`.
   - Serveurs partenaires (officiel 1500230360448106747, partenaire 1582134123793752236) : `src/exclusive.js`.
     Leur commande `/exclusif` est enregistrée seulement sur ces serveurs. Ne jamais retirer ces avantages.
   - Le « Kit studio Roblox » (`src/studio-kit.js`) est réservé au serveur partenaire (`KIT_GUILDS`).
   - Les versions « .5 » (ex. 33.5.0) sont des ajouts faits à la demande : la version suivante reste la majeure + 1.
4. Tests : ajouter `tests/vXX.test.js`, adapter `tests/tickets.test.js` (VERSION et liste UPCOMING), puis
   `sh scripts/test-sans-internet.sh` (imitation de discord.js, sans internet). Tout doit passer.
5. Feuille de route visible : `UPCOMING` doit toujours contenir **au moins 5 versions à venir**, pour que `/updates`
   montre ce qui arrive. Après avoir retiré la version publiée, ajoute à la fin de `UPCOMING` les idées suivantes du
   carnet (version = dernière version de la liste + 1, `title`, `details` de 2 ou 3 lignes) avec **`silent:true`** :
   elles s'affichent dans `/updates` sans envoyer de message sur les serveurs. Coche-les dans le carnet seulement quand
   elles sont publiées, et publie toujours la plus petite version de `UPCOMING` en premier.
6. `src/release.js` : `VERSION`, nouvelle entrée en tête de `HISTORY` (titre + 3 à 7 lignes avec émojis), retirer la
   version de `UPCOMING`. `package.json` : même version.
7. Commit (message « NexGuard VXX.0.0 : … ») puis push sur `main`.
8. Le bot vérifie GitHub toutes les 2 minutes, installe la version, redémarre en quelques secondes et publie le patch note
   sur tous les serveurs. Rien d'autre à faire, **pas de redémarrage manuel** (risque de blocage Discord).
9. Prévenir le propriétaire : 3 à 5 lignes en français (nom de la version, ce qu'elle apporte, où la régler,
   ce qui n'a pas pu être vérifié).

Une publication sur 7 est une version « Stabilité » : relire le code récent, corriger les bugs trouvés, renforcer les
tests, sans nouvelle fonctionnalité majeure.

## Exigence de qualité (demande du propriétaire)

Chaque nouveauté doit être **vraiment utile** aux administrateurs, au staff ou aux membres d'un serveur Discord :
- résoudre un vrai problème (gagner du temps au staff, protéger le serveur, animer la communauté, mieux organiser) ;
- être complète : réglage par serveur, messages clairs en français, permissions vérifiées, journaux, tests ;
- pas de gadget ni de fonction vide. Si une idée du carnet paraît peu utile, la remplacer par une amélioration utile
  d'une fonction existante et le noter dans le message au propriétaire.
Quand le carnet est épuisé : améliorer en profondeur les modules les plus utilisés (tickets, modération, sécurité,
bienvenue, économie, niveaux), en partant des limites et manques constatés dans le code.

## Carnet d'idées (dans l'ordre, cocher quand c'est publié)

- [x] Suggestions+ : votes 👍/👎, statut accepté / refusé / en cours par le staff, salon dédié
- [x] Réponses automatiques : le staff définit des mots déclencheurs et la réponse de NexGuard
- [x] Messages épinglés automatiques (message toujours en bas d'un salon)
- [x] Salons vocaux temporaires : « Crée ta salle », supprimée quand elle est vide
- [x] Jeu du compteur dans un salon (compter à tour de rôle, record du serveur)
- [x] Stabilité 1 : relecture, correctifs, tests
- [x] Rôles de couleur à choisir avec un menu
- [x] Message privé de bienvenue configurable pour les nouveaux
- [x] Anti-phishing : liens d'arnaque connus supprimés, avertissement automatique
- [x] Anti-mention fantôme (ghost ping) signalée dans les journaux
- [x] Filtre des majuscules et des émojis en excès (AutoMod+)
- [ ] Liste blanche de liens pour l'AutoMod
- [ ] Stabilité 2
- [ ] Sondages avancés : plusieurs choix, durée, résultats en barres
- [ ] Giveaways+ : conditions de participation (rôle, niveau), relance du tirage
- [ ] Réputation : +rep entre membres, une fois par jour, classement
- [ ] Économie : dons de pièces entre membres avec limite quotidienne
- [ ] Économie : boutique de rôles temporaires
- [ ] Pluie de pièces : petits événements surprises dans le chat
- [ ] Stabilité 3
- [ ] Jeux : morpion à deux avec boutons
- [ ] Jeux : devine le nombre et pendu
- [ ] Jeux : quiz de culture générale avec classement
- [ ] Niveaux : multiplicateurs d'XP par rôle et par salon
- [ ] Rôles selon l'ancienneté sur le serveur
- [ ] Anniversaires+ : rôle « anniversaire » pour la journée
- [ ] Stabilité 4
- [ ] Tickets : catégories prêtes à l'emploi (support, achat, signalement, partenariat)
- [ ] Tickets : rappel au staff des tickets sans réponse depuis longtemps
- [ ] Tickets : classement du staff selon les notes et la rapidité
- [ ] Staff : pointage début / fin de service et temps de présence
- [ ] Staff : déclaration d'absence avec date de retour
- [ ] Journaux vocaux : arrivées, départs et déplacements en vocal
- [ ] Stabilité 5
- [ ] Rapport d'activité hebdomadaire du serveur (messages, arrivées, départs)
- [ ] Classement des membres les plus actifs (messages)
- [ ] Citer un message dans un encadré (menu « Applications » du message si possible)
- [ ] Modèles d'annonces avec encadré, couleur et image
- [ ] Mode maintenance du serveur : verrouillage temporaire avec message
- [ ] Export / import de toute la configuration amélioré
- [ ] Stabilité 6
- [ ] Aide interactive : /help avec menu par catégorie
- [ ] /centre : tableau de bord amélioré avec l'état de chaque module
- [ ] Profil de membre : badges et statistiques
- [ ] Calendrier du serveur (événements à venir)
- [ ] Formulaires personnalisés (au-delà des candidatures)
- [ ] Journal détaillé des modifications de rôles et de salons
- [ ] Stabilité 7
- [ ] Économie : loterie hebdomadaire
- [ ] Économie : objets à collectionner et inventaire
- [ ] Jeux : course de chevaux avec paris
- [ ] Bump : rappels et statistiques améliorés
- [ ] Vérification+ : rôle retiré aux non-vérifiés après un délai
- [ ] AutoMod : liste de mots interdits par défaut (désactivable)
- [ ] Stabilité 8
- [ ] Bienvenue : carte de bienvenue en encadré (avatar, numéro du membre)
- [ ] Départs : statistiques de rétention (combien restent plus de 7 jours)
- [ ] Rôles réaction : menu déroulant avec limites et rôles exclusifs
- [ ] Tickets : transcription en page HTML lisible
- [ ] Tickets : mots-clés qui proposent automatiquement la bonne catégorie
- [ ] Économie : métiers avec mini-défis
- [ ] Stabilité 9
- [ ] Événements : rappel aux inscrits configurable et participation enregistrée
- [ ] Défis de la semaine pour toute la communauté
- [ ] Sanctions : appel d'une sanction par le membre (formulaire envoyé au staff)
- [ ] Notes privées du staff sur un membre, visibles dans les tickets
- [ ] Recherche dans l'historique des sanctions d'un membre
- [ ] Mode « nouveau serveur » : configuration guidée en 5 étapes
- [ ] Stabilité 10
- [ ] Classement mensuel (XP, pièces, réputation) avec remise à zéro et récompenses
- [ ] Salons privés temporaires pour deux membres (sur demande, avec accord)
- [ ] Rappels personnels avec boutons « répéter » et « terminé »
- [ ] Questions du jour automatiques pour animer le serveur
- [ ] Statut du bot : page de santé plus détaillée (/health)
- [ ] Stabilité finale : revue complète avant la fin du mois
- [ ] Tickets : transfert d'un ticket vers une autre catégorie avec renommage automatique
- [ ] Tickets : notes internes visibles seulement par le staff dans le ticket
- [ ] Tickets : délai de réponse moyen affiché aux membres dans le panel
- [ ] Modération : historique complet d'un membre (sanctions, tickets, notes) dans un seul encadré
- [ ] Modération : sanctions temporaires avec retrait automatique (exclusion, rôle « muet »)
- [ ] Modération : file de signalements des membres (clic droit → signaler un message) traitée par le staff
- [ ] Stabilité 11
- [ ] Sécurité : verrouillage d'urgence en un clic (tous les salons en lecture seule) et déverrouillage
- [ ] Sécurité : alerte en cas de changement de permissions sensibles sur un rôle
- [ ] Sécurité : détection des comptes « alt » (même pseudo, création récente) à l'arrivée
- [ ] Bienvenue : parcours d'arrivée en plusieurs étapes (règlement, rôles, présentation)
- [ ] Rôles : demandes de rôle avec validation du staff
- [ ] Organisation : rappels d'équipe récurrents (réunion, deadline) dans un salon
- [ ] Stabilité 12
- [ ] Studio : tableau des tâches avec statut (à faire, en cours, fini) et responsable
- [ ] Studio : suivi des bugs avec numéro, priorité, statut et assignation
- [ ] Studio : notes de version d'un jeu publiées à partir d'un formulaire
- [ ] Communauté : sondage rapide avec bouton dans n'importe quel salon
- [ ] Communauté : présentation des nouveaux membres avec formulaire
- [ ] Communauté : système de « merci » (reconnaissance entre membres) avec classement
- [ ] Stabilité 13
- [ ] Économie : magasin configurable par le staff avec stock et prix
- [ ] Économie : récompenses de connexion quotidienne avec série
- [ ] Niveaux : cartes de niveau en encadré et notification configurable
- [ ] Annonces : planification d'une annonce à une date précise avec aperçu
- [ ] Journaux : messages modifiés et supprimés avec contenu avant / après
- [ ] Journaux : filtres par type d'événement et salon des journaux par catégorie
- [ ] Stabilité 14
- [ ] Partenaires : statistiques communes (arrivées, activité) des serveurs partenaires
- [ ] Partenaires : liste noire partagée consultable et exportable
- [ ] Sauvegarde : comparaison entre deux sauvegardes (ce qui a changé)
- [ ] Panneau /config : recherche d'un réglage par mot-clé
- [ ] Panneau /config : export d'un résumé lisible de toute la configuration
- [ ] Aide : guide de démarrage pas à pas pour un nouvel administrateur
- [ ] Stabilité 15


> Tests de version : utiliser `HISTORY.find(h=>h.version===X)` et `VERSION.startsWith(...)`, jamais `HISTORY[0]` ni une égalité stricte sur VERSION, car des correctifs manuels (ex. 40.1.0) peuvent être publiés entre deux versions.
