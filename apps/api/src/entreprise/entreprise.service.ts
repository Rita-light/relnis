import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { montantTexte } from '../commun/montants.js';
import type { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ModifierEntrepriseDto } from './dto/modifier-entreprise.dto.js';

/** Paramètres renvoyés par GET et PATCH /entreprise. */
const PARAMETRES = {
  id: true,
  nom: true,
  adresse: true,
  pays: true,
  region: true,
  langue: true,
  fuseauHoraire: true,
  devise: true,
  methodeValorisation: true,
  seuilApprobation: true,
  stockNegatifAutorise: true,
  finExerciceMois: true,
  finExerciceJour: true,
  // Un seul suffit : méthode de coût et devise sont verrouillées dès le premier mouvement.
  mouvements: { select: { id: true }, take: 1 },
} satisfies Prisma.EntrepriseSelect;

/** Les paramètres tels que l'API les envoie : le seuil en texte (ex. « 100.00 ») ; verrouille : des mouvements existent. */
const presenter = ({
  mouvements,
  ...entreprise
}: Prisma.EntrepriseGetPayload<{ select: typeof PARAMETRES }>) => ({
  ...entreprise,
  seuilApprobation: montantTexte(entreprise.seuilApprobation),
  verrouille: mouvements.length > 0,
});

/** Paramètres de l'entreprise de la personne connectée (le RLS cache les autres). */
@Injectable()
export class EntrepriseService {
  constructor(private readonly prisma: PrismaService) {}

  lire({ entrepriseId }: UtilisateurConnecte) {
    return this.prisma.avecEntreprise(entrepriseId, async (tx) =>
      presenter(
        await tx.entreprise.findUniqueOrThrow({
          where: { id: entrepriseId },
          select: PARAMETRES,
        }),
      ),
    );
  }

  /** Seuls les champs qui changent sont écrits et journalisés. */
  modifier(
    utilisateur: UtilisateurConnecte,
    dto: ModifierEntrepriseDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    return this.prisma.avecEntreprise(entrepriseId, async (tx) => {
      // Verrou exclusif avant de chercher un mouvement : un premier mouvement en cours se termine d'abord.
      await tx.$executeRaw`SELECT 1 FROM entreprises WHERE id = ${entrepriseId}::uuid FOR UPDATE`;
      const avant = presenter(
        await tx.entreprise.findUniqueOrThrow({
          where: { id: entrepriseId },
          select: PARAMETRES,
        }),
      );
      // Le DTO a déjà écrit le seuil comme la réponse (« 250 » → « 250.00 ») : on compare tel quel.
      const changes = (
        Object.keys(dto) as (keyof ModifierEntrepriseDto)[]
      ).filter(
        (champ) => dto[champ] !== undefined && dto[champ] !== avant[champ],
      );
      if (changes.length === 0) return avant; // rien à écrire, rien à journaliser
      // Verrouillées dès le premier mouvement (la base le refuse aussi).
      if (
        changes.some((c) => c === 'methodeValorisation' || c === 'devise') &&
        (await tx.mouvement.findFirst({ select: { id: true } }))
      ) {
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'VALORISATION_VERROUILLEE',
          'La méthode de coût et la devise ne changent plus : des mouvements existent',
        );
      }

      const nouveau = Object.fromEntries(changes.map((c) => [c, dto[c]]));
      const apres = await tx.entreprise.update({
        where: { id: entrepriseId },
        data: nouveau,
        select: PARAMETRES,
      });
      await enregistrerAuJournal(
        tx,
        {
          entrepriseId,
          utilisateurId: utilisateur.id,
          role: utilisateur.role,
          action: 'entreprise.parametres_modifies',
          tableConcernee: 'entreprises',
          ligneId: entrepriseId,
          valeurAvant: Object.fromEntries(changes.map((c) => [c, avant[c]])),
          valeurApres: nouveau,
        },
        provenance,
      );
      return presenter(apres);
    });
  }
}
