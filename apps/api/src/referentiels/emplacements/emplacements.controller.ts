import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../../journal/journal.js';
import { Permission } from '../../permissions/garde-permission.js';
import {
  CreerEmplacementDto,
  ModifierEmplacementDto,
} from './emplacement.dto.js';
import { EmplacementsService } from './emplacements.service.js';

/** Routes /api/v1/emplacements : entrepôts, magasins, véhicules, chantiers. */
@ApiTags('Listes de base')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('emplacements')
export class EmplacementsController {
  constructor(private readonly emplacements: EmplacementsService) {}

  // Lecture ouverte à toute personne connectée : les formulaires (sortie, transfert…) en ont besoin.
  @Get()
  @ApiOkResponse({
    description: 'Tous, archivés compris, par ordre alphabétique',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.emplacements.lister(utilisateur);
  }

  @Post()
  @Permission('emplacements.gerer')
  @ApiCreatedResponse({ description: 'Emplacement créé' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: CreerEmplacementDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.emplacements.creer(utilisateur, dto, provenance);
  }

  @Patch(':id')
  @Permission('emplacements.gerer')
  @ApiOkResponse({ description: 'Emplacement modifié, archivé ou restauré' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierEmplacementDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.emplacements.modifier(utilisateur, id, dto, provenance);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('emplacements.gerer')
  @ApiNoContentResponse({ description: 'Supprimé (il n’avait jamais servi)' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'ELEMENT_UTILISE : archivez-le plutôt' })
  async supprimer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    await this.emplacements.supprimer(utilisateur, id, provenance);
  }
}
