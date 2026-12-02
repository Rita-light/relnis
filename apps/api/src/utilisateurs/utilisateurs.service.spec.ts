import { Role } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';
import { UtilisateursService } from './utilisateurs.service.js';

const AUTEUR = {
  id: 'auteur',
  entrepriseId: 'e1',
  role: Role.ADMINISTRATEUR,
  sessionId: 's1',
};
const CIBLE = {
  id: 'cible',
  prenom: 'Ève',
  nom: 'Roy',
  courriel: 'eve@exemple.ca',
  role: Role.ADMINISTRATEUR,
  actif: true,
  derniereConnexion: null,
  creeLe: new Date(),
};

/**
 * Transaction simulée où la cible est le seul administrateur actif (aucun autre compté). Par l'API,
 * ce cas n'arrive plus : seul un administrateur actif modifie l'équipe, et jamais lui-même. On teste
 * ici le filet de sécurité lui-même, gardé au cas où les règles évolueraient (phase 5).
 */
const simulerTransaction = () => ({
  $executeRaw: vi.fn(), // verrou de l'entreprise
  utilisateur: {
    findUnique: vi.fn(({ where }: { where: { id: string } }) =>
      Promise.resolve(
        where.id === CIBLE.id ? CIBLE : { role: AUTEUR.role, actif: true },
      ),
    ),
    count: vi.fn().mockResolvedValue(0),
    update: vi.fn(),
  },
});

describe('UtilisateursService : dernier administrateur', () => {
  it.each([
    ['le rétrograder', { role: Role.GESTIONNAIRE }],
    ['le désactiver', { actif: false }],
  ])(
    'refuse de %s s’il est le seul administrateur actif (409), sans rien écrire',
    async (_, modification) => {
      const tx = simulerTransaction();
      const prisma = {
        avecEntreprise: (
          _entreprise: string,
          travail: (t: typeof tx) => unknown,
        ) => travail(tx),
      } as unknown as PrismaService;
      const service = new UtilisateursService(prisma, {} as RedisService);

      await expect(
        service.modifier(AUTEUR, CIBLE.id, modification, {}),
      ).rejects.toMatchObject({ code: 'DERNIER_ADMINISTRATEUR' });
      expect(tx.utilisateur.update).not.toHaveBeenCalled();
    },
  );
});
