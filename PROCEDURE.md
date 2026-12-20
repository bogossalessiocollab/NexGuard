# NexGuard V20 — Démarrage, redémarrage, retour arrière

## Sur le PC (Windows)
1. `configurer-token.bat` : ouvre `.env` dans le Bloc-notes ; colle `DISCORD_TOKEN=` et `CLIENT_ID=` (optionnel : `GUILD_ID=` pour enregistrer les commandes sur un seul serveur de test, instantané). Ne partage jamais ce fichier.
2. `installer.bat` : `npm install`, `npm run check`, `npm test`.
3. `demarrer.bat` : lance le bot et le relance automatiquement 10 s après un arrêt ou un plantage. Fermer la fenêtre = arrêter le bot.
4. Facultatif : `demarrage-auto-windows.bat` lance le bot à chaque ouverture de ta session Windows.

⚠️ Une seule instance à la fois : si le bot tourne chez un hébergeur, ne lance pas `demarrer.bat` sur le PC (sinon chaque commande répond deux fois).

## Chez l'hébergeur (bot allumé même PC éteint)
- Envoyer `NexGuard-V20-hebergeur.zip` (code sans node_modules ni .env) dans le gestionnaire de fichiers, le décompresser.
- Démarrage : Node.js 22, fichier principal `src/index.js` (ou commande `npm start`).
- Variables : `DISCORD_TOKEN`, `CLIENT_ID` (et `GUILD_ID` si besoin) dans les variables du panneau, ou dans un fichier `.env` créé directement sur l'hébergeur.
- Le dossier `data/` contient toutes les données (state.json + state.json.bak). Le télécharger régulièrement comme sauvegarde.

## Retour arrière
- `NexGuard-V20.0-original` = l'archive V20 telle que reçue, sans mes modifications.
- Pour V19 : remettre le code V19 et garder le même dossier `data/` (format compatible, aucune donnée supprimée).
- Toujours arrêter l'instance en cours avant d'en démarrer une autre.

## Portail développeur Discord (à vérifier une fois)
Bot → Privileged Gateway Intents : activer **Server Members Intent** et **Message Content Intent** (utilisés par l'anti-raid, l'XP, l'automod et /staffplus effectifs). Sans eux, la connexion échoue avec « Used disallowed intents ».
Permissions du bot : Voir les salons, Envoyer des messages, Gérer les messages, Gérer les salons, Gérer les rôles, Modérer les membres, Expulser, Bannir, Ajouter des réactions.

## Wispbyte (hébergement actuel) — mises à jour par GitHub
- Serveur « NexGuard » #65e6f883 (FREE-EU-RO-39), image nodejs_22, démarrage par `index.js` à la racine.
- À chaque démarrage, `index.js` récupère la dernière version de https://github.com/bogossalessiocollab/NexGuard (branche main), lance `npm install`, puis démarre `src/index.js`.
- `.env` (token), `data/` (données des serveurs) et `node_modules` ne sont jamais modifiés par la mise à jour.
- Publier une mise à jour : pousser sur main. Depuis la V30, le bot vérifie GitHub toutes les 10 minutes et redémarre tout seul pour installer la nouvelle version (src/auto-update.js). Le patch note (src/release.js) est publié automatiquement sur tous les serveurs.
- En cas de besoin, « Redémarrer » sur wispbyte.com fait la même chose immédiatement (possible depuis un téléphone).
- Couper la mise à jour automatique : ajouter `NEXGUARD_AUTO_UPDATE=0` dans Configuration → Environnement.
- Sauvegardes : data/archive-*.tar.gz (créée avant la V21). Faire « Compresser » sur data/ avant chaque grosse mise à jour.
- Compte gratuit : se connecter à wispbyte.com au moins une fois toutes les 2 semaines.

## Historique
- 06/12/2026 : V20 en ligne (100 commandes), puis V21 en ligne via GitHub (95 commandes, « NexGuard connecté : nexguard#5098 »).
- 20/12/2026 : V30 publiée sur GitHub (V25 + V26 + outils du staff, mise à jour automatique). À installer par un redémarrage sur Wispbyte.
