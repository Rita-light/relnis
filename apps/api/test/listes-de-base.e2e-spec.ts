import { randomUUID } from 'node:crypto';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  PrismaService,
  PrismaSystemeService,
} from '../src/prisma/prisma.service.js';

// Listes de base (emplacements, catégories, unités, motifs) : ce que la base garantit elle-même.
describe('Listes de base (e2e)', () => {
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  let app: PrismaService; // relnis_app
  let systeme: PrismaSystemeService; // relnis_systeme
  const ids = { a: '', b: '' };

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
    ids.a = (
      await proprietaire.entreprise.create({ data: { nom: 'Listes A' } })
    ).id;
    ids.b = (
      await proprietaire.entreprise.create({ data: { nom: 'Listes B' } })
    ).id;
  });

  afterAll(async () => {
    const lesDeux = { entrepriseId: { in: [ids.a, ids.b] } };
    // Sous-catégories d'abord : elles retiennent leur parente (clé RESTRICT).
    await proprietaire.categorie.deleteMany({
      where: { ...lesDeux, parentId: { not: null } },
    });
    await proprietaire.categorie.deleteMany({ where: lesDeux });
    await proprietaire.emplacement.deleteMany({ where: lesDeux });
    await proprietaire.unite.deleteMany({ where: lesDeux });
    await proprietaire.motif.deleteMany({ where: lesDeux });
    await proprietaire.entreprise.deleteMany({
      where: { id: { in: [ids.a, ids.b] } },
    });
    await proprietaire.$disconnect();
    await app.onModuleDestroy();
    await systeme.onModuleDestroy();
  });

  describe('suppression (seulement ce qui n’a jamais servi)', () => {
    it('relnis_app supprime une ligne de son entreprise, jamais celle d’une autre', async () => {
      const [chezA, chezB] = await Promise.all(
        [ids.a, ids.b].map((entrepriseId) =>
          proprietaire.unite.create({
            data: { entrepriseId, nom: 'Seau', symbole: 'seau' },
          }),
        ),
      );

      const chezLAutre = await app.avecEntreprise(ids.a, (tx) =>
        tx.unite.deleteMany({ where: { id: chezB.id } }),
      );
      expect(chezLAutre.count).toBe(0); // le RLS la cache : rien n'est supprimé
      expect(
        await proprietaire.unite.findUnique({ where: { id: chezB.id } }),
      ).not.toBeNull();

      const chezSoi = await app.avecEntreprise(ids.a, (tx) =>
        tx.unite.deleteMany({ where: { id: chezA.id } }),
      );
      expect(chezSoi.count).toBe(1);
    });

    it('la base refuse de supprimer une ligne qui sert encore (clé RESTRICT)', async () => {
      // Une catégorie qui a une sous-catégorie « sert » : comme, plus tard, un emplacement qui a du stock.
      const parente = await proprietaire.categorie.create({
        data: { entrepriseId: ids.a, nom: 'Plomberie' },
      });
      const enfant = await proprietaire.categorie.create({
        data: { entrepriseId: ids.a, nom: 'Raccords', parentId: parente.id },
      });
      const supprimer = (id: string) =>
        app.avecEntreprise(ids.a, (tx) =>
          tx.categorie.deleteMany({ where: { id } }),
        );

      await expect(supprimer(parente.id)).rejects.toThrow(/foreign key/i);
      expect((await supprimer(enfant.id)).count).toBe(1);
      expect((await supprimer(parente.id)).count).toBe(1); // ne sert plus : supprimée
    });
  });

  it('une sous-catégorie ne peut pas avoir une parente d’une autre entreprise', async () => {
    const chezB = await proprietaire.categorie.create({
      data: { entrepriseId: ids.b, nom: 'Électricité' },
    });
    // Par le propriétaire (sans RLS) : c'est bien la clé composite qui refuse, pas le RLS.
    await expect(
      proprietaire.categorie.createMany({
        data: [{ entrepriseId: ids.a, nom: 'Fils', parentId: chezB.id }],
      }),
    ).rejects.toThrow(/foreign key/i);
  });

  it('noms uniques dans une entreprise, mais libres d’une entreprise à l’autre', async () => {
    const camion = (entrepriseId: string) =>
      proprietaire.emplacement.create({
        data: { entrepriseId, nom: 'Camion 1', type: 'VEHICULE' },
      });
    await camion(ids.a);
    await camion(ids.b);
    await expect(camion(ids.a)).rejects.toThrow(/Unique constraint/);

    // Un motif : le même nom pour deux types différents (ex. « Perte »).
    for (const type of ['SORTIE', 'AJUSTEMENT'] as const) {
      await proprietaire.motif.create({
        data: { entrepriseId: ids.a, nom: 'Perte', type },
      });
    }
  });

  it('catégories : nom unique sous un même parent, y compris pour les principales', async () => {
    const categorie = (entrepriseId: string, nom: string, parentId?: string) =>
      proprietaire.categorie.create({ data: { entrepriseId, nom, parentId } });
    const outils = await categorie(ids.a, 'Outils');
    await categorie(ids.b, 'Outils'); // une autre entreprise : libre
    // Parent vide des deux côtés : la base les compare quand même (NULLS NOT DISTINCT).
    await expect(categorie(ids.a, 'Outils')).rejects.toThrow(
      /Unique constraint/,
    );

    const peinture = await categorie(ids.a, 'Peinture');
    await categorie(ids.a, 'Divers', outils.id);
    await categorie(ids.a, 'Divers', peinture.id); // même nom, autre parent : libre
    await expect(categorie(ids.a, 'Divers', outils.id)).rejects.toThrow(
      /Unique constraint/,
    );
  });

  it('une catégorie n’est jamais sa propre parente', async () => {
    const id = randomUUID();
    await expect(
      proprietaire.categorie.create({
        data: { id, entrepriseId: ids.a, nom: 'Boucle', parentId: id },
      }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('relnis_systeme ajoute les données de départ, sans pouvoir les relire', async () => {
    const ajout = await systeme.emplacement.createMany({
      data: [{ entrepriseId: ids.a, nom: 'Chantier Dupuis', type: 'CHANTIER' }],
    });
    expect(ajout.count).toBe(1);
    await expect(systeme.emplacement.findMany()).rejects.toThrow(
      /permission denied/,
    );
  });

  it.each([
    ['un seuil d’approbation négatif', { seuilApprobation: -1 }],
    ['une fin d’exercice au mois 13', { finExerciceMois: 13 }],
    ['une fin d’exercice au jour 0', { finExerciceJour: 0 }],
  ])('la base refuse %s', async (_, data) => {
    await expect(
      proprietaire.entreprise.update({ where: { id: ids.a }, data }),
    ).rejects.toThrow(/check constraint/i);
  });
});
