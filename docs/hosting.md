# Héberger Watch Peak

Utiliser Node.js 24, copier `.env.example` dans `.env` et exécuter `npm ci`, puis `npm run dev`. Le serveur local écoute sur http://127.0.0.1:8080. Sans configuration externe, on peut explorer le catalogue et consulter les sources accessibles sans clé. Le site signale les notes indisponibles.

## Application web installable

Définir `PUBLIC_URL` avec l’origine HTTPS du site. Lancer `npm run build` puis `npm start` et ouvrir `/install`. Le serveur génère le QR code sur place à partir de cette origine. En local, utiliser `http://localhost:8080` ou `http://127.0.0.1:8080`. La commande de développement laisse le service worker désactivé pour éviter de conserver les fichiers de travail.

Servir `/manifest.webmanifest`, `/sw.js` et `/offline` à la racine sans redirection vers la page d’accueil. Respecter les directives de cache du serveur. Le service worker installe une version complète du lecteur en arrière-plan. Fermer les onglets et rouvrir l’application pour passer à la nouvelle version. Une mise à jour ne recharge jamais un formulaire ouvert.

La navigation demande les pages au serveur. En cas de coupure, le lecteur peut afficher les fiches explicitement enregistrées sur l’appareil. Il conserve les notes publiques et la moyenne de chaque épisode dans le stockage local, avec un budget total d’un million de caractères. Les copies restent visibles sur cet appareil après déconnexion. On peut les actualiser ou les retirer depuis la fiche et les supprimer depuis `/offline`. Le navigateur peut aussi libérer cet espace. Les favoris synchronisés, les sessions, les paiements, les commentaires et les brouillons ne font pas partie de cette copie.

## Comptes et votes

Sur un projet Supabase personnel, appliquer tous les fichiers de `supabase/migrations` dans l’ordre. Le premier crée les votes et les agrégats. Le deuxième ajoute les campagnes, la gestion des abonnements et l’historique. Le troisième ajoute la liste privée et sa fonction de synchronisation. Sur une base existante, appliquer uniquement les migrations manquantes. La suppression d’un utilisateur entraîne celle de ses données liées. La migration ne crée et ne supprime aucun utilisateur.

La migration `20261225165807_rating_breakdown.sql` ajoute `wp_score_details`. Elle calcule les moyennes, les effectifs et la répartition des votes publics du titre en une seule lecture. La répartition s’affiche à partir de cinq votes. Les installations qui utilisent encore `wp_scores` conservent les moyennes et les effectifs. Après une mise à niveau, redémarrer le serveur pour activer la nouvelle fonction.

Renseigner `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `PUBLIC_URL` avec l’origine du site, sans chemin. Autoriser son chemin `/auth/callback` dans Supabase Auth. Configurer les fournisseurs OAuth dans son propre projet. Le SDK web Apple utilise un Services ID et la même adresse de retour, enregistrée auprès d’Apple. Le fournisseur doit également accepter le Services ID dans Supabase.

Les membres lancent leur première campagne sur `/workspace`. Le lien privé de découverte donne à toute personne qui le possède accès à la question et aux résultats agrégés. Se connecter pour voter. Les votes sont distincts des notes d’une fiche. Une campagne fermée reste consultable.

### Ma liste

Sans connexion, les titres restent dans le navigateur. À la première connexion sur cet appareil, les anciens favoris rejoignent la liste privée du compte. Ouvrir Watch Peak avec le même compte sur chaque ancien navigateur pour récupérer ses favoris. Un autre compte sur cet appareil ne reçoit pas la liste du précédent. En cas de coupure, les modifications en attente sont conservées dans le navigateur par compte et par titre lorsque le stockage est autorisé. Elles repartent au retour du réseau. Attendre la confirmation avant d’effacer les données du navigateur.

La table `wp_saved_titles` applique les règles d’accès par utilisateur. La fonction `wp_sync_list` vérifie le propriétaire, accepte jusqu’à 100 modifications par appel et renvoie la liste si sa version a changé. Elle conserve les identifiants, les noms, les années et les adresses des affiches, sans les notes. Une consultation à l’ouverture et au retour sur l’onglet suffit pour les fiches. Sur `/watchlist` et `/workspace`, une vérification par minute complète ces lectures tant que la page reste visible. Le menu du compte et la sélection de titres vérifient le compteur à l’ouverture puis toutes les quinze secondes pendant leur affichage. Un instantané par onglet évite de retransmettre les affiches si la liste reste identique. La déconnexion le retire.

### Maîtriser la consommation de Supabase

Les fichiers IMDb, leur téléchargement et les recherches de notes utilisent uniquement le disque du serveur et IMDb. Aucun import de catalogue ne remplit Postgres ou Storage. Le processus d’import ne reçoit aucun identifiant Supabase.

Les moyennes publiques de Watch Peak sont partagées en mémoire pendant deux minutes par titre et par machine, y compris les résultats vides. Les requêtes simultanées partagent la même lecture. Le navigateur reprend la réponse du rendu serveur. Les votes individuels restent propres au membre connecté. Après un vote, seul ce membre relit immédiatement la moyenne. Les méthodes de connexion sont demandées à l’ouverture du formulaire.

Vérifier régulièrement [Usage dans Supabase](https://supabase.com/dashboard) au niveau de l’organisation, puis du projet. Surveiller en priorité le trafic sortant, les journaux, la taille de la base et les utilisateurs actifs. Un cache applicatif réduit les appels à Supabase sans imposer de plafond aux connexions, écritures ou volumes de données.

## Déploiement

Exécuter `npm test` et `npm run build`, arrêter le serveur de développement et lancer `npm start`. Le Dockerfile fournit une image de production. Pour Fly.io, personnaliser le modèle de configuration, créer sa propre application, renseigner l’origine publique et charger les secrets avec Fly Secrets. Déployer avec `fly deploy`. Vérifier `/health`, les liens de connexion, les langues et les routes privées. Les scripts `npm run smoke -- URL` et `npm run seo -- URL` vérifient une instance avec ses connecteurs et Supabase configurés.

Le [mode IMDb hébergé](connecteurs.md#imdb) utilise un cache SQLite remplaçable. Dans `fly.example.toml`, `persist_rootfs = "restart"` permet de réutiliser le cache après un arrêt automatique. Une nouvelle image ou un changement de machine peut déclencher une reconstruction. Prévoir de la place pour deux générations pendant le remplacement. Le service reste disponible pendant la synchronisation.

Sur Fly, le serveur garde les dernières observations publiques des autres connecteurs dans `~/.cache/watchpeak/providers.sqlite`. Le volume des réponses stockées est limité à 24 Mio, hors index et pages SQLite. La capacité du cache détermine quelles fiches sont retirées. Une nouvelle machine peut démarrer avec un cache vide. Les notes personnelles et les moyennes Watch Peak ne vont jamais dans ce fichier. En cas d’erreur de lecture de Supabase, la mémoire du processus peut conserver les derniers résultats publics de 128 titres jusqu’à la prochaine réponse valide.

## Images et vidéos de partage

Le serveur charge les illustrations des fiches auprès des diffuseurs reconnus, les redimensionne et conserve au plus 24 images pendant 30 minutes en mémoire. Aucune image n’est envoyée à Supabase. L’installation de `sharp` nécessite les dépendances optionnelles de la plateforme cible. Sur Fly, le Dockerfile les installe dans l’image Linux.

La route `/ui/share-art/:id` accepte un identifiant de titre. Elle ne reçoit ni URL fournie par le visiteur, ni pseudo, ni accroche. Les personnalisations et l’encodage vidéo restent dans le navigateur. Les cartes publiques de prévisualisation sont produites sur le serveur sans ces personnalisations. Les images absentes laissent la place au titre, aux notes et au dégradé de la marque.

## Paiements facultatifs

Le mode par défaut est gratuit. Ne transmettre aucune clé serveur au navigateur. Les offres sont définies dans `shared/plans.ts`. Créer dans le bac à sable Stripe les prix récurrents en euros correspondants, avec leurs clés de recherche, leur régime fiscal et la catégorie du produit expressément validés par le vendeur. Le code actuel vérifie les prix TTC, la périodicité et les catégories de SaaS personnel ou professionnel. Adapter ces contrôles et les libellés de prix ensemble si nécessaire.

Configurer le portail client avec historique, mise à jour des moyens de paiement et résiliation en fin de période. Désactiver les modifications de tarif non gérées. Envoyer à `/api/billing/webhook` les événements suivants du même compte et du même environnement.

- checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed
- customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
- invoice.paid, invoice.payment_failed, charge.refunded, charge.dispute.created, charge.dispute.closed, radar.early_fraud_warning.created

Charger `SUPABASE_SECRET_KEY`, `STRIPE_RESTRICTED_KEY`, `STRIPE_WEBHOOK_SECRET` et `STRIPE_PORTAL_CONFIGURATION` sur le serveur. La clé Stripe doit pouvoir lire prix, produits, abonnements, factures, paiements de factures, intentions, débits et litiges, créer des clients et ouvrir des sessions Checkout et Portail. Le changement de formule avant paiement exige aussi de pouvoir expirer une session Checkout ouverte. Utiliser une clé restreinte et le secret de signature propre au webhook. Le statut public vérifie le catalogue actif pendant une minute et le serveur revalide chaque tarif avant paiement. Les identifiants client proviennent du compte Supabase authentifié. Le serveur lit l’abonnement et la dernière facture payée avant de donner accès. Un retour dans le navigateur ne prouve aucun paiement.

Dans le bac à sable, activer `WATCHPEAK_CHECKOUT=true` pour tester les quatre parcours, l’abandon, une double soumission, le renouvellement, le paiement différé ou refusé, un remboursement et la résiliation. Vérifier les relances des notifications et les droits en base. Garder la production fermée jusqu’à validation de ces scénarios, de la fiscalité, des conditions, des droits des fournisseurs et des obligations de confidentialité.

Dans Stripe, les métadonnées `service=watchpeak`, `offer` et `entry` sont communes à la session et à l’abonnement. Pour identifier les parcours qui aboutissent, comparer les sessions créées et les abonnements payés par offre et point d’entrée. Le champ `entry` vient d’une liste fermée (accueil, console, espace, campagnes, notes ou tarifs). Il ne contient ni URL libre, ni identifiant de visiteur.

## Déploiement de l’instance officielle

Le [workflow GitHub Actions](../.github/workflows/deploy.yml) installe les dépendances verrouillées sous Node.js 24, exécute les tests et compile le site. Les demandes de fusion s’arrêtent là. Sur `main`, le dépôt officiel vérifie aussi que le commit testé est toujours en tête, déploie sur Fly.io puis vérifie la santé du site et la langue du HTML. Une relance manuelle est disponible dans Actions sur `main`. Pour revenir à une version précédente, annuler le changement dans Git et pousser le correctif sur `main`.

L’environnement GitHub `production` autorise uniquement la branche `main`. Utiliser un jeton de déploiement limité à cette application. Pour le renouveler avant son échéance annuelle, exécuter depuis un terminal authentifié puis vérifier un déploiement avant de révoquer l’ancien jeton.

```sh
fly tokens create deploy --app watchpeak --expiry 8760h | gh secret set FLY_API_TOKEN --env production --repo elreco/watchpeak
```

Le script `node scripts/upload-instance.mjs` prépare en mémoire les seuls fichiers propres à l’instance (configuration Fly, deux sélections éditoriales, images et fichier de vérification). Depuis la copie de l’opérateur qui les contient, ajouter `--upload` après toute modification pour renouveler les fragments chiffrés dans les secrets GitHub. Le déploiement vérifie l’empreinte de l’ensemble avant extraction. Garder les clés applicatives dans Fly Secrets et les données des comptes dans leur base. Ne jamais ajouter de clé privée à `fly.toml`. Pour un fork, utiliser sa propre configuration et adapter le workflow à sa propre infrastructure.

## API et MCP

Les routes publiques `GET /v1/titles?q=breaking` et `GET /v1/ratings/series-tt0903747` ont pour équivalents MCP `find_titles` et `community_ratings`. L’URL du serveur MCP est `/mcp`. Pour une instance privée, la variable facultative `WATCHPEAK_API_KEY` réserve l’API et MCP à une clé unique. Laisser cette variable vide en mode Studio multi-utilisateur.

La [référence API et MCP](api.md) décrit les trois routes publiques et les trois routes Studio, leurs équivalents MCP et le compteur commun. Une clé Studio est affichée une seule fois dans l’espace membre. Fournir l’en-tête `Authorization: Bearer wp_…` pour `GET /v1/history/series-tt0903747` et l’outil MCP `community_history`. Chaque lecture d’historique, comparaison ou analyse consomme une unité sur 200 000 par mois UTC. Une rotation conserve le compteur. Le service fournit au maximum 365 observations de la note globale, sur les jours de modification avec au moins cinq votants. Les jours absents ne sont pas interpolés. Les votes de campagnes et les données de fournisseurs en sont exclus.
