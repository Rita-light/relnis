import { Prisma } from '../generated/prisma/client.js';
import {
  combler,
  consommer,
  entreeCoutMoyen,
  remisePeps,
  retraitCoutMoyen,
  valeurDesPrises,
} from './valorisation.js';

const d = (n: number | string) => new Prisma.Decimal(n);
const texte = (x: Prisma.Decimal) => x.toFixed();

describe('valorisation', () => {
  describe('coût moyen', () => {
    it('pondère une entrée par le stock existant', () => {
      // 10 à 2 $, puis 30 à 4 $ : (20 + 120) / 40 = 3,50 $.
      const r = entreeCoutMoyen({
        totalAvant: d(10),
        coutMoyen: d(2),
        quantite: d(30),
        cout: d(4),
      });
      expect(texte(r.coutMoyen)).toBe('3.5');
      expect(texte(r.ecart)).toBe('0');
    });

    it('arrondit le coût à 6 décimales', () => {
      const r = entreeCoutMoyen({
        totalAvant: d(1),
        coutMoyen: d(1),
        quantite: d(2),
        cout: d(1.5),
      });
      expect(texte(r.coutMoyen)).toBe('1.333333');
    });

    it('stock négatif comblé : coût de l’entrée, et l’écart garde la valeur juste (exemple des 6 $)', () => {
      // 2 à 10 $, sortie de 5 au coût moyen (50 $), entrée de 10 à 12 $.
      const r = entreeCoutMoyen({
        totalAvant: d(-3),
        coutMoyen: d(10),
        quantite: d(10),
        cout: d(12),
      });
      expect(texte(r.coutMoyen)).toBe('12');
      expect(texte(r.ecart)).toBe('6');
      // Achats − coût des sorties − écart = valeur du stock : 140 − 50 − 6 = 7 × 12.
      expect(140 - 50 - Number(r.ecart)).toBe(7 * 12);
    });

    it('stock encore négatif après l’entrée (−3 puis +2) : coût de l’entrée, écart sur les 2 reprises', () => {
      const r = entreeCoutMoyen({
        totalAvant: d(-3),
        coutMoyen: d(10),
        quantite: d(2),
        cout: d(12),
      });
      expect(texte(r.coutMoyen)).toBe('12');
      expect(texte(r.ecart)).toBe('4');
    });
  });

  describe('annulation d’une entrée en coût moyen', () => {
    /** Somme des valeurs − somme des écarts, avant et après : doit égaler stock × coût moyen. */
    const invariant = (p: {
      totalAvant: number;
      coutMoyen: number;
      quantite: number;
      cout: number;
    }) => {
      const r = retraitCoutMoyen({
        totalAvant: d(p.totalAvant),
        coutMoyen: d(p.coutMoyen),
        quantite: d(p.quantite),
        cout: d(p.cout),
      });
      const valeurAvant = p.totalAvant * p.coutMoyen; // invariant avant l'annulation
      const valeurApres = valeurAvant - p.quantite * p.cout - Number(r.ecart);
      return {
        r,
        ecartInvariant:
          valeurApres - (p.totalAvant - p.quantite) * Number(r.coutMoyen),
      };
    };

    it('les unités repartent à leur coût d’origine : le coût moyen est recalculé, sans écart', () => {
      // 10 à 2 $ et 10 à 4 $ (moyenne 3) ; annuler l'entrée à 4 $ : il reste 10 à 2 $.
      const { r, ecartInvariant } = invariant({
        totalAvant: 20,
        coutMoyen: 3,
        quantite: 10,
        cout: 4,
      });
      expect(texte(r.coutMoyen)).toBe('2');
      expect(texte(r.ecart)).toBe('0');
      expect(ecartInvariant).toBeCloseTo(0, 6);
    });

    it('plus de stock après : le coût moyen reste, l’écart = quantité × (moyenne − coût d’origine)', () => {
      // 10 en stock à 3 $ (moyenne), annuler une entrée de 10 à 4 $ : 10 × (3 − 4) = −10 $.
      const { r, ecartInvariant } = invariant({
        totalAvant: 10,
        coutMoyen: 3,
        quantite: 10,
        cout: 4,
      });
      expect(texte(r.coutMoyen)).toBe('3');
      expect(texte(r.ecart)).toBe('-10');
      expect(ecartInvariant).toBeCloseTo(0, 6);
    });

    it('valeur restante négative (l’entrée coûtait plus que tout le stock) : le coût moyen reste, l’écart garde le reste', () => {
      // 20 à 1 $ (20 $), annuler une entrée de 10 à 5 $ (50 $) : la moyenne serait négative.
      const { r, ecartInvariant } = invariant({
        totalAvant: 20,
        coutMoyen: 1,
        quantite: 10,
        cout: 5,
      });
      expect(texte(r.coutMoyen)).toBe('1');
      expect(texte(r.ecart)).toBe('-40');
      expect(ecartInvariant).toBeCloseTo(0, 6);
    });

    it('stock qui devient négatif (unités déjà sorties) : le coût moyen reste', () => {
      const { r, ecartInvariant } = invariant({
        totalAvant: 4,
        coutMoyen: 3,
        quantite: 10,
        cout: 3,
      });
      expect(texte(r.coutMoyen)).toBe('3');
      expect(texte(r.ecart)).toBe('0');
      expect(ecartInvariant).toBeCloseTo(0, 6);
    });

    it('annuler une sortie = une entrée à son coût : l’invariant tient aussi', () => {
      // 6 à 3,875 $ après une sortie de 4 à 2 $ ; la remettre à 2 $.
      const r = entreeCoutMoyen({
        totalAvant: d(16),
        coutMoyen: d(3.875),
        quantite: d(4),
        cout: d(2),
      });
      expect(texte(r.coutMoyen)).toBe('3.5');
      expect(16 * 3.875 + 4 * 2 - Number(r.ecart)).toBeCloseTo(20 * 3.5, 6);
    });
  });

  describe('PEPS', () => {
    const couches = [
      { id: 'c1', restante: d(2), cout: d(10) },
      { id: 'c2', restante: d(5), cout: d(12) },
    ];

    it('une sortie prend la couche la plus ancienne d’abord, puis la suivante', () => {
      const { prises, manque } = consommer(couches, d(4));
      expect(prises.map((p) => [p.coucheId, texte(p.quantite)])).toEqual([
        ['c1', '2'],
        ['c2', '2'],
      ]);
      expect(texte(manque)).toBe('0');
      expect(texte(valeurDesPrises(prises))).toBe('44');
    });

    it('au-delà des couches : le reste manque (stock négatif)', () => {
      const { manque } = consommer(couches, d(10));
      expect(texte(manque)).toBe('3');
    });

    it('une entrée comble d’abord les unités manquantes, avec l’écart (exemple des 6 $)', () => {
      const negatives = [{ id: 'n1', restante: d(-3), cout: d(10) }];
      const r = combler(negatives, d(10), d(12));
      expect(r.prises.map((p) => [p.coucheId, texte(p.quantite)])).toEqual([
        ['n1', '3'],
      ]);
      expect(texte(r.reste)).toBe('7');
      expect(texte(r.ecart)).toBe('6');
    });

    it('comble plusieurs couches négatives, la plus ancienne d’abord', () => {
      const negatives = [
        { id: 'n1', restante: d(-2), cout: d(10) },
        { id: 'n2', restante: d(-3), cout: d(11) },
      ];
      const r = combler(negatives, d(4), d(12));
      expect(r.prises.map((p) => [p.coucheId, texte(p.quantite)])).toEqual([
        ['n1', '2'],
        ['n2', '2'],
      ]);
      expect(texte(r.reste)).toBe('0');
      expect(texte(r.ecart)).toBe('6'); // 2 × 2 + 2 × 1
    });
  });

  describe('annulation en PEPS', () => {
    const couche = (initiale: number, restante: number, cout = 4) => ({
      id: 'k',
      initiale: d(initiale),
      restante: d(restante),
      cout: d(cout),
    });
    const remises = (r: ReturnType<typeof remisePeps>) =>
      'remises' in r
        ? r.remises.map((x) => [
            x.coucheId,
            texte(x.variation),
            texte(x.quantite),
          ])
        : r.refus;

    it('une entrée intacte : sa couche est vidée', () => {
      expect(
        remises(
          remisePeps({ entree: true, prises: [], couche: couche(10, 10) }),
        ),
      ).toEqual([['k', '-10', '10']]);
    });

    it('une entrée dont des unités sont sorties : refusée', () => {
      expect(
        remisePeps({ entree: true, prises: [], couche: couche(10, 7) }),
      ).toEqual({
        refus: 'UNITES_SORTIES',
      });
    });

    it('une entrée qui a comblé un stock négatif : refusée, même au même coût (sans écart)', () => {
      const prises = [{ coucheId: 'n1', quantite: d(3), cout: d(4) }];
      expect(
        remisePeps({ entree: true, prises, couche: couche(10, 7) }),
      ).toEqual({
        refus: 'STOCK_NEGATIF_COMBLE',
      });
    });

    it('une sortie : chaque prise retourne dans sa couche', () => {
      const prises = [
        { coucheId: 'c1', quantite: d(2), cout: d(10) },
        { coucheId: 'c2', quantite: d(2), cout: d(12) },
      ];
      expect(
        remises(remisePeps({ entree: false, prises, couche: null })),
      ).toEqual([
        ['c1', '2', '2'],
        ['c2', '2', '2'],
      ]);
    });

    it('une sortie avec un manque encore ouvert : la couche négative revient à zéro', () => {
      const prises = [{ coucheId: 'c1', quantite: d(2), cout: d(10) }];
      expect(
        remises(
          remisePeps({ entree: false, prises, couche: couche(-3, -3, 10) }),
        ),
      ).toEqual([
        ['c1', '2', '2'],
        ['k', '3', '3'],
      ]);
    });

    it('une sortie dont le manque a été comblé depuis (même en partie) : refusée', () => {
      expect(
        remisePeps({ entree: false, prises: [], couche: couche(-3, -1, 10) }),
      ).toEqual({
        refus: 'MANQUE_COMBLE',
      });
    });
  });
});
