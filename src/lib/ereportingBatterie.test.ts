// LE CONTENU DES DÉCLARATIONS D'E-REPORTING, PAR UNE BATTERIE TIRÉE (relecture adverse FE2, 02/12/2026). ereporting.test.ts
// écrit chaque attendu à la main, cas par cas ; ici, des milliers de ventes et d'encaissements FICTIFS tirés d'une graine
// fixe (`tirage`), déclarés mois par mois d'août 2027 à février 2028, et confrontés à un ORACLE écrit à part, depuis les
// règles seules : les ventes à un particulier émises le 1er septembre 2027 ou après (BOI-TVA-DECLA-20-30-60, § 1), rangées
// à la date de la facture, un avoir en moins ; les encaissements nets des prestations de services sans option pour les
// débits (dossier général v3.2, note 119), une contre-passation en moins à sa date, un retiré pour rien. Les montants de
// chaque facture sont ceux que l'écran et la base posent (`calculerTotaux`) : la ventilation que le module refait doit s'y
// tenir au centime. Et ce que le module ne doit jamais faire : dire « rien à déclarer » ou rendre un contenu sur une
// lecture partielle, déclarer une période d'avant l'obligation, ou juger une période à cheval sur deux régimes.
import { describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import {
  declarationDesPaiements, declarationDesVentes, type ContexteDeclaration, type DossierEreporting, type EncaissementLu,
  type FactureLue, type Lecture, type LigneLue, type PartLue,
} from './ereporting'
import { calculerLigne, calculerTotaux } from './montantsFacture'
import type { RegimeEreporting } from './types'

const GRAINE = 20261202
const NOMBRE_DE_FACTURES = 2500
const AUJOURD_HUI = '2028-03-20'

const lu = <T>(lignes: T[]): Lecture<T> => ({ lignes, complete: true, motif: null })
const luEnPartie = <T>(lignes: T[]): Lecture<T> => ({ lignes, complete: false, motif: 'plafond atteint' })

const DOSSIER: DossierEreporting = {
  id: 'd1', siret: '12345678200010', statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false,
  tva_periodicite: 'trimestrielle', tva_sur_debits: false,
}
// Au réel trimestriel : les transactions et les paiements chaque mois (BOI-TVA-DECLA-20-30-50-30, § 60 ; -60, § 170).
function regime(o: Partial<RegimeEreporting> = {}): RegimeEreporting {
  return {
    id: 'r1', dossier_id: 'd1', depuis: '2026-01-01', statut_tva: 'redevable', article_exoneration: null,
    tva_periodicite: 'trimestrielle', tva_sur_debits: false, frequence_transactions: 'mois', frequence_paiements: 'mois',
    note: null, cree_par: 'u1', cree_le: '2026-01-02T10:00:00Z', retire_le: null, retire_par: null, ...o,
  }
}

const MOIS = [
  { debut: '2027-08-01', fin: '2027-08-31' }, { debut: '2027-09-01', fin: '2027-09-30' },
  { debut: '2027-10-01', fin: '2027-10-31' }, { debut: '2027-11-01', fin: '2027-11-30' },
  { debut: '2027-12-01', fin: '2027-12-31' }, { debut: '2028-01-01', fin: '2028-01-31' },
  { debut: '2028-02-01', fin: '2028-02-29' },
]
const contexte = (periode: { debut: string; fin: string }, o: Partial<ContexteDeclaration> = {}): ContexteDeclaration => ({
  periode, dossier: DOSSIER, regimes: lu([regime()]), aujourdHui: AUJOURD_HUI, ...o,
})

// Un jour du calendrier civil, compté depuis le 20 août 2027 — en UTC, sans fuseau.
const jour = (n: number) => new Date(Date.UTC(2027, 7, 20 + n)).toISOString().slice(0, 10)
const JOURS = 194 // jusqu'au 29 février 2028 inclus
const finDuMois = (d: string) => MOIS.find((m) => d >= m.debut && d <= m.fin)?.fin as string
const choisir = <T>(t: () => number, xs: readonly T[]): T => xs[entierTire(t, xs.length)]
const cents = (n: number) => Math.round(n * 100) + 0

interface Tiree { facture: FactureLue; lignes: LigneLue[]; encaissements: EncaissementLu[]; parts: PartLue[] }

function tirer(): Tiree[] {
  const t = tirage(GRAINE)
  const sortie: Tiree[] = []
  for (let i = 0; i < NOMBRE_DE_FACTURES; i++) {
    const id = `v${String(i).padStart(5, '0')}`
    // Un dixième des factures tombe le dernier jour de son mois : la borne de la période.
    const d = jour(entierTire(t, JOURS))
    const date = t() < 0.1 ? finDuMois(d) : d
    const avoir = t() < 0.2
    const nombre = 1 + entierTire(t, 4)
    const lignes: LigneLue[] = Array.from({ length: nombre }, (_, k) => ({
      facture_id: id, ordre: k, designation: `Prestation ${k}`,
      // Un avoir porte ses quantités en négatif, comme le formulaire l'enregistre : ses montants sont négatifs.
      quantite: (avoir ? -1 : 1) * choisir(t, [1, 1, 2, 3, 0.5, 1.25]),
      prix_unitaire_ht: (1 + entierTire(t, 40000)) / 100,
      taux_tva: choisir(t, [20, 20, 10, 5.5, 2.1]),
    }))
    const totaux = calculerTotaux(lignes)
    const nature = t() < 0.7 ? 'services' : 'biens'
    const facture: FactureLue = {
      id, dossier_id: 'd1', statut: t() < 0.95 ? 'validee' : 'brouillon', type: avoir ? 'avoir' : 'facture', date_emission: date,
      montant_ht: totaux.montant_ht, montant_tva: totaux.montant_tva, montant_ttc: totaux.montant_ttc,
      type_client: choisir(t, ['non_assujetti', 'non_assujetti', 'non_assujetti', 'assujetti', 'organisme_public'] as const),
      nature_operation: nature, option_debits: nature === 'services' ? t() < 0.2 : false, date_prestation: null, periode_fin: null,
    }
    const encaissements: EncaissementLu[] = []
    const parts: PartLue[] = []
    if (!avoir && facture.statut === 'validee') {
      // Jusqu'à deux encaissements partiels, chacun réparti sur les taux de la facture, à moins de 40 jours.
      const taux = [...new Set(lignes.map((l) => l.taux_tva))]
      const parTaux = taux.map((x) => lignes.filter((l) => l.taux_tva === x)
        .reduce((s, l) => s + cents(calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ttc), 0))
      for (let k = 0; k < entierTire(t, 3); k++) {
        const eid = `${id}-e${k}`
        const morceaux = parTaux.map((c) => Math.max(1, Math.floor(c / (2 + entierTire(t, 3)))))
        const dateEnc = jour(Math.min(JOURS - 1, Math.max(0, Math.round((Date.parse(date) - Date.UTC(2027, 7, 20)) / 864e5) + entierTire(t, 40))))
        const retire = t() < 0.1
        encaissements.push({
          id: eid, dossier_id: 'd1', facture_id: id, date_encaissement: dateEnc,
          montant: morceaux.reduce((s, c) => s + c, 0) / 100, annule_id: null, retire_le: retire ? '2028-01-05T10:00:00Z' : null,
        })
        taux.forEach((x, j) => parts.push({ encaissement_id: eid, dossier_id: 'd1', taux: x, montant: morceaux[j] / 100 }))
        // Une contre-passation sur un dixième des encaissements vivants : le même montant, en moins, à sa date.
        if (!retire && t() < 0.1) {
          const cid = `${eid}-cp`
          const dateCp = jour(Math.min(JOURS - 1, Math.round((Date.parse(dateEnc) - Date.UTC(2027, 7, 20)) / 864e5) + entierTire(t, 30)))
          encaissements.push({
            id: cid, dossier_id: 'd1', facture_id: id, date_encaissement: dateCp,
            montant: -morceaux.reduce((s, c) => s + c, 0) / 100, annule_id: eid, retire_le: null,
          })
          taux.forEach((x, j) => parts.push({ encaissement_id: cid, dossier_id: 'd1', taux: x, montant: -morceaux[j] / 100 }))
        }
      }
    }
    sortie.push({ facture, lignes, encaissements, parts })
  }
  return sortie
}

const TIREES = tirer()
const FACTURES = TIREES.map((x) => x.facture)
const LIGNES = TIREES.flatMap((x) => x.lignes)
const ENCAISSEMENTS = TIREES.flatMap((x) => x.encaissements)
const PARTS = TIREES.flatMap((x) => x.parts)
const VENTES = { factures: lu(FACTURES), lignes: lu(LIGNES) }
const PAIEMENTS = { factures: lu(FACTURES), encaissements: lu(ENCAISSEMENTS), parts: lu(PARTS) }
const PAR_FACTURE = { rangement: 'date_de_la_facture' } as const
const PAR_DECAISSEMENT = { contrePassation: 'date_du_decaissement' } as const

// ── L'oracle, depuis les règles seules ──────────────────────────────────────────────────────────────────────────────
const particulier = (f: FactureLue) => f.type_client === 'non_assujetti'
const dansLeMois = (d: string, m: { debut: string; fin: string }) => d >= m.debut && d <= m.fin

function ventesAttendues(m: { debut: string; fin: string }) {
  const retenues = TIREES.filter((x) => x.facture.statut === 'validee' && particulier(x.facture)
    && x.facture.date_emission >= '2027-09-01' && dansLeMois(x.facture.date_emission, m))
  // Un avoir en moins : ses lignes le sont déjà.
  return {
    nombre: retenues.length,
    ht: retenues.reduce((s, x) => s + x.lignes.reduce((a, l) => a + cents(calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ht), 0), 0),
    tva: retenues.reduce((s, x) => s + x.lignes.reduce((a, l) => a + cents(calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_tva), 0), 0),
  }
}

function paiementsAttendus(m: { debut: string; fin: string }) {
  const facture = new Map(FACTURES.map((f) => [f.id, f]))
  const retenus = ENCAISSEMENTS.filter((e) => {
    const f = facture.get(e.facture_id) as FactureLue
    return e.retire_le == null && dansLeMois(e.date_encaissement, m) && particulier(f) && f.date_emission >= '2027-09-01'
      && f.nature_operation === 'services' && f.option_debits === false
  })
  return { nombre: retenus.length, montant: retenus.reduce((s, e) => s + cents(e.montant), 0) }
}

describe('l’e-reporting d’une batterie tirée : ventes et paiements, mois par mois', () => {
  it('couvre chaque forme : avoirs, biens et services, option pour les débits, contre-passations, retraits, fins de mois', () => {
    expect(FACTURES.filter((f) => f.type === 'avoir').length).toBeGreaterThan(300)
    expect(FACTURES.filter((f) => f.date_emission < '2027-09-01').length).toBeGreaterThan(100)
    expect(FACTURES.filter((f) => MOIS.some((m) => m.fin === f.date_emission)).length).toBeGreaterThan(200)
    expect(ENCAISSEMENTS.filter((e) => e.annule_id !== null).length).toBeGreaterThan(50)
    expect(ENCAISSEMENTS.filter((e) => e.retire_le !== null).length).toBeGreaterThan(50)
  })

  it('les ventes d’un mois sont celles de l’oracle, au centime — et la ventilation refaite tient aux montants posés', () => {
    let declarees = 0
    for (const m of MOIS.slice(1)) {
      const d = declarationDesVentes(contexte(m), VENTES, PAR_FACTURE)
      const attendu = ventesAttendues(m)
      expect(d.refus.map((r) => r.cle), m.debut).toEqual([])
      expect(d.etat).toBe(attendu.nombre > 0 ? 'a_declarer' : 'rien_a_declarer')
      expect([d.contenu?.nombreOperations, d.contenu?.htCentimes, d.contenu?.tvaCentimes]).toEqual([attendu.nombre, attendu.ht, attendu.tva])
      // Chaque agrégat d'un jour : sa date dans le mois, son total la somme de ses taux.
      for (const x of d.contenu?.transactions ?? []) {
        expect(dansLeMois(x.date, m)).toBe(true)
        expect(x.htCentimes).toBe(x.parTaux.reduce((s, p) => s + p.baseCentimes, 0))
        expect(x.tvaCentimes).toBe(x.parTaux.reduce((s, p) => s + p.tvaCentimes, 0))
      }
      declarees += attendu.nombre
    }
    expect(declarees).toBeGreaterThan(800)
  })

  it('les paiements d’un mois sont ceux de l’oracle, nets au centime', () => {
    let declares = 0
    for (const m of MOIS.slice(1)) {
      const d = declarationDesPaiements(contexte(m), PAIEMENTS, PAR_DECAISSEMENT)
      const attendu = paiementsAttendus(m)
      expect(d.refus.map((r) => r.cle), m.debut).toEqual([])
      expect(d.etat).toBe(attendu.nombre > 0 ? 'a_declarer' : 'rien_a_declarer')
      expect([d.contenu?.nombreOperations, d.contenu?.montantCentimes]).toEqual([attendu.nombre, attendu.montant])
      for (const p of d.contenu?.paiements ?? []) expect(p.montantCentimes).toBe(p.parTaux.reduce((s, x) => s + x.montantCentimes, 0))
      declares += attendu.nombre
    }
    expect(declares).toBeGreaterThan(300)
  })

  it('août 2027 finit avant l’obligation : hors du champ, sans contenu, ventes comme paiements', () => {
    for (const d of [declarationDesVentes(contexte(MOIS[0]), VENTES, PAR_FACTURE), declarationDesPaiements(contexte(MOIS[0]), PAIEMENTS, PAR_DECAISSEMENT)]) {
      expect([d.etat, d.contenu, d.refus.map((r) => r.cle)]).toEqual(['hors_du_champ', null, ['avant_l_obligation']])
    }
  })

  it('une lecture partielle, quelle qu’elle soit, rend « incomplète » sans contenu — jamais « rien à déclarer »', () => {
    for (const m of MOIS.slice(1)) {
      const ventes = [
        { factures: luEnPartie(FACTURES), lignes: lu(LIGNES) }, { factures: lu(FACTURES), lignes: luEnPartie(LIGNES) },
        // Même vide : une lecture partielle qui n'a rien rendu ne prouve pas l'absence.
        { factures: luEnPartie<FactureLue>([]), lignes: lu<LigneLue>([]) },
      ]
      for (const s of ventes) {
        const d = declarationDesVentes(contexte(m), s, PAR_FACTURE)
        expect([d.etat, d.contenu]).toEqual(['incomplete', null])
      }
      const paiements = [
        { ...PAIEMENTS, factures: luEnPartie(FACTURES) }, { ...PAIEMENTS, encaissements: luEnPartie(ENCAISSEMENTS) },
        { ...PAIEMENTS, parts: luEnPartie(PARTS) }, { factures: lu<FactureLue>([]), encaissements: luEnPartie<EncaissementLu>([]), parts: lu<PartLue>([]) },
      ]
      for (const s of paiements) {
        const d = declarationDesPaiements(contexte(m), s, PAR_DECAISSEMENT)
        expect([d.etat, d.contenu]).toEqual(['incomplete', null])
      }
      const regimesEnPartie = contexte(m, { regimes: luEnPartie([regime()]) })
      expect(declarationDesVentes(regimesEnPartie, VENTES, PAR_FACTURE).etat).toBe('incomplete')
    }
  })

  it('un régime qui change au milieu d’un mois : ce mois-là ne se juge pas, ceux d’avant et d’après si', () => {
    // Le dossier passe au réel mensuel le 16 novembre 2027 : ses transactions par décade (§ 50), ses paiements chaque mois.
    const regimes = lu([
      regime({ retire_le: null }),
      regime({ id: 'r2', depuis: '2027-11-16', tva_periodicite: 'mensuelle', frequence_transactions: 'decade' }),
    ])
    const novembre = declarationDesVentes(contexte(MOIS[3], { regimes }), VENTES, PAR_FACTURE)
    expect([novembre.etat, novembre.contenu, novembre.refus.map((r) => r.cle)]).toEqual(['incomplete', null, ['regime_change_dans_la_periode']])
    const paiementsNovembre = declarationDesPaiements(contexte(MOIS[3], { regimes }), PAIEMENTS, PAR_DECAISSEMENT)
    expect([paiementsNovembre.etat, paiementsNovembre.contenu]).toEqual(['incomplete', null])
    // Octobre, sous l'ancien régime, se déclare comme avant.
    const octobre = declarationDesVentes(contexte(MOIS[2], { regimes }), VENTES, PAR_FACTURE)
    expect(octobre.contenu?.htCentimes).toBe(ventesAttendues(MOIS[2]).ht)
    // Décembre, sous le nouveau : le mois entier n'est plus une période de ses transactions, la décade l'est.
    expect(declarationDesVentes(contexte(MOIS[4], { regimes }), VENTES, PAR_FACTURE).refus.map((r) => r.cle)).toEqual(['periode_hors_regime'])
    const decade = { debut: '2027-12-01', fin: '2027-12-10' }
    const d = declarationDesVentes(contexte(decade, { regimes }), VENTES, PAR_FACTURE)
    expect(d.contenu?.htCentimes).toBe(ventesAttendues(decade).ht)
  })

  // L'état dit le contenu (`etatDuContenu`, ses refus SANS_EFFET_SUR_L_ETAT) ; c'est le refus qui retient le dépôt (G7.43).
  it('une période pas encore finie, au dernier jour, porte son refus et déjà tout son contenu', () => {
    const d = declarationDesVentes(contexte(MOIS[6], { aujourdHui: '2028-02-29' }), VENTES, PAR_FACTURE)
    expect(d.refus.map((r) => r.cle)).toEqual(['periode_en_cours'])
    expect(d.contenu?.htCentimes).toBe(ventesAttendues(MOIS[6]).ht)
  })
})
