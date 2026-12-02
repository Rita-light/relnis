/**
 * Version des conditions d'utilisation et de la politique de confidentialité : leur date de mise à jour.
 * À changer avec MISE_A_JOUR (apps/web/src/features/legal/page-legale.tsx) à chaque modification
 * des textes : chaque compte garde la version qu'il a acceptée (preuve du consentement, Loi 25).
 */
export const VERSION_CONDITIONS = '2026-11-26';

/** Les deux colonnes qui prouvent le consentement, au moment où il est donné. */
export const consentement = () => ({
  conditionsAccepteesLe: new Date(),
  versionConditions: VERSION_CONDITIONS,
});
