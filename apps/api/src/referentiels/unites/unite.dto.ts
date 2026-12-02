import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { sansEspacesAutour } from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';

export class CreerUniteDto {
  @ApiProperty({ example: 'Boîte', maxLength: 50 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nom: string;

  @ApiProperty({ example: 'bte', maxLength: 10 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  symbole: string;
}

/** Un champ absent reste tel quel ; null est refusé. */
export class ModifierUniteDto extends PartialType(CreerUniteDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ description: 'true : archiver ; false : restaurer' })
  @Facultatif()
  @IsBoolean()
  archive?: boolean;
}
