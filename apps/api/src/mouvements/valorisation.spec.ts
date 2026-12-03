import { Prisma } from '../generated/prisma/client.js';
import {
  combler,
  consommer,
  entreeCoutMoyen,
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
});
