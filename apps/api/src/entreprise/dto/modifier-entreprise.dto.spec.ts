import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ModifierEntrepriseDto } from './modifier-entreprise.dto.js';

// Fait ce que fait ValidationPipe : nettoyer (@Transform), puis valider (@Is…).
const valider = async (donnees: object) => {
  const dto = plainToInstance(ModifierEntrepriseDto, donnees);
  const erreurs = await validate(dto);
  const champs = Object.fromEntries(
    erreurs.map((e) => [e.property, Object.keys(e.constraints ?? {})]),
  );
  return { dto, champs };
};

describe('ModifierEntrepriseDto', () => {
  it('accepte une modification partielle (un champ absent reste tel quel)', async () => {
    const { champs } = await valider({ region: 'ON' });
    expect(champs).toEqual({});
  });

  it('accepte tous les champs corrects', async () => {
    const { champs } = await valider({
      nom: 'Plomberie Tremblay',
      adresse: '12, rue du Port',
      region: 'QC',
      langue: 'en',
      fuseauHoraire: 'America/Halifax',
      devise: 'USD',
      methodeValorisation: 'PEPS',
      seuilApprobation: '250.5',
      stockNegatifAutorise: true,
      finExerciceMois: 3,
      finExerciceJour: 31,
    });
    expect(champs).toEqual({});
  });

  it('écrit le seuil avec 2 décimales, comme la réponse', async () => {
    const { dto } = await valider({ seuilApprobation: '250.5' });
    expect(dto.seuilApprobation).toBe('250.50');
  });

  it('une adresse vide devient null (elle sera effacée)', async () => {
    const { dto, champs } = await valider({ adresse: '   ' });
    expect(champs).toEqual({});
    expect(dto.adresse).toBeNull();
  });

  it.each([
    [
      'le 31 février',
      { finExerciceMois: 2, finExerciceJour: 31 },
      'finExerciceJour',
    ],
    [
      'le 29 février',
      { finExerciceMois: 2, finExerciceJour: 29 },
      'finExerciceJour',
    ],
    [
      'le 31 avril',
      { finExerciceMois: 4, finExerciceJour: 31 },
      'finExerciceJour',
    ],
    ['le mois sans le jour', { finExerciceMois: 3 }, 'finExerciceJour'],
    ['le jour sans le mois', { finExerciceJour: 15 }, 'finExerciceMois'],
    [
      'un mois 13',
      { finExerciceMois: 13, finExerciceJour: 1 },
      'finExerciceMois',
    ],
  ])('refuse %s', async (_, donnees, champ) => {
    const { champs } = await valider(donnees);
    expect(Object.keys(champs)).toContain(champ);
  });

  it.each([
    ['un seuil négatif', { seuilApprobation: '-1' }],
    ['un seuil à 3 décimales', { seuilApprobation: '1.234' }],
    [
      'un seuil en nombre (jamais de virgule flottante)',
      { seuilApprobation: 250 },
    ],
    ['un seuil trop grand', { seuilApprobation: '12345678901' }],
    ['une région inconnue', { region: 'XX' }],
    ['une devise non proposée', { devise: 'GBP' }],
    ['un fuseau hors du Canada', { fuseauHoraire: 'Europe/Paris' }],
    ['une méthode inconnue', { methodeValorisation: 'DEPS' }],
    ['un nom vide', { nom: '   ' }],
    ['un nom à null', { nom: null }],
    ['une région à null', { region: null }],
    ['le stock négatif en texte', { stockNegatifAutorise: 'oui' }],
  ])('refuse %s', async (_, donnees) => {
    const { champs } = await valider(donnees);
    expect(Object.keys(champs)).toEqual(Object.keys(donnees));
  });
});
