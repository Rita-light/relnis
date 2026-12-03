import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { Permission } from '../permissions/garde-permission.js';
import { LectureMouvementsService } from './lecture-mouvements.service.js';

/** GET /api/v1/articles/:id/stock : le stock d'un article, calculé à partir des mouvements. */
@ApiTags('Mouvements')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('articles')
export class StockController {
  constructor(private readonly lecture: LectureMouvementsService) {}

  @Get(':id/stock')
  @Permission('stock.voir')
  @ApiOkResponse({
    description:
      'Par emplacement et au total ; coût et valeur seulement avec couts.voir',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  stock(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lecture.stock(utilisateur, id);
  }
}
