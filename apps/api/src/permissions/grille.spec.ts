import { Role } from '../generated/prisma/enums.js';
import { ACTIONS, type Action, actionsPermises, peut } from './grille.js';

const ROLES = [
  Role.EMPLOYE,
  Role.GESTIONNAIRE,
  Role.ADMINISTRATEUR,
  Role.COMPTABLE,
] as const;

// La grille validée (E : employé, G : gestionnaire, A : admin, C : comptable ; - : refusé).
// Changer un droit par défaut = changer cette ligne aussi : c'est voulu.
const GRILLE_VALIDEE: Record<Action, string> = {
  'stock.voir': 'E G A C',
  'mouvements.creer': 'E G A -',
  'mouvements.ajuster': 'E G A -',
  'mouvements.annuler': '- G A -',
  'mouvements.approuver': '- G A -',
  'articles.gerer': '- G A -',
  'emplacements.gerer': '- - A -',
  'comptages.participer': 'E G A -',
  'comptages.gerer': '- G A -',
  'fournisseurs.gerer': '- G A -',
  'commandes.gerer': '- G A -',
  'receptions.faire': 'E G A -',
  'factures.voir': 'E G A C',
  'factures.envoyer': 'E G A -',
  'factures.valider': 'E G A -',
  'couts.voir': '- G A C',
  'rapports.voir': '- G A C',
  'excel.importer': '- G A -',
  'excel.exporter': '- G A C',
  'journal.voir': '- - A C',
  'inventaire_fige.gerer': '- - A -',
  'entreprise.parametrer': '- - A -',
  'utilisateurs.gerer': '- - A -',
  'permissions.gerer': '- - A -',
  'support.autoriser': '- - A -',
  'donnees.exporter': '- - A -',
  'entreprise.fermer': '- - A -',
};

describe('Grille des permissions', () => {
  it('contient les 27 actions validées, ni plus ni moins', () => {
    expect(Object.keys(ACTIONS).sort()).toEqual(
      Object.keys(GRILLE_VALIDEE).sort(),
    );
  });

  it.each(Object.entries(GRILLE_VALIDEE))(
    'droits par défaut de %s : %s',
    (action, attendu) => {
      const obtenu = ROLES.map((role) =>
        peut(role, action) ? role[0] : '-',
      ).join(' ');
      expect(obtenu).toBe(attendu);
    },
  );

  it("héritage : le gestionnaire a tout ce qu'a l'employé, l'admin tout ce qu'a le gestionnaire", () => {
    for (const action of Object.keys(ACTIONS)) {
      if (peut(Role.EMPLOYE, action))
        expect(peut(Role.GESTIONNAIRE, action)).toBe(true);
      if (peut(Role.GESTIONNAIRE, action))
        expect(peut(Role.ADMINISTRATEUR, action)).toBe(true);
    }
  });
});

describe('peut', () => {
  it("un écart de l'entreprise remplace le défaut (ex. : les employés voient les coûts)", () => {
    const ecarts = [
      { role: Role.EMPLOYE, action: 'couts.voir', autorise: true },
    ];
    expect(peut(Role.EMPLOYE, 'couts.voir', ecarts)).toBe(true);
  });

  it('un écart ne touche que son rôle (pas ceux qui en héritent)', () => {
    const ecarts = [
      { role: Role.EMPLOYE, action: 'mouvements.ajuster', autorise: false },
    ];
    expect(peut(Role.EMPLOYE, 'mouvements.ajuster', ecarts)).toBe(false);
    expect(peut(Role.GESTIONNAIRE, 'mouvements.ajuster', ecarts)).toBe(true);
  });

  it("un verrou l'emporte sur tout écart", () => {
    const ecarts = [
      { role: Role.EMPLOYE, action: 'mouvements.approuver', autorise: true },
      {
        role: Role.ADMINISTRATEUR,
        action: 'utilisateurs.gerer',
        autorise: false,
      },
      {
        role: Role.ADMINISTRATEUR,
        action: 'permissions.gerer',
        autorise: false,
      },
    ];
    expect(peut(Role.EMPLOYE, 'mouvements.approuver', ecarts)).toBe(false);
    expect(peut(Role.ADMINISTRATEUR, 'utilisateurs.gerer', ecarts)).toBe(true);
    expect(peut(Role.ADMINISTRATEUR, 'permissions.gerer', ecarts)).toBe(true);
  });

  it.each([Role.EMPLOYE, Role.GESTIONNAIRE, Role.COMPTABLE])(
    'aucun écart ne donne à %s la gestion de l’équipe ou des droits (administrateur seulement)',
    (role) => {
      const ecarts = (['utilisateurs.gerer', 'permissions.gerer'] as const).map(
        (action) => ({ role, action, autorise: true }),
      );
      expect(peut(role, 'utilisateurs.gerer', ecarts)).toBe(false);
      expect(peut(role, 'permissions.gerer', ecarts)).toBe(false);
    },
  );

  it('refuse une action inconnue, même avec un écart (fermé par défaut)', () => {
    const ecarts = [
      { role: Role.ADMINISTRATEUR, action: 'action.retiree', autorise: true },
    ];
    expect(peut(Role.ADMINISTRATEUR, 'action.retiree', ecarts)).toBe(false);
    expect(peut(Role.ADMINISTRATEUR, 'constructor')).toBe(false); // clé héritée d'Object
  });
});

describe('actionsPermises', () => {
  it('liste les actions du rôle, écarts et verrous compris', () => {
    const ecarts = [
      { role: Role.COMPTABLE, action: 'stock.voir', autorise: false },
    ];
    expect(actionsPermises(Role.COMPTABLE, ecarts)).toEqual([
      'factures.voir',
      'couts.voir',
      'rapports.voir',
      'excel.exporter',
      'journal.voir',
    ]);
  });
});
