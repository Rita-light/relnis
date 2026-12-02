import { createHash, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { VERSION_CONDITIONS } from '../src/auth/conditions.js';
import { cleEnvoiInvitation } from '../src/auth/invitations.service.js';
import { configurerApp } from '../src/configurer-app.js';
import { PrismaClient, Role } from '../src/generated/prisma/client.js';
import { RedisService } from '../src/redis/redis.service.js';

// Beaucoup de requêtes sur les mêmes routes : sans cet en-tête (tests seulement), la limite de débit répondrait 429.
const SANS_LIMITE = { 'x-test-sans-limite': '1' };
const MOT_DE_PASSE = 'une phrase vraiment solide pour 2027';
// Le service de courriels réessaie une erreur passagère (3 fois) ; une erreur définitive échoue tout de suite.
const ECHEC_DEFINITIF = Object.assign(new Error('Adresse refusée'), {
  permanent: true,
});

/** Boîte de courriels de test qui peut retenir un envoi : pour observer ce qui se passe pendant. */
class BoiteRetenue extends InMemoryMailTransport {
  enAttente = 0;
  #porte: Promise<void> | null = null;
  #ouvrir = () => {};

  retenir() {
    this.#porte = new Promise((ouvrir) => {
      this.#ouvrir = ouvrir;
    });
  }
  liberer() {
    this.#porte = null;
    this.#ouvrir();
  }
  override async send(message: Parameters<InMemoryMailTransport['send']>[0]) {
    if (this.#porte) {
      this.enAttente++;
      await this.#porte;
      this.enAttente--;
    }
    return super.send(message);
  }
}

// Invitations : vraie API, vrais gardes, vraie base (RLS, contraintes, journal), courriels en mémoire.
describe('Invitations (e2e)', () => {
  let app: INestApplication<App>;
  let proprietaire: PrismaClient; // prépare et nettoie (échappe au RLS en local et en CI)
  let redis: RedisService;
  const boite = new BoiteRetenue();
  const entreprises = { a: '', b: '' };
  const acces = { adminA: '', gestionnaireA: '', employeA: '', adminB: '' };
  const courriels = { adminB: '', employeA: '' };

  const serveur = () => request(app.getHttpServer());
  const appeler = (
    methode: 'get' | 'post',
    chemin: string,
    jeton?: string,
    corps?: object,
  ) => {
    const requete = serveur()[methode](`/api/v1/${chemin}`).set(SANS_LIMITE);
    if (jeton) requete.set('Cookie', `relnis_acces=${jeton}`);
    return corps ? requete.send(corps) : requete;
  };
  /** Une adresse jamais utilisée (écrite avec des majuscules : l'API la range en minuscules). */
  const nouvelleAdresse = () => `Invitee-${randomUUID()}@Exemple.ca`;
  const inviter = (courriel: string, role = 'EMPLOYE', jeton = acces.adminA) =>
    appeler('post', 'invitations', jeton, { courriel, role });
  /** Le jeton du dernier lien reçu à cette adresse. */
  const jetonRecu = (courriel: string) =>
    boite
      .assertSent({ to: courriel.toLowerCase() })
      .link('/invitation')
      .searchParams.get('jeton') ?? '';
  const apercu = (jeton: string) =>
    appeler('post', 'auth/apercu-invitation', undefined, { jeton });
  const accepter = (jeton: string, corps: object = {}, cookie?: string) => {
    const requete = appeler('post', 'auth/accepter-invitation', undefined, {
      jeton,
      prenom: 'Luc',
      nom: 'Gagnon',
      motDePasse: MOT_DE_PASSE,
      accepteConditions: true,
      ...corps,
    });
    return cookie ? requete.set('Cookie', cookie) : requete;
  };
  /** La valeur d'un cookie posé par une réponse. */
  const valeurCookie = (
    res: { headers: Record<string, string | string[] | undefined> },
    nom: string,
  ) =>
    ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${nom}=`))
      ?.split(';')[0]
      .slice(nom.length + 1);
  const journalDe = (ligneId: string) =>
    proprietaire.journalAudit.findMany({
      where: { ligneId },
      orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
      select: { action: true, valeurAvant: true, valeurApres: true },
    });

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport)
      .useValue(boite)
      .compile();
    app = module.createNestApplication();
    configurerApp(app);
    await app.init();
    redis = app.get(RedisService);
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
      const { id, courriel } = await proprietaire.utilisateur.create({
        data: {
          entrepriseId,
          prenom: 'Test',
          nom: role,
          courriel: `invitations-${randomUUID()}@exemple.ca`,
          motDePasseHache: 'sans-objet',
          role,
        },
      });
      const jeton = await jwt.signAsync({
        sub: id,
        ent: entrepriseId,
        role,
        sid: randomUUID(),
      });
      return { jeton, courriel };
    };
    entreprises.a = (
      await proprietaire.entreprise.create({ data: { nom: 'Invitations A' } })
    ).id;
    // B en anglais : un compte créé par invitation prend la langue de son entreprise.
    entreprises.b = (
      await proprietaire.entreprise.create({
        data: { nom: 'Invitations B', langue: 'en' },
      })
    ).id;
    acces.adminA = (await personne(entreprises.a, 'ADMINISTRATEUR')).jeton;
    acces.gestionnaireA = (await personne(entreprises.a, 'GESTIONNAIRE')).jeton;
    const employe = await personne(entreprises.a, 'EMPLOYE');
    acces.employeA = employe.jeton;
    courriels.employeA = employe.courriel;
    const adminB = await personne(entreprises.b, 'ADMINISTRATEUR');
    acces.adminB = adminB.jeton;
    courriels.adminB = adminB.courriel;
  });

  afterEach(() => {
    boite.liberer();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    const lesDeux = { in: [entreprises.a, entreprises.b] };
    // Le journal refuse toute suppression : un superutilisateur (local, CI) suspend ses triggers
    // le temps d'une transaction. Aucun rôle de l'API ne le peut.
    await proprietaire.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await tx.journalAudit.deleteMany({ where: { entrepriseId: lesDeux } });
    });
    await proprietaire.session.deleteMany({
      where: { utilisateur: { entrepriseId: lesDeux } },
    });
    await proprietaire.invitation.deleteMany({
      where: { entrepriseId: lesDeux },
    });
    await proprietaire.utilisateur.deleteMany({
      where: { entrepriseId: lesDeux },
    });
    await proprietaire.entreprise.deleteMany({ where: { id: lesDeux } });
    await proprietaire.$disconnect();
    await app.close();
  });

  describe('inviter', () => {
    it('l’administrateur invite : courriel avec le lien, invitation en attente, journal', async () => {
      const adresse = nouvelleAdresse();
      const res = await inviter(`  ${adresse} `, 'GESTIONNAIRE').expect(201);

      expect(res.body).toMatchObject({
        courriel: adresse.toLowerCase(),
        role: 'GESTIONNAIRE',
        statut: 'EN_ATTENTE',
        invitePar: { prenom: 'Test', nom: 'ADMINISTRATEUR' },
      });
      const troisJours = 3 * 86_400_000;
      expect(
        Math.abs(Date.parse(res.body.expireLe) - Date.now() - troisJours),
      ).toBeLessThan(60_000);

      const courriel = boite.assertSent({ to: adresse.toLowerCase() });
      expect(courriel.subject).toBe(
        'Invitation à rejoindre Invitations A sur Relnis',
      );
      expect(courriel.text).toContain('le rôle Gestionnaire');
      expect(courriel.text).toContain('valable 3 jours');
      // Seul le haché du jeton est en base.
      const enBase = await proprietaire.invitation.findUniqueOrThrow({
        where: { id: res.body.id },
      });
      expect(enBase.jetonHache).toBe(
        createHash('sha256').update(jetonRecu(adresse)).digest('hex'),
      );

      const liste = await appeler('get', 'invitations', acces.adminA).expect(
        200,
      );
      expect(liste.body).toContainEqual(res.body);
      expect(await journalDe(res.body.id)).toEqual([
        {
          action: 'invitation.envoyee',
          valeurAvant: null,
          valeurApres: {
            courriel: adresse.toLowerCase(),
            role: 'GESTIONNAIRE',
            renvoi: false,
          },
        },
      ]);
    });

    it('seul l’administrateur gère les invitations (403)', async () => {
      for (const jeton of [acces.employeA, acces.gestionnaireA]) {
        for (const reponse of [
          appeler('get', 'invitations', jeton),
          inviter(nouvelleAdresse(), 'EMPLOYE', jeton),
        ]) {
          expect((await reponse.expect(403)).body.code).toBe(
            'PERMISSION_REFUSEE',
          );
        }
      }
    });

    it('refuse un courriel qui a déjà un compte, ici ou dans une autre entreprise (409)', async () => {
      for (const courriel of [courriels.employeA, courriels.adminB]) {
        const res = await inviter(courriel.toUpperCase()).expect(409);
        expect(res.body.code).toBe('COURRIEL_DEJA_UTILISE');
      }
    });

    it('réinviter : même invitation, nouveau lien ; l’ancien ne fonctionne plus', async () => {
      const adresse = nouvelleAdresse();
      const premiere = await inviter(adresse).expect(201);
      const ancien = jetonRecu(adresse);

      const seconde = await inviter(adresse, 'COMPTABLE').expect(201);
      const nouveau = jetonRecu(adresse);

      expect(seconde.body).toMatchObject({
        id: premiere.body.id,
        role: 'COMPTABLE',
      });
      expect(nouveau).not.toBe(ancien);
      expect((await apercu(ancien).expect(400)).body.code).toBe(
        'JETON_INVALIDE',
      );
      await apercu(nouveau).expect(200);
      const journal = await journalDe(premiere.body.id);
      expect(journal.at(-1)?.valeurApres).toMatchObject({ renvoi: true });
    });

    it('si le courriel ne part pas, rien ne change : l’ancien lien reste valable (503)', async () => {
      const adresse = nouvelleAdresse();
      await inviter(adresse).expect(201);
      const ancien = jetonRecu(adresse);

      boite.failNext(ECHEC_DEFINITIF);
      const res = await inviter(adresse).expect(503);
      expect(res.body.code).toBe('COURRIEL_NON_ENVOYE');
      await apercu(ancien).expect(200);

      // Une première invitation qui ne part pas n'est pas enregistrée.
      const autre = nouvelleAdresse();
      boite.failNext(ECHEC_DEFINITIF);
      await inviter(autre).expect(503);
      const liste = await appeler('get', 'invitations', acces.adminA).expect(
        200,
      );
      expect(liste.body).not.toContainEqual(
        expect.objectContaining({ courriel: autre.toLowerCase() }),
      );
    });

    it('un seul envoi à la fois pour une adresse : le second attend son tour (409)', async () => {
      const adresse = nouvelleAdresse();
      boite.retenir(); // le premier envoi reste bloqué au moment de partir
      const premier = inviter(adresse).then((res) => res);
      await vi.waitFor(() => expect(boite.enAttente).toBe(1));

      const second = await inviter(adresse).expect(409);
      expect(second.body.code).toBe('ENVOI_EN_COURS');

      boite.liberer();
      expect((await premier).status).toBe(201);
      await inviter(adresse).expect(201); // envoi terminé : on peut renvoyer
    });

    it('un verrou repris par un autre envoi (le nôtre avait expiré) n’est pas retiré', async () => {
      const adresse = nouvelleAdresse();
      const cle = cleEnvoiInvitation(entreprises.a, adresse.toLowerCase());
      boite.retenir();
      const envoi = inviter(adresse).then((res) => res);
      await vi.waitFor(() => expect(boite.enAttente).toBe(1));
      // Comme si notre verrou avait expiré pendant l'envoi, puis été pris par un autre.
      await redis.set(cle, 'un-autre-envoi');
      boite.liberer();

      expect((await envoi).status).toBe(201);
      expect(await redis.get(cle)).toBe('un-autre-envoi');
      await redis.del(cle);
    });

    it('si le verrou ne peut pas être retiré (Redis), l’invitation reste une réussite', async () => {
      vi.spyOn(redis, 'eval').mockRejectedValueOnce(
        new Error('Redis en panne'),
      );
      const adresse = nouvelleAdresse();

      await inviter(adresse).expect(201);
      await apercu(jetonRecu(adresse)).expect(200);
      await redis.del(cleEnvoiInvitation(entreprises.a, adresse.toLowerCase()));
    });
  });

  describe('annuler', () => {
    it('annulée pendant un renvoi : l’annulation l’emporte, le renvoi n’enregistre rien (409)', async () => {
      const adresse = nouvelleAdresse();
      const { body } = await inviter(adresse).expect(201);
      boite.retenir(); // le renvoi reste bloqué au moment d'envoyer
      const renvoi = inviter(adresse).then((res) => res);
      await vi.waitFor(() => expect(boite.enAttente).toBe(1));

      await appeler(
        'post',
        `invitations/${body.id}/annuler`,
        acces.adminA,
      ).expect(204);
      boite.liberer();

      const res = await renvoi;
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INVITATION_MODIFIEE');
      // Le lien du courriel parti pendant l'annulation ne fonctionne pas.
      expect((await apercu(jetonRecu(adresse)).expect(400)).body.code).toBe(
        'JETON_INVALIDE',
      );
      const liste = await appeler('get', 'invitations', acces.adminA).expect(
        200,
      );
      expect(liste.body).not.toContainEqual(
        expect.objectContaining({ id: body.id }),
      );
    });

    it('le lien ne fonctionne plus, l’invitation sort de la liste ; annuler deux fois ne change rien', async () => {
      const adresse = nouvelleAdresse();
      const { body } = await inviter(adresse).expect(201);

      await appeler(
        'post',
        `invitations/${body.id}/annuler`,
        acces.adminA,
      ).expect(204);
      await appeler(
        'post',
        `invitations/${body.id}/annuler`,
        acces.adminA,
      ).expect(204);

      expect((await apercu(jetonRecu(adresse)).expect(400)).body.code).toBe(
        'JETON_INVALIDE',
      );
      const liste = await appeler('get', 'invitations', acces.adminA).expect(
        200,
      );
      expect(liste.body).not.toContainEqual(
        expect.objectContaining({ id: body.id }),
      );
      expect((await journalDe(body.id)).map((l) => l.action)).toEqual([
        'invitation.envoyee',
        'invitation.annulee',
      ]);
    });

    it('une invitation acceptée ne s’annule pas (409)', async () => {
      const adresse = nouvelleAdresse();
      const { body } = await inviter(adresse).expect(201);
      await accepter(jetonRecu(adresse)).expect(200);

      const res = await appeler(
        'post',
        `invitations/${body.id}/annuler`,
        acces.adminA,
      ).expect(409);
      expect(res.body.code).toBe('INVITATION_ACCEPTEE');
    });

    it('une autre entreprise ne voit ni n’annule les invitations (404)', async () => {
      const { body } = await inviter(nouvelleAdresse()).expect(201);

      const chezB = await appeler('get', 'invitations', acces.adminB).expect(
        200,
      );
      expect(chezB.body).not.toContainEqual(
        expect.objectContaining({ id: body.id }),
      );
      await appeler(
        'post',
        `invitations/${body.id}/annuler`,
        acces.adminB,
      ).expect(404);
    });
  });

  describe('accepter', () => {
    it('l’aperçu montre l’entreprise, qui invite, le courriel et le rôle ; un lien expiré est refusé', async () => {
      const adresse = nouvelleAdresse();
      const { body } = await inviter(adresse, 'GESTIONNAIRE').expect(201);
      const jeton = jetonRecu(adresse);

      const res = await apercu(jeton).expect(200);
      expect(res.body).toMatchObject({
        courriel: adresse.toLowerCase(),
        role: 'GESTIONNAIRE',
        entreprise: { nom: 'Invitations A' },
        invitePar: { prenom: 'Test', nom: 'ADMINISTRATEUR' },
      });

      await proprietaire.invitation.update({
        where: { id: body.id },
        data: { expireLe: new Date(Date.now() - 1000) },
      });
      expect((await apercu(jeton).expect(400)).body.code).toBe('JETON_EXPIRE');
      expect((await accepter(jeton).expect(400)).body.code).toBe(
        'JETON_EXPIRE',
      );
    });

    it('crée le compte et le connecte : rôle et langue de l’entreprise, courriel vérifié, consentement gardé', async () => {
      const adresse = nouvelleAdresse();
      const { body } = await inviter(
        adresse,
        'GESTIONNAIRE',
        acces.adminB,
      ).expect(201);
      const jeton = jetonRecu(adresse);

      const res = await accepter(jeton).expect(200);
      const cookieAcces = valeurCookie(res, 'relnis_acces');
      expect(valeurCookie(res, 'relnis_renouvellement')).toBeTruthy();

      // Connecté tout de suite, dans l'entreprise qui l'a invité.
      const moi = await appeler('get', 'auth/moi', cookieAcces).expect(200);
      expect(moi.body).toMatchObject({
        prenom: 'Luc',
        nom: 'Gagnon',
        courriel: adresse.toLowerCase(),
        role: 'GESTIONNAIRE',
        langue: 'en',
        entreprise: { id: entreprises.b },
      });
      const compte = await proprietaire.utilisateur.findUniqueOrThrow({
        where: { courriel: adresse.toLowerCase() },
      });
      expect(compte.courrielVerifie).toBe(true);
      expect(compte.versionConditions).toBe(VERSION_CONDITIONS);
      expect(compte.conditionsAccepteesLe).not.toBeNull();
      expect((await journalDe(body.id)).map((l) => l.action)).toEqual([
        'invitation.envoyee',
        'invitation.acceptee',
      ]);

      // Le lien ne sert qu'une fois ; l'invitation sort de la liste.
      expect((await accepter(jeton).expect(400)).body.code).toBe(
        'JETON_INVALIDE',
      );
      const liste = await appeler('get', 'invitations', acces.adminB).expect(
        200,
      );
      expect(liste.body).not.toContainEqual(
        expect.objectContaining({ id: body.id }),
      );
    });

    it.each([
      [
        'conditions non acceptées',
        { accepteConditions: false },
        'DONNEES_INVALIDES',
      ],
      [
        'mot de passe facile à deviner',
        { motDePasse: 'motdepasse12' },
        'MOT_DE_PASSE_TROP_FAIBLE',
      ],
      ['se donner un rôle', { role: 'ADMINISTRATEUR' }, 'DONNEES_INVALIDES'],
    ])('refuse : %s ; rien n’est créé (400)', async (_, corps, code) => {
      const adresse = nouvelleAdresse();
      await inviter(adresse).expect(201);
      const jeton = jetonRecu(adresse);

      const res = await accepter(jeton, corps).expect(400);
      expect(res.body.code).toBe(code);
      await apercu(jeton).expect(200); // toujours en attente
    });

    // Quelqu'un est connecté dans ce navigateur : le cookie envoyé avec la seconde acceptation.
    it.each([
      [
        'le cookie de renouvellement',
        (res: request.Response) =>
          `relnis_renouvellement=${valeurCookie(res, 'relnis_renouvellement')}`,
      ],
      [
        'le cookie d’accès seul',
        (res: request.Response) =>
          `relnis_acces=${valeurCookie(res, 'relnis_acces')}`,
      ],
      [
        'l’ancien jeton de renouvellement, juste remplacé (deux onglets)',
        async (res: request.Response) => {
          const ancien = valeurCookie(res, 'relnis_renouvellement');
          await serveur()
            .post('/api/v1/auth/renouveler')
            .set(SANS_LIMITE)
            .set('Cookie', `relnis_renouvellement=${ancien}`)
            .expect(200);
          return `relnis_renouvellement=${ancien}`;
        },
      ],
    ])('déjà connecté (%s) : refusé (409)', async (_, cookieDe) => {
      const premiere = nouvelleAdresse();
      await inviter(premiere).expect(201);
      const connecte = await accepter(jetonRecu(premiere)).expect(200);
      const cookie = await cookieDe(connecte);

      const seconde = nouvelleAdresse();
      await inviter(seconde).expect(201);
      const res = await accepter(jetonRecu(seconde), {}, cookie).expect(409);
      expect(res.body.code).toBe('DEJA_CONNECTE');
    });

    it('deux entreprises invitent la même adresse, acceptées en même temps : un seul compte, l’autre reçoit 409', async () => {
      const adresse = nouvelleAdresse();
      await inviter(adresse, 'EMPLOYE', acces.adminA).expect(201);
      const jetonA = jetonRecu(adresse);
      await inviter(adresse, 'EMPLOYE', acces.adminB).expect(201);
      const jetonB = jetonRecu(adresse);

      const reponses = await Promise.all([accepter(jetonA), accepter(jetonB)]);

      expect(reponses.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(reponses.find((r) => r.status === 409)?.body.code).toBe(
        'COURRIEL_DEJA_UTILISE',
      );
    });

    it('deux acceptations simultanées du même lien : une seule crée le compte', async () => {
      const adresse = nouvelleAdresse();
      await inviter(adresse).expect(201);
      const jeton = jetonRecu(adresse);

      const reponses = await Promise.all([
        accepter(jeton, { prenom: 'Un' }),
        accepter(jeton, { prenom: 'Deux' }),
      ]);

      expect(reponses.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([
        200, 400,
      ]);
      expect(
        await proprietaire.utilisateur.count({
          where: { courriel: adresse.toLowerCase() },
        }),
      ).toBe(1);
    });
  });
});
