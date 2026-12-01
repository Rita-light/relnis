// Choix proposés dans les paramètres de l'entreprise (vérifiés par ModifierEntrepriseDto).

/** Provinces et territoires du Canada : la région servira aux taxes (phase 2). */
export const REGIONS = [
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
] as const;

/** Fuseaux horaires du Canada (noms IANA), d'est en ouest. */
export const FUSEAUX_HORAIRES = [
  'America/St_Johns', // Terre-Neuve
  'America/Halifax', // Atlantique, dont les Îles-de-la-Madeleine
  'America/Toronto', // Est : Québec, Ontario
  'America/Winnipeg', // Centre
  'America/Regina', // Saskatchewan (sans heure d'été)
  'America/Edmonton', // Rocheuses
  'America/Vancouver', // Pacifique
  'America/Whitehorse', // Yukon
] as const;

/** Devises acceptées (codes ISO 4217). */
export const DEVISES = ['CAD', 'USD', 'EUR'] as const;

// Février : 28 jours, car le 29 n'existe pas chaque année.
const JOURS_PAR_MOIS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Ce jour existe-t-il dans ce mois, chaque année ? (31 février : non) */
export const jourExiste = (mois: number, jour: number) =>
  Number.isInteger(jour) &&
  jour >= 1 &&
  jour <= (JOURS_PAR_MOIS[mois - 1] ?? 0);
