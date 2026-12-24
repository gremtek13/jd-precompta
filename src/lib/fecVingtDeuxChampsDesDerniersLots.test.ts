import { beforeAll, describe, expect, it } from 'vitest'
import { composer, tirerLAnnee, type AnneeTiree, type Composition, type Options } from '../test/repetitionTiree'
import { CAS_PLANTES, LIGNES_DES_COMPTES, LIGNES_DES_DONT, faitsDeLAnneeTiree, sortie } from '../test/derniersLotsPlantes'
import { controlerLeFec, ENTETE_18, ENTETE_22 } from '../../outils/fec/controleur.mjs'
import { CODES_DE_LIGNE, codeDeLaNatOp, confronter, contreCalculer2035, type FaitsHorsDuFec } from '../../outils/fec/contreCalcul2035.mjs'
import { arrondirPourFormulaire, caseDuPoste, SECONDES_CASES } from './cases2035'
import type { SourceDeclaration } from './declaration2035'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon } from './types'
import type { LigneFec } from './fec'

// LE FEC À VINGT-DEUX CHAMPS DES ANNÉES COMPOSÉES PAR LES DERNIERS LOTS (24/12/2026). Le FEC que l'expert-comptable du premier dossier
// réel importera est celui d'un BNC en trésorerie à vingt-deux champs (`CHAMPS_BNC_EXPORTES` levé : DateRglt, ModeRglt, NatOp,
// IdClient ; LPF, art. A47 A-1, VIII, 7°). Ici, l'année tirée (graines 1 et 2) porte TOUS les cas des derniers lots ensemble
// (src/test/derniersLotsPlantes.ts : la part non déductible, le rejet repris, la CFP et la CURPS, les cases « dont », la ventilation,
// les écritures libres, la voiture aux frais réels, la régularisation remboursée), une sortie du registre, des modes de règlement
// posés, et des noms de patients plantés dans les factures et les libellés des crédits — que rien ne doit laisser passer. Le fichier
// se juge en adversaire : le contrôleur indépendant (outils/fec/controleur.mjs), NatOp ligne par ligne contre la case où la 2035
// range le montant de sa source (`contributions`), la date et le mode du règlement contre le paiement qui fait compter la pièce,
// IdClient, les libellés, la somme par NatOp contre chaque case, et les dix-huit premières colonnes contre le fichier à dix-huit.

const ANNEE = 2025
const enOctets = (t: string) => new TextEncoder().encode(t)
const objet = (m: Map<string, number>) => Object.fromEntries(m)
const c = (n: number) => Math.round(n * 100)
const PATIENT = 'PATIENTEFICTIVE'

interface Jeu { graine: number; pieceMixte: string; a: AnneeTiree; k: Composition; sorties: SortieEnBase[]; faits: FaitsHorsDuFec; fec22: string; lignes: LigneFec[];
  paiements: ReturnType<Composition['vingtDeux']>['paiements'] }

function toutEnsemble(graine: number): Jeu {
  const a = tirerLAnnee(graine)
  // Des noms de patients, là où l'application en recevrait : le client d'une facture et le libellé du crédit qui la paie.
  a.factures.forEach((f, n) => { f.facture.tiers_nom = `Mme ${PATIENT} ${n}` })
  for (const m of a.mouvements) if (m.classement.type === 'encaissements') m.libelle = `VIR SEPA MME ${PATIENT} ${m.libelle.split(' ').at(-1)}`
  let o: Options = {}
  const faits: Partial<FaitsHorsDuFec> = {}
  let lignesDesComptes: FaitsHorsDuFec['lignesDesComptes'] = { ...LIGNES_DES_COMPTES, ...LIGNES_DES_DONT }
  for (const cas of CAS_PLANTES) {
    o = { ...o, ...cas.planter(a) }
  }
  // Une pièce réglée le même jour en partie par la carte, en partie en espèces par la caisse : deux règlements d'une date.
  const mixte = a.mouvements.find((m) => m.classement.type === 'piece' && m.libelle.startsWith('CB FOURNISSEUR') && m.date >= '2025-02-01' && m.montant < -30)!
  const pieceMixte = mixte.classement.type === 'piece' ? mixte.classement.pieceId : ''
  mixte.montant = Math.round((mixte.montant + 10) * 100) / 100
  a.operationsDeCaisse.push({ ...a.operationsDeCaisse.find((x) => x.genre === 'paiement')!, id: '00000000-0000-4000-8006-000000000099',
    date: mixte.date, montant: -10, piece_id: pieceMixte, cree_le: `${mixte.date}T18:00:00Z` })
  const table = a.immobilisations[1]
  const sorties = [sortie(table, 2, { date: '2025-09-30', prix: Math.round((table.valeur + 300) * 100) / 100 })]
  o = {
    ...o, sorties,
    modeDeReglement: (x) => x.libelle.startsWith('PRLV LOYER') ? 'Prélèvement' : x.libelle.startsWith('CB FOURNISSEUR') ? 'Carte bancaire'
      : x.libelle.startsWith('VERSEMENT ESPECES') ? 'Espèces' : null,
  }
  const k = composer(a, o)
  const cases = objet(k.cases)
  for (const cas of CAS_PLANTES) {
    const plus = cas.faits?.(a, cases) ?? {}
    lignesDesComptes = { ...lignesDesComptes, ...(plus.lignesDesComptes ?? {}) }
    Object.assign(faits, plus)
  }
  const v = k.vingtDeux()
  return {
    graine, pieceMixte, a, k, sorties, fec22: v.fec, lignes: v.numerotation.lignes, paiements: v.paiements,
    faits: { ...faitsDeLAnneeTiree(a, ANNEE, sorties), ...faits, lignesDesComptes },
  }
}

const colonnes = (fec: string) => fec.split('\r\n').filter((l) => l !== '').map((l) => l.split('\t'))
const classe67 = (compte: string) => compte.startsWith('6') || compte.startsWith('7')

// La source d'une ligne du brouillon telle que la 2035 la désigne (`SourceDeclaration`) : la règle de la concordance
// (lib/concordance2035.ts, `referenceDeLEcriture`), redite ici pour rapprocher chaque ligne de la contribution qui la compte.
// L'écriture d'une sortie porte le complément de dotation du bien jusqu'à la veille : la 2035 le compte sous le BIEN (CH).
function cleDeLaLigne(e: EcritureBrouillon, sorties: readonly SortieEnBase[]): string {
  if (e.ecriture_libre_id) return `libre:${e.ecriture_libre_id}`
  if (e.sortie_id) return `bien:${sorties.find((x) => x.id === e.sortie_id)!.immobilisation_id}`
  if (e.piece_id) return `piece:${e.piece_id}`
  if (e.operation_caisse_id) return `caisse:${e.operation_caisse_id}`
  if (e.encaissement_id) return `encaissement:${e.encaissement_id}`
  if (e.facture_id) return `facture:${e.facture_id}`
  if (e.immobilisation_id) return `bien:${e.immobilisation_id}`
  if (e.vehicule_id) return `vehicule:${e.vehicule_id}`
  if (e.cotisation_id) return `cotisation:${e.cotisation_id}`
  if (e.ligne_bancaire_id) return `mouvement:${e.ligne_bancaire_id}`
  return `ecriture:${e.id}`
}
function cleDeLaSource(s: SourceDeclaration): string {
  switch (s.type) {
    case 'cotisation': return s.ligne ? `mouvement:${s.ligne.id}` : `cotisation:${s.id}`
    case 'csg': return 'csg'
    case 'frais_d_encaissements': return `mouvement:${s.id}`
    case 'ecriture_libre': return `libre:${s.id}`
    default: return `${s.type}:${s.id}`
  }
}
/** Le code de case porteuse et la case « dont » (ou DB) d'un poste de la 2035, tels que `repartirEnCases` les range. */
function casesDuPoste(poste: string): { porteuse: string | null; aussi: string | null } {
  return { porteuse: caseDuPoste(poste)?.code ?? null, aussi: SECONDES_CASES.get(poste)?.aussi ?? null }
}

const GRAINES = [1, 2]
const jeux = new Map<number, Jeu>()
beforeAll(() => { for (const g of GRAINES) jeux.set(g, toutEnsemble(g)) })

describe('le FEC à vingt-deux champs d’une année qui porte tous les derniers lots', () => {
  it.each(GRAINES)('graine %i : le contrôleur indépendant ne relève aucune faute, à dix-huit comme à vingt-deux champs', (g) => {
    const j = jeux.get(g)!
    for (const [fec, entete] of [[j.k.fec, ENTETE_18], [j.fec22, ENTETE_22]] as const) {
      const r = controlerLeFec(enOctets(fec), { exercice: ANNEE })
      expect({ g, fautes: r.fautes }).toEqual({ g, fautes: [] })
      expect(r.entete).toEqual(entete)
    }
  })

  // Les mêmes lignes, à l'octet hors du numéro d'écriture ; et les mêmes écritures, sauf celle d'une pièce que deux règlements d'une
  // même date paient (le relevé et la caisse) : à vingt-deux champs, une écriture n'a qu'un ModeRglt, et la numérotation la scinde
  // par règlement (`scinderParMode`, lib/fec.ts, FEC22c) — le fichier à dix-huit, que plus rien n'exporte en trésorerie depuis la
  // levée du drapeau, la garde d'un tenant. La scission décale les numéros qui suivent dans son journal, rien d'autre.
  it.each(GRAINES)('graine %i : les dix-huit premières colonnes du fichier à vingt-deux sont celles du fichier à dix-huit, la scission par règlement exceptée', (g) => {
    const j = jeux.get(g)!
    const dixHuit = colonnes(j.k.fec)
    const vingtDeux = colonnes(j.fec22)
    expect(vingtDeux[0]).toEqual(ENTETE_22)
    expect(new Set(vingtDeux.map((l) => l.length))).toEqual(new Set([22]))
    expect(vingtDeux.length).toBe(dixHuit.length)
    const sansNumero = (l: readonly string[]) => [...l.slice(0, 2), ...l.slice(3, 18)].join('\t')
    const numerosDe = new Map<string, string[]>()
    for (const l of dixHuit.slice(1)) numerosDe.set(sansNumero(l), [...(numerosDe.get(sansNumero(l)) ?? []), l[2]])
    const versLes18 = new Map<string, Set<string>>()
    for (const l of vingtDeux.slice(1)) {
      const n = numerosDe.get(sansNumero(l))?.shift()
      expect({ ligne: l.join('\t'), retrouvee: n !== undefined }).toEqual({ ligne: l.join('\t'), retrouvee: true })
      versLes18.set(l[2], new Set([...(versLes18.get(l[2]) ?? []), n!]))
    }
    // Chaque écriture à vingt-deux vient d'une seule écriture à dix-huit ; une écriture à dix-huit se scinde, ou se garde.
    expect([...versLes18.values()].filter((x) => x.size !== 1)).toEqual([])
    const parUne18 = new Map<string, string[]>()
    for (const [n22, n18] of versLes18) parUne18.set([...n18][0], [...(parUne18.get([...n18][0]) ?? []), n22])
    const scindees = [...parUne18].filter(([, n22]) => n22.length > 1).map(([n18]) => dixHuit.find((l) => l[2] === n18)![8])
    expect(scindees).toEqual([j.lignes.find((l) => l.ecriture.piece_id === j.pieceMixte)!.pieceRef])
  })

  it.each(GRAINES)('graine %i : NatOp de chaque ligne de charge ou de produit nomme la case où la 2035 compte le montant de sa source', (g) => {
    const j = jeux.get(g)!
    const contributions = new Map<string, { poste: string; compte: string | null; centimes: number }[]>()
    for (const x of j.k.declaration.contributions) {
      const cle = cleDeLaSource(x.source)
      contributions.set(cle, [...(contributions.get(cle) ?? []), { poste: x.poste, compte: x.compte, centimes: x.centimes }])
    }
    const ecarts: unknown[] = []
    let vues = 0
    for (const l of j.lignes) {
      const e = l.ecriture
      if (!classe67(e.compte) || l.champsBnc === null) continue
      vues++
      const natOp = l.champsBnc.natOp
      const code = codeDeLaNatOp(natOp)
      const dite = code === null ? null : CODES_DE_LIGNE[code as keyof typeof CODES_DE_LIGNE]
      const cle = cleDeLaLigne(e, j.sorties)
      const postes = [...new Set((contributions.get(cle) ?? []).filter((x) => x.compte === e.compte).map((x) => x.poste))]
      const attendues = postes.map(casesDuPoste)
      const attendue = attendues.length === 1 ? attendues[0] : null
      const ok = attendues.length === 0 ? dite === null
        : attendue !== null && dite !== null && dite.porteuse === attendue.porteuse && (dite.aussi ?? null) === attendue.aussi
      if (!ok) ecarts.push({ cle, compte: e.compte, montant: e.montant, natOp, postes, attendues })
    }
    expect(vues).toBeGreaterThan(100)
    expect(ecarts).toEqual([])
  })

  it.each(GRAINES)('graine %i : la somme des lignes par NatOp redonne chaque case de la 2035, à l’euro', (g) => {
    const j = jeux.get(g)!
    const parCase = new Map<string, number>()
    const ajouter = (code: string, centimes: number) => parCase.set(code, (parCase.get(code) ?? 0) + centimes)
    for (const l of j.lignes) {
      const e = l.ecriture
      if (!classe67(e.compte) || l.champsBnc === null) continue
      const code = codeDeLaNatOp(l.champsBnc.natOp)
      if (code === null) continue
      const ligne = CODES_DE_LIGNE[code as keyof typeof CODES_DE_LIGNE]
      const produit = e.compte.startsWith('7')
      const signe = (e.sens === 'credit') === produit ? 1 : -1
      ajouter(ligne.porteuse, signe * c(e.montant))
      if (ligne.aussi) ajouter(ligne.aussi, signe * c(e.montant))
    }
    const arrondies = objet(arrondirPourFormulaire(j.k.cases, ANNEE))
    const ecarts = [...parCase].filter(([code, centimes]) => Math.round(centimes / 100) !== (arrondies[code] ?? 0)
      && Math.abs(centimes - c(j.k.cases.get(code) ?? 0)) > 0)
      .map(([code, centimes]) => ({ code, natOp: centimes, deLa2035: c(j.k.cases.get(code) ?? 0) }))
    // Chaque case que les derniers lots remplissent est vue, pour qu'une NatOp qui ne dirait rien ne passe pas pour juste.
    for (const code of ['AA', 'AB', 'AC', 'AF', 'DB', 'BA', 'BS', 'BF', 'BG', 'BW', 'BH', 'BK', 'BZ', 'BU', 'BM', 'BY', 'BN', 'CH']) {
      expect({ code, vue: (parCase.get(code) ?? 0) !== 0 }).toEqual({ code, vue: true })
    }
    expect(ecarts).toEqual([])
  })

  it.each(GRAINES)('graine %i : DateRglt et ModeRglt disent le paiement qui fait compter la pièce, le mouvement, la caisse', (g) => {
    const j = jeux.get(g)!
    const ecarts: unknown[] = []
    const mouvementDe = new Map(j.k.lignes.map((l) => [l.id, l]))
    const operationDe = new Map(j.a.operationsDeCaisse.map((o) => [o.id, o]))
    const encaissementDe = new Map(j.k.entrees.encaissements.map((x) => [x.id, x]))
    const modesVus = new Set<string>()
    for (const l of j.lignes) {
      const e = l.ecriture
      const champs = l.champsBnc!
      const attendu = ((): { date: string; mode: string } | 'sans' | null => {
        if (e.ecriture_libre_id || e.sortie_id || e.immobilisation_id || e.vehicule_id) return 'sans'
        if (e.encaissement_id) {
          const x = encaissementDe.get(e.encaissement_id)!
          return { date: x.date_encaissement, mode: x.moyen === 'especes' ? 'Espèces' : 'Virement' }
        }
        if (e.facture_id) return 'sans'
        if (e.operation_caisse_id) return { date: operationDe.get(e.operation_caisse_id)!.date, mode: 'Espèces' }
        if (e.piece_id) {
          const piece = j.a.pieces.find((p) => p.id === e.piece_id)!
          if (piece.type_piece === 'note_frais') return { date: piece.date_piece!, mode: 'Compte personnel' }
          // Le règlement de CETTE écriture : les mouvements et les opérations de caisse que ses lignes portent, chacun un paiement de
          // la pièce à cette date (`paiementsDesPieces`) ; une écriture scindée n'en porte qu'un.
          const paiements = (j.paiements.get(piece.id) ?? []).filter((p) => p.date === e.date)
          const sesLignes = j.lignes.filter((x) => x.journal === l.journal && x.numero === l.numero).map((x) => x.ecriture)
          const modes = new Set(sesLignes.flatMap((x) => x.operation_caisse_id
            ? (paiements.some((p) => p.origine === 'caisse' && p.operation_caisse_id === x.operation_caisse_id) ? ['Espèces'] : ['?'])
            : x.ligne_bancaire_id ? (paiements.some((p) => p.origine !== 'caisse' && p.id === x.ligne_bancaire_id) ? [mouvementDe.get(x.ligne_bancaire_id)!.mode_reglement ?? 'Banque'] : ['?'])
              : []))
          if (paiements.length === 0 || modes.size === 0) return null
          return { date: e.date, mode: modes.size === 1 ? [...modes][0] : 'Banque' }
        }
        if (e.cotisation_id && !e.ligne_bancaire_id) {
          return { date: j.a.cotisations.find((x) => x.id === e.cotisation_id)!.paiement_personnel_le!, mode: 'Compte personnel' }
        }
        if (e.ligne_bancaire_id) {
          const m = mouvementDe.get(e.ligne_bancaire_id)!
          return { date: m.date, mode: m.mode_reglement ?? 'Banque' }
        }
        return null
      })()
      const lu = { date: champs.dateRglt, mode: champs.modeRglt }
      const ok = attendu === null ? false : attendu === 'sans' ? lu.date === '' && lu.mode === '' : lu.date === attendu.date && lu.mode === attendu.mode
      if (!ok) ecarts.push({ compte: e.compte, date: e.date, libelle: e.libelle, lu, attendu })
      modesVus.add(lu.mode)
    }
    expect(ecarts).toEqual([])
    expect([...modesVus].sort()).toEqual(['', 'Banque', 'Carte bancaire', 'Compte personnel', 'Espèces', 'Prélèvement', 'Virement'])
  })

  it.each(GRAINES)('graine %i : ni IdClient ni aucune colonne ne nomme un patient, ni ne reprend le libellé d’un crédit du relevé', (g) => {
    const j = jeux.get(g)!
    const libellesDesCredits = j.k.lignes.filter((l) => l.montant > 0).map((l) => l.libelle)
    const numeros = new Set(j.a.factures.map((f) => f.facture.numero))
    // Les noms plantés sont bien entrés : dans le relevé importé, et chez le client de chaque facture.
    expect(j.k.lignes.filter((l) => l.libelle.includes(PATIENT)).length).toBeGreaterThan(20)
    expect(j.a.factures.every((f) => f.facture.tiers_nom.includes(PATIENT))).toBe(true)
    expect(colonnes(j.fec22).filter((l) => numeros.has(l[21])).length).toBeGreaterThan(40)
    for (const l of colonnes(j.fec22)) {
      const ligne = l.join('\t')
      expect(ligne).not.toContain(PATIENT)
      for (const credit of libellesDesCredits) expect({ ligne, credit, dedans: ligne.includes(credit) }).toEqual({ ligne, credit, dedans: false })
      const idClient = l[21]
      expect({ idClient, ok: idClient === '' || idClient === 'IdClient' || numeros.has(idClient) }).toEqual({ idClient, ok: true })
    }
  })

  it.each(GRAINES)('graine %i : le contre-calcul lit le fichier à vingt-deux champs comme celui à dix-huit, sans anomalie', (g) => {
    const j = jeux.get(g)!
    const sur22 = contreCalculer2035(enOctets(j.fec22), j.faits)
    const sur18 = contreCalculer2035(enOctets(j.k.fec), j.faits)
    expect(sur22.anomalies).toEqual([])
    expect(sur22.cents).toEqual(sur18.cents)
    expect(confronter(sur22, objet(j.k.cases), objet(arrondirPourFormulaire(j.k.cases, ANNEE)))).toEqual([])
  })
})
