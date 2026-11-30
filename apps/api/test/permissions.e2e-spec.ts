import { randomUUID } from 'node:crypto';
import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configurerApp } from '../src/configurer-app.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { Permission } from '../src/permissions/garde-permission.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Routes de test seulement (aucune route métier n'existe encore) : chacune exige une action.
@Controller('test-permissions')
class ControleurTest {
  @Get('stock')
  @Permission('stock.voir')
  voirStock() {
    return { ok: true };
  }

  @Get('articles')
  @Permission('articles.gerer')
  gererArticles() {
    return { ok: true };
  }

  @Get('approuver')
  @Permission('mouvements.approuver')
  approuver() {
    return { ok: true };
  }
}

@Module({ controllers: [ControleurTest] })
class ModuleTest {}

// Permissions de bout en bout : vraie API, vrai garde, vraie base (écarts et RLS).
describe('Permissions (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  let prismaApp: PrismaService; // relnis_app, comme l'API
  const suffixe = randomUUID();
  const entreprises = { a: '', b: '' };
  const acces = { employeA: '', employeB: '' };
  let employeA = '';

  const serveur = () => request(app.getHttpServer());
  const appeler = (route: string, jeton?: string) => {
    const requete = serveur().get(`/api/v1/test-permissions/${route}`);
    return jeton ? requete.set('Cookie', `relnis_acces=${jeton}`) : requete;
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule, ModuleTest],
    })
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();
    app = module.createNestApplication();
    configurerApp(app);
    await app.init();
    prismaApp = app.get(PrismaService);
    proprietaire = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: app
          .get(ConfigService)
          .getOrThrow<string>('DATABASE_URL_MIGRATION'),
      }),
    });

    // Deux entreprises, un employé dans chacune ; jetons d'accès signés comme à la connexion.
    const jwt = app.get(JwtService);
    for (const lettre of ['a', 'b'] as const) {
      const entreprise = await proprietaire.entreprise.create({
        data: { nom: `Permissions ${lettre.toUpperCase()}` },
      });
      const utilisateur = await proprietaire.utilisateur.create({
        data: {
          entrepriseId: entreprise.id,
          prenom: 'Test',
          nom: lettre,
          courriel: `permissions-${lettre}-${suffixe}@exemple.ca`,
          motDePasseHache: 'sans-objet',
          role: 'EMPLOYE',
        },
      });
      entreprises[lettre] = entreprise.id;
      if (lettre === 'a') employeA = utilisateur.id;
      acces[lettre === 'a' ? 'employeA' : 'employeB'] = await jwt.signAsync({
        sub: utilisateur.id,
        ent: entreprise.id,
        role: 'EMPLOYE',
        sid: randomUUID(),
      });
    }

    // Écarts choisis par l'entreprise A seulement (B garde la grille par défaut).
    await proprietaire.permission.createMany({
      data: [
        { action: 'articles.gerer', autorise: true }, // ouvre un droit
        { action: 'stock.voir', autorise: false }, // ferme un droit
        { action: 'mouvements.approuver', autorise: true }, // tente de lever un verrou
      ].map((ecart) => ({
        ...ecart,
        entrepriseId: entreprises.a,
        role: 'EMPLOYE' as const,
      })),
    });
    // Un écart de B, que A ne doit jamais voir.
    await proprietaire.permission.create({
      data: {
        entrepriseId: entreprises.b,
        role: 'EMPLOYE',
        action: 'couts.voir',
        autorise: true,
      },
    });
  });

  afterAll(async () => {
    const lesDeux = { in: [entreprises.a, entreprises.b] };
    await proprietaire.permission.deleteMany({
      where: { entrepriseId: lesDeux },
    });
    await proprietaire.utilisateur.deleteMany({
      where: { entrepriseId: lesDeux },
    });
    await proprietaire.entreprise.deleteMany({ where: { id: lesDeux } });
    await proprietaire.$disconnect();
    await app.close();
  });

  describe('grille par défaut (entreprise B, sans écart)', () => {
    it('laisse passer une action permise', async () => {
      await appeler('stock', acces.employeB).expect(200, { ok: true });
    });

    it('refuse une action non permise : 403 PERMISSION_REFUSEE', async () => {
      const res = await appeler('articles', acces.employeB).expect(403);

      expect(res.body.code).toBe('PERMISSION_REFUSEE');
      expect(res.body.details).toEqual({ action: 'articles.gerer' });
    });

    it('sans connexion : 401, avant même de regarder les permissions', async () => {
      const res = await appeler('stock').expect(401);
      expect(res.body.code).toBe('NON_AUTHENTIFIE');
    });
  });

  describe("écarts de l'entreprise A", () => {
    it('un écart ouvre un droit refusé par défaut', async () => {
      await appeler('articles', acces.employeA).expect(200);
    });

    it('un écart ferme un droit permis par défaut', async () => {
      await appeler('stock', acces.employeA).expect(403);
    });

    it("un verrou l'emporte : l'employé n'approuve jamais", async () => {
      await appeler('approuver', acces.employeA).expect(403);
    });

    it('/auth/moi renvoie les actions permises, écarts et verrous compris', async () => {
      const res = await serveur()
        .get('/api/v1/auth/moi')
        .set('Cookie', `relnis_acces=${acces.employeA}`)
        .expect(200);

      expect(res.body.id).toBe(employeA);
      expect(res.body.permissions).toContain('articles.gerer');
      expect(res.body.permissions).not.toContain('stock.voir');
      expect(res.body.permissions).not.toContain('mouvements.approuver');
      expect(res.body.permissions).not.toContain('couts.voir'); // écart de B
    });
  });

  describe('isolation et intégrité des écarts (relnis_app)', () => {
    const ecartsVus = (entrepriseId: string) =>
      prismaApp.avecEntreprise(entrepriseId, (tx) =>
        tx.permission.findMany({ select: { entrepriseId: true } }),
      );

    it('A ne lit que ses propres écarts', async () => {
      const vus = await ecartsVus(entreprises.a);
      expect(vus).toHaveLength(3);
      expect(vus.every((e) => e.entrepriseId === entreprises.a)).toBe(true);
    });

    it('A ne modifie ni ne crée rien chez B', async () => {
      const modifies = await prismaApp.avecEntreprise(entreprises.a, (tx) =>
        tx.permission.updateMany({
          where: { entrepriseId: entreprises.b },
          data: { autorise: false },
        }),
      );
      expect(modifies.count).toBe(0);

      await expect(
        prismaApp.avecEntreprise(entreprises.a, (tx) =>
          tx.permission.createMany({
            data: [
              {
                entrepriseId: entreprises.b,
                role: 'EMPLOYE',
                action: 'journal.voir',
                autorise: true,
              },
            ],
          }),
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it('une seule ligne par case de la grille (entreprise, rôle, action)', async () => {
      await expect(
        prismaApp.avecEntreprise(entreprises.a, (tx) =>
          tx.permission.create({
            data: {
              entrepriseId: entreprises.a,
              role: 'EMPLOYE',
              action: 'articles.gerer',
              autorise: false,
            },
          }),
        ),
      ).rejects.toThrow(/Unique constraint/);
    });

    it('relnis_app ne supprime aucun écart', async () => {
      await expect(
        prismaApp.avecEntreprise(entreprises.a, (tx) =>
          tx.permission.deleteMany({}),
        ),
      ).rejects.toThrow(/permission denied/);
    });
  });
});
