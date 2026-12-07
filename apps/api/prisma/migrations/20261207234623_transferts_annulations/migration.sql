-- AlterTable
ALTER TABLE "mouvements" ADD COLUMN     "numero_transfert" VARCHAR(20);

-- CreateTable
CREATE TABLE "annulations" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "mouvement_original_id" UUID NOT NULL,
    "mouvement_inverse_id" UUID NOT NULL,
    "motif" VARCHAR(500) NOT NULL,
    "auteur_id" UUID NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "annulations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "annulations_mouvement_original_id_entreprise_id_key" ON "annulations"("mouvement_original_id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "annulations_mouvement_inverse_id_entreprise_id_key" ON "annulations"("mouvement_inverse_id", "entreprise_id");

-- CreateIndex
CREATE INDEX "mouvements_entreprise_id_numero_transfert_idx" ON "mouvements"("entreprise_id", "numero_transfert");

-- AddForeignKey
ALTER TABLE "annulations" ADD CONSTRAINT "annulations_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "annulations" ADD CONSTRAINT "annulations_mouvement_original_id_entreprise_id_fkey" FOREIGN KEY ("mouvement_original_id", "entreprise_id") REFERENCES "mouvements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "annulations" ADD CONSTRAINT "annulations_mouvement_inverse_id_entreprise_id_fkey" FOREIGN KEY ("mouvement_inverse_id", "entreprise_id") REFERENCES "mouvements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "annulations" ADD CONSTRAINT "annulations_auteur_id_entreprise_id_fkey" FOREIGN KEY ("auteur_id", "entreprise_id") REFERENCES "utilisateurs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Écrit à la main (étape 6). L'API vérifie tout d'abord, avec des messages clairs ; la base est le filet.

-- Un transfert, et lui seul, porte un numéro TR.
ALTER TABLE mouvements ADD CONSTRAINT mouvements_numero_transfert CHECK (
  (type = 'TRANSFERT') = (numero_transfert IS NOT NULL)
  AND (numero_transfert IS NULL OR numero_transfert ~ '^TR-[0-9]{4}-[0-9]{6,}$')
);
-- Le sens suit le type ; un ajustement, une ligne de transfert ou une annulation vont dans les deux sens.
ALTER TABLE mouvements DROP CONSTRAINT mouvements_sens;
ALTER TABLE mouvements ADD CONSTRAINT mouvements_sens CHECK (
  (type IN ('ENTREE', 'STOCK_INITIAL') AND quantite > 0)
  OR (type = 'SORTIE' AND quantite < 0)
  OR type IN ('AJUSTEMENT', 'TRANSFERT', 'ANNULATION')
);
ALTER TABLE annulations ADD CONSTRAINT annulations_motif CHECK (btrim(motif) <> '');
ALTER TABLE annulations ADD CONSTRAINT annulations_deux_mouvements CHECK (mouvement_original_id <> mouvement_inverse_id);

-- À la fin de la transaction : un transfert a ses deux lignes (même article, deux emplacements, quantités
-- opposées) ; un mouvement d'annulation est relié à celui qu'il annule.
CREATE FUNCTION verifier_mouvements_lies() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type = 'TRANSFERT' AND (
    SELECT count(*) <> 2 OR sum(quantite) <> 0 OR count(DISTINCT article_id) <> 1 OR count(DISTINCT emplacement_id) <> 2
    FROM mouvements WHERE entreprise_id = NEW.entreprise_id AND numero_transfert = NEW.numero_transfert
  ) THEN
    RAISE EXCEPTION 'transfert % : deux lignes opposées du même article, entre deux emplacements', NEW.numero_transfert
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.type = 'ANNULATION' AND NOT EXISTS (
    SELECT 1 FROM annulations WHERE entreprise_id = NEW.entreprise_id AND mouvement_inverse_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'annulation % : pas de lien vers le mouvement annulé', NEW.numero USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER mouvements_lies AFTER INSERT ON mouvements
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verifier_mouvements_lies();

-- Une annulation relie un mouvement à son inverse exact : même article, même emplacement, quantité opposée.
CREATE FUNCTION verifier_annulation() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  original mouvements%ROWTYPE;
  inverse mouvements%ROWTYPE;
BEGIN
  SELECT * INTO original FROM mouvements WHERE id = NEW.mouvement_original_id AND entreprise_id = NEW.entreprise_id;
  SELECT * INTO inverse FROM mouvements WHERE id = NEW.mouvement_inverse_id AND entreprise_id = NEW.entreprise_id;
  IF original.type = 'ANNULATION' OR inverse.type <> 'ANNULATION'
     OR inverse.article_id <> original.article_id OR inverse.emplacement_id <> original.emplacement_id
     OR inverse.quantite <> -original.quantite THEN
    RAISE EXCEPTION 'annulation : l''inverse doit compenser exactement le mouvement annulé' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER annulations_coherentes BEFORE INSERT ON annulations
  FOR EACH ROW EXECUTE FUNCTION verifier_annulation();

-- Comme les mouvements : ajout seulement, même pour le propriétaire des tables.
CREATE FUNCTION refuser_modification_annulation() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'annulations : ajout seulement (% refusé)', TG_OP USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER annulations_ajout_seulement BEFORE UPDATE OR DELETE ON annulations
  FOR EACH ROW EXECUTE FUNCTION refuser_modification_annulation();
CREATE TRIGGER annulations_pas_de_vidage BEFORE TRUNCATE ON annulations
  FOR EACH STATEMENT EXECUTE FUNCTION refuser_modification_annulation();

-- Isolation entre entreprises, comme les autres tables.
ALTER TABLE annulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE annulations FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON annulations
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

-- Droits : lecture et ajout seulement (une annulation ne s'annule pas et ne se modifie pas).
GRANT SELECT, INSERT ON annulations TO relnis_app;
