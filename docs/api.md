# API et MCP de Watch Peak

Teste les appels dans la [console](https://www.watchpeak.app/api) ou importe la [spécification OpenAPI 3.0](https://www.watchpeak.app/openapi.json). La console propose cURL, JavaScript et Python. Pour voir le résultat de tes calculs sans envoyer de données, ouvre [la démo locale de Studio](https://www.watchpeak.app/api#analyze_ratings) et modifie les notes.

Les réponses publiques portent sur la sélection du site et les votes agrégés des membres. Les notes des fournisseurs, les votes des campagnes et les identités des membres sont exclus. Un titre sans vote peut avoir une moyenne `null` et une liste d’épisodes vide.

## Premier appel sans compte

```sh
curl -sS 'https://www.watchpeak.app/v1/titles?q=Breaking%20Bad'
curl -sS 'https://www.watchpeak.app/v1/ratings/series-tt0903747'
```

Le premier appel fournit notamment l’identifiant `series-tt0903747`. Le second renvoie la note globale dans `overall` et les épisodes notés dans `episodes`. Les notes sont sur 10. Les agrégats publics peuvent être mis en cache quelques minutes.

| REST | Outil MCP | Entrée | Accès |
| --- | --- | --- | --- |
| `GET /v1/titles` | `find_titles` | `q` de 1 à 100 caractères. En REST, omettre la requête liste la sélection. | Gratuit |
| `GET /v1/ratings/{id}` | `community_ratings` | `id` obtenu par la recherche | Gratuit |
| `POST /v1/analyze` | `analyze_ratings` | `scores` de 1 à 500 notes de 1 à 10. Utiliser `null` pour une absence. Au moins une valeur numérique. | Studio |
| `POST /v1/compare` | `compare_titles` | `ids` de 2 à 5 identifiants distincts | Studio |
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

Relance le client et demande-lui de chercher Breaking Bad puis de consulter les votes de ses épisodes. Les deux outils publics suffisent. Pour Studio, le [configurateur MCP](https://www.watchpeak.app/api#mcp) fournit les variantes avec la variable d’environnement `WATCHPEAK_KEY`. Transmets la clé à chaque requête, y compris à la découverte des outils. Le serveur vérifie les droits à chaque exécution Studio.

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
  --data '{"ids":["series-tt0903747","series-tt0944947"]}'

curl -sS 'https://www.watchpeak.app/v1/history/series-tt0903747' \
  -H "Authorization: Bearer $WATCHPEAK_KEY"
```

L’analyse calcule la moyenne, la médiane, l’écart-type de population, le meilleur épisode, la plus longue suite à partir de 8 et le meilleur trio consécutif. Les positions commencent à 1. Une valeur manquante interrompt les suites sans entrer dans la moyenne. Les seuils de la grille s’appliquent après arrondi au dixième.

La comparaison conserve l’ordre envoyé. Elle sépare note du titre, nombre de votes, nombre d’épisodes notés et meilleur épisode. L’historique renvoie au plus 365 relevés, du plus récent au plus ancien, pour les jours de modification avec au moins cinq votants. Il ne reconstitue pas les jours manquants.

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
