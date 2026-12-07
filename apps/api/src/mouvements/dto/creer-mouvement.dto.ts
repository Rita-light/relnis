import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateBy,
  type ValidationArguments,
} from 'class-validator';
import { nombreNormalise } from '../../commun/quantites.js';
import { texteOuNull } from '../../commun/transformations.js';
import { TypeMouvement } from '../../generated/prisma/enums.js';

/** Quantité saisie : plus grande que 0, 3 décimales au plus. */
export const FORMAT_QUANTITE_SAISIE = /^(?=.*[1-9])\d{1,11}(\.\d{1,3})?$/;
/** Coût saisi pour l'unité tapée : 6 décimales au plus. */
export const FORMAT_COUT = /^\d{1,12}(\.\d{1,6})?$/;
export const SENS = ['HAUSSE', 'BAISSE'] as const;

/** Le sens est demandé pour un ajustement, et seulement pour lui. */
const SensSelonType = () =>
  ValidateBy({
    name: 'sensSelonType',
    validator: {
      validate: (sens: unknown, args?: ValidationArguments) => {
        const { type } = (args?.object ?? {}) as CreerMouvementDto;
        return type === TypeMouvement.AJUSTEMENT
          ? SENS.includes(sens as (typeof SENS)[number])
          : sens === undefined;
      },
    },
  });

export class CreerMouvementDto {
  @ApiProperty({ enum: TypeMouvement })
  @IsEnum(TypeMouvement)
  type: TypeMouvement;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  articleId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  emplacementId: string;

  @ApiProperty({
    example: '3',
    description: 'Dans l’unité choisie, plus grande que 0',
  })
  @Transform(nombreNormalise(FORMAT_QUANTITE_SAISIE))
  @IsString()
  @Matches(FORMAT_QUANTITE_SAISIE)
  quantite: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Absente : l’unité de base',
  })
  @IsOptional()
  @IsUUID()
  uniteId?: string;

  @ApiPropertyOptional({ enum: SENS, description: 'Ajustement seulement' })
  @SensSelonType()
  sens?: (typeof SENS)[number];

  @ApiPropertyOptional({
    example: '20.00',
    description:
      'Pour l’unité saisie : entrée et stock initial (obligatoire), ajustement à la hausse sans coût connu',
  })
  @IsOptional()
  @Transform(nombreNormalise(FORMAT_COUT))
  @IsString()
  @Matches(FORMAT_COUT)
  coutUnitaire?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obligatoire pour une sortie et un ajustement',
  })
  @IsOptional()
  @IsUUID()
  motifId?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(500)
  commentaire?: string | null;
}
