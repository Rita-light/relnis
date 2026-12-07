import { ErreurApi } from '@/shared/lib/api'
import { multiplier, suiteApresEchec, tombeJuste } from './regles'

describe('règles de saisie d’un mouvement', () => {
  it('multiplie exactement, sans erreur d’arrondi ni zéros inutiles', () => {
    expect(multiplier('3', '25')).toBe('75')
    expect(multiplier('0.1', '0.2')).toBe('0.02') // 0,1 × 0,2 = 0,020000000000000004 en virgule flottante
    expect(multiplier('2.5', '0.4')).toBe('1')
    expect(multiplier('0.5', '0.0125')).toBe('0.00625')
    expect(multiplier('99999999999.999', '9999.9999')).toBe('999999989999990.0000001')
  })

  it('une quantité en unité de base tombe juste à 3 décimales au plus', () => {
    expect(tombeJuste('75')).toBe(true)
    expect(tombeJuste('0.125')).toBe(true)
    expect(tombeJuste('0.00625')).toBe(false)
  })

  it('clé après un échec : neuve après CLE_DEJA_UTILISEE, gardée si le résultat est inconnu', () => {
    expect(suiteApresEchec(new ErreurApi(409, 'CLE_DEJA_UTILISEE'))).toBe('renouveler')
    expect(suiteApresEchec(new ErreurApi(409, 'STOCK_INSUFFISANT'))).toBe('renouvelerSiModifie')
    expect(suiteApresEchec(new ErreurApi(400, 'MOTIF_REQUIS'))).toBe('renouvelerSiModifie')
    expect(suiteApresEchec(new ErreurApi(0, 'ERREUR_RESEAU'))).toBe('garder')
    expect(suiteApresEchec(new ErreurApi(503, 'SERVICE_INDISPONIBLE'))).toBe('garder')
    expect(suiteApresEchec(new ErreurApi(429, 'TROP_DE_DEMANDES'))).toBe('garder')
    expect(suiteApresEchec(new Error('inattendue'))).toBe('garder')
  })
})
