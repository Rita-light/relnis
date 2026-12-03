import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateBy,
  type ValidationArguments,
} from 'class-validator';
import { PAR_PAGE, type ParPage } from '../../commun/pagination.js';
import { TypeMouvement } from '../../generated/prisma/enums.js';

/** Un jour (« 2026-12-03 »), compté dans le fuseau de l'entreprise. */
const FORMAT_JOUR = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Un jour qui existe (le 31 février est refusé). */
const JourReel = () =>
  ValidateBy({
    name: 'jourReel',
    validator: {
      validate: (jour: unknown) => {
        if (typeof jour !== 'string' || !FORMAT_JOUR.test(jour)) return false;
        const [a, m, j] = jour.split('-').map(Number);
        const date = new Date(Date.UTC(a, m - 1, j));
        return date.getUTCMonth() === m - 1 && date.getUTCDate() === j;
      },
    },
  });

/** « au » ne précède pas « du » (même format : la comparaison de textes suit les dates). */
const ApresDu = () =>
  ValidateBy({
    name: 'apresDu',
    validator: {
      validate: (au: unknown, args?: ValidationArguments) => {
        const { du } = (args?.object ?? {}) as ListerMouvementsDto;
        return du === undefined || typeof au !== 'string' || au >= du;
      },
    },
  });

/** Paramètres de GET /mouvements (dans l'adresse) : du plus récent au plus ancien. */
export class ListerMouvementsDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page: number = 1;

  @ApiPropertyOptional({ enum: PAR_PAGE, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsIn(PAR_PAGE)
  parPage: ParPage = 25;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  articleId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  emplacementId?: string;

  @ApiPropertyOptional({ enum: TypeMouvement })
  @IsOptional()
  @IsEnum(TypeMouvement)
  type?: TypeMouvement;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Depuis ce jour (inclus)',
  })
  @IsOptional()
  @JourReel()
  du?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Jusqu’à ce jour (inclus)',
  })
  @IsOptional()
  @JourReel()
  @ApresDu()
  au?: string;
}
