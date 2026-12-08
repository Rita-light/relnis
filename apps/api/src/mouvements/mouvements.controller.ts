import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { AnnulationsService } from './annulations.service.js';
import { AnnulerMouvementDto } from './dto/annuler-mouvement.dto.js';
import { CreerMouvementDto } from './dto/creer-mouvement.dto.js';
import { ListerMouvementsDto } from './dto/lister-mouvements.dto.js';
import { cleExigee } from './idempotence.js';
import { LectureMouvementsService } from './lecture-mouvements.service.js';
import { MouvementsService } from './mouvements.service.js';

/** Routes /api/v1/mouvements : entrées, sorties, ajustements, stock initial, annulations. */
@ApiTags('Mouvements')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('mouvements')
export class MouvementsController {
  constructor(
    private readonly mouvements: MouvementsService,
    private readonly lecture: LectureMouvementsService,
    private readonly annulations: AnnulationsService,
  ) {}

  @Get()
  @Permission('stock.voir')
  @ApiOkResponse({
    description:
      '{ mouvements, total, page, parPage } : du plus récent au plus ancien',
  })
  lister(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Query() filtres: ListerMouvementsDto,
  ) {
    return this.lecture.lister(utilisateur, filtres);
  }

  @Get(':id')
  @Permission('stock.voir')
  @ApiOkResponse({
    description: 'Un mouvement (coûts seulement avec couts.voir)',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  lire(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lecture.lire(utilisateur, id);
  }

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
    return this.mouvements.creer(utilisateur, cleExigee(cle), dto, provenance);
  }

  @Post(':id/annuler')
  @Permission('mouvements.annuler')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Un UUID par demande : renvoyé tel quel, il n’annule rien de plus',
  })
  @ApiCreatedResponse({
    description:
      '{ original, inverse } : le mouvement annulé (avec son annulation) et son inverse',
  })
  @ApiBadRequestResponse({
    description:
      'DONNEES_INVALIDES (motif obligatoire), CLE_REQUISE ; un article ou un emplacement archivé ne bloque pas une annulation',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({
    description:
      'ANNULATION_IMPOSSIBLE (details.raison), STOCK_INSUFFISANT, CLE_DEJA_UTILISEE',
  })
  annuler(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Headers('idempotency-key') cle: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerMouvementDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.annulations.annuler(
      utilisateur,
      cleExigee(cle),
      id,
      dto,
      provenance,
    );
  }
}
