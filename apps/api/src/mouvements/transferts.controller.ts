import { Body, Controller, Headers, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { CreerTransfertDto } from './dto/creer-transfert.dto.js';
import { cleExigee } from './idempotence.js';
import { TransfertsService } from './transferts.service.js';

/** Route /api/v1/transferts : déplacer du stock d'un emplacement à un autre. */
@ApiTags('Mouvements')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('transferts')
export class TransfertsController {
  constructor(private readonly transferts: TransfertsService) {}

  @Post()
  @Permission('mouvements.creer')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Un UUID par saisie : renvoyé tel quel, il ne crée rien de plus',
  })
  @ApiCreatedResponse({
    description:
      '{ numeroTransfert, sortie, entree } : les deux mouvements (coûts seulement avec couts.voir)',
  })
  @ApiBadRequestResponse({
    description:
      'DONNEES_INVALIDES, CLE_REQUISE, TRANSFERT_MEME_EMPLACEMENT, ARTICLE_INVALIDE, EMPLACEMENT_INVALIDE (details.champ), UNITE_INVALIDE, CONVERSION_INEXACTE, QUANTITE_TROP_GRANDE',
  })
  @ApiConflictResponse({
    description:
      'STOCK_INSUFFISANT (details.disponible, toujours refusé), CLE_DEJA_UTILISEE',
  })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Headers('idempotency-key') cle: string | undefined,
    @Body() dto: CreerTransfertDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.transferts.creer(utilisateur, cleExigee(cle), dto, provenance);
  }
}
