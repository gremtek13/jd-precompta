// @vitest-environment jsdom
// Le générateur de la facture électronique émise (factureCii.ts). Les factures sont FICTIVES (src/test/facturesCii.ts) :
// des identifiants valides par leur clé mais inventés, des noms et des adresses de démonstration.
//
// LES EXEMPLES SONT JUGÉS PAR L'INSTRUMENT OFFICIEL, PAS PAR CE FICHIER. Chacun est figé dans outils/facturation/exemples/
// et a passé le schéma CII D16B et les règles de la norme EN 16931 (outils/facturation/valider.mjs, qui écrit
// valides.json) : le dernier test refuse un exemple dont l'empreinte n'y figure pas, si bien qu'un exemple qui change
// repasse au validateur avant de partir. jsdom : la relecture passe par l'analyseur XML du navigateur (lireFactureXml).
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AUJOURD_HUI,
  BIC_FICTIF,
  CAS_DE_REFUS,
  donnees,
  donneesFigees,
  DOSSIER_CHANGE,
  IBAN_FICTIF,
  EXEMPLES,
  facture,
  FINALE,
  ligne,
  ORIGINE,
  SIREN_CLIENT,
  SIREN_PUBLIC,
  SIRET_VENDEUR,
  TVA_VENDEUR,
  vendeur,
} from '../test/facturesCii'
import {
  acompteLu,
  adresseStructuree,
  conditionsFigees,
  MOYENS_DE_PAIEMENT_CII,
  cadreDeFacturation,
  cadreDUneFactureDejaPayee,
  decimal,
  donneesDeLaFacture,
  factureCii,
  INDEMNITE_DE_RECOUVREMENT,
  mentionsImprimees,
  numeroTvaImprime,
  montantsDuDocument,
  numeroAdmis,
  refusDuDestinataire,
  refusDuCii,
  REFUS_CII_FIGES,
  REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO,
  numeroTvaFrancais,
  refusEmission,
  REFUS_DE_LA_CASE_DEJA_PAYEE,
  sirenDe,
  SANS_ACOMPTE_CII,
  sirenValide,
  siretValide,
  TAUX_ADMIS,
  type DonneesCii,
  type DossierCii,
} from './factureCii'
import { MOYENS_ENCAISSEMENT } from './encaissementsFactures'
import { lireFactureXml, lireFactureXmlDetaillee } from './factureElectronique'
import { ceQueLaFactureImprime } from './mentionsFigeesVue'
import { centimesDeLaLigneRemisee } from './remiseParLigne'
import { motifExoneration } from './statutTva'
import type { FactureEmise, StatutTva } from './types'

// Depuis la racine du dépôt, d'où la suite se lance : sous jsdom, import.meta.url n'est pas une adresse de fichier.
const DOSSIER_EXEMPLES = `${resolve(process.cwd(), 'outils/facturation/exemples')}/`

function xmlDe(d: DonneesCii): string {
  const r = factureCii(d)
  if (r.xml === null) throw new Error(`refusée : ${r.refus.join(' | ')}`)
  return r.xml
}

describe('les exemples', () => {
  it.each(EXEMPLES)('$nom : aucun refus, et le XML est figé', async (e) => {
    expect(refusEmission(e.donnees)).toEqual([])
    await expect(xmlDe(e.donnees)).toMatchFileSnapshot(`${DOSSIER_EXEMPLES}${e.nom}.xml`)
  })

  it.each(EXEMPLES)('$nom : se relit sans anomalie, aux montants et à la ventilation calculés à la main', (e) => {
    const lecture = lireFactureXml(xmlDe(e.donnees))
    if (!('facture' in lecture)) throw new Error(lecture.refus)
    const f = lecture.facture
    expect(f.anomalies).toEqual([])
    expect(f.syntaxe).toBe('CII')
    expect(f.numero).toBe(e.numero)
    expect(f.nature).toBe(e.nature)
    expect(f.typeCode).toBe(e.typeCode ?? (e.nature === 'avoir' ? '381' : '380'))
    expect(f.date).toBe(e.donnees.facture.date_emission)
    expect(f.echeance).toBe(e.echeance === undefined ? e.donnees.facture.date_echeance : e.echeance)
    expect(f.devise).toBe('EUR')
    expect(f.vendeur.siren).toBe('123456782')
    expect(f.vendeur.tva).toBe(TVA_VENDEUR)
    expect(f.acheteur.siren).toBe(e.acheteur)
    expect([f.montantHt, f.montantTva, f.montantTtc, f.netAPayer]).toEqual([e.ht, e.tva, e.ttc, e.netAPayer ?? e.ttc])
    expect(f.ventilation.map((t) => [t.categorie, t.taux, t.base, t.tva, t.codeMotif])).toEqual(e.ventilation)
    expect(f.nbLignes).toBe(e.donnees.lignes.length)
  })

  it('les montants du document sont ceux que la facture a validés, au centime', () => {
    for (const e of EXEMPLES) {
      const m = montantsDuDocument(e.donnees.facture, e.donnees.lignes, null)
      const sens = e.nature === 'avoir' ? -1 : 1
      expect([m.htCentimes, m.tvaCentimes, m.ttcCentimes], e.nom).toEqual([
        Math.round(sens * e.donnees.facture.montant_ht * 100),
        Math.round(sens * e.donnees.facture.montant_tva * 100),
        Math.round(sens * e.donnees.facture.montant_ttc * 100),
      ])
    }
  })
})

describe('ce que le XML porte', () => {
  const xml = (nom: string) => xmlDe(EXEMPLES.find((e) => e.nom === nom)!.donnees)

  it('l’option pour les débits se transmet sur des services, pas sur des biens', () => {
    expect(xml('services-debits')).toContain('<ram:DueDateTypeCode>5</ram:DueDateTypeCode>')
    expect(xml('biens-livraison')).not.toContain('DueDateTypeCode')
    expect(xml('franchise')).not.toContain('DueDateTypeCode')
  })

  it('le cadre de facturation suit la nature des opérations', () => {
    expect(xml('services-debits')).toContain('<ram:ID>S1</ram:ID>')
    expect(xml('biens-livraison')).toContain('<ram:ID>B1</ram:ID>')
    expect(xml('mixte-organisme-public')).toContain('<ram:ID>M1</ram:ID>')
    expect([cadreDeFacturation('biens'), cadreDeFacturation('services'), cadreDeFacturation('mixte')]).toEqual(['B1', 'S1', 'M1'])
  })

  it('un organisme public reçoit son code service et son numéro d’engagement ; une entreprise, non', () => {
    const publique = xml('mixte-organisme-public')
    expect(publique).toContain('<ram:BuyerReference>SERVICE-ACHATS</ram:BuyerReference>')
    expect(publique).toContain('<ram:IssuerAssignedID>EJ-2026-0042</ram:IssuerAssignedID>')
    expect(publique).toContain('<ram:GlobalID schemeID="0009">10000020700017</ram:GlobalID>')
    const privee = xmlDe(donnees({ facture: { code_service: 'X', numero_engagement: 'Y' } }))
    expect(privee).not.toContain('BuyerReference')
    expect(privee).not.toContain('BuyerOrderReferencedDocument')
  })

  it('l’adresse électronique du client est celle de l’annuaire quand elle est donnée, sinon son SIREN', () => {
    expect(xml('services-debits')).toContain(`<ram:URIID schemeID="0225">${SIREN_CLIENT}_FACTURES</ram:URIID>`)
    expect(xml('franchise')).toContain(`<ram:URIID schemeID="0225">${SIREN_CLIENT}</ram:URIID>`)
    expect(xml('franchise')).toContain('<ram:URIID schemeID="0225">123456782</ram:URIID>')
  })

  // L'acompte d'un devis (P5b4a) : annexe 7 v1.9, G1.01, G1.02 et G1.60 ; annexe 1 v1.2, BT-9 et BG-3.
  const enTete = (x: string) => ({
    cadre: /<ram:BusinessProcessSpecifiedDocumentContextParameter>\s*<ram:ID>(\w+)<\/ram:ID>/.exec(x)?.[1],
    type: /<rsm:ExchangedDocument>[\s\S]*?<ram:TypeCode>(\d+)<\/ram:TypeCode>/.exec(x)?.[1],
    references: [...x.matchAll(/<ram:InvoiceReferencedDocument>\s*<ram:IssuerAssignedID>([^<]+)</g)].map((m) => m[1]),
  })

  it('la facture d’acompte : 386 sous le cadre 1, la date de son versement en BT-9', () => {
    const x = xml('acompte')
    expect(enTete(x)).toEqual({ cadre: 'S1', type: '386', references: [] })
    expect(x).toContain('<ram:DueDateDateTime>\n          <udt:DateTimeString format="102">20260828</udt:DateTimeString>')
    // Versé le jour de la facture, ou sans date connue : l'échéance, comme hier.
    for (const dateVersement of [null, '2026-09-01']) {
      const e = EXEMPLES.find((z) => z.nom === 'acompte')!.donnees
      const meme = xmlDe({ ...e, acompte: { ...e.acompte, dateVersement } })
      expect(enTete(meme).type).toBe('386')
      expect(meme).toContain('<udt:DateTimeString format="102">20260901</udt:DateTimeString>\n        </ram:DueDateDateTime>')
    }
  })

  it('la finale : 380 sous le cadre 4, le plus ancien acompte en BG-3, tous dans les conditions, les reprises en déduction', () => {
    const x = xml('finale-deux-acomptes')
    expect(enTete(x)).toEqual({ cadre: 'S4', type: '380', references: ['F2026-0021'] })
    expect(x).toContain('<ram:Description>Facture définitive après les acomptes F2026-0021 du 01/09/2026, F2026-0024 du 20/09/2026, repris en déduction.</ram:Description>')
    expect(x.match(/<ram:BilledQuantity unitCode="C62">-1<\/ram:BilledQuantity>/g)).toHaveLength(4)
    expect(x).toContain('<ram:LineTotalAmount>-381.67</ram:LineTotalAmount>')
    // Les reprises gardent le prix de l'acompte, positif (BR-27), et son taux.
    expect(x).not.toMatch(/<ram:ChargeAmount>-/)
    // L'ordre des acomptes ne dépend pas de celui de la lecture ; un seul acompte se dit au singulier.
    const e = EXEMPLES.find((z) => z.nom === 'finale-deux-acomptes')!.donnees
    expect(xmlDe({ ...e, acompte: { ...e.acompte, acomptesRepris: [...e.acompte.acomptesRepris].reverse() } })).toBe(x)
    const nature = (n: 'biens' | 'mixte') => enTete(xmlDe({ ...e, facture: { ...e.facture, nature_operation: n } })).cadre
    expect([nature('biens'), nature('mixte')]).toEqual(['B4', 'M4'])
    const un = donnees({
      lignes: FINALE.lignes.slice(0, 4),
      acompte: { reprises: FINALE.acompte.reprises.slice(0, 2), acomptesRepris: FINALE.acompte.acomptesRepris.slice(0, 1) },
    })
    expect(xmlDe(un)).toContain('<ram:Description>Facture définitive après l’acompte F2026-0021 du 01/09/2026, repris en déduction.</ram:Description>')
  })

  // La facture déjà payée à son émission (MANQ2-Q1 (A), préparée n° 44) : annexe 7 v1.9, G1.02 — « Dépôt d'une facture de bien
  // [de prestation de service, double] déjà payée » : B2, S2, M2 ; et MANQ2Q1-Q1 (B), réponse du cabinet du 12/12/2026 : le montant
  // déjà payé (BT-113) au TTC, le net à payer (BT-115) à zéro (EN 16931, BR-CO-16). Décochée, nulle ou absente, le document d'hier,
  // à l'octet.
  it('la facture déjà payée : B2, S2 ou M2 selon la nature, BT-113 au TTC, BT-115 à zéro, et rien d’autre ; décochée, nulle ou absente, le document d’hier', () => {
    expect([cadreDUneFactureDejaPayee('biens'), cadreDUneFactureDejaPayee('services'), cadreDUneFactureDejaPayee('mixte')]).toEqual(['B2', 'S2', 'M2'])
    const vus: string[] = []
    for (const nom of ['services-debits', 'biens-livraison', 'mixte-organisme-public', 'acompte', 'figee-entreprise', 'figee-remise-par-ligne']) {
      const e = EXEMPLES.find((z) => z.nom === nom)!.donnees
      const hier = xmlDe(e)
      expect(xmlDe({ ...e, facture: { ...e.facture, deja_payee: false } }), nom).toBe(hier)
      expect(xmlDe({ ...e, facture: { ...e.facture, deja_payee: null } }), nom).toBe(hier)
      const payee = { ...e, facture: { ...e.facture, deja_payee: true } }
      expect(refusEmission(payee), nom).toEqual([])
      const x = xmlDe(payee)
      const avant = enTete(hier).cadre as string
      const apres = enTete(x).cadre as string
      expect(apres, nom).toBe(`${avant[0]}2`)
      // Les seuls changements : la valeur de BT-23, et BT-113 inséré entre le total TTC (BT-112) et le net à payer (BT-115),
      // qui tombe à zéro — le type (380, 386 pour l'acompte), les autres montants, l'échéance restent.
      const totaux = /^( *)<ram:GrandTotalAmount>([-\d.]+)<\/ram:GrandTotalAmount>\n\1<ram:DuePayableAmount>\2<\/ram:DuePayableAmount>$/m
        .exec(hier)
      expect(totaux, nom).not.toBeNull()
      const [bloc, retrait, ttc] = totaux as RegExpExecArray
      const attendu = hier
        .replace(`<ram:ID>${avant}</ram:ID>`, `<ram:ID>${apres}</ram:ID>`)
        .replace(bloc, `${retrait}<ram:GrandTotalAmount>${ttc}</ram:GrandTotalAmount>\n`
          + `${retrait}<ram:TotalPrepaidAmount>${ttc}</ram:TotalPrepaidAmount>\n${retrait}<ram:DuePayableAmount>0.00</ram:DuePayableAmount>`)
      expect(x, nom).toBe(attendu)
      expect(hier, nom).not.toContain('TotalPrepaidAmount')
      // Relu par la lecture des factures reçues, comme la plateforme de l'acheteur le lirait : le cadre, et un net à payer nul.
      const relue = lireFactureXmlDetaillee(x)
      expect('detail' in relue ? relue.detail.cadre : relue.refus, nom).toBe(apres)
      const lue = lireFactureXml(x)
      expect('facture' in lue ? [lue.facture.anomalies, lue.facture.montantTtc, lue.facture.netAPayer] : lue.refus, nom)
        .toEqual([[], Number(ttc), 0])
      vus.push(apres)
    }
    expect([...new Set(vus)].sort()).toEqual(['B2', 'M2', 'S2'])
  })

  it('la case sur un avoir, ou sur la finale qui reprend un acompte : rien ne part, sous les mots de la base', () => {
    for (const nom of ['avoir', 'avoir-acompte', 'avoir-remise-par-ligne']) {
      const e = EXEMPLES.find((z) => z.nom === nom)!.donnees
      const d = { ...e, facture: { ...e.facture, deja_payee: true } }
      expect(refusEmission(d), nom).toEqual([REFUS_DE_LA_CASE_DEJA_PAYEE.avoir])
      expect(factureCii(d).xml, nom).toBeNull()
    }
    const finale = EXEMPLES.find((z) => z.nom === 'finale-deux-acomptes')!.donnees
    const d = { ...finale, facture: { ...finale.facture, deja_payee: true } }
    expect(refusEmission(d)).toEqual([REFUS_DE_LA_CASE_DEJA_PAYEE.reprise])
    expect(factureCii(d).xml).toBeNull()
    expect(xmlDe({ ...finale, facture: { ...finale.facture, deja_payee: false } })).toBe(xmlDe(finale))
  })

  it('l’avoir d’une facture d’acompte : 503 sous le cadre 1, qui cite l’acompte', () => {
    const x = xml('avoir-acompte')
    expect(enTete(x)).toEqual({ cadre: 'S1', type: '503', references: ['F2026-0021'] })
    expect(x).toContain('<ram:Description>Avoir sur la facture d’acompte F2026-0021 du 01/09/2026.</ram:Description>')
    expect(x).not.toContain('DueDateDateTime')
  })

  it('sans acompte, le document est celui d’hier : la valeur explicite ou une lecture qui ne dit rien de plus', () => {
    for (const e of EXEMPLES.filter((z) => !['acompte', 'finale-deux-acomptes', 'avoir-acompte'].includes(z.nom))) {
      const lue = acompteLu({ acompte: false, date_versement_acompte: null }, e.donnees.lignes.map((l) => ({ ordre: l.ordre, reprise_facture_id: null })),
        e.donnees.facture.type === 'avoir' ? { acompte: false } : null, [])
      expect(xmlDe({ ...e.donnees, acompte: lue }), e.nom).toBe(xmlDe({ ...e.donnees, acompte: SANS_ACOMPTE_CII }))
    }
  })

  it('un avoir cite sa facture, porte des montants positifs et n’a pas d’échéance', () => {
    const avoir = xml('avoir')
    expect(avoir).toContain('<ram:TypeCode>381</ram:TypeCode>')
    expect(avoir).toContain('<ram:IssuerAssignedID>F2026-0012</ram:IssuerAssignedID>')
    expect(avoir).toContain('<qdt:DateTimeString format="102">20260915</qdt:DateTimeString>')
    expect(avoir).toContain('<ram:Description>Avoir sur la facture F2026-0012 du 15/09/2026.</ram:Description>')
    expect(avoir).toContain('<ram:BilledQuantity unitCode="C62">2</ram:BilledQuantity>')
    expect(avoir).not.toContain('DueDateDateTime')
    expect(avoir).not.toMatch(/Amount[^>]*>-/)
  })

  it('une remise saisie avec un prix négatif part avec un prix positif et une quantité négative', () => {
    const biens = xml('biens-livraison')
    expect(biens).toContain('<ram:ChargeAmount>50</ram:ChargeAmount>')
    expect(biens).toContain('<ram:BilledQuantity unitCode="C62">-1</ram:BilledQuantity>')
    expect(biens).toContain('<ram:LineTotalAmount>-50.00</ram:LineTotalAmount>')
    expect(biens).not.toMatch(/ChargeAmount>-/)
  })

  it('une ligne exonérée porte la catégorie E, son motif et son code', () => {
    const partiel = xml('redevable-partiellement-exonere')
    expect(partiel).toContain('<ram:ExemptionReason>Exonération de TVA, art. 261, 4, 4° a du CGI.</ram:ExemptionReason>')
    expect(partiel).toContain('<ram:ExemptionReasonCode>VATEX-FR-CGI261-4</ram:ExemptionReasonCode>')
    expect(xml('franchise')).toContain('<ram:ExemptionReason>TVA non applicable, art. 293 B du CGI.</ram:ExemptionReason>')
  })

  it('les mentions légales partent avec la facture, ses notes internes jamais', () => {
    // Les notes d'une facture et le motif d'un avoir sont INTERNES : l'écran le dit en les saisissant.
    const services = xml('services-debits')
    expect(services).toContain('<ram:Content>En cas de retard de paiement, une pénalité égale à trois fois')
    expect(services.match(/<ram:IncludedNote>/g)).toHaveLength(1)
    expect(services).not.toContain('Merci de votre confiance')
    expect(xml('avoir')).not.toContain('Deux jours non réalisés')
    expect(xml('avoir')).not.toContain('IncludedNote')
    const notee = xmlDe(donnees({ facture: { notes: 'Client lent à payer : relancer le 10.', mentions_legales: null } }))
    expect(notee).not.toContain('relancer')
    expect(notee).not.toContain('IncludedNote')
  })

  it('le texte est échappé, et ce que XML 1.0 n’admet pas est retiré', () => {
    const special = xml('caracteres-speciaux')
    expect(special).toContain('<ram:Name>Atelier « Démo » &amp; Fils &lt;SARL&gt;</ram:Name>')
    expect(special).toContain('Conseil &quot;stratégique&quot; &amp; suivi — étape &lt;1&gt; ✓')
    expect(special).toContain('<ram:Content>Première ligne\nSeconde ligne, avec &lt;balise&gt; &amp; esperluette</ram:Content>')
    expect([special.includes('\u0007'), special.includes('\uD800')]).toEqual([false, false])
    expect(special).toContain('<ram:LineThree>Escalier 2, Appartement 14</ram:LineThree>')
    expect(special).toContain('<ram:LineOne>Bâtiment B, 3e étage, 12 rue des Exemples</ram:LineOne>')
  })

  it('les noms et les libellés partent sur une ligne, le SIRET sans ses espaces', () => {
    const x = xmlDe(donnees({
      lignes: [ligne({ designation: 'Mission\n  de   conseil' })],
      facture: { tiers_nom: 'Client\nFictif   SAS', tiers_siret: '987 654 324 00019' },
    }))
    expect(x).toContain('<ram:Name>Client Fictif SAS</ram:Name>')
    expect(x).toContain('<ram:Name>Mission de conseil</ram:Name>')
    expect(x).toContain('<ram:GlobalID schemeID="0009">98765432400019</ram:GlobalID>')
  })

  it('l’adresse de livraison part sur une ligne, dans son pays', () => {
    const x = xmlDe(donnees({ facture: {
      nature_operation: 'biens', livraison_adresse: 'Entrepôt Démo\n  quai des Essais', livraison_code_postal: '1000',
      livraison_ville: 'Bruxelles', livraison_pays: 'BE',
    } }))
    const livraison = x.slice(x.indexOf('<ram:ShipToTradeParty>'), x.indexOf('</ram:ShipToTradeParty>'))
    expect(livraison).toContain('<ram:LineOne>Entrepôt Démo quai des Essais</ram:LineOne>')
    expect(livraison).toContain('<ram:CityName>Bruxelles</ram:CityName>')
    expect(livraison).toContain('<ram:CountryID>BE</ram:CountryID>')
  })

  it('l’option pour les débits se dit dans chaque ventilation, l’exonérée comprise', () => {
    const partiel = xml('redevable-partiellement-exonere')
    expect(partiel.match(/<ram:DueDateTypeCode>5<\/ram:DueDateTypeCode>/g)).toHaveLength(2)
    // Une facture de services toute exonérée d'un prestataire qui a opté le dit aussi, comme sa mention imprimée — à un
    // organisme public, puisqu'entre entreprises elle sortirait du champ (G2.32).
    const exoneree = xmlDe(donnees({
      lignes: [ligne({ taux_tva: 0 })],
      vendeur: { articleExoneration: 'cgi_261_4_4_a' },
      facture: { option_debits: true, type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017' },
    }))
    expect(exoneree).toContain('<ram:DueDateTypeCode>5</ram:DueDateTypeCode>')
  })

  it('un avoir ne transmet pas d’échéance', () => {
    // Défensif : enregistrer_facture n'en écrit pas sur un avoir. Un avoir n'est pas « dû » par l'acheteur ; sa
    // condition de paiement (BT-20) dit la facture qu'il corrige, ce qui satisfait la règle BR-CO-25.
    const avoir = xmlDe(donnees({ lignes: [ligne({ quantite: -1 })], facture: { type: 'avoir', date_echeance: '2026-11-01' }, origine: ORIGINE }))
    expect(avoir).not.toContain('DueDateDateTime')
    expect(avoir).toContain('<ram:Description>Avoir sur la facture F2026-0001 du 01/09/2026.</ram:Description>')
  })

  it('une facture refusée ne rend aucun XML, et dit pourquoi', () => {
    const r = factureCii(donnees({ facture: { statut: 'brouillon' } }))
    expect(r).toEqual({ xml: null, refus: ['Seule une facture validée se transmet.'] })
  })
})

describe('refusEmission : chaque faute, seule, rend son refus et lui seul', () => {
  it('la facture de départ se transmet', () => {
    expect(refusEmission(donnees())).toEqual([])
  })

  const CAS = CAS_DE_REFUS

  it.each(CAS)('%s', (_, c, attendu) => {
    expect(refusEmission(donnees(c))).toEqual([expect.stringContaining(attendu)])
  })

  it('ce qui se transmet : une facture datée du jour, des bornes atteintes, un SIRET de 14 chiffres, un avoir sans échéance', () => {
    expect(refusEmission(donnees({ facture: { date_emission: AUJOURD_HUI } }))).toEqual([])
    expect(refusEmission(donnees({ facture: { date_emission: '2000-01-01', date_echeance: '2099-12-31', date_prestation: '2099-12-31' } }))).toEqual([])
    expect(refusEmission(donnees({ facture: { periode_debut: '2000-01-01', periode_fin: '2099-12-31' } }))).toEqual([])
    // L'échéance d'un avoir ne se transmet pas : elle n'est pas jugée.
    expect(refusEmission(donnees({
      lignes: [ligne({ quantite: -1 })], facture: { type: 'avoir', date_echeance: '2100-01-01' }, origine: ORIGINE,
    }))).toEqual([])
  })

  it('ce qui se transmet : un organisme public tout exonéré, une franchise, un SIRET écrit avec des espaces, un avoir', () => {
    expect(refusEmission(donnees({
      lignes: [ligne({ taux_tva: 0 })],
      vendeur: { statutTva: 'exonere', articleExoneration: 'cgi_261_4_1' },
      facture: { type_client: 'organisme_public', tiers_siret: '987 654 324 00019' },
    }))).toEqual([])
    expect(refusEmission(donnees({ lignes: [ligne({ taux_tva: 0 })], vendeur: { statutTva: 'franchise' } }))).toEqual([])
    expect(refusEmission(donnees({ facture: { tiers_siret: '987 654 324 00019' } }))).toEqual([])
    expect(refusEmission(EXEMPLES.find((e) => e.nom === 'avoir')!.donnees)).toEqual([])
  })

  it('une ligne se désigne par son rang dans la facture, pas par l’ordre où elle arrive', () => {
    const lignes = [ligne({ ordre: 2, designation: 'Seconde' }), ligne({ ordre: 1, designation: '' })]
    expect(refusEmission(donnees({ lignes }))).toEqual(['Ligne 1 : sa désignation manque.'])
  })

  it('tout est dit ensemble, dans l’ordre de l’écran', () => {
    expect(refusEmission(donnees({
      facture: { type_client: null, nature_operation: null, date_echeance: null, numero: 'F#1' },
      vendeur: { adresse: null },
    }))).toEqual([
      expect.stringContaining('Le numéro F#1'),
      expect.stringContaining('La facture doit dire à qui'),
      expect.stringContaining('livraisons de biens'),
      expect.stringContaining('L’adresse du dossier'),
      expect.stringContaining('date d’échéance'),
    ])
  })
})

describe('donneesDeLaFacture : la facture de la base, assemblée pour le générateur', () => {
  const lignes = [ligne()]
  const zero = [ligne({ taux_tva: 0 })]
  const redevable = { statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false } as const

  it('le vendeur est l’émetteur figé par la facture, son numéro de TVA tiré du SIREN figé', () => {
    const d = donneesDeLaFacture(facture(lignes), lignes, redevable, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(d).toEqual(donnees({ lignes }))
    expect(refusEmission(d)).toEqual([])
  })

  it('l’émetteur de la facture, jamais un autre : un SIRET figé différent donne son propre numéro', () => {
    const d = donneesDeLaFacture(facture(lignes, { emetteur_siret: '98765432400019', emetteur_nom: 'Autre nom' }), lignes, redevable, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(d.vendeur).toMatchObject({ nom: 'Autre nom', siret: '98765432400019', numeroTva: numeroTvaFrancais(SIREN_CLIENT) })
  })

  const NON_REDEVABLES = [
    { statut_tva: 'franchise', article_exoneration: null },
    { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1' },
  ] as const
  const factureAuPublic = facture(zero, { type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017' })

  it('un dossier en franchise ou exonéré sans la case n’a pas de numéro inventé, et le refus dit où la cocher (règle G1.47)', () => {
    for (const dossier of NON_REDEVABLES) {
      const d = donneesDeLaFacture(factureAuPublic, zero, { ...dossier, numero_tva_attribue: false }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
      expect(d.vendeur).toMatchObject({ numeroTva: null, statutTva: dossier.statut_tva, articleExoneration: dossier.article_exoneration })
      expect(refusEmission(d)).toEqual([
        'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
          + 's’il en a un, sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA.',
      ])
    }
  })

  // cii#1 (relecture adverse du 01/01/2027) : une facture FIGÉE lit son statut, son article et sa case figés, jamais ceux du dossier ;
  // cocher la case dans l'onglet TVA n'y change rien. jourb-14#1, jourb-16#1 et jourb-16#2 (seconde relecture du même jour) : chaque
  // refus garde sa cause, mot pour mot, dit ce qui est figé et le remède vrai pour ce cas — un avoir seulement quand le dossier a ce
  // qui manque ; jamais un avoir d'un avoir.
  const figeeAuPublic = (f: Partial<FactureEmise>, dossier: DossierCii = { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false }) => {
    const figee = facture(zero, {
      type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017', mentions_figees: true,
      statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false, numero_tva_imprime: null, ...f,
    })
    return donneesDeLaFacture(figee, zero, dossier, f.type === 'avoir' ? ORIGINE : null, SANS_ACOMPTE_CII, AUJOURD_HUI)
  }

  it('une facture figée exonérée, le dossier sans numéro de TVA : la cause G1.47 reste, et l’avoir ne se conseille que s’il en a un', () => {
    const d = figeeAuPublic({})
    expect(refusDuCii(d)).toEqual([REFUS_CII_FIGES.g147.facture])
    const [refus] = refusDuCii(d)
    expect(refus.startsWith('Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : ')).toBe(true)
    expect(refus).toMatch(/S’il en a un, sa case se coche dans l’onglet TVA du dossier, puis la facture se corrige par un avoir/)
    expect(refus).toMatch(/s’il n’en a pas, rien ne la fera partir par la plateforme/)
    // Le bloc copié dans les fonctions qui transmettent dit ce qu'il disait.
    expect(refusEmission(d)).toEqual([expect.stringContaining('sa case se coche dans l’onglet TVA du dossier')])
  })

  it('une facture figée sans statut de TVA : la cause reste, une seule fois, et les autres refus aussi', () => {
    const d = figeeAuPublic({ statut_tva: null, article_exoneration: null, date_echeance: null },
      { statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false })
    const refus = refusDuCii(d)
    expect(refus.filter((r) => r === REFUS_CII_FIGES.statut.facture)).toHaveLength(1)
    expect(REFUS_CII_FIGES.statut.facture.startsWith('Le statut de TVA du dossier est à préciser : ')).toBe(true)
    expect(REFUS_CII_FIGES.statut.facture).toMatch(/Une fois le statut choisi dans l’onglet TVA du dossier, elle se corrige par un avoir, puis une nouvelle facture\.$/)
    expect(refus).toContain('La date d’échéance est à indiquer : la facture porte la date à laquelle le règlement doit intervenir (art. L441-9 du code de commerce).')
    expect(refus).not.toContain(motifExoneration(null, null).refus)
  })

  it('une facture figée exonérée sans article : la cause de l’article reste, avec son remède', () => {
    const d = figeeAuPublic({ article_exoneration: null, numero_tva_attribue: true, numero_tva_imprime: TVA_VENDEUR },
      { statut_tva: 'exonere', article_exoneration: null, numero_tva_attribue: true })
    expect(refusDuCii(d)).toEqual([REFUS_CII_FIGES.article_exonere.facture])
    expect(REFUS_CII_FIGES.article_exonere.facture.startsWith('Le dossier est exonéré sans article d’exonération : ')).toBe(true)
    expect(REFUS_CII_FIGES.article_exonere.facture).toMatch(/Une fois l’article choisi dans l’onglet TVA du dossier, elle se corrige par un avoir/)
  })

  it('une facture figée d’un redevable, une ligne à 0 % sans article : la cause reste, l’article ou le taux corrigé', () => {
    const d = figeeAuPublic({ statut_tva: 'redevable', article_exoneration: null },
      { statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false })
    expect(refusDuCii(d)).toContain(REFUS_CII_FIGES.article_redevable.facture)
    expect(REFUS_CII_FIGES.article_redevable.facture.startsWith('Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : ')).toBe(true)
  })

  it('l’avoir figé d’une facture figée : sa cause reste, et rien ne lui conseille un avoir', () => {
    for (const [f, cle] of [
      [{}, 'g147'],
      [{ statut_tva: null, article_exoneration: null }, 'statut'],
      [{ article_exoneration: null, numero_tva_attribue: true, numero_tva_imprime: TVA_VENDEUR }, 'article_exonere'],
    ] as const) {
      const d = figeeAuPublic({ type: 'avoir', numero: 'A2026-0001', date_echeance: null, ...f })
      const refus = refusDuCii(d)
      expect(refus, cle).toContain(REFUS_CII_FIGES[cle].avoir)
      expect(refus.join(' '), cle).not.toMatch(/un avoir/)
      expect(REFUS_CII_FIGES[cle].avoir, cle).toMatch(/^.* : cet avoir a figé à sa validation .*rien ne le fera partir par la plateforme\.$/)
    }
  })

  it('chaque phrase d’une facture ou d’un avoir figés commence par la cause du refus qu’elle remplace, mot pour mot', () => {
    const sources = [
      motifExoneration(null, null).refus!, motifExoneration('exonere', null).refus!, motifExoneration('redevable', null).refus!,
      refusEmission(figeeAuPublic({}))[0],
    ]
    for (const [cle, { facture: f, avoir }] of Object.entries(REFUS_CII_FIGES)) {
      const source = sources.find((s) => s.startsWith(REFUS_CII_FIGES[cle as keyof typeof REFUS_CII_FIGES].cause + ' : '))
      expect(source, cle).toBeDefined()
      expect(f.startsWith(REFUS_CII_FIGES[cle as keyof typeof REFUS_CII_FIGES].cause + ' : '), cle).toBe(true)
      expect(avoir.startsWith(REFUS_CII_FIGES[cle as keyof typeof REFUS_CII_FIGES].cause + ' : '), cle).toBe(true)
    }
  })

  it('une facture d’avant A7a (non figée) garde le renvoi à l’onglet TVA : le dossier y fait foi', () => {
    const d = donneesDeLaFacture(factureAuPublic, zero, { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false },
      null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(refusDuCii(d)).toEqual(refusEmission(d))
  })

  // LA CASE PAR DOSSIER (décision du cabinet du 08/10/2026) : le numéro qu'il a se calcule de son SIREN, comme celui
  // d'un redevable, et la facture sans TVA peut partir.
  it('un dossier en franchise ou exonéré qui a un numéro : il se calcule du SIREN figé, et la facture part', () => {
    for (const dossier of NON_REDEVABLES) {
      const d = donneesDeLaFacture(factureAuPublic, zero, { ...dossier, numero_tva_attribue: true }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
      expect(d.vendeur).toMatchObject({ numeroTva: TVA_VENDEUR, statutTva: dossier.statut_tva })
      expect(refusEmission(d), dossier.statut_tva).toEqual([])
    }
  })

  it('la case ne fabrique rien sans SIREN valide : le refus reste celui du SIREN', () => {
    const d = donneesDeLaFacture(facture(zero, { type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017', emetteur_siret: '12345678900010' }),
      zero, { statut_tva: 'franchise', article_exoneration: null, numero_tva_attribue: true }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(d.vendeur.numeroTva).toBeNull()
    expect(refusEmission(d)).toEqual([expect.stringContaining('ne donne pas un SIREN valide')])
  })

  it('un statut à préciser : le numéro se calcule, et seul le statut se réclame', () => {
    const d = donneesDeLaFacture(facture(zero), zero, { statut_tva: null, article_exoneration: null, numero_tva_attribue: false }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(d.vendeur.numeroTva).toBe(TVA_VENDEUR)
    expect(refusEmission(d)).toEqual([expect.stringContaining('Le statut de TVA du dossier est à préciser')])
  })

  it('un SIREN figé faux ou absent : une faute, un refus — le numéro de TVA qui en découle ne se réclame pas', () => {
    for (const emetteur_siret of ['12345678900010', null]) {
      for (const statut_tva of ['redevable', null] as const) {
        const d = donneesDeLaFacture(facture(lignes, { emetteur_siret }), lignes, { statut_tva, article_exoneration: null, numero_tva_attribue: false }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
        expect(d.vendeur.numeroTva).toBeNull()
        const attendus = [expect.stringContaining('ne donne pas un SIREN valide')]
        if (statut_tva === null) attendus.push(expect.stringContaining('Le statut de TVA du dossier est à préciser'))
        expect(refusEmission(d), `${emetteur_siret} ${statut_tva}`).toEqual(attendus)
      }
    }
  })

  it('un redevable dont le numéro manque encore malgré un SIREN valide le voit réclamé', () => {
    expect(refusEmission(donnees({ vendeur: { numeroTva: null } }))).toEqual(['Le numéro de TVA intracommunautaire du dossier manque.'])
    expect(vendeur().siret).toBe(SIRET_VENDEUR)
  })

  it('un avoir reçoit sa facture d’origine, et la date du jour passe telle quelle', () => {
    const credit = [ligne({ quantite: -1 })]
    const d = donneesDeLaFacture(facture(credit, { type: 'avoir', numero: 'A2026-0001', date_echeance: null }), credit, redevable, ORIGINE, SANS_ACOMPTE_CII, '2026-10-08')
    expect(d.origine).toEqual(ORIGINE)
    expect(d.aujourdHui).toBe('2026-10-08')
    expect(refusEmission(d)).toEqual([])
  })
})

describe('acompteLu : la marque et les reprises telles que la base les rend', () => {
  it('une facture d’acompte, une finale, un avoir d’acompte', () => {
    expect(acompteLu({ acompte: true, date_versement_acompte: '2026-08-28' }, [{ ordre: 1, reprise_facture_id: null }], null, []))
      .toEqual({ acompte: true, dateVersement: '2026-08-28', origineAcompte: false, reprises: [], acomptesRepris: [] })
    const finale = acompteLu({ acompte: false, date_versement_acompte: null },
      [{ ordre: 1, reprise_facture_id: null }, { ordre: 2, reprise_facture_id: 'a1' }], null,
      [{ id: 'a1', numero: 'F1', date_emission: '2026-09-01', acompte: true }])
    expect(finale.reprises).toEqual([{ ordre: 2, factureId: 'a1' }])
    expect(finale.acomptesRepris).toEqual([{ id: 'a1', numero: 'F1', date_emission: '2026-09-01', acompte: true }])
    expect(acompteLu({ acompte: false, date_versement_acompte: null }, [], { acompte: true }, []).origineAcompte).toBe(true)
  })

  it('une colonne absente ou d’une autre forme est illisible, jamais un « non »', () => {
    expect(acompteLu({}, [], null, []).acompte).toBeNull()
    expect(acompteLu({ acompte: false }, [], null, []).acompte).toBeNull()
    expect(acompteLu({ acompte: 'false', date_versement_acompte: null }, [], null, []).acompte).toBeNull()
    expect(acompteLu({ acompte: true, date_versement_acompte: 20260828 }, [], null, []).acompte).toBeNull()
    expect(acompteLu({ acompte: false, date_versement_acompte: null }, [], {}, []).origineAcompte).toBeNull()
    expect(acompteLu({ acompte: false, date_versement_acompte: null }, [{ ordre: 3 }], null, []).reprises).toEqual([{ ordre: 3, factureId: null }])
    expect(acompteLu({ acompte: false, date_versement_acompte: null }, [], null, [{ id: 'a', numero: 'F1', date_emission: '2026-09-01' }])
      .acomptesRepris[0].acompte).toBeNull()
  })
})

describe('les identifiants', () => {
  it('un SIREN : neuf chiffres et leur clé', () => {
    expect(sirenValide('123456782')).toBe(true)
    expect(sirenValide('123456789')).toBe(false)
    expect(sirenValide('12345678')).toBe(false)
    expect(sirenValide('12345678a')).toBe(false)
    expect(sirenValide(null)).toBe(false)
    expect(sirenValide(undefined)).toBe(false)
  })

  it('un SIRET : quatorze chiffres et leur clé, sauf les établissements de La Poste', () => {
    expect(siretValide(SIRET_VENDEUR)).toBe(true)
    expect(siretValide('12345678200011')).toBe(false)
    expect(siretValide('1234567820001')).toBe(false)
    expect(siretValide(null)).toBe(false)
    // Un établissement de La Poste : la somme de ses chiffres est un multiple de 5, la clé de Luhn ne vaut pas.
    expect(siretValide('35600000000001')).toBe(true)
    expect(siretValide('35600000000014')).toBe(false)
    // Son siège garde la clé de Luhn.
    expect(siretValide('35600000000048')).toBe(true)
  })

  it('le SIREN d’un SIRET', () => {
    expect(sirenDe('123 456 782 00010')).toBe('123456782')
    expect(sirenDe('123456782')).toBe('123456782')
    expect(sirenDe('1234567820001')).toBeNull()
    expect(sirenDe('abc')).toBeNull()
    expect(sirenDe(null)).toBeNull()
  })

  it('le numéro de TVA français, clé sur deux chiffres', () => {
    expect(numeroTvaFrancais('123456782')).toBe('FR11123456782')
    expect(numeroTvaFrancais('987654324')).toBe('FR14987654324')
    expect(numeroTvaFrancais('100000207')).toBe('FR03100000207')
  })

  it('le numéro d’une facture', () => {
    expect(numeroAdmis('F2026-0001')).toBe(true)
    expect(numeroAdmis('A2026/12_b+1')).toBe(true)
    expect(numeroAdmis('F 2026 1')).toBe(true)
    expect(numeroAdmis('F'.repeat(35))).toBe(true)
    expect(numeroAdmis('F'.repeat(36))).toBe(false)
    expect(numeroAdmis(' F1')).toBe(false)
    expect(numeroAdmis('F1 ')).toBe(false)
    expect(numeroAdmis('F  1')).toBe(false)
    expect(numeroAdmis('F#1')).toBe(false)
    expect(numeroAdmis('É1')).toBe(false)
    expect(numeroAdmis('')).toBe(false)
  })

  it('les taux admis sont les quinze de la règle G1.24, métropole, Corse et outre-mer', () => {
    expect([...TAUX_ADMIS].sort((a, b) => a - b)).toEqual([0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6])
  })

  it('un SIRET n’est pas un SIREN, ni l’inverse, et la longueur compte', () => {
    expect(sirenValide(SIRET_VENDEUR)).toBe(false)
    expect(siretValide('123456782')).toBe(false)
    // Un zéro en tête ne change pas la clé de Luhn : seule la longueur refuse ces deux-là.
    expect(sirenValide(`0${SIREN_CLIENT}`)).toBe(false)
    expect(siretValide(`0${SIRET_VENDEUR}`)).toBe(false)
  })
})

describe('l’adresse', () => {
  it('la ligne au code postal donne le code et la ville, les autres sont les lignes', () => {
    expect(adresseStructuree('12 rue des Exemples\n  Bâtiment   B \n13001 Marseille')).toEqual({
      lignes: ['12 rue des Exemples', 'Bâtiment B'], codePostal: '13001', ville: 'Marseille',
    })
  })

  it('une adresse sur une ligne qui finit par « , 75001 Paris »', () => {
    expect(adresseStructuree('3 place des Essais, 75001 Paris')).toEqual({ lignes: ['3 place des Essais'], codePostal: '75001', ville: 'Paris' })
  })

  it('le code postal se cherche depuis la fin', () => {
    expect(adresseStructuree('13000 Lot A\n2 rue Neuve\n13001 Marseille CEDEX 01')).toEqual({
      lignes: ['13000 Lot A', '2 rue Neuve'], codePostal: '13001', ville: 'Marseille CEDEX 01',
    })
  })

  it('sans code postal reconnu, rien n’est interprété', () => {
    expect(adresseStructuree('Rue sans code\nVille')).toEqual({ lignes: ['Rue sans code', 'Ville'], codePostal: null, ville: null })
    expect(adresseStructuree(null)).toEqual({ lignes: [], codePostal: null, ville: null })
    expect(adresseStructuree('1300 Marseille')).toEqual({ lignes: ['1300 Marseille'], codePostal: null, ville: null })
  })
})

describe('les nombres', () => {
  it('un décimal sans exposant, au plus de décimales que la règle admet', () => {
    expect(decimal(1.5, 4)).toBe('1.5')
    expect(decimal(2, 4)).toBe('2')
    expect(decimal(-0.25, 2)).toBe('-0.25')
    expect(decimal(0.0001, 4)).toBe('0.0001')
    expect(decimal(0.1 + 0.2, 4)).toBe('0.3')
    expect(decimal(120.123456, 6)).toBe('120.123456')
    expect(decimal(1.23456, 4)).toBeNull()
    expect(decimal(-0.00001, 4)).toBeNull()
    expect(decimal(Number.NaN, 2)).toBeNull()
    expect(decimal(Number.POSITIVE_INFINITY, 2)).toBeNull()
    expect(decimal(-0, 4)).toBe('0')
    expect(decimal(1e21, 2)).toBeNull()
    expect(decimal(2 ** 53, 0)).toBeNull()
    expect(decimal(2 ** 53 - 1, 0)).toBe('9007199254740991')
  })

  // edge-plateforme-agreee-2001#1 (relecture adverse du 01/01/2027) : l'écart toléré fixe (1e-6) était plus petit que l'erreur du
  // flottant sur `x * 10^6` dès 16 384 € ; un prix à deux décimales ne se transmettait pas.
  it('un prix à deux décimales de 16 384 € et au-delà s’écrit ; une septième décimale reste refusée', () => {
    expect(decimal(16384.01, 6)).toBe('16384.01')
    expect(decimal(16666.67, 6)).toBe('16666.67')
    expect(decimal(33000.5, 6)).toBe('33000.5')
    expect(decimal(17000.123456, 6)).toBe('17000.123456')
    expect(decimal(0.1 + 0.2, 6)).toBe('0.3')
    expect(decimal(16384.0000001, 6)).toBeNull()
    expect(decimal(1234567.0000001, 6)).toBeNull()
    const refuses: number[] = []
    for (let c = 1638400; c <= 1718000; c += 1) if (decimal(c / 100, 6) !== `${Math.floor(c / 100)}${c % 100 === 0 ? '' : `.${String(c % 100).padStart(2, '0').replace(/0$/, '')}`}`) refuses.push(c)
    for (const c of [3276801, 3435899, 6553601, 99999999]) if (decimal(c / 100, 6) == null) refuses.push(c)
    expect(refuses).toEqual([])
  })

  it('refusEmission : une ligne à 16 384,01 € ne porte pas le refus des six décimales', () => {
    const refus = refusEmission(donnees({ lignes: [ligne({ prix_unitaire_ht: 16384.01 })] }))
    expect(refus.some((r) => r.includes('six décimales au plus'))).toBe(false)
  })

  it('les montants du document : dans le sens de son type, regroupés par taux du plus fort au plus faible', () => {
    const m = montantsDuDocument(
      { type: 'avoir' },
      [ligne({ ordre: 2, quantite: -1, prix_unitaire_ht: 10, taux_tva: 5.5 }), ligne({ ordre: 1, quantite: -2, prix_unitaire_ht: 100, taux_tva: 20 })],
      null,
    )
    expect(m.lignes.map((l) => [l.numero, l.quantite, l.prix, l.htCentimes, l.tvaCentimes])).toEqual([[1, 2, 100, 20000, 4000], [2, 1, 10, 1000, 55]])
    expect(m.groupes.map((g) => [g.categorie, g.taux, g.baseCentimes, g.tvaCentimes])).toEqual([['S', 20, 20000, 4000], ['S', 5.5, 1000, 55]])
    expect([m.htCentimes, m.tvaCentimes, m.ttcCentimes]).toEqual([21000, 4055, 25055])
  })

  it('une remise au prix négatif : quantité négative, prix positif, même montant au centime', () => {
    const [l] = montantsDuDocument({ type: 'facture' }, [ligne({ quantite: 3, prix_unitaire_ht: -0.35 })], null).lignes
    expect([l.quantite, l.prix, l.htCentimes, l.tvaCentimes]).toEqual([-3, 0.35, -105, -21])
  })

  it('une quantité nulle reste un zéro, jamais « -0 »', () => {
    const [l] = montantsDuDocument({ type: 'avoir' }, [ligne({ quantite: 0 })], null).lignes
    expect(Object.is(l.quantite, 0)).toBe(true)
  })

  it('le motif n’habille que la catégorie E', () => {
    const m = montantsDuDocument({ type: 'facture' }, [ligne({ taux_tva: 0 }), ligne({ ordre: 2 })], { code: 'VATEX-X', texte: 'Motif' })
    expect(m.groupes.map((g) => [g.categorie, g.codeMotif, g.motif])).toEqual([['S', null, null], ['E', 'VATEX-X', 'Motif']])
  })
})

describe('les mentions imprimées', () => {
  const mentions = (o: Partial<FactureEmise>) => mentionsImprimees(facture([ligne()], o))

  it('ce que la facture porte, et rien de ce qu’elle n’a pas', () => {
    expect(mentions({ tiers_siren: null, nature_operation: null })).toEqual([])
    expect(mentions({})).toEqual([
      { libelle: 'SIREN du client', texte: '987 654 324' },
      { libelle: 'Opérations', texte: 'Prestations de services' },
    ])
  })

  it('la date ou la période de la prestation, et l’adresse de livraison', () => {
    expect(mentions({ tiers_siren: null, nature_operation: 'biens', date_prestation: '2026-09-20',
      livraison_adresse: 'Quai  des Essais', livraison_code_postal: '13016', livraison_ville: 'Marseille', livraison_pays: 'BE' })).toEqual([
      { libelle: 'Opérations', texte: 'Livraisons de biens' },
      { libelle: 'Date de la livraison ou de la prestation', texte: '20/09/2026' },
      { libelle: 'Adresse de livraison', texte: 'Quai des Essais, 13016 Marseille, BE' },
    ])
    expect(mentions({ tiers_siren: null, nature_operation: 'biens', livraison_adresse: 'Quai des Essais', livraison_code_postal: '13016',
      livraison_ville: 'Marseille', livraison_pays: 'FR' })).toContainEqual({ libelle: 'Adresse de livraison', texte: 'Quai des Essais, 13016 Marseille' })
    expect(mentions({ tiers_siren: null, nature_operation: 'mixte', periode_debut: '2026-09-01', periode_fin: '2026-09-30' })).toEqual([
      { libelle: 'Opérations', texte: 'Livraisons de biens et prestations de services' },
      { libelle: 'Période', texte: 'du 01/09/2026 au 30/09/2026' },
    ])
  })

  it('l’option pour les débits, sur des services seulement', () => {
    const debits = { libelle: 'TVA', texte: 'Option pour le paiement de la taxe d’après les débits' }
    expect(mentions({ option_debits: true })).toContainEqual(debits)
    expect(mentions({ option_debits: true, nature_operation: 'mixte' })).toContainEqual(debits)
    expect(mentions({ option_debits: true, nature_operation: 'biens' })).not.toContainEqual(debits)
    expect(mentions({ option_debits: false })).not.toContainEqual(debits)
  })

  it('le code service et le numéro d’engagement, pour un organisme public seulement', () => {
    expect(mentions({ type_client: 'organisme_public', code_service: 'SOINS', numero_engagement: 'EJ-1' })).toEqual(expect.arrayContaining([
      { libelle: 'Code service', texte: 'SOINS' },
      { libelle: 'Numéro d’engagement', texte: 'EJ-1' },
    ]))
    expect(mentions({ code_service: 'SOINS', numero_engagement: 'EJ-1' }).map((m) => m.libelle)).not.toContain('Code service')
  })
})

describe('le numéro de TVA imprimé sous l’émetteur', () => {
  const figee = { emetteur_siret: SIRET_VENDEUR }
  const dossier = (statut_tva: StatutTva | null, numero_tva_attribue = false) =>
    ({ statut_tva, article_exoneration: null, numero_tva_attribue })

  it('celui que porte la facture électronique, pour un redevable et pour un dossier qui a coché sa case', () => {
    expect(numeroTvaImprime(figee, dossier('redevable'))).toBe(TVA_VENDEUR)
    expect(numeroTvaImprime(figee, dossier('franchise', true))).toBe(TVA_VENDEUR)
    expect(numeroTvaImprime(figee, dossier('exonere', true))).toBe(TVA_VENDEUR)
    for (const d of [dossier('redevable'), dossier('franchise', true)]) {
      const lignes = [ligne({ taux_tva: d.statut_tva === 'redevable' ? 20 : 0 })]
      expect(numeroTvaImprime(figee, d)).toBe(donneesDeLaFacture(facture(lignes), lignes, d, null, SANS_ACOMPTE_CII, AUJOURD_HUI).vendeur.numeroTva)
    }
  })

  it('aucun sans la case, pour un statut à préciser, ni sans SIREN valide', () => {
    expect(numeroTvaImprime(figee, dossier('franchise'))).toBeNull()
    expect(numeroTvaImprime(figee, dossier('exonere'))).toBeNull()
    expect(numeroTvaImprime(figee, dossier(null))).toBeNull()
    expect(numeroTvaImprime({ emetteur_siret: '12345678900010' }, dossier('redevable'))).toBeNull()
    expect(numeroTvaImprime({ emetteur_siret: null }, dossier('redevable'))).toBeNull()
  })
})

// ── Ce que la facture a figé (A7c) ─────────────────────────────────────────────────────────────────────────────────

describe('une facture qui a figé ses mentions transmet ce qu’elle a figé, une facture d’avant ce qu’elle transmettait', () => {
  const AVANT = EXEMPLES.filter((e) => !e.nom.startsWith('figee-'))
  // Tout ce qu'une facture figée porterait, posé sur une facture qui ne l'a pas figé : rien ne doit en sortir.
  const COLONNES_FIGEES: Partial<FactureEmise> = {
    statut_tva: 'franchise', article_exoneration: null, numero_tva_attribue: false, numero_tva_imprime: 'FR00000000000',
    moyen_prefere: 'cheque', escompte: 'Escompte : 2 % à 10 jours.', penalites: 'Pénalités : 10 %.', iban_imprime: IBAN_FICTIF,
    bic_imprime: BIC_FICTIF, titulaire_imprime: 'Quelqu’un', numero_engagement: 'BC-1',
    // FACT-Q5 : la dénomination figée ne nomme le vendeur (BT-27) que d'une facture figée.
    denomination_imprimee: 'Un Autre Nom Légal SAS',
  }

  it.each(AVANT)('$nom : `mentions_figees` faux ou absent, le XML est celui d’hier à l’octet près, quoi que portent les colonnes figées', (e) => {
    const hier = xmlDe(e.donnees)
    const organismePublic = e.donnees.facture.type_client === 'organisme_public'
    for (const marque of [false, undefined]) {
      const f = { ...e.donnees.facture, ...COLONNES_FIGEES, mentions_figees: marque }
      // Le numéro d'engagement d'un organisme public part déjà : on garde le sien.
      if (organismePublic) f.numero_engagement = e.donnees.facture.numero_engagement
      const lignes = e.donnees.lignes.map((l) => ({ ...l, unite: 'HUR', reference: 'REF-1' }))
      expect(xmlDe({ ...e.donnees, facture: f, lignes })).toBe(hier)
      // Et par l'assemblage des fonctions (`donneesDeLaFacture`) : la dénomination d'une facture d'avant ne nomme rien
      // (FACT-Q5), le vendeur reste son `emetteur_nom`, le XML celui d'hier.
      const sans = { ...e.donnees.facture, mentions_figees: marque } as FactureEmise
      const avec = { ...sans, denomination_imprimee: 'Un Autre Nom Légal SAS' }
      const assemble = (x: FactureEmise) => donneesDeLaFacture(x, e.donnees.lignes, DOSSIER_CHANGE, e.donnees.origine, e.donnees.acompte, AUJOURD_HUI)
      expect(assemble(avec).vendeur).toEqual(assemble(sans).vendeur)
      expect(assemble(avec).vendeur.nom).toBe(sans.emetteur_nom)
    }
  })

  it('donneesDeLaFacture : le statut, l’article, la case et le numéro de TVA sont ceux de la facture figée, jamais ceux du dossier', () => {
    const e = EXEMPLES.find((x) => x.nom === 'figee-entreprise')!
    for (const dossier of [DOSSIER_CHANGE, { statut_tva: null, article_exoneration: null, numero_tva_attribue: false },
      { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: true }] as const) {
      const d = donneesDeLaFacture(e.donnees.facture as FactureEmise, e.donnees.lignes, dossier, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
      expect(d.vendeur).toMatchObject({ numeroTva: TVA_VENDEUR, statutTva: 'redevable', articleExoneration: null, numeroTvaAttribue: false })
      expect(xmlDe(d)).toBe(xmlDe(e.donnees))
    }
    // Un numéro figé faux ne se corrige pas en silence : il se refuse, comme un numéro qui ne correspond pas au SIREN.
    const faux = { ...e.donnees.facture, numero_tva_imprime: 'FR00123456782' } as FactureEmise
    expect(refusEmission(donneesDeLaFacture(faux, e.donnees.lignes, DOSSIER_CHANGE, null, SANS_ACOMPTE_CII, AUJOURD_HUI)))
      .toContain('Le numéro de TVA intracommunautaire du dossier ne correspond pas à son SIREN.')
  })

  // FACT-Q5 (A), réponse du cabinet du 27/11/2026 : le nom du vendeur (BT-27) d'une facture figée venait d'`emetteur_nom`, le
  // nom interne du dossier recopié à l'émission, quand le papier imprime la dénomination figée. Il suit désormais la règle de
  // l'aperçu et de l'e-mail (lib/nomDeLEmetteur.ts) ; une facture d'avant, et une figée sans dénomination, comme hier.
  it('BT-27 d’une facture figée : la dénomination qu’elle a figée, le nom même que le papier imprime', () => {
    const e = EXEMPLES.find((x) => x.nom === 'figee-entreprise')!
    const f = { ...(e.donnees.facture as FactureEmise), denomination_imprimee: 'Atelier Démo Conseil SARL' }
    const d = donneesDeLaFacture(f, e.donnees.lignes, DOSSIER_CHANGE, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(d.vendeur.nom).toBe('Atelier Démo Conseil SARL')
    expect(ceQueLaFactureImprime(f)?.nom).toBe('Atelier Démo Conseil SARL')
    const x = xmlDe(d)
    expect(x).toMatch(/<ram:SellerTradeParty>\s*<ram:Name>Atelier Démo Conseil SARL<\/ram:Name>/)
    expect(x).not.toContain(`<ram:Name>${f.emetteur_nom}</ram:Name>`)
    // Le reste du fichier ne change pas : seul le nom du vendeur diffère de l'exemple validé.
    expect(x.replace('Atelier Démo Conseil SARL', String(f.emetteur_nom))).toBe(xmlDe(e.donnees))
  })

  it('une facture figée sans dénomination (nulle, vide, blanche) transmet son `emetteur_nom`, à l’octet près comme hier', () => {
    for (const e of EXEMPLES.filter((x) => x.nom.startsWith('figee-'))) {
      for (const denomination of [null, undefined, '', '   ']) {
        const f = { ...(e.donnees.facture as FactureEmise), denomination_imprimee: denomination }
        expect(xmlDe({ ...e.donnees, facture: f, vendeur: { ...e.donnees.vendeur } }), `${e.nom} ${String(denomination)}`).toBe(xmlDe(e.donnees))
        const d = donneesDeLaFacture(f, e.donnees.lignes, DOSSIER_CHANGE, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
        expect(d.vendeur.nom).toBe(f.emetteur_nom)
      }
    }
  })

  it('le motif d’exonération (BT-120, BT-121) découle du statut figé, pas de celui du dossier', () => {
    const x = xmlDe(EXEMPLES.find((e) => e.nom === 'figee-franchise')!.donnees)
    expect(x).toContain('<ram:ExemptionReasonCode>VATEX-FR-FRANCHISE</ram:ExemptionReasonCode>')
    expect(x).toContain('<ram:ID schemeID="VA">FR11123456782</ram:ID>')
  })

  it('BG-16 ne part que d’une facture figée qui porte un IBAN figé ; le moyen préféré donne BT-81, sinon « non défini »', () => {
    const e = EXEMPLES.find((x) => x.nom === 'figee-entreprise')!.donnees
    const avec = (o: Partial<FactureEmise>) => xmlDe(donneesFigees({ lignes: e.lignes, facture: { ...(e.facture as FactureEmise), ...o } }))
    expect(avec({ iban_imprime: null })).not.toContain('SpecifiedTradeSettlementPaymentMeans')
    expect(avec({ iban_imprime: null, bic_imprime: null })).not.toContain('IBANID')
    expect(avec({})).toContain('<ram:TypeCode>58</ram:TypeCode>')
    expect(avec({ moyen_prefere: 'cheque' })).toContain('<ram:TypeCode>20</ram:TypeCode>')
    expect(avec({ moyen_prefere: null })).toMatch(/PaymentMeans>\s*<ram:TypeCode>1<\/ram:TypeCode>/)
    expect(avec({ bic_imprime: null, titulaire_imprime: null })).not.toMatch(/BICID|AccountName/)
  })

  it('BT-20 et la note AAB disent le texte que l’aperçu imprime, par la même fonction', () => {
    for (const e of EXEMPLES.filter((x) => x.nom.startsWith('figee-'))) {
      const f = e.donnees.facture as FactureEmise
      const papier = ceQueLaFactureImprime(f)!.conditions
      const c = conditionsFigees(f)
      expect(papier).toEqual([c.moyen, c.escompte, c.penalites, c.indemnite].filter((t) => t !== null))
      const x = xmlDe(e.donnees)
      const sansEscompte = papier.filter((t) => t !== f.escompte).join(' ')
      expect(x).toContain(`<ram:Description>${sansEscompte}</ram:Description>`)
      if (c.escompte) expect(x).toContain(`<ram:Content>${c.escompte}</ram:Content>\n      <ram:SubjectCode>AAB</ram:SubjectCode>`)
      else expect(x).not.toContain('AAB')
    }
  })

  it('à un particulier, la facture figée n’imprime ni escompte, ni pénalités, ni indemnité', () => {
    expect(conditionsFigees({ type_client: 'non_assujetti', moyen_prefere: 'especes', escompte: 'E', penalites: 'P' }))
      .toEqual({ moyen: 'Moyen de paiement préféré : espèces.', escompte: null, penalites: null, indemnite: null })
  })

  it('les moyens du bloc sont ceux de l’écran, sous les mêmes libellés', () => {
    expect(Object.entries(MOYENS_DE_PAIEMENT_CII).map(([moyen, m]) => [moyen, m.libelle]))
      .toEqual(MOYENS_ENCAISSEMENT.map((m) => [m.moyen, m.libelle]))
  })

  it('BT-13 part pour tout acheteur d’une facture figée ; BT-130 et BT-155 de chaque ligne figée', () => {
    const x = xmlDe(EXEMPLES.find((e) => e.nom === 'figee-entreprise')!.donnees)
    expect(x).toContain('<ram:BuyerOrderReferencedDocument>\n        <ram:IssuerAssignedID>BC-2026-118</ram:IssuerAssignedID>')
    expect(x).toContain('<ram:SellerAssignedID>CONS-H</ram:SellerAssignedID>')
    expect(x).toContain('unitCode="HUR">7.5<')
    expect(x).toContain('unitCode="C62">2<')
  })
})

// ── La remise d'une ligne (RL4, MANQ2-Q3 (A) ; docs/conceptions/68-remise-par-ligne.md) ─────────────────────────────────

describe('la remise d’une ligne part en BG-27, son net en BT-131 ; une ligne sans remise, à l’octet comme hier', () => {
  const REMISEES = ['figee-remise-par-ligne', 'avoir-remise-par-ligne']
  const SANS_REMISE = EXEMPLES.filter((e) => !REMISEES.includes(e.nom))

  // Quinze depuis la facture déjà payée (MANQ2Q1-Q1 (B), 13/12/2026), qui ne porte pas de remise.
  it('plancher : les quinze exemples sans remise n’en portent aucune, les deux de RL4 en portent', () => {
    expect(SANS_REMISE).toHaveLength(15)
    for (const e of SANS_REMISE) expect(e.donnees.lignes.every((l) => l.remise_centimes == null), e.nom).toBe(true)
    for (const nom of REMISEES) expect(EXEMPLES.find((e) => e.nom === nom)!.donnees.lignes.some((l) => l.remise_centimes != null), nom).toBe(true)
  })

  it.each(SANS_REMISE)('$nom : une remise nulle ou absente, lue ou non, laisse le fichier figé à l’octet près', (e) => {
    const fige = readFileSync(`${DOSSIER_EXEMPLES}${e.nom}.xml`, 'utf8')
    for (const sans of [{ remise_centimes: null, remise_motif: null }, { remise_centimes: undefined, remise_motif: undefined }, {}]) {
      const x = xmlDe({ ...e.donnees, lignes: e.donnees.lignes.map((l) => ({ ...l, ...sans })) })
      expect(x).toBe(fige)
      expect(x).not.toContain('SpecifiedTradeAllowanceCharge')
    }
  })

  it('BG-27 de chaque ligne remisée, dans l’ordre du schéma : l’indicateur « faux », BT-136, BT-139, puis BT-131 net', () => {
    const x = xmlDe(EXEMPLES.find((e) => e.nom === 'figee-remise-par-ligne')!.donnees)
    const bloc = (montant: string, motif: string, net: string) => '        </ram:ApplicableTradeTax>\n'
      + '        <ram:SpecifiedTradeAllowanceCharge>\n'
      + '          <ram:ChargeIndicator>\n            <udt:Indicator>false</udt:Indicator>\n          </ram:ChargeIndicator>\n'
      + `          <ram:ActualAmount>${montant}</ram:ActualAmount>\n          <ram:Reason>${motif}</ram:Reason>\n`
      + '        </ram:SpecifiedTradeAllowanceCharge>\n'
      + `        <ram:SpecifiedTradeSettlementLineMonetarySummation>\n          <ram:LineTotalAmount>${net}</ram:LineTotalAmount>\n`
    expect(x).toContain(bloc('100.00', 'Remise de fidélité : 10 % arrondis', '899.99'))
    expect(x).toContain(bloc('24.50', 'Geste commercial', '215.50'))
    // La ligne offerte en entier : un net nul.
    expect(x).toContain(bloc('80.00', 'Séance offerte', '0.00'))
    // La ligne sans remise : rien entre sa taxe et son total.
    expect(x).toContain('</ram:ApplicableTradeTax>\n        <ram:SpecifiedTradeSettlementLineMonetarySummation>\n          <ram:LineTotalAmount>50.00<')
    expect(x.match(/<ram:SpecifiedTradeAllowanceCharge>/g)).toHaveLength(3)
    // Ni base, ni pourcentage, ni code (RL-Q1, RL-Q2) ; la quantité et le prix restent ceux du brut.
    for (const b of x.match(/<ram:SpecifiedTradeAllowanceCharge>[\s\S]*?<\/ram:SpecifiedTradeAllowanceCharge>/g) ?? []) {
      expect(b).not.toMatch(/CalculationPercent|BasisAmount|ReasonCode|CategoryTradeTax/)
    }
    expect(x).toContain('<ram:ChargeAmount>333.33</ram:ChargeAmount>')
    expect(x).toContain('unitCode="MON">3<')
  })

  it('le net et la TVA de chaque ligne sont ceux de centimesDeLaLigneRemisee, sur les valeurs enregistrées ; la ventilation, leur somme', () => {
    for (const nom of REMISEES) {
      const e = EXEMPLES.find((x) => x.nom === nom)!.donnees
      const avoir = e.facture.type === 'avoir'
      const m = montantsDuDocument(e.facture, e.lignes, null)
      e.lignes.forEach((l, i) => {
        const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, avoir, l.remise_centimes ?? null)
        expect([m.lignes[i].htCentimes, m.lignes[i].tvaCentimes], `${nom} ${i}`).toEqual([c.ht, c.tva])
        expect(m.lignes[i].remise, `${nom} ${i}`).toEqual(l.remise_centimes == null ? null : { centimes: l.remise_centimes, motif: l.remise_motif })
      })
      for (const g of m.groupes) {
        const deCeTaux = m.lignes.filter((l) => l.taux === g.taux)
        expect(g.baseCentimes).toBe(deCeTaux.reduce((s, l) => s + l.htCentimes, 0))
      }
      expect(m.htCentimes).toBe(m.lignes.reduce((s, l) => s + l.htCentimes, 0))
    }
  })

  it('l’avoir d’une ligne remisée transmet la remise et le net positifs, comme BT-136 et le type 381', () => {
    const x = xmlDe(EXEMPLES.find((e) => e.nom === 'avoir-remise-par-ligne')!.donnees)
    expect(x).toContain('<ram:TypeCode>381</ram:TypeCode>')
    expect(x).toContain('<ram:ActualAmount>100.00</ram:ActualAmount>')
    expect(x).toContain('<ram:LineTotalAmount>899.99</ram:LineTotalAmount>')
    expect(x).toContain('unitCode="C62">3<')
    expect(x).not.toMatch(/>-\d/)
  })

  it('une remise lue d’une autre forme ne part pas : ni un montant qui n’est pas un entier sûr, ni un en-tête qui ne s’y retrouve pas', () => {
    const base = EXEMPLES.find((e) => e.nom === 'figee-remise-par-ligne')!.donnees
    for (const r of [1.5, -5, Number.NaN, 2 ** 53]) {
      const lignes = base.lignes.map((l, i) => (i === 0 ? { ...l, remise_centimes: r } : l))
      const refus = refusEmission({ ...base, lignes })
      expect(refus, String(r)).toContain('Ligne 1 : le montant de sa remise n’est pas un nombre entier de centimes, d’un centime au moins.')
      expect(factureCii({ ...base, lignes }).xml, String(r)).toBeNull()
    }
    // La remise perdue en route (une lecture qui ne la nomme pas) : les lignes brutes ne font pas l'en-tête net.
    const sansLaRemise = base.lignes.map((l) => ({ ...l, remise_centimes: null, remise_motif: null }))
    expect(refusEmission({ ...base, lignes: sansLaRemise }))
      .toEqual(['Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : elle ne peut pas être transmise telle quelle.'])
  })

  it('le motif part sur une ligne, échappé, et un motif que l’écriture viderait ne part pas', () => {
    const l = (motif: string) => [ligne({ remise_centimes: 500, remise_motif: motif })]
    expect(xmlDe(donnees({ lignes: l('Remise « fidélité » & <client>\nfidèle') })))
      .toContain('<ram:Reason>Remise « fidélité » &amp; &lt;client&gt; fidèle</ram:Reason>')
    expect(refusEmission(donnees({ lignes: l(String.fromCharCode(1)) }))).toEqual(['Ligne 1 : le motif de sa remise manque.'])
  })
})

// ── Le dernier mot est au validateur ───────────────────────────────────────────────────────────────────────────────

describe('les exemples ont passé le validateur officiel de la norme', () => {
  it('chaque exemple figé porte l’empreinte que outils/facturation/valider.mjs a écrite', () => {
    const fichiers = readdirSync(DOSSIER_EXEMPLES).filter((f) => f.endsWith('.xml')).sort()
    expect(fichiers).toEqual(EXEMPLES.map((e) => `${e.nom}.xml`).sort())
    const manifeste = JSON.parse(readFileSync(`${DOSSIER_EXEMPLES}valides.json`, 'utf8')) as {
      fichiers: Record<string, { sha256: string; avertissements: string[] }>
    }
    expect(Object.keys(manifeste.fichiers).sort()).toEqual(fichiers)
    for (const f of fichiers) {
      const empreinte = createHash('sha256').update(readFileSync(`${DOSSIER_EXEMPLES}${f}`)).digest('hex')
      expect(manifeste.fichiers[f].sha256, `${f} a changé depuis sa validation : relancer valider.mjs`).toBe(empreinte)
      expect(manifeste.fichiers[f].avertissements, f).toEqual([])
    }
  })
})

describe('refusDuDestinataire : le refus de la ligne est celui de refusEmission, mot pour mot', () => {
  it.each(['assujetti', 'organisme_public', 'non_assujetti', 'etranger', null] as const)('%s', (type_client) => {
    const refus = refusDuDestinataire({ type_client })
    const deLaFenetre = refusEmission(donnees({ facture: { type_client } }))
    if (type_client === 'non_assujetti' || type_client === 'etranger') {
      expect(refus).not.toBeNull()
      expect(deLaFenetre).toContain(refus)
    } else {
      // Une entreprise, un organisme public : rien ne tient au destinataire ; non dit, la fenêtre le dit avec le reste.
      expect(refus).toBeNull()
    }
  })
})

describe('Filet du 01/01/2027 — le générateur CII (filet-facture-cii#1 à #4)', () => {
  // #1 : l'organisme public est un professionnel (C. com., art. L441-9, I) : l'escompte, les pénalités et l'indemnité
  // forfaitaire s'impriment et partent dans BT-20 et la note AAB, comme pour une entreprise.
  it('une facture figée à un organisme public garde escompte, pénalités et indemnité, sur le papier et dans le CII', () => {
    expect(conditionsFigees({ type_client: 'organisme_public', moyen_prefere: 'virement', escompte: 'E', penalites: 'P' }))
      .toEqual({ moyen: 'Moyen de paiement préféré : virement.', escompte: 'E', penalites: 'P', indemnite: INDEMNITE_DE_RECOUVREMENT })
    const d = donneesFigees({
      facture: {
        type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017',
        statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false, numero_tva_imprime: TVA_VENDEUR,
        moyen_prefere: 'virement',
        escompte: 'Pas d’escompte pour paiement anticipé.',
        penalites: 'Pénalités de retard : trois fois le taux d’intérêt légal.',
      },
    })
    const x = xmlDe(d)
    expect(x).toContain(
      `<ram:Description>Moyen de paiement préféré : virement. Pénalités de retard : trois fois le taux d’intérêt légal. ${INDEMNITE_DE_RECOUVREMENT}</ram:Description>`,
    )
    expect(x).toContain('<ram:Content>Pas d’escompte pour paiement anticipé.</ram:Content>\n      <ram:SubjectCode>AAB</ram:SubjectCode>')
    expect(ceQueLaFactureImprime(d.facture as FactureEmise)!.conditions).toContain(INDEMNITE_DE_RECOUVREMENT)
  })

  // #2 : une période d'un seul jour est admise (la base : periode_fin >= periode_debut) et part telle quelle en BG-14.
  it('une période de prestation d’un seul jour se transmet, du 15/09 au 15/09', () => {
    const d = donnees({ facture: { periode_debut: '2026-09-15', periode_fin: '2026-09-15' } })
    expect(refusEmission(d)).toEqual([])
    expect(xmlDe(d)).toMatch(
      /<ram:BillingSpecifiedPeriod>\s*<ram:StartDateTime>\s*<udt:DateTimeString format="102">20260915<\/udt:DateTimeString>\s*<\/ram:StartDateTime>\s*<ram:EndDateTime>\s*<udt:DateTimeString format="102">20260915<\/udt:DateTimeString>/,
    )
  })

  // #3 : un acompte versé le jour même n'est pas « à venir ».
  it('un acompte versé le jour même se transmet, en 386, BT-9 au jour du versement', () => {
    const d = donnees({ acompte: { acompte: true, dateVersement: AUJOURD_HUI } })
    expect(refusEmission(d)).toEqual([])
    const x = xmlDe(d)
    expect(x).toContain('<ram:TypeCode>386</ram:TypeCode>')
    expect(x).toMatch(/<ram:DueDateDateTime>\s*<udt:DateTimeString format="102">20261007<\/udt:DateTimeString>/)
  })

  // #4 : une ligne offerte (prix 0) garde sa quantité positive ; seul un prix NÉGATIF retourne la quantité.
  it('une ligne à prix nul part avec sa quantité positive', () => {
    const x = xmlDe(donnees({ lignes: [ligne(), ligne({ ordre: 2, designation: 'Séance offerte', prix_unitaire_ht: 0 })] }))
    expect(x.match(/<ram:BilledQuantity unitCode="C62">-?[\d.]+</g))
      .toEqual(['<ram:BilledQuantity unitCode="C62">1<', '<ram:BilledQuantity unitCode="C62">1<'])
    expect(montantsDuDocument({ type: 'facture' }, [ligne({ prix_unitaire_ht: 0 })], null).lignes[0]).toMatchObject({ quantite: 1, prix: 0 })
  })
})

// jourd-15#1 : une facture figée d'un dossier exonéré, sans article ni numéro de TVA, reçoit deux refus ; celui de l'article ne
// conseille plus sans condition l'avoir et la nouvelle facture que le refus G1.47, à côté, dit inutiles sans numéro.
describe('une facture figée exonérée sans article ni numéro de TVA : l’avoir ne se conseille que sous la condition du numéro', () => {
  const zero = [ligne({ taux_tva: 0 })]
  const figee = facture(zero, {
    type_client: 'organisme_public', tiers_siren: SIREN_PUBLIC, tiers_siret: '10000020700017', mentions_figees: true,
    statut_tva: 'exonere', article_exoneration: null, numero_tva_attribue: false, numero_tva_imprime: null,
  })
  const d = donneesDeLaFacture(figee, zero, { statut_tva: 'exonere', article_exoneration: null, numero_tva_attribue: false }, null,
    SANS_ACOMPTE_CII, AUJOURD_HUI)

  it('les deux causes restent, et aucune phrase ne conseille l’avoir sans la condition du numéro', () => {
    const refus = refusDuCii(d)
    expect(refus).toContain(REFUS_CII_FIGES.g147.facture)
    expect(refus).toContain(REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO)
    expect(refus).not.toContain(REFUS_CII_FIGES.article_exonere.facture)
    expect(REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO.startsWith(`${REFUS_CII_FIGES.article_exonere.cause} : `)).toBe(true)
    for (const r of refus.filter((x) => /un avoir/.test(x))) expect(r, r).toMatch(/s’il en a un|que si le dossier a un numéro de TVA/i)
  })

  it('le dossier qui a son numéro : la phrase de l’article garde son remède d’hier', () => {
    const avecNumero = donneesDeLaFacture(
      facture(zero, { ...figee, numero_tva_attribue: true, numero_tva_imprime: TVA_VENDEUR }), zero,
      { statut_tva: 'exonere', article_exoneration: null, numero_tva_attribue: true }, null, SANS_ACOMPTE_CII, AUJOURD_HUI)
    expect(refusDuCii(avecNumero)).toEqual([REFUS_CII_FIGES.article_exonere.facture])
  })
})
