import { ErreurApi } from './api'
import { suiteApresEchec } from './idempotence'

describe('clé d’idempotence après un échec', () => {
  it('neuve après CLE_DEJA_UTILISEE, neuve si corrigée après un refus, gardée si le résultat est inconnu', () => {
    expect(suiteApresEchec(new ErreurApi(409, 'CLE_DEJA_UTILISEE'))).toBe('renouveler')
    expect(suiteApresEchec(new ErreurApi(409, 'STOCK_INSUFFISANT'))).toBe('renouvelerSiModifie')
    expect(suiteApresEchec(new ErreurApi(400, 'MOTIF_REQUIS'))).toBe('renouvelerSiModifie')
    expect(suiteApresEchec(new ErreurApi(0, 'ERREUR_RESEAU'))).toBe('garder')
    expect(suiteApresEchec(new ErreurApi(503, 'SERVICE_INDISPONIBLE'))).toBe('garder')
    expect(suiteApresEchec(new ErreurApi(429, 'TROP_DE_DEMANDES'))).toBe('garder')
    expect(suiteApresEchec(new Error('inattendue'))).toBe('garder')
  })
})
