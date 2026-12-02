import { beforeAll, describe, expect, it } from 'vitest'
import { CONSOMMATION_TENUE_SERVIE, contratDeLAgentComptable, jouerScenario, reponseModele, type Scenario } from '../test/contratsFonctions'
import { ID, identifiantGenere, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// LA RECHERCHE PAR TIERS DE `lister_pieces` (SECU5-Q1 (B), 02/12/2026). Le filtre se pose en base, parmi les pièces du dossier,
// et le nombre qu'il rend part au modèle : dans un dossier de SANTÉ (la règle de la section de l'assurance maladie), il ne porte
// que sur les pièces dont le tiers s'y dit — l'achat, la note de frais —, sinon ce nombre dirait si un patient, tu dans la liste,
// est le tiers d'une pièce de vente ou « autre » ; la réponse le dit en une phrase. Hors santé, le comportement que VF9C-Q1 a
// accepté (une pièce de vente trouvée, sans son tiers). Partout, le mot du modèle se cherche tel quel : « % » et « _ » ne sont
// plus des caractères génériques, et « * », que PostgREST lit comme « % », se refuse. Les noms sont manifestement fictifs.

const D = ID.dossier
const SOURCE = sourceDe('agent-comptable')
const PHRASE = 'Dans ce dossier de santé, la recherche par tiers ne porte que sur les pièces d\'achat et les notes de frais'

const piece = (type_piece: string, tiers: string, jour: number) => ({
  id: identifiantGenere(), dossier_id: D, tiers, nom_fichier: `${tiers}.pdf`, statut: 'validee', type_piece,
  montant_ht: 10 * jour, montant_tva: 0, montant_ttc: 10 * jour, date_piece: `2026-03-${String(jour).padStart(2, '0')}`,
  created_at: `2026-03-${String(jour).padStart(2, '0')}T08:00:00Z`, confiance: 'haute', categorie_id: null, facture_id: null, devise: null,
})

/** Le dossier, en trésorerie, exonéré, sous ce code NAF ; ses pièces ; le modèle qui appelle `lister_pieces` avec ce filtre. */
function preparer(m: Monde, codeNaf: string, tiers: string) {
  const dossier = m.base.dossiers.find((d) => d.id === D)!
  Object.assign(dossier, {
    mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', assujetti_tva: false, statut_tva: 'exonere',
    article_exoneration: 'CGI, art. 261, 4, 1°', tva_periodicite: 'trimestrielle', code_naf: codeNaf, ventes_par_les_factures: false,
  })
  m.base.pieces = [
    piece('vente', 'ZZPATIENT Durand', 2),
    piece('autre', 'ZZPATIENT Martin', 3),
    piece('achat', 'Fournisseur 50% Remise_Pro', 4),
    piece('achat', 'Fournisseur 50 Remise-Pro', 5),
    piece('note_frais', 'Fournisseur Péage', 6),
  ]
  let tour = 0
  m.modele = (demande) => {
    ;(m.notes.demandesAuModele ??= []).push(demande)
    tour += 1
    if (tour > 1) return reponseModele('Voici ce que je sais.')
    return { content: [{ type: 'tool_use', id: 'pieces', name: 'lister_pieces', input: { tiers, limite: 100 } }], stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 } }
  }
}

const contrat = contratDeLAgentComptable(CONSOMMATION_TENUE_SERVIE)

beforeAll(() => { prechauffer(SOURCE) })

interface Reponse { pieces?: { tiers: unknown; type_piece: unknown }[]; total_disponible?: number; recherche_par_tiers?: string; erreur?: string }

/** Ce que `lister_pieces` rend au modèle, sous ce code NAF et ce filtre — avec la vraie source, ou une autre. */
async function rechercher(codeNaf: string, tiers: string, source?: string): Promise<{ reponse: Reponse; texte: string }> {
  const scenario: Scenario = {
    nom: `lister_pieces (${codeNaf}, « ${tiers} »)`,
    preparer: (m) => preparer(m, codeNaf, tiers),
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { dossierId: D, message: 'Quelles pièces de ce tiers ?' } }),
    attendu: { statut: 200 },
  }
  const { monde, r } = await jouerScenario(contrat, scenario, { entetesDuNavigateur: [] }, { source })
  expect(r.statut).toBe(200)
  const demandes = (monde.notes.demandesAuModele ?? []) as { messages?: { content?: unknown }[] }[]
  const retours = demandes[1]?.messages?.at(-1)?.content as { tool_use_id?: unknown; content?: unknown }[] | undefined
  const texte = retours?.find((b) => b.tool_use_id === 'pieces')?.content
  expect(typeof texte).toBe('string')
  return { reponse: JSON.parse(texte as string) as Reponse, texte: texte as string }
}

const tiersRendus = (r: Reponse) => (r.pieces ?? []).map((p) => p.tiers).sort()

describe('la recherche par tiers de lister_pieces (SECU5-Q1 (B))', () => {
  it('santé : le nom d’un patient, tiers d’une pièce de vente et d’une pièce « autre » : aucune pièce comptée, et la phrase', async () => {
    const { reponse, texte } = await rechercher('86.23Z', 'zzpatient')
    expect(reponse.total_disponible).toBe(0)
    expect(reponse.pieces).toEqual([])
    expect(reponse.recherche_par_tiers).toContain(PHRASE)
    expect(texte).not.toContain('ZZPATIENT')
  })

  it('santé : un fournisseur se trouve parmi les achats et les notes de frais, sous la même phrase', async () => {
    const { reponse } = await rechercher('86.23Z', 'fournisseur')
    expect(reponse.total_disponible).toBe(3)
    expect(tiersRendus(reponse)).toEqual(['Fournisseur 50 Remise-Pro', 'Fournisseur 50% Remise_Pro', 'Fournisseur Péage'])
    expect(reponse.recherche_par_tiers).toContain(PHRASE)
  })

  it('hors santé, rien ne change : la pièce de vente et la pièce « autre » se comptent, la vente sans son tiers, sans la phrase', async () => {
    const { reponse } = await rechercher('62.01Z', 'zzpatient')
    expect(reponse.total_disponible).toBe(2)
    expect((reponse.pieces ?? []).map((p) => [p.type_piece, p.tiers]).sort()).toEqual([['autre', 'ZZPATIENT Martin'], ['vente', null]])
    expect('recherche_par_tiers' in reponse).toBe(false)
  })

  it('« % » se cherche tel quel : « 50% » ne trouve que le tiers qui le porte, « % » seul ne trouve pas tout', async () => {
    expect(tiersRendus((await rechercher('62.01Z', '50%')).reponse)).toEqual(['Fournisseur 50% Remise_Pro'])
    const tout = (await rechercher('62.01Z', '%')).reponse
    expect(tout.total_disponible).toBe(1)
  })

  it('« _ » se cherche tel quel : « e_P » ne trouve pas « e-P »', async () => {
    expect(tiersRendus((await rechercher('62.01Z', 'e_P')).reponse)).toEqual(['Fournisseur 50% Remise_Pro'])
  })

  it('en santé, « % » ne compte pas non plus un patient : aucune pièce', async () => {
    const { reponse } = await rechercher('86.23Z', 'zz%')
    expect(reponse.total_disponible).toBe(0)
  })

  it('« * », que PostgREST lit comme « % », se refuse', async () => {
    const { reponse, texte } = await rechercher('62.01Z', 'zz*')
    expect(reponse.erreur).toMatch(/« \* »/)
    expect(texte).not.toContain('ZZPATIENT')
  })
})

describe('la recherche par tiers sait encore échouer', () => {
  const muter = (avant: string, apres: string) => {
    expect(SOURCE.split(avant).length - 1, avant).toBe(1)
    return SOURCE.replace(avant, apres)
  }

  it('le filtre de type retiré : en santé, le patient se compte de nouveau', async () => {
    const source = muter('      if (typesCherches !== null) q = q.in("type_piece", typesCherches)\n', '')
    const { reponse } = await rechercher('86.23Z', 'zzpatient', source)
    expect(reponse.total_disponible).toBe(2)
  })

  it('le mot cherché sans échappement : « % » redevient générique', async () => {
    const source = muter('      q = q.ilike("tiers", motif)\n', '      q = q.ilike("tiers", `%${input.tiers}%`)\n')
    const { reponse } = await rechercher('62.01Z', '%', source)
    expect(reponse.total_disponible).toBe(5)
  })

  it('la phrase perdue : la réponse se tait', async () => {
    const source = muter('    return ditLaRecherche(avecLaGarde(', '    return ((r: Record<string, unknown>) => r)(avecLaGarde(')
    const { reponse } = await rechercher('86.23Z', 'fournisseur', source)
    expect(reponse.recherche_par_tiers).toBeUndefined()
  })
})
