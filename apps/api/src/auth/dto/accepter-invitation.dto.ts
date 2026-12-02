import { ApiProperty, IntersectionType, PickType } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { InscriptionDto } from './inscription.dto.js';

/** Le jeton reçu dans le lien de l'invitation. */
export class JetonInvitationDto {
  @ApiProperty({ description: 'Le jeton du lien (après « jeton= »)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  jeton: string;
}

/**
 * Créer son compte depuis une invitation : mêmes règles qu'à l'inscription (nom, mot de passe,
 * conditions acceptées). Le courriel et le rôle viennent de l'invitation, pas de la personne.
 */
export class AccepterInvitationDto extends IntersectionType(
  JetonInvitationDto,
  PickType(InscriptionDto, [
    'prenom',
    'nom',
    'motDePasse',
    'accepteConditions',
  ] as const),
) {}
