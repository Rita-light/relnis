import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { OPTIONS_ARGON2 } from '../src/auth/auth.service.js';
import { trierPersonnes } from '../src/commun/noms.js';
import { configurerApp } from '../src/configurer-app.js';
import { PrismaClient, Role } from '../src/generated/prisma/client.js';
import { RedisService } from '../src/redis/redis.service.js';

// Beaucoup de requêtes sur les mêmes routes : sans cet en-tête (tests seulement), la limite de débit répondrait 429.
const SANS_LIMITE = { 'x-test-sans-limite': '1' };
const MOT_DE_PASSE = 'une phrase vraiment solide pour 2027';

// Équipe d'une entreprise : vraie API, vraies connexions (sessions en base, révocation Redis), vraie base.
describe('Utilisateurs (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  let motDePasseHache: string;
  const entreprises: string[] = [];
  let entrepriseA = '';
  let entrepriseB = '';
  let adminA = { id: '', acces: '' }; // l'administrateur qui agit, connecté pour de vrai

  const serveur = () => request(app.getHttpServer());
  const avecCookie = (requete: request.Test, cookie: string) =>
    requete.set(SANS_LIMITE).set('Cookie', cookie);
  const lister = (acces: string) =>
    avecCookie(serveur().get('/api/v1/utilisateurs'), `relnis_acces=${acces}`);
  const modifier = (acces: string, id: string, corps: object) =>
    avecCookie(
      serveur().patch(`/api/v1/utilisateurs/${id}`),
      `relnis_acces=${acces}`,
    ).send(corps);
  const moi = (acces: string) =>
    avecCookie(serveur().get('/api/v1/auth/moi'), `relnis_acces=${acces}`);
  const renouveler = (renouvellement: string) =>
    avecCookie(
      serveur().post('/api/v1/auth/renouveler'),
      `relnis_renouvellement=${renouvellement}`,
    );
  /** La valeur d'un cookie posé par une réponse. */
  const valeurCookie = (
    res: { headers: Record<string, string | string[] | undefined> },
    nom: string,
  ) =>
    ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${nom}=`))
      ?.split(';')[0]
      .slice(nom.length + 1) ?? '';

  const nouvelleEntreprise = async (nom: string) => {
    const { id } = await proprietaire.entreprise.create({ data: { nom } });
    entreprises.push(id);
    return id;
  };
  /** Une personne au courriel vérifié, prête à se connecter. */
  const nouvellePersonne = async (
    entrepriseId: string,
    role: Role,
    noms: { prenom: string; nom: string } = { prenom: 'Test', nom: role },
  ) =>
    proprietaire.utilisateur.create({
      data: {
        entrepriseId,
        ...noms,
        courriel: `equipe-${randomUUID()}@exemple.ca`,
        courrielVerifie: true,
        motDePasseHache,
        role,
      },
      select: { id: true, courriel: true },
    });
  const seConnecter = (courriel: string) =>
    serveur()
      .post('/api/v1/auth/connexion')
      .set(SANS_LIMITE)
      .send({ courriel, motDePasse: MOT_DE_PASSE });
  /** Connexion réelle : une session en base et ses deux cookies. */
  const connectee = async (personne: { id: string; courriel: string }) => {
    const res = await seConnecter(personne.courriel).expect(200);
    return {
      id: personne.id,
      acces: valeurCookie(res, 'relnis_acces'),
      renouvellement: valeurCookie(res, 'relnis_renouvellement'),
    };
  };
  /** Jeton d'accès signé comme à la connexion, sans session en base (pour les refus). */
  const jetonSigne = (id: string, entrepriseId: string, role: Role) =>
    app
      .get(JwtService)
      .signAsync({ sub: id, ent: entrepriseId, role, sid: randomUUID() });
  const sessionsDe = (utilisateurId: string) =>
    proprietaire.session.findMany({
      where: { utilisateurId },
      select: { fermeeLe: true, motifFermeture: true },
    });
  const journalDe = (ligneId: string) =>
    proprietaire.journalAudit.findMany({
      where: { ligneId, action: 'utilisateur.modifie' },
      orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
      select: { utilisateurId: true, valeurAvant: true, valeurApres: true },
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
    motDePasseHache = await hash(MOT_DE_PASSE, OPTIONS_ARGON2);

    entrepriseA = await nouvelleEntreprise('Équipe A');
    entrepriseB = await nouvelleEntreprise('Équipe B');
    adminA = await connectee(
      await nouvellePersonne(entrepriseA, 'ADMINISTRATEUR', {
        prenom: 'Marie',
        nom: 'Tremblay',
      }),
    );
  });

  afterAll(async () => {
    const toutes = { in: entreprises };
    // Le journal refuse toute suppression : un superutilisateur (local, CI) suspend ses triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: { entrepriseId: toutes } });
    });
    await proprietaire.session.deleteMany({
      where: { utilisateur: { entrepriseId: toutes } },
    });
    await proprietaire.permission.deleteMany({
      where: { entrepriseId: toutes },
    });
    await proprietaire.utilisateur.deleteMany({
      where: { entrepriseId: toutes },
    });
    await proprietaire.entreprise.deleteMany({ where: { id: toutes } });
    await proprietaire.$disconnect();
    await app.close();
  });

  it('l’administrateur voit l’équipe, triée par nom, sans mot de passe ; les autres rôles : 403', async () => {
    await nouvellePersonne(entrepriseA, 'EMPLOYE', {
      prenom: 'Luc',
      nom: 'Gagnon',
    });
    await nouvellePersonne(entrepriseB, 'ADMINISTRATEUR');

    const res = await lister(adminA.acces).expect(200);
    const equipe = res.body as { id: string; prenom: string; nom: string }[];
    expect(equipe).toEqual(trierPersonnes(equipe));
    expect(Object.keys(equipe[0]).sort()).toEqual(
      [
        'actif',
        'courriel',
        'creeLe',
        'derniereConnexion',
        'id',
        'nom',
        'prenom',
        'role',
      ].sort(),
    );
    expect(equipe.map((p) => `${p.prenom} ${p.nom}`)).toEqual(
      expect.arrayContaining(['Luc Gagnon', 'Marie Tremblay']),
    );
    expect(equipe).toHaveLength(
      await proprietaire.utilisateur.count({
        where: { entrepriseId: entrepriseA },
      }),
    ); // personne de B

    for (const role of ['EMPLOYE', 'GESTIONNAIRE', 'COMPTABLE'] as const) {
      const { id } = await nouvellePersonne(entrepriseA, role);
      const res = await lister(await jetonSigne(id, entrepriseA, role)).expect(
        403,
      );
      expect(res.body.code).toBe('PERMISSION_REFUSEE');
    }
  });

  it('changer le rôle : déconnectée tout de suite, ses nouveaux droits à la reconnexion ; journal', async () => {
    const personne = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    const avant = await connectee(personne);
    expect((await moi(avant.acces).expect(200)).body.role).toBe('EMPLOYE');

    const res = await modifier(adminA.acces, personne.id, {
      role: 'GESTIONNAIRE',
    }).expect(200);
    expect(res.body).toMatchObject({
      id: personne.id,
      role: 'GESTIONNAIRE',
      actif: true,
    });

    // Ses anciens jetons ne servent plus : ni l'accès (Redis), ni le renouvellement (session fermée).
    await moi(avant.acces).expect(401);
    await renouveler(avant.renouvellement).expect(401);
    expect(await sessionsDe(personne.id)).toEqual([
      { fermeeLe: expect.any(Date), motifFermeture: 'ROLE_MODIFIE' },
    ]);
    expect(await journalDe(personne.id)).toEqual([
      {
        utilisateurId: adminA.id,
        valeurAvant: { role: 'EMPLOYE' },
        valeurApres: { role: 'GESTIONNAIRE', sessionsFermees: 1 },
      },
    ]);

    const apres = await connectee(personne);
    const profil = await moi(apres.acces).expect(200);
    expect(profil.body.role).toBe('GESTIONNAIRE');
    expect(profil.body.permissions).toContain('articles.gerer');
  });

  it('désactiver : déconnectée, ne peut plus se connecter ; réactiver : elle le peut de nouveau', async () => {
    const personne = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    const session = await connectee(personne);

    const res = await modifier(adminA.acces, personne.id, {
      actif: false,
    }).expect(200);
    expect(res.body.actif).toBe(false);
    await moi(session.acces).expect(401);
    expect((await seConnecter(personne.courriel).expect(401)).body.code).toBe(
      'IDENTIFIANTS_INVALIDES',
    );
    expect(await sessionsDe(personne.id)).toEqual([
      { fermeeLe: expect.any(Date), motifFermeture: 'COMPTE_DESACTIVE' },
    ]);

    await modifier(adminA.acces, personne.id, { actif: true }).expect(200);
    await seConnecter(personne.courriel).expect(200);
    expect((await journalDe(personne.id)).map((l) => l.valeurApres)).toEqual([
      { actif: false, sessionsFermees: 1 },
      { actif: true, sessionsFermees: 0 },
    ]);
  });

  it('Redis en panne au moment de révoquer : rien n’est appliqué, ni le rôle ni la fermeture (503)', async () => {
    const personne = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    await connectee(personne);
    const redis = app.get(RedisService);
    // La prochaine série de commandes Redis (la révocation) échoue.
    vi.spyOn(redis, 'multi').mockImplementationOnce(() => {
      const lot = redis.pipeline();
      vi.spyOn(lot, 'exec').mockResolvedValue([
        [new Error('Redis en panne'), null],
      ]);
      return lot;
    });

    const res = await modifier(adminA.acces, personne.id, {
      role: 'GESTIONNAIRE',
    }).expect(503);

    expect(res.body.code).toBe('SERVICE_INDISPONIBLE');
    expect(
      await proprietaire.utilisateur.findUniqueOrThrow({
        where: { id: personne.id },
      }),
    ).toMatchObject({ role: 'EMPLOYE' });
    expect(await sessionsDe(personne.id)).toEqual([
      { fermeeLe: null, motifFermeture: null },
    ]);
    expect(await journalDe(personne.id)).toEqual([]);
    vi.restoreAllMocks();
  });

  it('sans changement réel : rien au journal, les sessions restent ouvertes', async () => {
    const personne = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    const session = await connectee(personne);

    await modifier(adminA.acces, personne.id, {
      role: 'EMPLOYE',
      actif: true,
    }).expect(200);

    await moi(session.acces).expect(200);
    expect(await journalDe(personne.id)).toEqual([]);
  });

  it('on ne change ni son propre rôle ni ne se désactive soi-même (409)', async () => {
    for (const corps of [{ role: 'EMPLOYE' }, { actif: false }]) {
      const res = await modifier(adminA.acces, adminA.id, corps).expect(409);
      expect(res.body.code).toBe('PROPRE_COMPTE');
    }
    await moi(adminA.acces).expect(200); // toujours administrateur, toujours connecté
  });

  it('l’équipe reste à l’administrateur, même si un écart l’accordait à un autre rôle (403)', async () => {
    const entreprise = await nouvelleEntreprise('Équipe avec un écart');
    const admin = await nouvellePersonne(entreprise, 'ADMINISTRATEUR');
    const gestionnaire = await nouvellePersonne(entreprise, 'GESTIONNAIRE');
    // Un écart enregistré en base accorde au gestionnaire la gestion de l'équipe : le verrou l'ignore.
    await proprietaire.permission.create({
      data: {
        entrepriseId: entreprise,
        role: 'GESTIONNAIRE',
        action: 'utilisateurs.gerer',
        autorise: true,
      },
    });
    const jeton = await jetonSigne(gestionnaire.id, entreprise, 'GESTIONNAIRE');

    await lister(jeton).expect(403);
    // Sinon, il pourrait faire d'un complice un administrateur.
    const complice = await nouvellePersonne(entreprise, 'EMPLOYE');
    const res = await modifier(jeton, complice.id, {
      role: 'ADMINISTRATEUR',
    }).expect(403);
    expect(res.body.code).toBe('PERMISSION_REFUSEE');
    await modifier(jeton, admin.id, { actif: false }).expect(403);
    // Ni inviter quelqu'un comme administrateur.
    await avecCookie(
      serveur().post('/api/v1/invitations'),
      `relnis_acces=${jeton}`,
    )
      .send({
        courriel: `complice-${randomUUID()}@exemple.ca`,
        role: 'ADMINISTRATEUR',
      })
      .expect(403);
    expect(
      await proprietaire.utilisateur.findUniqueOrThrow({
        where: { id: complice.id },
      }),
    ).toMatchObject({ role: 'EMPLOYE' });
  });

  it('deux administrateurs se rétrogradent l’un l’autre en même temps : il en reste toujours un', async () => {
    // Plusieurs tours : une course ne se déclenche pas forcément à chaque fois.
    for (let tour = 0; tour < 5; tour++) {
      const entreprise = await nouvelleEntreprise(
        `Équipe à deux administrateurs ${tour}`,
      );
      const x = await connectee(
        await nouvellePersonne(entreprise, 'ADMINISTRATEUR'),
      );
      const y = await connectee(
        await nouvellePersonne(entreprise, 'ADMINISTRATEUR'),
      );

      const reponses = await Promise.all([
        modifier(x.acces, y.id, { role: 'EMPLOYE' }),
        modifier(y.acces, x.id, { role: 'EMPLOYE' }),
      ]);

      // Une seule passe ; l'autre est refusée (droits changés, dernier administrateur, ou déjà déconnecté).
      expect(reponses.filter((r) => r.status === 200)).toHaveLength(1);
      for (const refus of reponses.filter((r) => r.status !== 200)) {
        expect([401, 403, 409]).toContain(refus.status);
      }
      expect(
        await proprietaire.utilisateur.count({
          where: {
            entrepriseId: entreprise,
            role: 'ADMINISTRATEUR',
            actif: true,
          },
        }),
      ).toBe(1);
    }
  });

  it('des droits changés depuis la connexion ne servent plus (403)', async () => {
    const ancienAdmin = await nouvellePersonne(entrepriseA, 'ADMINISTRATEUR');
    const jeton = await jetonSigne(
      ancienAdmin.id,
      entrepriseA,
      'ADMINISTRATEUR',
    );
    // Rétrogradé en base, mais son jeton dit encore « administrateur ».
    await proprietaire.utilisateur.update({
      where: { id: ancienAdmin.id },
      data: { role: 'EMPLOYE' },
    });
    const cible = await nouvellePersonne(entrepriseA, 'EMPLOYE');

    const res = await modifier(jeton, cible.id, {
      role: 'GESTIONNAIRE',
    }).expect(403);
    expect(res.body.code).toBe('PERMISSION_REFUSEE');
  });

  it('une autre entreprise ne voit ni ne modifie l’équipe (404)', async () => {
    const personne = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    const adminB = await nouvellePersonne(entrepriseB, 'ADMINISTRATEUR');
    const jetonB = await jetonSigne(adminB.id, entrepriseB, 'ADMINISTRATEUR');

    const chezB = await lister(jetonB).expect(200);
    expect(chezB.body).not.toContainEqual(
      expect.objectContaining({ id: personne.id }),
    );
    await modifier(jetonB, personne.id, { actif: false }).expect(404);
    expect(
      await proprietaire.utilisateur.findUniqueOrThrow({
        where: { id: personne.id },
      }),
    ).toMatchObject({ actif: true });
  });

  it.each([
    ['un rôle à null', { role: null }],
    ['un rôle inconnu', { role: 'CHEF' }],
    ['un statut qui n’est pas un booléen', { actif: 'non' }],
    ['un champ non prévu (le courriel)', { courriel: 'autre@exemple.ca' }],
  ])('refuse %s (400)', async (_, corps) => {
    const { id } = await nouvellePersonne(entrepriseA, 'EMPLOYE');
    const res = await modifier(adminA.acces, id, corps).expect(400);
    expect(res.body.code).toBe('DONNEES_INVALIDES');
  });
});
