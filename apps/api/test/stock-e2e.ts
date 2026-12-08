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

// Préparation commune des tests e2e du stock : trois entreprises (A coût moyen, P PEPS, B une autre),
// leurs listes de base, des personnes de chaque rôle, et le nettoyage. À appeler dans un describe.

const SANS_LIMITE = { 'x-test-sans-limite': '1' };
type Lettre = 'a' | 'p' | 'b';
interface Listes {
  piece: string;
  boite: string;
  entrepot: string;
  camion: string;
  archive: string;
  achat: string; // motif d'entrée
  vente: string; // motif de sortie
  casse: string; // motif d'ajustement
}

export function contexteStock(nom: string) {
  const ctx = {
    app: undefined as unknown as INestApplication<App>,
    proprietaire: undefined as unknown as PrismaClient,
    entreprises: { a: '', p: '', b: '' } as Record<Lettre, string>,
    listes: {} as Record<Lettre, Listes>,
    acces: {
      adminA: '',
      gestionnaireA: '',
      employeA: '',
      comptableA: '',
      adminP: '',
      adminB: '',
    },
    /** Un administrateur de A (pour les insertions directes dans la base). */
    auteurA: '',

    /** POST avec une clé d'idempotence (neuve, sauf si on en donne une). */
    ecrire: (
      route: string,
      jeton: string,
      corps: object,
      cle: string = randomUUID(),
    ) =>
      request(ctx.app.getHttpServer())
        .post(`/api/v1/${route}`)
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${jeton}`)
        .set('Idempotency-Key', cle)
        .send(corps),
    lire: (chemin: string, jeton: string) =>
      request(ctx.app.getHttpServer())
        .get(`/api/v1/${chemin}`)
        .set(SANS_LIMITE)
        .set('Cookie', `relnis_acces=${jeton}`),
    /** Un article neuf : unité Pièce, 1 boîte = 25 pièces. */
    nouvelArticle: async (lettre: Lettre) => {
      const entrepriseId = ctx.entreprises[lettre];
      const { id } = await ctx.proprietaire.article.create({
        data: {
          entrepriseId,
          sku: `${nom.slice(0, 3).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`,
          nom: 'Vis',
          uniteBaseId: ctx.listes[lettre].piece,
        },
      });
      await ctx.proprietaire.conversionArticle.create({
        data: {
          entrepriseId,
          articleId: id,
          uniteId: ctx.listes[lettre].boite,
          facteur: 25,
        },
      });
      return id;
    },
    solde: async (articleId: string, emplacementId: string) =>
      (
        await ctx.proprietaire.solde.findUnique({
          where: { articleId_emplacementId: { articleId, emplacementId } },
        })
      )?.quantite.toFixed() ?? '0',
    /** Le coût moyen de l'article, en texte. */
    coutMoyen: async (articleId: string) =>
      (
        await ctx.proprietaire.coutArticle.findFirst({ where: { articleId } })
      )?.coutMoyen.toFixed(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport)
      .useValue(new InMemoryMailTransport())
      .compile();
    ctx.app = module.createNestApplication();
    configurerApp(ctx.app);
    await ctx.app.init();
    ctx.proprietaire = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: ctx.app
          .get(ConfigService)
          .getOrThrow<string>('DATABASE_URL_MIGRATION'),
      }),
    });
    const jwt = ctx.app.get(JwtService);
    const personne = async (entrepriseId: string, role: Role) => {
      const { id } = await ctx.proprietaire.utilisateur.create({
        data: {
          entrepriseId,
          prenom: 'Test',
          nom: role,
          courriel: `${nom}-${randomUUID()}@exemple.ca`,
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
        await ctx.proprietaire.entreprise.create({
          data: {
            nom: `${nom} ${lettre.toUpperCase()}`,
            methodeValorisation: methode,
          },
        })
      ).id;
      ctx.entreprises[lettre] = e;
      const unite = async (n: string) =>
        (
          await ctx.proprietaire.unite.create({
            data: { entrepriseId: e, nom: n, symbole: n },
          })
        ).id;
      const emplacement = async (n: string, archive = false) =>
        (
          await ctx.proprietaire.emplacement.create({
            data: { entrepriseId: e, nom: n, archive },
          })
        ).id;
      const motif = async (
        n: string,
        type: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT',
      ) =>
        (
          await ctx.proprietaire.motif.create({
            data: { entrepriseId: e, nom: n, type },
          })
        ).id;
      ctx.listes[lettre] = {
        piece: await unite('Pièce'),
        boite: await unite('Boîte'),
        entrepot: await emplacement('Entrepôt'),
        camion: await emplacement('Camion'),
        archive: await emplacement('Ancien', true),
        achat: await motif('Achat', 'ENTREE'),
        vente: await motif('Vente', 'SORTIE'),
        casse: await motif('Casse', 'AJUSTEMENT'),
      };
    }
    const adminA = await personne(ctx.entreprises.a, 'ADMINISTRATEUR');
    ctx.acces.adminA = adminA.jeton;
    ctx.auteurA = adminA.id;
    ctx.acces.gestionnaireA = (
      await personne(ctx.entreprises.a, 'GESTIONNAIRE')
    ).jeton;
    ctx.acces.employeA = (await personne(ctx.entreprises.a, 'EMPLOYE')).jeton;
    ctx.acces.comptableA = (
      await personne(ctx.entreprises.a, 'COMPTABLE')
    ).jeton;
    ctx.acces.adminP = (
      await personne(ctx.entreprises.p, 'ADMINISTRATEUR')
    ).jeton;
    ctx.acces.adminB = (
      await personne(ctx.entreprises.b, 'ADMINISTRATEUR')
    ).jeton;
  });

  afterAll(async () => {
    const p = ctx.proprietaire;
    const toutes = { entrepriseId: { in: Object.values(ctx.entreprises) } };
    // Mouvements, annulations et journal refusent toute suppression : un superutilisateur suspend leurs triggers.
    await p.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: toutes });
      await tx.annulation.deleteMany({ where: toutes });
      await tx.consommationCouche.deleteMany({ where: toutes });
      await tx.coucheCout.deleteMany({ where: toutes });
      await tx.mouvement.deleteMany({ where: toutes });
    });
    await p.requeteTraitee.deleteMany({ where: toutes });
    await p.compteur.deleteMany({ where: toutes });
    await p.solde.deleteMany({ where: toutes });
    await p.coutArticle.deleteMany({ where: toutes });
    await p.conversionArticle.deleteMany({ where: toutes });
    await p.article.deleteMany({ where: toutes });
    await p.motif.deleteMany({ where: toutes });
    await p.emplacement.deleteMany({ where: toutes });
    await p.unite.deleteMany({ where: toutes });
    await p.utilisateur.deleteMany({ where: toutes });
    await p.entreprise.deleteMany({
      where: { id: { in: Object.values(ctx.entreprises) } },
    });
    await p.$disconnect();
    await ctx.app.close();
  });

  return ctx;
}
