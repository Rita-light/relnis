import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  type ValidationArguments,
} from 'class-validator';
import { PAR_PAGE } from '../../commun/pagination.js';
import {
  booleenDeRequete,
  sansEspacesAutour,
  texteOuNull,
} from '../../commun/transformations.js';
import { FORMAT_CODE_BARRES } from './article.dto.js';

export const TRIS = ['nom', 'sku'] as const;
export const ORDRES = ['asc', 'desc'] as const;

/** « Sans catégorie » et une catégorie choisie se contredisent : refusé plutôt que deviné. */
const SansCategorieId = () =>
  ValidateBy({
    name: 'sansCategorieId',
    validator: {
      validate: (sans: unknown, args?: ValidationArguments) =>
        !(
          sans === true &&
          (args?.object as ListerArticlesDto | undefined)?.categorieId !==
            undefined
        ),
    },
  });

/** Paramètres de GET /articles (dans l'adresse) ; un paramètre absent prend sa valeur par défaut. */
export class ListerArticlesDto {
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
  parPage: (typeof PAR_PAGE)[number] = 25;

  @ApiPropertyOptional({ enum: TRIS, default: 'nom' })
  @IsOptional()
  @IsIn(TRIS)
  tri: (typeof TRIS)[number] = 'nom';

  @ApiPropertyOptional({ enum: ORDRES, default: 'asc' })
  @IsOptional()
  @IsIn(ORDRES)
  ordre: (typeof ORDRES)[number] = 'asc';

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Dans le nom, le SKU ou un code-barres, sans tenir compte des majuscules ni des accents',
  })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(100)
  recherche?: string | null;

  // Pour une douchette : un code scanné ne doit jamais choisir un article par ressemblance.
  @ApiPropertyOptional({
    example: '0629999000011',
    description:
      'Code-barres exact (majuscules comprises) : au plus un article',
  })
  @IsOptional()
  @Transform(sansEspacesAutour)
  @IsString()
  @Matches(FORMAT_CODE_BARRES)
  codeBarres?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Une catégorie principale inclut ses sous-catégories',
  })
  @IsOptional()
  @IsUUID()
  categorieId?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'true : seulement les articles sans catégorie (jamais avec categorieId)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  @SansCategorieId()
  sansCategorie: boolean = false;

  @ApiPropertyOptional({
    default: false,
    description:
      'true : seulement les articles dont le stock total est sous leur seuil d’alerte',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  stockBas: boolean = false;

  @ApiPropertyOptional({
    default: false,
    description: 'true : archivés compris',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  archives: boolean = false;
}
