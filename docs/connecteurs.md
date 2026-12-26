# Configurer les notes de Watch Peak

[Schéma](#parcours-des-notes) · [Actualisation](#actualisation-des-notes) · [Accès manquants](#accès-à-configurer) · [Bilan reproductible](#contrôler-les-réponses)

**IMDb** · [Importer directement sur son ordinateur](#imdb-en-local) · [Accès pour un service public](#imdb)

**AlloCiné** · [Accès direct aux fiches et relevés locaux](#allociné) · [Fonctionnement sans clé](#fonctionnement-sans-clé)

Les liens ↗ des fiches ouvrent les plateformes. Seules les lignes qui affichent une valeur fournissent une note. Un identifiant `tt…` permet de rapprocher deux titres et ne prouve rien sur la provenance des chiffres.

| État sur [Watch Peak](https://www.watchpeak.app) | Sources | Prochaine action |
| --- | --- | --- |
| Configurées | TMDB, Trakt, TVmaze, Steam, IGDB, RAWG, AniList, Kitsu et communauté Watch Peak | [Contrôler les réponses](#contrôler-les-réponses) par titre. Les caches, les quotas et la couverture varient. |
| Fichier quotidien | [IMDb](#imdb) · titres et épisodes | [Voir la grille](https://www.watchpeak.app/title/series-tt0903747?source=IMDb). Le flux GraphQL reste facultatif. |
| Fiches directes | [AlloCiné](#allociné) | Notes des spectateurs pour les films et séries identifiés. Chaque installation doit disposer de sa propre autorisation. |
| Jeux PC | [Metacritic](#metacritic) | Liens directs via Steam. La collecte des notes des joueurs se configure séparément. |
| En attente d’identifiants | MyAnimeList | [Configurer les accès](#accès-à-configurer) et vérifier les conditions commerciales. |
| Sources à négocier ou à qualifier | Rotten Tomatoes, Letterboxd, Simkl, OpenCritic et autres | [Examiner les conditions](#autres-sources). Aucune de leurs notes n’est reprise en production. |

## Parcours des notes

```mermaid
flowchart TD
    page["Ouverture d’une fiche ou comparaison"] -->|si visible toutes les 60 s| cache["Fly · une collecte partagée pendant 45 s"]
    cache --> media["TMDB · Trakt · TVmaze"]
    cache --> anime["AniList · Kitsu"]
    cache --> jeux["Steam · RAWG"]
    jeux -->|Lien Steam| metacritic["Metacritic · joueurs PC"]
    metacritic --> valid
    cache -->|Identifiant Steam| igdb["IGDB · édition unique"]
    twitch["Twitch · jeton applicatif"] --> igdb
    igdb -->|joueurs| valid
    imdb["IMDb · fichiers quotidiens"] -->|contrôle toutes les 5 min puis chaque minute après 22 h| idx[("SQLite privé sur Fly")]
    idx --> valid["Titre, édition, saison, épisode et provenance"]
    media --> valid
    anime --> valid
    jeux --> valid
    partners["Optionnels · MyAnimeList, AlloCiné et IMDb GraphQL"] -.-> valid
    valid --> keep[("Dernières notes externes validées sur Fly")]
    keep --> score["Moyenne des notes du public sur 10"]
    keep --> sep["Recommandations Steam à part"]
    votes["Votes des membres"] --> db[("Supabase · agrégats par titre et épisode")]
    db -->|lecture mutualisée 2 min| score
    db --> rest["API et MCP · communauté"]
    score --> publicApi["API et MCP · notes du public par plateforme"]
    sep --> publicApi
    score --> site["Fiches · heatmaps · comparaisons · partages"]
    sep --> site
```

Le serveur interroge les plateformes **à la demande**. Seul l’import IMDb surveille une publication en arrière-plan pendant que la machine tourne. Il n’y a pas de balayage permanent du catalogue. Les fichiers IMDb, le compteur RAWG et les caches externes n’occupent aucune table Supabase.

**Comment lire une note.** Une plateforme compte une fois, quel que soit le nombre de votes. Les notes sur 5 sont multipliées par deux, celles sur 100 divisées par dix. Une note RAWG de 4,25/5 et une moyenne Watch Peak de 8/10 donnent 8,25/10, affiché 8,3. Le pourcentage d’avis positifs sur Steam est présenté à part. Un titre sans note comparable reste sans score. Chaque case de la grille utilise les notes disponibles pour cet épisode uniquement. Les cases absentes ne comptent jamais comme des zéros.

**Votes et tendances.** Les totaux additionnent les votes publiés par les sources incluses. Ils ne mesurent pas une audience unique. Les avis Steam sont comptés séparément. La répartition des votes affiche uniquement les sources qui fournissent les dix classes de notes. Watch Peak la calcule dès cinq votes publics sur le titre, en excluant les épisodes. Les demi-points sont regroupés avec la note entière inférieure.

Les [tendances quotidiennes TMDB](https://developer.themoviedb.org/reference/trending-all) sont relues à la demande toutes les dix minutes et les spectateurs en cours de visionnage sur [Trakt](https://developer.trakt.tv/docs/extended-info) toutes les deux minutes. Le classement commun rapproche les identifiants IMDb pour un même type de média. Il privilégie les titres présents dans les deux listes, puis la somme des rangs la plus basse. Chaque plateforme conserve son propre classement. Le serveur mémorise les identifiants en mémoire vive. Aucune écriture dans Supabase.

## Fonctionnement sans clé

Watch Peak interroge chaque plateforme pour ses propres notes. Les connecteurs, le rapprochement des identifiants, les contrôles de fraîcheur et les calculs sont maintenus dans ce dépôt. Aucun abonnement à un agrégateur de notes n’est nécessaire. Une plateforme peut changer son API ou son quota. Sa panne ne déclenche jamais une lecture de notes chez un autre fournisseur.

| Besoin | Accès direct | En cas de panne ou sans clé |
| --- | --- | --- |
| Films | [Recherche TMDB](https://developer.themoviedb.org/reference/search-movie), [identifiants TMDB](https://developer.themoviedb.org/reference/find-by-id) et Trakt. Watch Peak associe les films par identifiants exacts et réutilise la même requête pour la fiche et sa note. | Sans résultats, la recherche utilise [53 365 titres locaux](../server/movie-index.ts), par titre original ou par identifiant IMDb. Certaines fiches ont seulement un titre et une année. |
| Séries | TVmaze fournit le découpage. Trakt et TMDB le complètent en vérifiant saisons et dates. | Si TVmaze est indisponible, les épisodes identifiés dans Trakt ou TMDB peuvent former la grille. |
| Animés | AniList et [Kitsu](https://hummingbird-me.github.io/api-docs/) reconnaissent la même édition via son identifiant MyAnimeList. | Kitsu peut rechercher un titre si AniList est indisponible. Les huit correspondances TVmaze vérifiées ont priorité pour les épisodes. Ailleurs, jusqu’à six pages Kitsu couvrent le début et la fin. Les autres numéros connus restent sans détails si l’éditeur ne les fournit pas. |
| Jeux | Steam publie directement son catalogue et ses avis. | Les jeux sélectionnés restent consultables sur une instance disposant des métadonnées locales. Lors d’une panne, les derniers avis reçus restent disponibles en cache. |
| Votes et comparaisons | Les votes Watch Peak sont conservés dans Supabase. | Les index de titres, les fichiers de notes et les caches des plateformes restent côté serveur, hors Supabase. |

Le [catalogue](../server/movies.tsv.gz) et les [correspondances AlloCiné](../server/allocine.tsv.gz) contiennent des données structurées [Wikidata sous CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). L’application les lit localement. Le script de maintenance [allocine-links.ts](../scripts/allocine-links.ts) est le seul à interroger Wikidata. Il ne consulte aucune propriété de notation. Les fichiers sont inclus dans le dépôt et l’image Docker. Aucun appel de mise à jour n’est exécuté au démarrage ou lors d’une visite.

Pour reconstruire les deux fichiers, lancer `npm run catalog:index` hors production puis `npm test`. On peut aussi passer un dossier d’exports avec `npm run catalog:index -- ./exports` contenant `P1265.tsv`, `P1267.tsv`, `film-names.tsv` et `film-years.tsv` au format des requêtes du script. Contrôler les volumes et les liens avant publication. Le script rejette les lots incomplets, les correspondances multiples et toute modification des vingt liens de référence.

## Actualisation des notes

Une note vérifiée ne disparaît pas avec le temps. Les délais ci-dessous indiquent quand interroger la source à nouveau. Ils ne limitent pas la durée d’affichage.

- Les fiches et les comparaisons visibles demandent les notes externes **chaque minute**. Le serveur partage la collecte pendant 45 secondes. Une consultation ou un clic sur **Actualiser** peut donc retrouver la même réponse.
- Le serveur conserve la dernière observation de chaque plateforme pour le même titre et le même épisode. Une panne, une réponse partielle ou un cache intermédiaire plus ancien ne remplace pas une valeur connue. Un épisode dont l’identité est ambiguë reste vide. Les relevés Wikidata et les notes de démonstration sont exclus.
- **IMDb** publie un fichier quotidien. Watch Peak vérifie sa disponibilité toutes les cinq minutes, puis chaque minute après 22 heures de publication, tant que la machine tourne. Il remplace l’index uniquement après validation de la nouvelle livraison.
- Les flux partenaires **IMDb et AlloCiné** doivent indiquer quand la plateforme d’origine a confirmé les valeurs. Les autres connecteurs utilisent les en-têtes HTTP `Age` et `Date` quand ils existent. Les horodatages permettent de comparer deux relevés. Les fiches, les partages et les vidéos ne les affichent pas.
- Les moyennes **Watch Peak** sont mutualisées pendant deux minutes. Si Supabase est indisponible, le serveur réutilise la dernière moyenne publique en mémoire. Un résultat vide confirmé retire la moyenne. L’interface affiche alors un tiret et le bouton pour noter.
- Le serveur recalcule les cartes PNG sur demande, avec une minute de cache. Les réseaux sociaux peuvent conserver leur propre copie. Une image ou une vidéo déjà exportée garde ses notes.


## IMDb en local

Après `npm ci`, lancer `npm run imdb:local` avec Node.js 24. Le premier démarrage construit la base, puis ouvre le serveur sur `127.0.0.1:8091`. Le port se règle avec `IMDB_LOCAL_PORT`. La [grille de Breaking Bad](http://127.0.0.1:8091/title/series-tt0903747?source=IMDb) et la [fiche d’Interstellar](http://127.0.0.1:8091/title/movie-tt0816692) fonctionnent sans clé IMDb ni inscription AWS.

Watch Peak lit directement [les fichiers officiels](https://data.imdb.com/non-commercial-datasets/) `title.ratings.tsv.gz` et `title.episode.tsv.gz`. Le premier fournit la moyenne pondérée et les votes. Le second associe les épisodes à leur série par identifiant, saison et numéro. Les positions ambiguës et les identifiants contradictoires sont écartés. Pour un animé représentant une saison, la moyenne de la série entière ne remplace jamais celle de la saison.

| Accès local | Réponse |
| --- | --- |
| [Notes et votes](http://127.0.0.1:8091/api/ratings?id=tt0903747&id=tt0816692) | Entre 1 et 100 paramètres `id=tt…` dans l’ordre demandé. Une note absente vaut `null`. |
| [Épisodes d’une série](http://127.0.0.1:8091/api/episodes?id=tt0903747) | Pour un identifiant de série, les épisodes notés classés par saison et numéro. |
| [État de la base](http://127.0.0.1:8091/api/health) | Date des données (`runDate`), publication du fichier IMDb (`lastUpdate`), import local (`importedAt`), volumes et attribution. |

**Cadence quotidienne.** Tant que le serveur tourne, il vérifie toutes les cinq minutes si IMDb a publié une nouvelle version. À partir de 22 heures après publication, il vérifie chaque minute. Une requête HEAD conditionnelle contrôle la version sans télécharger le fichier. En cas d’erreur réseau, le prochain essai a lieu après cinq minutes. Un fichier inchangé conserve ses dates. `npm run imdb:sync` permet aussi de construire la base séparément. Le serveur déjà ouvert prend en compte son remplacement à la vérification suivante.

La décompression se fait en continu. L’index SQLite privé réside dans `~/.cache/watchpeak/imdb/ratings.sqlite`. Les deux fichiers doivent porter la même date. Une archive incomplète, une date antérieure ou une baisse de plus de 10 % du nombre de notes ou d’épisodes empêche le remplacement. Le serveur continue à utiliser le dernier index validé pendant les interruptions.

Le mode personnel ignore la configuration de la base de production, de la facturation et des comptes. Il conserve les favoris sur l’appareil. Les [conditions d’IMDb](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) réservent ces fichiers à un usage personnel non commercial. Ne pas exposer cette instance sur Internet. Aucun fichier IMDb n’est versionné ou intégré dans l’image Fly. Les cartes de partage, le serveur MCP et les routes publiques `/v1` ne lisent pas l’index personnel.

Information courtesy of IMDb (https://www.imdb.com). Used with permission.

## IMDb

### Affichage sur un service hébergé

Sur Watch Peak, les notes [des épisodes de Breaking Bad](https://www.watchpeak.app/title/series-tt0903747?source=IMDb) et [du film Interstellar](https://www.watchpeak.app/title/movie-tt0816692) proviennent de la dernière livraison quotidienne valide. La fréquence de publication est celle [annoncée par IMDb](https://data.imdb.com/non-commercial-datasets/). Une nouvelle note peut donc apparaître sur IMDb avant d’apparaître ici.

Pour une autre instance, les droits sur les données sont distincts de la licence du code. L’affichage hébergé est désactivé par défaut. Avec les droits couvrant la diffusion, les moyennes et les cartes de partage, régler `IMDB_DAILY_DISPLAY=licensed` côté serveur et lancer la version de production. Les routes de consultation brute restent locales. Configurer `AUDIENCE_SOURCES` pour sélectionner les plateformes diffusées en REST et MCP.

Le serveur ouvre un index SQLite en lecture seule. Au premier démarrage, il commence à servir les autres sources pendant la construction de l’index. Un processus séparé lit directement les deux fichiers IMDb et remplace l’index après validation. Si une réponse GraphQL validée est disponible pour le titre ou ses épisodes, elle a priorité sur le fichier pour toute la fiche. IMDb ne compte jamais deux fois.

Sur [Breaking Bad](https://www.watchpeak.app/title/series-tt0903747?season=5&view=list#episodes), la vue **Liste** ouvre les notes sur IMDb en un clic par épisode. Dans la grille ou la courbe, sélectionner un épisode puis sa ligne **IMDb**. En l’absence d’identifiant fiable, le lien indique la saison et ouvre le guide IMDb de la série quand il est disponible. La consultation ne nécessite aucun compte Watch Peak.

Le fichier quotidien et Trakt peuvent fournir les identifiants. Le serveur vérifie la saison, le numéro, les doublons et les dates disponibles. Les liens ne comptent jamais comme des votes ni comme une source dans la moyenne.

### Flux GraphQL facultatif

Le flux horodaté permet de suivre les mises à jour entre deux publications du fichier quotidien. [IMDb précise que le score est recalculé plusieurs fois par jour](https://help.imdb.com/article/imdb/track-movies-tv/faq-for-imdb-votes/G67Y87TFYYP6TWAV). Une requête instantanée ne permet donc pas de suivre chaque vote.

L’[accès GraphQL officiel](https://data.imdb.com/documentation/api-documentation/getting-access) passe par AWS Data Exchange. [IMDb décrit une cadence quotidienne pour ses produits de données](https://data.imdb.com/). Le [fichier gratuit](https://data.imdb.com/non-commercial-datasets/) est quotidien et réservé à l’usage personnel non commercial. Aucun service GraphQL gratuit hors AWS offrant à la fois un usage commercial autorisé et le délai souhaité n’a été vérifié.

1. Envoyer la demande ci-dessous. Demander un flux direct limité aux notes hors AWS. Préciser la fréquence de mise à jour souhaitée.
2. Obtenir un exemple de film, une série paginée et un épisode récemment diffusé. Comparer les votes, les identifiants et le délai entre la publication et la lecture. Confirmer le droit de calculer des moyennes, d’afficher les crédits et de partager des images.
3. Vérifier le format avec [le connecteur](../server/partners.ts). Régler `IMDB_GRAPHQL_URL` et, si nécessaire, `IMDB_GRAPHQL_TOKEN` sur le serveur. Le jeton est transmis en Bearer. Une URL publique du site IMDb ou une clé AWS seule ne convient pas.
4. Tester [Breaking Bad](https://www.watchpeak.app/title/series-tt0903747) et [Interstellar](https://www.watchpeak.app/title/movie-tt0816692), puis un titre en cours de diffusion. Contrôler les épisodes les plus récents, la pagination et le retrait des notes après une panne.

### Exemple de demande pour une autre instance

Remplacer le nom et le domaine par ceux de votre instance. À copier dans **Use case summary** du [formulaire IMDb](https://help.imdb.com/contact/developer/). Compléter les coordonnées de l’exploitant dans les champs dédiés.

> Watch Peak (https://www.watchpeak.app) is a multilingual open-source ratings comparison site with optional paid features. We are looking for a ratings-only licence for films, series and individual episodes, with delivery outside AWS Data Exchange. Can you offer this directly or refer us to an authorised distributor?
>
> We need IMDb title and episode IDs, season and episode numbers, aggregate ratings, vote counts and the time each value was last verified against IMDb. Our target is to reflect newly published ratings within five minutes. Please distinguish publication cadence from API latency. Can you provide a sample and confirm coverage, quotas, caching, pricing, attribution and rights for public display, derived averages, episode heatmaps and shared images? Our public REST and MCP products would exclude IMDb data.

## AlloCiné

Les fiches en français utilisent un [index local](../server/allocine.ts) de **63 918 films et 7 845 séries**. Chaque correspondance associe un identifiant IMDb à un identifiant AlloCiné du bon type. Une entrée absente ouvre la recherche par titre sur AlloCiné. Les liens ne nécessitent aucune clé. Un tiret indique une note absente et ne modifie ni la moyenne ni le nombre de sources.

Les [conditions d’AlloCiné](https://www.allocine.fr/service/conditions.html) exigent une autorisation préalable écrite pour la réutilisation de ses données. Les notes sont désactivées par défaut. Pour une instance autorisée, le serveur choisit la première configuration disponible dans l’ordre suivant.

- **Fichiers locaux**. Définir `ALLOCINE_RATINGS_DIR` sur un dossier privé hors de la racine publique, monté en lecture seule. Déposer les relevés autorisés dans des fichiers `movie-tt0816692.json` ou `series-tt0903747.json` au [format du flux](#format-des-flux-partenaires), par remplacement atomique. Le connecteur lit le seul fichier demandé, au maximum 16 Kio. Le relevé doit indiquer sa provenance et son horodatage. Watch Peak ne génère pas ces relevés.
- **Flux direct**. Définir `ALLOCINE_FEED_URL` et, si nécessaire, `ALLOCINE_FEED_TOKEN` selon le [format documenté](#format-des-flux-partenaires). Si le dossier local est configuré, le serveur n’appelle jamais le flux, même quand un fichier manque.
- **Fiches du site**. Activer `ALLOCINE_DIRECT=1` pour lire les fiches publiques autorisées. Seuls les identifiants connus sont interrogés, sans recherche par nom. Le serveur vérifie l’URL canonique et le type de titre. Il lit la note et le nombre de votes des spectateurs dans les données structurées du titre. Une seule requête est partagée par fiche pendant deux minutes. Le cache d’AlloCiné peut ajouter un délai. Les pages HTML ne sont pas stockées. Une erreur de lecture laisse les autres sources disponibles.

Les identifiants connus sont vérifiés avant affichage. Seule la moyenne des spectateurs ramenée sur 10 entre dans le score global. Les notes ne sont pas recopiées sur les épisodes. L’ancienne variable `MAVI_API_KEY` est ignorée et peut être retirée des installations existantes.

Relancer le serveur et [contrôler les réponses](#contrôler-les-réponses). Le logo PNG est facultatif dans `public/sources/allocine.png`. Par défaut le nom est accompagné d’un pictogramme de billet.

## Où regarder

Le [connecteur JustWatch](../server/whereToWatch.ts) fournit les offres disponibles en France. Définir côté serveur `JUSTWATCH_WIDGET_KEY`, `JUSTWATCH_IFRAME_KEY` et `JUSTWATCH_WEBPAGE` avec les paramètres de l’intégration partenaire et l’adresse HTTPS du site. La rubrique reste masquée sans configuration.

La recherche utilise l’identifiant IMDb du film ou de la série. Les offres des animés reliés à une série concernent la série entière. Watch Peak conserve les liens de suivi JustWatch, regroupe les plateformes par type d’offre et indique les prix de location et d’achat des films quand ils sont connus. Les réponses sont partagées en mémoire pendant quinze minutes. L’API publique renvoie un lien vers la rubrique de la fiche.

## Accès à configurer

| Priorité | Obtention | Secret serveur et vérification |
| --- | --- | --- |
| MyAnimeList | Ouvrir [API Config](https://myanimelist.net/apiconfig) et récupérer le Client ID d’une application autorisée. Enregistrer une application si nécessaire. Déclarer le site et l’usage prévu. | `MAL_CLIENT_ID` envoyé dans `X-MAL-CLIENT-ID`. Vérifier `mean` et `num_scoring_users` pour [l’animé 16498](https://www.watchpeak.app/title/anime-16498). Les notes MyAnimeList proviennent exclusivement de son API officielle. |

## Sources déjà configurées

| Source | Accès et limites |
| --- | --- |
| [TMDB](https://developer.themoviedb.org/docs/faq) | `TMDB_API_KEY` ou `TMDB_TOKEN`. Films, séries et épisodes. Le rapprochement se fait par identifiant IMDb. Confirmer l’usage commercial avec TMDB. |
| [Trakt](https://developer.trakt.tv/docs/create-an-app) | `TRAKT_CLIENT_ID`. Films, séries et épisodes. L’histogramme nécessite dix effectifs. Les [conditions d’utilisation](https://developer.trakt.tv/docs/api-use-policy) encadrent la redistribution. |
| [TVmaze](https://www.tvmaze.com/api#licensing) | L’API fournit les moyennes et les images. Pour les votes, Watch Peak consulte la [fiche](https://www.tvmaze.com/shows/169/breaking-bad) et une [liste groupée des épisodes](https://www.tvmaze.com/shows/169/breaking-bad/episodes) par série. Le compteur est retenu uniquement si l’identifiant TVmaze et la moyenne concordent. Les échecs laissent la note intacte. Cache en mémoire de deux minutes. Accès public avec attribution CC BY-SA. |
| [Steam](https://partner.steamgames.com/doc/webapi/IUserReviewsService) | Pourcentage de recommandations positives sur les avis renvoyés, toutes langues. Affiché séparément des moyennes sur 10. |
| [IGDB](https://api-docs.igdb.com/) | `IGDB_CLIENT_ID` et `IGDB_CLIENT_SECRET` sur le serveur. [Configurer Twitch](#igdb-et-twitch) et vérifier les notes des joueurs sur [Elden Ring](https://www.watchpeak.app/title/game-1245620). |
| [RAWG](https://rawg.io/apidocs) | `RAWG_KEY`. Pour huit jeux, l’identifiant Steam sélectionne une fiche précise. Le serveur vérifie son identifiant textuel et l’effectif avant de convertir la note sur 5. Lien actif vers RAWG. Aucun score d’un autre éditeur n’est importé depuis RAWG. |
| [AniList](https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/terms-of-use) | GraphQL public, `idMal` puis `averageScore` sur 100. Vérifier les conditions applicables aux services de suivi et le seuil de revenus de 150 USD par mois. |
| [Kitsu](https://hummingbird-me.github.io/api-docs/) | API publique, édition vérifiée par correspondance MyAnimeList puis `averageRating` sur 100. Les métadonnées des épisodes peuvent être disponibles sans leurs notes. |
| Watch Peak | [Supabase et migrations](hosting.md#comptes-et-votes), `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`. La fonction `wp_scores` retourne les agrégats. Une liste vide signifie qu’aucun vote n’est disponible. |

### Metacritic

Le [connecteur direct](../server/metacritic.ts) utilise uniquement le lien de la fiche Steam pour identifier le jeu. Il ouvre la page des joueurs PC, par exemple [Elden Ring](https://www.metacritic.com/game/elden-ring/user-reviews/?platform=pc). La fiche générale peut présenter une autre plateforme. Le [Metascore](https://metacritichelp.zendesk.com/hc/en-us/articles/14482674768791-Are-user-votes-included-in-the-METASCORE-calculations) et le champ numérique de Steam concernent la presse et restent hors du calcul.

- Le lien direct fonctionne sans clé. Pour une installation autorisée à collecter et publier les notes, définir `METACRITIC_DIRECT=1` côté serveur. Si la diffusion est limitée au site, définir aussi `AUDIENCE_SOURCES` avec les seules sources redistribuables via REST, MCP et Studio.
- La plateforme, l’identifiant du jeu, le barème sur 10 et la note visible doivent concorder. Le total doit correspondre à la somme des notes positives, neutres et négatives. Les commentaires et les pages HTML ne sont pas conservés.
- Les requêtes pour un même jeu sont mutualisées pendant deux minutes sur Fly. En cas d’indisponibilité, la dernière note vérifiée de la même édition reste affichée. Sans note validée, le lien reste accessible et ne compte pas dans la moyenne. Sans correspondance Steam, aucun rapprochement par nom n’est tenté.

### IGDB et Twitch

1. Activer la double authentification sur un compte Twitch avec une adresse vérifiée. Enregistrer une [application confidentielle](https://dev.twitch.tv/console/apps) et conserver son secret côté serveur. Les visiteurs n’ont pas besoin de compte Twitch.
2. Configurer les deux variables ci-dessus. Le [connecteur](../server/igdb.ts) utilise le flux [client credentials](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#client-credentials-grant-flow) et partage le jeton en mémoire. Si IGDB refuse un jeton avec le statut 401, il en demande un nouveau et réessaie une fois. Avec `IGDB_TOKEN` à la place du secret, le renouvellement est manuel.
3. Vérifier la correspondance par identifiant Steam dans `external_games`. Le serveur exige une seule fiche IGDB pour cet identifiant et une note avec au moins un vote. Il divise les valeurs sur 100 par dix. Les champs `rating` et `rating_count` correspondent aux joueurs.
4. Le serveur partage la collecte du jeu pendant 45 secondes. Il applique les [limites IGDB](https://api-docs.igdb.com/#rate-limits) par processus, quatre départs par seconde et huit requêtes simultanées au maximum. Mutualiser ce quota avant de multiplier les machines utilisant les mêmes identifiants. Le connecteur ne crée aucune table Supabase.

Les crédits apparaissent dans le pied de page, sur les fiches et dans la méthode. Pour un produit monétisé, vérifier le [partenariat IGDB](https://api-docs.igdb.com/#partnership) auprès de partner@igdb.com.

### RAWG

Le [compteur RAWG](../server/rawg-budget.ts) réserve une tentative avant chaque requête, erreurs comprises, avec un plafond de 600 par journée UTC. Seuls le jour et le nombre d’appels sont conservés dans `~/.cache/watchpeak/rawg-budget.sqlite`. En cas de quota épuisé ou de stockage indisponible, le serveur omet RAWG. Ce compteur est local à une machine. Un remplacement du disque peut le réinitialiser. Plusieurs instances ou d’autres clients de la même clé doivent partager un budget. Le tableau de bord de l’éditeur fait foi.

La [grille RAWG](https://rawg.io/apidocs) affiche une restriction non commerciale sur l’offre gratuite, tandis que le texte en bas de page et l’[article 8.2.1 des conditions API](https://rawg.io/tos_api) prévoient un usage commercial sous plafonds. Vérifier les limites de requêtes (20 000 par période), d’utilisateurs et de pages vues ainsi que les conditions de partage des visuels pour chaque déploiement. La délivrance d’une clé ne confirme pas à elle seule une licence de redistribution.

Quand le cache d’un lot d’épisodes indique au moins une heure, Watch Peak essaie jusqu’aux cinq saisons les plus récentes sur les routes dédiées de TMDB et Trakt. Les données déjà disponibles restent utilisables si cette vérification échoue. Les erreurs de quota ou d’authentification n’entraînent pas cette seconde série de requêtes. Les [caches de Trakt](https://developer.trakt.tv/docs/caching-and-fresh-data) peuvent varier selon les routes.

## Autres sources

| Source | Action avant intégration |
| --- | --- |
| [Rotten Tomatoes](https://www.rottentomatoes.com/help_desk/licensing) | Utiliser le **Business Proposal Form** pour l’accès aux données et aux visuels. Séparer Tomatometer et Popcornmeter, deux pourcentages hors moyenne. |
| OpenCritic, Gameblog, CriticDB et Kritikanstvo | Obtenir un flux sous licence par éditeur, avec identifiants, édition du jeu, plateforme, type de public, échelle, effectif et heure de vérification. Créer l’adaptateur correspondant. |
| [Letterboxd](https://letterboxd.com/api-beta/access/) | Les projets de visualisation sont actuellement exclus des nouvelles demandes ordinaires. Attendre une offre compatible ou un accord spécifique. |
| [Simkl](https://simkl.docs.apiary.io/), Roger Ebert | Vérifier les droits d’affichage, la provenance, l’échelle et la fraîcheur auprès de chaque éditeur avant d’écrire le connecteur. |

## Format des flux partenaires

Ces formats sont **ceux attendus par Watch Peak**. Ils ne constituent pas une documentation officielle des fournisseurs. Si le schéma livré diffère, adapter [server/partners.ts](../server/partners.ts) avant activation. Utiliser une URL HTTPS sans identifiants, paramètres ni fragment. Les redirections sont refusées.

- **IMDb** — POST GraphQL, variables `id` et `after` pour une série, `id` seul pour un film. La réponse doit contenir `data.title.id`, `ratingsSummary.aggregateRating`, `ratingsSummary.voteCount` et une extension `extensions.observedAt` au format ISO 8601 avec fuseau. Elle date la plus ancienne vérification du lot auprès de la source. Pour les épisodes, suivre la sélection exacte de la requête dans le code. Jusqu’à 12 pages de 100, les plus récentes d’abord, avec un budget total de 5,5 secondes. Un épisode manquant ou ambigu reste vide.
- **AlloCiné** — GET avec `imdbId` et `type` (`movie` ou `series`). La réponse JSON reprend les deux champs, un entier positif `allocineId`, puis un bloc `audience` qui comporte `score` sur 5, `count` entier positif et `observedAt` ISO 8601 avec fuseau.
- Pour les deux sources, utiliser une observation vérifiée chez l’éditeur. Ne jamais fabriquer une date à partir de l’heure de réception. Les [tests avec données fictives](../tests/partners.test.ts) donnent des exemples de réponses acceptées et refusées.

## Contrôler les réponses

Pour comparer les connecteurs d’une installation, lancer le bilan depuis le dépôt avec Node.js 24.

```sh
npm run connectors -- https://www.watchpeak.app --bilan
npm run connectors -- https://www.watchpeak.app game-1245620 '--require=IGDB,Steam'
npm run connectors -- https://www.watchpeak.app game-1245620 --require=RAWG,Steam
npm run connectors -- https://www.watchpeak.app game-1245620 game-1086940 --require=Metacritic,Steam
```

Le bilan vérifie trois films, trois séries, trois animés et trois jeux. Chaque colonne de titres compte les fiches où le fournisseur a contribué. La dernière colonne porte sur les épisodes, y compris ceux des animés. La communauté est testée séparément sur la première fiche pour limiter les appels. Un résultat vide est possible avant le premier vote. Les paramètres `--require=IMDb:daily` et `--require=IMDb:graphql` permettent de distinguer les deux modes. Une note quotidienne ne valide jamais le test GraphQL.

Après un déploiement sur un disque vierge, le serveur répond pendant la création de l’index IMDb. Un premier bilan peut donc ne couvrir qu’une partie des titres. Relancer le contrôle après la fin de l’import pour mesurer la couverture stabilisée. Les délais de publication et les épisodes disponibles restent propres à chaque éditeur.

Sur une instance de test, configurer uniquement les variables nécessaires dans un fichier local ignoré par Git. Démarrer avec `npm run dev` puis lancer `npm run connectors` dans un second terminal. Le contrôle utilise les réponses de l’interface et ne lit aucune clé. Vérifier les nombres de votes sur la plateforme, répéter après une minute et contrôler l’absence de repli sur des notes archivées.

```sh
npm run connectors -- https://www.watchpeak.app
npm run connectors -- https://www.watchpeak.app series-tt0903747 --require=IMDb,IMDb:episodes
npm run connectors -- http://127.0.0.1:8080 movie-tt0816692 '--require=AlloCiné'
npm test
npm run build
```

Le contrôle standard indique les sources réellement observées et la couverture des épisodes. L’option `--require` échoue si une source demandée manque sur tout l’échantillon. Tester un seul titre pour rendre la vérification spécifique. Une source absente peut correspondre à un titre non couvert, à un relevé non vérifiable ou à une erreur d’accès.

Pour Fly.io, utiliser [les secrets de l’application](https://fly.io/docs/apps/secrets/). Importer uniquement les nouvelles variables depuis le gestionnaire de secrets au format `NOM=valeur` sur l’entrée standard. Un import peut redémarrer les machines. Définir `FLY_APP` avec le nom de sa propre application et adapter l’URL de test. Ne jamais placer ces valeurs dans le dépôt, le navigateur, une capture ou un message.

```sh
flyctl secrets import -a "${FLY_APP:?}"
flyctl secrets list -a "${FLY_APP:?}"
flyctl checks list -a "${FLY_APP:?}"
npm run connectors -- https://www.watchpeak.app
npm run smoke -- https://www.watchpeak.app
```

Les interfaces publiques [REST et MCP](api.md) proposent les agrégats Watch Peak et le détail des notes du public par plateforme. Les droits de diffusion par API sont à vérifier pour chaque source. Par défaut, `audience_ratings` et les comparaisons enrichies incluent les sources actives. Pour les limiter, définir `AUDIENCE_SOURCES` avec leurs noms séparés par des virgules. La valeur `Watch Peak` limite ces réponses à la communauté. Le mode personnel exclut IMDb de ces réponses.
