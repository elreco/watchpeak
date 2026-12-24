# Restaurer les anciennes notes Watch Peak

Les deux scripts s’exécutent sous Node 24. Leur exécution est manuelle, hors du serveur HTTP et des tâches planifiées. Les données individuelles restent dans un dossier privé hors dépôt, créé avec `umask 077` et `mktemp -d`. Ne pas les mettre dans une image de déploiement.

## Préparer les données

Utiliser des exports cohérents et paginés, puis vérifier les effectifs côté source. Les entrées attendues sont les suivantes.

| Fichier              | Contenu                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source.json`        | Objet avec les tableaux `title`, `episode` et `profiles`. Les notes de `title_reviews` et `episode_reviews` fournissent `user_id`, `tmdb_tv_id`, `media_type`, `rating`, `updated_at` avec fuseau. Les épisodes ajoutent `season_number`, `episode_number` et `movie_id` (0 pour une série). Chaque profil fournit uniquement `id` et `is_private`. |
| `current.json`       | Tableau des UUID des comptes de destination.                                                                                                                                                                                                                                                                                                        |
| `account-proof.json` | Tableau de paires `[ancienUUID, nouvelUUID]`, vide par défaut. Réserver les exceptions aux identités vérifiées des deux côtés et uniques dans chaque base. Ne jamais rapprocher deux pseudos.                                                                                                                                                       |
| `before.json`        | Tableau des lignes déjà présentes dans `wp_votes` en destination.                                                                                                                                                                                                                                                                                   |
| `tmdb.ndjson`        | Une ligne par réponse vérifiée, au format `["tv/ID" ou "movie/ID", saisons, statutHTTP, identifiantIMDb, épisodes]`.                                                                                                                                                                                                                                |
| `maze.ndjson`        | Une ligne par série, au format `[ID_TMDB, statutHTTP, ID_TVmaze, identifiantIMDb, épisodes]`. Vérifier l’identité de la série par IMDb ou par l’identifiant TVDB commun.                                                                                                                                                                            |
| `fallback.ndjson`    | Facultatif. Séries absentes de TVmaze que l’application affiche via Trakt. Même format, avec ID Trakt et correspondance exacte des identifiants IMDb et TMDB.                                                                                                                                                                                       |

Un épisode du catalogue est un tableau `[saison, numéro, dateISO ou null, titre, idÉpisode]`. Si une traduction est nécessaire, vérifier le même identifiant d’épisode, le numéro et la date. Les fichiers de catalogue contiennent uniquement des métadonnées publiques. Les statuts 404 sont tolérés. Toute autre erreur de collecte doit être résolue avant l’import.

## Contrôler et exécuter

Appliquer la [migration](../supabase/migrations/20261224170137_import_legacy_votes.sql) après les précédentes migrations. La préparation ne sollicite aucune base. Vérifier la répartition des lignes et l’identité des comptes avant de produire le plan.

```sh
node scripts/legacy-votes.ts "$PRIVATE_DIR" "$PROJECT_REF"
node scripts/legacy-votes.ts "$PRIVATE_DIR" "$PROJECT_REF" --write-plan
```

Le second appel crée `plan.json` en mode 0600, sans écrasement, et affiche son empreinte SHA-256. Sur une machine de confiance dotée de `SUPABASE_URL` et `SUPABASE_SECRET_KEY`, renseigner `DIGEST` avec cette empreinte vérifiée et exécuter le contrôle en lecture seule. La cible doit correspondre au projet inscrit dans le plan.

```sh
node scripts/restore-votes.ts --check "$DIGEST" < "$PRIVATE_DIR/plan.json"
node scripts/restore-votes.ts --apply "$DIGEST" < "$PRIVATE_DIR/plan.json"
node scripts/restore-votes.ts --check "$DIGEST" < "$PRIVATE_DIR/plan.json"
```

Le premier contrôle montre les lignes manquantes. L’import ajoute des lots de 400 et relit les deux tables pour vérifier les valeurs et leur confidentialité. En cas d’interruption, relancer le contrôle avec le même plan pendant la fenêtre de migration. Une note modifiée en destination interrompt la reprise. Ne pas rejouer le plan après une suppression volontaire par un utilisateur. Le contrôle final doit indiquer `pending: 0`. Supprimer les exports et copies temporaires après vérification.

Les notes privées restent exclues des agrégats. Les films notés dans une collection sont rattachés au film. La dernière note connue prévaut, avec priorité aux votes déjà présents en destination. Les anciennes versions et les cibles incertaines sont accessibles au propriétaire dans **Mon compte → Notes archivées · CSV**. Les motifs enregistrés sont `superseded`, `existing` et `unmapped`. Les exports n’incluent ni les textes des avis ni les données de connexion.
