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

// Valeurs par défaut d'une nouvelle entreprise ; remises avant chaque test.
const DEFAUTS = {
  adresse: null,
  region: 'QC',
  langue: 'fr',
  fuseauHoraire: 'America/Toronto',
  devise: 'CAD',
  methodeValorisation: 'COUT_MOYEN',
  seuilApprobation: 100,
  stockNegatifAutorise: false,
  finExerciceMois: 12,
  finExerciceJour: 31,
} as const;

// Paramètres de l'entreprise : vraie API, vrais gardes, vraie base (RLS et journal).
describe('Paramètres de l’entreprise (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  const suffixe = randomUUID();
  const entreprises = { a: '', b: '' };
  const acces = { adminA: '', employeA: '', adminB: '' };

  const serveur = () => request(app.getHttpServer());
  // Sans cet en-tête (tests seulement), relancer les tests dans la minute atteindrait la limite de débit (429).
  const connecte = (requete: request.Test, jeton: string) =>
    requete.set(SANS_LIMITE).set('Cookie', `relnis_acces=${jeton}`);
  const lire = (jeton: string) =>
    connecte(serveur().get('/api/v1/entreprise'), jeton);
  const modifier = (jeton: string, corps: object) =>
    connecte(serveur().patch('/api/v1/entreprise'), jeton).send(corps);
  // Du plus récent au plus ancien ; id (uuid v7) départage deux lignes de la même milliseconde.
  const journalDe = (entrepriseId: string) =>
    proprietaire.journalAudit.findMany({
      where: { entrepriseId, action: 'entreprise.parametres_modifies' },
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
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
          courriel: `entreprise-${randomUUID()}-${suffixe}@exemple.ca`,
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
          data: { nom: `Paramètres ${lettre.toUpperCase()}` },
        })
      ).id;
    }
    acces.adminA = await personne(entreprises.a, 'ADMINISTRATEUR');
    acces.employeA = await personne(entreprises.a, 'EMPLOYE');
    acces.adminB = await personne(entreprises.b, 'ADMINISTRATEUR');
  });

  beforeEach(async () => {
    await proprietaire.entreprise.updateMany({
      where: { id: { in: [entreprises.a, entreprises.b] } },
      data: DEFAUTS,
    });
  });

  afterAll(async () => {
    const lesDeux = { in: [entreprises.a, entreprises.b] };
    // Le journal refuse toute suppression : un superutilisateur (local, CI) suspend ses triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: { entrepriseId: lesDeux } });
    });
    await proprietaire.utilisateur.deleteMany({
      where: { entrepriseId: lesDeux },
    });
    await proprietaire.entreprise.deleteMany({ where: { id: lesDeux } });
    await proprietaire.$disconnect();
    await app.close();
  });

  it('toute personne connectée lit les paramètres de son entreprise', async () => {
    const res = await lire(acces.employeA).expect(200);

    expect(res.body).toEqual({
      ...DEFAUTS,
      id: entreprises.a,
      nom: 'Paramètres A',
      pays: 'CA',
      seuilApprobation: '100.00', // un montant est envoyé en texte
      verrouille: false, // aucun mouvement encore
    });
  });

  it('exige d’être connecté (401)', async () => {
    await serveur().get('/api/v1/entreprise').expect(401);
  });

  it('un employé ne modifie pas les paramètres (403), rien ne change', async () => {
    const res = await modifier(acces.employeA, {
      seuilApprobation: '0',
    }).expect(403);

    expect(res.body.code).toBe('PERMISSION_REFUSEE');
    expect((await lire(acces.adminA)).body.seuilApprobation).toBe('100.00');
  });

  it('l’administrateur modifie ; seuls les champs changés vont au journal', async () => {
    const res = await modifier(acces.adminA, {
      adresse: ' 12, rue du Port ',
      region: 'ON',
      devise: 'USD',
      methodeValorisation: 'PEPS',
      seuilApprobation: '250.5',
      stockNegatifAutorise: true,
      finExerciceMois: 3,
      finExerciceJour: 31,
      langue: 'fr', // inchangé
    }).expect(200);

    // Même réponse que GET /entreprise : l'interface se met à jour d'un coup.
    expect(res.body).toMatchObject({
      adresse: '12, rue du Port',
      region: 'ON',
      devise: 'USD',
      methodeValorisation: 'PEPS',
      seuilApprobation: '250.50',
      stockNegatifAutorise: true,
      finExerciceMois: 3,
      finExerciceJour: 31,
    });
    const [ligne] = await journalDe(entreprises.a);
    expect(ligne?.valeurAvant).toEqual({
      adresse: null,
      region: 'QC',
      devise: 'CAD',
      methodeValorisation: 'COUT_MOYEN',
      seuilApprobation: '100.00',
      stockNegatifAutorise: false,
      finExerciceMois: 12,
    });
    expect(ligne?.valeurApres).toEqual({
      adresse: '12, rue du Port',
      region: 'ON',
      devise: 'USD',
      methodeValorisation: 'PEPS',
      seuilApprobation: '250.50',
      stockNegatifAutorise: true,
      finExerciceMois: 3,
    });
    // L'entreprise B n'a pas bougé.
    expect((await lire(acces.adminB)).body.region).toBe('QC');
  });

  it('une adresse vide l’efface', async () => {
    await modifier(acces.adminA, { adresse: '12, rue du Port' }).expect(200);
    const res = await modifier(acces.adminA, { adresse: '' }).expect(200);
    expect(res.body.adresse).toBeNull();
  });

  it("sans changement réel (« 100 » vaut « 100.00 »), rien n'est écrit au journal", async () => {
    const avant = (await journalDe(entreprises.a)).length;
    await modifier(acces.adminA, {
      seuilApprobation: '100',
      region: 'QC',
    }).expect(200);
    expect(await journalDe(entreprises.a)).toHaveLength(avant);
  });

  it.each([
    ['le 31 février', { finExerciceMois: 2, finExerciceJour: 31 }],
    ['le mois sans le jour', { finExerciceMois: 6 }],
    ['un seuil négatif', { seuilApprobation: '-1' }],
    ['une devise non proposée', { devise: 'GBP' }],
    ['un nom à null', { nom: null }],
    ['le pays (fixe)', { pays: 'US' }],
    ['une autre entreprise', { id: randomUUID() }],
  ])('refuse %s (400)', async (_, corps) => {
    const res = await modifier(acces.adminA, corps).expect(400);
    expect(res.body.code).toBe('DONNEES_INVALIDES');
  });
});
