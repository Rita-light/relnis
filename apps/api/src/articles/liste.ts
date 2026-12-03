import { Prisma } from '../generated/prisma/client.js';
import type { ListerArticlesDto } from './dto/lister-articles.dto.js';

/** Une ligne de la liste, telle que la base la renvoie. */
interface LigneBrute {
  id: string;
  sku: string;
  nom: string;
  /** En texte, 2 décimales (colonne Decimal(12, 2)), comme montantTexte. */
  prixVente: string | null;
  /** Total de tous les emplacements, en unité de base. */
  stock: string;
  stockBas: boolean;
  archive: boolean;
  categorieId: string | null;
  categorieNom: string | null;
  /** La catégorie principale, si celle de l'article est une sous-catégorie. */
  parentId: string | null;
  parentNom: string | null;
  uniteId: string;
  uniteNom: string;
  uniteSymbole: string;
}

/** Stock total de l'article a (tous emplacements), 0 s'il n'a encore aucun mouvement. */
const STOCK_TOTAL = Prisma.sql`coalesce((SELECT sum(s.quantite) FROM soldes s WHERE s.article_id = a.id), 0)`;

/** %, _ et \ cherchés tels quels, pas comme jokers de ILIKE (« 50% » ne trouve pas tout). */
const echapperMotif = (texte: string) => texte.replace(/[\\%_]/g, '\\$&');

/**
 * Une page d'articles et leur nombre total. En SQL, car Prisma ne sait ni trier avec une
 * collation ni chercher sans accents. Les valeurs reçues passent toujours en paramètres
 * ($1, $2…), jamais collées dans la requête. Le RLS de la transaction garde l'entreprise.
 */
export const chercherArticles = async (
  tx: Prisma.TransactionClient,
  filtres: ListerArticlesDto,
) => {
  const conditions: Prisma.Sql[] = [];
  if (!filtres.archives) conditions.push(Prisma.sql`a.archive = false`);
  if (filtres.codeBarres) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM codes_barres cb WHERE cb.article_id = a.id AND cb.code = ${filtres.codeBarres}
    )`);
  }
  if (filtres.recherche) {
    // Sans index pour l'instant : unaccent n'est pas indexable tel quel, et quelques milliers
    // d'articles se parcourent en quelques millisecondes. Si les volumes grandissent : pg_trgm.
    const motif = `%${echapperMotif(filtres.recherche)}%`;
    conditions.push(Prisma.sql`(
      unaccent(a.nom) ILIKE unaccent(${motif})
      OR a.sku ILIKE ${motif}
      OR EXISTS (
        SELECT 1 FROM codes_barres cb WHERE cb.article_id = a.id AND cb.code ILIKE ${motif}
      )
    )`);
  }
  if (filtres.categorieId) {
    // Une catégorie principale inclut ses sous-catégories (2 niveaux au plus).
    conditions.push(Prisma.sql`a.categorie_id IN (
      SELECT id FROM categories
      WHERE id = ${filtres.categorieId}::uuid OR categorie_parent_id = ${filtres.categorieId}::uuid
    )`);
  }
  if (filtres.stockBas) {
    conditions.push(
      Prisma.sql`a.seuil_alerte IS NOT NULL AND ${STOCK_TOTAL} < a.seuil_alerte`,
    );
  }
  if (filtres.sansCategorie) {
    conditions.push(Prisma.sql`a.categorie_id IS NULL`);
  }
  const where =
    conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;

  const [{ total }] = await tx.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total FROM articles a ${where}`;

  // Colonne et sens pris parmi des valeurs fixes (le DTO n'accepte que celles-là), jamais du texte reçu.
  const colonne = Prisma.raw(filtres.tri === 'sku' ? 'a.sku' : 'a.nom');
  const sens = Prisma.raw(filtres.ordre === 'desc' ? 'DESC' : 'ASC');
  // Ordre français, nombres compris (« Zone 2 » avant « Zone 10 »), accents à la canadienne :
  // cote < côte < coté < côté (collation francais_naturel, fr-CA). Le SKU, unique, départage.
  const lignes = await tx.$queryRaw<LigneBrute[]>`
    SELECT a.id, a.sku, a.nom, a.prix_vente::text AS "prixVente", a.archive,
           (${STOCK_TOTAL})::text AS stock,
           coalesce(a.seuil_alerte IS NOT NULL AND ${STOCK_TOTAL} < a.seuil_alerte, false) AS "stockBas",
           c.id AS "categorieId", c.nom AS "categorieNom",
           p.id AS "parentId", p.nom AS "parentNom",
           u.id AS "uniteId", u.nom AS "uniteNom", u.symbole AS "uniteSymbole"
    FROM articles a
    JOIN unites u ON u.id = a.unite_base_id
    LEFT JOIN categories c ON c.id = a.categorie_id
    LEFT JOIN categories p ON p.id = c.categorie_parent_id
    ${where}
    ORDER BY ${colonne} COLLATE francais_naturel ${sens}, a.sku COLLATE francais_naturel ${sens}
    LIMIT ${filtres.parPage} OFFSET ${(filtres.page - 1) * filtres.parPage}`;

  return {
    articles: lignes.map((l) => ({
      id: l.id,
      sku: l.sku,
      nom: l.nom,
      categorie:
        l.categorieId === null
          ? null
          : {
              id: l.categorieId,
              nom: l.categorieNom,
              parent:
                l.parentId === null
                  ? null
                  : { id: l.parentId, nom: l.parentNom },
            },
      uniteBase: { id: l.uniteId, nom: l.uniteNom, symbole: l.uniteSymbole },
      prixVente: l.prixVente,
      stock: new Prisma.Decimal(l.stock).toFixed(),
      stockBas: l.stockBas,
      archive: l.archive,
    })),
    total,
    page: filtres.page,
    parPage: filtres.parPage,
  };
};
