import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ErreurApi } from '../commun/erreur-api.js';
import { RedisService } from '../redis/redis.service.js';
import {
  ChargeJetonAcces,
  cleSessionRevoquee,
  COOKIE_ACCES,
  UtilisateurConnecte,
} from './session.js';

const CLE_PUBLIQUE = 'routePublique';

/** Route accessible sans être connecté (par défaut, toutes les routes sont protégées). */
export const Publique = () => SetMetadata(CLE_PUBLIQUE, true);

/** Injecte la personne connectée dans un paramètre de contrôleur. */
export const UtilisateurCourant = createParamDecorator(
  (_: unknown, contexte: ExecutionContext): UtilisateurConnecte =>
    contexte.switchToHttp().getRequest<Request>().utilisateur!,
);

/** Garde global : toute route exige le jeton d'accès, sauf @Publique() (sécurité par défaut). */
@Injectable()
export class GardeConnexion implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
  ) {}

  async canActivate(contexte: ExecutionContext) {
    const publique = this.reflector.getAllAndOverride<boolean>(CLE_PUBLIQUE, [
      contexte.getHandler(),
      contexte.getClass(),
    ]);
    if (publique) return true;

    const requete = contexte.switchToHttp().getRequest<Request>();
    const utilisateur = await lireAcces(
      this.jwt,
      this.redis,
      requete.cookies?.[COOKIE_ACCES],
    );
    if (!utilisateur) throw nonAuthentifie();
    requete.utilisateur = utilisateur;
    return true;
  }
}

/**
 * La personne d'un cookie d'accès valable (signature, expiration) dont la session n'est pas fermée ;
 * sinon null. Redis en panne : 503, on ne laisse rien passer sans savoir.
 * Utilisée par le garde, et par l'acceptation d'invitation (« déjà connecté ? »).
 */
export async function lireAcces(
  jwt: JwtService,
  redis: RedisService,
  jeton: unknown,
): Promise<UtilisateurConnecte | null> {
  if (typeof jeton !== 'string') return null;

  let charge: ChargeJetonAcces;
  try {
    charge = await jwt.verifyAsync<ChargeJetonAcces>(jeton); // signature + expiration
  } catch {
    return null;
  }

  // Session fermée : refusée tout de suite (lecture Redis, sans la base).
  let revoquee: number;
  try {
    revoquee = await redis.exists(cleSessionRevoquee(charge.sid));
  } catch {
    throw new ErreurApi(
      HttpStatus.SERVICE_UNAVAILABLE,
      'SERVICE_INDISPONIBLE',
      'Service momentanément indisponible, réessayez',
    );
  }
  if (revoquee) return null;

  return {
    id: charge.sub,
    entrepriseId: charge.ent,
    role: charge.role,
    sessionId: charge.sid,
  };
}

const nonAuthentifie = () =>
  new ErreurApi(
    HttpStatus.UNAUTHORIZED,
    'NON_AUTHENTIFIE',
    'Connexion requise',
  );
