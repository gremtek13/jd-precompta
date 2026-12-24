import { beforeEach, describe, expect, it, vi } from 'vitest'

// LA LECTURE AU DÉPÔT (BOR6, troisième partie, 27/11/2026) : de la réponse d'extract-piece à ce que lisent les deux chemins du
// dépôt, par le vrai `extractPiece` et le vrai `codeDeLErreurFonction`, sur un faux client dont `invoke` rend ce que rend
// supabase-js — une erreur dont `context` est la Response brute, jamais lue (lib/invokeErreur.ts).

const etat = { reponse: null as Response | null, donnees: null as unknown, panne: false, appels: 0 }

vi.mock('./supabase', () => ({
  supabase: {
    functions: {
      invoke: async () => {
        etat.appels += 1
        if (etat.panne) throw new Error('réseau coupé')
        if (etat.reponse) return { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: etat.reponse }) }
        return { data: etat.donnees, error: null }
      },
    },
  },
}))

const { estUnNumeroDeSecuriteSocialeLu, lireAuDepot } = await import('./lectureAuDepot')
const { CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU } = await import('./refusDesNumerosDeSecuriteSociale')
const { extractPiece, CODE_D_UN_BORDEREAU_LU } = await import('./extraction')

const PHRASE = "Ce document a la forme d'un bordereau de télétransmission : il porte des noms de patients."
const pdf = () => new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' })

beforeEach(() => {
  etat.reponse = null
  etat.donnees = { classification: 'facture', date_piece: '2026-03-10', tiers: 'EDF', montant_ttc: 120, confiance: 'haute' }
  etat.panne = false
  etat.appels = 0
})

describe('lireAuDepot', () => {
  it('le code d’extract-piece est celui que lit le navigateur', () => {
    expect(CODE_D_UN_BORDEREAU_LU).toBe('bordereau')
  })

  it('une lecture rendue : « lue », avec ce qu’elle a lu', async () => {
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'lue', extraction: etat.donnees })
  })

  it('un 422 qui porte le code `bordereau` : « bordereau », et la phrase reste lisible par les autres appelants', async () => {
    etat.reponse = Response.json({ error: PHRASE, code: 'bordereau' }, { status: 422 })
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'bordereau' })
    etat.reponse = Response.json({ error: PHRASE, code: 'bordereau' }, { status: 422 })
    await expect(extractPiece(pdf(), 'scan.pdf')).rejects.toMatchObject({ message: PHRASE, code: 'bordereau' })
  })

  // PATIENT-DOC-Q1 (A) : le code d'un document qui porte un numéro de sécurité sociale, reconnu quel que soit le drapeau (le refus
  // n'arrive que d'une extract-piece levée) ; la phrase reste celle de la fonction pour les autres appelants.
  it('un 422 qui porte le code `numero_de_securite_sociale` : rien de déposé, et ni « bordereau » ni « ratee »', async () => {
    const phrase = 'Ce document porte un numéro de sécurité sociale.'
    expect(CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU).toBe('numero_de_securite_sociale')
    etat.reponse = Response.json({ error: phrase, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, { status: 422 })
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'numero_de_securite_sociale' })
    etat.reponse = Response.json({ error: phrase, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, { status: 422 })
    await expect(extractPiece(pdf(), 'scan.pdf')).rejects.toMatchObject({ message: phrase, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU })
    expect(estUnNumeroDeSecuriteSocialeLu({ code: 'numero_de_securite_sociale' })).toBe(true)
    for (const autre of [{ code: 'bordereau' }, { code: 'NUMERO_DE_SECURITE_SOCIALE' }, null, 'numero_de_securite_sociale', {}]) {
      expect(estUnNumeroDeSecuriteSocialeLu(autre), JSON.stringify(autre)).toBe(false)
    }
  })

  it('tout autre refus, un corps sans code, un corps illisible ou une panne : « ratee », jamais « bordereau »', async () => {
    etat.reponse = Response.json({ error: 'Fichier vide.' }, { status: 400 })
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'ratee' })
    etat.reponse = Response.json({ error: PHRASE, code: 'autre' }, { status: 422 })
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'ratee' })
    etat.reponse = new Response('<html>délai</html>', { status: 504 })
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'ratee' })
    etat.reponse = null
    etat.panne = true
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'ratee' })
    etat.panne = false
    etat.donnees = { error: 'illisible' }
    expect(await lireAuDepot(pdf(), 'scan.pdf')).toEqual({ etat: 'ratee' })
  })
})

// UNE PHOTO DE PLUS DE 10 MIO QUE LE NAVIGATEUR N'A PAS REDÉCODÉE (relecture adverse du dépôt depuis un iPhone, 19/12/2026) : elle
// partait entière vers un 413 d'extract-piece, par le réseau du téléphone. Rien ne part ; le dépôt la tient pour une lecture ratée.
// Ici, sans `createImageBitmap` (node), la normalisation rend l'image telle quelle, comme un navigateur qui ne sait pas la lire.
describe('une image trop lourde pour la lecture', () => {
  const photo = (taille: number) => {
    const f = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'image.jpg', { type: 'image/jpeg' })
    Object.defineProperty(f, 'size', { value: taille })
    return f
  }

  it('au-delà de 10 Mio, aucun appel : l’erreur le dit, et la lecture au dépôt est « ratee »', async () => {
    await expect(extractPiece(photo(12 * 1024 * 1024), 'image.jpg')).rejects.toThrow(/10 Mo que la lecture automatique accepte/)
    expect(await lireAuDepot(photo(10 * 1024 * 1024 + 1), 'image.jpg')).toEqual({ etat: 'ratee' })
    expect(etat.appels).toBe(0)
  })

  it('à 10 Mio tout juste, elle part comme hier', async () => {
    expect(await lireAuDepot(photo(10 * 1024 * 1024), 'image.jpg')).toEqual({ etat: 'lue', extraction: etat.donnees })
    expect(etat.appels).toBe(1)
  })
})
