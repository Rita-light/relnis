# @relnis/api

API REST de Relnis : NestJS 12, TypeScript strict, ES Modules, Prisma 7 + PostgreSQL.

Installation : voir le [README principal](../../README.md). Commandes à lancer depuis la racine.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run start:dev -w @relnis/api` | API sur <http://localhost:3000> |
| `npm run test -w @relnis/api` / `test:e2e` | Tests unitaires / de bout en bout (base locale requise) |
| `npm run db:migrate -w @relnis/api -- --name <nom>` | Nouvelle migration |
| `npm run db:generate -w @relnis/api` | Régénère le client Prisma après un changement du schéma |
| `npm run db:studio -w @relnis/api` | Voir les tables |
| `npm run db:demo -w @relnis/api` | Local : complète l'entreprise « Plomberie Tremblay » (emplacements, catégories, articles) ; relançable, ne supprime rien (`-- --essai` : fait tout, puis annule) |

## Adresses

- `/api/v1/…` : toutes les routes (liste complète dans Swagger).
- `/api/v1/sante` : état de l'API et de la base.
- `/api/docs` : Swagger, désactivé en production.

## Base de données : un rôle par usage

| Variable | Rôle PostgreSQL | Pour |
| --- | --- | --- |
| `DATABASE_URL` | `relnis_app` | Toute l'API (`PrismaService`) ; soumis à l'isolation entre entreprises ; `DELETE` seulement sur les listes de base, les articles et les vieilles clés d'idempotence |
| `DATABASE_URL_SYSTEME` | `relnis_systeme` | L'authentification seulement, invitations comprises (`PrismaSystemeService`, fourni par `AuthModule`) |
| `DATABASE_URL_MIGRATION` | `relnis` (propriétaire) | Les migrations et les tests (préparation, nettoyage) |

L'API refuse de démarrer si un rôle n'est pas celui attendu, est superutilisateur, propriétaire des tables (ou membre de ce rôle) ou mal réglé pour le RLS. Les rôles et leurs droits sont créés par les migrations, sans mot de passe ; `db:roles-dev` ouvre leur connexion en local. Hors local, le compte de migration doit pouvoir créer des rôles (`CREATEROLE`) et l'extension `unaccent`.

## Règles

- Toutes les routes exigent d'être connecté (cookie `relnis_acces`), sauf celles marquées `@Publique()`.
- Toute route métier exige une action : `@Permission('articles.gerer')` (sinon 403 `PERMISSION_REFUSEE`). Catalogue, grille par défaut et verrous : `src/permissions/grille.ts` ; une entreprise n'enregistre que ses écarts (table `permissions`), sauf sur un verrou (ex. gérer l'équipe et les droits : administrateur seulement, toujours). Nouvelle action : une ligne dans `ACTIONS` et dans la grille validée de `grille.spec.ts`. Seule exception : une lecture utile à tous (ex. `GET /entreprise`), signalée par un commentaire.
- Données d'une entreprise : toujours lues et écrites dans `prisma.avecEntreprise(utilisateur.entrepriseId, (tx) => …)`. Nouvelle table : colonne `entreprise_id`, RLS activé et forcé, politique filtrant par `entreprise_courante()` (`USING` et `WITH CHECK`), `GRANT SELECT, INSERT, UPDATE` à `relnis_app` (jamais `DELETE`). Sinon le test de garde (`test/isolation.e2e-spec.ts`) échoue.
- Rien ne se supprime : on archive. Seules exceptions, les listes de base (emplacements, catégories, unités, motifs) et les articles (avec leurs codes-barres et unités secondaires) : une ligne jamais utilisée peut être supprimée ; une ligne utilisée est protégée par les clés étrangères `RESTRICT` (409 `ELEMENT_UTILISE` : archivez-la). Logique commune des 4 listes : `src/referentiels/service-liste.ts`. Un test de garde (`test/roles.e2e-spec.ts`) refuse `DELETE` sur toute autre table.
- Liste paginée (ex. articles) : triée et filtrée dans la base, en SQL avec `Prisma.sql` (valeurs toujours en paramètres) ; `COLLATE francais_naturel` pour l'ordre français (nombres compris), `unaccent` pour chercher sans accents. Exemple : `src/articles/liste.ts`.
- Vérifier puis écrire (nom libre, dernier administrateur…) : `verrouiller(tx, clé)` (`src/prisma/verrou.ts`) en début de transaction, sinon deux requêtes simultanées passent la même vérification.
- Fermer les sessions d'une personne (rôle changé, compte désactivé) : la fonction de la base `fermer_sessions_utilisateur` (relnis_app ne lit pas les sessions), puis `revoquerSessions` (Redis), dans la même transaction.
- Journal d'audit (ajout seulement) : toute action qui modifie des données appelle `enregistrerAuJournal(tx, …)` dans **sa** transaction, avec une action de `ACTIONS_JOURNAL` et des valeurs avant/après en champs choisis un à un (jamais l'objet complet). Une table qui référence un utilisateur et une entreprise les lie ensemble (clé composite `[utilisateurId, entrepriseId]`).
- Erreurs au format `{ code, message, details }` : `throw new ErreurApi(statut, 'CODE', 'message')`.
- Données reçues validées par un DTO ; un champ non prévu est refusé. Modification partielle (`PATCH`) : `@Facultatif()` plutôt que `@IsOptional()`, pour que `null` soit refusé.
- Mouvements (`src/mouvements/`) : jamais modifiés (la base le refuse) ; verrous toujours dans cet ordre : clé d'idempotence, entreprise (`FOR SHARE`), article, solde, compteur du numéro ; en-tête `Idempotency-Key` obligatoire ; coûts et valeurs absents des réponses sans `couts.voir`. Méthode de coût et devise verrouillées dès le premier mouvement (409 `VALORISATION_VERROUILLEE`). Le stock bas compare le seuil au stock **total** de l'article, pas par emplacement.
- Montants et quantités en texte dans l'API (« 250.00 », « 2.5 »), jamais en nombre à virgule : `src/commun/montants.ts` et `quantites.ts`.
- Courriels : modèles dans `src/courriels/modeles` (layout commun) ; en local, Mailpit les affiche sur <http://localhost:8025>. Délais d'envoi et nouvelles tentatives (3 essais si l'erreur est passagère) : `app.module.ts`.
- Conditions d'utilisation modifiées : nouvelle date dans `VERSION_CONDITIONS` (`src/auth/conditions.ts`) et `MISE_A_JOUR` (interface) ; chaque compte garde la version acceptée.
- ESM : imports relatifs en `.js`. Tests avec Vitest (`vi.fn()`).
- Avertissement `pg` « already executing a query » : vient de Prisma (relations chargées en parallèle dans une transaction). À vérifier à chaque mise à jour de Prisma, et à régler avant `pg` 9, où il deviendra une erreur.
