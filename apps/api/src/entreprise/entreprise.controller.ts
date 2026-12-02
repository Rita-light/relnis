import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { ModifierEntrepriseDto } from './dto/modifier-entreprise.dto.js';
import { EntrepriseService } from './entreprise.service.js';

/** Routes /api/v1/entreprise : les paramètres de l'entreprise de la personne connectée. */
@ApiTags('Entreprise')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('entreprise')
export class EntrepriseController {
  constructor(private readonly entreprise: EntrepriseService) {}

  // Lecture ouverte à toute personne connectée : un employé doit voir, par exemple, le seuil d'approbation.
  @Get()
  @ApiOkResponse({ description: "Paramètres de l'entreprise" })
  lire(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.entreprise.lire(utilisateur);
  }

  @Patch()
  @Permission('entreprise.parametrer')
  @ApiOkResponse({
    description: 'Paramètres modifiés (même réponse que GET /entreprise)',
  })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: ModifierEntrepriseDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.entreprise.modifier(utilisateur, dto, provenance);
  }
}
