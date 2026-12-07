import { ErreurApi } from './api'

// Codes d'erreur de l'API traduits dans locales/*.json (section « erreurs »).
const CODES_CONNUS = [
  'IDENTIFIANTS_INVALIDES',
  'COURRIEL_NON_VERIFIE',
  'COMPTE_BLOQUE_TEMPORAIREMENT',
  'TROP_DE_DEMANDES',
  'COURRIEL_DEJA_UTILISE',
  'MOT_DE_PASSE_TROP_FAIBLE',
  'MOT_DE_PASSE_ACTUEL_INCORRECT',
  'MOT_DE_PASSE_IDENTIQUE',
  'MOT_DE_PASSE_DEJA_CHANGE',
  'JETON_INVALIDE',
  'JETON_EXPIRE',
  'SESSION_INVALIDE',
  'DONNEES_INVALIDES',
  'PERMISSION_REFUSEE',
  'INTROUVABLE',
  // Listes de base (paramètres)
  'NOM_DEJA_UTILISE',
  'ELEMENT_UTILISE',
  'NIVEAUX_DEPASSES',
  'PARENTE_INVALIDE',
  'PARENTE_ARCHIVEE',
  'SOUS_CATEGORIES_ACTIVES',
  'VALORISATION_VERROUILLEE',
  // Articles
  'SKU_DEJA_UTILISE',
  'CODE_BARRES_DEJA_UTILISE',
  'CATEGORIE_INVALIDE',
  'UNITE_INVALIDE',
  'CONVERSION_INVALIDE',
  // Mouvements
  'ARTICLE_INVALIDE',
  'EMPLACEMENT_INVALIDE',
  'CONVERSION_INEXACTE',
  'QUANTITE_TROP_GRANDE',
  'MONTANT_TROP_GRAND',
  'MOTIF_REQUIS',
  'MOTIF_INVALIDE',
  'COUT_REQUIS',
  'COUT_NON_PERMIS',
  'STOCK_INSUFFISANT',
  'STOCK_INITIAL_IMPOSSIBLE',
  'CLE_DEJA_UTILISEE',
  'CLE_REQUISE',
  // Équipe et invitations
  'ENVOI_EN_COURS',
  'COURRIEL_NON_ENVOYE',
  'INVITATION_MODIFIEE',
  'INVITATION_ACCEPTEE',
  'PROPRE_COMPTE',
  'DERNIER_ADMINISTRATEUR',
  'DEJA_CONNECTE',
  'SERVICE_INDISPONIBLE',
  'ERREUR_RESEAU',
  'ERREUR_INTERNE',
] as const

export type CodeErreur = (typeof CODES_CONNUS)[number]

/** La clé de traduction d'un code ; un code inconnu devient « erreur interne ». */
export function cleCode(code: string): `erreurs.${CodeErreur}` {
  const connu = (CODES_CONNUS as readonly string[]).includes(code)
  return `erreurs.${connu ? (code as CodeErreur) : 'ERREUR_INTERNE'}`
}

/** La clé de traduction d'une erreur quelconque. */
export function cleErreur(erreur: unknown): `erreurs.${CodeErreur}` {
  return cleCode(erreur instanceof ErreurApi ? erreur.code : 'ERREUR_INTERNE')
}

/** Vrai si l'erreur vient de l'API avec ce code. */
export const aLeCode = (erreur: unknown, code: CodeErreur) => erreur instanceof ErreurApi && erreur.code === code
