import type { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, SECRET_RETIRE, sansSecrets } from './journal.js';

// Fausse transaction : garde ce qui serait écrit dans journal_audit.
const fausseTransaction = () => {
  const createMany = vi.fn(async () => ({ count: 1 }));
  const tx = {
    journalAudit: { createMany },
  } as unknown as Prisma.TransactionClient;
  const ecrit = () =>
    (createMany.mock.calls[0] as unknown as [{ data: object[] }])[0].data[0];
  return { tx, ecrit };
};

describe('enregistrerAuJournal', () => {
  it("inscrit l'entrée avec sa provenance", async () => {
    const { tx, ecrit } = fausseTransaction();
    await enregistrerAuJournal(
      tx,
      {
        entrepriseId: 'e1',
        utilisateurId: 'u1',
        role: 'ADMINISTRATEUR',
        action: 'auth.connexion',
        tableConcernee: 'sessions',
        ligneId: 's1',
      },
      { adresseIp: '203.0.113.7', appareil: 'Firefox' },
    );

    expect(ecrit()).toEqual({
      entrepriseId: 'e1',
      utilisateurId: 'u1',
      role: 'ADMINISTRATEUR',
      action: 'auth.connexion',
      tableConcernee: 'sessions',
      ligneId: 's1',
      valeurAvant: undefined,
      valeurApres: undefined,
      adresseIp: '203.0.113.7',
      appareil: 'Firefox',
    });
  });

  it('retire les secrets des valeurs avant et après', async () => {
    const { tx, ecrit } = fausseTransaction();
    await enregistrerAuJournal(tx, {
      entrepriseId: 'e1',
      action: 'auth.mot_de_passe_reinitialise',
      valeurAvant: { motDePasseHache: 'ancien' },
      valeurApres: { motDePasseHache: 'nouveau', courriel: 'a@exemple.ca' },
    });

    expect(ecrit()).toMatchObject({
      valeurAvant: { motDePasseHache: SECRET_RETIRE },
      valeurApres: { motDePasseHache: SECRET_RETIRE, courriel: 'a@exemple.ca' },
    });
  });

  it('coupe un appareil ou une adresse trop longs plutôt que de faire échouer l’action', async () => {
    const { tx, ecrit } = fausseTransaction();
    await enregistrerAuJournal(
      tx,
      { entrepriseId: 'e1', action: 'auth.connexion' },
      { adresseIp: '1'.repeat(60), appareil: 'x'.repeat(400) },
    );

    expect(ecrit()).toMatchObject({
      adresseIp: '1'.repeat(45),
      appareil: 'x'.repeat(255),
    });
  });
});

describe('sansSecrets', () => {
  it('masque les secrets à toute profondeur, garde le reste', () => {
    const utilisateur = {
      courriel: 'a@exemple.ca',
      motDePasseHache: '$argon2id$…',
      secret2fa: 'ABC',
      sessions: [{ jetonRenouvellementHache: 'h', appareil: 'Firefox' }],
      jetons: [{ type: 'MOT_DE_PASSE' }],
      codesSecours: [{ codeHache: 'c', utiliseLe: null }], // attrapé par « hache » seulement
    };

    expect(sansSecrets(utilisateur)).toEqual({
      courriel: 'a@exemple.ca',
      motDePasseHache: SECRET_RETIRE,
      secret2fa: SECRET_RETIRE,
      sessions: [
        { jetonRenouvellementHache: SECRET_RETIRE, appareil: 'Firefox' },
      ],
      jetons: SECRET_RETIRE,
      codesSecours: [{ codeHache: SECRET_RETIRE, utiliseLe: null }],
    });
  });

  it('écrit les dates en texte (JSON) et ne modifie pas la valeur d’origine', () => {
    const origine = { creeLe: new Date('2026-11-30T12:00:00Z'), jeton: 'j' };

    expect(sansSecrets(origine)).toEqual({
      creeLe: '2026-11-30T12:00:00.000Z',
      jeton: SECRET_RETIRE,
    });
    expect(origine.jeton).toBe('j');
  });
});
