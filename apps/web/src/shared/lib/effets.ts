// Effets visuels communs : verre (surfaces translucides et floutées) et reflet brillant.
// Toujours opaques si le système demande moins de transparence (accessibilité).

/** Verre clair : barre du haut, cartes. Le fond coloré (lueurs) transparaît, flouté. */
export const VERRE =
  'bg-card/75 backdrop-blur-xl backdrop-saturate-150 transparence-reduite:bg-card transparence-reduite:backdrop-blur-none'

/** Verre des menus déroulants, posés au-dessus du reste. */
export const VERRE_MENU =
  'bg-popover/80 backdrop-blur-xl backdrop-saturate-150 transparence-reduite:bg-popover transparence-reduite:backdrop-blur-none'

/** Verre Nuit : panneau du menu sur téléphone. */
export const VERRE_NUIT =
  'bg-sidebar/85 backdrop-blur-xl transparence-reduite:bg-sidebar transparence-reduite:backdrop-blur-none'

/** Reflet brillant : fin trait de lumière sur le bord du haut, et ombre douce teintée d'Océan. */
export const REFLET = 'shadow-lg shadow-primary/5 inset-shadow-xs inset-shadow-white/70 dark:inset-shadow-white/10'
