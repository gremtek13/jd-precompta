import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { deposerEtPublierUnDocument } from './documentsEtDemandesEcriture'
import { FORME_CHEMIN_D_UN_DOCUMENT_DU_CABINET } from './bornesStockage'
import { REFUS } from './documentsEtDemandes'

// Déposer puis publier un document du cabinet (étape B3a) : la saisie et le fichier jugés AVANT tout envoi ; le fichier dans
// le seau privé sous `<dossier>/<document>/<empreinte>.<ext>`, jamais sous son nom ; puis la fonction de la base, avec le
// MÊME identifiant et le MÊME chemin ; un dépôt refusé ne publie rien ; une publication refusée se dit, le fichier déposé.

const faux = vi.hoisted(() => ({
  depots: [] as { seau: string; chemin: string; corps: Blob; options: Record<string, unknown> }[],
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  erreurDuDepot: null as unknown,
  erreurDeLaBase: null as unknown,
  // Les retraits demandés au stockage, et ce qu'il en rend : les noms retirés (le chef du cabinet, que la policy du seau
  // admet), une liste vide (un membre de l'équipe, qu'elle n'admet pas), ou une erreur.
  retraits: [] as { seau: string; chemins: string[] }[],
  retraitRendu: 'retire' as 'retire' | 'rien' | 'erreur',
}))

vi.mock('./supabase', () => ({
  supabase: {
    storage: {
      from: (seau: string) => ({
        upload: (chemin: string, corps: Blob, options: Record<string, unknown>) => {
          faux.depots.push({ seau, chemin, corps, options })
          return Promise.resolve({ data: faux.erreurDuDepot ? null : { path: chemin }, error: faux.erreurDuDepot })
        },
        remove: (chemins: string[]) => {
          faux.retraits.push({ seau, chemins })
          if (faux.retraitRendu === 'erreur') return Promise.resolve({ data: null, error: { message: 'stockage indisponible' } })
          return Promise.resolve({ data: faux.retraitRendu === 'retire' ? chemins.map((name) => ({ name })) : [], error: null })
        },
      }),
    },
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return Promise.resolve(faux.erreurDeLaBase
        ? { data: null, error: faux.erreurDeLaBase }
        : { data: { id: args.p_document_id, titre: args.p_titre }, error: null })
    },
  },
}))

afterEach(() => {
  faux.depots = []; faux.appels = []; faux.erreurDuDepot = null; faux.erreurDeLaBase = null; faux.retraits = []; faux.retraitRendu = 'retire'
})

const PDF = new TextEncoder().encode('%PDF-1.7\nun contenu fictif')
const fichier = (nom: string, octets: Uint8Array<ArrayBuffer> = PDF, type = 'application/pdf') => new File([octets], nom, { type })
const saisie = { titre: 'Liasse 2025', nature: 'liasse', exercice: 2025 }
const DOSSIER = '11111111-2222-4333-8444-555555555555'

describe('déposer puis publier un document du cabinet', () => {
  it('le fichier sous son empreinte, puis la fonction avec le même identifiant et le même chemin', async () => {
    const issue = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('liasse de Dupont.pdf'))
    expect(issue.ok).toBe(true)
    expect(faux.depots).toHaveLength(1)
    const { seau, chemin, corps, options } = faux.depots[0]
    expect(seau).toBe('documents-cabinet')
    expect(FORME_CHEMIN_D_UN_DOCUMENT_DU_CABINET.test(chemin)).toBe(true)
    expect(chemin).not.toContain('Dupont')
    const empreinte = createHash('sha256').update(PDF).digest('hex')
    expect(chemin.startsWith(`${DOSSIER}/`)).toBe(true)
    expect(chemin.endsWith(`/${empreinte}.pdf`)).toBe(true)
    expect(corps.type).toBe('application/pdf')
    expect(options).toEqual({ upsert: false, contentType: 'application/pdf' })
    expect(faux.appels).toEqual([{ nom: 'publier_document_du_cabinet', args: {
      p_dossier_id: DOSSIER, p_document_id: chemin.split('/')[1], p_titre: 'Liasse 2025', p_nature: 'liasse', p_exercice: 2025,
      p_nom_fichier: 'liasse de Dupont.pdf', p_chemin: chemin,
    } }])
  })

  it('une saisie ou un fichier refusés ne partent pas : rien n’est déposé, rien n’est appelé', async () => {
    expect(await deposerEtPublierUnDocument(DOSSIER, { ...saisie, titre: '  ' }, fichier('a.pdf'))).toEqual({ ok: false, message: REFUS.titre })
    expect(await deposerEtPublierUnDocument(DOSSIER, { ...saisie, exercice: 1999 }, fichier('a.pdf'))).toEqual({ ok: false, message: REFUS.exercice })
    const svg = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf', new TextEncoder().encode('<svg/>')))
    expect(svg.ok === false && svg.message).toContain('un document mis à disposition se dépose en PDF, JPEG ou PNG')
    expect(faux.depots).toHaveLength(0)
    expect(faux.appels).toHaveLength(0)
  })

  it('un dépôt refusé ne publie rien ; une publication refusée se dit, le fichier déposé', async () => {
    faux.erreurDuDepot = { message: 'Payload too large' }
    const depot = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(depot).toEqual({ ok: false, message: 'Le fichier n’est pas déposé : Payload too large.' })
    expect(faux.appels).toHaveLength(0)
    faux.erreurDuDepot = null
    faux.erreurDeLaBase = { message: REFUS.fichierInadmis, code: '22023' }
    const publication = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(publication).toEqual({ ok: false, message: `Le document n’est pas publié : ${REFUS.fichierInadmis}` })
  })
})

// LE FICHIER D'UNE PUBLICATION REFUSÉE (relecture du 12/12/2026, DEPOT-CABINET-Q1 (A)) : il restait dans le seau sans ligne. Il se
// retire sur un refus RENDU par la base seulement, le retrait vérifié sur ce que le stockage rend ; un fichier resté se dit ; une
// publication sans réponse ne retire rien — le document a peut-être été publié.
describe('le fichier d’une publication refusée', () => {
  const refuser = () => { faux.erreurDeLaBase = { message: REFUS.fichierInadmis, code: '22023' } }

  it('un refus rendu par la base retire le fichier déposé, du seau des documents, et rien ne se dit de plus', async () => {
    refuser()
    const issue = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(faux.retraits).toEqual([{ seau: 'documents-cabinet', chemins: [faux.depots[0].chemin] }])
    expect(issue).toEqual({ ok: false, message: `Le document n’est pas publié : ${REFUS.fichierInadmis}` })
  })

  it('un retrait que le stockage ne rend pas (un membre de l’équipe, que la policy du seau n’admet pas) dit le fichier resté', async () => {
    refuser()
    faux.retraitRendu = 'rien'
    const issue = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(faux.retraits).toHaveLength(1)
    expect(issue).toEqual({ ok: false, message: `Le document n’est pas publié : ${REFUS.fichierInadmis} Le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne.` })
    faux.retraitRendu = 'erreur'
    const erreur = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(erreur.ok === false && erreur.message).toContain('Le fichier envoyé n’a pas pu être retiré')
  })

  it('une publication sans réponse (aucun code) ne retire rien, et le dit', async () => {
    faux.erreurDeLaBase = { message: 'Failed to fetch' }
    const issue = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
    expect(faux.retraits).toEqual([])
    // Une coupure ne dit pas « n’est pas publié » : elle ne le sait pas (relecture du 12/12/2026).
    expect(issue).toEqual({ ok: false, incertaine: true, message: 'La connexion à internet s’est coupée. Faute de réponse, on ne sait pas si le document a été publié : le fichier envoyé n’a pas été retiré.' })
  })

  // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot) : le fichier a pu arriver dans le seau sans que sa
  // réponse revienne. L'échec le dit — jamais « n’est pas déposé » —, rien ne se retire, rien ne se publie.
  it('un envoi coupé : le fichier peut-être arrivé se dit, rien de retiré, rien de publié', async () => {
    faux.erreurDuDepot = { message: 'TypeError: Failed to fetch' }
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const issue = await deposerEtPublierUnDocument(DOSSIER, saisie, fichier('a.pdf'))
      expect(issue).toEqual({
        ok: false,
        message: 'La connexion à internet s’est coupée. Faute de réponse, on ne sait pas si le fichier envoyé est arrivé : s’il l’est, il '
          + 'reste dans le dossier, sans pièce ni document qui le désigne.',
      })
      expect(faux.appels).toEqual([])
      expect(faux.retraits).toEqual([])
    } finally {
      console_.mockRestore()
    }
  })
})
