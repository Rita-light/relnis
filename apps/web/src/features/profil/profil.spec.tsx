import { screen } from '@testing-library/react'
import { choisirTheme } from '@/app/theme'
import i18n from '@/i18n/i18n'
import { afficherApp, MARIE, repondre, simulerApi } from '@/test/outils'

const estSombre = () => document.documentElement.classList.contains('dark')

// Fausse API : le profil renvoyé intègre ce qui a été envoyé (comme la vraie).
const avecProfil = (profil = MARIE, autres = {}) =>
  simulerApi({
    'GET /auth/moi': () => repondre(200, profil),
    'PATCH /auth/moi': (corps) => repondre(200, { ...profil, ...(corps as object) }),
    ...autres,
  })

// Chaque test part du mode « système » et du français.
afterEach(async () => {
  choisirTheme('SYSTEME')
  await i18n.changeLanguage('fr')
})

describe('Mon profil', () => {
  it('s’ouvre depuis le menu du profil', async () => {
    avecProfil()
    const { utilisateur } = afficherApp('/')

    await utilisateur.click(await screen.findByRole('button', { name: 'Compte de Marie Tremblay' }))
    await utilisateur.click(await screen.findByRole('menuitem', { name: 'Mon profil' }))

    expect(await screen.findByRole('heading', { name: 'Mon profil', level: 1 })).toBeInTheDocument()
  })

  it('enregistre prénom et nom ; la barre du haut suit tout de suite', async () => {
    const api = avecProfil()
    const { utilisateur } = afficherApp('/profil')

    const prenom = await screen.findByLabelText('Prénom')
    await utilisateur.clear(prenom)
    await utilisateur.type(prenom, '  Marion ')
    await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Vos informations sont enregistrées.')).toBeInTheDocument()
    expect(api.dernierCorps('PATCH /auth/moi')).toEqual({ prenom: 'Marion', nom: 'Tremblay' })
    expect(screen.getByRole('button', { name: 'Compte de Marion Tremblay' })).toBeInTheDocument()
  })

  it('le mode sombre s’applique tout de suite et est enregistré ; le mode clair aussi', async () => {
    const api = avecProfil()
    const { utilisateur } = afficherApp('/profil')

    await utilisateur.click(await screen.findByRole('radio', { name: 'Sombre' }))
    expect(estSombre()).toBe(true)
    expect(api.dernierCorps('PATCH /auth/moi')).toEqual({ theme: 'SOMBRE' })
    expect(localStorage.getItem('relnis-theme')).toBe('SOMBRE') // prochaine ouverture : déjà sombre

    await utilisateur.click(screen.getByRole('radio', { name: 'Clair' }))
    expect(estSombre()).toBe(false)
    expect(screen.getByRole('radio', { name: 'Clair' })).toBeChecked()
  })

  it('si l’API refuse, on revient au mode enregistré et l’erreur s’affiche', async () => {
    avecProfil(MARIE, { 'PATCH /auth/moi': () => repondre(503, { code: 'SERVICE_INDISPONIBLE' }) })
    const { utilisateur } = afficherApp('/profil')

    await utilisateur.click(await screen.findByRole('radio', { name: 'Sombre' }))

    expect(await screen.findByText(/Le service est momentanément indisponible/)).toHaveAttribute('role', 'alert')
    expect(estSombre()).toBe(false)
    expect(screen.getByRole('radio', { name: "Comme l'appareil" })).toBeChecked()
  })

  it('à la connexion, le mode et la langue du profil s’appliquent', async () => {
    avecProfil({ ...MARIE, theme: 'SOMBRE', langue: 'en' })
    afficherApp('/')

    expect(await screen.findByRole('heading', { name: 'Hello Marie' })).toBeInTheDocument()
    expect(estSombre()).toBe(true)
  })

  it('la langue choisie dans la barre du haut est enregistrée dans le profil', async () => {
    const api = avecProfil()
    const { utilisateur } = afficherApp('/')

    await utilisateur.click(await screen.findByRole('button', { name: 'Langue : Français' }))
    await utilisateur.click(await screen.findByRole('menuitemradio', { name: 'English' }))

    expect(await screen.findByRole('heading', { name: 'Hello Marie' })).toBeInTheDocument()
    await vi.waitFor(() => expect(api.dernierCorps('PATCH /auth/moi')).toEqual({ langue: 'en' }))
  })

  describe('mot de passe', () => {
    const remplir = async (utilisateur: ReturnType<typeof afficherApp>['utilisateur'], actuel: string) => {
      await utilisateur.type(await screen.findByLabelText('Mot de passe actuel'), actuel)
      await utilisateur.type(screen.getByLabelText('Nouveau mot de passe'), 'une phrase vraiment solide pour 2027')
      await utilisateur.click(screen.getByRole('button', { name: 'Changer le mot de passe' }))
    }

    it('changé : message avec les autres sessions fermées, champs vidés', async () => {
      const api = avecProfil(MARIE, {
        'POST /auth/moi/mot-de-passe': () => repondre(200, { motDePasseModifie: true, autresSessionsFermees: 2 }),
      })
      const { utilisateur } = afficherApp('/profil')

      await remplir(utilisateur, 'mon-ancien-mot-de-passe')

      expect(await screen.findByText(/Vos autres sessions ouvertes \(2\) ont été fermées/)).toBeInTheDocument()
      expect(api.dernierCorps('POST /auth/moi/mot-de-passe')).toEqual({
        motDePasseActuel: 'mon-ancien-mot-de-passe',
        nouveauMotDePasse: 'une phrase vraiment solide pour 2027',
      })
      expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('')
    })

    it('mot de passe actuel incorrect : le message va sous ce champ', async () => {
      avecProfil(MARIE, {
        'POST /auth/moi/mot-de-passe': () => repondre(400, { code: 'MOT_DE_PASSE_ACTUEL_INCORRECT' }),
      })
      const { utilisateur } = afficherApp('/profil')

      await remplir(utilisateur, 'pas-le-bon')

      expect(await screen.findByText('Le mot de passe actuel est incorrect.')).toBeInTheDocument()
      expect(screen.getByLabelText('Mot de passe actuel')).toHaveFocus()
    })
  })
})
