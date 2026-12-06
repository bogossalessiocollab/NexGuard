# NexGuard V19.0 — Staff Plus

Nouvelle commande `/staffplus` : `tableau`, `effectifs`, `alerte`, `journal`, `tickets`, `controle`.

## Installation
1. Arrêter le bot.
2. Sauvegarder le dossier `data/` et les secrets de l'hébergeur.
3. Transférer `src/` et `package.json` de l'archive.
4. Lancer `npm install` puis `npm start`.
5. Vérifier la console, `/version`, `/staffplus tableau` et `/staffplus controle`.

## Limites
Discord limite les commandes globales à 100. Le code actuel ne publie que les 100 premières commandes ; les autres ne sont pas disponibles tant qu'elles ne sont pas regroupées. La version V19 ajoute un groupe de sous-commandes sans augmenter de plus d'une le nombre de commandes principales. La V19 n'a pas été testée sur un serveur Discord réel.
