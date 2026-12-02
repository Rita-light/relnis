/**
 * Données de démonstration, en local seulement : ajoute à l'entreprise « Plomberie Tremblay »
 * (déjà inscrite dans l'application) des emplacements, des catégories et une cinquantaine d'articles.
 *
 *   npm run db:demo -w @relnis/api              ajoute ce qui manque (relançable : rien n'est créé deux fois)
 *   npm run db:demo -w @relnis/api -- --essai   fait tout, puis annule : rien n'est gardé
 *
 * Ne supprime ni ne modifie rien : un élément qui existe déjà (même nom, même SKU) est laissé tel quel.
 * Écrit en propriétaire des tables (DATABASE_URL_MIGRATION), sans passer par l'API ni le journal.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import {
  type Prisma,
  PrismaClient,
  type TypeEmplacement,
} from '../src/generated/prisma/client.js';
import { DONNEES_DEPART } from '../src/referentiels/donnees-depart.js';

type Tx = Prisma.TransactionClient;

/** Un refus expliqué : le message s'affiche, sans pile d'appels ; une transaction en cours est annulée. */
class Refus extends Error {}
const arreter = (message: string): never => {
  throw new Refus(message);
};

// ── Garde-fous ────────────────────────────────────────────────────────────────

const options = process.argv.slice(2);
const ESSAI = options.includes('--essai');

/** Base locale et options connues : sinon, un refus expliqué. */
function verifierConfiguration() {
  const inconnues = options.filter((o) => o !== '--essai');
  if (inconnues.length > 0)
    arreter(`Option inconnue : ${inconnues.join(', ')}`);
  process.loadEnvFile('.env');
  if (process.env.NODE_ENV === 'production') arreter('Jamais en production.');
  const adresseBase =
    process.env.DATABASE_URL_MIGRATION ??
    arreter('DATABASE_URL_MIGRATION manque dans .env.');
  const hote = new URL(adresseBase).hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hote))
    arreter(`Base locale seulement (hôte : ${hote}).`);
  return adresseBase;
}

// ── Données ───────────────────────────────────────────────────────────────────

const NOM_ENTREPRISE = 'Plomberie Tremblay';

const EMPLACEMENTS: {
  nom: string;
  type: TypeEmplacement;
  adresse?: string;
  archive?: boolean;
}[] = [
  { nom: 'Entrepôt principal', type: 'ENTREPOT' },
  { nom: 'Camion 1', type: 'VEHICULE' },
  { nom: 'Camion 2', type: 'VEHICULE' },
  {
    nom: 'Chantier Lévis',
    type: 'CHANTIER',
    adresse: '1200, rue Fictive, Lévis',
  },
  { nom: 'Ancien local', type: 'MAGASIN', archive: true },
];

/** Catégorie principale, ses sous-catégories, et si elle est archivée (à sa création). */
const CATEGORIES: [nom: string, sous: string[], archive?: boolean][] = [
  ['Plomberie', ['Raccords', 'Tuyaux', 'Robinetterie', 'Drainage']],
  ['Chauffage', ['Chauffe-eau']],
  ['Quincaillerie', ['Vis et boulons']],
  ['Outillage', [], true],
];

interface ArticleDemo {
  sku: string;
  nom: string;
  categorie?: string; // absente : sans catégorie
  unite?: string; // unité de base ; Pièce par défaut
  prix?: string;
  seuil?: string;
  description?: string;
  codes?: string[];
  conversions?: [unite: string, facteur: string][]; // 1 unité = facteur × l'unité de base
  archive?: boolean;
}

/** Code EAN-13 inventé mais valide : 12 chiffres, puis la clé de contrôle. Préfixe 0629999 fictif. */
const ean = (numero: number) => {
  const base = `0629999${String(numero).padStart(5, '0')}`;
  const somme = base
    .split('') // des chiffres seulement
    .reduce(
      (total, chiffre, i) => total + Number(chiffre) * (i % 2 ? 3 : 1),
      0,
    );
  return `${base}${(10 - (somme % 10)) % 10}`;
};

const BOITE_25: ArticleDemo['conversions'] = [['Boîte', '25']];
const BOITE_100: ArticleDemo['conversions'] = [['Boîte', '100']];
const ROULEAU_100_PI: ArticleDemo['conversions'] = [['Rouleau', '100']];

const ARTICLES: ArticleDemo[] = [
  // Raccords
  {
    sku: 'RAC-CU-12-90',
    nom: 'Coude cuivre 90° 1/2 po',
    categorie: 'Raccords',
    prix: '1.89',
    seuil: '50',
    codes: [ean(1)],
    conversions: BOITE_25,
  },
  {
    sku: 'RAC-CU-34-90',
    nom: 'Coude cuivre 90° 3/4 po',
    categorie: 'Raccords',
    prix: '3.45',
    seuil: '25',
    codes: [ean(2)],
    conversions: BOITE_25,
  },
  {
    sku: 'RAC-CU-12-TE',
    nom: 'Té cuivre 1/2 po',
    categorie: 'Raccords',
    prix: '2.95',
    seuil: '30',
    codes: [ean(3)],
    conversions: BOITE_25,
  },
  {
    sku: 'RAC-CU-34-TE',
    nom: 'Té cuivre 3/4 po',
    categorie: 'Raccords',
    prix: '4.79',
    codes: [ean(4)],
    conversions: BOITE_25,
  },
  {
    sku: 'RAC-ABS-2-45',
    nom: 'Coude ABS 45° 2 po',
    categorie: 'Raccords',
    prix: '3.19',
    codes: [ean(5)],
  },
  {
    sku: 'RAC-ABS-3-TE',
    nom: 'Té sanitaire ABS 3 po',
    categorie: 'Raccords',
    prix: '6.49',
    seuil: '10',
    codes: [ean(6)],
  },
  {
    sku: 'RAC-ABS-1.5-ADP',
    nom: 'Adaptateur ABS 1 1/2 po',
    categorie: 'Raccords',
    prix: '2.29',
  },
  // Deux codes : celui du fabricant et celui du fournisseur.
  {
    sku: 'RAC-PEX-12',
    nom: 'Raccord PEX 1/2 po',
    categorie: 'Raccords',
    prix: '1.25',
    seuil: '100',
    codes: [ean(7), 'FRN-88412'],
    conversions: [['Boîte', '50']],
  },
  {
    sku: 'RAC-PEX-34',
    nom: 'Raccord PEX 3/4 po',
    categorie: 'Raccords',
    prix: '1.95',
    seuil: '50',
    codes: [ean(8)],
    conversions: [['Boîte', '50']],
  },
  {
    sku: 'RAC-LAI-12-UN',
    nom: 'Union laiton 1/2 po',
    categorie: 'Raccords',
    prix: '8.99',
    codes: [ean(9)],
  },
  // Tuyaux : comptés au pied, achetés au rouleau
  {
    sku: 'TUY-PEX-12-R',
    nom: 'Tuyau PEX rouge 1/2 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '0.89',
    seuil: '200',
    codes: [ean(10)],
    conversions: ROULEAU_100_PI,
    description: 'Eau chaude.',
  },
  {
    sku: 'TUY-PEX-12-B',
    nom: 'Tuyau PEX bleu 1/2 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '0.89',
    seuil: '200',
    codes: [ean(11)],
    conversions: ROULEAU_100_PI,
    description: 'Eau froide.',
  },
  {
    sku: 'TUY-PEX-34-R',
    nom: 'Tuyau PEX rouge 3/4 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '1.29',
    seuil: '100',
    conversions: ROULEAU_100_PI,
  },
  {
    sku: 'TUY-CU-12-L',
    nom: 'Tuyau cuivre type L 1/2 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '3.49',
    seuil: '40',
  },
  {
    sku: 'TUY-ABS-3',
    nom: 'Tuyau ABS 3 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '2.75',
    seuil: '30',
  },
  {
    sku: 'TUY-ABS-1.5',
    nom: 'Tuyau ABS 1 1/2 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '1.35',
    seuil: '30',
  },
  // Robinetterie
  {
    sku: 'ROB-ARR-12',
    nom: "Robinet d'arrêt 1/2 po",
    categorie: 'Robinetterie',
    prix: '14.99',
    seuil: '10',
    codes: [ean(12)],
  },
  {
    sku: 'ROB-ARR-34',
    nom: "Robinet d'arrêt 3/4 po",
    categorie: 'Robinetterie',
    prix: '19.99',
    seuil: '5',
    codes: [ean(13)],
  },
  {
    sku: 'ROB-CUI-LEV',
    nom: 'Robinet de cuisine à levier',
    categorie: 'Robinetterie',
    prix: '189.00',
    seuil: '2',
    codes: [ean(14)],
    description: 'Bec pivotant, douchette rétractable.',
  },
  {
    sku: 'ROB-LAV-CHR',
    nom: 'Robinet de lavabo chromé',
    categorie: 'Robinetterie',
    prix: '129.00',
    seuil: '2',
    codes: [ean(15)],
  },
  {
    sku: 'ROB-BAIN-TH',
    nom: 'Robinet de baignoire thermostatique',
    categorie: 'Robinetterie',
    prix: '349.00',
    seuil: '1',
  },
  {
    sku: 'ROB-EXT-12',
    nom: 'Robinet extérieur antigel 12 po',
    categorie: 'Robinetterie',
    prix: '39.95',
    codes: [ean(16)],
  },
  // Drainage
  {
    sku: 'DRN-SIPH-1.5',
    nom: 'Siphon ABS 1 1/2 po',
    categorie: 'Drainage',
    prix: '7.49',
    seuil: '10',
    codes: [ean(17)],
  },
  {
    sku: 'DRN-CLAP-3',
    nom: 'Clapet antiretour 3 po',
    categorie: 'Drainage',
    prix: '89.00',
    seuil: '2',
  },
  {
    sku: 'DRN-REG-4',
    nom: 'Regard de nettoyage 4 po',
    categorie: 'Drainage',
    prix: '24.50',
  },
  // Chauffe-eau
  {
    sku: 'CHE-ELE-40',
    nom: 'Chauffe-eau électrique 40 gal',
    categorie: 'Chauffe-eau',
    prix: '749.00',
    seuil: '1',
    codes: [ean(18)],
    description: '3 000 W, 240 V.',
  },
  {
    sku: 'CHE-ELE-60',
    nom: 'Chauffe-eau électrique 60 gal',
    categorie: 'Chauffe-eau',
    prix: '899.00',
    seuil: '1',
    codes: [ean(19)],
  },
  {
    sku: 'CHE-ANO-MG',
    nom: 'Anode de magnésium',
    categorie: 'Chauffe-eau',
    prix: '34.99',
  },
  {
    sku: 'CHE-SOU-34',
    nom: 'Soupape de sûreté 3/4 po',
    categorie: 'Chauffe-eau',
    prix: '22.95',
    seuil: '4',
    codes: [ean(20)],
  },
  // Chauffage (catégorie principale, sans sous-catégorie)
  {
    sku: 'CHA-PLI-1000',
    nom: 'Plinthe chauffante 1000 W',
    categorie: 'Chauffage',
    prix: '74.99',
  },
  {
    sku: 'CHA-VAS-2',
    nom: "Vase d'expansion 2 gal",
    categorie: 'Chauffage',
    prix: '59.00',
    codes: [ean(21)],
  },
  // Vis et boulons : comptés à la pièce, achetés à la boîte
  {
    sku: 'VIS-INOX-8-1',
    nom: 'Vis inox no 8 x 1 po',
    categorie: 'Vis et boulons',
    prix: '0.12',
    seuil: '500',
    codes: [ean(22)],
    conversions: BOITE_100,
  },
  {
    sku: 'VIS-INOX-8-2',
    nom: 'Vis inox no 8 x 2 po',
    categorie: 'Vis et boulons',
    prix: '0.15',
    seuil: '500',
    codes: [ean(23)],
    conversions: BOITE_100,
  },
  {
    sku: 'VIS-INOX-10-2',
    nom: 'Vis inox no 10 x 2 po',
    categorie: 'Vis et boulons',
    prix: '0.18',
    seuil: '300',
    conversions: BOITE_100,
  },
  {
    sku: 'ECR-HEX-38',
    nom: 'Écrou hexagonal 3/8 po',
    categorie: 'Vis et boulons',
    prix: '0.09',
    seuil: '300',
    codes: [ean(24)],
    conversions: BOITE_100,
  },
  {
    sku: 'BOU-ANC-14',
    nom: "Boulon d'ancrage 1/4 po",
    categorie: 'Vis et boulons',
    prix: '0.65',
    conversions: [['Boîte', '50']],
  },
  {
    sku: 'COL-SER-2',
    nom: 'Collier de serrage 2 po',
    categorie: 'Vis et boulons',
    prix: '1.49',
    conversions: [['Paquet', '10']],
  },
  // Quincaillerie
  {
    sku: 'RUB-TEF-12',
    nom: 'Ruban téflon 1/2 po',
    categorie: 'Quincaillerie',
    prix: '1.99',
    seuil: '20',
    codes: [ean(25)],
    conversions: [['Boîte', '12']],
  },
  {
    sku: 'COL-ABS-237',
    nom: 'Colle ABS 237 mL',
    categorie: 'Quincaillerie',
    prix: '11.49',
    seuil: '6',
    codes: [ean(26)],
  },
  {
    sku: 'PAT-SOU-250',
    nom: 'Pâte à souder 250 g',
    categorie: 'Quincaillerie',
    prix: '9.99',
    codes: [ean(27)],
  },
  {
    sku: 'SOU-SP-1LB',
    nom: 'Soudure sans plomb 1 lb',
    categorie: 'Quincaillerie',
    prix: '34.99',
    seuil: '3',
  },
  {
    sku: 'SIL-BLC-300',
    nom: 'Silicone blanc 300 mL',
    categorie: 'Quincaillerie',
    prix: '8.49',
    codes: [ean(28)],
  },
  {
    sku: 'EPO-PLB-50',
    nom: 'Époxy pour plomberie',
    categorie: 'Quincaillerie',
    prix: '12.99',
  },
  // Sans catégorie (le filtre « Sans catégorie » les retrouve)
  {
    sku: 'GAN-NIT-L',
    nom: 'Gants de nitrile (L)',
    unite: 'Boîte',
    prix: '14.99',
    seuil: '2',
  },
  { sku: 'LAM-FRO', nom: 'Lampe frontale' },
  {
    sku: 'CHI-MIC',
    nom: 'Chiffons en microfibre',
    unite: 'Paquet',
    prix: '9.49',
  },
  // Archivés (cochez « Afficher les articles archivés »)
  {
    sku: 'TUY-GAL-12',
    nom: 'Tuyau galvanisé 1/2 po',
    categorie: 'Tuyaux',
    unite: 'Pied',
    prix: '2.10',
    archive: true,
    description: 'Plus vendu : remplacé par le PEX.',
  },
  {
    sku: 'ROB-ANC-MOD',
    nom: 'Robinet ancien modèle',
    categorie: 'Robinetterie',
    prix: '49.00',
    archive: true,
    codes: [ean(29)],
  },
];

// ── Écriture : seulement ce qui manque ────────────────────────────────────────

/** Ce qui a été ajouté, pour le résumé. */
const ajouts = {
  emplacements: 0,
  categories: 0,
  unites: 0,
  articles: 0,
  dejaLa: 0,
  codes: 0,
  conversions: 0,
};
/** Même nom aux majuscules près, comme la règle des listes de base. */
const memeNom = (nom: string) => ({
  equals: nom,
  mode: 'insensitive' as const,
});

/** L'unité de ce nom (créée avec son symbole de départ si elle a été renommée ou supprimée). */
async function unite(tx: Tx, entrepriseId: string, nom: string) {
  const existante = await tx.unite.findFirst({
    where: { entrepriseId, nom: memeNom(nom) },
  });
  if (existante) return existante.id;
  const symbole =
    DONNEES_DEPART.fr.unites.find(([n]) => n === nom)?.[1] ??
    arreter(`Unité inconnue dans les données : ${nom}`);
  ajouts.unites++;
  return (await tx.unite.create({ data: { entrepriseId, nom, symbole } })).id;
}

/** La catégorie de ce nom sous ce parent (null : principale), créée si elle manque. */
async function categorie(
  tx: Tx,
  entrepriseId: string,
  nom: string,
  parentId: string | null,
  archive = false,
) {
  const existante = await tx.categorie.findFirst({
    where: { entrepriseId, parentId, nom: memeNom(nom) },
  });
  if (existante) return existante.id;
  ajouts.categories++;
  return (
    await tx.categorie.create({
      data: { entrepriseId, nom, parentId, archive },
    })
  ).id;
}

async function ajouter(tx: Tx, entrepriseId: string) {
  for (const emplacement of EMPLACEMENTS) {
    if (
      await tx.emplacement.findFirst({
        where: { entrepriseId, nom: memeNom(emplacement.nom) },
      })
    )
      continue;
    await tx.emplacement.create({ data: { ...emplacement, entrepriseId } });
    ajouts.emplacements++;
  }

  const categories = new Map<string, string>(); // nom → id
  for (const [nom, sous, archive] of CATEGORIES) {
    const parentId = await categorie(tx, entrepriseId, nom, null, archive);
    categories.set(nom, parentId);
    for (const nomSous of sous)
      categories.set(
        nomSous,
        await categorie(tx, entrepriseId, nomSous, parentId),
      );
  }
  const unites = new Map<string, string>(); // nom → id
  const uniteDe = async (nom: string) => {
    if (!unites.has(nom)) unites.set(nom, await unite(tx, entrepriseId, nom));
    return unites.get(nom)!;
  };

  const skusPris = new Set(
    (
      await tx.article.findMany({
        where: { entrepriseId },
        select: { sku: true },
      })
    ).map((a) => a.sku),
  );
  const codesPris = new Set(
    (
      await tx.codeBarres.findMany({
        where: { entrepriseId },
        select: { code: true },
      })
    ).map((c) => c.code),
  );
  for (const a of ARTICLES) {
    if (skusPris.has(a.sku)) {
      ajouts.dejaLa++;
      continue;
    }
    const { id: articleId } = await tx.article.create({
      data: {
        entrepriseId,
        sku: a.sku,
        nom: a.nom,
        description: a.description ?? null,
        categorieId: a.categorie
          ? (categories.get(a.categorie) ??
            arreter(`Catégorie inconnue : ${a.categorie}`))
          : null,
        uniteBaseId: await uniteDe(a.unite ?? 'Pièce'),
        prixVente: a.prix ?? null,
        seuilAlerte: a.seuil ?? null,
        archive: a.archive ?? false,
      },
    });
    ajouts.articles++;
    // Un code déjà pris par un autre article de l'entreprise est sauté (un code = un seul article).
    const codes = (a.codes ?? []).filter((code) => !codesPris.has(code));
    await tx.codeBarres.createMany({
      data: codes.map((code) => ({ entrepriseId, articleId, code })),
    });
    ajouts.codes += codes.length;
    for (const [nomUnite, facteur] of a.conversions ?? []) {
      await tx.conversionArticle.create({
        data: {
          entrepriseId,
          articleId,
          uniteId: await uniteDe(nomUnite),
          facteur,
        },
      });
      ajouts.conversions++;
    }
  }
}

// ── Lancement ─────────────────────────────────────────────────────────────────

/** Levée exprès en mode --essai : la transaction est annulée. */
class Annulation extends Error {}

let prisma: PrismaClient | undefined;
try {
  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: verifierConfiguration() }),
  });
  await prisma.$transaction(
    async (tx) => {
      const trouvees = await tx.entreprise.findMany({
        where: { nom: NOM_ENTREPRISE },
        select: { id: true },
      });
      if (trouvees.length === 0)
        arreter(
          `Aucune entreprise « ${NOM_ENTREPRISE} » : inscris-la d'abord dans l'application.`,
        );
      if (trouvees.length > 1)
        arreter(
          `Plusieurs entreprises « ${NOM_ENTREPRISE} » : impossible de savoir laquelle compléter.`,
        );
      await ajouter(tx, trouvees[0].id);
      if (ESSAI) throw new Annulation();
    },
    { timeout: 60_000 },
  );
  console.log(`✓ ${NOM_ENTREPRISE} complétée :`, ajouts);
} catch (erreur) {
  if (erreur instanceof Annulation) {
    console.log(
      `✓ Essai réussi, puis annulé (rien n'a été gardé). Aurait ajouté :`,
      ajouts,
    );
  } else if (erreur instanceof Refus) {
    console.error(`✗ ${erreur.message}`);
    process.exitCode = 1;
  } else {
    throw erreur;
  }
} finally {
  await prisma?.$disconnect();
}
