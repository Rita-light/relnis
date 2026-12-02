import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { sansEspacesAutour } from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';
import { Theme } from '../../generated/prisma/enums.js';

/** Langues de l'interface (comme apps/web/src/i18n/langues.ts). */
export const LANGUES = ['fr', 'en'] as const;

/** Ce que chacun peut changer dans son profil ; un champ absent reste tel quel, null est refusé. */
export class ModifierProfilDto {
  @ApiPropertyOptional({ example: 'Marie', maxLength: 100 })
  @Facultatif()
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  prenom?: string;

  @ApiPropertyOptional({ example: 'Tremblay', maxLength: 100 })
  @Facultatif()
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom?: string;

  @ApiPropertyOptional({ enum: LANGUES, example: 'fr' })
  @Facultatif()
  @IsIn(LANGUES)
  langue?: (typeof LANGUES)[number];

  @ApiPropertyOptional({ enum: Theme, example: Theme.SOMBRE })
  @Facultatif()
  @IsEnum(Theme)
  theme?: Theme;
}
