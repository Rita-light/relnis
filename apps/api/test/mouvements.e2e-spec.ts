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
import { PrismaClient, Role } from '../src/generated/prisma/client.js';

const SANS_LIMITE = { 'x-test-sans-limite': '1' };

interface Mouvement {
  id: string;
  numero: string;
  quantite: string;
  coutUnitaire?: string;
  valeur?: string;
  ecartRegularisation?: string;
}

// Mouvements par l'API : vraie base (verrous, RLS, triggers), deux méthodes de coût.
describe('Mouvements, API (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient;
  // A : coût moyen ; P : PEPS ; B : une autre entreprise.
  const entreprises = { a: '', p: '', b: '' };
  const acces = {
    adminA: '',
    gestionnaireA: '',
    employeA: '',
    comptableA: '',
    adminP: '',
    adminB: '',
  };
  const listes = {} as Record<
    'a' | 'p' | 'b',
    {
      piece: string;
      boite: string;
      tiers: string;
      entrepot: string;
      camion: string;
      archive: string;
      achat: string;
      vente: string;
      casse: string;
      vieux: string;
    }
  >;

  /** Entreprises créées par un test, nettoyées avec les autres. */
  const supplementaires: string[] = [];
  /** Une personne de l'entreprise et son jeton d'accès. */
  let personne: (entrepriseId: string, role: Role) => Promise<string>;

  const poster = (jeton: string, corps: object, cle: string = randomUUID()) =>
    request(app.getHttpServer())
      .post('/api/v1/mouvements')
      .set(SANS_LIMITE)
      .set('Cookie', `relnis_acces=${jeton}`)
      .set('Idempotency-Key', cle)
      .send(corps);
  /** Un mouvement accepté (201) ; renvoie son corps. */
  const valider = async (jeton: string, corps: object) =>
    (await poster(jeton, corps).expect(201)).body as Mouvement;

  /** Un article neuf : unité de base Pièce, 1 boîte = 25 pièces, 1 tiers = 0,3333 pièce. */
  const nouvelArticle = async (lettre: 'a' | 'p' | 'b') => {
    const l = listes[lettre];
    const entrepriseId = entreprises[lettre];
    const { id } = await proprietaire.article.create({
      data: {
        entrepriseId,
        sku: `MVT-${randomUUID().slice(0, 8).toUpperCase()}`,
        nom: 'Article de test',
        uniteBaseId: l.piece,
      },
    });
    await proprietaire.conversionArticle.createMany({
      data: [
        { entrepriseId, articleId: id, uniteId: l.boite, facteur: 25 },
        { entrepriseId, articleId: id, uniteId: l.tiers, facteur: '0.3333' },
      ],
    });
    return id;
  };
  const solde = async (articleId: string, emplacementId: string) =>
    (
      await proprietaire.solde.findUnique({
        where: { articleId_emplacementId: { articleId, emplacementId } },
      })
    )?.quantite.toFixed() ?? '0';
  const somme = async (articleId: string, emplacementId: string) =>
    (
      await proprietaire.mouvement.aggregate({
        where: { articleId, emplacementId },
        _sum: { quantite: true },
      })
    )._sum.quantite?.toFixed() ?? '0';
  const coutDe = (articleId: string) =>
    proprietaire.coutArticle.findFirst({ where: { articleId } });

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
    personne = async (entrepriseId: string, role: Role) => {
      const { id } = await proprietaire.utilisateur.create({
        data: {
          entrepriseId,
          prenom: 'Test',
          nom: role,
          courriel: `mouvements-${randomUUID()}@exemple.ca`,
          motDePasseHache: 'sans-objet',
          role,
        },
      });
      return jwt.signAsync({
        sub: id,
        ent: entrepriseId,
        role,
        sid: randomUUID(),
      });
    };
    for (const [lettre, methode] of [
      ['a', 'COUT_MOYEN'],
      ['p', 'PEPS'],
      ['b', 'COUT_MOYEN'],
    ] as const) {
      const e = (
        await proprietaire.entreprise.create({
          data: {
            nom: `Mouvements ${lettre.toUpperCase()}`,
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
      const motif = async (
        nom: string,
        type: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT',
        archive = false,
      ) =>
        (
          await proprietaire.motif.create({
            data: { entrepriseId: e, nom, type, archive },
          })
        ).id;
      listes[lettre] = {
        piece: await unite('Pièce'),
        boite: await unite('Boîte'),
        tiers: await unite('Tiers'),
        entrepot: await emplacement('Entrepôt'),
        camion: await emplacement('Camion'),
        archive: await emplacement('Ancien', true),
        achat: await motif('Achat', 'ENTREE'),
        vente: await motif('Vente', 'SORTIE'),
        casse: await motif('Casse', 'AJUSTEMENT'),
        vieux: await motif('Vieux', 'SORTIE', true),
      };
    }
    acces.adminA = await personne(entreprises.a, 'ADMINISTRATEUR');
    acces.gestionnaireA = await personne(entreprises.a, 'GESTIONNAIRE');
    acces.employeA = await personne(entreprises.a, 'EMPLOYE');
    acces.comptableA = await personne(entreprises.a, 'COMPTABLE');
    acces.adminP = await personne(entreprises.p, 'ADMINISTRATEUR');
    acces.adminB = await personne(entreprises.b, 'ADMINISTRATEUR');
  });

  afterAll(async () => {
    const ids = [...Object.values(entreprises), ...supplementaires];
    const toutes = { entrepriseId: { in: ids } };
    // Mouvements et journal refusent toute suppression : un superutilisateur (local, CI) suspend leurs triggers.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: toutes });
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
    await proprietaire.motif.deleteMany({ where: toutes });
    await proprietaire.emplacement.deleteMany({ where: toutes });
    await proprietaire.unite.deleteMany({ where: toutes });
    await proprietaire.utilisateur.deleteMany({ where: toutes });
    await proprietaire.entreprise.deleteMany({ where: { id: { in: ids } } });
    await proprietaire.$disconnect();
    await app.close();
  });

  describe('coût moyen', () => {
    it('entrée en boîtes : convertie en pièces, coût par pièce, valeur au cent ; puis moyenne et sortie', async () => {
      const article = await nouvelArticle('a');
      const { entrepot, boite, vente } = listes.a;

      const entree = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '3',
        uniteId: boite,
        coutUnitaire: '20',
      });
      expect(entree).toMatchObject({
        quantite: '75',
        coutUnitaire: '0.8',
        valeur: '60.00',
      });
      expect(entree.numero).toMatch(/^MVT-\d{4}-\d{6}$/);

      await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '25',
        coutUnitaire: '1.2',
      });
      expect((await coutDe(article))?.coutMoyen.toFixed()).toBe('0.9'); // (75 × 0,8 + 25 × 1,2) / 100

      const sortie = await valider(acces.adminA, {
        type: 'SORTIE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '10',
        motifId: vente,
      });
      expect(sortie).toMatchObject({
        quantite: '-10',
        coutUnitaire: '0.9',
        valeur: '-9.00',
      });
      expect(await solde(article, entrepot)).toBe('90');
    });

    it('stock négatif permis : l’entrée qui le comble enregistre l’écart (exemple des 6 $)', async () => {
      await proprietaire.entreprise.update({
        where: { id: entreprises.a },
        data: { stockNegatifAutorise: true },
      });
      const article = await nouvelArticle('a');
      const { entrepot, vente } = listes.a;
      try {
        await valider(acces.adminA, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '2',
          coutUnitaire: '10',
        });
        const sortie = await valider(acces.adminA, {
          type: 'SORTIE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '5',
          motifId: vente,
        });
        expect(sortie.valeur).toBe('-50.00');
        const entree = await valider(acces.adminA, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '10',
          coutUnitaire: '12',
        });
        expect(entree.ecartRegularisation).toBe('6.00');
        expect((await coutDe(article))?.coutMoyen.toFixed()).toBe('12');
        expect(await solde(article, entrepot)).toBe('7');
      } finally {
        await proprietaire.entreprise.update({
          where: { id: entreprises.a },
          data: { stockNegatifAutorise: false },
        });
      }
    });
  });

  describe('PEPS', () => {
    it('une sortie prend les couches les plus anciennes d’abord ; chaque prise est gardée', async () => {
      const article = await nouvelArticle('p');
      const { entrepot, vente } = listes.p;
      await valider(acces.adminP, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '2',
        coutUnitaire: '10',
      });
      await valider(acces.adminP, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '5',
        coutUnitaire: '12',
      });

      const sortie = await valider(acces.adminP, {
        type: 'SORTIE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '4',
        motifId: vente,
      });
      expect(sortie).toMatchObject({ coutUnitaire: '11', valeur: '-44.00' }); // 2 × 10 + 2 × 12
      const couches = await proprietaire.coucheCout.findMany({
        where: { articleId: article },
        orderBy: { creeLe: 'asc' },
      });
      expect(couches.map((c) => c.quantiteRestante.toFixed())).toEqual([
        '0',
        '3',
      ]);
      expect(
        await proprietaire.consommationCouche.count({
          where: { mouvementId: sortie.id },
        }),
      ).toBe(2);
    });

    it('stock négatif permis : le manque devient une couche négative, comblée par l’entrée suivante (avec l’écart)', async () => {
      await proprietaire.entreprise.update({
        where: { id: entreprises.p },
        data: { stockNegatifAutorise: true },
      });
      const article = await nouvelArticle('p');
      const { entrepot, vente } = listes.p;
      try {
        await valider(acces.adminP, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '2',
          coutUnitaire: '10',
        });
        const sortie = await valider(acces.adminP, {
          type: 'SORTIE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '5',
          motifId: vente,
        });
        expect(sortie.valeur).toBe('-50.00'); // 2 pris à 10 $, 3 manquants au dernier coût (10 $)
        const entree = await valider(acces.adminP, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '10',
          coutUnitaire: '12',
        });
        expect(entree.ecartRegularisation).toBe('6.00');
        const couches = await proprietaire.coucheCout.findMany({
          where: { articleId: article },
          orderBy: { creeLe: 'asc' },
        });
        expect(couches.map((c) => c.quantiteRestante.toFixed())).toEqual([
          '0',
          '0',
          '7',
        ]);
      } finally {
        await proprietaire.entreprise.update({
          where: { id: entreprises.p },
          data: { stockNegatifAutorise: false },
        });
      }
    });
  });

  it('le solde reste toujours égal à la somme des mouvements', async () => {
    const article = await nouvelArticle('a');
    const { entrepot, camion, vente, casse } = listes.a;
    await valider(acces.adminA, {
      type: 'STOCK_INITIAL',
      articleId: article,
      emplacementId: entrepot,
      quantite: '40',
      coutUnitaire: '2',
    });
    await valider(acces.adminA, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: camion,
      quantite: '1',
      uniteId: listes.a.boite,
      coutUnitaire: '50',
    });
    await valider(acces.adminA, {
      type: 'SORTIE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '7.5',
      motifId: vente,
    });
    await valider(acces.adminA, {
      type: 'AJUSTEMENT',
      sens: 'BAISSE',
      articleId: article,
      emplacementId: camion,
      quantite: '3',
      motifId: casse,
    });
    await valider(acces.adminA, {
      type: 'AJUSTEMENT',
      sens: 'HAUSSE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '0.5',
      motifId: casse,
    });

    for (const emplacement of [entrepot, camion]) {
      expect(await solde(article, emplacement)).toBe(
        await somme(article, emplacement),
      );
    }
    expect(await solde(article, entrepot)).toBe('33');
    expect(await solde(article, camion)).toBe('22');
  });

  it('stock insuffisant à l’emplacement : 409 avec la quantité disponible ; rien n’est écrit', async () => {
    const article = await nouvelArticle('a');
    const { entrepot, camion, vente } = listes.a;
    await valider(acces.adminA, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: camion,
      quantite: '10',
      coutUnitaire: '1',
    });
    const avant = await proprietaire.mouvement.count({
      where: { articleId: article },
    });

    // 10 au camion, 0 à l'entrepôt : le refus porte sur l'emplacement, pas sur le total.
    const res = await poster(acces.adminA, {
      type: 'SORTIE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '1',
      motifId: vente,
    }).expect(409);
    expect(res.body).toMatchObject({
      code: 'STOCK_INSUFFISANT',
      details: { disponible: '0' },
    });
    expect(
      await proprietaire.mouvement.count({ where: { articleId: article } }),
    ).toBe(avant);
  });

  it('sorties simultanées : jamais sous zéro, le solde suit', async () => {
    const article = await nouvelArticle('a');
    const { entrepot, vente } = listes.a;
    await valider(acces.adminA, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '10',
      coutUnitaire: '1',
    });

    const statuts = await Promise.all(
      [1, 2, 3].map(() =>
        poster(acces.adminA, {
          type: 'SORTIE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '4',
          motifId: vente,
        }).then((r) => r.status),
      ),
    );
    expect(statuts.toSorted((x, y) => x - y)).toEqual([201, 201, 409]);
    expect(await solde(article, entrepot)).toBe('2');
    expect(await somme(article, entrepot)).toBe('2');
  });

  it('numéros qui se suivent, sans trou, même après un refus', async () => {
    const article = await nouvelArticle('b');
    const { entrepot, vente } = listes.b;
    const numero = (m: Mouvement) => Number(m.numero.slice(-6));
    const premier = await valider(acces.adminB, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '1',
      coutUnitaire: '1',
    });
    await poster(acces.adminB, {
      type: 'SORTIE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '5',
      motifId: vente,
    }).expect(409);
    const second = await valider(acces.adminB, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: entrepot,
      quantite: '1',
      coutUnitaire: '1',
    });
    expect(numero(second)).toBe(numero(premier) + 1);
  });

  describe('idempotence', () => {
    it('la même clé et le même contenu : le même mouvement, une seule fois, même en même temps', async () => {
      const article = await nouvelArticle('a');
      const corps = {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '4',
        coutUnitaire: '1',
      };
      const cle = randomUUID();

      const reponses = await Promise.all(
        [1, 2, 3].map(() => poster(acces.adminA, corps, cle)),
      );
      expect(new Set(reponses.map((r) => (r.body as Mouvement).id)).size).toBe(
        1,
      );
      expect(reponses.map((r) => r.status)).toEqual([201, 201, 201]);
      expect(
        await proprietaire.mouvement.count({ where: { articleId: article } }),
      ).toBe(1);
      expect(await solde(article, listes.a.entrepot)).toBe('4');
    });

    it('la même clé avec un autre contenu : 409 ; sans clé : 400', async () => {
      const article = await nouvelArticle('a');
      const corps = {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '4',
        coutUnitaire: '1',
      };
      const cle = randomUUID();
      await poster(acces.adminA, corps, cle).expect(201);

      const autre = await poster(
        acces.adminA,
        { ...corps, quantite: '5' },
        cle,
      ).expect(409);
      expect(autre.body.code).toBe('CLE_DEJA_UTILISEE');
      const sansCle = await request(app.getHttpServer())
        .post('/api/v1/mouvements')
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${acces.adminA}`)
        .send(corps)
        .expect(400);
      expect(sansCle.body.code).toBe('CLE_REQUISE');
    });
  });

  describe('droits', () => {
    it('l’employé fait entrées, sorties et ajustements, sans jamais recevoir les coûts', async () => {
      const article = await nouvelArticle('a');
      const { entrepot, vente, casse } = listes.a;
      const reponses = [
        await valider(acces.employeA, {
          type: 'ENTREE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '5',
          coutUnitaire: '2',
        }),
        await valider(acces.employeA, {
          type: 'SORTIE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '1',
          motifId: vente,
        }),
        await valider(acces.employeA, {
          type: 'AJUSTEMENT',
          sens: 'BAISSE',
          articleId: article,
          emplacementId: entrepot,
          quantite: '1',
          motifId: casse,
        }),
      ];
      for (const m of reponses) {
        expect(m).not.toHaveProperty('coutUnitaire');
        expect(m).not.toHaveProperty('valeur');
        expect(m).not.toHaveProperty('ecartRegularisation');
      }
    });

    it('stock initial : gestionnaire oui, employé non ; le comptable ne crée rien', async () => {
      const article = await nouvelArticle('a');
      const corps = {
        type: 'STOCK_INITIAL',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '5',
        coutUnitaire: '1',
      };

      expect((await poster(acces.employeA, corps).expect(403)).body.code).toBe(
        'PERMISSION_REFUSEE',
      );
      expect(
        (await poster(acces.comptableA, corps).expect(403)).body.code,
      ).toBe('PERMISSION_REFUSEE');
      await poster(acces.gestionnaireA, corps).expect(201);
    });
  });

  describe('refus', () => {
    it.each([
      ['entrée sans coût', { type: 'ENTREE', quantite: '1' }, 'COUT_REQUIS'],
      [
        'sortie avec un coût',
        { type: 'SORTIE', quantite: '1', motifId: 'vente', coutUnitaire: '1' },
        'COUT_NON_PERMIS',
      ],
      ['sortie sans motif', { type: 'SORTIE', quantite: '1' }, 'MOTIF_REQUIS'],
      [
        'motif d’un autre type',
        { type: 'SORTIE', quantite: '1', motifId: 'casse' },
        'MOTIF_INVALIDE',
      ],
      [
        'motif archivé',
        { type: 'SORTIE', quantite: '1', motifId: 'vieux' },
        'MOTIF_INVALIDE',
      ],
      [
        'motif au stock initial',
        {
          type: 'STOCK_INITIAL',
          quantite: '1',
          coutUnitaire: '1',
          motifId: 'achat',
        },
        'MOTIF_INVALIDE',
      ],
      [
        'conversion inexacte (1,5 tiers)',
        {
          type: 'ENTREE',
          quantite: '1.5',
          uniteId: 'tiers',
          coutUnitaire: '1',
        },
        'CONVERSION_INEXACTE',
      ],
      [
        'emplacement archivé',
        {
          type: 'ENTREE',
          quantite: '1',
          coutUnitaire: '1',
          emplacementId: 'archive',
        },
        'EMPLACEMENT_INVALIDE',
      ],
      [
        'ajustement sans sens',
        { type: 'AJUSTEMENT', quantite: '1', motifId: 'casse' },
        'DONNEES_INVALIDES',
      ],
      [
        'sens sur une entrée',
        { type: 'ENTREE', sens: 'HAUSSE', quantite: '1', coutUnitaire: '1' },
        'DONNEES_INVALIDES',
      ],
      [
        'quantité nulle',
        { type: 'ENTREE', quantite: '0', coutUnitaire: '1' },
        'DONNEES_INVALIDES',
      ],
      [
        'quantité convertie trop grande',
        {
          type: 'ENTREE',
          quantite: '99999999999',
          uniteId: 'boite',
          coutUnitaire: '1',
        },
        'QUANTITE_TROP_GRANDE',
      ],
      [
        'coût par pièce trop grand (10 tiers à 999 999 999 999 $)',
        {
          type: 'ENTREE',
          quantite: '10',
          uniteId: 'tiers',
          coutUnitaire: '999999999999',
        },
        'MONTANT_TROP_GRAND',
      ],
      [
        'valeur trop grande',
        { type: 'ENTREE', quantite: '1000000', coutUnitaire: '10000000' },
        'MONTANT_TROP_GRAND',
      ],
    ])('%s (400)', async (_cas, corps, code) => {
      const article = await nouvelArticle('a');
      const l = listes.a;
      // Les noms (« vente », « tiers »…) désignent les listes préparées pour A.
      const id = (valeur: unknown) =>
        typeof valeur === 'string' && valeur in l
          ? l[valeur as keyof typeof l]
          : valeur;
      const res = await poster(acces.adminA, {
        articleId: article,
        emplacementId: l.entrepot,
        ...Object.fromEntries(
          Object.entries(corps).map(([k, v]) => [
            k,
            k.endsWith('Id') ? id(v) : v,
          ]),
        ),
      }).expect(400);
      expect(res.body.code).toBe(code);
    });

    it('unité qui n’est pas celle de l’article, article archivé ou d’une autre entreprise', async () => {
      const article = await nouvelArticle('a');
      const etranger = await nouvelArticle('b');
      const autreUnite = (
        await proprietaire.unite.create({
          data: { entrepriseId: entreprises.a, nom: 'Rouleau', symbole: 'rl' },
        })
      ).id;
      const entree = {
        type: 'ENTREE',
        emplacementId: listes.a.entrepot,
        quantite: '1',
        coutUnitaire: '1',
      };

      expect(
        (
          await poster(acces.adminA, {
            ...entree,
            articleId: article,
            uniteId: autreUnite,
          }).expect(400)
        ).body.code,
      ).toBe('UNITE_INVALIDE');
      expect(
        (
          await poster(acces.adminA, { ...entree, articleId: etranger }).expect(
            400,
          )
        ).body.code,
      ).toBe('ARTICLE_INVALIDE');
      await proprietaire.article.update({
        where: { id: article },
        data: { archive: true },
      });
      expect(
        (
          await poster(acces.adminA, { ...entree, articleId: article }).expect(
            400,
          )
        ).body.code,
      ).toBe('ARTICLE_INVALIDE');
    });

    it('stock initial : une seule fois, avant tout autre mouvement à cet emplacement', async () => {
      const article = await nouvelArticle('a');
      const corps = {
        type: 'STOCK_INITIAL',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '5',
        coutUnitaire: '1',
      };
      await valider(acces.adminA, corps);

      expect((await poster(acces.adminA, corps).expect(409)).body.code).toBe(
        'STOCK_INITIAL_IMPOSSIBLE',
      );
      await valider(acces.adminA, { ...corps, emplacementId: listes.a.camion }); // un autre emplacement : permis
    });

    it('ajustement à la hausse : coût demandé seulement si l’article n’en a aucun', async () => {
      const article = await nouvelArticle('a');
      const hausse = {
        type: 'AJUSTEMENT',
        sens: 'HAUSSE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '2',
        motifId: listes.a.casse,
      };

      expect((await poster(acces.adminA, hausse).expect(400)).body.code).toBe(
        'COUT_REQUIS',
      );
      expect(
        (await valider(acces.adminA, { ...hausse, coutUnitaire: '3' }))
          .coutUnitaire,
      ).toBe('3');
      expect(
        (
          await poster(acces.adminA, { ...hausse, coutUnitaire: '4' }).expect(
            400,
          )
        ).body.code,
      ).toBe('COUT_NON_PERMIS');
      expect((await valider(acces.adminA, hausse)).coutUnitaire).toBe('3'); // au coût actuel
    });
  });

  it('premier mouvement et changement de méthode en même temps : le mouvement suit la méthode enregistrée', async () => {
    const e = (
      await proprietaire.entreprise.create({
        data: { nom: 'Mouvements course' },
      })
    ).id;
    supplementaires.push(e);
    const jeton = await personne(e, 'ADMINISTRATEUR');
    const piece = (
      await proprietaire.unite.create({
        data: { entrepriseId: e, nom: 'Pièce', symbole: 'pc' },
      })
    ).id;
    const emplacement = (
      await proprietaire.emplacement.create({
        data: { entrepriseId: e, nom: 'Entrepôt' },
      })
    ).id;
    const article = (
      await proprietaire.article.create({
        data: {
          entrepriseId: e,
          sku: 'COURSE-1',
          nom: 'Course',
          uniteBaseId: piece,
        },
      })
    ).id;

    const [reglage, mouvement] = await Promise.all([
      request(app.getHttpServer())
        .patch('/api/v1/entreprise')
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${jeton}`)
        .send({ methodeValorisation: 'PEPS' }),
      poster(jeton, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: emplacement,
        quantite: '5',
        coutUnitaire: '1',
      }),
    ]);

    expect(mouvement.status).toBe(201);
    expect([200, 409]).toContain(reglage.status); // jamais 500
    const { methodeValorisation } =
      await proprietaire.entreprise.findUniqueOrThrow({ where: { id: e } });
    // En PEPS, l'entrée a sa couche ; au coût moyen, aucune.
    expect(
      await proprietaire.coucheCout.count({ where: { articleId: article } }),
    ).toBe(methodeValorisation === 'PEPS' ? 1 : 0);
  });

  it('méthode de coût et devise verrouillées dès le premier mouvement ; le reste des paramètres se change encore', async () => {
    const article = await nouvelArticle('b');
    await valider(acces.adminB, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: listes.b.entrepot,
      quantite: '1',
      coutUnitaire: '1',
    });
    const patcher = (corps: object) =>
      request(app.getHttpServer())
        .patch('/api/v1/entreprise')
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${acces.adminB}`)
        .send(corps);

    expect(
      (await patcher({ methodeValorisation: 'PEPS' }).expect(409)).body.code,
    ).toBe('VALORISATION_VERROUILLEE');
    expect((await patcher({ devise: 'USD' }).expect(409)).body.code).toBe(
      'VALORISATION_VERROUILLEE',
    );
    await patcher({ nom: 'Mouvements B renommée' }).expect(200);
  });

  it('un article qui a des mouvements ne se supprime plus (on l’archive)', async () => {
    const article = await nouvelArticle('a');
    await valider(acces.adminA, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: listes.a.entrepot,
      quantite: '1',
      coutUnitaire: '1',
    });
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/articles/${article}`)
      .set(SANS_LIMITE)
      .set('Cookie', `relnis_acces=${acces.adminA}`)
      .expect(409);
    expect(res.body.code).toBe('ELEMENT_UTILISE');
  });

  it('chaque mouvement va au journal', async () => {
    const article = await nouvelArticle('a');
    const m = await valider(acces.adminA, {
      type: 'ENTREE',
      articleId: article,
      emplacementId: listes.a.entrepot,
      quantite: '2',
      coutUnitaire: '1',
    });
    const [entree] = await proprietaire.journalAudit.findMany({
      where: { ligneId: m.id },
    });
    expect(entree).toMatchObject({
      action: 'mouvement.cree',
      valeurApres: expect.objectContaining({ numero: m.numero, quantite: '2' }),
    });
  });

  describe('lectures', () => {
    const lire = (jeton: string, chemin: string) =>
      request(app.getHttpServer())
        .get(`/api/v1/${chemin}`)
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${jeton}`);

    it('liste du plus récent au plus ancien, filtrée par article, emplacement et type, par pages', async () => {
      const article = await nouvelArticle('a');
      const { entrepot, camion, vente } = listes.a;
      const premier = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '10',
        coutUnitaire: '1',
      });
      const deuxieme = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: camion,
        quantite: '5',
        coutUnitaire: '1',
      });
      const troisieme = await valider(acces.adminA, {
        type: 'SORTIE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '2',
        motifId: vente,
      });
      const ids = (corps: { mouvements: Mouvement[] }) =>
        corps.mouvements.map((m) => m.id);

      const tous = (
        await lire(acces.employeA, `mouvements?articleId=${article}`).expect(
          200,
        )
      ).body;
      expect(tous.total).toBe(3);
      expect(ids(tous)).toEqual([troisieme.id, deuxieme.id, premier.id]);
      expect(
        ids(
          (
            await lire(
              acces.employeA,
              `mouvements?articleId=${article}&emplacementId=${camion}`,
            )
          ).body,
        ),
      ).toEqual([deuxieme.id]);
      expect(
        ids(
          (
            await lire(
              acces.employeA,
              `mouvements?articleId=${article}&type=SORTIE`,
            )
          ).body,
        ),
      ).toEqual([troisieme.id]);
    });

    it('filtre par jours, comptés dans le fuseau de l’entreprise', async () => {
      const article = await nouvelArticle('a');
      const m = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '1',
        coutUnitaire: '1',
      });
      const aujourdhui = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Toronto',
      }).format(new Date());
      const hier = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Toronto',
      }).format(Date.now() - 86_400_000);
      const liste = async (filtres: string) =>
        (
          (
            await lire(
              acces.adminA,
              `mouvements?articleId=${article}&${filtres}`,
            ).expect(200)
          ).body as { mouvements: Mouvement[] }
        ).mouvements.map((x) => x.id);

      expect(await liste(`du=${aujourdhui}&au=${aujourdhui}`)).toEqual([m.id]);
      expect(await liste(`au=${hier}`)).toEqual([]);
      await lire(acces.adminA, 'mouvements?du=2026-13-01').expect(400);
    });

    it.each([
      ['parPage=30', 'parPage'],
      ['page=0', 'page'],
      ['type=AUTRE', 'type'],
      ['du=abc', 'du'],
      ['du=2026-02-31', 'du'],
      ['du=2026-12-10&au=2026-12-01', 'au'],
      ['articleId=pas-un-uuid', 'articleId'],
      ['inconnu=1', 'inconnu'],
    ])('liste : refuse %s (400)', async (parametres, champ) => {
      const res = await lire(acces.adminA, `mouvements?${parametres}`).expect(
        400,
      );
      expect(Object.keys(res.body.details.champs)).toEqual([champ]);
    });

    it('la liste d’une autre entreprise ne montre aucun de nos mouvements', async () => {
      const article = await nouvelArticle('a');
      const m = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '1',
        coutUnitaire: '1',
      });

      const vusParB = (
        await lire(acces.adminB, 'mouvements?parPage=100').expect(200)
      ).body as { mouvements: Mouvement[] };
      expect(vusParB.mouvements.some((x) => x.id === m.id)).toBe(false);
      const filtresParNotreArticle = (
        await lire(acces.adminB, `mouvements?articleId=${article}`).expect(200)
      ).body;
      expect(filtresParNotreArticle).toMatchObject({
        mouvements: [],
        total: 0,
      });
    });

    it('un mouvement : coûts pour qui les voit seulement ; d’une autre entreprise : 404', async () => {
      const article = await nouvelArticle('a');
      const m = await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.a.entrepot,
        quantite: '2',
        coutUnitaire: '3',
      });

      expect(
        (await lire(acces.adminA, `mouvements/${m.id}`).expect(200)).body,
      ).toMatchObject({ numero: m.numero, valeur: '6.00' });
      const vuParEmploye = (
        await lire(acces.employeA, `mouvements/${m.id}`).expect(200)
      ).body;
      expect(vuParEmploye).not.toHaveProperty('coutUnitaire');
      expect(vuParEmploye).not.toHaveProperty('valeur');
      const liste = (
        await lire(acces.employeA, `mouvements?articleId=${article}`)
      ).body as { mouvements: Mouvement[] };
      expect(liste.mouvements[0]).not.toHaveProperty('valeur');
      await lire(acces.adminB, `mouvements/${m.id}`).expect(404);
    });

    it('stock d’un article : par emplacement et au total ; coût et valeur seulement avec couts.voir', async () => {
      const article = await nouvelArticle('a');
      const { entrepot, camion } = listes.a;
      await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '10',
        coutUnitaire: '2',
      });
      await valider(acces.adminA, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: camion,
        quantite: '5',
        coutUnitaire: '2',
      });

      const stock = (
        await lire(acces.comptableA, `articles/${article}/stock`).expect(200)
      ).body;
      expect(stock).toMatchObject({
        total: '15',
        coutUnitaire: '2',
        valeur: '30.00',
      });
      expect(stock.emplacements).toEqual([
        {
          emplacement: { id: camion, nom: 'Camion', archive: false },
          quantite: '5',
          valeur: '10.00',
        },
        {
          emplacement: { id: entrepot, nom: 'Entrepôt', archive: false },
          quantite: '10',
          valeur: '20.00',
        },
      ]);
      const vuParEmploye = (
        await lire(acces.employeA, `articles/${article}/stock`).expect(200)
      ).body;
      expect(vuParEmploye).not.toHaveProperty('valeur');
      expect(vuParEmploye.emplacements[0]).not.toHaveProperty('valeur');
      await lire(acces.adminB, `articles/${article}/stock`).expect(404);
    });

    it('PEPS : la valeur du stock est celle des couches restantes', async () => {
      const article = await nouvelArticle('p');
      const { entrepot, vente } = listes.p;
      await valider(acces.adminP, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '2',
        coutUnitaire: '10',
      });
      await valider(acces.adminP, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '2',
        coutUnitaire: '20',
      });
      await valider(acces.adminP, {
        type: 'SORTIE',
        articleId: article,
        emplacementId: entrepot,
        quantite: '1',
        motifId: vente,
      });

      // Restent 1 à 10 $ et 2 à 20 $ : 50 $ pour 3 pièces.
      expect(
        (await lire(acces.adminP, `articles/${article}/stock`).expect(200))
          .body,
      ).toMatchObject({ total: '3', valeur: '50.00' });
    });

    it('liste des articles : le stock total, et le filtre « stock bas » (total sous le seuil)', async () => {
      const bas = await nouvelArticle('b');
      const assez = await nouvelArticle('b');
      await proprietaire.article.updateMany({
        where: { id: { in: [bas, assez] } },
        data: { seuilAlerte: 10 },
      });
      const { entrepot, camion } = listes.b;
      // 6 + 6 = 12 au total : au-dessus du seuil, même si chaque emplacement est en dessous.
      for (const emplacement of [entrepot, camion]) {
        await valider(acces.adminB, {
          type: 'ENTREE',
          articleId: assez,
          emplacementId: emplacement,
          quantite: '6',
          coutUnitaire: '1',
        });
      }
      await valider(acces.adminB, {
        type: 'ENTREE',
        articleId: bas,
        emplacementId: entrepot,
        quantite: '4',
        coutUnitaire: '1',
      });

      const page = (
        await lire(acces.adminB, 'articles?parPage=100').expect(200)
      ).body as {
        articles: { id: string; stock: string; stockBas: boolean }[];
      };
      expect(page.articles.find((a) => a.id === assez)).toMatchObject({
        stock: '12',
        stockBas: false,
      });
      expect(page.articles.find((a) => a.id === bas)).toMatchObject({
        stock: '4',
        stockBas: true,
      });
      const filtres = (
        await lire(acces.adminB, 'articles?stockBas=true&parPage=100').expect(
          200,
        )
      ).body as { articles: { id: string }[] };
      expect(filtres.articles.map((a) => a.id)).toContain(bas);
      expect(filtres.articles.map((a) => a.id)).not.toContain(assez);
    });

    it('paramètres de l’entreprise : verrouille vaut true dès qu’un mouvement existe', async () => {
      // B a déjà des mouvements (tests précédents ou celui-ci).
      const article = await nouvelArticle('b');
      await valider(acces.adminB, {
        type: 'ENTREE',
        articleId: article,
        emplacementId: listes.b.entrepot,
        quantite: '1',
        coutUnitaire: '1',
      });
      expect(
        (await lire(acces.adminB, 'entreprise').expect(200)).body.verrouille,
      ).toBe(true);
    });
  });
});
