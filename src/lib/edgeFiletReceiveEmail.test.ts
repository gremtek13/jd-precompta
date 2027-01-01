import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, LECTURES_HORS_DU_COMPTE, jouerScenario, jugerScenario, type Contexte, type Scenario } from '../test/contratsFonctions'
import { ID, decrire, depensesDe, identifiantGenere, prechauffer, sourceDe, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — RECEIVE-EMAIL (lot edge-E04 du relevé adverse des Edge Functions). Trois lectures de la réception se font
// sous le filtre de SON dossier, et aucun scénario ne portait un second dossier qui l'aurait montré :
//   - edge-reception-entree#1 : la conservation (le départ d'un client, l'archive de dix ans) d'un AUTRE dossier ne fait pas taire
//     la réception de celui-ci — sans le filtre, une seule conservation en cours rendait « adresse inconnue » à tout e-mail ;
//   - edge-reception-depot#1 : le même fichier déjà présent dans un AUTRE dossier (une pièce, ou un document) ne fait pas sauter la
//     pièce jointe de celui-ci — sans le filtre, elle était « déjà présente » et rien ne se déposait, sans trace ;
//   - edge-reception-depot#3 : les bordereaux écartés d'un AUTRE dossier ne comptent pas au plafond des lectures du jour.
// Chaque cas reprend un scénario du contrat, jugé en entier (statut, dépenses exactes, ce qui est posé), le monde amendé de ce que
// l'autre dossier porte ; un témoin pose la même chose dans le dossier lui-même, et la réception change.

const contexte: Contexte = { entetesDuNavigateur: [] }
const RECEPTION = CONTRATS.find((c) => c.slug === 'receive-email')!
const scenario = (nom: string): Scenario => {
  const s = RECEPTION.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de receive-email`)
  return s
}
const DEPOSEE = scenario('une pièce jointe : lue par la vraie extract-piece — clé secrète en `apikey`, rien en porteur — puis posée « à valider »')
const servie = () => sourceDe('receive-email')
beforeAll(() => { prechauffer(servie()); prechauffer(sourceDe('extract-piece')) })

const D = ID.dossier
const AUTRE = ID.dossierAutreCabinet
// Les octets de la pièce jointe que la boîte aux lettres du contrat sert (son PNG) : le témoin vérifie que cette empreinte est la
// sienne — la pièce jointe sautée quand elle est au dossier lui-même.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const EMPREINTE = createHash('sha256').update(PNG).digest('hex')

/** Le scénario du contrat, le monde amendé après sa préparation. */
const amende = (base: Scenario, nom: string, amender: (m: Monde) => void): Scenario => ({
  ...base, nom, preparer: (m, voisine) => { base.preparer?.(m, voisine); amender(m) },
})
const journal = (m: Monde) => m.journaux.map((j) => j.texte)
const lignes = (m: Monde, table: string) => m.base[table] ?? []

const conservation = (dossier: string) => ({ id: identifiantGenere(), dossier_id: dossier, dernier_exercice: 2026, jusqu_au: '2036-12-31', levee_le: null })

describe('receive-email : la conservation lue sous le filtre de son dossier (edge-reception-entree#1)', () => {
  it('une conservation en cours d’un AUTRE dossier : la pièce jointe se lit et se pose, comme sans elle', async () => {
    const s = amende(DEPOSEE, 'conservation ailleurs', (m) => { m.base.conservations_des_dossiers = [conservation(AUTRE)] })
    expect(await jugerScenario(RECEPTION, s, contexte, servie())).toEqual([])
    const { monde } = await jouerScenario(RECEPTION, s, contexte, { source: servie() })
    expect(lignes(monde, 'pieces').filter((p) => p.dossier_id === D)).toHaveLength(1)
    expect(journal(monde).some((t) => t.startsWith('[receive-email] adresse de collecte inconnue'))).toBe(false)
  })

  it('le témoin : la conservation du dossier lui-même, rien ne se dépense, l’adresse se dit inconnue', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, DEPOSEE, contexte, {
      source: servie(), apres: (m) => { m.base.conservations_des_dossiers = [conservation(D)] },
    })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(journal(monde).some((t) => t.startsWith('[receive-email] adresse de collecte inconnue'))).toBe(true)
  })
})

describe('receive-email : le doublon cherché dans son dossier (edge-reception-depot#1)', () => {
  it.each(['pieces', 'documents_divers'])('le même fichier dans la table %s d’un AUTRE dossier : la pièce jointe se lit et se pose', async (table) => {
    // Le vérificateur du scénario lit la PREMIÈRE pièce de la base : la ligne de l'autre dossier le tromperait. Les mêmes attendus,
    // ici : son statut, ses dépenses exactes, la pièce posée « à valider » dans le dossier.
    const { monde, r } = await jouerScenario(RECEPTION, DEPOSEE, contexte, {
      source: servie(), apres: (m) => { (m.base[table] ??= []).push({ id: identifiantGenere(), dossier_id: AUTRE, storage_hash: EMPREINTE }) },
    })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(DEPOSEE.attendu.depenses)
    const posees = lignes(monde, 'pieces').filter((p) => p.dossier_id === D)
    expect(posees.map((p) => [p.statut, p.source, p.storage_hash])).toEqual([['a_valider', 'email', EMPREINTE]])
    expect(journal(monde).some((t) => t.startsWith('Pièce jointe déjà présente'))).toBe(false)
  })

  it.each(['pieces', 'documents_divers'])('le témoin : le même fichier dans la table %s du dossier lui-même, la pièce jointe sautée', async (table) => {
    const { monde, r } = await jouerScenario(RECEPTION, DEPOSEE, contexte, {
      source: servie(), apres: (m) => { (m.base[table] ??= []).push({ id: identifiantGenere(), dossier_id: D, storage_hash: EMPREINTE }) },
    })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).not.toContain('écriture insert pieces')
    expect(journal(monde).some((t) => t.startsWith('Pièce jointe déjà présente'))).toBe(true)
  })
})

describe('receive-email : les bordereaux écartés comptés dans leur dossier (edge-reception-depot#3)', () => {
  const horsDuCompte = scenario(LECTURES_HORS_DU_COMPTE)
  const bordereaux = (dossier: string) => (m: Monde) => {
    const maintenant = new Date().toISOString()
    ;(m.base.pieces_jointes_ecartees ??= []).push(...Array.from({ length: 100 }, () => ({
      id: identifiantGenere(), dossier_id: dossier, empreinte: identifiantGenere(), raison: 'bordereau', recue_le: maintenant,
    })))
  }

  it('cent bordereaux écartés ce jour dans un AUTRE dossier : la centième lecture du jour se fait', async () => {
    const s = amende(horsDuCompte, 'bordereaux ailleurs', bordereaux(AUTRE))
    expect(await jugerScenario(RECEPTION, s, contexte, servie())).toEqual([])
  })

  it('le témoin : les mêmes dans le dossier lui-même, la pièce jointe se dépose sans lecture', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, horsDuCompte, contexte, { source: servie(), apres: bordereaux(D) })
    expect(r.statut).toBe(200)
    expect(((monde.notes.appelsExtractPiece ?? []) as unknown[]).length).toBe(0)
  })
})
