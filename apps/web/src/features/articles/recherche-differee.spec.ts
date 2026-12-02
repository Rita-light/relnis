import { act, renderHook } from '@testing-library/react'
import { DELAI_RECHERCHE, useRechercheDifferee } from './recherche-differee'

/** Le hook, avec une adresse qu'on fait avancer soi-même (comme le routeur, qui peut tarder). */
const monter = (recherche = '') => {
  const ecrire = vi.fn<(recherche: string) => void>()
  const rendu = renderHook(({ adresse }) => useRechercheDifferee(adresse, ecrire), {
    initialProps: { adresse: recherche },
  })
  const taper = (texte: string) => act(() => rendu.result.current[1](texte))
  const attendre = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  return { ...rendu, ecrire, taper, attendre, champ: () => rendu.result.current[0] }
}

describe('recherche différée', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('écrit une seule fois, DELAI_RECHERCHE après la dernière touche, sans les espaces autour', () => {
    const { ecrire, taper, attendre } = monter()

    taper('v')
    attendre(100)
    taper('vi')
    attendre(100)
    taper(' vis ')
    attendre(DELAI_RECHERCHE - 1)
    expect(ecrire).not.toHaveBeenCalled()
    attendre(1)
    expect(ecrire).toHaveBeenCalledExactlyOnceWith('vis')
  })

  it('une lettre tapée avant que l’adresse suive n’est pas perdue', () => {
    const { ecrire, taper, attendre, rerender, champ } = monter()

    taper('vis')
    attendre(DELAI_RECHERCHE) // « vis » part vers l'adresse…
    taper('viss') // …une lettre de plus avant qu'elle ne suive…
    rerender({ adresse: 'vis' }) // …puis l'adresse arrive enfin.

    expect(champ()).toBe('viss')
    attendre(DELAI_RECHERCHE)
    expect(ecrire).toHaveBeenLastCalledWith('viss')
  })

  it('une recherche changée ailleurs (retour arrière, « Effacer les filtres ») remplace la saisie', () => {
    const { ecrire, taper, attendre, rerender, champ } = monter('vis')

    rerender({ adresse: '' })
    expect(champ()).toBe('')
    rerender({ adresse: 'coude' })
    expect(champ()).toBe('coude')
    rerender({ adresse: 'vis' }) // même une valeur que le champ avait envoyée plus tôt
    expect(champ()).toBe('vis')
    // Puis la saisie reprend normalement.
    taper('coude 90')
    attendre(DELAI_RECHERCHE)
    expect(ecrire).toHaveBeenCalledExactlyOnceWith('coude 90')
  })
})
