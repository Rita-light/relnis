import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { CreerArticleDto, ModifierArticleDto } from './article.dto.js';

const contraintes = (e: ValidationError): string[] => [
  ...Object.keys(e.constraints ?? {}),
  ...(e.children ?? []).flatMap(contraintes),
];

// Fait ce que fait ValidationPipe : nettoyer (@Transform), puis valider, champs inconnus refusés.
const valider = async <T extends object>(
  classe: new () => T,
  donnees: object,
) => {
  const dto = plainToInstance(classe, donnees);
  const erreurs = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const champs = Object.fromEntries(
    erreurs.map((e) => [e.property, contraintes(e)]),
  );
  return { dto, champs };
};

const UNITE = '0190a1b2-0000-7000-8000-000000000001';
const BOITE = '0190a1b2-0000-7000-8000-000000000002';
const MINIMUM = { sku: 'PVC-12', nom: 'Raccord', uniteBaseId: UNITE };

describe('CreerArticleDto', () => {
  it('accepte le minimum : SKU, nom, unité de base', async () => {
    const { champs } = await valider(CreerArticleDto, MINIMUM);
    expect(champs).toEqual({});
  });

  it('écrit chaque valeur comme la réponse : SKU en majuscules, nombres sans zéros inutiles', async () => {
    const { dto, champs } = await valider(CreerArticleDto, {
      ...MINIMUM,
      sku: '  pvc-1/2.a ',
      description: '   ',
      prixVente: '12.5',
      seuilAlerte: '10.500',
      codesBarres: [' 0012345678905 '],
      conversions: [{ uniteId: BOITE, facteur: '100.0000' }],
    });
    expect(champs).toEqual({});
    expect(dto).toMatchObject({
      sku: 'PVC-1/2.A',
      description: null,
      prixVente: '12.50',
      seuilAlerte: '10.5',
      codesBarres: ['0012345678905'],
      conversions: [{ uniteId: BOITE, facteur: '100' }],
    });
  });

  it.each([
    ['un SKU avec une espace', { sku: 'PVC 12' }, 'sku'],
    ['un SKU accentué', { sku: 'PIÈCE' }, 'sku'],
    ['un SKU qui commence par un tiret', { sku: '-12' }, 'sku'],
    ['un SKU de 51 caractères', { sku: 'A'.repeat(51) }, 'sku'],
    ['un nom vide', { nom: '  ' }, 'nom'],
    ['sans unité de base', { uniteBaseId: undefined }, 'uniteBaseId'],
    ['un prix négatif', { prixVente: '-1' }, 'prixVente'],
    ['un prix à 3 décimales', { prixVente: '1.005' }, 'prixVente'],
    ['un seuil à 4 décimales', { seuilAlerte: '1.0005' }, 'seuilAlerte'],
    ['des codes-barres à null', { codesBarres: null }, 'codesBarres'],
    [
      'un code-barres avec une espace',
      { codesBarres: ['12 34'] },
      'codesBarres',
    ],
    [
      'un code-barres de 65 caractères',
      { codesBarres: ['1'.repeat(65)] },
      'codesBarres',
    ],
    [
      'un code-barres en double',
      { codesBarres: ['123', ' 123'] },
      'codesBarres',
    ],
    [
      '21 codes-barres',
      { codesBarres: Array.from({ length: 21 }, (_, i) => `C${i}`) },
      'codesBarres',
    ],
    ['des unités secondaires à null', { conversions: null }, 'conversions'],
    ['une unité secondaire à null', { conversions: [null] }, 'conversions'],
    [
      'un facteur de 0',
      { conversions: [{ uniteId: BOITE, facteur: '0.0000' }] },
      'conversions',
    ],
    [
      'un facteur à 5 décimales',
      { conversions: [{ uniteId: BOITE, facteur: '1.00001' }] },
      'conversions',
    ],
    [
      'un facteur en nombre',
      { conversions: [{ uniteId: BOITE, facteur: 2 }] },
      'conversions',
    ],
    [
      'une unité secondaire en double',
      {
        conversions: [
          { uniteId: BOITE, facteur: '2' },
          { uniteId: BOITE, facteur: '3' },
        ],
      },
      'conversions',
    ],
    [
      'un champ inconnu dans une unité secondaire',
      { conversions: [{ uniteId: BOITE, facteur: '2', cout: '1' }] },
      'conversions',
    ],
  ])('refuse %s', async (_cas, donnees, champ) => {
    const { champs } = await valider(CreerArticleDto, {
      ...MINIMUM,
      ...donnees,
    });
    expect(Object.keys(champs)).toEqual([champ]);
  });
});

describe('ModifierArticleDto', () => {
  it('accepte une modification partielle ; null efface un champ facultatif', async () => {
    const { champs } = await valider(ModifierArticleDto, {
      description: null,
      categorieId: null,
      prixVente: null,
      seuilAlerte: null,
      archive: true,
    });
    expect(champs).toEqual({});
  });

  it.each([
    ['le SKU', { sku: null }, 'sku'],
    ['le nom', { nom: null }, 'nom'],
    ['les codes-barres', { codesBarres: null }, 'codesBarres'],
    ['archive', { archive: null }, 'archive'],
  ])('refuse null pour %s', async (_cas, donnees, champ) => {
    const { champs } = await valider(ModifierArticleDto, donnees);
    expect(Object.keys(champs)).toEqual([champ]);
  });

  it('refuse de changer l’unité de base (verrouillée dès la création)', async () => {
    const { champs } = await valider(ModifierArticleDto, {
      uniteBaseId: UNITE,
    });
    expect(champs).toEqual({ uniteBaseId: ['whitelistValidation'] });
  });
});
