# NexGuard V20.0
Base originale V19.0 conservée. Ajout de /staffplus commandes (catalogue des commandes prévues et non publiées), configuration locale .env, scripts Windows et tests.
Node.js 22+ : npm install, npm run check, npm test, npm start.
Conserver les variables DISCORD_TOKEN, CLIENT_ID et éventuellement GUILD_ID ainsi que data/ de l'installation existante. Ne jamais publier les secrets.
Limite de 100 commandes principales : les commandes au-delà restent non publiées. Le catalogue les identifie. Vérification syntaxique et test unitaire réussis ; connexion Discord et installation des dépendances non testées ici.

## Modifications V20 (installation par Claude, 06/12/2026)
- Les 11 commandes qui n'étaient pas publiées (limite de 100) + /random sont regroupées dans **/outils** (12 sous-commandes). Résultat : 100 commandes, toutes publiées, aucune fonction perdue.
- Contrôles de permission ajoutés dans le code pour /outils ticketstats (Gérer les salons) et /outils warnstats (Modérer les membres), auparavant protégés seulement par la visibilité par défaut.
- /help mentionne /outils.
- Nouveaux tests : limite de 100, doublons, limites de 25 options et formats des noms/descriptions, contenu de /outils.
- demarrer.bat relance automatiquement le bot ; configurer-token.bat ; demarrage-auto-windows.bat ; PROCEDURE.md ; COMMANDES.md.
