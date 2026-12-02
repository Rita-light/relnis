import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { ModifierUtilisateurDto } from './dto/modifier-utilisateur.dto.js';
import { UtilisateursService } from './utilisateurs.service.js';

/** Routes /api/v1/utilisateurs : l'administrateur voit l'équipe, change les rôles, désactive. */
@ApiTags('Utilisateurs')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('utilisateurs')
export class UtilisateursController {
  constructor(private readonly utilisateurs: UtilisateursService) {}

  @Get()
  @Permission('utilisateurs.gerer')
  @ApiOkResponse({
    description: 'Toutes les personnes, désactivées comprises, par nom',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.utilisateurs.lister(utilisateur);
  }

  @Patch(':id')
  @Permission('utilisateurs.gerer')
  @ApiOkResponse({
    description: 'Rôle ou statut changé ; ses sessions sont fermées',
  })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiForbiddenResponse({
    description: 'PERMISSION_REFUSEE (y compris : vos droits ont changé)',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({
    description: 'PROPRE_COMPTE ou DERNIER_ADMINISTRATEUR',
  })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierUtilisateurDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.utilisateurs.modifier(utilisateur, id, dto, provenance);
  }
}
