import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
  type ValidationArguments,
} from 'class-validator';
import { LANGUES } from '../../auth/dto/modifier-profil.dto.js';
import { FORMAT_MONTANT, montantNormalise } from '../../commun/montants.js';
import {
  sansEspacesAutour,
  texteOuNull,
} from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';
import { MethodeValorisation } from '../../generated/prisma/enums.js';
import {
  DEVISES,
  FUSEAUX_HORAIRES,
  jourExiste,
  REGIONS,
} from '../parametres.js';

/** Fin d'exercice : le mois et le jour vont ensemble (l'un sans l'autre est refusé). */
const finExerciceEnvoyee = (dto: ModifierEntrepriseDto) =>
  dto.finExerciceMois !== undefined || dto.finExerciceJour !== undefined;

/** Le jour existe dans le mois envoyé avec lui : le 31 février est refusé. */
const JourExisteDansLeMois = () =>
  ValidateBy({
    name: 'jourExisteDansLeMois',
    validator: {
      validate: (jour: unknown, args?: ValidationArguments) => {
        const dto = args?.object as ModifierEntrepriseDto | undefined;
        const mois = dto?.finExerciceMois;
        return (
          typeof mois === 'number' &&
          typeof jour === 'number' &&
          jourExiste(mois, jour)
        );
      },
    },
  });

/**
 * Paramètres que l'administrateur peut changer ; un champ absent reste tel quel.
 * Le pays (CA) ne change pas. Méthode et devise : verrouillées plus tard, dès le premier mouvement de stock.
 */
export class ModifierEntrepriseDto {
  @ApiPropertyOptional({ example: 'Plomberie Tremblay', maxLength: 200 })
  @Facultatif()
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nom?: string;

  // null ou texte vide : l'adresse est effacée.
  @ApiPropertyOptional({
    example: '12, rue du Port, Québec',
    maxLength: 300,
    nullable: true,
  })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(300)
  adresse?: string | null;

  @ApiPropertyOptional({ enum: REGIONS, example: 'QC' })
  @Facultatif()
  @IsIn(REGIONS)
  region?: (typeof REGIONS)[number];

  @ApiPropertyOptional({ enum: LANGUES, example: 'fr' })
  @Facultatif()
  @IsIn(LANGUES)
  langue?: (typeof LANGUES)[number];

  @ApiPropertyOptional({ enum: FUSEAUX_HORAIRES, example: 'America/Toronto' })
  @Facultatif()
  @IsIn(FUSEAUX_HORAIRES)
  fuseauHoraire?: (typeof FUSEAUX_HORAIRES)[number];

  @ApiPropertyOptional({ enum: DEVISES, example: 'CAD' })
  @Facultatif()
  @IsIn(DEVISES)
  devise?: (typeof DEVISES)[number];

  @ApiPropertyOptional({
    enum: MethodeValorisation,
    example: MethodeValorisation.COUT_MOYEN,
  })
  @Facultatif()
  @IsEnum(MethodeValorisation)
  methodeValorisation?: MethodeValorisation;

  @ApiPropertyOptional({
    example: '250.00',
    description:
      "En texte. Au-delà de ce montant, le mouvement d'un employé attend une approbation.",
  })
  @Facultatif()
  @Transform(montantNormalise)
  @IsString()
  @Matches(FORMAT_MONTANT)
  seuilApprobation?: string;

  @ApiPropertyOptional({ example: false })
  @Facultatif()
  @IsBoolean()
  stockNegatifAutorise?: boolean;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 12,
    example: 12,
    description: 'Envoyé avec finExerciceJour',
  })
  @ValidateIf(finExerciceEnvoyee)
  @IsInt()
  @Min(1)
  @Max(12)
  finExerciceMois?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 31,
    example: 31,
    description:
      'Envoyé avec finExerciceMois ; doit exister dans ce mois (février : 28 au plus)',
  })
  @ValidateIf(finExerciceEnvoyee)
  @IsInt()
  @JourExisteDansLeMois()
  finExerciceJour?: number;
}
