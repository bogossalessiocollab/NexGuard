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

## Wispbyte (hébergement actuel)
Serveur « NexGuard » #65e6f883 (FREE-EU-RO-39). Image Docker nodejs_22, JS_FILE = src/index.js, User Uploaded Files = 1.
Le token se met dans Configuration → Environnement (fichier /.env) ; le bot charge ce fichier au démarrage.
Mise à jour : arrêter, sauvegarder data/, importer le nouveau zip, décompresser, redémarrer.
