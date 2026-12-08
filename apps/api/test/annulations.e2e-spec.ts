import { randomUUID } from 'node:crypto';
import { contexteStock } from './stock-e2e.js';

interface Fiche {
  id: string;
  numero: string;
  type: string;
  quantite: string;
  coutUnitaire?: string;
  valeur?: string;
  ecartRegularisation?: string;
  annulation: {
    motif: string;
    inverse: { id: string; numero: string };
    auteur: { prenom: string };
  } | null;
  annule: { id: string; numero: string } | null;
}

// Annulations par l'API (vraie base). Coût moyen ici ; PEPS et transferts annulés : 6c-2.
describe('Annulations, API (e2e)', () => {
  const ctx = contexteStock('annulations');
  const { ecrire, lire } = ctx;

  /** Un mouvement accepté ; renvoie sa fiche. */
  const mouvement = async (corps: object, jeton = ctx.acces.adminA) =>
    (await ecrire('mouvements', jeton, corps).expect(201)).body as Fiche;
  const entree = (articleId: string, quantite: string, coutUnitaire: string) =>
    mouvement({
      type: 'ENTREE',
      articleId,
      emplacementId: ctx.listes.a.entrepot,
      quantite,
      coutUnitaire,
    });
  const sortie = (articleId: string, quantite: string) =>
    mouvement({
      type: 'SORTIE',
      articleId,
      emplacementId: ctx.listes.a.entrepot,
      quantite,
      motifId: ctx.listes.a.vente,
    });
  const annuler = (
    id: string,
    jeton = ctx.acces.adminA,
    motif = 'Erreur de saisie',
    cle?: string,
  ) => ecrire(`mouvements/${id}/annuler`, jeton, { motif }, cle);

  describe('coût moyen', () => {
    it('annuler une entrée : l’inverse au coût d’origine, le coût moyen recalculé, les deux fiches reliées', async () => {
      const article = await ctx.nouvelArticle('a');
      await entree(article, '10', '2');
      const aAnnuler = await entree(article, '10', '4');
      expect(await ctx.coutMoyen(article)).toBe('3');

      const res = await annuler(
        aAnnuler.id,
        ctx.acces.adminA,
        '  Facture saisie deux fois  ',
      ).expect(201);

      const { original, inverse } = res.body as {
        original: Fiche;
        inverse: Fiche;
      };
      expect(inverse).toMatchObject({
        type: 'ANNULATION',
        quantite: '-10',
        coutUnitaire: '4',
        valeur: '-40.00',
        ecartRegularisation: '0.00',
        annule: { id: aAnnuler.id, numero: aAnnuler.numero },
      });
      expect(original).toMatchObject({
        id: aAnnuler.id,
        annulation: {
          motif: 'Facture saisie deux fois',
          inverse: { id: inverse.id, numero: inverse.numero },
        },
      });
      expect(await ctx.coutMoyen(article)).toBe('2');
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('10');

      // Le détail le montre aussi ; l'original n'a pas changé (même valeur, même quantité).
      const detail = await lire(
        `mouvements/${aAnnuler.id}`,
        ctx.acces.adminA,
      ).expect(200);
      expect(detail.body).toMatchObject({
        quantite: '10',
        valeur: '40.00',
        annulation: { motif: 'Facture saisie deux fois' },
      });
      const journal = await ctx.proprietaire.journalAudit.findFirst({
        where: { action: 'mouvement.annule', ligneId: aAnnuler.id },
      });
      expect(journal?.valeurApres).toMatchObject({
        inverse: { numero: inverse.numero },
        coutMoyen: '2',
      });
    });

    it('annuler une sortie : les unités reviennent au coût de la sortie', async () => {
      const article = await ctx.nouvelArticle('a');
      await entree(article, '10', '2');
      const aAnnuler = await sortie(article, '4'); // au coût moyen d'alors : 2 $
      await entree(article, '10', '5'); // (6 × 2 + 50) / 16 = 3,875 $
      expect(await ctx.coutMoyen(article)).toBe('3.875');

      const { body } = await annuler(aAnnuler.id).expect(201);

      expect(body.inverse).toMatchObject({
        quantite: '4',
        coutUnitaire: '2',
        valeur: '8.00',
      });
      expect(await ctx.coutMoyen(article)).toBe('3.5'); // (16 × 3,875 + 8) / 20
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('20');
    });

    it('ajustements (hausse et baisse) et stock initial s’annulent ; un stock initial annulé peut être refait', async () => {
      const article = await ctx.nouvelArticle('a');
      const initial = await mouvement({
        type: 'STOCK_INITIAL',
        articleId: article,
        emplacementId: ctx.listes.a.camion,
        quantite: '12',
        coutUnitaire: '1',
      });
      await annuler(initial.id).expect(201);
      // L'original et son inverse ne comptent plus : le bon stock initial se saisit.
      await mouvement({
        type: 'STOCK_INITIAL',
        articleId: article,
        emplacementId: ctx.listes.a.camion,
        quantite: '10',
        coutUnitaire: '1',
      });
      expect(await ctx.solde(article, ctx.listes.a.camion)).toBe('10');

      const ajustement = (sens: 'HAUSSE' | 'BAISSE') =>
        mouvement({
          type: 'AJUSTEMENT',
          sens,
          articleId: article,
          emplacementId: ctx.listes.a.camion,
          quantite: '2',
          motifId: ctx.listes.a.casse,
        });
      await annuler((await ajustement('HAUSSE')).id).expect(201);
      await annuler((await ajustement('BAISSE')).id).expect(201);
      expect(await ctx.solde(article, ctx.listes.a.camion)).toBe('10');
      expect(await ctx.coutMoyen(article)).toBe('1');
    });

    it('cas limite : plus de stock après l’annulation, le coût moyen reste et l’écart garde la différence', async () => {
      const article = await ctx.nouvelArticle('a');
      await entree(article, '10', '2');
      const aAnnuler = await entree(article, '10', '4'); // moyenne 3
      await sortie(article, '10'); // il reste 10 à 3 $

      const { body } = await annuler(aAnnuler.id).expect(201);

      expect(body.inverse).toMatchObject({
        valeur: '-40.00',
        ecartRegularisation: '-10.00',
      }); // 10 × (3 − 4)
      expect(await ctx.coutMoyen(article)).toBe('3');
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('0');
    });
  });

  describe('refus', () => {
    it('une annulation, ou un mouvement déjà annulé, ne s’annule pas', async () => {
      const article = await ctx.nouvelArticle('a');
      const e = await entree(article, '5', '1');
      const { body } = await annuler(e.id).expect(201);

      const encore = await annuler(e.id).expect(409);
      expect(encore.body).toMatchObject({
        code: 'ANNULATION_IMPOSSIBLE',
        details: { raison: 'DEJA_ANNULE' },
      });
      const inverse = await annuler(body.inverse.id).expect(409);
      expect(inverse.body).toMatchObject({
        code: 'ANNULATION_IMPOSSIBLE',
        details: { raison: 'EST_UNE_ANNULATION' },
      });
    });

    it('une entrée dont le stock est déjà sorti : STOCK_INSUFFISANT, comme une sortie', async () => {
      const article = await ctx.nouvelArticle('a');
      const e = await entree(article, '5', '1');
      await sortie(article, '3');

      const res = await annuler(e.id).expect(409);
      expect(res.body).toMatchObject({
        code: 'STOCK_INSUFFISANT',
        details: { disponible: '2' },
      });
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('2');
    });

    it('une entrée qui a comblé un stock négatif : refusée (son écart a déjà réglé les sorties d’avant)', async () => {
      const article = await ctx.nouvelArticle('a');
      await ctx.proprietaire.entreprise.update({
        where: { id: ctx.entreprises.a },
        data: { stockNegatifAutorise: true },
      });
      try {
        await entree(article, '2', '10');
        await sortie(article, '5');
        const comblante = await entree(article, '10', '12'); // l'écart des 6 $
        expect(comblante.ecartRegularisation).toBe('6.00');

        const res = await annuler(comblante.id).expect(409);
        expect(res.body).toMatchObject({
          code: 'ANNULATION_IMPOSSIBLE',
          details: { raison: 'STOCK_NEGATIF_COMBLE' },
        });
      } finally {
        await ctx.proprietaire.entreprise.update({
          where: { id: ctx.entreprises.a },
          data: { stockNegatifAutorise: false },
        });
      }
    });

    it('droits, motif, mouvement inconnu ou d’une autre entreprise', async () => {
      const article = await ctx.nouvelArticle('a');
      const e = await entree(article, '5', '1');

      const employe = await annuler(e.id, ctx.acces.employeA).expect(403);
      expect(employe.body.code).toBe('PERMISSION_REFUSEE');
      const vide = await annuler(e.id, ctx.acces.adminA, '   ').expect(400);
      expect(vide.body.code).toBe('DONNEES_INVALIDES');
      const inconnu = await annuler(randomUUID()).expect(404);
      expect(inconnu.body.code).toBe('INTROUVABLE');
      const autre = await annuler(e.id, ctx.acces.adminB).expect(404); // invisible pour B
      expect(autre.body.code).toBe('INTROUVABLE');

      await annuler(e.id, ctx.acces.gestionnaireA).expect(201);
    });

    it('pas encore : PEPS et transfert (6c-2)', async () => {
      const article = await ctx.nouvelArticle('p');
      const e = (
        await ecrire('mouvements', ctx.acces.adminP, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: ctx.listes.p.entrepot,
          quantite: '5',
          coutUnitaire: '1',
        }).expect(201)
      ).body as Fiche;
      const res = await annuler(e.id, ctx.acces.adminP).expect(409);
      expect(res.body).toMatchObject({ details: { raison: 'A_VENIR' } });
    });
  });

  describe('archivés : l’annulation corrige l’historique, les autres mouvements restent refusés', () => {
    it('article archivé : son entrée s’annule ; une nouvelle entrée est refusée', async () => {
      const article = await ctx.nouvelArticle('a');
      const e = await entree(article, '5', '1');
      await ctx.proprietaire.article.update({
        where: { id: article },
        data: { archive: true },
      });

      await annuler(e.id).expect(201);
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('0');

      const nouvelle = await ecrire('mouvements', ctx.acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: ctx.listes.a.entrepot,
        quantite: '1',
        coutUnitaire: '1',
      }).expect(400);
      expect(nouvelle.body.code).toBe('ARTICLE_INVALIDE');
    });

    it('emplacement archivé : une sortie s’annule (les unités y reviennent) ; une nouvelle entrée y est refusée', async () => {
      const article = await ctx.nouvelArticle('a');
      const remorque = (
        await ctx.proprietaire.emplacement.create({
          data: {
            entrepriseId: ctx.entreprises.a,
            nom: `Remorque ${randomUUID().slice(0, 4)}`,
          },
        })
      ).id;
      await mouvement({
        type: 'ENTREE',
        articleId: article,
        emplacementId: remorque,
        quantite: '5',
        coutUnitaire: '1',
      });
      const s = await mouvement({
        type: 'SORTIE',
        articleId: article,
        emplacementId: remorque,
        quantite: '2',
        motifId: ctx.listes.a.vente,
      });
      await ctx.proprietaire.emplacement.update({
        where: { id: remorque },
        data: { archive: true },
      });

      await annuler(s.id).expect(201);
      expect(await ctx.solde(article, remorque)).toBe('5');

      const nouvelle = await ecrire('mouvements', ctx.acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: remorque,
        quantite: '1',
        coutUnitaire: '1',
      }).expect(400);
      expect(nouvelle.body.code).toBe('EMPLACEMENT_INVALIDE');
    });
  });

  describe('idempotence et concurrence', () => {
    it('même clé : même annulation ; autre route : CLE_DEJA_UTILISEE', async () => {
      const article = await ctx.nouvelArticle('a');
      const e = await entree(article, '5', '1');
      const cle = randomUUID();

      const premier = await annuler(
        e.id,
        ctx.acces.adminA,
        'Doublon',
        cle,
      ).expect(201);
      const rejoue = await annuler(
        e.id,
        ctx.acces.adminA,
        'Doublon',
        cle,
      ).expect(201);
      expect(rejoue.body).toEqual(premier.body);
      expect(
        await ctx.proprietaire.annulation.count({
          where: { mouvementOriginalId: e.id },
        }),
      ).toBe(1);

      const autreRoute = await ecrire(
        'transferts',
        ctx.acces.adminA,
        {
          articleId: article,
          emplacementDepartId: ctx.listes.a.entrepot,
          emplacementArriveeId: ctx.listes.a.camion,
          quantite: '1',
        },
        cle,
      ).expect(409);
      expect(autreRoute.body.code).toBe('CLE_DEJA_UTILISEE');
    });

    it('deux annulations du même mouvement en même temps : une seule passe, l’autre voit « déjà annulé »', async () => {
      // Une sortie : rien ne la retient au contrôle du stock, seul le verrou de l'article départage.
      const article = await ctx.nouvelArticle('a');
      await entree(article, '5', '1');
      const s = await sortie(article, '2');

      const reponses = await Promise.all([annuler(s.id), annuler(s.id)]);

      expect(reponses.map((r) => r.status).toSorted((x, y) => x - y)).toEqual([
        201, 409,
      ]);
      expect(reponses.find((r) => r.status === 409)?.body).toMatchObject({
        code: 'ANNULATION_IMPOSSIBLE',
        details: { raison: 'DEJA_ANNULE' },
      });
      expect(
        await ctx.proprietaire.annulation.count({
          where: { mouvementOriginalId: s.id },
        }),
      ).toBe(1);
      expect(await ctx.solde(article, ctx.listes.a.entrepot)).toBe('5');
    });
  });

  it('invariant après une suite variée : somme des valeurs − somme des écarts = stock × coût moyen', async () => {
    const article = await ctx.nouvelArticle('a');
    const verifier = async () => {
      const { _sum } = await ctx.proprietaire.mouvement.aggregate({
        where: { articleId: article },
        _sum: { valeur: true, ecartRegularisation: true },
      });
      const stock = await ctx.proprietaire.solde.aggregate({
        where: { articleId: article },
        _sum: { quantite: true },
      });
      const total = Number(stock._sum.quantite ?? 0);
      const moyenne = Number((await ctx.coutMoyen(article)) ?? 0);
      const comptable =
        Number(_sum.valeur ?? 0) - Number(_sum.ecartRegularisation ?? 0);
      // Arrondis : la valeur au cent par mouvement, le coût à 6 décimales.
      expect(Math.abs(comptable - total * moyenne)).toBeLessThan(0.05);
    };

    const e1 = await entree(article, '10', '2');
    await verifier();
    const e2 = await entree(article, '5', '3.3');
    await verifier();
    const s1 = await sortie(article, '4');
    await verifier();
    const baisse = await mouvement({
      type: 'AJUSTEMENT',
      sens: 'BAISSE',
      articleId: article,
      emplacementId: ctx.listes.a.entrepot,
      quantite: '1',
      motifId: ctx.listes.a.casse,
    });
    await verifier();
    await ecrire('transferts', ctx.acces.adminA, {
      articleId: article,
      emplacementDepartId: ctx.listes.a.entrepot,
      emplacementArriveeId: ctx.listes.a.camion,
      quantite: '3',
    }).expect(201);
    await verifier();
    await annuler(e2.id).expect(201);
    await verifier();
    await entree(article, '7', '1.75');
    await verifier();
    await annuler(s1.id).expect(201);
    await verifier();
    await annuler(baisse.id).expect(201);
    await verifier();
    await sortie(article, '6');
    await verifier();
    await annuler(e1.id).expect(409); // ses unités sont sorties : refusé, et l'invariant tient toujours
    await verifier();
  });
});
