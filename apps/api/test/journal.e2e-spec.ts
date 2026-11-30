import { randomUUID } from 'node:crypto';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import {
  PrismaService,
  PrismaSystemeService,
} from '../src/prisma/prisma.service.js';

// Journal d'audit : ajout seulement. Ni l'API ni le propriétaire des tables ne modifient une ligne.
describe("Journal d'audit : ajout seulement (e2e)", () => {
  let proprietaire: PrismaClient;
  let app: PrismaService; // relnis_app
  let systeme: PrismaSystemeService; // relnis_systeme
  const ids = {
    entreprise: '',
    utilisateur: '',
    ligne: '',
    autreEntreprise: '',
    autreUtilisateur: '',
  };

  const nouvelleLigne = (action: string) => ({
    entrepriseId: ids.entreprise,
    utilisateurId: ids.utilisateur,
    role: 'ADMINISTRATEUR' as const,
    action,
    valeurApres: { essai: true },
  });

  // Tente une écriture du propriétaire, puis annule toujours : même si la base l'acceptait
  // (trigger manquant), rien ne serait modifié et le test échouerait sur « accepté ».
  const accepte = new Error('accepté par la base');
  const tenter = (
    travail: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) =>
    proprietaire.$transaction(async (tx) => {
      await travail(tx);
      throw accepte;
    });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot()],
      providers: [PrismaService, PrismaSystemeService],
    }).compile();
    app = module.get(PrismaService);
    systeme = module.get(PrismaSystemeService);
    await app.onModuleInit();
    await systeme.onModuleInit();
    proprietaire = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: module
          .get(ConfigService)
          .getOrThrow<string>('DATABASE_URL_MIGRATION'),
      }),
    });

    // Une entreprise et son administrateur (deux fois : la seconde sert d'intruse).
    const creer = async (nom: string) => {
      const entreprise = await proprietaire.entreprise.create({
        data: { nom },
      });
      const utilisateur = await proprietaire.utilisateur.create({
        data: {
          entrepriseId: entreprise.id,
          prenom: 'Test',
          nom,
          courriel: `journal-${randomUUID()}@exemple.ca`,
          motDePasseHache: 'sans-objet',
          role: 'ADMINISTRATEUR',
        },
      });
      return { entreprise: entreprise.id, utilisateur: utilisateur.id };
    };
    Object.assign(ids, await creer('Journal'));
    const autre = await creer('Journal autre');
    ids.autreEntreprise = autre.entreprise;
    ids.autreUtilisateur = autre.utilisateur;
    const ligne = await proprietaire.journalAudit.create({
      data: nouvelleLigne('test.creation'),
    });
    ids.ligne = ligne.id;
  });

  afterAll(async () => {
    // Nettoyage des tests seulement : un superutilisateur (local, CI) peut suspendre les triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({
        where: { entrepriseId: { in: [ids.entreprise, ids.autreEntreprise] } },
      });
    });
    await proprietaire.utilisateur.deleteMany({
      where: { id: { in: [ids.utilisateur, ids.autreUtilisateur] } },
    });
    await proprietaire.entreprise.deleteMany({
      where: { id: { in: [ids.entreprise, ids.autreEntreprise] } },
    });
    await proprietaire.$disconnect();
    await app.onModuleDestroy();
    await systeme.onModuleDestroy();
  });

  describe('auteur et entreprise (garantis par la base)', () => {
    it("refuse un auteur qui n'appartient pas à l'entreprise de la ligne", async () => {
      await expect(
        tenter((tx) =>
          tx.journalAudit.createMany({
            data: [
              {
                ...nouvelleLigne('test.intrus'),
                utilisateurId: ids.autreUtilisateur,
              },
            ],
          }),
        ),
      ).rejects.toThrow(/foreign key/i);
    });

    it('accepte une action du système, sans auteur', async () => {
      const ajout = await systeme.journalAudit.createMany({
        data: [
          {
            entrepriseId: ids.entreprise,
            action: 'test.systeme_sans_auteur',
          },
        ],
      });
      expect(ajout.count).toBe(1);
    });
  });

  describe('même le propriétaire des tables', () => {
    it('ne modifie pas une ligne', async () => {
      await expect(
        tenter((tx) =>
          tx.journalAudit.update({
            where: { id: ids.ligne },
            data: { action: 'falsifiee' },
          }),
        ),
      ).rejects.toThrow(/ajout seulement \(UPDATE refusé\)/);
    });

    it('ne supprime pas une ligne', async () => {
      await expect(
        tenter((tx) =>
          tx.journalAudit.deleteMany({ where: { id: ids.ligne } }),
        ),
      ).rejects.toThrow(/ajout seulement \(DELETE refusé\)/);
    });

    it('ne vide pas la table', async () => {
      await expect(
        tenter((tx) => tx.$executeRaw`TRUNCATE journal_audit`),
      ).rejects.toThrow(/ajout seulement \(TRUNCATE refusé\)/);
    });
  });

  describe("rôles de l'API", () => {
    it("relnis_app ne voit ni n'écrit le journal d'une autre entreprise", async () => {
      await proprietaire.journalAudit.create({
        data: {
          entrepriseId: ids.autreEntreprise,
          utilisateurId: ids.autreUtilisateur,
          action: 'test.autre_entreprise',
        },
      });

      const vues = await app.avecEntreprise(ids.entreprise, (tx) =>
        tx.journalAudit.findMany({
          where: { entrepriseId: ids.autreEntreprise },
        }),
      );
      expect(vues).toEqual([]);
      // createMany : sans RETURNING, c'est bien WITH CHECK qui refuse (voir isolation.e2e-spec.ts).
      await expect(
        app.avecEntreprise(ids.entreprise, (tx) =>
          tx.journalAudit.createMany({
            data: [
              {
                entrepriseId: ids.autreEntreprise,
                action: 'test.intrusion',
              },
            ],
          }),
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it("la date d'une ligne est celle de la base : l'API ne peut pas antidater", async () => {
      const ligne = await app.avecEntreprise(ids.entreprise, (tx) =>
        tx.journalAudit.create({
          data: {
            ...nouvelleLigne('test.antidatee'),
            creeLe: new Date('2000-01-01T00:00:00Z'),
          },
        }),
      );
      expect(Math.abs(Date.now() - ligne.creeLe.getTime())).toBeLessThan(
        5 * 60_000,
      );
    });

    it('relnis_app ajoute et relit dans son entreprise', async () => {
      const lignes = await app.avecEntreprise(ids.entreprise, async (tx) => {
        await tx.journalAudit.create({ data: nouvelleLigne('test.app') });
        return tx.journalAudit.findMany({ select: { action: true } });
      });
      expect(lignes.map((l) => l.action)).toContain('test.app');
    });

    it('relnis_app ne modifie ni ne supprime (aucun droit)', async () => {
      await expect(
        app.avecEntreprise(ids.entreprise, (tx) =>
          tx.journalAudit.updateMany({ data: { action: 'falsifiee' } }),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        app.avecEntreprise(ids.entreprise, (tx) =>
          tx.journalAudit.deleteMany({}),
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it('relnis_systeme ajoute sans pouvoir relire le journal', async () => {
      const ajout = await systeme.journalAudit.createMany({
        data: [nouvelleLigne('test.systeme')],
      });
      expect(ajout.count).toBe(1);
      await expect(systeme.journalAudit.findMany()).rejects.toThrow(
        /permission denied/,
      );
    });
  });
});
