import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { FORMAT_MONTANT, montantNormalise } from '../../commun/montants.js';
import {
  FORMAT_FACTEUR,
  FORMAT_QUANTITE,
  nombreNormalise,
} from '../../commun/quantites.js';
import {
  chacunSansEspacesAutour,
  majusculesSansEspacesAutour,
  sansEspacesAutour,
  texteOuNull,
} from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';

/** SKU : commence par une lettre ou un chiffre ; puis lettres, chiffres, point, barre oblique, tiret. */
export const FORMAT_SKU = /^[A-Z0-9][A-Z0-9./-]*$/;
/** Code-barres : 64 caractères au plus, sans espace. Tel que scanné : « abc » et « ABC » diffèrent (Code 128, QR). */
export const FORMAT_CODE_BARRES = /^\S{1,64}$/;

/** Une unité secondaire : 1 de cette unité = facteur × l'unité de base (ex. 1 boîte = 100 pièces). */
export class ConversionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  uniteId: string;

  @ApiProperty({
    example: '100',
    description: 'En texte, plus grand que 0, 4 décimales au plus',
  })
  @Transform(nombreNormalise(FORMAT_FACTEUR))
  @IsString()
  @Matches(FORMAT_FACTEUR)
  facteur: string;
}

export class CreerArticleDto {
  @ApiProperty({
    example: 'PVC-12',
    maxLength: 50,
    description:
      'Mis en majuscules ; unique dans l’entreprise, archivés compris',
  })
  @Transform(majusculesSansEspacesAutour)
  @IsString()
  @MaxLength(50)
  @Matches(FORMAT_SKU)
  sku: string;

  @ApiProperty({ example: 'Raccord PVC 1/2 po', maxLength: 200 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nom: string;

  // null ou texte vide : pas de description.
  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Absente ou null : sans catégorie',
  })
  @IsOptional()
  @IsUUID()
  categorieId?: string | null;

  @ApiProperty({
    format: 'uuid',
    description: 'Les quantités y sont comptées : ne change plus ensuite',
  })
  @IsUUID()
  uniteBaseId: string;

  @ApiPropertyOptional({ example: '12.50', nullable: true })
  @IsOptional()
  @Transform(montantNormalise)
  @IsString()
  @Matches(FORMAT_MONTANT)
  prixVente?: string | null;

  @ApiPropertyOptional({
    example: '10',
    nullable: true,
    description: 'En unité de base, 3 décimales au plus',
  })
  @IsOptional()
  @Transform(nombreNormalise(FORMAT_QUANTITE))
  @IsString()
  @Matches(FORMAT_QUANTITE)
  seuilAlerte?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['0012345678905'],
    description: 'Liste complète (remplace la précédente) ; 20 au plus',
  })
  @Facultatif()
  @Transform(chacunSansEspacesAutour)
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(FORMAT_CODE_BARRES, { each: true })
  codesBarres?: string[];

  @ApiPropertyOptional({
    type: [ConversionDto],
    description:
      'Liste complète (remplace la précédente) ; 10 au plus, une par unité',
  })
  @Facultatif()
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique((conversion: ConversionDto | null) => conversion?.uniteId)
  @ValidateNested({ each: true })
  @Type(() => ConversionDto)
  conversions?: ConversionDto[];
}

/** Un champ absent reste tel quel ; null efface un champ facultatif. L'unité de base ne change pas. */
export class ModifierArticleDto extends PartialType(
  OmitType(CreerArticleDto, ['uniteBaseId'] as const),
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({ description: 'true : archiver ; false : restaurer' })
  @Facultatif()
  @IsBoolean()
  archive?: boolean;
}
