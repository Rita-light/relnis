import { ErreurApi } from '../commun/erreur-api.js';
import { InvitationsService } from './invitations.service.js';

// La fenêtre de course qu'un e2e ne peut pas forcer : l'invitation est lue encore valable,
// puis l'autre acceptation se termine (compte créé, invitation acceptée) avant la lecture du compte.
const INVITATION = {
  id: 'inv-1',
  entrepriseId: 'e-1',
  courriel: 'leo@exemple.ca',
  role: 'EMPLOYE',
  expireLe: new Date(Date.now() + 86_400_000),
  accepteeLe: null,
  annuleeLe: null,
  entreprise: { nom: 'Plomberie Tremblay', langue: 'fr' },
  invitePar: { prenom: 'Marie', nom: 'Tremblay' },
};

const service = (relue: { accepteeLe: Date | null }) => {
  const systeme = {
    invitation: {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce(INVITATION) // première lecture : encore valable
        .mockResolvedValueOnce(relue), // relue, une fois le compte trouvé
    },
    utilisateur: { findUnique: vi.fn().mockResolvedValue({ id: 'u-9' }) },
  };
  const n = undefined as never;
  return new InvitationsService(n, systeme as never, n, n, n, n);
};

const codeDe = (promesse: Promise<unknown>) =>
  promesse.then(
    () => 'aucune erreur',
    (e: unknown) => (e instanceof ErreurApi ? e.code : String(e)),
  );

describe('InvitationsService : compte trouvé pendant la lecture du lien', () => {
  it('l’invitation vient d’être acceptée (même lien, en même temps) : lien déjà utilisé', async () => {
    expect(
      await codeDe(service({ accepteeLe: new Date() }).apercu('jeton')),
    ).toBe('JETON_INVALIDE');
  });

  it('pas acceptée : le compte vient d’ailleurs (inscription, autre entreprise)', async () => {
    expect(await codeDe(service({ accepteeLe: null }).apercu('jeton'))).toBe(
      'COURRIEL_DEJA_UTILISE',
    );
  });
});
