import { Role } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';
import { UtilisateursService } from './utilisateurs.service.js';

// Un gestionnaire (son jeton et la base le disent), comme si une règle future lui donnait le droit de
// gérer l'équipe. Aujourd'hui, la grille le lui interdit : on appelle le service directement, sans la
// garde de la route, pour tester le filet de sécurité lui-même.
const AUTEUR = {
  id: 'auteur',
  entrepriseId: 'e1',
  role: Role.GESTIONNAIRE,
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
 * Transaction simulée, cohérente : la cible est le seul administrateur actif (l'auteur, gestionnaire,
 * n'est pas compté). Par l'API, ce cas n'arrive pas aujourd'hui ; le filet de sécurité est gardé au
 * cas où les règles évolueraient (phase 5).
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
