// Test de garde : les écrans n'utilisent que les couleurs du thème (variables de index.css),
// pour s'afficher correctement en mode clair comme en mode sombre.

// Tous les composants de l'application, sauf les briques de shadcn/ui (shared/ui) et les tests.
const fichiers = import.meta.glob<string>(['/src/**/*.tsx', '!/src/shared/ui/**', '!/src/**/*.spec.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

// Couleur fixe opaque (bg-white, text-gray-500…) ou valeur en dur (bg-[#15364d]).
// Tolérés : les voiles transparents (bg-white/10, bg-black/40), pareils dans les deux modes.
const COULEUR_FIXE =
  /\b(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to|shadow|accent|caret|decoration)-(?:(?:white|black)(?!\/)|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b|\[#[0-9a-f]{3,8}\]/gi

describe('couleurs du thème (modes clair et sombre)', () => {
  it('trouve bien les fichiers à vérifier', () => {
    expect(Object.keys(fichiers).length).toBeGreaterThan(20)
  })

  it('aucun écran n’utilise de couleur fixe', () => {
    const fautifs = Object.entries(fichiers).flatMap(([chemin, contenu]) =>
      [...contenu.matchAll(COULEUR_FIXE)].map((trouve) => `${chemin} : ${trouve[0]}`),
    )
    expect(fautifs).toEqual([])
  })

  it('le test de garde repère bien une couleur fixe', () => {
    const exemples = ['bg-white', 'text-gray-500', 'bg-[#15364d]', 'dark:text-black']
    expect(exemples.filter((e) => e.match(COULEUR_FIXE))).toEqual(exemples)
    expect('bg-white/10 bg-black/40 bg-sidebar text-primary'.match(COULEUR_FIXE)).toBeNull()
  })
})
