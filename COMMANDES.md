# NexGuard V21 — Liste complète des commandes

95 commandes principales, toutes publiées (limite Discord : 100). 🔒 = visible par défaut seulement pour les membres qui ont la permission Discord correspondante.

Nouveautés V21 : /sanction, /journaux, /protection, /boutique, /quete, /casino, /staffplus stats.
Regroupements : /salon (lock, unlock, slowmode, topic, renamechannel, createchannel, deletechannel, channelinfo), /role (addrole, removerole, createrole, deleterole, roleinfo), /outils (12 anciennes commandes).

## Module commands

- **/help** — Afficher les commandes NexGuard
- **/ping** — Vérifier le bot
- **/server** — Informations du serveur
- **/user** — Informations sur un membre
- **/ban** 🔒 — Bannir un membre
- **/kick** 🔒 — Expulser un membre
- **/timeout** 🔒 — Exclure temporairement du chat
- **/untimeout** 🔒 — Lever une exclusion
- **/warn** 🔒 — Avertir un membre
- **/warnings** 🔒 — Consulter les avertissements
- **/clear** 🔒 — Supprimer des messages récents
- **/announce** 🔒 — Publier une annonce
- **/event** 🔒 — Annoncer un événement
- **/level** — Voir son niveau
- **/leaderboard** — Classement XP
- **/ticket** — Ouvrir ou fermer un ticket
  - `/ticket open` — Ouvrir un ticket
  - `/ticket close` — Fermer le ticket actuel
- **/config** 🔒 — Configurer NexGuard
  - `/config channel` — Configurer un salon
  - `/config role` — Configurer un rôle
  - `/config antispam` — Activer ou désactiver
  - `/config antiraid` — Activer ou désactiver

## Module v21

- **/sanction** 🔒 — Casier, bannissements temporaires et suivi des sanctions
  - `/sanction tempban` — Bannir pour une durée (ex. 30m, 12h, 7j, 2sem)
  - `/sanction historique` — Casier complet d’un membre
  - `/sanction liste` — Dernières sanctions du serveur
  - `/sanction annuler` — Annuler une sanction (débannit si tempban actif)
  - `/sanction raison` — Modifier la raison d’un cas
- **/journaux** 🔒 — Journaux détaillés : messages, membres, rôles, sanctions
  - `/journaux salon` — Choisir le salon des journaux
  - `/journaux activer` — Activer un type de journal
  - `/journaux desactiver` — Désactiver un type de journal
  - `/journaux statut` — Voir la configuration des journaux
- **/protection** 🔒 — Protection avancée : comptes récents, invitations, mentions, verrouillage
  - `/protection comptesrecents` — Filtrer les comptes Discord trop récents à l’arrivée
  - `/protection invitations` — Supprimer les invitations Discord des non-staff
  - `/protection mentions` — Bloquer les mentions de masse
  - `/protection verrouillage` — Verrouiller ou rouvrir tous les salons texte (raid)
  - `/protection statut` — Voir les protections actives
- **/boutique** — Boutique de rôles payés en pièces NexGuard
  - `/boutique liste` — Voir les rôles à vendre
  - `/boutique acheter` — Acheter un rôle
  - `/boutique ajouter` — (Staff) Mettre un rôle en vente
  - `/boutique retirer` — (Staff) Retirer un rôle de la vente
- **/quete** — Quêtes quotidiennes : discute et gagne des pièces et de l’XP
  - `/quete voir` — Voir ta quête du jour
  - `/quete reclamer` — Récupérer la récompense
  - `/quete classement` — Meilleures séries de quêtes
- **/casino** — Mini-jeux avec mise en pièces NexGuard (virtuelles)
  - `/casino pileface` — Double ou rien
  - `/casino des` — Ton dé contre celui de NexGuard
  - `/casino machine` — Machine à sous
  - `/casino solde` — Voir tes pièces

## Module staff-plus

- **/staffplus** 🔒 — Outils avancés de gestion du staff
  - `/staffplus tableau` — Résumé du serveur et de la modération
  - `/staffplus effectifs` — Liste des membres de l’équipe
  - `/staffplus alerte` — Envoyer une alerte staff dans un salon
  - `/staffplus journal` — Dernières actions du module staff
  - `/staffplus tickets` — Résumé des tickets actifs
  - `/staffplus controle` — Vérifier les permissions essentielles du bot
  - `/staffplus stats` — Statistiques de chaque membre du staff
  - `/staffplus commandes` — Catalogue des commandes publiées et non publiées

## Module staff-suite

- **/staffpanel** 🔒 — Tableau de bord du personnel
- **/staffnote** 🔒 — Notes internes sur un membre
  - `/staffnote ajouter` — Ajouter une note
  - `/staffnote voir` — Consulter les notes
  - `/staffnote effacer` — Effacer les notes
- **/staffhistorique** 🔒 — Historique de modération
  - `/staffhistorique voir` — Afficher les sanctions
  - `/staffhistorique effacer` — Effacer les sanctions
- **/staffrapport** 🔒 — Rapport de modération
- **/staffsalon** 🔒 — Verrouiller ou déverrouiller un salon
  - `/staffsalon verrouiller` — Bloquer les messages publics
  - `/staffsalon deverrouiller` — Restaurer les permissions précédentes
- **/stafflent** 🔒 — Configurer le mode lent
- **/staffsignalement** 🔒 — Signaler un membre au staff
  - `/staffsignalement envoyer` — Envoyer un signalement
  - `/staffsignalement liste` — Voir les signalements
- **/staffpurge** 🔒 — Supprimer des messages récents avec confirmation

## Module tickets-v3

- **/ticketpanel** 🔒 — Configurer et publier le panel de tickets
  - `/ticketpanel staff` — Définir le rôle de support
  - `/ticketpanel logs` — Définir le salon des journaux
  - `/ticketpanel publier` — Publier le panel dans un salon
  - `/ticketpanel statut` — Afficher la configuration

## Module v4

- **/jeux** — NexGuard V4 • jeux
  - `/jeux pileface` — Utiliser pileface avec NexGuard
  - `/jeux de` — Utiliser de avec NexGuard
  - `/jeux nombre` — Utiliser nombre avec NexGuard
  - `/jeux pierre` — Utiliser pierre avec NexGuard
  - `/jeux papier` — Utiliser papier avec NexGuard
  - `/jeux ciseaux` — Utiliser ciseaux avec NexGuard
  - `/jeux chance` — Utiliser chance avec NexGuard
  - `/jeux humeur` — Utiliser humeur avec NexGuard
  - `/jeux oracle` — Utiliser oracle avec NexGuard
  - `/jeux enigme` — Utiliser enigme avec NexGuard
  - `/jeux calcul` — Utiliser calcul avec NexGuard
  - `/jeux anagramme` — Utiliser anagramme avec NexGuard
  - `/jeux mot` — Utiliser mot avec NexGuard
  - `/jeux lettre` — Utiliser lettre avec NexGuard
  - `/jeux couleur` — Utiliser couleur avec NexGuard
  - `/jeux animal` — Utiliser animal avec NexGuard
  - `/jeux pays` — Utiliser pays avec NexGuard
  - `/jeux capitale` — Utiliser capitale avec NexGuard
  - `/jeux vraioufaux` — Utiliser vraioufaux avec NexGuard
  - `/jeux devine` — Utiliser devine avec NexGuard
  - `/jeux duel` — Utiliser duel avec NexGuard
  - `/jeux quiz` — Utiliser quiz avec NexGuard
  - `/jeux memoire` — Utiliser memoire avec NexGuard
  - `/jeux roulette` — Utiliser roulette avec NexGuard
  - `/jeux defi` — Utiliser defi avec NexGuard
- **/fun** — NexGuard V4 • fun
  - `/fun blague` — Utiliser blague avec NexGuard
  - `/fun citation` — Utiliser citation avec NexGuard
  - `/fun compliment` — Utiliser compliment avec NexGuard
  - `/fun motivation` — Utiliser motivation avec NexGuard
  - `/fun fait` — Utiliser fait avec NexGuard
  - `/fun question` — Utiliser question avec NexGuard
  - `/fun choix` — Utiliser choix avec NexGuard
  - `/fun pourquoi` — Utiliser pourquoi avec NexGuard
  - `/fun idee` — Utiliser idee avec NexGuard
  - `/fun surnom` — Utiliser surnom avec NexGuard
  - `/fun meteoimaginaire` — Utiliser meteoimaginaire avec NexGuard
  - `/fun superpouvoir` — Utiliser superpouvoir avec NexGuard
  - `/fun mission` — Utiliser mission avec NexGuard
  - `/fun emoji` — Utiliser emoji avec NexGuard
  - `/fun phrase` — Utiliser phrase avec NexGuard
  - `/fun histoire` — Utiliser histoire avec NexGuard
  - `/fun poeme` — Utiliser poeme avec NexGuard
  - `/fun devise` — Utiliser devise avec NexGuard
  - `/fun slogan` — Utiliser slogan avec NexGuard
  - `/fun cri` — Utiliser cri avec NexGuard
  - `/fun mystere` — Utiliser mystere avec NexGuard
  - `/fun prediction` — Utiliser prediction avec NexGuard
  - `/fun conseil` — Utiliser conseil avec NexGuard
  - `/fun salutation` — Utiliser salutation avec NexGuard
  - `/fun surprise` — Utiliser surprise avec NexGuard
- **/profil** — NexGuard V4 • profil
  - `/profil carte` — Utiliser carte avec NexGuard
  - `/profil xp` — Utiliser xp avec NexGuard
  - `/profil niveau` — Utiliser niveau avec NexGuard
  - `/profil rang` — Utiliser rang avec NexGuard
  - `/profil pieces` — Utiliser pieces avec NexGuard
  - `/profil inventaire` — Utiliser inventaire avec NexGuard
  - `/profil succes` — Utiliser succes avec NexGuard
  - `/profil serie` — Utiliser serie avec NexGuard
  - `/profil statistiques` — Utiliser statistiques avec NexGuard
  - `/profil reputation` — Utiliser reputation avec NexGuard
  - `/profil bio` — Utiliser bio avec NexGuard
  - `/profil titre` — Utiliser titre avec NexGuard
  - `/profil badge` — Utiliser badge avec NexGuard
  - `/profil couleur` — Utiliser couleur avec NexGuard
  - `/profil score` — Utiliser score avec NexGuard
  - `/profil records` — Utiliser records avec NexGuard
  - `/profil activite` — Utiliser activite avec NexGuard
  - `/profil date` — Utiliser date avec NexGuard
  - `/profil progression` — Utiliser progression avec NexGuard
  - `/profil objectifs` — Utiliser objectifs avec NexGuard
  - `/profil cadeaux` — Utiliser cadeaux avec NexGuard
  - `/profil collection` — Utiliser collection avec NexGuard
  - `/profil historique` — Utiliser historique avec NexGuard
  - `/profil bilan` — Utiliser bilan avec NexGuard
  - `/profil aide` — Utiliser aide avec NexGuard
- **/economie** — NexGuard V4 • economie
  - `/economie solde` — Utiliser solde avec NexGuard
  - `/economie quotidien` — Utiliser quotidien avec NexGuard
  - `/economie travail` — Utiliser travail avec NexGuard
  - `/economie explorer` — Utiliser explorer avec NexGuard
  - `/economie fouiller` — Utiliser fouiller avec NexGuard
  - `/economie pecher` — Utiliser pecher avec NexGuard
  - `/economie miner` — Utiliser miner avec NexGuard
  - `/economie recolter` — Utiliser recolter avec NexGuard
  - `/economie fabriquer` — Utiliser fabriquer avec NexGuard
  - `/economie vendre` — Utiliser vendre avec NexGuard
  - `/economie acheter` — Utiliser acheter avec NexGuard
  - `/economie boutique` — Utiliser boutique avec NexGuard
  - `/economie sac` — Utiliser sac avec NexGuard
  - `/economie cadeau` — Utiliser cadeau avec NexGuard
  - `/economie classement` — Utiliser classement avec NexGuard
  - `/economie coffre` — Utiliser coffre avec NexGuard
  - `/economie bonus` — Utiliser bonus avec NexGuard
  - `/economie missions` — Utiliser missions avec NexGuard
  - `/economie recompense` — Utiliser recompense avec NexGuard
  - `/economie depot` — Utiliser depot avec NexGuard
  - `/economie retrait` — Utiliser retrait avec NexGuard
  - `/economie banque` — Utiliser banque avec NexGuard
  - `/economie fortune` — Utiliser fortune avec NexGuard
  - `/economie actualites` — Utiliser actualites avec NexGuard
  - `/economie aide` — Utiliser aide avec NexGuard
- **/communaute** — NexGuard V4 • communaute
  - `/communaute sondage` — Utiliser sondage avec NexGuard
  - `/communaute question` — Utiliser question avec NexGuard
  - `/communaute idee` — Utiliser idee avec NexGuard
  - `/communaute suggestion` — Utiliser suggestion avec NexGuard
  - `/communaute vote` — Utiliser vote avec NexGuard
  - `/communaute evenement` — Utiliser evenement avec NexGuard
  - `/communaute agenda` — Utiliser agenda avec NexGuard
  - `/communaute rappel` — Utiliser rappel avec NexGuard
  - `/communaute remerciement` — Utiliser remerciement avec NexGuard
  - `/communaute bienvenue` — Utiliser bienvenue avec NexGuard
  - `/communaute regles` — Utiliser regles avec NexGuard
  - `/communaute roles` — Utiliser roles avec NexGuard
  - `/communaute salons` — Utiliser salons avec NexGuard
  - `/communaute membres` — Utiliser membres avec NexGuard
  - `/communaute serveur` — Utiliser serveur avec NexGuard
  - `/communaute anniversaire` — Utiliser anniversaire avec NexGuard
  - `/communaute presentation` — Utiliser presentation avec NexGuard
  - `/communaute activite` — Utiliser activite avec NexGuard
  - `/communaute top` — Utiliser top avec NexGuard
  - `/communaute participation` — Utiliser participation avec NexGuard
  - `/communaute defi` — Utiliser defi avec NexGuard
  - `/communaute entraide` — Utiliser entraide avec NexGuard
  - `/communaute faq` — Utiliser faq avec NexGuard
  - `/communaute contact` — Utiliser contact avec NexGuard
  - `/communaute aide` — Utiliser aide avec NexGuard

## Module release

- **/version** — Version actuelle de NexGuard
- **/updates** — Voir les prochaines mises à jour annoncées
- **/changelog** — Historique des mises à jour NexGuard

## Module update-announcements

- **/updateannonces** 🔒 — Configurer les annonces automatiques des versions
  - `/updateannonces activer` — Choisir le salon des annonces
  - `/updateannonces desactiver` — Désactiver les annonces automatiques
  - `/updateannonces statut` — Afficher la configuration actuelle
  - `/updateannonces publier` — Publier maintenant la version actuelle, sans mention

## Module automod

- **/automod** 🔒 — Configurer la modération automatique NexGuard
  - `/automod activer` — Activer les filtres de liens et insultes
  - `/automod desactiver` — Désactiver les filtres
  - `/automod statut` — Afficher la configuration
  - `/automod staff` — Exempter un rôle du filtre
  - `/automod mot` — Ajouter un terme interdit
  - `/automod retirermot` — Retirer un terme interdit

## Module administration

- **/administration** — Ouvrir le panel de gestion NexGuard
- **/adminisitration** — Alias du panel administration NexGuard
- **/admincredit** — Crédit personnel réservé au compte autorisé

## Module v9

- **/module** — Activer ou désactiver un module ou une commande
  - `/module configurer` — Régler un module
  - `/module commande` — Activer ou désactiver une commande précise
  - `/module statut` — Voir les modules désactivés
- **/securite** — Protection anti-raid V9
  - `/securite configurer` — Configurer anti-raid et anti-spam
  - `/securite statut` — État des protections
- **/argent** — Économie V2
  - `/argent transfert` — Envoyer des pièces
  - `/argent boutique` — Voir les objets disponibles
  - `/argent acheter` — Acheter un objet
- **/niveaux** — Niveaux et récompenses
  - `/niveaux profil` — Voir le niveau
  - `/niveaux role` — Définir un rôle de récompense
  - `/niveaux classement` — Classement XP
- **/stats** — Statistiques NexGuard du serveur
- **/suggestion** — Créer une suggestion avec votes
- **/giveaway** — Concours et tirages
  - `/giveaway creer` — Lancer un concours
  - `/giveaway terminer` — Terminer un concours
- **/sauvegarde** — Exporter ou importer la configuration du serveur
  - `/sauvegarde exporter` — Recevoir la configuration JSON
  - `/sauvegarde importer` — Restaurer une configuration
- **/ticketv2** — Gérer un ticket existant
  - `/ticketv2 attribuer` — Assigner un membre du staff
  - `/ticketv2 priorite` — Définir la priorité
  - `/ticketv2 fermer` — Fermer avec motif
  - `/ticketv2 statut` — Voir les détails du ticket

## Module server-generator

- **/generermonserveur** — Créer un serveur adapté à 320+ formulations, sans API
- **/codeserveur** — Installer la structure officielle NexGuard avec un code dédié
- **/prompts** — Publier le catalogue interactif des 320 exemples
  - `/prompts panel` — Publier le panel des exemples
- **/reglement** — Configurer le règlement publié par NexGuard
  - `/reglement modifier` — Modifier le règlement du serveur
- **/suggestions** — Installer le panel de suggestions dans un salon
  - `/suggestions panel` — Publier un panel de suggestions

## Module reaction-roles

- **/rolesreaction** — Configurer les rôles à obtenir avec des boutons
  - `/rolesreaction ajouter` — Ajouter un rôle au panel
  - `/rolesreaction retirer` — Retirer un rôle du panel
  - `/rolesreaction publier` — Publier ou mettre à jour le panel
  - `/rolesreaction liste` — Voir les rôles disponibles

## Module v10

- **/maintenance** — Annonce officielle sur tous les serveurs (propriétaire du support uniquement)
- **/avis** — Avis et évaluations de NexGuard
  - `/avis panel` — Publier le panel pour donner un avis
  - `/avis statistiques` — Afficher les statistiques des avis
  - `/avis consulter` — Voir les derniers avis (support officiel uniquement)
  - `/avis reception` — Définir le salon officiel de réception des avis

## Module bump

- **/bump** — 🌍 World Bump : diffuser votre serveur dans le réseau NexGuard
  - `/bump configurer` — Activer le réseau dans un salon (administrateurs)
  - `/bump rappels` — Activer ou désactiver les rappels automatiques (administrateurs)
  - `/bump rappelsrole` — Retirer la mention de rôle des rappels (administrateurs)
  - `/bump envoyer` — Publier votre serveur dans les autres salons World Bump
  - `/bump statistiques` — Consulter les statistiques et le prochain bump
  - `/bump classement` — Voir le classement des serveurs participants
  - `/bump desactiver` — Quitter le réseau World Bump (administrateurs)
  - `/bump aide` — Commandes populaires et guide World Bump

## Module health

- **/diagnostic** — Vérifier la configuration et les permissions de NexGuard
- **/botstats** — Statistiques et état de fonctionnement du bot

## Module control-center

- **/centre** — Centre de contrôle interactif de NexGuard
- **/auditserveur** — Audit rapide des permissions et de la sécurité
- **/etatmodules** — Voir les modules et les commandes désactivés

## Module onboarding

- **/demarrage** 🔒 — Guide pratique pour configurer NexGuard, réservé à la gestion du serveur

## Module extra

- **/unban** 🔒 — Débannir un utilisateur
- **/nick** 🔒 — Changer le surnom d’un membre
- **/salon** 🔒 — Gérer le salon : verrouiller, mode lent, sujet, renommer, créer, supprimer, infos
  - `/salon verrouiller` — Verrouiller le salon actuel
  - `/salon deverrouiller` — Déverrouiller le salon actuel
  - `/salon modelent` — Définir le mode lent
  - `/salon sujet` — Modifier le sujet du salon
  - `/salon renommer` — Renommer le salon actuel
  - `/salon creer` — Créer un salon texte
  - `/salon supprimer` — Supprimer le salon actuel
  - `/salon info` — Informations sur un salon
- **/role** 🔒 — Gérer les rôles : ajouter, retirer, créer, supprimer, infos
  - `/role ajouter` — Ajouter un rôle à un membre
  - `/role retirer` — Retirer un rôle à un membre
  - `/role creer` — Créer un rôle
  - `/role supprimer` — Supprimer un rôle
  - `/role info` — Informations sur un rôle
- **/avatar** — Afficher le lien de l’avatar
- **/uptime** — Durée de fonctionnement
- **/botinfo** — Informations sur NexGuard
- **/say** 🔒 — Faire parler le bot
- **/poll** 🔒 — Créer un sondage
- **/remind** — Créer un rappel personnel
- **/purgewarnings** 🔒 — Effacer les avertissements
- **/xpadd** 🔒 — Ajouter de l’XP
- **/xpremove** 🔒 — Retirer de l’XP
- **/xpreset** 🔒 — Réinitialiser l’XP
- **/ticketadd** 🔒 — Ajouter un membre au ticket
- **/ticketremove** 🔒 — Retirer un membre du ticket
- **/ticketclaim** — Prendre en charge le ticket
- **/ticketrename** — Renommer le ticket
- **/ticketlist** 🔒 — Afficher les tickets actifs
- **/stafflist** — Afficher le rôle du staff
- **/configview** 🔒 — Voir les réglages NexGuard
- **/setprefix** 🔒 — Définir une étiquette de serveur
- **/servericon** — Lien de l’icône du serveur
- **/membercount** — Nombre de membres
- **/outils** — Outils : hasard, règles, messages, statistiques et état du bot
  - `/outils random` — Nombre aléatoire
  - `/outils coinflip` — Pile ou face
  - `/outils choose` — Choisir une option
  - `/outils eightball` — Réponse ludique
  - `/outils timestamp` — Afficher la date et l’heure UTC
  - `/outils rules` — Afficher les règles du serveur
  - `/outils setrules` — Définir les règles (Gérer le serveur)
  - `/outils setwelcome` — Message de bienvenue (Gérer le serveur)
  - `/outils setgoodbye` — Message de départ (Gérer le serveur)
  - `/outils ticketstats` — Statistiques des tickets (Gérer les salons)
  - `/outils warnstats` — Statistiques des avertissements (Modérer les membres)
  - `/outils health` — État du bot
