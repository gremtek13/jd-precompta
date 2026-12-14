import { beforeAll, describe, expect, it } from 'vitest'
import { CONSOMMATION_TENUE_SERVIE, contratDeLAgentComptable, jouerScenario, reponseModele, type Scenario } from '../test/contratsFonctions'
import { ID, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// UN DOSSIER DE SANTÉ, DE BOUT EN BOUT : AUCUN NOM DE PATIENT AU MODÈLE (relecture adverse de confidentialité du 12/12/2026 ;
// RGPD.md, § 8.7 ; VF9C-Q1, VF9CQ1, VF9CQ1B, PATIENT-Q3, SECU5-Q1, EL6, étape C5). Les règles sont jouées une à une ailleurs, sur
// le bloc PIÈCES DE VENTE extrait (agentComptablePiecesDeVente.test.ts) ou sur un dossier qui n'est pas de santé (contratsFonctions) ;
// ici, la vraie source, appelée en HTTP, sur un dossier de SANTÉ par son code NAF (86.21Z), qui porte un nom de patient dans CHAQUE
// texte libre que la règle tient hors du modèle : le tiers et le fichier d'une pièce de vente et d'une pièce « autre », le libellé
// de la banque de deux crédits et d'un débit qui rend l'argent d'un patient, le libellé au brouillon de leurs lignes, d'une
// opération de caisse, d'une ligne rattachée à rien et d'une écriture libre, et le libellé, le motif et le libellé saisi d'un compte
// de cette écriture. Le modèle appelle TOUS ses outils, dont la recherche par tiers ; rien du nom ne doit atteindre une demande au
// modèle ni un journal, quand le fournisseur d'un achat, lui, l'atteint (la preuve que les outils ont parlé). Le nom est
// manifestement fictif ; la recherche par tiers part en minuscules, que le contrôle (en majuscules et par le nom de famille) ne
// confond pas avec ce que le modèle a écrit.

const D = ID.dossier
const SOURCE = sourceDe('agent-comptable')
const PATIENT = 'ZZPATIENT Ondelysse'
const MORCEAUX_DU_PATIENT = ['ZZPATIENT', 'Ondelysse']
const FOURNISSEUR = 'Fournisseur Clarimbe'

const P = {
  vente: '5a000000-0000-4000-8000-000000000001', autre: '5a000000-0000-4000-8000-000000000002',
  achat: '5a000000-0000-4000-8000-000000000003', achatDuPatient: '5a000000-0000-4000-8000-000000000004',
  creditVente: '5b000000-0000-4000-8000-000000000001', creditAutre: '5b000000-0000-4000-8000-000000000002',
  remboursement: '5b000000-0000-4000-8000-000000000003', creditAffecte: '5b000000-0000-4000-8000-000000000004',
  debitFournisseur: '5b000000-0000-4000-8000-000000000005', creditDeLAchat: '5b000000-0000-4000-8000-000000000006',
  remboursementLibre: '5b000000-0000-4000-8000-000000000007',
  recette: '5c000000-0000-4000-8000-000000000001', libre: '5d000000-0000-4000-8000-000000000001',
} as const

const OUTILS = [
  { id: 'resume', name: 'resume_dossier', input: {} },
  { id: 'comptes', name: 'lister_comptes', input: { annee: 2026 } },
  { id: 'comptes-tout', name: 'lister_comptes', input: {} },
  { id: 'ecritures', name: 'lister_ecritures', input: { limite: 200 } },
  { id: 'pieces', name: 'lister_pieces', input: {} },
  { id: 'pieces-patient', name: 'lister_pieces', input: { tiers: 'zzpat' } },
  { id: 'pieces-fournisseur', name: 'lister_pieces', input: { tiers: 'clarimbe' } },
  { id: 'points', name: 'points_a_traiter', input: {} },
  { id: 'libres', name: 'lister_ecritures_libres', input: {} },
  { id: 'inventaire', name: 'lister_inventaire', input: {} },
]

const SANS_RATTACHEMENT = {
  piece_id: null, ligne_bancaire_id: null, facture_id: null, encaissement_id: null, immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, operation_caisse_id: null, ecriture_libre_id: null, ouverture_compte_bancaire_id: null,
  sortie_id: null,
}

/** Le dossier de santé, ses pièces, son relevé, sa caisse, son écriture libre, et le modèle qui appelle tous ses outils. */
function preparer(m: Monde, codeNaf: string) {
  const dossier = m.base.dossiers.find((d) => d.id === D)!
  Object.assign(dossier, {
    mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', assujetti_tva: false, statut_tva: 'exonere',
    article_exoneration: 'CGI, art. 261, 4, 1°', tva_periodicite: 'trimestrielle', code_naf: codeNaf, ventes_par_les_factures: false,
  })
  const piece = (id: string, type_piece: string, jour: string, ttc: number, tiers: string) => ({
    id, dossier_id: D, tiers, nom_fichier: `${tiers}.pdf`, statut: 'validee', type_piece, montant_ht: ttc, montant_tva: 0,
    montant_ttc: ttc, date_piece: jour, created_at: `${jour}T08:00:00Z`, confiance: 'haute', categorie_id: null, facture_id: null, devise: null,
  })
  m.base.pieces = [
    piece(P.vente, 'vente', '2026-03-02', 50, PATIENT),
    piece(P.autre, 'autre', '2026-03-03', 30, PATIENT),
    piece(P.achat, 'achat', '2026-03-04', 40, FOURNISSEUR),
    // ASSIST3-Q1 (A) : la note d'honoraires d'un patient rangée « achat » par erreur, payée par un crédit.
    piece(P.achatDuPatient, 'achat', '2026-03-13', 45, PATIENT),
  ]
  const mouvement = (id: string, jour: string, montant: number, libelle: string) => ({
    id, dossier_id: D, date: jour, montant, libelle, libelle_brut: libelle, statut: 'rapprochee', encaissements_de_factures: false,
  })
  m.base.lignes_bancaires = [
    mouvement(P.creditVente, '2026-03-05', 50, `VIR SEPA ${PATIENT}`),
    mouvement(P.creditAutre, '2026-03-06', 30, `VIR SEPA ${PATIENT}`),
    mouvement(P.remboursement, '2026-03-07', -20, `VIR REMBOURSEMENT ${PATIENT}`),
    mouvement(P.creditAffecte, '2026-03-08', 70, `VIR SEPA ${PATIENT}`),
    mouvement(P.debitFournisseur, '2026-03-09', -40, `PRLV ${FOURNISSEUR}`),
    { ...mouvement(P.creditDeLAchat, '2026-03-14', 45, `VIR SEPA ${PATIENT}`), piece_id: P.achatDuPatient },
    // ASSIST3-Q3 (A) : le remboursement d'un patient classé hors des classes 7 et 41, sans pièce.
    mouvement(P.remboursementLibre, '2026-03-15', -12, `VIR REMBT ${PATIENT}`),
  ]
  m.base.operations_caisse = [{
    id: P.recette, dossier_id: D, genre: 'recette', date: '2026-03-10', montant: 25, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-03-10T18:00:00Z', cree_par: null,
    retire_le: null, retire_par: null,
  }]
  m.base.ecritures_libres = [{
    id: P.libre, dossier_id: D, exercice: 2026, numero: 1, date: '2026-03-11', libelle: `Remboursement — ${PATIENT}`,
    motif: `Vu avec ${PATIENT}`, avec_extourne: false, piece_citee_id: P.autre, version: 1, cree_par: null,
    cree_le: '2026-03-11T10:00:00Z', modifie_par: null, modifie_le: null,
    lignes: [
      { compte: '658000', sens: 'debit', centimes: 1000, poste_2035: null, compte_lib: null },
      { compte: '471900', sens: 'credit', centimes: 1000, poste_2035: null, compte_lib: `Attente — ${PATIENT}` },
    ],
  }]
  let n = 0
  const ligne = (jour: string, compte: string, sens: 'debit' | 'credit', montant: number, libelle: string, o: Record<string, unknown> = {}) => {
    n += 1
    return {
      id: `5e000000-0000-4000-8000-${String(n).padStart(12, '0')}`, dossier_id: D, date: jour, compte, libelle, sens, montant,
      statut: 'proposee', ...SANS_RATTACHEMENT, ...o,
    }
  }
  m.base.ecritures_brouillon = [
    // La pièce de vente payée par un crédit : ses deux lignes portent le nom du patient (une ligne d'avant FEC22-Q7).
    ligne('2026-03-05', '706000', 'credit', 50, PATIENT, { piece_id: P.vente }),
    ligne('2026-03-05', '512000', 'debit', 50, `VIR SEPA ${PATIENT}`, { piece_id: P.vente, ligne_bancaire_id: P.creditVente }),
    // La pièce « autre » payée par un crédit.
    ligne('2026-03-06', '758000', 'credit', 30, PATIENT, { piece_id: P.autre }),
    ligne('2026-03-06', '512000', 'debit', 30, `VIR SEPA ${PATIENT}`, { piece_id: P.autre, ligne_bancaire_id: P.creditAutre }),
    // Le débit qui rend l'argent d'un patient, écrit en recette négative.
    ligne('2026-03-07', '706000', 'debit', 20, `VIR REMBOURSEMENT ${PATIENT}`, { ligne_bancaire_id: P.remboursement }),
    ligne('2026-03-07', '512000', 'credit', 20, `VIR REMBOURSEMENT ${PATIENT}`, { ligne_bancaire_id: P.remboursement }),
    // Le crédit affecté, sans pièce.
    ligne('2026-03-08', '512000', 'debit', 70, `VIR SEPA ${PATIENT}`, { ligne_bancaire_id: P.creditAffecte }),
    ligne('2026-03-08', '706000', 'credit', 70, `VIR SEPA ${PATIENT}`, { ligne_bancaire_id: P.creditAffecte }),
    // L'achat payé par un débit du fournisseur : son libellé part, la preuve que l'outil a parlé.
    ligne('2026-03-09', '606100', 'debit', 40, FOURNISSEUR, { piece_id: P.achat }),
    ligne('2026-03-09', '512000', 'credit', 40, `PRLV ${FOURNISSEUR}`, { piece_id: P.achat, ligne_bancaire_id: P.debitFournisseur }),
    // La recette de caisse, une ligne restaurée qui porte un nom.
    ligne('2026-03-10', '530000', 'debit', 25, `Espèces de ${PATIENT}`, { operation_caisse_id: P.recette }),
    ligne('2026-03-10', '706000', 'credit', 25, `Espèces de ${PATIENT}`, { operation_caisse_id: P.recette }),
    // L'écriture libre de l'expert-comptable.
    ligne('2026-03-11', '658000', 'debit', 10, `Remboursement — ${PATIENT}`, { ecriture_libre_id: P.libre }),
    ligne('2026-03-11', '471900', 'credit', 10, `Remboursement — ${PATIENT}`, { ecriture_libre_id: P.libre }),
    // La ligne restée d'une pièce supprimée, rattachée à rien.
    ligne('2026-03-12', '471000', 'debit', 15, PATIENT),
    // ASSIST3-Q1 (A) : l'« achat » du patient payé par un crédit — la ligne de charge ne cite pas le mouvement.
    ligne('2026-03-14', '606100', 'credit', 45, PATIENT, { piece_id: P.achatDuPatient }),
    ligne('2026-03-14', '512000', 'debit', 45, `VIR SEPA ${PATIENT}`, { piece_id: P.achatDuPatient, ligne_bancaire_id: P.creditDeLAchat }),
    // ASSIST3-Q3 (A) : le débit libre, sans pièce, sur un 658.
    ligne('2026-03-15', '658000', 'debit', 12, `VIR REMBT ${PATIENT}`, { ligne_bancaire_id: P.remboursementLibre }),
    ligne('2026-03-15', '512000', 'credit', 12, `VIR REMBT ${PATIENT}`, { ligne_bancaire_id: P.remboursementLibre }),
  ]
  let tour = 0
  m.modele = (demande) => {
    ;(m.notes.demandesAuModele ??= []).push(demande)
    tour += 1
    if (tour > 1) return reponseModele('Voici ce que je sais.')
    return {
      content: OUTILS.map((o) => ({ type: 'tool_use', id: o.id, name: o.name, input: o.input })),
      stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 },
    }
  }
}

const contrat = contratDeLAgentComptable(CONSOMMATION_TENUE_SERVIE)

beforeAll(() => { prechauffer(SOURCE) })

interface Partie { demandes: string; journaux: string; resultats: Record<string, Record<string, unknown>>; monde: Monde }

/** La question jouée sur le dossier, sous ce code NAF — avec la vraie source, ou une autre. */
async function jouer(codeNaf: string, source?: string): Promise<Partie> {
  const scenario: Scenario = {
    nom: `un dossier sous le code ${codeNaf}, tous les outils`,
    preparer: (m) => preparer(m, codeNaf),
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { dossierId: D, message: 'Fais le point complet sur ce dossier.' } }),
    attendu: { statut: 200 },
  }
  const { monde, r } = await jouerScenario(contrat, scenario, { entetesDuNavigateur: [] }, { source })
  expect(r.statut, r.texte.slice(0, 200)).toBe(200)
  const demandes = (monde.notes.demandesAuModele ?? []) as { messages?: { content?: unknown }[] }[]
  expect(demandes.length).toBe(2)
  const retours = (demandes[1]?.messages?.at(-1)?.content ?? []) as { tool_use_id?: unknown; content?: unknown }[]
  const resultats: Record<string, Record<string, unknown>> = {}
  for (const b of retours) {
    if (typeof b.tool_use_id === 'string' && typeof b.content === 'string') resultats[b.tool_use_id] = JSON.parse(b.content) as Record<string, unknown>
  }
  return { demandes: JSON.stringify(demandes), journaux: monde.journaux.map((l) => l.texte).join('\n'), resultats, monde }
}

const fuites = (texte: string) => MORCEAUX_DU_PATIENT.filter((x) => texte.includes(x))

describe('un dossier de santé : aucun nom de patient au modèle, par aucun outil (relecture adverse du 12/12/2026)', () => {
  it('le monde porte le nom partout où la règle le tient hors du modèle : la preuve n’est pas vide', async () => {
    const { monde } = await jouer('86.21Z')
    expect(JSON.stringify(monde.base).split('ZZPATIENT').length - 1).toBeGreaterThanOrEqual(25)
  })

  it('tous les outils répondent, le fournisseur d’un achat atteint le modèle, et le patient jamais — ni demande, ni journal', async () => {
    const { demandes, journaux, resultats } = await jouer('86.21Z')
    expect(Object.keys(resultats).sort()).toEqual(OUTILS.map((o) => o.id).sort())
    for (const id of ['resume', 'comptes', 'comptes-tout', 'ecritures', 'pieces', 'pieces-patient', 'pieces-fournisseur', 'points', 'libres']) {
      expect(resultats[id], `${id} : ${JSON.stringify(resultats[id]).slice(0, 200)}`).not.toHaveProperty('erreur')
    }
    expect((resultats.ecritures.ecritures as unknown[]).length).toBe(19)
    expect((resultats.pieces.pieces as unknown[]).length).toBe(4)
    // ASSIST3-Q1 (A) : la pièce d'achat qu'un crédit paie n'est ni cherchée ni comptée par le nom du patient ; aucun nom de
    // fichier ne part, pas même celui du fournisseur.
    expect(resultats['pieces-patient'].total_disponible).toBe(0)
    expect(demandes).not.toContain('.pdf')
    expect(demandes).toContain('Pièce du 13/03/2026, 45,00 €')
    expect(demandes).toContain('Débit du relevé du 15/03/2026, 12,00 €')
    expect(resultats['pieces-fournisseur'].total_disponible).toBe(1)
    expect((resultats.libres.ecritures as unknown[]).length).toBe(1)
    expect(demandes).toContain(FOURNISSEUR)
    expect(fuites(demandes)).toEqual([])
    expect(fuites(journaux)).toEqual([])
  })
})

describe('le contrôle sait encore échouer', () => {
  const muter = (avant: string, apres: string) => {
    expect(SOURCE.split(avant).length - 1, avant).toBe(1)
    return SOURCE.replace(avant, apres)
  }

  it('le dossier tenu hors de la santé : le tiers de la pièce « autre » atteint le modèle', async () => {
    const source = muter('  const sante = dossierDeSanteAuModele(', '  const sante = false && dossierDeSanteAuModele(')
    expect(fuites((await jouer('86.21Z', source)).demandes)).not.toEqual([])
  })

  it('un crédit nommé par le brouillon : qui a payé atteint le modèle', async () => {
    const source = muter('  return nomDUnCreditDuReleve(nomme)\n', '  return libelleDuBrouillon(ligne)\n')
    expect(fuites((await jouer('86.21Z', source)).demandes)).not.toEqual([])
  })

  it('ASSIST3-Q1 : la marque d’une pièce qu’un crédit paie ignorée — le patient de l’« achat » atteint le modèle', async () => {
    const source = muter(' && !(sante && piece.payee_par_un_credit !== false)', '')
    expect(fuites((await jouer('86.21Z', source)).demandes)).not.toEqual([])
  })

  it('ASSIST3-Q1 : la recherche par tiers sans l’exclusion — l’« achat » du patient est compté', async () => {
    const source = muter('        if (exclues.length > 0) q = q.not("id", "in", `(${exclues.join(",")})`)\n', '')
    expect((await jouer('86.21Z', source)).resultats['pieces-patient'].total_disponible).toBe(1)
  })

  it('ASSIST3-Q1 : le nom du fichier gardé en santé — il atteint le modèle', async () => {
    const source = muter('  if (sante) return { ...lue, nom_fichier: null }\n', '')
    expect((await jouer('86.21Z', source)).demandes).toContain('.pdf')
  })

  it('ASSIST3-Q3 : le débit libre nommé par le brouillon en santé — le patient atteint le modèle', async () => {
    const source = muter('  return sante ? nomDUnDebitLibre(ligne) : libelleDuBrouillon(ligne)\n', '  return libelleDuBrouillon(ligne)\n')
    expect(fuites((await jouer('86.21Z', source)).demandes)).not.toEqual([])
  })

  it('ASSIST3-Q2 : sans code NAF lisible, le dossier est de santé — et la règle se lève sur un code lisible hors de la santé', async () => {
    expect(fuites((await jouer('', SOURCE)).demandes)).toEqual([])
    expect(fuites((await jouer('santé', SOURCE)).demandes)).toEqual([])
    expect(fuites((await jouer('69.20Z', SOURCE)).demandes)).not.toEqual([])
  })

  it('une écriture libre nommée par le brouillon : son libellé atteint le modèle', async () => {
    const source = muter('return { libelle: libelleDUneLigneLibre(ligne), source: "ecriture_libre" }', 'return { libelle: libelleDuBrouillon(ligne), source: "ecriture_libre" }')
    expect(fuites((await jouer('86.21Z', source)).demandes)).not.toEqual([])
  })
})
