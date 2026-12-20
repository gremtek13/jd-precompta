import { describe, expect, it } from 'vitest'
import { controleDeLOfx, ouvertureDeLOfx, type OfxAControler } from './controleDeLOfxParLEnchainement'
import type { ConventionDuSolde } from './couvertureRelue'
import { partagerParMultiplicite, recouvrements } from './importReleve'
import { relevesQuiNeTiennentPlus } from './relevesQuiNeTiennentPlus'
import { confirmationDuRetrait, mouvementsEnTrop, type AutreReleveDuRemede, type CitationsDesMouvements, type MouvementDuRemede } from './remedeDuReleve'
import { controlerSolde } from './soldeReleve'

// LA RÉPÉTITION DU 19/12/2026, REJOUÉE EN MODULE (relecture adverse de REL-BQ1-Q10 et d'OFX-COUV-Q1, drapeaux levés : ces fonctions
// ne lisent aucun drapeau, l'écran seul les lit). Avril importé en CSV, contrôlé ; puis réimporté en OFX, dont quatorze libellés
// diffèrent : le dédoublonnage (date, libellé, montant) ne les reconnaît pas, et l'OFX, contrôlé par l'enchaînement avec mars,
// boucle sur ses propres opérations. Deux relevés contrôlés qui ne tiennent plus, chacun voyant les mouvements de l'autre. Le
// remède doit les réparer en quatorze retraits, sans jamais effacer les deux exemplaires d'une opération, quel que soit l'ordre
// des clics. Données FICTIVES ; l'import est celui de l'onglet Banque (`partagerParMultiplicite`, `recouvrements`, le contrôle).

type Ligne = MouvementDuRemede
type Controle = AutreReleveDuRemede & { solde_initial: number; solde_final: number; somme_mouvements: number }
interface Operation { date: string; libelle: string; montant: number }

const AUCUNE: CitationsDesMouvements = {
  encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(), ventilations: new Set(), reglementsGroupes: new Set(),
}
const jour = (mois: number, j: number) => `2026-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`
const centimes = (n: number) => Math.round(n * 100)

// Mars : dix opérations. Avril : quarante, dont deux remboursements identiques le même jour (deux opérations réelles).
const MARS: Operation[] = Array.from({ length: 10 }, (_, i) => ({ date: jour(3, 2 + i * 3), libelle: `MARS ${i}`, montant: -(12 + i) }))
const AVRIL: Operation[] = Array.from({ length: 40 }, (_, i) => ({
  date: jour(4, 1 + Math.floor((i * 29) / 40)),
  libelle: i < 2 ? 'VIR CPAM' : `OP ${i}`,
  montant: i < 2 ? 25 : i % 4 === 0 ? 30 + i : -Math.round((5 + i * 1.37) * 100) / 100,
}))
// L'OFX d'avril : les mêmes opérations, quatorze sous un autre libellé (les deux remboursements compris).
const AUTRES_LIBELLES = new Set([0, 1, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36])
const ofxDAvril = (decalage = 0): Operation[] => AVRIL.map((o, i) => (AUTRES_LIBELLES.has(i)
  ? { date: decalage === 0 ? o.date : jour(4, Math.min(30, Number(o.date.slice(8)) + decalage)), libelle: `CB ${o.libelle}`, montant: o.montant }
  : o))

const OUVERTURE_DE_MARS = 4000
const somme = (ops: readonly Operation[]) => ops.reduce((s, o) => s + centimes(o.montant), 0) / 100
const CLOTURE_DE_MARS = Math.round((OUVERTURE_DE_MARS + somme(MARS)) * 100) / 100
const CLOTURE_D_AVRIL = Math.round((CLOTURE_DE_MARS + somme(AVRIL)) * 100) / 100

class Dossier {
  lignes: Ligne[] = []
  controles: Controle[] = []
  private n = 0
  /** L'import de l'onglet Banque : le dédoublonnage par multiplicité, le recouvrement dit, puis le contrôle gardé. */
  importer(fichier: string, ops: readonly Operation[], instant: string, controle: ReturnType<typeof controlerSolde>, convention: ConventionDuSolde) {
    const { nouvelles } = partagerParMultiplicite(ops, this.lignes)
    const recouverts = recouvrements(nouvelles.map((o) => o.date), this.lignes)
    for (const o of nouvelles) {
      this.lignes.push({
        id: `${fichier}#${this.n++}`, compte_bancaire_id: 'cb-1', date: o.date, libelle: o.libelle, montant: o.montant, statut: 'non_rapprochee',
        source_fichier: fichier, created_at: instant, id_externe: null, piece_id: null, cotisation_id: null, categorie_id: null, emprunt_id: null,
        compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false, encaissements_de_factures: false,
        prelevement_personnel: false,
      })
    }
    if (controle) {
      // Le contrôle s'écrit après les lignes (BanqueTab) : son instant suit le leur.
      this.controles.push({
        id: `controle-${fichier}`, compte_bancaire_id: 'cb-1', source_fichier: fichier, coherent: controle.coherent,
        periode_debut: controle.dateInitiale, periode_fin: controle.dateFinale, created_at: instant.replace('00Z', '01Z'),
        convention_du_solde: convention, solde_initial: controle.soldeInitial, solde_final: controle.soldeFinal,
        somme_mouvements: controle.sommeMouvements,
      })
    }
    return { ecrites: nouvelles.length, recouverts }
  }
  cartes() {
    return relevesQuiNeTiennentPlus([{ nom: null, lignes: this.lignes, controles: this.controles }]) ?? []
  }
  remedes() {
    return this.cartes().map((r) => mouvementsEnTrop(r, this.lignes, AUCUNE, null, this.controles))
  }
  retirer(id: string) {
    this.lignes = this.lignes.filter((l) => l.id !== id)
  }
  /** Avril tel qu'au relevé de la banque : chaque opération (jour et montant) autant de fois qu'elle a eu lieu. */
  avrilEnBase() {
    return this.lignes.filter((l) => l.date.startsWith('2026-04')).map((l) => `${l.date}|${centimes(l.montant)}`).sort()
  }
}

const AVRIL_ATTENDU = AVRIL.map((o) => `${o.date}|${centimes(o.montant)}`).sort()

/** Mars et avril en CSV, puis avril en OFX, contrôlé par l'enchaînement avec mars (ou au solde saisi, ou sans contrôle). */
function repetition(options: { decalage?: number; mars?: boolean; reponse?: 'enchainement' | 'saisi' | 'sans_controle' } = {}) {
  const { decalage = 0, mars = true, reponse = 'enchainement' } = options
  const d = new Dossier()
  if (mars) {
    d.importer('mars.csv', MARS, '2026-04-02T08:00:00Z',
      controlerSolde([{ date: jour(3, 1), montant: OUVERTURE_DE_MARS }, { date: jour(3, 31), montant: CLOTURE_DE_MARS }], MARS), 'matin')
  }
  d.importer('avril.csv', AVRIL, '2026-05-03T08:00:00Z',
    controlerSolde([{ date: jour(4, 1), montant: CLOTURE_DE_MARS }, { date: jour(4, 30), montant: CLOTURE_D_AVRIL }], AVRIL), 'matin')
  const ops = ofxDAvril(decalage)
  const ofx: OfxAControler = { debut: jour(4, 1), fin: jour(4, 30), solde: { date: jour(4, 30), montant: CLOTURE_D_AVRIL }, serveur: '2026-12-19', operations: ops }
  const ouverture = ouvertureDeLOfx(ofx, d.controles.map((k) => ({ ...k })), 'avril.ofx')
  const lu = controleDeLOfx(ouverture, ofx, reponse === 'saisi' ? { choix: 'saisi', texte: '3 835,00' } : reponse === 'sans_controle'
    ? { choix: 'sans_controle' } : null)
  const importOfx = d.importer('avril.ofx', ops, '2026-12-19T10:00:00Z', lu?.controle ?? null, lu?.convention ?? 'matin')
  return { d, ouverture, lu, importOfx }
}

/** Le cabinet retire, carte après carte, ce que le remède offre, jusqu'à ce qu'aucune carte n'offre plus rien. */
function reparer(d: Dossier, ordre: 'premiere' | 'derniere' | 'alterner') {
  let retraits = 0
  for (let tour = 0; tour < 200; tour++) {
    const offerts = d.remedes().map((r) => r.mouvements.filter((m) => m.refus === null))
    const cartes = offerts.map((o, i) => [o, i] as const).filter(([o]) => o.length > 0)
    if (cartes.length === 0) return retraits
    const [choisie] = ordre === 'premiere' ? cartes[0] : ordre === 'derniere' ? cartes[cartes.length - 1] : cartes[tour % cartes.length]
    d.retirer(choisie[0].ligne.id)
    retraits++
  }
  throw new Error('le remède ne converge pas')
}

describe('la répétition du 19/12/2026 : avril en CSV puis en OFX, réparé par le remède', () => {
  it('l’import de l’OFX écrit les quatorze doublons, dit le recouvrement, et l’OFX boucle par l’enchaînement avec mars', () => {
    const { d, ouverture, importOfx } = repetition()
    expect(importOfx.ecrites).toBe(14)
    expect(importOfx.recouverts.map((r) => [r.source, r.mouvements])).toEqual([['avril.csv', 40]])
    expect(ouverture).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', precedent: { fichier: 'mars.csv' }, controle: { coherent: true } })
    // Deux relevés contrôlés qui ne tiennent plus, du même écart : les quatorze doublons.
    const ecart = centimes(somme([...AUTRES_LIBELLES].map((i) => AVRIL[i])))
    expect(d.cartes().map((r) => [r.controle.source_fichier, r.ecartCentimes])).toEqual([['avril.csv', ecart], ['avril.ofx', ecart]])
  })

  it('le remède offre les quatorze doublons sur la ligne du CSV, et rien sur celle de l’OFX : un seul chemin', () => {
    const { d } = repetition()
    const [csv, ofx] = d.remedes()
    expect(csv.mouvements.filter((m) => m.refus === null)).toHaveLength(14)
    expect(csv.mouvements.every((m) => m.jumeau !== null && m.importeApres === true)).toBe(true)
    // La ligne de l'OFX voit les quarante mouvements du CSV, aucun retirable : il fait partie du relevé importé avant.
    expect(ofx.mouvements).toHaveLength(40)
    expect(ofx.mouvements.every((m) => m.refus?.startsWith('Il fait partie du relevé contrôlé « avril.csv »'))).toBe(true)
  })

  for (const ordre of ['premiere', 'derniere', 'alterner'] as const) {
    it(`quatorze retraits (${ordre} ligne d’abord) : les deux relevés tiennent, aucune opération perdue`, () => {
      const { d } = repetition()
      expect(reparer(d, ordre)).toBe(14)
      expect(d.cartes()).toEqual([])
      expect(d.avrilEnBase()).toEqual(AVRIL_ATTENDU)
    })
  }

  it('un OFX daté un jour plus tard que le CSV (aucun jumeau) : réparé de même, par « importé après », sur la ligne du CSV', () => {
    const { d } = repetition({ decalage: 1 })
    const [csv] = d.remedes()
    expect(csv.mouvements.filter((m) => m.refus === null && m.jumeau === null)).toHaveLength(14)
    expect(reparer(d, 'alterner')).toBe(14)
    expect(d.cartes()).toEqual([])
    expect(d.avrilEnBase()).toEqual(AVRIL_ATTENDU)
  })

  it('sans mars, la question se pose ; au solde saisi juste l’OFX boucle, sans contrôle il n’a pas de ligne : réparé de même', () => {
    const sansMars = repetition({ mars: false, reponse: 'saisi' })
    expect(sansMars.ouverture).toMatchObject({ etat: 'a_demander', jour: '2026-04-01' })
    expect(sansMars.lu).toMatchObject({ convention: 'matin', controle: { coherent: true } })
    expect(reparer(sansMars.d, 'derniere')).toBe(14)
    expect(sansMars.d.cartes()).toEqual([])
    const sansControle = repetition({ mars: false, reponse: 'sans_controle' })
    expect(sansControle.lu).toBeNull()
    expect(sansControle.d.cartes().map((r) => r.controle.source_fichier)).toEqual(['avril.csv'])
    expect(reparer(sansControle.d, 'premiere')).toBe(14)
    expect(sansControle.d.avrilEnBase()).toEqual(AVRIL_ATTENDU)
  })

  // (c) L'ORDRE INVERSÉ (relecture adverse du 19/12/2026, à la lumière des jumeaux à l'import) : l'OFX, le fichier aux libellés
  // changés, importé le PREMIER, puis le CSV, contrôlé. Aucune opération ne se perd, quel que soit l'ordre des clics.
  function inversee(reponse: 'enchainement' | 'sans_controle') {
    const d = new Dossier()
    d.importer('mars.csv', MARS, '2026-04-02T08:00:00Z',
      controlerSolde([{ date: jour(3, 1), montant: OUVERTURE_DE_MARS }, { date: jour(3, 31), montant: CLOTURE_DE_MARS }], MARS), 'matin')
    const ops = ofxDAvril()
    // La banque a répondu le 03/05 (DTSERVER), le jour de l'import : le solde du 30/04 est celui d'un jour clos (7d388e2e).
    const ofx: OfxAControler = { debut: jour(4, 1), fin: jour(4, 30), solde: { date: jour(4, 30), montant: CLOTURE_D_AVRIL }, serveur: jour(5, 3), operations: ops }
    // Sans contrôle : l'OFX importé avant que l'enchaînement ne le contrôle (le drapeau d'OFX-COUV-Q1 baissé), sans relevé contrôlé.
    const lu = reponse === 'sans_controle' ? null : controleDeLOfx(ouvertureDeLOfx(ofx, d.controles.map((k) => ({ ...k })), 'avril.ofx'), ofx, null)
    d.importer('avril.ofx', ops, '2026-05-03T08:00:00Z', lu?.controle ?? null, lu?.convention ?? 'matin')
    d.importer('avril.csv', AVRIL, '2026-12-19T10:00:00Z',
      controlerSolde([{ date: jour(4, 1), montant: CLOTURE_DE_MARS }, { date: jour(4, 30), montant: CLOTURE_D_AVRIL }], AVRIL), 'matin')
    return d
  }
  /** Chaque opération d'avril encore en base au moins autant de fois qu'elle a eu lieu. */
  const rienDePerdu = (d: Dossier) => {
    const enBase = d.avrilEnBase()
    return AVRIL_ATTENDU.every((k) => enBase.filter((x) => x === k).length >= AVRIL_ATTENDU.filter((x) => x === k).length)
  }

  for (const ordre of ['premiere', 'derniere', 'alterner'] as const) {
    it(`(c) l’OFX contrôlé importé le premier : les quatorze exemplaires du CSV se retirent (${ordre} ligne d’abord), rien de perdu`, () => {
      const d = inversee('enchainement')
      expect(reparer(d, ordre)).toBe(14)
      expect(d.cartes()).toEqual([])
      expect(d.avrilEnBase()).toEqual(AVRIL_ATTENDU)
      expect(d.lignes.filter((l) => l.date.startsWith('2026-04') && l.source_fichier === 'avril.csv')).toEqual([])
    })
  }

  it('(c) l’OFX sans contrôle importé le premier : seuls les doubles aux libellés compatibles ont une preuve, et REMEDE-Q2 les retient, rien de perdu', () => {
    const d = inversee('sans_controle')
    const [csv] = d.remedes()
    // Les deux remboursements « CB VIR CPAM » retrouvent « VIR CPAM » ; « CB OP 3 » et « OP 3 » ne se rapprochent pas (`compatibilite`).
    const cpam = csv.mouvements.filter((m) => m.jumeau !== null && m.libelleCompatible)
    expect(cpam.map((m) => m.ligne.libelle)).toEqual(['CB VIR CPAM', 'CB VIR CPAM'])
    expect(csv.mouvements.filter((m) => m.jumeau !== null && !m.libelleCompatible)).toHaveLength(12)
    // REMEDE-Q2 (A), tranchée le 20/12/2026 : deux crédits en double, quand les douze autres doublons (sans preuve) creusent l'écart
    // vers le bas — les retirer seuls l'éloigneraient de zéro, et ils ne s'offrent pas. Le relevé ne se répare pas d'ici.
    expect(csv.releve.ecartCentimes).toBeLessThan(0)
    expect(cpam.every((m) => m.refus?.startsWith('Le retirer ne rapprocherait pas de zéro l’écart du relevé'))).toBe(true)
    expect(reparer(d, 'alterner')).toBe(0)
    expect(rienDePerdu(d)).toBe(true)
    expect(d.cartes().map((r) => r.controle.source_fichier)).toEqual(['avril.csv'])
  })

  it('REMEDE-Q2 (A) : les quatorze doublons des deux sens s’offrent ensemble — seuls, les crédits éloigneraient l’écart que leur ensemble ramène à zéro', () => {
    const { d } = repetition()
    const [csv] = d.remedes()
    const offerts = csv.mouvements.filter((m) => m.refus === null)
    expect(offerts).toHaveLength(14)
    // Des doublons des deux sens : certains, seuls, éloigneraient l'écart, et la confirmation le dit.
    const seulsIlsEloignent = offerts.filter((m) => m.avecLesAutresDesignes)
    expect(seulsIlsEloignent.length).toBeGreaterThan(0)
    expect(confirmationDuRetrait(seulsIlsEloignent[0], csv.releve)).toMatch(/Seul, le retirer éloigne de zéro l’écart du relevé « avril\.csv » .*avec les autres mouvements désignés de ce relevé, leur retrait l’annule exactement : retirez-les tous\./)
  })
})
