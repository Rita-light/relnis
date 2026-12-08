import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configurerApp } from '../src/configurer-app.js';
import { Prisma, PrismaClient, Role } from '../src/generated/prisma/client.js';

const SANS_LIMITE = { 'x-test-sans-limite': '1' };

interface Ligne {
  id: string;
  numero: string;
  type: string;
  numeroTransfert: string | null;
  quantite: string;
  quantiteSaisie: string;
  emplacement: { id: string; nom: string };
  coutUnitaire?: string;
  valeur?: string;
}
interface Transfert {
  numeroTransfert: string;
  sortie: Ligne;
  entree: Ligne;
}

// Transferts par l'API, puis les règles de la base attaquées directement (vraie base : verrous, RLS, triggers).
describe('Transferts, API (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient;
  // A : coût moyen ; P : PEPS ; B : une autre entreprise.
  const entreprises = { a: '', p: '', b: '' };
  const listes = {} as Record<
    'a' | 'p' | 'b',
    {
      piece: string;
      boite: string;
      entrepot: string;
      camion: string;
      archive: string;
    }
  >;
  const acces = {
    adminA: '',
    employeA: '',
    comptableA: '',
    adminP: '',
    adminB: '',
  };
  let auteurA = ''; // un utilisateur de A, pour les insertions directes

  const ecrire = (
    route: string,
    jeton: string,
    corps: object,
    cle: string = randomUUID(),
  ) =>
    request(app.getHttpServer())
      .post(`/api/v1/${route}`)
      .set(SANS_LIMITE)
      .set('Cookie', `relnis_acces=${jeton}`)
      .set('Idempotency-Key', cle)
      .send(corps);
  const lire = (chemin: string, jeton: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/${chemin}`)
      .set(SANS_LIMITE)
      .set('Cookie', `relnis_acces=${jeton}`);

  /** Un article neuf (unité Pièce, 1 boîte = 25 pièces), avec ce stock entré à l'entrepôt. */
  const articleAvecStock = async (
    lettre: 'a' | 'p',
    entrees: [string, string][],
  ) => {
    const l = listes[lettre];
    const entrepriseId = entreprises[lettre];
    const { id } = await proprietaire.article.create({
      data: {
        entrepriseId,
        sku: `TR-${randomUUID().slice(0, 8).toUpperCase()}`,
        nom: 'Vis',
        uniteBaseId: l.piece,
      },
    });
    await proprietaire.conversionArticle.create({
      data: { entrepriseId, articleId: id, uniteId: l.boite, facteur: 25 },
    });
    const jeton = lettre === 'a' ? acces.adminA : acces.adminP;
    for (const [quantite, coutUnitaire] of entrees) {
      await ecrire('mouvements', jeton, {
        type: 'ENTREE',
        articleId: id,
        emplacementId: l.entrepot,
        quantite,
        coutUnitaire,
      }).expect(201);
    }
    return id;
  };
  const transfert = (
    lettre: 'a' | 'p',
    articleId: string,
    quantite: string,
    autres: object = {},
  ) => ({
    articleId,
    emplacementDepartId: listes[lettre].entrepot,
    emplacementArriveeId: listes[lettre].camion,
    quantite,
    ...autres,
  });
  const solde = async (articleId: string, emplacementId: string) =>
    (
      await proprietaire.solde.findUnique({
        where: { articleId_emplacementId: { articleId, emplacementId } },
      })
    )?.quantite.toFixed() ?? '0';

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();
    app = module.createNestApplication();
    configurerApp(app);
    await app.init();
    proprietaire = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: app
          .get(ConfigService)
          .getOrThrow<string>('DATABASE_URL_MIGRATION'),
      }),
    });
    const jwt = app.get(JwtService);
    const personne = async (entrepriseId: string, role: Role) => {
      const { id } = await proprietaire.utilisateur.create({
        data: {
          entrepriseId,
          prenom: 'Test',
          nom: role,
          courriel: `transferts-${randomUUID()}@exemple.ca`,
          motDePasseHache: 'sans-objet',
          role,
        },
      });
      return {
        id,
        jeton: await jwt.signAsync({
          sub: id,
          ent: entrepriseId,
          role,
          sid: randomUUID(),
        }),
      };
    };
    for (const [lettre, methode] of [
      ['a', 'COUT_MOYEN'],
      ['p', 'PEPS'],
      ['b', 'COUT_MOYEN'],
    ] as const) {
      const e = (
        await proprietaire.entreprise.create({
          data: {
            nom: `Transferts ${lettre.toUpperCase()}`,
            methodeValorisation: methode,
          },
        })
      ).id;
      entreprises[lettre] = e;
      const unite = async (nom: string) =>
        (
          await proprietaire.unite.create({
            data: { entrepriseId: e, nom, symbole: nom },
          })
        ).id;
      const emplacement = async (nom: string, archive = false) =>
        (
          await proprietaire.emplacement.create({
            data: { entrepriseId: e, nom, archive },
          })
        ).id;
      listes[lettre] = {
        piece: await unite('Pièce'),
        boite: await unite('Boîte'),
        entrepot: await emplacement('Entrepôt'),
        camion: await emplacement('Camion'),
        archive: await emplacement('Ancien', true),
      };
    }
    const adminA = await personne(entreprises.a, 'ADMINISTRATEUR');
    acces.adminA = adminA.jeton;
    auteurA = adminA.id;
    acces.employeA = (await personne(entreprises.a, 'EMPLOYE')).jeton;
    acces.comptableA = (await personne(entreprises.a, 'COMPTABLE')).jeton;
    acces.adminP = (await personne(entreprises.p, 'ADMINISTRATEUR')).jeton;
    acces.adminB = (await personne(entreprises.b, 'ADMINISTRATEUR')).jeton;
  });

  afterAll(async () => {
    const toutes = { entrepriseId: { in: Object.values(entreprises) } };
    // Mouvements, annulations et journal refusent toute suppression : un superutilisateur suspend leurs triggers.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: toutes });
      await tx.annulation.deleteMany({ where: toutes });
      await tx.consommationCouche.deleteMany({ where: toutes });
      await tx.coucheCout.deleteMany({ where: toutes });
      await tx.mouvement.deleteMany({ where: toutes });
    });
    await proprietaire.requeteTraitee.deleteMany({ where: toutes });
    await proprietaire.compteur.deleteMany({ where: toutes });
    await proprietaire.solde.deleteMany({ where: toutes });
    await proprietaire.coutArticle.deleteMany({ where: toutes });
    await proprietaire.conversionArticle.deleteMany({ where: toutes });
    await proprietaire.article.deleteMany({ where: toutes });
    await proprietaire.emplacement.deleteMany({ where: toutes });
    await proprietaire.unite.deleteMany({ where: toutes });
    await proprietaire.utilisateur.deleteMany({ where: toutes });
    await proprietaire.entreprise.deleteMany({
      where: { id: { in: Object.values(entreprises) } },
    });
    await proprietaire.$disconnect();
    await app.close();
  });

  describe('POST /transferts', () => {
    it('coût moyen : deux lignes sous un numéro TR, même coût, valeurs opposées ; le coût ne bouge pas', async () => {
      const article = await articleAvecStock('a', [['100', '2.50']]);
      const coutAvant = await proprietaire.coutArticle.findFirst({
        where: { articleId: article },
      });

      const res = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '2', { uniteId: listes.a.boite }),
      );

      expect(res.status).toBe(201);
      const { numeroTransfert, sortie, entree } = res.body as Transfert;
      expect(numeroTransfert).toMatch(/^TR-\d{4}-\d{6}$/);
      expect(sortie).toMatchObject({
        type: 'TRANSFERT',
        numeroTransfert,
        quantite: '-50',
        quantiteSaisie: '2',
        coutUnitaire: '2.5',
        valeur: '-125.00',
        emplacement: { id: listes.a.entrepot },
      });
      expect(entree).toMatchObject({
        type: 'TRANSFERT',
        numeroTransfert,
        quantite: '50',
        coutUnitaire: '2.5',
        valeur: '125.00',
        emplacement: { id: listes.a.camion },
      });
      expect(sortie.numero).not.toBe(entree.numero); // chaque ligne a son numéro MVT
      expect(await solde(article, listes.a.entrepot)).toBe('50');
      expect(await solde(article, listes.a.camion)).toBe('50');
      const coutApres = await proprietaire.coutArticle.findFirst({
        where: { articleId: article },
      });
      expect(coutApres?.coutMoyen.toFixed()).toBe(
        coutAvant?.coutMoyen.toFixed(),
      );
      const journal = await proprietaire.journalAudit.findFirst({
        where: {
          entrepriseId: entreprises.a,
          action: 'transfert.cree',
          ligneId: sortie.id,
        },
      });
      expect(journal?.valeurApres).toMatchObject({
        numeroTransfert,
        quantite: '50',
        valeur: '125.00',
      });
    });

    it('PEPS : au coût actuel (valeur des couches ÷ stock), sans créer ni consommer de couche', async () => {
      const article = await articleAvecStock('p', [
        ['10', '1'],
        ['10', '3'],
      ]);
      const couches = () =>
        proprietaire.coucheCout.findMany({
          where: { articleId: article },
          orderBy: { creeLe: 'asc' },
        });
      const avant = (await couches()).map((c) => c.quantiteRestante.toFixed());

      const res = await ecrire(
        'transferts',
        acces.adminP,
        transfert('p', article, '15'),
      ).expect(201);

      expect((res.body as Transfert).entree).toMatchObject({
        coutUnitaire: '2',
        valeur: '30.00',
      });
      expect(
        (await couches()).map((c) => c.quantiteRestante.toFixed()),
      ).toEqual(avant);
      expect(
        await proprietaire.consommationCouche.count({
          where: {
            mouvementId: {
              in: [
                (res.body as Transfert).sortie.id,
                (res.body as Transfert).entree.id,
              ],
            },
          },
        }),
      ).toBe(0);
    });

    it('stock insuffisant au départ : toujours refusé, même si l’entreprise permet le stock négatif ; rien n’est écrit', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);
      await proprietaire.entreprise.update({
        where: { id: entreprises.a },
        data: { stockNegatifAutorise: true },
      });
      try {
        const res = await ecrire(
          'transferts',
          acces.adminA,
          transfert('a', article, '11'),
        ).expect(409);
        expect(res.body).toMatchObject({
          code: 'STOCK_INSUFFISANT',
          details: { disponible: '10' },
        });
      } finally {
        await proprietaire.entreprise.update({
          where: { id: entreprises.a },
          data: { stockNegatifAutorise: false },
        });
      }
      expect(
        await proprietaire.mouvement.count({
          where: { articleId: article, type: 'TRANSFERT' },
        }),
      ).toBe(0);
      expect(await solde(article, listes.a.entrepot)).toBe('10');
    });

    it('même emplacement, emplacement archivé (avec le champ en cause), mauvaise route : refusés', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);

      const meme = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '1', {
          emplacementArriveeId: listes.a.entrepot,
        }),
      ).expect(400);
      expect(meme.body.code).toBe('TRANSFERT_MEME_EMPLACEMENT');

      const archive = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '1', {
          emplacementArriveeId: listes.a.archive,
        }),
      ).expect(400);
      expect(archive.body).toMatchObject({
        code: 'EMPLACEMENT_INVALIDE',
        details: { champ: 'emplacementArriveeId' },
      });

      // Un transfert ne passe pas par POST /mouvements.
      const route = await ecrire('mouvements', acces.adminA, {
        type: 'TRANSFERT',
        articleId: article,
        emplacementId: listes.a.camion,
        quantite: '1',
      }).expect(400);
      expect(route.body.code).toBe('DONNEES_INVALIDES');
    });

    it('idempotence : même clé, même transfert ; autre contenu ou autre route : CLE_DEJA_UTILISEE', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);
      const cle = randomUUID();

      const premier = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '2'),
        cle,
      ).expect(201);
      const rejoue = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '2'),
        cle,
      ).expect(201);
      expect(rejoue.body).toEqual(premier.body);
      expect(
        await proprietaire.mouvement.count({
          where: { articleId: article, type: 'TRANSFERT' },
        }),
      ).toBe(2);

      const autre = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '3'),
        cle,
      ).expect(409);
      expect(autre.body.code).toBe('CLE_DEJA_UTILISEE');
      const autreRoute = await ecrire(
        'mouvements',
        acces.adminA,
        {
          type: 'ENTREE',
          articleId: article,
          emplacementId: listes.a.entrepot,
          quantite: '1',
          coutUnitaire: '1',
        },
        cle,
      ).expect(409);
      expect(autreRoute.body.code).toBe('CLE_DEJA_UTILISEE');
    });

    it('droits : l’employé transfère sans voir les coûts ; le comptable ne transfère pas ; une autre entreprise non plus', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);

      const employe = await ecrire(
        'transferts',
        acces.employeA,
        transfert('a', article, '1'),
      ).expect(201);
      const { sortie, entree } = employe.body as Transfert;
      for (const ligne of [sortie, entree]) {
        expect(ligne).not.toHaveProperty('coutUnitaire');
        expect(ligne).not.toHaveProperty('valeur');
      }

      const comptable = await ecrire(
        'transferts',
        acces.comptableA,
        transfert('a', article, '1'),
      ).expect(403);
      expect(comptable.body.code).toBe('PERMISSION_REFUSEE');

      // B ne voit pas l'article de A (isolation) : comme s'il n'existait pas.
      const autre = await ecrire('transferts', acces.adminB, {
        ...transfert('a', article, '1'),
        emplacementDepartId: listes.b.entrepot,
        emplacementArriveeId: listes.b.camion,
      }).expect(400);
      expect(autre.body.code).toBe('ARTICLE_INVALIDE');
    });

    it('en même temps : deux transferts qui vident le même stock, un seul passe ; deux transferts croisés passent', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);
      const [r1, r2] = await Promise.all([
        ecrire('transferts', acces.adminA, transfert('a', article, '7')),
        ecrire('transferts', acces.adminA, transfert('a', article, '7')),
      ]);
      expect([r1.status, r2.status].toSorted((x, y) => x - y)).toEqual([
        201, 409,
      ]);
      expect(await solde(article, listes.a.entrepot)).toBe('3');

      // Entrepôt → camion et camion → entrepôt ensemble : soldes verrouillés dans le même ordre, pas d'interblocage.
      const croises = await Promise.all([
        ecrire('transferts', acces.adminA, transfert('a', article, '2')),
        ecrire('transferts', acces.adminA, {
          ...transfert('a', article, '4'),
          emplacementDepartId: listes.a.camion,
          emplacementArriveeId: listes.a.entrepot,
        }),
      ]);
      expect(croises.map((r) => r.status)).toEqual([201, 201]);
      expect(await solde(article, listes.a.entrepot)).toBe('5');
      expect(await solde(article, listes.a.camion)).toBe('5');
    });
  });

  describe('lecture', () => {
    it('liste et détail : le numéro TR et l’autre ligne (son emplacement) ; pas d’annulation', async () => {
      const article = await articleAvecStock('a', [['10', '1']]);
      const { body } = await ecrire(
        'transferts',
        acces.adminA,
        transfert('a', article, '4'),
      ).expect(201);
      const { numeroTransfert, sortie, entree } = body as Transfert;

      const liste = await lire(
        `mouvements?articleId=${article}&type=TRANSFERT`,
        acces.adminA,
      ).expect(200);
      expect(liste.body.total).toBe(2);
      const ligneSortie = liste.body.mouvements.find(
        (m: Ligne) => m.id === sortie.id,
      );
      expect(ligneSortie).toMatchObject({
        numeroTransfert,
        ligneLiee: {
          id: entree.id,
          numero: entree.numero,
          emplacement: { nom: 'Camion' },
        },
        annulation: null,
        annule: null,
      });

      const detail = await lire(`mouvements/${entree.id}`, acces.adminA).expect(
        200,
      );
      expect(detail.body).toMatchObject({
        numeroTransfert,
        ligneLiee: { id: sortie.id, emplacement: { nom: 'Entrepôt' } },
      });
      const entreeSimple = await lire(
        `mouvements?articleId=${article}&type=ENTREE`,
        acces.adminA,
      ).expect(200);
      expect(entreeSimple.body.mouvements[0]).toMatchObject({
        numeroTransfert: null,
        ligneLiee: null,
      });
    });
  });

  // Le filet de la base : chaque règle est attaquée directement (propriétaire des tables), avec un témoin accepté.
  describe('règles de la base', () => {
    let n = 0;
    let article = '';
    beforeAll(async () => {
      article = (
        await proprietaire.article.create({
          data: {
            entrepriseId: entreprises.a,
            sku: `BASE-${randomUUID().slice(0, 8).toUpperCase()}`,
            nom: 'Base',
            uniteBaseId: listes.a.piece,
          },
        })
      ).id;
    });
    /** Une ligne de mouvement complète ; autres : ce que le test change. */
    const ligne = (
      autres: Partial<Prisma.MouvementCreateManyInput>,
    ): Prisma.MouvementCreateManyInput => ({
      entrepriseId: entreprises.a,
      numero: `MVT-2099-${String(++n).padStart(6, '0')}`,
      type: 'ENTREE',
      articleId: article,
      emplacementId: listes.a.entrepot,
      quantite: '5',
      quantiteSaisie: '5',
      uniteSaisieId: listes.a.piece,
      facteurSaisie: '1',
      coutUnitaire: '2',
      valeur: '10',
      auteurId: auteurA,
      ...autres,
    });
    const tr = () => `TR-2099-${String(++n).padStart(6, '0')}`;
    /** Deux lignes de transfert ; modifs : appliquées à la ligne d'arrivée. */
    const paire = (
      numeroTransfert: string,
      modifs: Partial<Prisma.MouvementCreateManyInput> = {},
    ) => [
      ligne({
        type: 'TRANSFERT',
        numeroTransfert,
        quantite: '-5',
        valeur: '-10',
      }),
      ligne({
        type: 'TRANSFERT',
        numeroTransfert,
        emplacementId: listes.a.camion,
        ...modifs,
      }),
    ];
    const inserer = (lignes: Prisma.MouvementCreateManyInput[]) =>
      proprietaire.$transaction((tx) =>
        tx.mouvement.createMany({ data: lignes }),
      );

    it('transfert : les deux lignes opposées passent (témoin) ; une seule, quantités ou valeurs non opposées : refusé', async () => {
      await expect(inserer(paire(tr()))).resolves.toEqual({ count: 2 });
      await expect(inserer(paire(tr()).slice(0, 1))).rejects.toThrow(
        /deux lignes opposées/,
      );
      await expect(
        inserer(paire(tr(), { quantite: '4', quantiteSaisie: '4' })),
      ).rejects.toThrow(/deux lignes opposées/);
      await expect(inserer(paire(tr(), { valeur: '9' }))).rejects.toThrow(
        /deux lignes opposées/,
      );
      await expect(
        inserer(paire(tr(), { emplacementId: listes.a.entrepot })),
      ).rejects.toThrow(/deux lignes opposées/);
    });

    it('numéro TR : obligatoire sur un transfert, interdit ailleurs, au bon format', async () => {
      await expect(
        inserer([ligne({ type: 'TRANSFERT', quantite: '-5', valeur: '-10' })]),
      ).rejects.toThrow(/mouvements_numero_transfert/);
      await expect(inserer([ligne({ numeroTransfert: tr() })])).rejects.toThrow(
        /mouvements_numero_transfert/,
      );
      await expect(inserer(paire('TR-99-1'))).rejects.toThrow(
        /mouvements_numero_transfert/,
      );
    });

    describe('annulations', () => {
      /** Un original et son inverse, puis leur lien ; inverse : ce que le test change à l'inverse. */
      const annuler = async (
        inverse: Partial<Prisma.MouvementCreateManyInput> = {},
        motif = 'Erreur de saisie',
      ) => {
        const original = ligne({});
        const contraire = ligne({
          type: 'ANNULATION',
          quantite: '-5',
          valeur: '-10',
          ...inverse,
        });
        const originalId = randomUUID();
        const inverseId = randomUUID();
        return proprietaire.$transaction(async (tx) => {
          await tx.mouvement.createMany({
            data: [
              { ...original, id: originalId },
              { ...contraire, id: inverseId },
            ],
          });
          await tx.annulation.create({
            data: {
              entrepriseId: entreprises.a,
              mouvementOriginalId: originalId,
              mouvementInverseId: inverseId,
              motif,
              auteurId: auteurA,
            },
          });
          return originalId;
        });
      };

      it('l’inverse exact passe (témoin) ; quantité, valeur, emplacement différents ou motif vide : refusé', async () => {
        await expect(annuler()).resolves.toBeTruthy();
        await expect(
          annuler({ quantite: '-4', quantiteSaisie: '4' }),
        ).rejects.toThrow(/compenser exactement/);
        await expect(annuler({ valeur: '-9' })).rejects.toThrow(
          /compenser exactement/,
        );
        await expect(
          annuler({ emplacementId: listes.a.camion }),
        ).rejects.toThrow(/compenser exactement/);
        await expect(annuler({ type: 'SORTIE' })).rejects.toThrow(
          /compenser exactement/,
        );
        await expect(annuler({}, '   ')).rejects.toThrow(/annulations_motif/);
      });

      it('un mouvement d’annulation sans lien : refusé à la fin de la transaction', async () => {
        await expect(
          inserer([
            ligne({ type: 'ANNULATION', quantite: '-5', valeur: '-10' }),
          ]),
        ).rejects.toThrow(/pas de lien/);
      });

      it('une annulation ne se modifie ni ne se supprime, même par le propriétaire', async () => {
        const originalId = await annuler();
        await expect(
          proprietaire.annulation.updateMany({
            where: { mouvementOriginalId: originalId },
            data: { motif: 'Autre' },
          }),
        ).rejects.toThrow(/ajout seulement/);
        await expect(
          proprietaire.annulation.deleteMany({
            where: { mouvementOriginalId: originalId },
          }),
        ).rejects.toThrow(/ajout seulement/);
      });
    });
  });
});
