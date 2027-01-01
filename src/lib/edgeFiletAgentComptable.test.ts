import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  CONSOMMATION_TENUE_SERVIE, contratDeLAgentComptable, jouerScenario, mondeDesEcrituresLibres, reponseModele, type Scenario,
} from '../test/contratsFonctions'
import { ID, PERSONNES, identifiantGenere, prechauffer, requeteDe, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — AGENT-COMPTABLE (lot edge-E01 du relevé adverse des Edge Functions). Des modifications de la source de
// l'assistant qu'aucun cas du harnais ne voyait : chaque cas ci-dessous appelle la VRAIE source en HTTP, devant le monde factice,
// et affirme ce que la mutation changerait — ce que le modèle reçoit, le statut et le corps, le journal de consommation.
//   - edge-assistant-modele#1 et edge-assistant-outils#1 (bloquants) : en santé, la pièce payée par la PART d'un règlement groupé
//     sur un crédit reste marquée (`piecesPayeesParUnCredit`) : son tiers — un patient — ne part jamais au modèle ;
//   - edge-assistant-appelant#1 : le plafond compte les tokens d'ENTRÉE ; #2 : un cabinet qui n'a réglé que l'alerte la reçoit ;
//     #3 : la borne d'un appel qui ne rend pas son décompte porte la marge de l'API, sur la plus longue normalisation ;
//   - edge-assistant-boucle#1 : le délai de 120 s court depuis l'ARRIVÉE de la question, lectures comprises ; #2 : le 504 d'après
//     un appel dit que la question a compté, celui d'avant tout appel ne le dit pas ; #3 : la question bornée à 4 000 caractères ;
//     #4 : le filet d'un appel (22 s) tient, avec les 120 s, sous le mur de 150 s ;
//   - edge-assistant-outils#2 à #4 : lister_pieces lit les catégories communes et filtre par statut et par année ;
//     lister_ecritures_libres filtre par exercice.

const D = ID.dossier
const SOURCE = sourceDe('agent-comptable')
const contrat = contratDeLAgentComptable(CONSOMMATION_TENUE_SERVIE)
const QUESTION = { dossierId: D, message: 'Quelles sont les anomalies ?' }
const JOURNAL = 'consommations_de_l_assistant'
// Les deux phrases de la fonction (REFUS_QUESTION_TROP_LONGUE, CONSOMMATION_DEJA_COMPTEE), telles que l'écran les reçoit.
const TROP_LONGUE = 'La question a pris plus de deux minutes'
const DEJA_COMPTEE = 'Les appels au modèle déjà faits pour cette question comptent au plafond mensuel du cabinet.'

afterEach(() => { vi.restoreAllMocks() })

const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
const demandesDe = (m: Monde) => (m.notes.demandesAuModele ?? []) as { messages?: { role?: unknown; content?: unknown }[] }[]

/** La question jouée sur le monde que `preparer` pose — la vraie source, ou une autre. */
async function jouer(
  preparer: (m: Monde) => void,
  options: { corps?: unknown; source?: string; apres?: (m: Monde) => void } = {},
): Promise<{ monde: Monde; r: Resultat }> {
  const scenario: Scenario = {
    nom: 'filet du 01/01/2027',
    preparer,
    requete: (s) => requeteDe(s, { personne: 'chef', corps: options.corps ?? QUESTION }),
    attendu: { statut: 200 },
  }
  const { monde, r } = await jouerScenario(contrat, scenario, { entetesDuNavigateur: [] }, { source: options.source, apres: options.apres })
  return { monde, r }
}

const muter = (avant: string, apres: string) => {
  expect(SOURCE.split(avant).length - 1, avant).toBe(1)
  return SOURCE.replace(avant, apres)
}

// Les deux sources mutées des cas bloquants, compilées une fois avec la vraie (un cas reste sous deux secondes).
const MUTEES: { groupesNies: string; creditsNonGroupes: string } = { groupesNies: '', creditsNonGroupes: '' }
beforeAll(() => {
  MUTEES.groupesNies = muter('if (p.piece_id && groupes.has(p.ligne_bancaire_id))', 'if (p.piece_id && !groupes.has(p.ligne_bancaire_id))')
  MUTEES.creditsNonGroupes = muter('credits.lignes.filter((c) => c.reglement_groupe)', 'credits.lignes.filter((c) => !c.reglement_groupe)')
  for (const source of [SOURCE, MUTEES.groupesNies, MUTEES.creditsNonGroupes]) prechauffer(source)
})

/** Le modèle qui répond d'un texte, chaque demande notée. */
function modeleQuiRepond(m: Monde) {
  m.modele = (demande) => {
    ;(m.notes.demandesAuModele ??= []).push(demande)
    return reponseModele('Aucune anomalie relevée.')
  }
}

/** Le modèle qui appelle ces outils au premier tour, puis répond. */
function modeleAuxOutils(m: Monde, outils: readonly { id: string; name: string; input: Record<string, unknown> }[]) {
  let tour = 0
  m.modele = (demande) => {
    ;(m.notes.demandesAuModele ??= []).push(demande)
    tour += 1
    if (tour > 1) return reponseModele('Voici ce que je sais.')
    return {
      content: outils.map((o) => ({ type: 'tool_use', id: o.id, name: o.name, input: o.input })),
      stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 },
    }
  }
}

/** Ce que chaque outil a rendu au modèle (le dernier tour de la seconde demande). */
function resultatsDe(m: Monde): Record<string, Record<string, unknown>> {
  const blocs = (demandesDe(m)[1]?.messages?.at(-1)?.content ?? []) as { tool_use_id?: unknown; content?: unknown }[]
  const sortie: Record<string, Record<string, unknown>> = {}
  for (const b of blocs) {
    if (typeof b.tool_use_id === 'string' && typeof b.content === 'string') sortie[b.tool_use_id] = JSON.parse(b.content) as Record<string, unknown>
  }
  return sortie
}

/** Le journal de consommation tenu par la fonction (la table est dans l'export) ; l'instant posé par la base. */
function journalTenu(m: Monde) {
  m.defauts[JOURNAL] = () => ({ consommee_le: new Date().toISOString() })
}

/** Une ligne du journal de ce mois, au cabinet du dossier. */
function ligneAuJournal(m: Monde, entree: number, sortie: number) {
  journalTenu(m)
  ;(m.base[JOURNAL] ??= []).push({
    id: identifiantGenere(), cabinet_id: ID.cabinet, dossier_id: D, compte: PERSONNES.chef.id,
    consommee_le: new Date().toISOString(), tokens_entree: entree, tokens_sortie: sortie,
  })
}

function plafond(m: Monde, alerte: number | null, blocage: number | null) {
  const cabinet = (m.base.cabinets ?? []).find((c) => c.id === ID.cabinet)!
  cabinet.limite_ia_alerte_usd = alerte
  cabinet.limite_ia_blocage_usd = blocage
}

// ── edge-assistant-modele#1 et edge-assistant-outils#1 : LA PART D'UN RÈGLEMENT GROUPÉ SUR UN CRÉDIT, EN SANTÉ ─────────────

const PATIENT = 'ZZPATIENT Ondelysse'
const MORCEAUX_DU_PATIENT = ['ZZPATIENT', 'Ondelysse']
const FOURNISSEUR = 'Fournisseur Clarimbe'
const G = {
  achatDuPatient: '6a000000-0000-4000-8000-000000000001', achatFournisseur: '6a000000-0000-4000-8000-000000000002',
  creditGroupe: '6b000000-0000-4000-8000-000000000001', creditSimple: '6b000000-0000-4000-8000-000000000002',
} as const
const OUTILS_DU_GROUPE = [
  { id: 'pieces', name: 'lister_pieces', input: {} },
  { id: 'pieces-patient', name: 'lister_pieces', input: { tiers: 'zzpat' } },
  { id: 'ecritures', name: 'lister_ecritures', input: { limite: 200 } },
]

/**
 * Un dossier de santé (86.21Z). La note d'honoraires d'un patient rangée « achat » par erreur (ASSIST3-Q1 (A)), payée par la PART
 * d'un virement reçu réglé en groupe (le crédit sans pièce, `reglement_groupe`) ; et un crédit qui n'est PAS réglé en groupe,
 * dont une part (parasite) cite l'achat d'un fournisseur — la part d'un crédit non groupé ne marque rien, et ce fournisseur doit
 * atteindre le modèle (la preuve que l'outil a parlé, et que l'ensemble ne prend pas n'importe quelle part).
 */
function mondeDuGroupe(m: Monde) {
  Object.assign(m.base.dossiers!.find((d) => d.id === D)!, {
    mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', assujetti_tva: false, statut_tva: 'exonere',
    article_exoneration: 'CGI, art. 261, 4, 1°', tva_periodicite: 'trimestrielle', code_naf: '86.21Z', ventes_par_les_factures: false,
  })
  const piece = (id: string, jour: string, ttc: number, tiers: string) => ({
    id, dossier_id: D, tiers, nom_fichier: `${tiers}.pdf`, statut: 'validee', type_piece: 'achat', montant_ht: ttc, montant_tva: 0,
    montant_ttc: ttc, date_piece: jour, created_at: `${jour}T08:00:00Z`, confiance: 'haute', categorie_id: null, facture_id: null, devise: null,
  })
  m.base.pieces = [piece(G.achatDuPatient, '2026-03-13', 45, PATIENT), piece(G.achatFournisseur, '2026-03-04', 40, FOURNISSEUR)]
  const credit = (id: string, jour: string, montant: number, groupe: boolean) => ({
    id, dossier_id: D, date: jour, montant, libelle: `VIR SEPA ${PATIENT}`, libelle_brut: `VIR SEPA ${PATIENT}`, statut: 'rapprochee',
    encaissements_de_factures: false, piece_id: null, reglement_groupe: groupe,
  })
  m.base.lignes_bancaires = [credit(G.creditGroupe, '2026-03-14', 90, true), credit(G.creditSimple, '2026-03-05', 40, false)]
  m.base.reglements_groupes = [
    { id: '6c000000-0000-4000-8000-000000000001', dossier_id: D, ligne_bancaire_id: G.creditGroupe, piece_id: G.achatDuPatient, montant: 45, created_at: '2026-03-14T09:00:00Z' },
    { id: '6c000000-0000-4000-8000-000000000002', dossier_id: D, ligne_bancaire_id: G.creditGroupe, piece_id: null, montant: 45, created_at: '2026-03-14T09:00:00Z' },
    { id: '6c000000-0000-4000-8000-000000000003', dossier_id: D, ligne_bancaire_id: G.creditSimple, piece_id: G.achatFournisseur, montant: 40, created_at: '2026-03-05T09:00:00Z' },
  ]
  const ligne = (n: number, jour: string, compte: string, sens: 'debit' | 'credit', montant: number, libelle: string, piece_id: string) => ({
    id: `6e000000-0000-4000-8000-${String(n).padStart(12, '0')}`, dossier_id: D, date: jour, compte, libelle, sens, montant,
    statut: 'proposee', piece_id, ligne_bancaire_id: null, facture_id: null, encaissement_id: null, immobilisation_id: null,
    vehicule_id: null, declaration_tva_id: null, cotisation_id: null, operation_caisse_id: null, ecriture_libre_id: null,
    ouverture_compte_bancaire_id: null, sortie_id: null,
  })
  m.base.ecritures_brouillon = [
    // La ligne de charge de l'« achat » du patient : elle ne cite aucun mouvement, son libellé nomme le patient.
    ligne(1, '2026-03-14', '606100', 'credit', 45, PATIENT, G.achatDuPatient),
    ligne(2, '2026-03-04', '606100', 'debit', 40, FOURNISSEUR, G.achatFournisseur),
  ]
  modeleAuxOutils(m, OUTILS_DU_GROUPE)
}

const fuites = (m: Monde) => MORCEAUX_DU_PATIENT.filter((x) => JSON.stringify(demandesDe(m)).includes(x))

describe('filet — en santé, la pièce payée par la part d’un règlement groupé sur un crédit (edge-assistant-modele#1, edge-assistant-outils#1)', () => {
  it('ni son tiers ni le libellé de sa ligne ne partent au modèle, la recherche par tiers ne la compte pas ; le fournisseur, si', async () => {
    const { monde, r } = await jouer(mondeDuGroupe)
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    const resultats = resultatsDe(monde)
    expect(Object.keys(resultats).sort()).toEqual(['ecritures', 'pieces', 'pieces-patient'])
    for (const id of Object.keys(resultats)) expect(resultats[id], id).not.toHaveProperty('erreur')
    expect((resultats.pieces.pieces as unknown[]).length).toBe(2)
    expect(resultats['pieces-patient'].total_disponible).toBe(0)
    const demandes = JSON.stringify(demandesDe(monde))
    expect(demandes).toContain('Pièce du 13/03/2026, 45,00 €')
    expect(demandes).toContain(FOURNISSEUR)
    expect(fuites(monde)).toEqual([])
    expect(monde.journaux.map((l) => l.texte).join('\n')).not.toContain('ZZPATIENT')
  })

  it('la mutation `!groupes.has(` : le patient de l’« achat » atteint le modèle', async () => {
    const { monde, r } = await jouer(mondeDuGroupe, { source: MUTEES.groupesNies })
    expect(r.statut).toBe(200)
    expect(fuites(monde)).not.toEqual([])
  })

  it('la mutation `!c.reglement_groupe` : le patient de l’« achat » atteint le modèle, et la recherche le compte', async () => {
    const { monde, r } = await jouer(mondeDuGroupe, { source: MUTEES.creditsNonGroupes })
    expect(r.statut).toBe(200)
    expect(fuites(monde)).not.toEqual([])
    expect(resultatsDe(monde)['pieces-patient'].total_disponible).toBe(1)
  })
})

// ── edge-assistant-appelant#1, #2 : LE PLAFOND ──────────────────────────────────────────────────────────────────────────────

describe('filet — le plafond du cabinet (edge-assistant-appelant#1, #2)', () => {
  it('#1 : un million de tokens d’ENTRÉE ce mois (3,30 $) sous un blocage à 1 $ : 402, et pas un appel au modèle', async () => {
    const { monde, r } = await jouer((m) => { modeleQuiRepond(m); plafond(m, null, 1); ligneAuJournal(m, 1_000_000, 0) })
    expect(r.statut, r.texte.slice(0, 200)).toBe(402)
    expect(demandesDe(monde)).toHaveLength(0)
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
  })

  it('#1 : les mêmes 3,30 $ sous une alerte à 3 $ : la réponse part, l’alerte avec elle, au coût exact de l’entrée', async () => {
    const { monde, r } = await jouer((m) => { modeleQuiRepond(m); plafond(m, 3, 100); ligneAuJournal(m, 1_000_000, 0) })
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    expect(demandesDe(monde)).toHaveLength(1)
    const corps = corpsDe(r)
    expect(corps.alerte_cout).toBe(true)
    expect(Math.abs(Number(corps.cout_mois_usd) - 3.3)).toBeLessThan(1e-9)
  })

  it('#2 : un cabinet qui n’a réglé que l’alerte (0,50 $, aucun blocage) et a consommé 1,32 $ : l’alerte part', async () => {
    const { monde, r } = await jouer((m) => { modeleQuiRepond(m); plafond(m, 0.5, null); ligneAuJournal(m, 0, 80_000) })
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    expect(demandesDe(monde)).toHaveLength(1)
    const corps = corpsDe(r)
    expect(corps.alerte_cout).toBe(true)
    expect(Number(corps.cout_mois_usd)).toBeGreaterThanOrEqual(1.32 - 1e-9)
    expect(corps.limite_alerte_usd).toBe(0.5)
  })
})

// ── edge-assistant-appelant#3 : LA BORNE D'UN APPEL QUI NE REND PAS SON DÉCOMPTE ────────────────────────────────────────────

describe('filet — la borne d’un appel perdu (edge-assistant-appelant#3)', () => {
  it('un appel dont la connexion se perd se note aux octets de la plus longue normalisation de sa demande, plus la marge de 1 024', async () => {
    // U+FDFA : trois octets bruts, une trentaine en NFKC — la plus longue forme est alors NFKC, loin devant la brute et NFD.
    const message = '\uFDFA'.repeat(1_000)
    let envoyee = ''
    const { monde, r } = await jouer((m) => {
      journalTenu(m)
      m.modele = (demande) => {
        ;(m.notes.demandesAuModele ??= []).push(demande)
        envoyee = JSON.stringify(demande)
        throw new Error('connexion perdue')
      }
    }, { corps: { dossierId: D, message } })
    expect(r.statut, r.texte.slice(0, 200)).toBe(500)
    const formes = [envoyee, ...(['NFC', 'NFD', 'NFKC', 'NFKD'] as const).map((f) => envoyee.normalize(f))]
    const octets = formes.map((f) => Buffer.byteLength(f, 'utf8'))
    // La preuve que le cas mord la normalisation : NFKC passe la forme brute de plus que la marge.
    expect(octets[3] - octets[0]).toBeGreaterThan(1_024)
    const lignes = monde.base[JOURNAL] ?? []
    expect(lignes).toHaveLength(1)
    expect(lignes[0].tokens_entree).toBe(Math.max(...octets) + 1_024)
    expect(lignes[0].tokens_sortie).toBe(8192)
  })
})

// ── edge-assistant-boucle#1 à #4 : LA QUESTION, SON DÉLAI ET SA BORNE ───────────────────────────────────────────────────────

/** L'horloge de la fonction avance de `ms` à la première lecture de `cabinets` — une lecture d'avant la boucle (le plafond). */
function lectureLente(m: Monde, ms: number) {
  const cabinets = m.base.cabinets
  let avancee = false
  Object.defineProperty(m.base, 'cabinets', {
    configurable: true, enumerable: true,
    get() {
      if (!avancee) { avancee = true; m.decalageHorloge += ms }
      return cabinets
    },
  })
}

describe('filet — le délai, la phrase du 504, la borne de la question, le filet d’un appel (edge-assistant-boucle#1 à #4)', () => {
  it('#1 et #2 : 121 s passées avant la boucle (les lectures) : 504 en français, aucun appel au modèle, rien au journal, la question dite gratuite', async () => {
    const { monde, r } = await jouer((m) => { journalTenu(m); modeleQuiRepond(m) }, { apres: (m) => lectureLente(m, 121_000) })
    expect(r.statut, r.texte.slice(0, 200)).toBe(504)
    const erreur = String(corpsDe(r).error)
    expect(erreur.startsWith(TROP_LONGUE)).toBe(true)
    expect(erreur).not.toContain(DEJA_COMPTEE)
    expect(demandesDe(monde)).toHaveLength(0)
    expect(monde.base[JOURNAL] ?? []).toHaveLength(0)
  })

  it('#2 : 121 s passées pendant le premier appel : le 504 dit que la question a déjà compté au plafond, et l’appel noté', async () => {
    let tour = 0
    const { monde, r } = await jouer((m) => {
      journalTenu(m)
      m.modele = (demande) => {
        ;(m.notes.demandesAuModele ??= []).push(demande)
        tour += 1
        if (tour > 1) return reponseModele('Rien à signaler.')
        m.decalageHorloge += 121_000
        return { content: [{ type: 'tool_use', id: 'outil-0', name: 'resume_dossier', input: {} }], stop_reason: 'tool_use', usage: { input_tokens: 300, output_tokens: 30 } }
      }
    })
    expect(r.statut, r.texte.slice(0, 200)).toBe(504)
    const erreur = String(corpsDe(r).error)
    expect(erreur.startsWith(TROP_LONGUE)).toBe(true)
    expect(erreur).toContain(DEJA_COMPTEE)
    expect(demandesDe(monde)).toHaveLength(1)
    expect((monde.base[JOURNAL] ?? []).map((l) => [l.tokens_entree, l.tokens_sortie])).toEqual([[300, 30]])
  })

  it('#3 : une question de 10 000 caractères part au modèle bornée à 4 000, sa fin jamais', async () => {
    const message = `${'a'.repeat(10_000)}MARQUEUR-FIN`
    const { monde, r } = await jouer(modeleQuiRepond, { corps: { dossierId: D, message } })
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    expect(demandesDe(monde)).toHaveLength(1)
    expect(demandesDe(monde)[0].messages?.at(-1)).toEqual({ role: 'user', content: 'a'.repeat(4000) })
    expect(JSON.stringify(demandesDe(monde))).not.toContain('MARQUEUR-FIN')
  })

  it('#4 : le filet d’un appel au modèle arme une minuterie de 22 s au plus, que les 120 s laissent tenir sous le mur de 150 s', async () => {
    const delais: number[] = []
    const reelle = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((rappel: () => void, delai?: number, ...reste: unknown[]) => {
      if (typeof delai === 'number') delais.push(delai)
      return reelle(rappel, delai, ...reste)
    }) as typeof setTimeout)
    const { monde, r } = await jouer(modeleQuiRepond)
    vi.restoreAllMocks()
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    expect(demandesDe(monde)).toHaveLength(1)
    // Le filet de l'appel : 22 000 ms (`avecTimeout`) ; aucune minuterie de la question au-delà de 150 s − 120 s − 5 s de note.
    expect(delais).toContain(22_000)
    expect(delais.filter((d) => d > 25_000)).toEqual([])
  })
})

// ── edge-assistant-outils#2 à #4 : LES FILTRES DES OUTILS ───────────────────────────────────────────────────────────────────

const C = {
  commune: '6f000000-0000-4000-8000-000000000001', propre: '6f000000-0000-4000-8000-000000000002',
  aValider: '6f100000-0000-4000-8000-000000000001', validee2026: '6f100000-0000-4000-8000-000000000002',
  validee2025: '6f100000-0000-4000-8000-000000000003',
} as const

/** Hors santé (69.20Z, le monde de référence) : une catégorie commune et une du dossier, trois pièces sur deux années. */
function mondeDesPieces(m: Monde, outils: readonly { id: string; name: string; input: Record<string, unknown> }[]) {
  m.base.categories = [
    { id: C.commune, dossier_id: null, code: 'ij', libelle: 'Indemnités journalières', compte_comptable: '791000', poste_2035: 'AG' },
    { id: C.propre, dossier_id: D, code: 'achats', libelle: 'Achats fictifs', compte_comptable: '606100', poste_2035: 'BA' },
  ]
  const piece = (id: string, statut: string, jour: string, categorie_id: string) => ({
    id, dossier_id: D, tiers: 'Fournisseur Orvinel', nom_fichier: 'piece.pdf', statut, type_piece: 'achat', montant_ht: 10,
    montant_tva: 0, montant_ttc: 10, date_piece: jour, created_at: `${jour}T08:00:00Z`, confiance: 'haute', categorie_id,
    facture_id: null, devise: null,
  })
  m.base.pieces = [
    piece(C.aValider, 'a_valider', '2026-02-10', C.propre),
    piece(C.validee2026, 'validee', '2026-03-10', C.commune),
    piece(C.validee2025, 'validee', '2025-06-10', C.propre),
  ]
  modeleAuxOutils(m, outils)
}

const OUTILS_DES_PIECES = [
  { id: 'toutes', name: 'lister_pieces', input: {} },
  { id: 'a-valider', name: 'lister_pieces', input: { statut: 'a_valider' } },
  { id: 'en-2026', name: 'lister_pieces', input: { annee: 2026 } },
]

describe('filet — les filtres de lister_pieces et lister_ecritures_libres (edge-assistant-outils#2 à #4)', () => {
  it('#2 et #3 : les catégories communes nommées, le statut et l’année filtrés en base, et comptés', async () => {
    const { monde, r } = await jouer((m) => mondeDesPieces(m, OUTILS_DES_PIECES))
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    const res = resultatsDe(monde)
    const pieces = (id: string) => (res[id].pieces ?? []) as { statut?: unknown; date_piece?: unknown; categorie?: unknown }[]
    // #2 : la pièce classée sous la catégorie commune porte son libellé, jamais « sans catégorie ».
    expect(pieces('toutes').map((p) => p.categorie).sort()).toEqual(['Achats fictifs', 'Achats fictifs', 'Indemnités journalières'])
    // #3 : le statut.
    expect(res['a-valider'].total_disponible).toBe(1)
    expect(pieces('a-valider').map((p) => p.statut)).toEqual(['a_valider'])
    // #3 : l'année.
    expect(res['en-2026'].total_disponible).toBe(2)
    expect(pieces('en-2026').map((p) => String(p.date_piece).slice(0, 4))).toEqual(['2026', '2026'])
  })

  it('#4 : lister_ecritures_libres {annee} ne rend et ne compte que l’exercice demandé', async () => {
    const { monde, r } = await jouer((m) => {
      mondeDesEcrituresLibres(m, 'tresorerie')
      const libres = m.base.ecritures_libres!
      const d2025 = libres.find((e) => e.dossier_id === D)!
      libres.push({
        ...d2025, id: '1e800000-0000-4000-8000-0000000000a6', exercice: 2026, numero: 1, date: '2026-04-30', avec_extourne: false,
        piece_citee_id: null,
        lignes: [
          { compte: '622600', sens: 'debit', centimes: 5000, poste_2035: null, compte_lib: null },
          { compte: '471900', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
        ],
      })
      modeleAuxOutils(m, [
        { id: 'libres-2025', name: 'lister_ecritures_libres', input: { annee: 2025 } },
        { id: 'libres-2026', name: 'lister_ecritures_libres', input: { annee: 2026 } },
        { id: 'libres', name: 'lister_ecritures_libres', input: {} },
      ])
    })
    expect(r.statut, r.texte.slice(0, 200)).toBe(200)
    const res = resultatsDe(monde)
    const exercices = (id: string) => ((res[id].ecritures ?? []) as { exercice?: unknown }[]).map((e) => e.exercice)
    expect(res['libres-2025']).toMatchObject({ ecritures_libres: 'lues', nombre: 1, lignes_de_resultat_hors_de_la_2035: 0 })
    expect(exercices('libres-2025')).toEqual([2025])
    // L'écriture de 2026 porte une ligne de charge sans poste : hors de la 2035, comptée sous son seul exercice.
    expect(res['libres-2026']).toMatchObject({ nombre: 1, lignes_de_resultat_hors_de_la_2035: 1 })
    expect(exercices('libres-2026')).toEqual([2026])
    expect(res.libres).toMatchObject({ nombre: 2 })
  })
})
