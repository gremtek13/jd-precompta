import { beforeAll, describe, expect, it, vi } from 'vitest'
import { composer, tirerLAnnee, type AnneeTiree, type Options } from '../test/repetitionTiree'
import { CAS_PLANTES } from '../test/derniersLotsPlantes'
import { modeleDeTest } from '../test/modeles'
import { genererPisteAuditCsv, type LignePisteAudit } from './pisteAudit'
import { mettreEnFormePourAcd, REGLAGES_PROPOSES_ACD } from './profilsDExport'
import { mettreEnFormePourQuadra } from './profilQuadra'
import { mettreEnFormePourTra, type JournalTra } from './profilTra'
import { colonne, mettreEnFormeDelimite } from './profilDelimite'
import { genererEtatDesEcrituresLibresCsv, lignesDeLEtat } from './etatDesEcrituresLibres'
import { auxiliaireDuTiers } from './engagement'
import { libelleDUnePiece, tiersAuFec } from './libellesDesVentes'
import { formatDate } from './format'
import type { Piece } from './types'
import {
  pieceAuxEcritures, piecesAuxEcritures, regleDuTiersDesPieces, TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante,
} from './tiersDesPiecesEnSante'

// PATIENT-FEC-Q1 (24/12/2026) : OÙ LE TIERS LU D'UNE PIÈCE « AUTRE » OU « ACHAT » D'UN DOSSIER DE SANTÉ RESSORT, ÉTABLI SUR L'ANNÉE
// TIRÉE DES DERNIERS LOTS (graine 1, src/test/derniersLotsPlantes.ts, comme fecVingtDeuxChampsDesDerniersLots.test.ts), puis la
// réponse (A) préparée (lib/tiersDesPiecesEnSante.ts). Deux noms de patients plantés : l'un dans le tiers d'une pièce « autre »,
// l'autre dans celui d'une pièce d'« achat » (une note d'honoraires mal classée), toutes deux réglées par le relevé.

const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./tiersDesPiecesEnSanteDrapeau', () => ({ get TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU() { return drapeau.leve } }))

const AUTRE = 'PATIENTEAUTRE'
const ACHAT = 'PATIENTEACHAT'
const SANTE: TiersDesPiecesEnSante = { etat: 'regle', sante: true }
const HORS_SANTE: TiersDesPiecesEnSante = { etat: 'regle', sante: false }

interface Jeu { a: AnneeTiree; autre: Piece; achat: Piece; o: Options }
function planter(): Jeu {
  const a = tirerLAnnee(1)
  let o: Options = {}
  for (const cas of CAS_PLANTES) o = { ...o, ...cas.planter(a) }
  const reglees = new Set(a.mouvements.flatMap((m) => m.classement.type === 'piece' ? [m.classement.pieceId] : []))
  const [x, y] = a.pieces.filter((p) => p.type_piece === 'achat' && reglees.has(p.id) && p.date_piece !== null)
  x.type_piece = 'autre'
  x.tiers = `Mme ${AUTRE}`
  y.tiers = `Mme ${ACHAT}`
  return { a, autre: x, achat: y, o }
}

/** Tout ce qui sort d'une année composée, sur les pièces préparées sous la règle. */
function sorties(regle: TiersDesPiecesEnSante) {
  const { a, autre, achat, o } = planter()
  a.pieces = piecesAuxEcritures(a.pieces, regle)
  const k = composer(a, o)
  const fec22 = k.vingtDeux().fec
  const journaux = { AC: 'HA', VE: 'VT', BQ: 'B1', OD: 'OD', AN: 'AN', CA: 'CA' }
  const journal = (code: string): JournalTra => ({ code, libelle: code, nature: 'OD', typeDePiece: 'OD', contrepartie: '' })
  const acd = mettreEnFormePourAcd(fec22, REGLAGES_PROPOSES_ACD)
  const quadra = mettreEnFormePourQuadra(fec22, { encodage: 'windows-1252', finDEnregistrement: 'crlf', longueurDesComptes: 8, journaux, sansANouveaux: false })
  const tra = mettreEnFormePourTra(fec22, {
    encodage: 'windows-1252', finDEnregistrement: 'crlf', longueurDesComptes: 8, produit: 'S5', origine: 'CLI', nouvelleAnalytique: 'X',
    numeroDePiece: 'vide', journaux: Object.fromEntries(Object.entries(journaux).map(([k2, v]) => [k2, journal(v)])), sansANouveaux: false, cheminDesJustificatifs: null,
  }, { avecJustificatifs: false })
  const delimite = mettreEnFormeDelimite(fec22, {
    separateur: 'point_virgule', encodage: 'utf8', finDeLigne: 'crlf', entete: true, formatDeDate: 'jj/mm/aaaa', separateurDecimal: 'virgule',
    montants: 'debit_credit', guillemets: 'si_necessaire', longueurDesComptes: 8, journaux, sansANouveaux: false,
    colonnes: ['journal_code', 'numero_ecriture', 'date', 'compte', 'compte_aux', 'compte_aux_lib', 'libelle', 'debit', 'credit'].map((c) => colonne(c as Parameters<typeof colonne>[0])),
  }, null, null)
  for (const e of [acd, quadra, tra, delimite]) if (!e.ok) throw new Error(`export refusé : ${JSON.stringify(e)}`)
  // L'état des écritures libres : une écriture qui cite la pièce « autre ».
  const libre = (o.ecrituresLibres ?? [])[0]
  const etat = genererEtatDesEcrituresLibresCsv(lignesDeLEtat([{ ...libre, motif: 'Régularisation', piece_citee_id: autre.id, contre_passe_id: null }], 2025, {
    mode: 'tresorerie', auteurs: new Map(), pieces: new Map(a.pieces.map((p) => [p.id, p])), contrePassation: false,
  }), false)
  return {
    autre, achat, k, fec18: k.fec, fec22, piste: k.piste, pisteCsv: genererPisteAuditCsv(k.piste),
    acd: (acd as { texte: string }).texte, quadra: (quadra as { texte: string }).texte, tra: (tra as { texte: string }).texte,
    delimite: (delimite as { texte: string }).texte, etat,
  }
}

/** Les colonnes d'un FEC où un nom ressort, et sur combien de lignes. */
function colonnesDuFec(fec: string, nom: string): Record<string, number> {
  const [entete, ...lignes] = fec.split('\r\n').filter((l) => l !== '').map((l) => l.split('\t'))
  const compte: Record<string, number> = {}
  for (const l of lignes) l.forEach((v, i) => { if (v.includes(nom)) compte[entete[i]] = (compte[entete[i]] ?? 0) + 1 })
  return compte
}
function champsDeLaPiste(piste: readonly LignePisteAudit[], nom: string): string[] {
  return [...new Set(piste.flatMap((l) => Object.entries(l).filter(([, v]) => typeof v === 'string' && v.includes(nom)).map(([c]) => c)))].sort()
}

let hier: ReturnType<typeof sorties>
let levee: ReturnType<typeof sorties>
beforeAll(() => {
  hier = sorties(TIERS_DES_PIECES_COMME_HIER)
  levee = sorties(SANTE)
})

describe('PATIENT-FEC-Q1 établi : où le tiers lu d’une pièce « autre » ou « achat » ressort aujourd’hui', () => {
  it('au FEC à dix-huit et à vingt-deux champs : EcritureLib seul, sur chaque ligne de la pièce (aucun 401 en trésorerie)', () => {
    for (const nom of [AUTRE, ACHAT]) {
      for (const fec of [hier.fec18, hier.fec22]) {
        const c = colonnesDuFec(fec, nom)
        expect(Object.keys(c)).toEqual(['EcritureLib'])
        expect(c.EcritureLib).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('à la piste d’audit : le libellé et le tiers de la pièce, et donc son CSV', () => {
    for (const nom of [AUTRE, ACHAT]) {
      expect(champsDeLaPiste(hier.piste, nom)).toEqual(['libelle', 'pieceTiers'])
      expect(hier.pisteCsv).toContain(nom)
    }
  })

  it('dans les quatre profils d’export, qui remettent en forme le FEC : ACD, Quadra, TRA, texte délimité', () => {
    for (const nom of [AUTRE, ACHAT]) for (const texte of [hier.acd, hier.quadra, hier.tra, hier.delimite]) expect(texte).toContain(nom)
  })

  it('en engagement, au compte auxiliaire du 401 (CompAuxNum et CompAuxLib) : « autre » comme « achat »', () => {
    const modele = modeleDeTest('engagement')
    for (const [type, nom] of [['autre', AUTRE], ['achat', ACHAT]] as const) {
      const aux = auxiliaireDuTiers(tiersAuFec({ type_piece: type, tiers: `Mme ${nom}` }), modele.plan.fournisseurs, modele)
      expect(aux?.lib).toBe(`Mme ${nom}`)
      expect(aux?.num).toContain(nom)
    }
  })

  it('jamais dans l’état des écritures libres, qui ne lit d’une pièce citée que son dépôt et son empreinte', () => {
    expect(hier.etat).not.toContain(AUTRE)
    expect(hier.etat).toContain('EL2025')
  })
})

describe('la réponse (A) préparée : une pièce « autre » d’un dossier de santé s’écrit « Pièce du JJ/MM/AAAA », au compte « divers »', () => {
  it('l’état réel du drapeau est levé : la réponse (A) du cabinet, le 25/12/2026', async () => {
    const reel = await vi.importActual<typeof import('./tiersDesPiecesEnSanteDrapeau')>('./tiersDesPiecesEnSanteDrapeau')
    expect(reel.TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU).toBe(true)
  })

  it('le drapeau baissé, la règle est celle d’hier, quel que soit le dossier', () => {
    drapeau.leve = false
    for (const code of ['86.90D', '69.20Z', null, undefined]) expect(regleDuTiersDesPieces(code, 'aucun')).toBe(TIERS_DES_PIECES_COMME_HIER)
  })

  it('le drapeau levé, la règle de la section, du côté fermé', () => {
    drapeau.leve = true
    try {
      expect(regleDuTiersDesPieces('86.90D', 'aucun')).toEqual(SANTE)
      expect(regleDuTiersDesPieces('47.73Z', 'aucun')).toEqual(SANTE)
      expect(regleDuTiersDesPieces('69.20Z', 'au-moins-un')).toEqual(SANTE)
      expect(regleDuTiersDesPieces('69.20Z', 'inconnu')).toEqual(SANTE)
      expect(regleDuTiersDesPieces(null, 'aucun')).toEqual(SANTE)
      expect(regleDuTiersDesPieces('69.20Z', 'aucun')).toEqual(HORS_SANTE)
    } finally { drapeau.leve = false }
  })

  it('comme hier ou hors de la santé : les pièces mêmes, et tout ce qui sort à l’octet', () => {
    const p = { type_piece: 'autre' as const, tiers: 'X' }
    expect(pieceAuxEcritures(p, TIERS_DES_PIECES_COMME_HIER)).toBe(p)
    expect(pieceAuxEcritures(p, HORS_SANTE)).toBe(p)
    const liste = [p, { type_piece: 'achat' as const, tiers: 'Y' }]
    expect(piecesAuxEcritures(liste, HORS_SANTE)).toBe(liste)
    const horsSante = sorties(HORS_SANTE)
    for (const cle of ['fec18', 'fec22', 'pisteCsv', 'acd', 'quadra', 'tra', 'delimite', 'etat'] as const) expect(horsSante[cle]).toBe(hier[cle])
  })

  it('en santé, ni le FEC, ni la piste, ni un profil ne nomment plus le tiers de la pièce « autre »', () => {
    for (const texte of [levee.fec18, levee.fec22, levee.pisteCsv, levee.acd, levee.quadra, levee.tra, levee.delimite]) expect(texte).not.toContain(AUTRE)
    expect(champsDeLaPiste(levee.piste, AUTRE)).toEqual([])
    const libelle = `Pièce du ${formatDate(levee.autre.date_piece!)}`
    const lignes = levee.k.brouillon.filter((e) => e.piece_id === levee.autre.id)
    expect(lignes.length).toBeGreaterThanOrEqual(2)
    expect(new Set(lignes.map((e) => e.libelle))).toEqual(new Set([libelle]))
    expect(libelleDUnePiece(pieceAuxEcritures(levee.autre, SANTE))).toBe(libelle)
  })

  it('en engagement, son 401 au compte « divers »', () => {
    const modele = modeleDeTest('engagement')
    const aux = auxiliaireDuTiers(tiersAuFec(pieceAuxEcritures({ type_piece: 'autre', tiers: `Mme ${AUTRE}` }, SANTE)), modele.plan.fournisseurs, modele)
    expect(aux?.num).toMatch(/DIVERS$/)
    expect(aux?.lib).not.toContain(AUTRE)
  })

  it('une pièce d’achat garde son tiers : une note d’honoraires mal classée en achat part au FEC (une erreur de classement que rien ne devine)', () => {
    expect(colonnesDuFec(levee.fec22, ACHAT)).toEqual(colonnesDuFec(hier.fec22, ACHAT))
    expect(levee.acd).toContain(ACHAT)
  })

  it('rien d’autre ne change : les cases de la 2035, les comptes et les montants de chaque ligne', () => {
    expect(Object.fromEntries(levee.k.cases)).toEqual(Object.fromEntries(hier.k.cases))
    const sansLibelle = (b: typeof hier.k.brouillon) => b.map(({ libelle: _l, ...r }) => r)
    expect(sansLibelle(levee.k.brouillon)).toEqual(sansLibelle(hier.k.brouillon))
  })
})
