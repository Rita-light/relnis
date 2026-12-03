import { Body, Controller, Headers, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { CreerMouvementDto } from './dto/creer-mouvement.dto.js';
import { MouvementsService } from './mouvements.service.js';

/** Routes /api/v1/mouvements : entrées, sorties, ajustements, stock initial. */
@ApiTags('Mouvements')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('mouvements')
export class MouvementsController {
  constructor(private readonly mouvements: MouvementsService) {}

  // Ajustement : mouvements.ajuster en plus ; stock initial : articles.gerer (vérifiés par le service).
  @Post()
  @Permission('mouvements.creer')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Un UUID par saisie : renvoyé tel quel, il ne crée rien de plus',
  })
  @ApiCreatedResponse({
    description: 'Mouvement validé (coûts seulement avec couts.voir)',
  })
  @ApiBadRequestResponse({
    description:
      'DONNEES_INVALIDES, CLE_REQUISE, ARTICLE_INVALIDE, EMPLACEMENT_INVALIDE, UNITE_INVALIDE, CONVERSION_INEXACTE, MOTIF_REQUIS, MOTIF_INVALIDE, COUT_REQUIS, COUT_NON_PERMIS',
  })
  @ApiConflictResponse({
    description:
      'STOCK_INSUFFISANT, STOCK_INITIAL_IMPOSSIBLE, CLE_DEJA_UTILISEE',
  })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Headers('idempotency-key') cle: string | undefined,
    @Body() dto: CreerMouvementDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    if (!cle || !isUUID(cle)) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'CLE_REQUISE',
        'En-tête Idempotency-Key manquant ou mal formé',
      );
    }
    return this.mouvements.creer(
      utilisateur,
      cle.toLowerCase(),
      dto,
      provenance,
    );
  }
}
