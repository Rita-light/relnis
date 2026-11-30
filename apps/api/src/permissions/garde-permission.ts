import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { ErreurApi } from '../commun/erreur-api.js';
import { type Action, peut } from './grille.js';
import { PermissionsService } from './permissions.service.js';

const CLE_PERMISSION = 'permission';

/**
 * Exige une action de la grille. Garde posé sur la route : Nest l'exécute après le garde
 * global de connexion, qui a déjà identifié la personne.
 */
export const Permission = (action: Action) =>
  applyDecorators(
    SetMetadata(CLE_PERMISSION, action),
    UseGuards(GardePermission),
    ApiForbiddenResponse({ description: `PERMISSION_REFUSEE (${action})` }),
  );

/** Vérifie la grille (verrou, sinon écart de l'entreprise, sinon défaut) pour la personne connectée. */
@Injectable()
export class GardePermission implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
  ) {}

  async canActivate(contexte: ExecutionContext) {
    const action = this.reflector.getAllAndOverride<string | undefined>(
      CLE_PERMISSION,
      [contexte.getHandler(), contexte.getClass()],
    );
    const utilisateur = contexte
      .switchToHttp()
      .getRequest<Request>().utilisateur;
    // Route @Publique() avec @Permission : contradictoire, on refuse.
    if (!utilisateur) {
      throw new ErreurApi(
        HttpStatus.UNAUTHORIZED,
        'NON_AUTHENTIFIE',
        'Connexion requise',
      );
    }

    // Action absente ou inconnue : peut() refuse (fermé par défaut).
    const ecarts = await this.permissions.ecarts(utilisateur);
    if (!peut(utilisateur.role, action ?? '', ecarts)) {
      throw new ErreurApi(
        HttpStatus.FORBIDDEN,
        'PERMISSION_REFUSEE',
        'Votre rôle ne permet pas cette action. Demandez à un administrateur si vous en avez besoin.',
        { action },
      );
    }
    return true;
  }
}
