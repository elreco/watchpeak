# API et MCP de Watch Peak

Teste les appels dans la [console](https://www.watchpeak.app/api) ou importe la [spécification OpenAPI 3.0](https://www.watchpeak.app/openapi.json). La console propose cURL, JavaScript et Python. Pour voir le résultat de tes calculs sans envoyer de données, ouvre [la démo locale de Studio](https://www.watchpeak.app/api#analyze_ratings) et modifie les notes.

Recherche un titre puis consulte ses notes par plateforme avec `audience_ratings`. Pour obtenir uniquement les moyennes des membres Watch Peak, utilise `community_ratings`. Ces deux outils excluent les identités individuelles et les réponses aux sondages.

## Premier appel sans compte

```sh
curl -sS 'https://www.watchpeak.app/v1/titles?q=Breaking%20Bad'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747?season=1&source=IMDb'
curl -sS 'https://www.watchpeak.app/v1/ratings/series-tt0903747'
```

Le premier appel donne l’identifiant `series-tt0903747`. Le deuxième liste les notes du titre dans `ratings` et les saisons dans `seasons`. Le troisième limite la réponse à IMDb et inclut les épisodes de la saison 1. Le dernier conserve le format historique des notes Watch Peak, avec `overall` et `episodes`.

- `average` donne la moyenne des plateformes sélectionnées sur 10. Chaque plateforme compte une fois. `score` est sa note sur 10, `raw` sa valeur d’origine, `votes` le nombre de notes et `distribution` leur répartition si disponible. Les avis positifs de Steam sont exprimés dans `percent` et restent hors moyenne.
- Pour un jeu, [`source=Metacritic`](https://www.watchpeak.app/v1/audience/game-1245620?source=Metacritic) sélectionne la note des joueurs PC sur 10, avec son nombre de notes et le lien vers cette édition. La note de la presse est exclue. Avec MCP, utilise `audience_ratings` avec `{"id":"game-1245620","source":"Metacritic"}`. Si cette édition est indisponible ou sa diffusion désactivée, `ratings` est vide et `average` vaut `null`.
- Une note absente vaut `null`. Un nombre de notes inconnu vaut également `null`. Une source sans données peut manquer dans la liste. Watch Peak figure dans la réponse globale même sans note.
- Passe `season` pour lire jusqu’à 50 épisodes dans `episodes`. Si `nextOffset` est renseigné, reprends sa valeur dans `offset` en conservant la saison et la source. Une moyenne d’épisode ne tient compte que des sources qui ont noté cet épisode.
- `url` ouvre la fiche. Si `watchUrl` est renseigné, il mène à la rubrique des offres en France. La disponibilité varie selon la plateforme et la saison.

| REST | Outil MCP | Entrée | Accès |
| --- | --- | --- | --- |
| `GET /v1/titles` | `find_titles` | `q` de 1 à 100 caractères. La recherche distante commence à 2 caractères. Sans requête en REST, le site renvoie sa sélection. | Gratuit |
| `GET /v1/audience/{id}` | `audience_ratings` | `id`, puis `source`, `season` et `offset` facultatifs | Gratuit |
| `GET /v1/ratings/{id}` | `community_ratings` | `id` obtenu par la recherche | Gratuit |
| `POST /v1/analyze` | `analyze_ratings` | `scores` de 1 à 500 notes de 1 à 10. Utiliser `null` pour une absence. Au moins une valeur numérique. | Studio |
| `POST /v1/compare` | `compare_titles` | `ids` de 2 à 5 identifiants distincts et `includeAudience` facultatif | Studio |
| `GET /v1/history/{id}` | `community_history` | `id` du titre | Studio |

## Installer MCP

Utilise le transport HTTP Streamable à l’adresse `https://www.watchpeak.app/mcp`. Le serveur traite chaque POST sans créer de session persistante. Un client HTTP direct doit accepter `application/json, text/event-stream`. Dans Claude Code, ajoute cette configuration à `.mcp.json`.

```json
{
  "mcpServers": {
    "watchpeak": {
      "type": "http",
      "url": "https://www.watchpeak.app/mcp"
    }
  }
}
```

Dans Codex, ajoute la section suivante à `~/.codex/config.toml`.

```toml
[mcp_servers.watchpeak]
url = "https://www.watchpeak.app/mcp"
```

Relance le client et essaie cette demande.

> Trouve Breaking Bad avec find_titles, puis appelle audience_ratings avec season=1. Compare les notes de chaque épisode sur IMDb et Watch Peak. Indique les valeurs manquantes.

Pour Studio, le [configurateur MCP](https://www.watchpeak.app/api#mcp) fournit les variantes avec la variable d’environnement `WATCHPEAK_KEY`. Transmets la clé à chaque requête, y compris à la découverte des outils. Le serveur vérifie les droits à chaque exécution Studio.

## Intégrer Studio

Une fois abonné, crée ta clé dans [Mon espace](https://www.watchpeak.app/workspace#studio). Copie-la dès la création dans le gestionnaire de secrets de ton serveur. Chaque création remplace la précédente. Seule l’empreinte est conservée. Évite les URL, le JavaScript distribué à tes utilisateurs et les fichiers versionnés. Voici trois appels à lancer après avoir défini `WATCHPEAK_KEY` dans ton environnement.

```sh
curl -sS 'https://www.watchpeak.app/v1/analyze' \
  -H "Authorization: Bearer $WATCHPEAK_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"scores":[9,7.5,null,8,9,10]}'

curl -sS 'https://www.watchpeak.app/v1/compare' \
  -H "Authorization: Bearer $WATCHPEAK_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"ids":["series-tt0903747","series-tt0944947"],"includeAudience":true}'

curl -sS 'https://www.watchpeak.app/v1/history/series-tt0903747' \
  -H "Authorization: Bearer $WATCHPEAK_KEY"
```

L’analyse calcule la moyenne, la médiane, l’écart-type de population, le meilleur épisode, la plus longue suite à partir de 8 et le meilleur trio consécutif. Les positions commencent à 1. Une valeur manquante interrompt les suites sans entrer dans la moyenne. Les seuils de la grille s’appliquent après arrondi au dixième.

La comparaison conserve l’ordre envoyé. Avec `includeAudience` à `true`, chaque titre inclut aussi `audience.average` et `audience.ratings` pour comparer les plateformes. Elle sépare note du titre, nombre de votes, nombre d’épisodes notés et meilleur épisode. L’historique renvoie au plus 365 relevés, du plus récent au plus ancien, pour les jours de modification avec au moins cinq votants. Il ne reconstitue pas les jours manquants.

## Quotas et erreurs

Chaque adresse IP peut faire 60 requêtes par minute sur l’ensemble de l’API et de MCP. Le forfait Studio comprend 200 000 appels par mois UTC. Une comparaison compte pour un appel, quel que soit le nombre de titres. Un appel Studio valide consomme une unité à l’autorisation, même si les données sont absentes ou si la lecture échoue ensuite. Les opérations publiques et les paramètres invalides n’entament pas ce quota. Changer de clé conserve le compteur.

Lis `remaining` dans le résultat Studio ou `X-WatchPeak-Remaining` et `X-WatchPeak-Limit` dans les en-têtes REST. En MCP, vérifie aussi `result.isError` et la réponse JSON dans `result.content[0].text`. Une erreur d’outil peut arriver dans une réponse HTTP 200.

| Statut | Que faire |
| --- | --- |
| 400 | Corrige les paramètres et le format du corps JSON. |
| 401 | Fournis un en-tête `Authorization: Bearer wp_…` valide. |
| 403 | Vérifie la clé et ton abonnement Studio. |
| 429 | Respecte `Retry-After` pour la fréquence ou attends le premier jour du mois UTC pour le quota mensuel. |
| 503 | Réessaie progressivement. Évite les boucles automatiques sur les appels payants. |
