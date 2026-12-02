import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import { DOSSIER_MODELES } from './dossier-modeles.js';

// Logo joint au courriel et affiché par <img src="cid:logo"> (les messageries bloquent souvent le SVG).
const LOGO = { path: join(DOSSIER_MODELES, 'logo.png'), cid: 'logo' };

/** Rédige et envoie les courriels (modèles dans ./modeles ; Mailpit en local, Brevo pour un vrai envoi). */
@Injectable()
export class CourrielsService {
  constructor(
    private readonly mailer: Mailer,
    private readonly config: ConfigService,
  ) {}

  /** Lien pour confirmer l'adresse courriel. */
  async envoyerVerification(
    destinataire: { courriel: string; prenom: string },
    jeton: string,
    dureeHeures: number,
  ) {
    const lien = `${this.config.getOrThrow<string>('URL_WEB')}/verifier-courriel?jeton=${jeton}`;

    // Les valeurs du contexte sont échappées par le modèle : un prénom piégé ne peut pas injecter de HTML.
    await this.mailer.send({
      to: destinataire.courriel,
      subject: 'Confirmez votre adresse courriel',
      template: 'verification-courriel',
      context: { prenom: destinataire.prenom, lien, dureeHeures },
      attachments: [LOGO],
    });
  }

  /** Invitation à rejoindre une entreprise : le lien mène à la page où l'on crée son compte. */
  async envoyerInvitation(
    courriel: string,
    invitation: { entreprise: string; invitant: string; role: string },
    jeton: string,
    dureeJours: number,
  ) {
    const lien = `${this.config.getOrThrow<string>('URL_WEB')}/invitation?jeton=${jeton}`;
    // Noms saisis par des personnes : sur une seule ligne dans le sujet (un saut de ligne n'y a pas sa place).
    const uneLigne = (texte: string) => texte.replace(/\s+/g, ' ').trim();

    await this.mailer.send({
      to: courriel,
      subject: `Invitation à rejoindre ${uneLigne(invitation.entreprise)} sur Relnis`,
      template: 'invitation',
      context: { ...invitation, lien, dureeJours },
      attachments: [LOGO],
    });
  }

  /** Lien pour choisir un nouveau mot de passe. */
  async envoyerReinitialisation(
    destinataire: { courriel: string; prenom: string },
    jeton: string,
    dureeMinutes: number,
  ) {
    const lien = `${this.config.getOrThrow<string>('URL_WEB')}/nouveau-mot-de-passe?jeton=${jeton}`;

    await this.mailer.send({
      to: destinataire.courriel,
      subject: 'Réinitialiser votre mot de passe',
      template: 'reinitialisation-mot-de-passe',
      context: { prenom: destinataire.prenom, lien, dureeMinutes },
      attachments: [LOGO],
    });
  }
}
