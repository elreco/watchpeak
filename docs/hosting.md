# Héberger Watch Peak

Utiliser Node.js 24, copier `.env.example` dans `.env` et exécuter `npm ci`, puis `npm run dev`. Le serveur local écoute sur http://127.0.0.1:8080. Sans configuration externe, on peut explorer le catalogue et consulter les sources accessibles sans clé. Le site signale les notes indisponibles.

## Comptes et votes

Sur un projet Supabase personnel, appliquer les deux fichiers de `supabase/migrations` dans l’ordre. Le premier crée les votes et les agrégats. Le second ajoute les campagnes, la gestion des abonnements et l’historique. Sur une base existante, appliquer uniquement les migrations manquantes. La suppression d’un utilisateur entraîne celle de ses données liées. La migration ne crée et ne supprime aucun utilisateur.

Renseigner `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `PUBLIC_URL` avec l’origine du site, sans chemin. Autoriser son chemin `/auth/callback` dans Supabase Auth. Configurer les fournisseurs OAuth dans son propre projet. Le SDK web Apple utilise un Services ID et la même adresse de retour, enregistrée auprès d’Apple. Le fournisseur doit également accepter le Services ID dans Supabase.

Les membres lancent leur première campagne sur `/espace`. Le lien privé de découverte donne à toute personne qui le possède accès à la question et aux résultats agrégés. Se connecter pour voter. Les votes sont distincts des notes d’une fiche. Une campagne fermée reste consultable.

## Déploiement

Exécuter `npm test` et `npm run build`, arrêter le serveur de développement et lancer `npm start`. Le Dockerfile fournit une image de production. Pour Fly.io, personnaliser le modèle de configuration, créer sa propre application, renseigner l’origine publique et charger les secrets avec Fly Secrets. Déployer avec `fly deploy`. Vérifier `/health`, les liens de connexion, les langues et les routes privées. Les scripts `npm run smoke -- URL` et `npm run seo -- URL` vérifient une instance avec ses connecteurs et Supabase configurés.

## Paiements facultatifs

Le mode par défaut est gratuit. Ne transmettre aucune clé serveur au navigateur. Les offres sont définies dans `shared/plans.ts`. Créer dans le bac à sable Stripe les prix récurrents en euros correspondants, avec leurs clés de recherche, leur régime fiscal et la catégorie du produit expressément validés par le vendeur. Le code actuel vérifie les prix TTC, la périodicité et les catégories de SaaS personnel ou professionnel. Adapter ces contrôles et les libellés de prix ensemble si nécessaire.

Configurer le portail client avec historique, mise à jour des moyens de paiement et résiliation en fin de période. Désactiver les modifications de tarif non gérées. Envoyer à `/api/billing/webhook` les événements suivants du même compte et du même environnement.

- checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed
- customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
- invoice.paid, invoice.payment_failed, charge.refunded, charge.dispute.created, charge.dispute.closed

Charger `SUPABASE_SECRET_KEY`, `STRIPE_RESTRICTED_KEY`, `STRIPE_WEBHOOK_SECRET` et `STRIPE_PORTAL_CONFIGURATION` sur le serveur. La clé Stripe doit pouvoir lire prix, produits, abonnements, factures, paiements de factures, intentions, débits et litiges, créer des clients et ouvrir des sessions Checkout et Portail. Les identifiants client proviennent du compte Supabase authentifié. Le serveur lit l’abonnement et la dernière facture payée avant de donner accès. Un retour dans le navigateur ne prouve aucun paiement.

Dans le bac à sable, activer `WATCHPEAK_CHECKOUT=true` pour tester les quatre parcours, l’abandon, une double soumission, le renouvellement, le paiement différé ou refusé, un remboursement et la résiliation. Vérifier les relances des notifications et les droits en base. Garder la production fermée jusqu’à validation de ces scénarios, de la fiscalité, des conditions, des droits des fournisseurs et des obligations de confidentialité.

## API et MCP

Les routes publiques `GET /v1/titles?q=breaking` et `GET /v1/ratings/series-tt0903747` ont pour équivalents MCP `find_titles` et `community_ratings`. L’URL du serveur MCP est `/mcp`. Pour une instance privée, la variable facultative `WATCHPEAK_API_KEY` réserve l’API et MCP à une clé unique. Laisser cette variable vide en mode Studio multi-utilisateur.

Une clé Studio est affichée une seule fois dans l’espace membre. Fournir l’en-tête `Authorization: Bearer wp_…` pour `GET /v1/history/series-tt0903747` et l’outil MCP `community_history`. Chaque lecture d’historique consomme une unité sur 200 000 par mois UTC. Une rotation conserve le compteur. Le service fournit au maximum 365 observations de la note globale, sur les jours de modification avec au moins cinq votants. Les jours absents ne sont pas interpolés. Les votes de campagnes et les données de fournisseurs en sont exclus.
