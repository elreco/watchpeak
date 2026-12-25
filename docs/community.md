# Profils, discussions et reprise des avis

La [migration communautaire](../supabase/migrations/20261225211440_community_profiles_and_discussions.sql) s’applique après les migrations existantes. Appliquer ensuite la [migration des avatars](../supabase/migrations/20261225221758_community_avatars.sql) avant de déployer le sélecteur. Chaque membre peut choisir son initiale ou une illustration dans les six couleurs du profil depuis `/profile#avatar`. Seuls le nom du motif et la couleur sont enregistrés. Les images sont rendues en SVG dans l’application. Les anciens profils gardent leur initiale et leurs réglages de visibilité.

Une installation neuve fonctionne sans export de l’ancien site. Le navigateur utilise la clé publique Supabase et les fonctions `wp_community_page` et `wp_community_change`. Les tables de `wp_social` ne sont pas accessibles directement par les visiteurs.

## Ce qui est visible

- `/community` permet de rechercher un pseudo et de retrouver les derniers commentaires publics. `/members/<pseudo>` affiche les informations que la personne a choisi de partager. Les pages de la communauté portent la directive `noindex`.
- `/profile` permet de choisir son pseudo, sa couleur, sa bio et la visibilité de ses notes. Les notes d’un nouveau profil sont masquées par défaut. Un profil privé disparaît de la recherche et ses commentaires publics sont masqués. Les réponses d’autres membres restent accessibles.
- Un commentaire peut exister sans note et inversement. Seule la table `wp_votes` alimente les notes et les moyennes. Changer la visibilité du profil agit sur l’association publique au pseudo. Les notes marquées privées restent exclues des moyennes publiques.
- Chaque fil concerne un titre ou un épisode. Les réponses restent sur la même cible, jusqu’à huit niveaux. Chaque compte peut choisir une réaction par message, en changer ou la retirer. Le signalement est confidentiel. Le bouton spoiler masque le texte à l’écran, mais ne rend pas le contenu privé.

## Modération

Les signalements sont enregistrés dans `wp_social.reports`. Un administrateur peut consulter les messages signalés dans l’éditeur SQL privé. Il n’y a pas de retrait automatique au nombre de signalements.

```sql
select c.id, c.title_id, c.season, c.episode, c.body,
       count(*) as reports, max(r.created_at) as latest
from wp_social.reports r
join wp_social.comments c on c.id = r.target
where not c.moderated and c.body is not null
group by c.id
order by latest desc;
```

Après examen, passer `moderated` à `true` pour le seul identifiant concerné. Repasser cette valeur à `false` rétablit les règles de visibilité du membre. Les suppressions faites par l’auteur effacent le contenu, son rattachement à l’auteur et les réactions. La structure du fil permet toujours de lire les réponses.

## Import facultatif depuis l’ancien Watch Peak

Utiliser Node 24 et un dossier hors dépôt, hors serveur web et hors image de déploiement. Conserver uniquement les fichiers nécessaires le temps de l’opération.

```sh
umask 077
PRIVATE_DIR="$(mktemp -d)"
```

1. Exécuter [la requête de lecture](../scripts/export-legacy-comments.sql) sur la source. Écrire le résultat complet dans `legacy.json` sous la forme `{"rows":[...]}`. Vérifier le nombre de textes non vides et la pagination. Les anciens boutons « utile » et « pas utile » des profils publics deviennent les réactions correspondantes. Les avis hérités sont des messages de premier niveau.
2. Préparer `users.json`, un tableau des UUID des comptes de destination. L’import exige une correspondance exacte pour chaque auteur et chaque réaction. Aucun rapprochement par nom, pseudo ou adresse électronique.
3. Préparer `tmdb.json` et `maze.json`, chacun sous forme d’un tableau JSON des lignes du [catalogue des notes](legacy-votes.md). Les titres, films d’une collection et épisodes suivent les mêmes règles de rapprochement. L’import s’arrête si une cible reste incertaine.
4. Si la numérotation a changé, documenter chaque exception vérifiée dans `overrides.json`. Le tableau facultatif contient des entrées au format `{"from":"tv/42/1/2","title":"series-tt1234567","season":1,"episode":3,"evidence":"Identifiants et dates vérifiés dans les deux catalogues"}`. Cet exemple est fictif. Une exception ne peut pas remplacer une correspondance déjà résolue.
5. Renseigner `PROJECT_REF` avec la référence du projet Supabase de destination. Vérifier les effectifs du premier passage avant de générer le plan.

```sh
node scripts/legacy-comments.ts "$PRIVATE_DIR" "$PROJECT_REF"
node scripts/legacy-comments.ts "$PRIVATE_DIR" "$PROJECT_REF" --write-plan
```

Le plan `comments.json` est créé en mode 0600, sans écrasement. Sur le serveur de confiance qui possède `SUPABASE_URL` et `SUPABASE_SECRET_KEY`, renseigner `DIGEST` avec l’empreinte SHA-256 affichée. La cible et l’empreinte doivent correspondre au plan relu.

```sh
node scripts/restore-comments.ts --check "$DIGEST" < "$PRIVATE_DIR/comments.json"
node scripts/restore-comments.ts --apply "$DIGEST" < "$PRIVATE_DIR/comments.json"
node scripts/restore-comments.ts --check "$DIGEST" < "$PRIVATE_DIR/comments.json"
```

Chaque lot de 400 avis au maximum est transactionnel. L’identifiant d’origine empêche les doublons lors d’une reprise. Un second passage ne remplace ni les modifications des membres ni les suppressions. Le contrôle final doit indiquer `pending: 0`. Contrôler aussi les pages publiques avec une session anonyme puis supprimer les fichiers de travail.

Les avis privés ou à visibilité restreinte restent réservés au propriétaire dans **Mon profil → Privés**, même si le profil devient public. Faute de pseudo public utilisable, un pseudo aléatoire est attribué. Pour les profils publics importés, les seules notes affichées par défaut sont les notes actuelles, non privées, encore identiques à celles d’un avis public importé. La valeur historique sert à cette vérification uniquement. Aucune note n’est créée ni restaurée par cet import.
