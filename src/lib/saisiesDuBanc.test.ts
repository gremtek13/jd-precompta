// LES PARCOURS DU BANC DES SAISIES (outils/captures/saisies.mjs, 18/12/2026), gardés sans navigateur. Le banc tape au clavier, sous un
// Chromium en `fr-FR` puis en `en-US`, dans les champs de nombre convertis à `ChampNombre`, et relit ce qui part au faux Supabase.
// Ce test garde ses listes : les champs que la conversion du 18/12/2026 devait éprouver y sont tous, sous les deux langues, et chaque
// nombre que le banc ATTEND est celui que la règle de l'écran lit — l'attente est écrite en dur dans le script, la règle vient du
// module de l'écran : un script qui attendrait 4590 de « 45,90 », ou une règle qui changerait, se verraient ici.
import { describe, expect, it } from 'vitest'
import { LANGUES, PARCOURS, PREREMPLIS, SAISIES, TEMOIN_DE_LA_LANGUE } from '../../outils/captures/saisies.mjs'
import { REGLES_DU_MONTANT_DE_CAISSE } from './caisseEcran'
import { REGLES_D_UNE_LIGNE_DE_DEVIS } from './devis'
import { REGLES_D_UN_MONTANT_ENCAISSE } from './encaissementsAffichage'
import { refusDuSeuil, seuilDeLaSaisie } from './hausseDuChiffreDAffaires'
import { REGLES_DU_CAPITAL } from './identiteLegaleVue'
import { REGLES_DE_LA_PART } from './regularisationDesCotisations'
import { lireLaSaisie, MONTANT_SIGNE, PRIX_SIGNE, type ReglesDeSaisie } from './saisieDecimale'
import { REGLES_D_UN_MONTANT_DE_SORTIE } from './sortieDImmobilisationVue'

// La règle de chaque parcours, prise au module que l'écran lit (FactureFormModal : PRIX_SIGNE ; TvaTab : MONTANT_SIGNE) ; le seuil du
// chiffre d'affaires n'est pas un `ChampNombre` : son analyseur à lui.
const REGLE_DU_PARCOURS: Readonly<Record<string, ReglesDeSaisie | 'seuil'>> = {
  'caisse/cabinet': REGLES_DU_MONTANT_DE_CAISSE,
  'caisse/ma-caisse-390': REGLES_DU_MONTANT_DE_CAISSE,
  encaissement: REGLES_D_UN_MONTANT_ENCAISSE,
  'facture/ligne': PRIX_SIGNE,
  'devis/ligne': REGLES_D_UNE_LIGNE_DE_DEVIS.prix,
  'identite/capital': REGLES_DU_CAPITAL,
  'sortie/prix': REGLES_D_UN_MONTANT_DE_SORTIE,
  'tva/tva-nette': MONTANT_SIGNE,
  'cotisations/part-de-regularisation': REGLES_DE_LA_PART,
  'seuil-du-chiffre-d-affaires': 'seuil',
}

// Ce que la règle de l'écran ferait partir de la saisie : le nombre lu, ou null si elle refuse.
function ceQuiPartirait(regle: ReglesDeSaisie | 'seuil', tape: string): number | null {
  if (regle === 'seuil') {
    const seuil = seuilDeLaSaisie(tape)
    return seuil !== null && refusDuSeuil('hausse', seuil) === null ? seuil : null
  }
  const lu = lireLaSaisie(tape, regle)
  return lu.etat === 'lu' ? lu.valeur : null
}

describe('le banc des saisies (outils/captures/saisies.mjs)', () => {
  it('joue les deux langues, le français et l’anglais du Chrome d’origine', () => {
    expect([...LANGUES]).toEqual(['fr-FR', 'en-US'])
    // Le témoin : sous l'anglais, un `<input type="number">` doit reproduire le défaut d'origine, sinon la passe ne prouve rien.
    expect(TEMOIN_DE_LA_LANGUE).toEqual({ 'fr-FR': 45.9, 'en-US': 4590 })
  })

  it('éprouve chaque champ demandé, une fois, sous un nom unique ; « Ma caisse » au téléphone', () => {
    const noms = PARCOURS.map((p) => p.nom)
    expect(new Set(noms).size).toBe(noms.length)
    expect([...noms].sort()).toEqual(Object.keys(REGLE_DU_PARCOURS).sort())
    expect(PARCOURS.find((p) => p.nom === 'caisse/ma-caisse-390')?.largeur).toBe(390)
    for (const p of PARCOURS) expect(p.cible, p.nom).toMatch(/^(rpc [a-z_]+|(insert|update) [a-z_]+)$/)
  })

  it('les saisies communes : la virgule, les milliers, le point, et des espaces mal groupés refusés', () => {
    expect(SAISIES.map((s) => s.tape)).toEqual(['45,90', '1 234,56', '45.90', '12 50'])
  })

  it('chaque nombre attendu est celui que la règle de l’écran lit, et chaque parcours a au moins un refus', () => {
    for (const p of PARCOURS) {
      const regle = REGLE_DU_PARCOURS[p.nom]
      const saisies = p.saisies ?? SAISIES
      expect(saisies.some((s) => s.part === null), p.nom).toBe(true)
      expect(saisies.some((s) => s.part !== null), p.nom).toBe(true)
      for (const s of saisies) expect(ceQuiPartirait(regle, s.tape), `${p.nom} « ${s.tape} »`).toBe(s.part)
    }
  })

  it('la part de régularisation se tape avec le signe moins ASCII et le « − » typographique', () => {
    const part = PARCOURS.find((p) => p.nom === 'cotisations/part-de-regularisation')
    const negatives = (part?.saisies ?? []).filter((s) => s.part !== null && s.part < 0).map((s) => s.tape)
    expect(negatives.some((t) => t.startsWith('-'))).toBe(true)
    expect(negatives.some((t) => t.startsWith('\u2212'))).toBe(true)
  })

  it('la quantité 1,5 et le taux 5,5 partent avec le prix d’une ligne de facture et de devis', () => {
    for (const nom of ['facture/ligne', 'devis/ligne']) {
      expect(PARCOURS.find((p) => p.nom === nom)?.avecAttendu, nom).toEqual({ quantite: 1.5, taux_tva: 5.5 })
    }
  })

  it('des formulaires pré-remplis, renvoyés sans toucher à leur nombre', () => {
    const noms = PREREMPLIS.map((p) => p.nom)
    expect(new Set(noms).size).toBe(noms.length)
    expect(noms.length).toBeGreaterThanOrEqual(4)
    // Un capital au plus grand que la colonne porte (d5) : le texte réaffiché doit se relire au centime près.
    expect(PREREMPLIS.find((p) => p.nom === 'prerempli/capital-d5')?.attendu).toBe(9999999999999.99)
  })
})
