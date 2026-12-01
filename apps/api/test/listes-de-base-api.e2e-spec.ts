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

// Ce qui change d'une liste à l'autre ; tout le reste est testé de la même façon pour les 4.
const LISTES = [
  {
    chemin: 'emplacements',
    element: 'emplacement',
    gestionnaire: false, // emplacements.gerer : administrateur seulement
    valeurs: (nom: string) => ({ nom, type: 'VEHICULE' }),
  },
  {
    chemin: 'categories',
    element: 'categorie',
    gestionnaire: true, // articles.gerer
    valeurs: (nom: string) => ({ nom }),
  },
  {
    chemin: 'unites',
    element: 'unite',
    gestionnaire: true, // articles.gerer
    valeurs: (nom: string) => ({ nom, symbole: 'u' }),
  },
  {
    chemin: 'motifs',
    element: 'motif',
    gestionnaire: false, // entreprise.parametrer : administrateur seulement
    valeurs: (nom: string) => ({ nom, type: 'SORTIE' }),
  },
];

// Listes de base par l'API : vrais gardes, vraie base (RLS, clés étrangères, journal).
describe('Listes de base, API (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  const entreprises = { a: '', b: '' };
  const acces = { adminA: '', gestionnaireA: '', employeA: '', adminB: '' };
  let numero = 0;
  /** Un nom jamais utilisé dans ce fichier (ex. « Camion 7 »). */
  const unNom = (base: string) => `${base} ${++numero}`;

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
          courriel: `listes-${randomUUID()}@exemple.ca`,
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
    for (const lettre of ['a', 'b'] as const) {
      entreprises[lettre] = (
        await proprietaire.entreprise.create({
          data: { nom: `Listes API ${lettre.toUpperCase()}` },
        })
      ).id;
    }
    acces.adminA = await personne(entreprises.a, 'ADMINISTRATEUR');
    acces.gestionnaireA = await personne(entreprises.a, 'GESTIONNAIRE');
    acces.employeA = await personne(entreprises.a, 'EMPLOYE');
    acces.adminB = await personne(entreprises.b, 'ADMINISTRATEUR');
  });

  afterAll(async () => {
    const lesDeux = { entrepriseId: { in: [entreprises.a, entreprises.b] } };
    // Le journal refuse toute suppression : un superutilisateur (local, CI) suspend ses triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: lesDeux });
    });
    // Sous-catégories d'abord : elles retiennent leur parente (clé RESTRICT).
    await proprietaire.categorie.deleteMany({
      where: { ...lesDeux, parentId: { not: null } },
    });
    await proprietaire.categorie.deleteMany({ where: lesDeux });
    await proprietaire.emplacement.deleteMany({ where: lesDeux });
    await proprietaire.unite.deleteMany({ where: lesDeux });
    await proprietaire.motif.deleteMany({ where: lesDeux });
    await proprietaire.utilisateur.deleteMany({ where: lesDeux });
    await proprietaire.entreprise.deleteMany({
      where: { id: { in: [entreprises.a, entreprises.b] } },
    });
    await proprietaire.$disconnect();
    await app.close();
  });

  describe.each(LISTES)(
    '/$chemin',
    ({ chemin, element, gestionnaire, valeurs }) => {
      /** Crée une ligne par l'administrateur de A ; renvoie son corps (id, nom…). */
      const creerChezA = async (nom = unNom('Élément')) =>
        (await appeler('post', chemin, acces.adminA, valeurs(nom)).expect(201))
          .body as { id: string; nom: string; archive: boolean };

      it('toute personne connectée lit la liste ; sans connexion : 401', async () => {
        const ligne = await creerChezA();

        const res = await appeler('get', chemin, acces.employeA).expect(200);
        expect(res.body).toContainEqual({ ...ligne });
        await request(app.getHttpServer()).get(`/api/v1/${chemin}`).expect(401);
      });

      it('l’employé ne crée, ne modifie ni ne supprime rien (403)', async () => {
        const { id } = await creerChezA();

        for (const reponse of [
          appeler('post', chemin, acces.employeA, valeurs(unNom('Intrus'))),
          appeler('patch', `${chemin}/${id}`, acces.employeA, {
            archive: true,
          }),
          appeler('delete', `${chemin}/${id}`, acces.employeA),
        ]) {
          expect((await reponse.expect(403)).body.code).toBe(
            'PERMISSION_REFUSEE',
          );
        }
      });

      it(`le gestionnaire ${gestionnaire ? 'gère' : 'ne gère pas'} cette liste`, async () => {
        await appeler(
          'post',
          chemin,
          acces.gestionnaireA,
          valeurs(unNom('Gestion')),
        ).expect(gestionnaire ? 201 : 403);
      });

      it('l’administrateur crée, renomme, archive et restaure ; tout va au journal', async () => {
        const nom = unNom('Avant');
        const nouveauNom = unNom('Après');
        const ligne = await creerChezA(nom);
        expect(ligne).toMatchObject({ ...valeurs(nom), archive: false });
        const modifier = (corps: object) =>
          appeler('patch', `${chemin}/${ligne.id}`, acces.adminA, corps).expect(
            200,
          );

        expect((await modifier({ nom: nouveauNom })).body.nom).toBe(nouveauNom);
        expect((await modifier({ archive: true })).body.archive).toBe(true);
        expect((await modifier({ archive: false })).body.archive).toBe(false);
        await modifier({ nom: nouveauNom }); // inchangé : rien au journal

        const journal = await journalDe(ligne.id);
        expect(journal.map((l) => l.action)).toEqual([
          `${element}.cree`,
          `${element}.modifie`,
          `${element}.modifie`,
          `${element}.modifie`,
        ]);
        expect(journal[1]).toMatchObject({
          valeurAvant: { nom },
          valeurApres: { nom: nouveauNom },
        });
      });

      it('refuse un nom qui ne diffère que par les majuscules, même archivé (409)', async () => {
        const ligne = await creerChezA(unNom('Doublon'));
        await appeler('patch', `${chemin}/${ligne.id}`, acces.adminA, {
          archive: true,
        }).expect(200);

        const res = await appeler(
          'post',
          chemin,
          acces.adminA,
          valeurs(ligne.nom.toUpperCase()),
        ).expect(409);
        expect(res.body).toMatchObject({
          code: 'NOM_DEJA_UTILISE',
          details: { id: ligne.id, archive: true }, // l'interface peut proposer de le restaurer
        });

        const autre = await creerChezA();
        await appeler('patch', `${chemin}/${autre.id}`, acces.adminA, {
          nom: ligne.nom.toLowerCase(),
        }).expect(409);
      });

      it('refuse null pour un champ obligatoire, et un identifiant mal formé (400)', async () => {
        const { id } = await creerChezA();
        await appeler('patch', `${chemin}/${id}`, acces.adminA, {
          nom: null,
        }).expect(400);
        await appeler('patch', `${chemin}/pas-un-uuid`, acces.adminA, {
          archive: true,
        }).expect(400);
      });

      it('supprime ce qui n’a jamais servi ; le journal garde les valeurs d’avant', async () => {
        const ligne = await creerChezA();

        await appeler('delete', `${chemin}/${ligne.id}`, acces.adminA).expect(
          204,
        );

        const liste = await appeler('get', chemin, acces.adminA).expect(200);
        expect(liste.body).not.toContainEqual(
          expect.objectContaining({ id: ligne.id }),
        );
        const journal = await journalDe(ligne.id);
        expect(journal.at(-1)).toMatchObject({
          action: `${element}.supprime`,
          valeurAvant: { nom: ligne.nom },
        });
      });

      it('une autre entreprise ne voit, ne modifie ni ne supprime rien (404)', async () => {
        const ligne = await creerChezA();

        const chezB = await appeler('get', chemin, acces.adminB).expect(200);
        expect(chezB.body).not.toContainEqual(
          expect.objectContaining({ id: ligne.id }),
        );
        await appeler('patch', `${chemin}/${ligne.id}`, acces.adminB, {
          archive: true,
        }).expect(404);
        await appeler('delete', `${chemin}/${ligne.id}`, acces.adminB).expect(
          404,
        );

        const chezA = await appeler('get', chemin, acces.adminA).expect(200);
        expect(chezA.body).toContainEqual(ligne); // intacte
      });
    },
  );

  describe('catégories : 2 niveaux', () => {
    const creer = (corps: object, jeton = acces.adminA) =>
      appeler('post', 'categories', jeton, corps);
    const modifier = (id: string, corps: object) =>
      appeler('patch', `categories/${id}`, acces.adminA, corps);
    const principale = async () =>
      (await creer({ nom: unNom('Principale') }).expect(201)).body as {
        id: string;
      };

    it('une sous-catégorie sous une principale ; le même nom sous deux parents', async () => {
      const [plomberie, peinture] = [await principale(), await principale()];

      const raccords = await creer({
        nom: 'Divers',
        parentId: plomberie.id,
      }).expect(201);
      expect(raccords.body.parentId).toBe(plomberie.id);
      await creer({ nom: 'Divers', parentId: peinture.id }).expect(201);
      await creer({ nom: 'DIVERS', parentId: plomberie.id }).expect(409);
    });

    it('refuse un 3e niveau, dans les deux sens (NIVEAUX_DEPASSES)', async () => {
      const parente = await principale();
      const enfant = (
        await creer({ nom: unNom('Enfant'), parentId: parente.id }).expect(201)
      ).body as { id: string };

      // Sous une sous-catégorie.
      const res = await creer({
        nom: unNom('Petit-enfant'),
        parentId: enfant.id,
      }).expect(400);
      expect(res.body.code).toBe('NIVEAUX_DEPASSES');
      // Une catégorie qui a des sous-catégories ne peut pas en devenir une.
      const autre = await principale();
      const res2 = await modifier(parente.id, { parentId: autre.id }).expect(
        400,
      );
      expect(res2.body.code).toBe('NIVEAUX_DEPASSES');
    });

    it('refuse sa propre parente, ou une parente d’une autre entreprise (PARENTE_INVALIDE)', async () => {
      const categorie = await principale();
      const res = await modifier(categorie.id, {
        parentId: categorie.id,
      }).expect(400);
      expect(res.body.code).toBe('PARENTE_INVALIDE');

      const chezB = (
        await creer({ nom: unNom('Chez B') }, acces.adminB).expect(201)
      ).body as { id: string };
      const res2 = await creer({
        nom: unNom('Intruse'),
        parentId: chezB.id,
      }).expect(400);
      expect(res2.body.code).toBe('PARENTE_INVALIDE');
    });

    it('archive les sous-catégories avant leur parente, et restaure la parente d’abord', async () => {
      const parente = await principale();
      const enfant = (
        await creer({ nom: unNom('Enfant'), parentId: parente.id }).expect(201)
      ).body as { id: string };

      const refus = await modifier(parente.id, { archive: true }).expect(409);
      expect(refus.body.code).toBe('SOUS_CATEGORIES_ACTIVES');
      await modifier(enfant.id, { archive: true }).expect(200);
      await modifier(parente.id, { archive: true }).expect(200);

      const refus2 = await modifier(enfant.id, { archive: false }).expect(400);
      expect(refus2.body.code).toBe('PARENTE_ARCHIVEE');
      await modifier(parente.id, { archive: false }).expect(200);
      await modifier(enfant.id, { archive: false }).expect(200);
    });

    it('refuse de supprimer une parente qui a servi (ELEMENT_UTILISE), puis la supprime', async () => {
      const parente = await principale();
      const enfant = (
        await creer({ nom: unNom('Enfant'), parentId: parente.id }).expect(201)
      ).body as { id: string };
      const supprimer = (id: string) =>
        appeler('delete', `categories/${id}`, acces.adminA);

      const res = await supprimer(parente.id).expect(409);
      expect(res.body.code).toBe('ELEMENT_UTILISE');
      await supprimer(enfant.id).expect(204);
      await supprimer(parente.id).expect(204); // ne sert plus
    });

    it('une sous-catégorie redevient principale (parentId à null)', async () => {
      const parente = await principale();
      const enfant = (
        await creer({ nom: unNom('Enfant'), parentId: parente.id }).expect(201)
      ).body as { id: string };

      const res = await modifier(enfant.id, { parentId: null }).expect(200);
      expect(res.body.parentId).toBeNull();
    });
  });

  it('motifs : le même nom pour deux types, jamais deux fois pour le même type', async () => {
    const motif = (nom: string, type: string) =>
      appeler('post', 'motifs', acces.adminA, { nom, type });
    const nom = unNom('Perte');

    await motif(nom, 'SORTIE').expect(201);
    await motif(nom, 'AJUSTEMENT').expect(201);
    await motif(nom.toLowerCase(), 'SORTIE').expect(409);
  });

  it('la liste suit l’ordre alphabétique français (accents, nombres)', async () => {
    const noms = ['Zone 10', 'Zone 2', 'Étagère', 'entrepôt bis'];
    for (const nom of noms) {
      await appeler('post', 'emplacements', acces.adminB, {
        nom,
        type: 'ENTREPOT',
      }).expect(201);
    }

    const res = await appeler('get', 'emplacements', acces.adminB).expect(200);
    expect(
      (res.body as { nom: string }[])
        .map((l) => l.nom)
        .filter((n) => noms.includes(n)),
    ).toEqual(['entrepôt bis', 'Étagère', 'Zone 2', 'Zone 10']);
  });

  // Requêtes envoyées en même temps. Sans le verrou de service-liste.ts, ces courses
  // passaient presque à chaque tour ; plusieurs tours pour ne pas les rater.
  describe('écritures simultanées : une à la fois par liste', () => {
    const TOURS = 5;
    const statuts = (reponses: request.Response[]) =>
      reponses.map((r) => r.status).toSorted((a, b) => a - b);

    it('5 créations du même nom aux majuscules près : une seule passe', async () => {
      for (let tour = 0; tour < TOURS; tour++) {
        const n = ++numero;
        const reponses = await Promise.all(
          ['course', 'Course', 'COURSE', 'cOURSE', 'CoUrSe'].map((nom) =>
            appeler('post', 'emplacements', acces.adminA, {
              nom: `${nom} ${n}`,
              type: 'VEHICULE',
            }),
          ),
        );

        expect(statuts(reponses)).toEqual([201, 409, 409, 409, 409]);
        const gagnante = reponses.find((r) => r.status === 201)?.body.id;
        for (const r of reponses.filter((r) => r.status === 409)) {
          expect(r.body).toMatchObject({
            code: 'NOM_DEJA_UTILISE',
            details: { id: gagnante },
          });
        }
      }
    });

    it('deux catégories rangées l’une sous l’autre en même temps : jamais de boucle', async () => {
      const principale = async () =>
        (
          await appeler('post', 'categories', acces.adminA, {
            nom: unNom('Croisée'),
          }).expect(201)
        ).body.id as string;

      for (let tour = 0; tour < TOURS; tour++) {
        const [x, y] = [await principale(), await principale()];
        const reponses = await Promise.all([
          appeler('patch', `categories/${x}`, acces.adminA, { parentId: y }),
          appeler('patch', `categories/${y}`, acces.adminA, { parentId: x }),
        ]);

        // La seconde voit la première : sa parente est devenue une sous-catégorie.
        expect(statuts(reponses)).toEqual([200, 400]);
        expect(reponses.find((r) => r.status === 400)?.body.code).toBe(
          'NIVEAUX_DEPASSES',
        );
      }
    });
  });
});
