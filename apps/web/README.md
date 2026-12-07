# @relnis/web

Interface web de Relnis : React 19, TypeScript strict, Vite, Tailwind CSS, shadcn/ui.

Installation : voir le [README principal](../../README.md). Commandes à lancer depuis la racine.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev -w @relnis/web` | Interface sur <http://localhost:5173> (`/api` est relayé vers l'API sur le port 3000 : lancer l'API aussi) |
| `npm run test -w @relnis/web` | Tests (Vitest + Testing Library, navigateur simulé) ; `test:watch` pour les relancer à chaque modification |
| `npm run format -w @relnis/web` | Met le code au format Prettier |
| `npm run build -w @relnis/web` | Vérifie les types et construit le site |

## Organisation (`src/`)

| Dossier | Contenu |
| --- | --- |
| `app/` | Démarrage, routes, session, thème, cadre des écrans connectés (`cadre/`), écrans globaux (chargement, page introuvable, accès refusé…) |
| `features/<fonctionnalité>/` | Pages et composants d'une seule fonctionnalité (`auth`, `accueil`, `profil`, `parametres`…) |
| `shared/` | Ce que plusieurs fonctionnalités utilisent : `ui/` (shadcn, généré), `components/`, `lib/`, `types.ts` (réponses de l'API lues par plusieurs fonctionnalités) |
| `i18n/` | Configuration des langues et textes (`locales/`) |
| `test/` | Préparation des tests et outils partagés (fausse API qui garde corps, paramètres et en-têtes ; montage de l'application) |

Un fichier vit dans sa fonctionnalité ; il monte dans `shared/` seulement quand une deuxième fonctionnalité en a besoin. Une fonctionnalité n'importe pas l'intérieur d'une autre (règles, types, fonctions) ; seule exception, afficher son composant principal (ex. le panneau de saisie d'un mouvement sur la fiche d'un article). Dossiers à plat tant qu'ils restent petits. Tests à côté du fichier testé (`*.spec.tsx`).

## Règles

- **Pages** : chacune est téléchargée à sa première ouverture (`lazy` dans `src/app/routes.tsx`, en forme fonction) ; une nouvelle page s'ajoute de la même façon. Un écran connecté se range sous le cadre ; sa section du menu = une ligne dans `SECTIONS` (`src/app/cadre/navigation.tsx`), avec l'action exigée (ou une liste : une seule suffit).
- **Permissions** : `usePeut('articles.gerer')` cache un bouton ; `<RoutePermise action="…">` affiche « Accès refusé » sur un écran interdit. Pour l'affichage seulement : l'API vérifie toujours.
- **Mise en page** : `TitrePage` (icône Océan) en haut de chaque écran, `Carte` pour chaque bloc ; verre et reflet tirés de `src/shared/lib/effets.ts` (opaques si le système demande moins de transparence).
- **Formulaires** : pendant l'envoi, tout le formulaire est désactivé (`<fieldset disabled>`), puis le curseur va sur le champ refusé par l'API. Une saisie non enregistrée est protégée avant de quitter (`useQuitterSansEnregistrer` + `ConfirmationQuitter`) ; formulaire dans un panneau latéral : `usePanneau` + `PanneauLateral` (`large` : seul le contenu défile, barre des boutons fixe en bas). Lire l'API à l'ouverture d'un écran : `useLecture` + `AttenteLecture`. Tous dans `src/shared/`.
- **Mots de passe** : champ et jauge communs (`src/shared/components/input-mot-de-passe.tsx`, `jauge-solidite.tsx`) ; règles des champs, les mêmes que l'API : `src/shared/lib/validation.ts`.
- **Listes de base** : une liste = une configuration dans `src/features/parametres/listes.tsx` ; tableau, panneau, archivage et suppression sont communs (`liste-de-base.tsx`).
- **Listes paginées** (ex. articles, mouvements) : filtres et page dans l'adresse (`useSearchParams`, en remplaçant l'entrée d'historique) ; une valeur invalide prend celle par défaut ; la recherche part 300 ms après la dernière touche, sans jamais effacer une lettre tapée entre-temps. Outils communs : `src/shared/lib/filtres-adresse.ts` et `Pagination` ; exemple : `src/features/articles/filtres.ts`.
- **Montants, quantités et heures** (`src/shared/lib/montants.ts`, `dates.ts`) : virgule à l'écran, point vers l'API (`nombreAffiche`, `nombreSaisi`) ; `formaterPrix` avec la devise de l'entreprise, `formaterDateHeure` dans son fuseau (les deux dans la session). Coûts et valeurs : affichés seulement si l'API les envoie.
- **Saisie d'un mouvement** (`src/features/mouvements/`) : une clé `Idempotency-Key` par saisie (`useCleIdempotence` : gardée si le résultat est inconnu, neuve après un succès ou un refus corrigé) ; dans « Article », Entrée ne choisit qu'une correspondance exacte (douchette) ; conversions calculées exactement (`multiplier`, sans nombres à virgule flottante).
- **Textes** : jamais en dur ; une clé dans `src/i18n/locales/fr.json` et `en.json`, affichée avec `t('ecran.cle')`.
- **Documents légaux** : trop longs pour `fr.json`, ils sont dans `src/features/legal/documents.fr.ts` et `.en.ts` (même forme imposée par le type).
- **Langues** : en ajouter une = une ligne dans `src/i18n/langues.ts` + un fichier `src/i18n/locales/xx.json` (+ ses documents légaux).
- **Couleurs** (`src/index.css`) : uniquement celles du thème, pour les modes clair et sombre (un test de garde refuse `bg-white`, `text-gray-500`, `#…`). `variant="action"` (orange) une seule fois par écran ; `text-lien` pour les liens ; `bg-ia` (violet) pour l'IA et les éléments distinctifs ; orange et violet aussi en décor flou ; `bg-succes`, `bg-alerte`, `bg-erreur`, `bg-info` seulement pour un état, toujours avec une icône.
- **Préférences** : la langue et le mode d'affichage du profil font référence ; `choisirTheme` (`src/app/theme.ts`) les applique et les garde dans le navigateur.
- **Accessibilité** : clavier, étiquettes sur les champs, `alt` sur les images.
- **Imports** : `@/` = `src/`.
