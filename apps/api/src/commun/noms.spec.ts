import { memeNom, trierParNom, trierPersonnes } from './noms.js';

describe('noms', () => {
  it('deux noms qui ne diffèrent que par les majuscules sont le même nom', () => {
    expect(memeNom('Camion 1', 'CAMION 1')).toBe(true);
    expect(memeNom('Électricité', 'électricité')).toBe(true);
  });

  it('les accents et les espaces internes comptent', () => {
    expect(memeNom('Pâte', 'Pate')).toBe(false);
    expect(memeNom('Camion 1', 'Camion 2')).toBe(false);
  });

  it('trie dans l’ordre alphabétique français, nombres compris', () => {
    const noms = ['Zone 10', 'Zinc', 'eau', 'Zone 2', 'Électricité'].map(
      (nom) => ({ nom }),
    );
    expect(trierParNom(noms).map((l) => l.nom)).toEqual([
      'eau',
      'Électricité',
      'Zinc',
      'Zone 2',
      'Zone 10',
    ]);
  });

  it('compare les accents à la canadienne, comme la base (collation francais_naturel)', () => {
    const noms = ['côté', 'coté', 'côte', 'cote'].map((nom) => ({ nom }));
    expect(trierParNom(noms).map((l) => l.nom)).toEqual([
      'cote',
      'côte',
      'coté',
      'côté',
    ]);
  });

  it('trie des personnes par nom de famille, puis par prénom', () => {
    const personnes = [
      { prenom: 'Marie', nom: 'Tremblay' },
      { prenom: 'Luc', nom: 'Gagnon' },
      { prenom: 'Ève', nom: 'Tremblay' },
    ];
    expect(
      trierPersonnes(personnes).map((p) => `${p.prenom} ${p.nom}`),
    ).toEqual(['Luc Gagnon', 'Ève Tremblay', 'Marie Tremblay']);
  });
});
