import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { MOT_DE_PASSE_MAX, MOT_DE_PASSE_MIN } from './inscription.dto.js';

/** Changer son mot de passe en étant connecté : l'actuel (preuve), puis le nouveau. */
export class ChangerMotDePasseDto {
  @ApiProperty({ example: 'mon-mot-de-passe-actuel' })
  @IsString()
  @MaxLength(MOT_DE_PASSE_MAX) // pas de minimum : un ancien mot de passe peut être plus court
  motDePasseActuel: string;

  @ApiProperty({
    example: 'un-nouveau-mot-de-passe',
    minLength: MOT_DE_PASSE_MIN,
    maxLength: MOT_DE_PASSE_MAX,
  })
  @IsString()
  @MinLength(MOT_DE_PASSE_MIN)
  @MaxLength(MOT_DE_PASSE_MAX)
  nouveauMotDePasse: string;
}
