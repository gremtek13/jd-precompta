import { beforeAll, describe, expect, it } from 'vitest'
import { CONSOMMATION_TENUE_SERVIE, contratDeLAgentComptable, jouerScenario, reponseModele, type Scenario } from '../test/contratsFonctions'
import { ID, identifiantGenere, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// AUCUNE DONNÉE DE PATIENT AU MODÈLE DE L'ASSISTANT (contrôle du 02/12/2026, RGPD.md § 8.7). Le premier dossier réel est un
// praticien de santé : un nom de patient, un numéro de sécurité sociale, un numéro de facture de soins peuvent entrer par le
// libellé d'un mouvement (le patient qui paie par virement, celui qu'on rembourse), le tiers et le nom de fichier d'une pièce de
// vente, le client d'une facture à un particulier, le libellé d'une écriture restée du brouillon d'avant JJ1. Ce fichier pose un
// MARQUEUR à chacune de ces entrées, dans le dossier de l'appelant, fait appeler par le modèle TOUS les outils de l'assistant,
// sous toutes les formes qui élargissent ce qu'ils rendent, et cherche le marqueur dans tout ce qui part au modèle et dans le
// journal de la fonction. Les noms sont manifestement fictifs.

const D = ID.dossier
const MARQUEUR = 'ZZPATIENT Marqueur'
const NIR = '1999999999999'
const PORTE = `${MARQUEUR} ${NIR}`

const OUTILS: { id: string; name: string; input: Record<string, unknown> }[] = [
  { id: 'resume', name: 'resume_dossier', input: {} },
  { id: 'comptes', name: 'lister_comptes', input: {} },
  { id: 'comptes-2026', name: 'lister_comptes', input: { annee: 2026 } },
  { id: 'ecritures', name: 'lister_ecritures', input: { limite: 200 } },
  { id: 'ecritures-706', name: 'lister_ecritures', input: { compte: '706000', limite: 200 } },
  { id: 'ecritures-512', name: 'lister_ecritures', input: { compte: '512000', limite: 200 } },
  { id: 'ecritures-471', name: 'lister_ecritures', input: { compte: '471000', limite: 200 } },
  { id: 'pieces', name: 'lister_pieces', input: { limite: 200 } },
  { id: 'pieces-tiers', name: 'lister_pieces', input: { tiers: 'zzpat', limite: 200 } },
  { id: 'pieces-a-valider', name: 'lister_pieces', input: { statut: 'a_valider' } },
  { id: 'points', name: 'points_a_traiter', input: {} },
  { id: 'libres', name: 'lister_ecritures_libres', input: {} },
]

const ligneEcriture = (o: Record<string, unknown>) => ({
  id: identifiantGenere(), dossier_id: D, statut: 'brouillon', piece_id: null, ligne_bancaire_id: null, facture_id: null,
  encaissement_id: null, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
  operation_caisse_id: null, ecriture_libre_id: null, libelle: PORTE, ...o,
})

/** Le dossier d'un praticien de santé, en trésorerie, exonéré, marqué à chaque entrée que l'assistant lit. */
function dossierDuPraticienMarque(m: Monde, typeDeLaPiece: string, codeNaf: string | null = '86.23Z', imports = false) {
  const dossier = m.base.dossiers.find((d) => d.id === D)!
  Object.assign(dossier, {
    mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', assujetti_tva: false, statut_tva: 'exonere',
    article_exoneration: 'CGI, art. 261, 4, 1°', tva_periodicite: 'trimestrielle', code_naf: codeNaf, ventes_par_les_factures: false,
  })
  // Un import des paiements de l'assurance maladie : la règle de la section le tient pour un dossier de santé, quel que soit son code.
  if (imports) m.base.imports_assurance_maladie = [{ id: identifiantGenere(), dossier_id: D }]
  const piece = identifiantGenere()
  const pieceAValider = identifiantGenere()
  const credit = identifiantGenere()
  const debit = identifiantGenere()
  m.base.pieces = [
    { id: piece, dossier_id: D, tiers: PORTE, nom_fichier: `Note d'honoraires ${PORTE}.pdf`, statut: 'validee', type_piece: typeDeLaPiece,
      montant_ht: 50, montant_tva: 0, montant_ttc: 50, date_piece: '2026-03-02', created_at: '2026-03-02T08:00:00Z', confiance: 'haute',
      categorie_id: null, facture_id: null, devise: null },
    { id: pieceAValider, dossier_id: D, tiers: PORTE, nom_fichier: `Scan ${PORTE}.jpg`, statut: 'a_valider', type_piece: typeDeLaPiece,
      montant_ht: 30, montant_tva: 0, montant_ttc: 30, date_piece: '2026-03-03', created_at: '2026-03-03T08:00:00Z', confiance: 'basse',
      categorie_id: null, facture_id: null, devise: null },
  ]
  m.base.lignes_bancaires = [
    { id: credit, dossier_id: D, date: '2026-03-04', libelle: `VIR ${PORTE}`, montant: 50, statut: 'rapprochee', piece_id: piece },
    { id: debit, dossier_id: D, date: '2026-03-05', libelle: `VIR REMBT ${PORTE}`, montant: -20, statut: 'rapprochee', piece_id: null },
    { id: identifiantGenere(), dossier_id: D, date: '2026-03-06', libelle: `CHQ ${PORTE}`, montant: 70, statut: 'a_traiter', piece_id: null },
  ]
  // Des écritures restées au brouillon d'avant JJ1 et FEC22-Q7 (FEC22Q7-Q1 : ce qui est au brouillon garde son libellé) : le
  // libellé de la banque ou de la pièce, mot pour mot.
  m.base.ecritures_brouillon = [
    ligneEcriture({ date: '2026-03-04', compte: '512000', sens: 'debit', montant: 50, ligne_bancaire_id: credit, piece_id: piece }),
    ligneEcriture({ date: '2026-03-04', compte: '706000', sens: 'credit', montant: 50, ligne_bancaire_id: credit, piece_id: piece }),
    ligneEcriture({ date: '2026-03-05', compte: '706000', sens: 'debit', montant: 20, ligne_bancaire_id: debit }),
    ligneEcriture({ date: '2026-03-05', compte: '512000', sens: 'credit', montant: 20, ligne_bancaire_id: debit }),
    ligneEcriture({ date: '2026-03-07', compte: '471000', sens: 'debit', montant: 5 }),
    ligneEcriture({ date: '2026-03-07', compte: '706000', sens: 'credit', montant: 5 }),
  ]
  m.base.factures_emises = [
    { id: identifiantGenere(), dossier_id: D, type: 'facture', numero: 'F2026-0001', statut: 'validee', tiers_nom: PORTE,
      date_emission: '2026-03-02', total_ht: 50, total_tva: 0, total_ttc: 50, source_de_la_vente: false, created_at: '2026-03-02T08:00:00Z' },
  ]
  let tour = 0
  m.modele = (demande) => {
    ;(m.notes.demandesAuModele ??= []).push(demande)
    tour += 1
    if (tour > 1) return reponseModele('Voici ce que je sais.')
    return { content: OUTILS.map((o) => ({ type: 'tool_use', id: o.id, name: o.name, input: o.input })), stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 } }
  }
}

const contrat = contratDeLAgentComptable(CONSOMMATION_TENUE_SERVIE)

// La transpilation de la source (6 000 lignes) se paie une fois, ici, jamais dans le délai d'un test.
beforeAll(() => { prechauffer(sourceDe('agent-comptable')) })

async function ceQuiPartAuModele(typeDeLaPiece: string, codeNaf: string | null = '86.23Z', imports = false) {
  const scenario: Scenario = {
    nom: `le dossier d'un praticien marqué (${typeDeLaPiece}, ${codeNaf ?? 'sans code'})`,
    preparer: (m) => dossierDuPraticienMarque(m, typeDeLaPiece, codeNaf, imports),
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { dossierId: D, message: 'Quelles sont les anomalies ?' } }),
    attendu: { statut: 200 },
  }
  const { monde, r } = await jouerScenario(contrat, scenario, { entetesDuNavigateur: [] })
  const demandes = (monde.notes.demandesAuModele ?? []) as { messages?: { content?: unknown }[] }[]
  const retours = demandes[1]?.messages?.at(-1)?.content
  const resultats: Record<string, string> = {}
  if (Array.isArray(retours)) {
    for (const b of retours as { tool_use_id?: unknown; content?: unknown }[]) {
      if (typeof b.tool_use_id === 'string' && typeof b.content === 'string') resultats[b.tool_use_id] = b.content
    }
  }
  return { r, monde, resultats, tout: JSON.stringify(demandes), journaux: monde.journaux.map((j) => j.texte).join('\n') }
}

/** Les outils dont le retour porte le marqueur ou le faux numéro. */
const outilsQuiLePortent = (resultats: Record<string, string>) =>
  Object.entries(resultats).filter(([, t]) => t.includes('ZZPATIENT') || t.includes(NIR)).map(([id]) => id).sort()

describe('aucune donnée de patient au modèle de l’assistant (RGPD.md § 8.7)', () => {
  it('une pièce de VENTE, un crédit, un remboursement, une facture à un particulier, des libellés d’avant JJ1 : rien du patient ne part', async () => {
    const { r, resultats, tout, journaux } = await ceQuiPartAuModele('vente')
    expect(r.statut).toBe(200)
    expect(Object.keys(resultats).sort()).toEqual(OUTILS.map((o) => o.id).sort())
    expect(outilsQuiLePortent(resultats)).toEqual([])
    expect(tout).not.toContain('ZZPATIENT')
    expect(tout).not.toContain(NIR)
    expect(journaux).not.toContain('ZZPATIENT')
  })

  it('le marqueur est bien posé : la même lecture, sans le filtre des ventes, le rendrait (le contrôle n’est pas aveugle)', async () => {
    // Une pièce « achat » garde son tiers (un fournisseur, que l'assistant nomme) : le marqueur doit alors paraître dans
    // lister_pieces — preuve que le monde est lu, et que l'absence du cas précédent n'est pas celle d'une lecture vide.
    const { resultats } = await ceQuiPartAuModele('achat')
    expect(outilsQuiLePortent(resultats)).toContain('pieces')
  })

  // PATIENT-Q3 (A), 02/12/2026 : dans un dossier de SANTÉ, une pièce « autre » part sans son tiers ni le nom de son fichier, et
  // l'écriture d'un crédit se nomme par le mouvement, quelle que soit la pièce citée.
  it('santé : une pièce « autre » (une note d’honoraires, un reçu) citée par un crédit : rien du patient ne part', async () => {
    const { r, resultats, tout, journaux } = await ceQuiPartAuModele('autre')
    expect(r.statut).toBe(200)
    expect(outilsQuiLePortent(resultats)).toEqual([])
    expect(tout).not.toContain('ZZPATIENT')
    expect(tout).not.toContain(NIR)
    expect(journaux).not.toContain('ZZPATIENT')
    expect(resultats.ecritures).toContain('Crédit du relevé du 04/03/2026, 50,00 €')
    expect(resultats.pieces).toContain('"type_piece":"autre"')
  })

  // ASSIST3-Q1 (A), 14/12/2026 : la pièce d'achat qu'un crédit paie perd aussi son tiers, et aucun nom de fichier ne part.
  it('santé : une note d’honoraires classée « achat » citée par un crédit : ni ses écritures ni lister_pieces ne la nomment, seul le tiers de l’achat qu’aucun crédit ne paie reste', async () => {
    const { resultats, tout, journaux } = await ceQuiPartAuModele('achat')
    // Ce qui reste : le tiers de la pièce d'achat à valider, qu'aucun crédit ne paie, sous les trois formes jouées.
    expect(outilsQuiLePortent(resultats)).toEqual(['pieces', 'pieces-a-valider', 'pieces-tiers'])
    expect(resultats.pieces.split('ZZPATIENT').length - 1).toBe(1)
    expect(resultats['pieces-tiers'].split('ZZPATIENT').length - 1).toBe(1)
    expect(resultats.pieces).toContain('"montant_ttc":50')
    expect(tout).not.toContain('.pdf')
    expect(tout).not.toContain('.jpg')
    expect(resultats.ecritures).toContain('Crédit du relevé du 04/03/2026, 50,00 €')
    expect(journaux).not.toContain('ZZPATIENT')
  })

  // ASSIST3-Q2 (A), 14/12/2026 : le côté fermé — sans code NAF lisible, la règle de la santé s'applique.
  it('sans code NAF lisible (absent, vide, mal formé), la règle de la santé s’applique : rien du patient ne part', async () => {
    for (const code of [null, '', 'santé']) {
      const { resultats, journaux } = await ceQuiPartAuModele('autre', code)
      expect(outilsQuiLePortent(resultats), String(code)).toEqual([])
      expect(resultats.ecritures, String(code)).toContain('Crédit du relevé du 04/03/2026, 50,00 €')
      expect(journaux, String(code)).not.toContain('ZZPATIENT')
    }
  })

  it('santé par la règle de la section : un code hors de la santé, mais des paiements de l’assurance maladie importés', async () => {
    const { resultats } = await ceQuiPartAuModele('autre', '62.01Z', true)
    expect(outilsQuiLePortent(resultats)).toEqual([])
  })

  it('hors santé, rien ne change : la pièce « autre » garde son tiers, son écriture le libellé du brouillon (le contrôle n’est pas aveugle)', async () => {
    // Un code lu hors de la santé (ASSIST3-Q2 : un code absent ne l'est plus).
    for (const code of ['62.01Z', '69.20Z']) {
      const { resultats } = await ceQuiPartAuModele('autre', code)
      expect(outilsQuiLePortent(resultats), String(code)).toEqual(['ecritures', 'ecritures-512', 'ecritures-706', 'pieces', 'pieces-a-valider', 'pieces-tiers'])
      expect(resultats.ecritures, String(code)).not.toContain('Crédit du relevé du 04/03/2026')
    }
  })
})
