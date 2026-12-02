import { Role } from '../generated/prisma/enums.js';

/** Rôles hiérarchiques : chacun hérite des droits par défaut du précédent. Le comptable est à part. */
const HIERARCHIE: Role[] = [
  Role.EMPLOYE,
  Role.GESTIONNAIRE,
  Role.ADMINISTRATEUR,
];

interface Defaut {
  /** Premier rôle de la hiérarchie autorisé par défaut (les suivants en héritent). */
  depuis: Role;
  /** Le comptable (lecture seule) est-il autorisé par défaut ? */
  comptable: boolean;
}

const E = Role.EMPLOYE;
const G = Role.GESTIONNAIRE;
const A = Role.ADMINISTRATEUR;

/** Catalogue des actions et grille par défaut (la même pour toutes les entreprises). */
export const ACTIONS = {
  // Stock
  'stock.voir': { depuis: E, comptable: true },
  'mouvements.creer': { depuis: E, comptable: false },
  'mouvements.ajuster': { depuis: E, comptable: false },
  'mouvements.annuler': { depuis: G, comptable: false },
  'mouvements.approuver': { depuis: G, comptable: false },
  'articles.gerer': { depuis: G, comptable: false },
  'emplacements.gerer': { depuis: A, comptable: false },
  // Terrain
  'comptages.participer': { depuis: E, comptable: false },
  'comptages.gerer': { depuis: G, comptable: false },
  'fournisseurs.gerer': { depuis: G, comptable: false },
  'commandes.gerer': { depuis: G, comptable: false },
  // Sans approbation seulement si conforme au bon de commande ; un écart suit le circuit d'approbation.
  'receptions.faire': { depuis: E, comptable: false },
  // IA
  'factures.voir': { depuis: E, comptable: true },
  // Photo de la facture et lecture par l'IA (rien n'est encore enregistré au stock).
  'factures.envoyer': { depuis: E, comptable: false },
  // L'humain confirme ce que l'IA a lu : crée la réception, ses mouvements restent soumis au seuil.
  'factures.valider': { depuis: E, comptable: false },
  // Vue d'ensemble
  'couts.voir': { depuis: G, comptable: true },
  'rapports.voir': { depuis: G, comptable: true },
  'excel.importer': { depuis: G, comptable: false },
  // N'exporte que ce que le rôle peut déjà lire (ex. sans les coûts si couts.voir est refusé).
  'excel.exporter': { depuis: G, comptable: true },
  'journal.voir': { depuis: A, comptable: true },
  'inventaire_fige.gerer': { depuis: A, comptable: false },
  // Administration
  'entreprise.parametrer': { depuis: A, comptable: false },
  'utilisateurs.gerer': { depuis: A, comptable: false },
  'permissions.gerer': { depuis: A, comptable: false },
  'support.autoriser': { depuis: A, comptable: false },
  'donnees.exporter': { depuis: A, comptable: false },
  'entreprise.fermer': { depuis: A, comptable: false },
} as const satisfies Record<string, Defaut>;

export type Action = keyof typeof ACTIONS;

// Gérer l'équipe et les droits : l'administrateur seulement, toujours. Sinon un autre rôle à qui un
// écart l'accorderait pourrait inviter ou promouvoir un administrateur (élévation de privilèges).
const RESERVE_ADMINISTRATEUR = {
  'utilisateurs.gerer': false,
  'permissions.gerer': false,
} as const;

/** Verrous : aucun écart ne peut les changer. */
const VERROUS: Partial<Record<Role, Partial<Record<Action, boolean>>>> = {
  [E]: { 'mouvements.approuver': false, ...RESERVE_ADMINISTRATEUR },
  [G]: RESERVE_ADMINISTRATEUR,
  [Role.COMPTABLE]: RESERVE_ADMINISTRATEUR,
  // Sinon un admin pourrait se retirer ces droits, et personne ne pourrait les lui rendre.
  [A]: { 'utilisateurs.gerer': true, 'permissions.gerer': true },
};

/** Un écart choisi par l'entreprise (table permissions) ; il ne touche que son rôle. */
export interface Ecart {
  role: Role;
  action: string;
  autorise: boolean;
}

const estAction = (action: string): action is Action =>
  Object.hasOwn(ACTIONS, action);

const parDefaut = (role: Role, action: Action): boolean => {
  const { depuis, comptable } = ACTIONS[action];
  if (role === Role.COMPTABLE) return comptable;
  return HIERARCHIE.indexOf(role) >= HIERARCHIE.indexOf(depuis);
};

/** Verrou, sinon écart de l'entreprise, sinon défaut. Action inconnue : refusée. */
export const peut = (
  role: Role,
  action: string,
  ecarts: readonly Ecart[] = [],
): boolean => {
  if (!estAction(action)) return false;
  const verrou = VERROUS[role]?.[action];
  if (verrou !== undefined) return verrou;
  const ecart = ecarts.find((e) => e.role === role && e.action === action);
  return ecart ? ecart.autorise : parDefaut(role, action);
};

/** Les actions permises à un rôle, pour que l'interface adapte son affichage (le serveur reste juge). */
export const actionsPermises = (
  role: Role,
  ecarts: readonly Ecart[] = [],
): Action[] =>
  (Object.keys(ACTIONS) as Action[]).filter((action) =>
    peut(role, action, ecarts),
  );
