// @vitest-environment jsdom
// LA FACTURE ÉLECTRONIQUE, CÔTÉ CALCUL, PAR L'EXÉCUTION (relecture adverse FE2, 02/12/2026). Des factures TIRÉES d'une
// graine fixe (`tirage`), de toutes les formes que l'application valide — un praticien exonéré (CGI, art. 261, 4, 1°) qui
// facture un organisme public, un dossier en franchise, un redevable à plusieurs taux avec remises, des avoirs, des
// factures d'acompte, des mentions figées —, passent par le générateur CII ; le document produit est relu par l'analyseur
// XML de jsdom (strict) et par la lecture de la réception (`lireFactureXml`), et ses totaux sont confrontés, au centime, à
// l'en-tête que l'écran et la base tiennent (`calculerTotaux`, la règle de `centimes_ligne_facture`). Puis le statut
// « Encaissée » des mêmes factures est écrit (`messageEncaissee`), relu par la lecture des statuts reçus
// (`lireStatutRecu`) et rattaché (`rattacherStatutRecu`) : l'écho de son propre message doit retrouver sa facture.
//
// LES INSTRUMENTS OFFICIELS (artefacts EN 16931 v1.3.16, Saxon) NE SONT PAS SUR CETTE MACHINE : les règles se jugent ici
// par propriétés, celles du modèle sémantique que le Schematron vérifie (BR-CO-10, BR-CO-13, BR-CO-15, BR-CO-14, BR-S-08,
// BR-E-08, BR-E-09, BR-E-10, BR-27, BR-25), écrites d'après leurs énoncés publics. Données FICTIVES.
import { beforeAll, describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { facture as factureEnBase, ligne, SIREN_CLIENT, SIREN_PUBLIC, SIRET_VENDEUR, vendeur } from '../test/facturesCii'
import { choixCdar, ligneCdar, partCdar } from '../test/cdarEncaissee'
import { factureCii, SANS_ACOMPTE_CII, TAUX_ADMIS, type DonneesCii, type LigneCii } from './factureCii'
import { lireFactureXml } from './factureElectronique'
import { messageEncaissee, type DonneesCdar } from './cdarEncaissee'
import { lireStatutRecu, rattacherStatutRecu } from './cdarRecu'
import type { StatutTva, ArticleExoneration } from './types'

const GRAINE_FE2 = 20261202
const NOMBRE_DE_FACTURES = 3000

const RAM = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100'

// Des désignations qui éprouvent l'échappement : les cinq caractères de XML, une fin de section CDATA, des blancs de
// toutes sortes, un caractère hors du plan de base, des caractères que XML 1.0 n'admet pas (retirés).
const DESIGNATIONS = [
  'Séance de soins infirmiers', 'Remise fidélité & <promo> "été"', 'L’heure d’atelier — nuit', 'Prestation\ttabulée\r\nsur deux lignes',
  'Soin dentaire 🦷 conservateur', 'Espace\u00a0insécable', 'Ligne\u2028séparée', 'Contrôle\u0001caché', 'Demi \ud800 paire', ']]> fin',
  'a&amp;b', `${'Désignation longue '.repeat(40)}`.trim(),
]
const NOMS = ['Clinique des Exemples', 'Société « Démo » & Fils', 'CHU <Fictif>', 'Mairie d’Exempleville']

const choisir = <T>(t: () => number, valeurs: readonly T[]): T => valeurs[entierTire(t, valeurs.length)]

// Un décimal à `decimales` chiffres au plus après la virgule : un entier tiré, divisé par une puissance de dix — l'écriture
// la plus courte de JSON est alors celle qu'on a tirée.
function decimalTire(t: () => number, maximum: number, decimales: number): number {
  const d = entierTire(t, decimales + 1)
  return entierTire(t, maximum * 10 ** d) / 10 ** d
}

interface FactureTiree {
  donnees: DonneesCii
  profil: string
}

function lignesTirees(t: () => number, statut: StatutTva, nombre: number, avecRemise: boolean): LigneCii[] {
  const tauxPossibles = statut === 'redevable' ? TAUX_ADMIS.filter((x) => x > 0) : [0]
  const lignes: LigneCii[] = []
  for (let i = 0; i < nombre; i++) {
    const remise = avecRemise && i > 0 && t() < 0.25
    const quantite = Math.max(decimalTire(t, 50, 4), 0.0001)
    const prix = Math.max(decimalTire(t, 5000, entierTire(t, 7)), 0.01)
    lignes.push(ligne({
      ordre: i + 1, designation: choisir(t, DESIGNATIONS), quantite, prix_unitaire_ht: remise ? -Math.round(prix) / 100 : prix,
      taux_tva: choisir(t, tauxPossibles),
    }))
  }
  return lignes
}

// Une facture que l'application VALIDE et TRANSMET : le destinataire, le statut et les taux sont tirés parmi ceux qu'elle
// admet ; l'en-tête est celui que l'écran et la base calculent (`facture` de src/test/facturesCii.ts : `calculerTotaux`).
function factureTiree(t: () => number, n: number): FactureTiree {
  const profil = choisir(t, ['praticien_exonere', 'franchise', 'redevable', 'redevable_remises', 'acompte'] as const)
  const statut: StatutTva = profil === 'praticien_exonere' ? 'exonere' : profil === 'franchise' ? 'franchise' : 'redevable'
  const article: ArticleExoneration | null = profil === 'praticien_exonere' ? 'cgi_261_4_1' : null
  // Un praticien exonéré par l'article 261 ne facture électroniquement qu'un organisme public (G2.32) : à une entreprise,
  // sa facture sort du champ, et le générateur le dit (vérifié à part ci-dessous).
  const publique = profil === 'praticien_exonere' || t() < 0.3
  const avoir = profil !== 'acompte' && t() < 0.3
  const nombre = 1 + entierTire(t, t() < 0.05 ? 60 : 8)
  let lignes = lignesTirees(t, statut, nombre, profil === 'redevable_remises')
  if (avoir) lignes = lignes.map((l) => ({ ...l, quantite: -l.quantite }))
  const figee = t() < 0.5
  const f = factureEnBase(lignes, {
    numero: `F2026-${String(n).padStart(5, '0')}`, type: avoir ? 'avoir' : 'facture', date_echeance: avoir ? null : '2026-10-15',
    tiers_nom: choisir(t, NOMS), type_client: publique ? 'organisme_public' : 'assujetti',
    tiers_siren: publique ? SIREN_PUBLIC : SIREN_CLIENT, tiers_siret: publique ? '10000020700017' : null,
    code_service: publique ? 'SERVICE & <ACHATS>' : null, numero_engagement: publique ? 'EJ-2026/42' : null,
    nature_operation: choisir(t, ['services', 'biens', 'mixte'] as const), acompte: profil === 'acompte',
    mentions_legales: t() < 0.5 ? 'TVA non applicable, art. 261-4-1° du CGI — <mention> & "test"' : null,
    mentions_figees: figee, moyen_prefere: figee ? choisir(t, ['virement', 'cheque', null]) : null,
    penalites: figee ? 'Pénalités : 3 × le taux d’intérêt légal & 40 € <forfait>' : null,
    escompte: figee ? 'Pas d’escompte pour paiement anticipé.' : null,
  })
  const donnees: DonneesCii = {
    facture: f, lignes,
    vendeur: vendeur({
      statutTva: statut, articleExoneration: article, numeroTvaAttribue: statut !== 'redevable',
      nom: 'Cabinet « Démo » & Associés',
    }),
    origine: avoir ? { numero: 'F2026-00001', date_emission: '2026-09-01' } : null,
    acompte: { ...SANS_ACOMPTE_CII, acompte: profil === 'acompte' },
    aujourdHui: '2026-10-07',
  }
  return { donnees, profil }
}

// ── La relecture du document produit ───────────────────────────────────────────────────────────────────────────────

const enfants = (el: Element, nom: string) => [...el.children].filter((e) => e.namespaceURI === RAM && e.localName === nom)
const enfant = (el: Element, nom: string) => {
  const trouves = enfants(el, nom)
  if (trouves.length !== 1) throw new Error(`${nom} : ${trouves.length} éléments`)
  return trouves[0]
}
const descendants = (el: Element | Document, nom: string) => [...el.getElementsByTagNameNS(RAM, nom)]
// Un montant du document, en centimes entiers, lu sur son ÉCRITURE : le point décimal, deux décimales.
function centimesEcrits(texte: string | null): number {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(texte ?? '')
  if (!m) throw new Error(`montant mal écrit : ${texte}`)
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3]))
}
const unChiffre = (n: number) => Math.round(n * 100) + 0

interface Relu {
  lignes: { cents: number; categorie: string; taux: number; prix: string; quantite: string; nom: string }[]
  groupes: { cents: number; base: number; categorie: string; taux: number; motif: string | null; code: string | null }[]
  totaux: { ligne: number; base: number; tva: number; ttc: number; du: number }
}

function relireUneFois(xml: string): Relu {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagNameNS('*', 'parsererror').length > 0) throw new Error('XML mal formé')
  const lignes = descendants(doc, 'IncludedSupplyChainTradeLineItem').map((li) => {
    const reglement = enfant(li, 'SpecifiedLineTradeSettlement')
    const taxe = enfant(reglement, 'ApplicableTradeTax')
    return {
      cents: centimesEcrits(enfant(enfant(reglement, 'SpecifiedTradeSettlementLineMonetarySummation'), 'LineTotalAmount').textContent),
      categorie: enfant(taxe, 'CategoryCode').textContent ?? '',
      taux: Number(enfant(taxe, 'RateApplicablePercent').textContent),
      prix: enfant(enfant(enfant(li, 'SpecifiedLineTradeAgreement'), 'NetPriceProductTradePrice'), 'ChargeAmount').textContent ?? '',
      quantite: enfant(enfant(li, 'SpecifiedLineTradeDelivery'), 'BilledQuantity').textContent ?? '',
      nom: enfant(enfant(li, 'SpecifiedTradeProduct'), 'Name').textContent ?? '',
    }
  })
  const reglement = descendants(doc, 'ApplicableHeaderTradeSettlement')[0]
  const groupes = enfants(reglement, 'ApplicableTradeTax').map((g) => ({
    cents: centimesEcrits(enfant(g, 'CalculatedAmount').textContent),
    base: centimesEcrits(enfant(g, 'BasisAmount').textContent),
    categorie: enfant(g, 'CategoryCode').textContent ?? '',
    taux: Number(enfant(g, 'RateApplicablePercent').textContent),
    motif: enfants(g, 'ExemptionReason')[0]?.textContent ?? null,
    code: enfants(g, 'ExemptionReasonCode')[0]?.textContent ?? null,
  }))
  const s = enfant(reglement, 'SpecifiedTradeSettlementHeaderMonetarySummation')
  return {
    lignes, groupes,
    totaux: {
      ligne: centimesEcrits(enfant(s, 'LineTotalAmount').textContent), base: centimesEcrits(enfant(s, 'TaxBasisTotalAmount').textContent),
      tva: centimesEcrits(enfant(s, 'TaxTotalAmount').textContent), ttc: centimesEcrits(enfant(s, 'GrandTotalAmount').textContent),
      du: centimesEcrits(enfant(s, 'DuePayableAmount').textContent),
    },
  }
}

// La désignation telle qu'elle doit arriver : sans ce que XML 1.0 n'admet pas, sur une ligne.
const HORS_XML = new RegExp('[^\\t\\n\\r\\u0020-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}]', 'gu')
// Dans l'ordre du générateur : sur une ligne d'abord, puis sans ce que XML n'admet pas (deux espaces peuvent alors se suivre).
const attendu = (t: string) => t.replace(/\s+/g, ' ').trim().replace(HORS_XML, '')

const t = tirage(GRAINE_FE2)
const TIREES = Array.from({ length: NOMBRE_DE_FACTURES }, (_, i) => factureTiree(t, i + 1))
const PRODUITES = TIREES.map((x) => ({ ...x, resultat: factureCii(x.donnees) }))
// Chaque document relu une fois : la relecture se paie dans un `beforeAll`, jamais en relevant le délai d'un test.
const RELUS = new Map<string, Relu>()
const relire = (xml: string): Relu => RELUS.get(xml) as Relu
const LUES = new Map<string, ReturnType<typeof lireFactureXml>>()

describe('la batterie des factures tirées, par le générateur CII', () => {
  beforeAll(() => {
    for (const x of PRODUITES) if (x.resultat.xml !== null) RELUS.set(x.resultat.xml, relireUneFois(x.resultat.xml))
    for (const x of PRODUITES.slice(0, 600)) if (x.resultat.xml !== null) LUES.set(x.resultat.xml, lireFactureXml(x.resultat.xml))
  }, 120_000)

  it('couvre chaque forme : chaque profil, des avoirs, des remises, des factures longues, des mentions figées', () => {
    const profils = new Map<string, number>()
    for (const x of TIREES) profils.set(x.profil, (profils.get(x.profil) ?? 0) + 1)
    expect([...profils.keys()].sort()).toEqual(['acompte', 'franchise', 'praticien_exonere', 'redevable', 'redevable_remises'])
    for (const n of profils.values()) expect(n).toBeGreaterThan(400)
    expect(TIREES.filter((x) => x.donnees.facture.type === 'avoir').length).toBeGreaterThan(500)
    expect(TIREES.filter((x) => x.donnees.lignes.some((l) => l.prix_unitaire_ht < 0)).length).toBeGreaterThan(100)
    expect(TIREES.filter((x) => x.donnees.lignes.length > 20).length).toBeGreaterThan(50)
  })

  it('toute facture tirée part, sauf celle que sa remise rend nulle ou négative — et celle-là seule est refusée, pour cette raison', () => {
    const refusees = PRODUITES.filter((x) => x.resultat.xml === null)
    for (const x of refusees) {
      expect(x.resultat.refus).toEqual(['Le total de la facture n’est pas positif : un montant à rendre au client se fait par un avoir.'])
    }
    expect(PRODUITES.length - refusees.length).toBeGreaterThan(NOMBRE_DE_FACTURES * 0.95)
  })

  it('le document est bien formé, et ses totaux se tiennent au centime (BR-CO-10, BR-CO-13, BR-CO-14, BR-CO-15, BR-S-08)', () => {
    let lus = 0
    for (const x of PRODUITES) {
      if (x.resultat.xml === null) continue
      const r = relire(x.resultat.xml)
      const somme = r.lignes.reduce((s, l) => s + l.cents, 0)
      expect(r.totaux.ligne).toBe(somme)
      expect(r.totaux.base).toBe(r.totaux.ligne)
      expect(r.totaux.tva).toBe(r.groupes.reduce((s, g) => s + g.cents, 0))
      expect(r.totaux.ttc).toBe(r.totaux.base + r.totaux.tva)
      expect(r.totaux.du).toBe(r.totaux.ttc)
      // Une ventilation par catégorie et par taux, sa base la somme de ses lignes.
      const cles = new Set(r.lignes.map((l) => `${l.categorie}|${l.taux}`))
      expect(r.groupes.map((g) => `${g.categorie}|${g.taux}`).sort()).toEqual([...cles].sort())
      for (const g of r.groupes) {
        expect(g.base).toBe(r.lignes.filter((l) => l.categorie === g.categorie && l.taux === g.taux).reduce((s, l) => s + l.cents, 0))
      }
      lus++
    }
    expect(lus).toBeGreaterThan(NOMBRE_DE_FACTURES * 0.95)
  })

  it('les montants transmis sont ceux que l’écran et la base tiennent : l’en-tête enregistré, dans le sens du document', () => {
    for (const x of PRODUITES) {
      if (x.resultat.xml === null) continue
      const f = x.donnees.facture
      const sens = f.type === 'avoir' ? -1 : 1
      const r = relire(x.resultat.xml)
      expect([r.totaux.base, r.totaux.tva, r.totaux.ttc]).toEqual([unChiffre(sens * f.montant_ht), unChiffre(sens * f.montant_tva), unChiffre(sens * f.montant_ttc)])
    }
  })

  it('la ventilation : S au taux positif, E à 0 % avec son motif et son code (BR-E-08 à BR-E-10), aucune TVA exonérée', () => {
    for (const x of PRODUITES) {
      if (x.resultat.xml === null) continue
      for (const g of relire(x.resultat.xml).groupes) {
        if (g.categorie === 'S') {
          expect(g.taux).toBeGreaterThan(0)
          expect([g.motif, g.code]).toEqual([null, null])
        } else {
          expect(g.categorie).toBe('E')
          expect([g.taux, g.cents]).toEqual([0, 0])
          expect(g.motif).toBeTruthy()
          expect(g.code).toMatch(/^VATEX-/)
        }
      }
    }
  })

  // BR-S-08 (artefacts 1.3.x) admet un écart de moins d'une unité entre la TVA d'un taux et sa base × le taux : la TVA de
  // l'application s'arrondit ligne par ligne (`calculerLigne`), au plus un demi-centime d'écart par ligne.
  it('la TVA d’un taux reste à moins d’un euro de sa base multipliée par le taux, et l’écart à moins d’un demi-centime par ligne', () => {
    let ecarts = 0
    for (const x of PRODUITES) {
      if (x.resultat.xml === null) continue
      const r = relire(x.resultat.xml)
      for (const g of r.groupes.filter((y) => y.categorie === 'S')) {
        const theorique = Math.round((Math.abs(g.base) * g.taux) / 100) * Math.sign(g.base)
        const ecart = Math.abs(g.cents - theorique)
        const nombre = r.lignes.filter((l) => l.categorie === 'S' && l.taux === g.taux).length
        expect(ecart).toBeLessThan(100)
        expect(ecart).toBeLessThanOrEqual(Math.ceil(nombre / 2))
        if (ecart > 0) ecarts++
      }
    }
    // L'arrondi par ligne s'écarte bien de l'arrondi par taux : la propriété n'est pas vraie par vacuité.
    expect(ecarts).toBeGreaterThan(50)
  })

  it('aucun prix négatif (BR-27), des quantités à quatre décimales et des prix à six au plus, les désignations échappées et entières', () => {
    for (const x of PRODUITES) {
      if (x.resultat.xml === null) continue
      const triees = [...x.donnees.lignes].sort((a, b) => a.ordre - b.ordre)
      relire(x.resultat.xml).lignes.forEach((l, i) => {
        expect(l.prix).toMatch(/^\d+(\.\d{1,6})?$/)
        expect(l.quantite).toMatch(/^-?\d+(\.\d{1,4})?$/)
        expect(l.nom).toBe(attendu(triees[i].designation))
      })
    }
  })

  it('la lecture de la réception relit les mêmes totaux et la même ventilation, sans anomalie', () => {
    for (const x of PRODUITES.slice(0, 600)) {
      if (x.resultat.xml === null) continue
      const lue = LUES.get(x.resultat.xml) as ReturnType<typeof lireFactureXml>
      if (!('facture' in lue)) throw new Error(lue.refus)
      const f = x.donnees.facture
      const sens = f.type === 'avoir' ? -1 : 1
      expect(lue.facture.anomalies).toEqual([])
      expect([lue.facture.montantHt, lue.facture.montantTva, lue.facture.montantTtc].map((m) => unChiffre(m ?? NaN)))
        .toEqual([unChiffre(sens * f.montant_ht), unChiffre(sens * f.montant_tva), unChiffre(sens * f.montant_ttc)])
      expect(lue.facture.date).toBe(f.date_emission)
    }
  })

  // DÉFAUT TROUVÉ (FE2) : une désignation, un nom de client ou de dossier faits des seuls caractères que XML 1.0 n'admet
  // pas (un caractère de commande collé d'un PDF, une moitié de paire de substitution) passaient le refus — `trim()` ne les
  // retire pas — puis l'écriture les retirait : le document partait avec un nom vide, que BR-25 (BT-153), BR-6 (BT-27) et
  // BR-7 (BT-44) refusent chez la plateforme. Le refus se dit maintenant avant le clic, sur le texte tel qu'il s'écrira.
  it('un nom que l’écriture viderait (que des caractères hors de XML 1.0) se refuse avant le dépôt, jamais un nom vide transmis', () => {
    const x = PRODUITES.find((y) => y.resultat.xml !== null) as (typeof PRODUITES)[number]
    const d = x.donnees
    for (const vide of ['\u0001', '\u0001 \u0002', '\ud800', '\ufffe\uffff', ' \u000b ']) {
      const lignes = d.lignes.map((l, i) => (i === 0 ? { ...l, designation: vide } : l))
      const premiere = [...lignes].sort((a, b) => a.ordre - b.ordre).findIndex((l) => l.designation === vide) + 1
      expect(factureCii({ ...d, lignes }).refus).toContain(`Ligne ${premiere} : sa désignation manque.`)
      expect(factureCii({ ...d, facture: { ...d.facture, tiers_nom: vide } }).refus).toContain('Le nom du client manque.')
      expect(factureCii({ ...d, vendeur: { ...d.vendeur, nom: vide } }).refus).toContain('Le nom du dossier manque à la facture.')
    }
  })

  it('le praticien exonéré par l’article 261 qui facture une entreprise : la facture sort du champ, et le générateur le dit', () => {
    const d = TIREES.find((x) => x.profil === 'praticien_exonere' && x.donnees.facture.type === 'facture')?.donnees as DonneesCii
    const r = factureCii({ ...d, facture: { ...d.facture, type_client: 'assujetti', tiers_siren: SIREN_CLIENT, tiers_siret: null } })
    expect(r.refus).toContain('Une facture dont toutes les opérations sont exonérées par les articles 261 à 261 E du CGI n’entre pas dans la facturation électronique entre entreprises.')
  })
})

// ── L'écho du statut « Encaissée » de chaque facture ───────────────────────────────────────────────────────────────
// Le statut 212 que l'application écrit (d5) revient du canal des statuts (les « échos » de cdarRecu.test.ts) : relu par
// `lireStatutRecu`, il doit dire ce qu'on a écrit, et se rattacher à sa facture.

function messageDe(x: FactureTiree, i: number, t: () => number) {
  const f = x.donnees.facture
  const id = `facture-${i}`
  const ttc = unChiffre(f.montant_ttc)
  const taux = [...new Set(x.donnees.lignes.map((l) => l.taux_tva))]
  // Un encaissement partiel, réparti sur les taux de la facture, un centime au moins chacun.
  const total = Math.max(taux.length, 1 + entierTire(t, ttc))
  const parts = taux.map((_tx, k) => (k === 0 ? total - (taux.length - 1) : 1)).map((c, k) => partCdar(taux[k], c / 100, `enc-${i}`))
  const contrePassation = t() < 0.2
  const signe = contrePassation ? -1 : 1
  const choix = choixCdar({ fuseau: choisir(t, ['Europe/Paris', 'UTC'] as const), dateEncaissement: choisir(t, ['MDT-110', 'MDT-219', 'MDT-110 et MDT-219'] as const) })
  const d: DonneesCdar = {
    facture: { id, statut: 'validee', type: 'facture', numero: f.numero, date_emission: '2027-10-01', emetteur_siret: SIRET_VENDEUR, acompte: x.donnees.acompte.acompte === true },
    lignes: taux.map((tx) => ligneCdar(tx, id)),
    encaissement: {
      id: `enc-${i}`, facture_id: id, date_encaissement: '2027-10-15', montant: (signe * total) / 100,
      annule_id: contrePassation ? 'enc-0' : null, motif: contrePassation ? 'Chèque & <rejeté> « sans provision »' : null, retire_le: null,
    },
    parts: parts.map((p) => ({ ...p, montant: signe * p.montant })),
    identifiant: `0b6c7f0e-3a51-4c11-9d2e-${String(i).padStart(12, '0')}`,
    maintenant: new Date(Date.UTC(2027, 10, 5, entierTire(t, 24), entierTire(t, 60))),
    receptionFacture: new Date('2027-10-01T07:15:00Z'),
    choix,
  }
  return { d, parts: d.parts }
}

describe('l’écho du statut « Encaissée » de chaque facture tirée', () => {
  const t2 = tirage(GRAINE_FE2 + 1)
  const ECHOS = PRODUITES.filter((x) => x.resultat.xml !== null && x.donnees.facture.type === 'facture').slice(0, 1500)
    .map((x, i) => ({ x, ...messageDe(x, i, t2) }))
  // Chaque message écrit puis relu une fois, dans le `beforeAll` : les deux tests lisent le même résultat.
  const RELECTURES = new Map<number, { ecrit: ReturnType<typeof messageEncaissee>; lu: ReturnType<typeof lireStatutRecu> | null }>()
  beforeAll(() => {
    ECHOS.forEach((e, k) => {
      const ecrit = messageEncaissee(e.d)
      RELECTURES.set(k, { ecrit, lu: ecrit.xml === null ? null : lireStatutRecu(ecrit.xml) })
    })
  }, 120_000)

  it('chaque message s’écrit, et sa relecture rend le statut, la facture, le SIREN et chaque part telle qu’écrite', () => {
    expect(ECHOS.filter((e) => e.x.donnees.acompte.acompte === true).length).toBeGreaterThan(200)
    for (const [k, e] of ECHOS.entries()) {
      const { ecrit: m, lu } = RELECTURES.get(k) as { ecrit: ReturnType<typeof messageEncaissee>; lu: ReturnType<typeof lireStatutRecu> }
      if (m.xml === null) throw new Error(m.refus.join(' | '))
      if (!('lu' in lu)) throw new Error(lu.raison)
      expect(lu.lu.code).toBe('212')
      expect(lu.lu.objet).toBe('facture')
      expect(lu.lu.reference).toBe(e.d.facture.numero)
      expect(lu.lu.siren).toBe('123456782')
      expect(lu.lu.dateObjet).toBe('2027-10-01')
      expect(lu.lu.avertissements).toEqual([])
      expect(lu.lu.montants.map((x) => x.montant).sort()).toEqual(e.parts.map((p) => String(p.montant)).sort())
      if (e.d.choix.dateEncaissement !== 'MDT-219') expect(lu.lu.dateStatut).toBe('2027-10-15')
      if (e.d.encaissement.annule_id !== null) expect(lu.lu.commentaire).toBe('Chèque & <rejeté> « sans provision »')
    }
  })

  // DÉFAUT TROUVÉ (FE2) : le statut d'une facture d'ACOMPTE porte le type 386 (MDT-91 ; `typeDeLaFactureCdar`, comme le
  // CII, `factureCii` : G1.01), et le rattachement ne connaissait que 380 et 381 — l'écho de son propre statut, et tout
  // statut de l'acheteur sur cette facture, se disait « incohérent » et ne se gardait pas.
  it('chaque écho se rattache à sa facture, celle d’acompte (386) comme les autres (380)', () => {
    for (const [k, e] of ECHOS.entries()) {
      const lu = RELECTURES.get(k)?.lu
      if (!lu || !('lu' in lu)) throw new Error('écho illisible')
      const f = e.d.facture
      const r = rattacherStatutRecu(lu.lu, {
        id: f.id, numero: f.numero, statut: 'validee', type: 'facture', date_emission: f.date_emission, emetteur_siret: f.emetteur_siret,
        acompte: f.acompte, origine_acompte: false,
      }, '123456782')
      expect(r).toEqual({ factureId: f.id })
    }
  })
})
