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

// Beaucoup de requêtes sur les mêmes routes : sans cet en-tête (tests seulement), la limite de débit répondrait 429.
const SANS_LIMITE = { 'x-test-sans-limite': '1' };

interface Unite {
  id: string;
  nom: string;
  symbole: string;
  archive: boolean;
}
interface Fiche {
  id: string;
  sku: string;
  nom: string;
  archive: boolean;
  codesBarres: string[];
  conversions: { unite: Unite; facteur: string }[];
}

// Articles par l'API : vrais gardes, vraie base (RLS, clés étrangères, triggers, journal).
describe('Articles, API (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  // A : la plupart des tests ; B : une autre entreprise ; C : la liste, avec des articles connus.
  const entreprises = { a: '', b: '', c: '' };
  const acces = {
    adminA: '',
    gestionnaireA: '',
    employeA: '',
    comptableA: '',
    adminB: '',
    employeC: '',
  };
  // Listes de base préparées dans A (et une unité, une catégorie dans B).
  const unites = {
    piece: {} as Unite,
    boite: {} as Unite,
    caisse: {} as Unite,
  };
  const ids = {
    uniteArchivee: '',
    uniteB: '',
    categorie: '',
    categorieArchivee: '',
    categorieB: '',
  };
  let numero = 0;
  /** Un SKU ou un code jamais utilisé dans ce fichier (ex. « ART-7 »). */
  const unique = (base: string) => `${base}-${++numero}`;

  const appeler = (
    methode: 'get' | 'post' | 'patch' | 'delete',
    chemin: string,
    jeton: string,
    corps?: object,
  ) => {
    const requete = request(app.getHttpServer())
      [methode](`/api/v1/${chemin}`)
      .set(SANS_LIMITE)
      .set('Cookie', `relnis_acces=${jeton}`);
    return corps ? requete.send(corps) : requete;
  };
  /** Crée un article par le gestionnaire de A ; renvoie sa fiche. */
  const creer = async (corps: object = {}) =>
    (
      await appeler('post', 'articles', acces.gestionnaireA, {
        sku: unique('ART'),
        nom: 'Article',
        uniteBaseId: unites.piece.id,
        ...corps,
      }).expect(201)
    ).body as Fiche;
  const modifier = (id: string, corps: object) =>
    appeler('patch', `articles/${id}`, acces.gestionnaireA, corps);
  const journalDe = (ligneId: string) =>
    proprietaire.journalAudit.findMany({
      where: { ligneId },
      orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
      select: { action: true, valeurAvant: true, valeurApres: true },
    });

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

    // Jetons d'accès signés comme à la connexion.
    const jwt = app.get(JwtService);
    const personne = async (entrepriseId: string, role: Role) => {
      const { id } = await proprietaire.utilisateur.create({
        data: {
          entrepriseId,
          prenom: 'Test',
          nom: role,
          courriel: `articles-${randomUUID()}@exemple.ca`,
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
    for (const lettre of ['a', 'b', 'c'] as const) {
      entreprises[lettre] = (
        await proprietaire.entreprise.create({
          data: { nom: `Articles ${lettre.toUpperCase()}` },
        })
      ).id;
    }
    acces.adminA = await personne(entreprises.a, 'ADMINISTRATEUR');
    acces.gestionnaireA = await personne(entreprises.a, 'GESTIONNAIRE');
    acces.employeA = await personne(entreprises.a, 'EMPLOYE');
    acces.comptableA = await personne(entreprises.a, 'COMPTABLE');
    acces.adminB = await personne(entreprises.b, 'ADMINISTRATEUR');
    acces.employeC = await personne(entreprises.c, 'EMPLOYE');

    const unite = (entrepriseId: string, nom: string, archive = false) =>
      proprietaire.unite.create({
        data: { entrepriseId, nom, symbole: nom.slice(0, 3), archive },
        select: { id: true, nom: true, symbole: true, archive: true },
      });
    const categorie = async (entrepriseId: string, archive = false) =>
      (
        await proprietaire.categorie.create({
          data: { entrepriseId, nom: unique('Catégorie'), archive },
        })
      ).id;
    unites.piece = await unite(entreprises.a, 'Pièce');
    unites.boite = await unite(entreprises.a, 'Boîte');
    unites.caisse = await unite(entreprises.a, 'Caisse');
    ids.uniteArchivee = (await unite(entreprises.a, 'Rouleau', true)).id;
    ids.uniteB = (await unite(entreprises.b, 'Pièce')).id;
    ids.categorie = await categorie(entreprises.a);
    ids.categorieArchivee = await categorie(entreprises.a, true);
    ids.categorieB = await categorie(entreprises.b);
  });

  afterAll(async () => {
    const toutes = { entrepriseId: { in: Object.values(entreprises) } };
    // Le journal refuse toute suppression : un superutilisateur (local, CI) suspend ses triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: toutes });
    });
    // Codes-barres et unités secondaires d'abord : ils retiennent leur article (clé RESTRICT).
    await proprietaire.codeBarres.deleteMany({ where: toutes });
    await proprietaire.conversionArticle.deleteMany({ where: toutes });
    await proprietaire.article.deleteMany({ where: toutes });
    // Sous-catégories d'abord : elles retiennent leur parente (clé RESTRICT).
    await proprietaire.categorie.deleteMany({
      where: { ...toutes, parentId: { not: null } },
    });
    await proprietaire.categorie.deleteMany({ where: toutes });
    await proprietaire.unite.deleteMany({ where: toutes });
    await proprietaire.utilisateur.deleteMany({ where: toutes });
    await proprietaire.entreprise.deleteMany({
      where: { id: { in: Object.values(entreprises) } },
    });
    await proprietaire.$disconnect();
    await app.close();
  });

  it('le gestionnaire crée un article complet ; la fiche le renvoie, le journal le garde', async () => {
    const sku = unique('pvc');
    const article = await creer({
      sku: ` ${sku} `,
      nom: 'Raccord PVC 1/2 po',
      description: 'Coude 90°',
      categorieId: ids.categorie,
      prixVente: '12.5',
      seuilAlerte: '10.500',
      codesBarres: ['B-2', 'A-1'],
      conversions: [
        { uniteId: unites.boite.id, facteur: '100' },
        { uniteId: unites.caisse.id, facteur: '12.0' },
      ],
    });

    expect(article).toMatchObject({
      sku: sku.toUpperCase(),
      nom: 'Raccord PVC 1/2 po',
      description: 'Coude 90°',
      categorie: { id: ids.categorie, archive: false },
      uniteBase: unites.piece,
      prixVente: '12.50',
      seuilAlerte: '10.5',
      archive: false,
      codesBarres: ['A-1', 'B-2'],
      // Par facteur croissant : la plus petite unité d'abord.
      conversions: [
        { unite: unites.caisse, facteur: '12' },
        { unite: unites.boite, facteur: '100' },
      ],
    });
    expect(
      (await appeler('get', `articles/${article.id}`, acces.gestionnaireA))
        .body,
    ).toEqual(article);
    expect(await journalDe(article.id)).toEqual([
      {
        action: 'article.cree',
        valeurAvant: null,
        valeurApres: expect.objectContaining({
          sku: sku.toUpperCase(),
          uniteBaseId: unites.piece.id,
          codesBarres: ['A-1', 'B-2'],
        }),
      },
    ]);
  });

  it('l’employé et le comptable lisent la fiche, prix de vente compris ; sans connexion : 401', async () => {
    const { id } = await creer({ prixVente: '3' });

    for (const jeton of [acces.employeA, acces.comptableA]) {
      const res = await appeler('get', `articles/${id}`, jeton).expect(200);
      expect(res.body.prixVente).toBe('3.00');
    }
    await request(app.getHttpServer())
      .get(`/api/v1/articles/${id}`)
      .expect(401);
  });

  it('l’employé et le comptable ne créent, ne modifient ni ne suppriment rien (403)', async () => {
    const { id } = await creer();

    for (const jeton of [acces.employeA, acces.comptableA]) {
      for (const reponse of [
        appeler('post', 'articles', jeton, {
          sku: unique('INTRUS'),
          nom: 'Intrus',
          uniteBaseId: unites.piece.id,
        }),
        appeler('patch', `articles/${id}`, jeton, { archive: true }),
        appeler('delete', `articles/${id}`, jeton),
      ]) {
        expect((await reponse.expect(403)).body.code).toBe(
          'PERMISSION_REFUSEE',
        );
      }
    }
  });

  it('le SKU est unique aux majuscules près, archivés compris (409 avec l’article en cause)', async () => {
    const sku = unique('DOUBLON');
    const premier = await creer({ sku });
    await modifier(premier.id, { archive: true }).expect(200);

    const res = await appeler('post', 'articles', acces.gestionnaireA, {
      sku: sku.toLowerCase(),
      nom: 'Autre',
      uniteBaseId: unites.piece.id,
    }).expect(409);
    expect(res.body).toMatchObject({
      code: 'SKU_DEJA_UTILISE',
      details: { id: premier.id, archive: true },
    });
    const second = await creer();
    expect((await modifier(second.id, { sku }).expect(409)).body.code).toBe(
      'SKU_DEJA_UTILISE',
    );
  });

  it('un code-barres va à un seul article de l’entreprise, archivé compris ; une autre entreprise peut l’avoir', async () => {
    const code = unique('CB');
    const premier = await creer({ codesBarres: [code] });
    await modifier(premier.id, { archive: true }).expect(200);
    const second = await creer();

    const res = await modifier(second.id, { codesBarres: [code] }).expect(409);
    expect(res.body).toMatchObject({
      code: 'CODE_BARRES_DEJA_UTILISE',
      details: { code, id: premier.id, sku: premier.sku, archive: true },
    });
    await appeler('post', 'articles', acces.adminB, {
      sku: premier.sku,
      nom: 'Même SKU, même code, autre entreprise',
      uniteBaseId: ids.uniteB,
      codesBarres: [code],
    }).expect(201);

    // Retiré du premier, il peut aller au second.
    await modifier(premier.id, { codesBarres: [] }).expect(200);
    expect(
      (await modifier(second.id, { codesBarres: [code] }).expect(200)).body
        .codesBarres,
    ).toEqual([code]);
  });

  it('unité de base : active et de l’entreprise ; elle ne change plus ensuite', async () => {
    for (const uniteBaseId of [ids.uniteArchivee, ids.uniteB, randomUUID()]) {
      const res = await appeler('post', 'articles', acces.gestionnaireA, {
        sku: unique('UNITE'),
        nom: 'Sans unité valide',
        uniteBaseId,
      }).expect(400);
      expect(res.body.code).toBe('UNITE_INVALIDE');
    }

    const { id } = await creer();
    const res = await modifier(id, { uniteBaseId: unites.boite.id }).expect(
      400,
    );
    expect(res.body.details.champs).toEqual({
      uniteBaseId: ['whitelistValidation'],
    });
    // La base la verrouille aussi, même pour qui contournerait l'API.
    await expect(
      proprietaire.article.update({
        where: { id },
        data: { uniteBaseId: unites.boite.id },
      }),
    ).rejects.toThrow(/unité de base/);
  });

  it('unité secondaire : jamais l’unité de base, ni archivée, ni d’une autre entreprise ; facteur plus grand que 0', async () => {
    for (const uniteId of [unites.piece.id, ids.uniteArchivee, ids.uniteB]) {
      const res = await appeler('post', 'articles', acces.gestionnaireA, {
        sku: unique('CONV'),
        nom: 'Conversion refusée',
        uniteBaseId: unites.piece.id,
        conversions: [{ uniteId, facteur: '10' }],
      }).expect(400);
      expect(res.body).toMatchObject({
        code: 'CONVERSION_INVALIDE',
        details: { uniteId },
      });
    }

    const { id } = await creer();
    const res = await modifier(id, {
      conversions: [{ uniteId: unites.boite.id, facteur: '0' }],
    }).expect(400);
    expect(res.body.details.champs).toEqual({ conversions: ['matches'] });
  });

  it('catégorie : active et de l’entreprise ; un article garde celle archivée depuis', async () => {
    for (const categorieId of [ids.categorieArchivee, ids.categorieB]) {
      const res = await appeler('post', 'articles', acces.gestionnaireA, {
        sku: unique('CAT'),
        nom: 'Catégorie refusée',
        uniteBaseId: unites.piece.id,
        categorieId,
      }).expect(400);
      expect(res.body.code).toBe('CATEGORIE_INVALIDE');
    }

    const categorieId = (
      await appeler('post', 'categories', acces.gestionnaireA, {
        nom: unique('Bientôt archivée'),
      }).expect(201)
    ).body.id as string;
    const { id } = await creer({ categorieId });
    await appeler('patch', `categories/${categorieId}`, acces.gestionnaireA, {
      archive: true,
    }).expect(200);

    const res = await modifier(id, { nom: 'Renommé' }).expect(200);
    expect(res.body.categorie).toMatchObject({
      id: categorieId,
      archive: true,
    });
    expect(
      (await modifier(id, { categorieId: null }).expect(200)).body.categorie,
    ).toBeNull();
  });

  it('modifier : seuls les changements sont écrits et journalisés, codes-barres et unités secondaires compris', async () => {
    const [a, b, c] = [unique('CB'), unique('CB'), unique('CB')];
    const article = await creer({
      nom: 'Avant',
      codesBarres: [a, b],
      conversions: [{ uniteId: unites.boite.id, facteur: '100' }],
    });

    const res = await modifier(article.id, {
      nom: 'Avant', // inchangé
      codesBarres: [c, b],
      // Même facteur écrit autrement, clés dans un autre ordre : inchangé.
      conversions: [
        { facteur: '100.00', uniteId: unites.boite.id },
        { uniteId: unites.caisse.id, facteur: '12' },
      ],
    }).expect(200);
    expect(res.body.codesBarres).toEqual([b, c].toSorted());
    expect(res.body.conversions).toEqual([
      { unite: unites.caisse, facteur: '12' },
      { unite: unites.boite, facteur: '100' },
    ]);
    expect((await journalDe(article.id)).at(-1)).toEqual({
      action: 'article.modifie',
      valeurAvant: {
        codesBarres: [a, b].toSorted(),
        conversions: [{ uniteId: unites.boite.id, facteur: '100' }],
      },
      valeurApres: {
        codesBarres: [b, c].toSorted(),
        conversions: [
          { uniteId: unites.boite.id, facteur: '100' },
          { uniteId: unites.caisse.id, facteur: '12' },
        ].toSorted((x, y) => (x.uniteId < y.uniteId ? -1 : 1)),
      },
    });

    // La même demande une 2e fois, autrement ordonnée : rien à écrire, rien de plus au journal.
    const entrees = (await journalDe(article.id)).length;
    await modifier(article.id, {
      codesBarres: [b, c],
      conversions: [
        { facteur: '12', uniteId: unites.caisse.id },
        { facteur: '100', uniteId: unites.boite.id },
      ],
    }).expect(200);
    expect(await journalDe(article.id)).toHaveLength(entrees);

    // Un facteur change, une unité part.
    const final = await modifier(article.id, {
      conversions: [{ uniteId: unites.boite.id, facteur: '150' }],
      prixVente: '9.99',
    }).expect(200);
    expect(final.body).toMatchObject({
      prixVente: '9.99',
      conversions: [{ unite: unites.boite, facteur: '150' }],
    });
    expect(
      await proprietaire.conversionArticle.count({
        where: { articleId: article.id },
      }),
    ).toBe(1);
  });

  it('archive et restaure un article', async () => {
    const { id } = await creer();

    expect(
      (await modifier(id, { archive: true }).expect(200)).body.archive,
    ).toBe(true);
    expect(
      (await modifier(id, { archive: false }).expect(200)).body.archive,
    ).toBe(false);
    expect((await journalDe(id)).map((e) => e.action)).toEqual([
      'article.cree',
      'article.modifie',
      'article.modifie',
    ]);
  });

  it('supprime un article jamais utilisé, avec ses codes-barres et unités secondaires ; le journal garde tout', async () => {
    const code = unique('CB');
    const { id } = await creer({
      codesBarres: [code],
      conversions: [{ uniteId: unites.boite.id, facteur: '10' }],
    });

    await appeler('delete', `articles/${id}`, acces.gestionnaireA).expect(204);
    await appeler('get', `articles/${id}`, acces.gestionnaireA).expect(404);
    expect(
      await proprietaire.codeBarres.count({ where: { articleId: id } }),
    ).toBe(0);
    expect((await journalDe(id)).at(-1)).toMatchObject({
      action: 'article.supprime',
      valeurAvant: {
        codesBarres: [code],
        uniteBaseId: unites.piece.id,
        conversions: [{ uniteId: unites.boite.id, facteur: '10' }],
      },
    });
    // Le code est de nouveau libre.
    await creer({ codesBarres: [code] });
  });

  it('une unité ou une catégorie utilisée par un article ne se supprime pas (ELEMENT_UTILISE)', async () => {
    const categorieId = (
      await appeler('post', 'categories', acces.gestionnaireA, {
        nom: unique('Utilisée'),
      }).expect(201)
    ).body.id as string;
    const [base, secondaire] = await Promise.all(
      ['Base', 'Secondaire'].map(
        async (nom) =>
          (
            await appeler('post', 'unites', acces.gestionnaireA, {
              nom: unique(nom),
              symbole: 'u',
            }).expect(201)
          ).body.id as string,
      ),
    );
    await creer({
      categorieId,
      uniteBaseId: base,
      conversions: [{ uniteId: secondaire, facteur: '2' }],
    });

    for (const chemin of [
      `categories/${categorieId}`,
      `unites/${base}`,
      `unites/${secondaire}`,
    ]) {
      const res = await appeler('delete', chemin, acces.gestionnaireA).expect(
        409,
      );
      expect(res.body.code).toBe('ELEMENT_UTILISE');
    }
  });

  it('une autre entreprise ne voit, ne modifie ni ne supprime rien (404)', async () => {
    const { id } = await creer();

    await appeler('get', `articles/${id}`, acces.adminB).expect(404);
    await appeler('patch', `articles/${id}`, acces.adminB, {
      nom: 'Volé',
    }).expect(404);
    await appeler('delete', `articles/${id}`, acces.adminB).expect(404);
    await appeler('get', 'articles/pas-un-uuid', acces.adminA).expect(400);
  });

  it('5 créations simultanées du même SKU : une seule passe', async () => {
    const sku = unique('SIMULTANE');
    const statuts = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        appeler('post', 'articles', acces.gestionnaireA, {
          sku: i % 2 ? sku : sku.toLowerCase(),
          nom: 'En même temps',
          uniteBaseId: unites.piece.id,
        }).then((res) => res.status),
      ),
    );
    expect(statuts.toSorted((a, b) => a - b)).toEqual([
      201, 409, 409, 409, 409,
    ]);
  });

  describe('GET /articles (liste)', () => {
    interface Page {
      articles: {
        id: string;
        sku: string;
        nom: string;
        archive: boolean;
        categorie: object | null;
      }[];
      total: number;
      page: number;
      parPage: number;
    }
    // Les 29 articles actifs de C, dans l'ordre attendu : accents à la canadienne, nombres compris.
    const ORDRE_FRANCAIS = [
      'cote',
      'côte',
      'coté',
      'côté',
      'eau',
      'Écrou',
      ...Array.from({ length: 20 }, (_, i) => `Vis ${i + 1}`),
      'Zinc',
      'Zone 2',
      'Zone 10',
    ];
    // SKU mélangés (7 et 29 sont premiers entre eux) : ni l'ordre des noms, ni celui de création.
    const skuDe = (nom: string) =>
      `C-${((ORDRE_FRANCAIS.indexOf(nom) * 7) % 29) + 1}`;
    const SKU_EN_ORDRE = Array.from({ length: 29 }, (_, i) => `C-${i + 1}`);
    const categories = { principale: '', sous: '', autre: '' };
    const idsC = new Map<string, string>(); // nom → id
    let piece = '';

    const lister = async (parametres = '', jeton = acces.employeC) =>
      (await appeler('get', `articles${parametres}`, jeton).expect(200))
        .body as Page;
    const noms = (page: Page) => page.articles.map((a) => a.nom);

    beforeAll(async () => {
      const c = entreprises.c;
      piece = (
        await proprietaire.unite.create({
          data: { entrepriseId: c, nom: 'Pièce', symbole: 'pc' },
        })
      ).id;
      const categorie = async (nom: string, parentId?: string) =>
        (
          await proprietaire.categorie.create({
            data: { entrepriseId: c, nom, parentId },
          })
        ).id;
      categories.principale = await categorie('Plomberie');
      categories.sous = await categorie('Raccords', categories.principale);
      categories.autre = await categorie('Électricité');
      const details: Record<string, object> = {
        Écrou: { categorieId: categories.sous, prixVente: '1.5' },
        Zinc: { categorieId: categories.principale },
        eau: { categorieId: categories.autre },
      };
      // Créés à l'envers de l'ordre attendu : seul le tri de la base les range.
      for (const nom of ORDRE_FRANCAIS.toReversed()) {
        const { id } = await proprietaire.article.create({
          data: {
            entrepriseId: c,
            sku: skuDe(nom),
            nom,
            uniteBaseId: piece,
            ...details[nom],
          },
        });
        idsC.set(nom, id);
      }
      await proprietaire.codeBarres.create({
        data: {
          entrepriseId: c,
          articleId: idsC.get('Écrou')!,
          code: 'EAN-0042',
        },
      });
      await proprietaire.article.create({
        data: {
          entrepriseId: c,
          sku: 'C-ARCHIVE',
          nom: 'Ancien 50%',
          uniteBaseId: piece,
          archive: true,
        },
      });
    });

    it('trie par nom dans l’ordre français, 25 par page par défaut, avec le total', async () => {
      const page1 = await lister();
      const page2 = await lister('?page=2');

      expect(page1).toMatchObject({ total: 29, page: 1, parPage: 25 });
      expect(page1.articles).toHaveLength(25);
      expect([...noms(page1), ...noms(page2)]).toEqual(ORDRE_FRANCAIS);
      expect((await lister('?page=3')).articles).toEqual([]);
    });

    it('trie par SKU (nombres compris), dans les deux sens', async () => {
      const skus = (page: Page) => page.articles.map((a) => a.sku);
      // « C-2 » avant « C-10 » (un tri caractère par caractère mettrait C-10 avant C-2).
      expect(skus(await lister('?tri=sku&parPage=50'))).toEqual(SKU_EN_ORDRE);
      expect(skus(await lister('?tri=sku&ordre=desc&parPage=50'))).toEqual(
        SKU_EN_ORDRE.toReversed(),
      );
      expect(noms(await lister('?ordre=desc&parPage=50'))).toEqual(
        ORDRE_FRANCAIS.toReversed(),
      );
    });

    it('cherche dans le nom, le SKU et les codes-barres, sans tenir compte des majuscules ni des accents', async () => {
      const chercher = async (texte: string) =>
        noms(
          await lister(`?parPage=50&recherche=${encodeURIComponent(texte)}`),
        );

      expect(await chercher('ECROU')).toEqual(['Écrou']);
      expect(await chercher('cote')).toEqual(['cote', 'côte', 'coté', 'côté']);
      expect(await chercher(' zone ')).toEqual(['Zone 2', 'Zone 10']);
      expect(await chercher('ean-0042')).toEqual(['Écrou']);
      expect(await chercher('c-2')).toEqual(
        ORDRE_FRANCAIS.filter((nom) => skuDe(nom).startsWith('C-2')),
      );
    });

    it('code-barres exact (douchette) : jamais par ressemblance ni aux majuscules près', async () => {
      const chercher = async (code: string) =>
        noms(await lister(`?codeBarres=${encodeURIComponent(code)}`));

      expect(await chercher('EAN-0042')).toEqual(['Écrou']);
      expect(await chercher('EAN-004')).toEqual([]); // un morceau ne suffit pas
      expect(await chercher('ean-0042')).toEqual([]);
      await appeler(
        'get',
        'articles?codeBarres=12%2034',
        acces.employeC,
      ).expect(400);
    });

    it('% et _ sont cherchés tels quels, pas comme jokers', async () => {
      expect((await lister('?recherche=%25')).total).toBe(0);
      expect((await lister('?recherche=_')).total).toBe(0);
      expect(noms(await lister('?recherche=50%25&archives=true'))).toEqual([
        'Ancien 50%',
      ]);
    });

    it('filtre par catégorie : une principale inclut ses sous-catégories', async () => {
      const filtrer = async (id: string) =>
        noms(await lister(`?categorieId=${id}`));

      expect(await filtrer(categories.principale)).toEqual(['Écrou', 'Zinc']);
      expect(await filtrer(categories.sous)).toEqual(['Écrou']);
      expect(await filtrer(categories.autre)).toEqual(['eau']);
    });

    it('filtre les articles sans catégorie ; jamais avec une catégorie choisie (400)', async () => {
      const classes = ['Écrou', 'Zinc', 'eau'];

      expect(noms(await lister('?sansCategorie=true&parPage=50'))).toEqual(
        ORDRE_FRANCAIS.filter((nom) => !classes.includes(nom)),
      );
      const res = await appeler(
        'get',
        `articles?sansCategorie=true&categorieId=${categories.autre}`,
        acces.employeC,
      ).expect(400);
      expect(res.body.details.champs).toEqual({
        sansCategorie: ['sansCategorieId'],
      });
    });

    it('les archivés seulement sur demande', async () => {
      const tous = await lister('?archives=true&parPage=50');

      expect(tous.total).toBe(30);
      expect(tous.articles).toContainEqual(
        expect.objectContaining({ nom: 'Ancien 50%', archive: true }),
      );
      expect(noms(await lister('?archives=false&parPage=50'))).toEqual(
        ORDRE_FRANCAIS,
      );
    });

    it('une ligne : catégorie avec sa principale, unité de base, prix de vente en texte', async () => {
      const page = await lister('?recherche=ecrou');
      const plomberie = { id: categories.principale, nom: 'Plomberie' };

      expect(page.articles).toEqual([
        {
          id: idsC.get('Écrou'),
          sku: skuDe('Écrou'),
          nom: 'Écrou',
          categorie: {
            id: categories.sous,
            nom: 'Raccords',
            parent: plomberie,
          },
          uniteBase: { id: piece, nom: 'Pièce', symbole: 'pc' },
          prixVente: '1.50',
          archive: false,
          stock: '0', // aucun mouvement encore
          stockBas: false,
        },
      ]);
      // Une catégorie principale : sans parent. La fiche donne la même catégorie principale.
      expect(
        (await lister('?recherche=zinc')).articles[0].categorie,
      ).toMatchObject({ nom: 'Plomberie', parent: null });
      const fiche = await appeler(
        'get',
        `articles/${idsC.get('Écrou')}`,
        acces.employeC,
      ).expect(200);
      expect(fiche.body.categorie).toEqual({
        id: categories.sous,
        nom: 'Raccords',
        archive: false,
        parent: plomberie,
      });
    });

    it.each([
      ['parPage=30', 'parPage'],
      ['page=0', 'page'],
      ['page=abc', 'page'],
      ['tri=prix', 'tri'],
      ['ordre=haut', 'ordre'],
      ['categorieId=pas-un-uuid', 'categorieId'],
      ['archives=oui', 'archives'],
      ['sansCategorie=1', 'sansCategorie'],
      [`recherche=${'a'.repeat(101)}`, 'recherche'],
      ['inconnu=1', 'inconnu'],
    ])('refuse %s (400)', async (parametre, champ) => {
      const res = await appeler(
        'get',
        `articles?${parametre}`,
        acces.employeC,
      ).expect(400);
      expect(Object.keys(res.body.details.champs)).toEqual([champ]);
    });

    it('lue par qui voit le stock ; chaque entreprise ne voit que ses articles', async () => {
      for (const jeton of [acces.employeA, acces.comptableA]) {
        await lister('', jeton);
      }
      await request(app.getHttpServer()).get('/api/v1/articles').expect(401);

      const deC = new Set(idsC.values());
      const vusParB = await lister('?archives=true&parPage=100', acces.adminB);
      expect(vusParB.articles.some((a) => deC.has(a.id))).toBe(false);
      const vusParC = await lister('?archives=true&parPage=100');
      expect(
        vusParC.articles.filter((a) => !deC.has(a.id)).map((a) => a.nom),
      ).toEqual(['Ancien 50%']);
    });

    it('même nom : le SKU départage, d’une page à l’autre rien ne manque ni ne se répète', async () => {
      // Dans B, pour ne pas toucher aux articles connus de C. Créés à l'envers : D-26 d'abord.
      const skus = Array.from({ length: 26 }, (_, i) => `D-${i + 1}`);
      await proprietaire.article.createMany({
        data: skus.toReversed().map((sku) => ({
          entrepriseId: entreprises.b,
          sku,
          nom: 'Doublon',
          uniteBaseId: ids.uniteB,
        })),
      });

      const page = async (numero: number) =>
        (
          await lister(`?recherche=doublon&page=${numero}`, acces.adminB)
        ).articles.map((a) => a.sku);
      expect([...(await page(1)), ...(await page(2))]).toEqual(skus);
    });
  });
});
