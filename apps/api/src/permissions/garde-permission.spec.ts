import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErreurApi } from '../commun/erreur-api.js';
import type { UtilisateurConnecte } from '../auth/session.js';
import { GardePermission } from './garde-permission.js';
import type { Ecart } from './grille.js';
import type { PermissionsService } from './permissions.service.js';

const employe: UtilisateurConnecte = {
  id: 'u1',
  entrepriseId: 'e1',
  role: 'EMPLOYE',
  sessionId: 's1',
};

// Contexte d'une requête déjà passée par le garde de connexion (ou non : utilisateur absent).
const simulerContexte = (utilisateur?: UtilisateurConnecte) =>
  ({
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ utilisateur }) }),
  }) as unknown as ExecutionContext;

// action : celle exigée par @Permission(…) ; ecarts : ceux de l'entreprise en base.
const creerGarde = (action: string | undefined, ecarts: Ecart[] = []) => {
  const reflector = {
    getAllAndOverride: () => action,
  } as unknown as Reflector;
  const lireEcarts = vi.fn(async () => ecarts);
  const permissions = { ecarts: lireEcarts } as unknown as PermissionsService;
  return { garde: new GardePermission(reflector, permissions), lireEcarts };
};

// L'erreur levée par le garde (échoue si le garde laisse passer).
const erreurDe = async (promesse: Promise<unknown>): Promise<ErreurApi> => {
  try {
    await promesse;
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(ErreurApi);
    return erreur as ErreurApi;
  }
  throw new Error('Le garde aurait dû refuser');
};

describe('GardePermission', () => {
  it('laisse passer une action permise par la grille', async () => {
    const { garde } = creerGarde('stock.voir');
    await expect(garde.canActivate(simulerContexte(employe))).resolves.toBe(
      true,
    );
  });

  it('refuse une action non permise : 403 PERMISSION_REFUSEE, avec le nom de l’action', async () => {
    const { garde } = creerGarde('articles.gerer');
    const erreur = await erreurDe(garde.canActivate(simulerContexte(employe)));

    expect(erreur.getStatus()).toBe(403);
    expect(erreur.code).toBe('PERMISSION_REFUSEE');
    expect(erreur.details).toEqual({ action: 'articles.gerer' });
  });

  it("applique les écarts de l'entreprise de la personne connectée", async () => {
    const { garde, lireEcarts } = creerGarde('couts.voir', [
      { role: 'EMPLOYE', action: 'couts.voir', autorise: true },
    ]);
    await expect(garde.canActivate(simulerContexte(employe))).resolves.toBe(
      true,
    );
    expect(lireEcarts).toHaveBeenCalledWith(employe); // l'utilisateur du jeton
  });

  it('refuse sans personne connectée (route @Publique() avec @Permission)', async () => {
    const { garde } = creerGarde('stock.voir');
    const erreur = await erreurDe(garde.canActivate(simulerContexte()));

    expect(erreur.getStatus()).toBe(401);
    expect(erreur.code).toBe('NON_AUTHENTIFIE');
  });

  it('refuse si aucune action n’est déclarée (fermé par défaut)', async () => {
    const { garde } = creerGarde(undefined);
    const erreur = await erreurDe(garde.canActivate(simulerContexte(employe)));

    expect(erreur.getStatus()).toBe(403);
  });
});
