/*
  Warnings:

  - A unique constraint covering the columns `[id,entreprise_id]` on the table `utilisateurs` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "journal_audit" DROP CONSTRAINT "journal_audit_utilisateur_id_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "utilisateurs_id_entreprise_id_key" ON "utilisateurs"("id", "entreprise_id");

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_utilisateur_id_entreprise_id_fkey" FOREIGN KEY ("utilisateur_id", "entreprise_id") REFERENCES "utilisateurs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
