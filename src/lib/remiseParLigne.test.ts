import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'
import { calculerLigne, calculerTotaux } from './montantsFacture'
import {
  MOTS_DE_LA_SAISIE, MOTS_DES_REMISES, REMISE_NON_LUE, REMISES_DES_LIGNES_PREVUES, SAISIE_SANS_REMISE, brutDuDocument,
  centimesDeLaLigneRemisee, clesDeLaRemise, lectureAvecSaRemise, montantsEnregistres, phraseDeLaRemise, refusDeLaRemiseDeLaLigne, refusDesRemises,
  refusDesRemisesNumerotees,
  remiseAuProrata, remiseDeLaSaisie, remiseDuPourcentage, saisieDeLaRemiseLue, totauxRemises, type ContexteDesRemises,
} from './remiseParLigne'

// LA REMISE PAR LIGNE, LE MODULE (RL1, docs/conceptions/68-remise-par-ligne.md) : le calcul sur des cas nommés, les refus dans
// l'ordre de la base, et leurs mots confrontés au texte de la migration préparée n° 42. Le calcul sur des milliers de lignes
// jugées par la base : remiseParLigneBatterie.test.ts. Données FICTIVES.

// La migration, en production depuis le 10/12/2026 (311, collée), rangée dans l'export ; plus aucune parmi les préparées.
const PREPAREE = fichiersDuSchema().find((f) => /\/\d{14}_remises_des_lignes\.sql$/.test(f.chemin))
const centimes = (x: number) => Math.round(x * 100)
const FACTURE: ContexteDesRemises = { avoir: false, chaineDUnDevis: false, reprise: false }
const AVOIR: ContexteDesRemises = { ...FACTURE, avoir: true }

describe('le calcul d’une ligne remisée', () => {
  it('sans remise, le calcul d’hier : `calculerLigne`, dans le sens du document (un avoir relu en positif)', () => {
    for (const [q, p, t] of [[1, 100, 20], [0.5, 32.05, 20], [3, 0.335, 5.5], [1, -12.5, 20], [7, 1.123456, 10], [-2, 15, 8.5]]) {
      const c = calculerLigne(q, p, t)
      expect(centimesDeLaLigneRemisee(q, p, t, false, null)).toEqual({ ht: centimes(c.montant_ht), tva: centimes(c.montant_tva) })
      expect(centimesDeLaLigneRemisee(q, p, t, true, null)).toEqual({ ht: -centimes(c.montant_ht) || 0, tva: -centimes(c.montant_tva) || 0 })
    }
  })

  it('3 × 33,33 € à 20 %, 10 € de remise : 89,99 € HT et 18,00 € de TVA, sur le net (CGI, art. 267, II)', () => {
    expect(centimesDeLaLigneRemisee(3, 33.33, 20, false, 1000)).toEqual({ ht: 8999, tva: 1800 })
    // La même ligne créditée par un avoir (quantité négative) : les mêmes montants dans le sens du document, opposés à l'en-tête.
    expect(centimesDeLaLigneRemisee(-3, 33.33, 20, true, 1000)).toEqual({ ht: 8999, tva: 1800 })
    expect(montantsEnregistres({ quantite: -3, prix_unitaire_ht: 33.33, taux_tva: 20, remise_centimes: 1000 }, true))
      .toEqual({ montant_ht: -89.99, montant_tva: -18, montant_ttc: -107.99 })
  })

  it('la TVA du net au demi-centime s’arrondit loin de zéro, dans les deux sens', () => {
    // 11,00 € moins 0,95 € : 10,05 € HT, 1,005 € de TVA à 10 % — 1,01 €.
    expect(centimesDeLaLigneRemisee(1, 11, 10, false, 95)).toEqual({ ht: 1005, tva: 101 })
    // Le calcul seul (la garde refuse une remise au-delà du brut) : −0,05 € HT, −0,005 € de TVA — −0,01 €, comme `round` en base.
    expect(centimesDeLaLigneRemisee(1, 1, 10, false, 105)).toEqual({ ht: -5, tva: -1 })
  })

  it('la ligne offerte : une remise du brut entier laisse un net et une TVA nuls, sans zéro négatif', () => {
    expect(centimesDeLaLigneRemisee(2, 6.17, 20, false, 1234)).toEqual({ ht: 0, tva: 0 })
    const avoir = centimesDeLaLigneRemisee(-2, 6.17, 20, true, 1234)
    expect(Object.is(avoir.ht, 0) && Object.is(avoir.tva, 0)).toBe(true)
    const enregistres = montantsEnregistres({ quantite: -2, prix_unitaire_ht: 6.17, taux_tva: 20, remise_centimes: 1234 }, true)
    expect(Object.is(enregistres.montant_ht, 0) && Object.is(enregistres.montant_ttc, 0)).toBe(true)
  })

  it('une valeur qui n’est pas un nombre fini, ou une remise qui n’est pas un entier sûr, ne fait pas un montant', () => {
    for (const c of [centimesDeLaLigneRemisee(Number.NaN, 1, 20, false, null), centimesDeLaLigneRemisee(1, 1, 20, false, 0.5),
      centimesDeLaLigneRemisee(1, 1, 20, false, Number.POSITIVE_INFINITY), centimesDeLaLigneRemisee(1, 1, 20, false, 2 ** 53)]) {
      expect(Number.isNaN(c.ht) && Number.isNaN(c.tva)).toBe(true)
    }
  })

  it('l’en-tête, somme des lignes nettes : sans remise, exactement `calculerTotaux`, d’une facture comme d’un avoir', () => {
    const lignes = [
      { quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }, { quantite: 0.5, prix_unitaire_ht: 32.05, taux_tva: 20 },
      { quantite: 3, prix_unitaire_ht: 0.335, taux_tva: 5.5 }, { quantite: 1, prix_unitaire_ht: -12.5, taux_tva: 20 },
      { quantite: 7, prix_unitaire_ht: 1.123456, taux_tva: 10 },
    ]
    expect(totauxRemises(lignes, false)).toEqual(calculerTotaux(lignes))
    const credits = lignes.map((l) => ({ ...l, quantite: -l.quantite }))
    expect(totauxRemises(credits, true)).toEqual(calculerTotaux(credits))
    // Une remise de 10 € sur la première ligne : 10 € de HT et 2 € de TVA de moins.
    const remisees = [{ ...lignes[0], remise_centimes: 1000 }, ...lignes.slice(1)]
    const sans = calculerTotaux(lignes)
    const avec = totauxRemises(remisees, false)
    expect(centimes(sans.montant_ht) - centimes(avec.montant_ht)).toBe(1000)
    expect(centimes(sans.montant_tva) - centimes(avec.montant_tva)).toBe(200)
    expect(centimes(avec.montant_ttc)).toBe(centimes(avec.montant_ht) + centimes(avec.montant_tva))
  })

  it('le brut sur lequel la remise se juge : positif pour une ligne de facture et la même ligne d’un avoir', () => {
    expect(brutDuDocument({ quantite: 2, prix_unitaire_ht: 50, taux_tva: 20 }, false)).toBe(10000)
    expect(brutDuDocument({ quantite: -2, prix_unitaire_ht: 50, taux_tva: 20 }, true)).toBe(10000)
    expect(brutDuDocument({ quantite: 1, prix_unitaire_ht: -50, taux_tva: 20 }, false)).toBe(-5000)
  })
})

describe('les refus, dans l’ordre de la base et sous ses mots', () => {
  const ligne = { quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }

  // L'écran nomme la ligne AFFICHÉE (relecture adverse du 12/12/2026) : le même refus, le même ordre, les mêmes mots, sous le
  // numéro qu'il donne ; et le refus de chaque ligne à part, pour le dire contre elle.
  it('numérotés par l’écran : le même premier refus que la base, sous le numéro donné à chaque ligne', () => {
    const lignes = [
      { ...ligne, remise_centimes: 20000, remise_motif: 'Trop' },
      { ...ligne, remise_centimes: 100 },
    ]
    expect(refusDesRemisesNumerotees(lignes, FACTURE, [2, 3])).toBe(MOTS_DES_REMISES.ensemble(3))
    expect(refusDesRemisesNumerotees([lignes[0]], FACTURE, [2])).toBe(MOTS_DES_REMISES.depasse(2, '200,00', '100,00'))
    expect(refusDesRemisesNumerotees([ligne], FACTURE, [4])).toBeNull()
    // Numérotées de 1 en 1, le refus de la base au caractère près.
    expect(refusDesRemisesNumerotees(lignes, FACTURE, [1, 2])).toBe(refusDesRemises(lignes, FACTURE))
  })

  it('le refus d’une ligne : sa forme d’abord, puis sa garde, sous le numéro donné ; null sans refus', () => {
    expect(refusDeLaRemiseDeLaLigne({ ...ligne, remise_centimes: 20000, remise_motif: 'Trop' }, 2, FACTURE))
      .toBe(MOTS_DES_REMISES.depasse(2, '200,00', '100,00'))
    expect(refusDeLaRemiseDeLaLigne({ ...ligne, remise_centimes: 20000 }, 5, FACTURE)).toBe(MOTS_DES_REMISES.ensemble(5))
    expect(refusDeLaRemiseDeLaLigne({ ...ligne, remise_centimes: 100, remise_motif: 'Remise' }, 1, FACTURE)).toBeNull()
    expect(refusDeLaRemiseDeLaLigne(ligne, 1, FACTURE)).toBeNull()
  })

  it('une ligne sans remise ne se refuse pas ; une remise juste non plus, jusqu’au brut entier', () => {
    expect(refusDesRemises([ligne], FACTURE)).toBeNull()
    expect(refusDesRemises([{ ...ligne, remise_centimes: 10000, remise_motif: 'Geste commercial' }], FACTURE)).toBeNull()
    expect(refusDesRemises([{ quantite: -1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: 1, remise_motif: 'x' }], AVOIR)).toBeNull()
  })

  it('la forme : un entier de centimes, un motif d’un à cent caractères sans blanc au bout, l’un avec l’autre', () => {
    expect(refusDesRemises([{ ...ligne, remise_centimes: 12.5, remise_motif: 'a' }], FACTURE)).toBe(MOTS_DES_REMISES.montant(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: 0, remise_motif: 'a' }], FACTURE)).toBe(MOTS_DES_REMISES.montant(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: -100, remise_motif: 'a' }], FACTURE)).toBe(MOTS_DES_REMISES.montant(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: 9_000_000_000_000_001, remise_motif: 'a' }], FACTURE)).toBe(MOTS_DES_REMISES.montant(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: 100, remise_motif: ' Remise' }], FACTURE)).toBe(MOTS_DES_REMISES.motif(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: 100, remise_motif: '' }], FACTURE)).toBe(MOTS_DES_REMISES.motif(1))
    expect(refusDesRemises([{ ...ligne, remise_centimes: 100, remise_motif: 'é'.repeat(101) }], FACTURE)).toBe(MOTS_DES_REMISES.motif(1))
    // Cent caractères hors du plan de base (deux unités UTF-16 chacun) : `char_length` en compte cent.
    expect(refusDesRemises([{ ...ligne, remise_centimes: 100, remise_motif: '𝄞'.repeat(100) }], FACTURE)).toBeNull()
    expect(refusDesRemises([{ ...ligne, remise_centimes: 100 }], FACTURE)).toBe(MOTS_DES_REMISES.ensemble(1))
    expect(refusDesRemises([{ ...ligne, remise_motif: 'Remise' }], FACTURE)).toBe(MOTS_DES_REMISES.ensemble(1))
    // Une remise qui n'est pas un nombre fini part en `null` (JSON) : la base lit un motif sans remise.
    expect(refusDesRemises([{ ...ligne, remise_centimes: Number.NaN, remise_motif: 'Remise' }], FACTURE)).toBe(MOTS_DES_REMISES.ensemble(1))
  })

  it('la garde : une reprise d’acompte, une facture reprise, la chaîne d’un devis, un brut nul ou négatif, une remise au-delà du brut', () => {
    const remisee = { ...ligne, remise_centimes: 100, remise_motif: 'Remise' }
    expect(refusDesRemises([{ ...remisee, reprise_facture_id: 'a' }], FACTURE)).toBe(MOTS_DES_REMISES.reprise(1))
    expect(refusDesRemises([remisee], { ...FACTURE, reprise: true })).toBe(MOTS_DES_REMISES.factureReprise(1))
    expect(refusDesRemises([remisee], { ...FACTURE, chaineDUnDevis: true })).toBe(MOTS_DES_REMISES.devis(1))
    expect(refusDesRemises([{ ...remisee, prix_unitaire_ht: -100 }], FACTURE)).toBe(MOTS_DES_REMISES.brutNonPositif(1))
    expect(refusDesRemises([{ ...remisee, prix_unitaire_ht: 0 }], FACTURE)).toBe(MOTS_DES_REMISES.brutNonPositif(1))
    // Une ligne de facture en quantité positive, lue comme un avoir : son brut, dans le sens de l'avoir, est négatif.
    expect(refusDesRemises([remisee], AVOIR)).toBe(MOTS_DES_REMISES.brutNonPositif(1))
    expect(refusDesRemises([{ ...remisee, remise_centimes: 10001 }], FACTURE)).toBe(MOTS_DES_REMISES.depasse(1, '100,01', '100,00'))
    expect(refusDesRemises([{ quantite: 1, prix_unitaire_ht: 0.04, taux_tva: 20, remise_centimes: 5, remise_motif: 'x' }], FACTURE))
      .toBe(MOTS_DES_REMISES.depasse(1, '0,05', '0,04'))
  })

  it('l’ordre : la forme de toutes les lignes avant la garde de la première ; chaque étape nomme la première ligne', () => {
    const lignes = [
      { ...ligne, remise_centimes: 20000, remise_motif: 'Trop' },
      { ...ligne, remise_centimes: 100, remise_motif: 'Remise ' },
      { ...ligne, remise_centimes: 100 },
    ]
    expect(refusDesRemises(lignes, FACTURE)).toBe(MOTS_DES_REMISES.motif(2))
    expect(refusDesRemises([lignes[0], { ...lignes[2], remise_motif: 'ok' }], FACTURE)).toBe(MOTS_DES_REMISES.depasse(1, '200,00', '100,00'))
    // Dans la garde, la reprise d'abord, puis la facture reprise, puis la chaîne d'un devis, puis le brut.
    expect(refusDesRemises([{ ...lignes[0], reprise_facture_id: 'a' }], { avoir: false, chaineDUnDevis: true, reprise: true }))
      .toBe(MOTS_DES_REMISES.reprise(1))
    expect(refusDesRemises([lignes[0]], { avoir: false, chaineDUnDevis: true, reprise: true })).toBe(MOTS_DES_REMISES.factureReprise(1))
    expect(refusDesRemises([lignes[0]], { avoir: false, chaineDUnDevis: true, reprise: false })).toBe(MOTS_DES_REMISES.devis(1))
  })
})

describe('les mots et le calcul, ceux de la préparée n° 42 (311)', () => {
  it('la migration est dans l’export, une seule fois, et plus parmi les préparées ; et chaque refus du module y est écrit mot pour mot (les numéros et montants en « % »)', () => {
    expect(PREPAREE).toBeDefined()
    expect(PREPAREE!.chemin).toBe('supabase/schema/20261210100000_remises_des_lignes.sql')
    expect(fichiersPrepares().filter((f) => f.chemin.endsWith('_remises_des_lignes.sql'))).toEqual([])
    const texte = PREPAREE!.texte
    const formes = [
      MOTS_DES_REMISES.montant('%'), MOTS_DES_REMISES.motif('%'), MOTS_DES_REMISES.ensemble('%'), MOTS_DES_REMISES.reprise('%'),
      MOTS_DES_REMISES.factureReprise('%'), MOTS_DES_REMISES.devis('%'), MOTS_DES_REMISES.brutNonPositif('%'),
      MOTS_DES_REMISES.depasse('%', '%', '%'),
    ]
    expect(formes).toHaveLength(Object.keys(MOTS_DES_REMISES).length)
    for (const forme of formes) expect(texte, forme).toContain(`'${forme}'`)
  })

  it('le calcul en base retranche la remise du HT de `centimes_ligne_facture` et refait la TVA sur le net, au centime', () => {
    const texte = PREPAREE!.texte.replace(/\s+/g, ' ')
    expect(texte).toContain('case when p_remise_centimes is null then c.ht_centimes else c.ht_centimes - p_remise_centimes end')
    expect(texte).toContain('else round((c.ht_centimes - p_remise_centimes) * p_taux_tva * 0.01)::bigint end')
    expect(texte).toContain('from public.centimes_ligne_facture(p_quantite, p_prix_unitaire_ht, p_taux_tva, p_avoir) c')
  })

  it('le drapeau est levé (311), et seuls les appelants de RL2, RL3, RL5 et RL5 bis importent le module et le générateur de la facture électronique (RL4)', () => {
    expect(REMISES_DES_LIGNES_PREVUES).toBe(true)
    const racine = new URL('../', import.meta.url).pathname
    const appelants: string[] = []
    const parcourir = (dossier: string) => {
      for (const e of readdirSync(dossier, { withFileTypes: true })) {
        const chemin = `${dossier}/${e.name}`
        if (e.isDirectory()) parcourir(chemin)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !chemin.includes('/test/')
          && /['"][^'"\n]*\/remiseParLigne['"]/.test(readFileSync(chemin, 'utf8'))) appelants.push(chemin)
      }
    }
    parcourir(racine.replace(/\/$/, ''))
    const nommes = appelants.map((c) => c.slice(racine.length).replace(/^\//, '')).sort()
    expect(nommes).toEqual([
      'lib/analyseClient.ts', 'lib/analyseClientLecture.ts', 'lib/ecrituresVentesFactureesLecture.ts', 'lib/ereportingLecture.ts',
      'lib/factureCii.ts', 'lib/factures.ts', 'lib/montantsNetsDuDocument.ts', 'lib/pdfFactureFigee.ts', 'lib/relances.ts',
      'lib/ventesFactureesLecture.ts', 'lib/ventesLecture.ts', 'pages/dossier/EncaissementsFactureModal.tsx', 'pages/dossier/FactureApercu.tsx',
      'pages/dossier/FactureAvoirModal.tsx', 'pages/dossier/FactureFormModal.tsx', 'pages/dossier/TransmissionFactureModal.tsx',
    ])
  })
})

describe('la saisie d’une remise (RL3 ; RL-Q1 (A) : le montant seul se garde, le pourcentage n’est qu’une aide)', () => {
  const LIGNE = { quantite: 3, prix_unitaire_ht: 33.33, taux_tva: 20 }

  it('le pourcentage se compte sur le brut, arrondi au centime, le demi éloigné de zéro, sur les décimaux exacts', () => {
    expect(remiseDuPourcentage(9999, 10)).toBe(1000) // 999,9 → 1000
    expect(remiseDuPourcentage(10_000, 12.5)).toBe(1250)
    expect(remiseDuPourcentage(1005, 50)).toBe(503) // 502,5 → 503
    expect(remiseDuPourcentage(10_000, 0.1)).toBe(10) // 0,1 n’est pas 0,1000000000000000055…
    expect(remiseDuPourcentage(10_000, 100)).toBe(10_000)
    expect(remiseDuPourcentage(10.5, 10)).toBeNaN()
    expect(remiseDuPourcentage(10_000, Number.NaN)).toBeNaN()
  })

  it('l’avoir crédité en partie propose la remise au prorata ; entier, la remise entière (RL-Q4 (A))', () => {
    expect(remiseAuProrata(1000, 3, 3)).toBe(1000)
    expect(remiseAuProrata(1000, 1, 3)).toBe(333)
    expect(remiseAuProrata(1000, 2, 3)).toBe(667)
    expect(remiseAuProrata(1001, 0.5, 1)).toBe(501) // 500,5 → 501
    expect(remiseAuProrata(1000, -1, 3)).toBe(-333) // la quantité négative d’un avoir tel que la base le range
    expect(remiseAuProrata(1000, 1, 0)).toBeNaN()
  })

  it('un montant en euros part en centimes, au centime près ; au-delà, l’écran le refuse avant la base', () => {
    expect(remiseDeLaSaisie({ valeur: '12,50', en: 'euros', motif: ' fidélité ' }, LIGNE, false, 1))
      .toEqual({ remise: { remise_centimes: 1250, remise_motif: 'fidélité' } })
    expect(remiseDeLaSaisie({ valeur: '12.505', en: 'euros', motif: 'x' }, LIGNE, false, 2)).toEqual({ refus: MOTS_DE_LA_SAISIE.euros(2) })
    expect(remiseDeLaSaisie({ valeur: '-3', en: 'euros', motif: 'x' }, LIGNE, false, 1)).toEqual({ refus: MOTS_DE_LA_SAISIE.euros(1) })
    expect(remiseDeLaSaisie({ valeur: '1e3', en: 'euros', motif: 'x' }, LIGNE, false, 1)).toEqual({ refus: MOTS_DE_LA_SAISIE.euros(1) })
  })

  it('un pourcentage part en MONTANT, calculé sur le brut de la ligne dans le sens du document', () => {
    // brut : 3 × 33,33 = 99,99 € ; 10 % = 10,00 € (999,9 centimes, arrondi).
    expect(remiseDeLaSaisie({ valeur: '10', en: 'pourcentage', motif: 'remise' }, LIGNE, false, 1))
      .toEqual({ remise: { remise_centimes: 1000, remise_motif: 'remise' } })
    // L’avoir range des quantités négatives : son brut se lit positif.
    expect(remiseDeLaSaisie({ valeur: '10', en: 'pourcentage', motif: 'remise' }, { ...LIGNE, quantite: -3 }, true, 1))
      .toEqual({ remise: { remise_centimes: 1000, remise_motif: 'remise' } })
    expect(remiseDeLaSaisie({ valeur: '0', en: 'pourcentage', motif: 'x' }, LIGNE, false, 1)).toEqual({ refus: MOTS_DE_LA_SAISIE.pourcentage(1) })
    expect(remiseDeLaSaisie({ valeur: '100,01', en: 'pourcentage', motif: 'x' }, LIGNE, false, 1)).toEqual({ refus: MOTS_DE_LA_SAISIE.pourcentage(1) })
    expect(remiseDeLaSaisie({ valeur: '10', en: 'pourcentage', motif: 'x' }, { ...LIGNE, prix_unitaire_ht: -5 }, false, 4))
      .toEqual({ refus: MOTS_DES_REMISES.brutNonPositif(4) })
  })

  it('un champ vide part nul ; le motif seul part pour que la base dise « l’un sans l’autre »', () => {
    expect(remiseDeLaSaisie(SAISIE_SANS_REMISE, LIGNE, false, 1)).toEqual({ remise: { remise_centimes: null, remise_motif: null } })
    const motifSeul = remiseDeLaSaisie({ valeur: '', en: 'euros', motif: 'oubli' }, LIGNE, false, 1)
    expect(motifSeul).toEqual({ remise: { remise_centimes: null, remise_motif: 'oubli' } })
    if (!('remise' in motifSeul)) throw new Error('attendu')
    expect(refusDesRemises([{ ...LIGNE, ...motifSeul.remise }], FACTURE)).toBe(MOTS_DES_REMISES.ensemble(1))
  })

  it('sans remise ni motif, AUCUNE clé ne part : la ligne d’hier, au caractère près', () => {
    expect(clesDeLaRemise({ remise_centimes: null, remise_motif: null })).toEqual({})
    expect(clesDeLaRemise({ remise_centimes: 150, remise_motif: 'geste' })).toEqual({ remise_centimes: 150, remise_motif: 'geste' })
    expect(JSON.stringify({ a: 1, ...clesDeLaRemise({ remise_centimes: null, remise_motif: null }) })).toBe('{"a":1}')
  })

  it('une remise enregistrée se relit en euros ; l’aperçu en dit le motif et le montant, rien sans elle (RL-Q5 (A))', () => {
    expect(saisieDeLaRemiseLue({ remise_centimes: 1250, remise_motif: 'fidélité' })).toEqual({ valeur: '12,50', en: 'euros', motif: 'fidélité' })
    expect(saisieDeLaRemiseLue({})).toBe(SAISIE_SANS_REMISE)
    expect(phraseDeLaRemise({ remise_centimes: 1250, remise_motif: 'fidélité' })).toEqual({ raison: 'fidélité', euros: 12.5 })
    expect(phraseDeLaRemise({ remise_centimes: null, remise_motif: null })).toBeNull()
    expect(phraseDeLaRemise({})).toBeNull()
  })
})

describe('une lecture de lignes dont la remise doit être dite (RL5 : une colonne absente n’est pas nulle)', () => {
  const lu = (lignes: object[]) => ({ lignes, complete: true, motif: null })

  it('le drapeau baissé, la lecture d’hier passe telle quelle, même sans la colonne', () => {
    const l = lu([{ id: 'a' }])
    expect(lectureAvecSaRemise(l, false)).toBe(l)
  })

  it('le drapeau levé, une ligne rendue sans `remise_centimes` rend la lecture incomplète ; nulle, elle est dite', () => {
    expect(lectureAvecSaRemise(lu([{ id: 'a', remise_centimes: null }]), true).complete).toBe(true)
    expect(lectureAvecSaRemise(lu([{ id: 'a', remise_centimes: null }, { id: 'b' }]), true))
      .toEqual({ lignes: [{ id: 'a', remise_centimes: null }, { id: 'b' }], complete: false, motif: REMISE_NON_LUE })
  })

  it('une lecture déjà partielle garde son motif', () => {
    const partielle = { lignes: [{ id: 'b' }], complete: false, motif: 'coupée' }
    expect(lectureAvecSaRemise(partielle, true)).toBe(partielle)
  })
})

describe('Filet du 01/01/2027 — remiseDeLaSaisie (filet-numerotation#2)', () => {
  // La ligne offerte : 100 % d'un brut de 60,00 € font 6 000 centimes, une remise égale au brut, que la base admet.
  it('une remise de 100 % saisie en pourcentage part, égale au brut de la ligne', () => {
    expect(remiseDeLaSaisie({ valeur: '100', en: 'pourcentage', motif: 'Offert' }, { quantite: 1, prix_unitaire_ht: 60, taux_tva: 0 }, false, 1))
      .toEqual({ remise: { remise_centimes: 6000, remise_motif: 'Offert' } })
  })
})
