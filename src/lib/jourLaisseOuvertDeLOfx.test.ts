import { describe, expect, it } from 'vitest'
import { controleDeLOfx, ouvertureDeLOfx, type ControleVoisin, type OfxAControler } from './controleDeLOfxParLEnchainement'
import { joursSansReleve, joursSansReleveAvant, phraseDesJoursSansReleve, phraseDuJourLaisseOuvert } from './jourLaisseOuvertDeLOfx'
import { JOUR_LAISSE_OUVERT_DIT_PREVU } from './jourLaisseOuvertDrapeau'

// OFXJOUR-Q1 (B) : la règle d'import de l'OFX ne change pas (lib/controleDeLOfxParLEnchainement.ts) ; l'aperçu dit le jour
// laissé ouvert, puis les jours qu'aucun relevé contrôlé ne couvre. Les ouvertures viennent du vrai module, jamais recopiées.

// Janvier 2027, téléchargé le 31 au soir : le solde comptable du 31, la banque répondant le même jour.
const JANVIER: OfxAControler = {
  debut: '2027-01-01', fin: '2027-01-31', serveur: '2027-01-31', solde: { date: '2027-01-31', montant: 1_250 },
  operations: [{ date: '2027-01-10', montant: 300 }, { date: '2027-01-31', montant: -50 }],
}
const DECEMBRE: ControleVoisin = { source_fichier: 'decembre.ofx', coherent: true, periode_debut: '2026-12-01', periode_fin: '2026-12-31', solde_final: 1_000 }

// Février, téléchargé en mars : il commence le 1er, après le 31 laissé ouvert.
const FEVRIER: OfxAControler = {
  debut: '2027-02-01', fin: '2027-02-28', serveur: '2027-03-02', solde: { date: '2027-02-28', montant: 1_400 },
  operations: [{ date: '2027-02-12', montant: 200 }],
}
const JANVIER_CONTROLE: ControleVoisin = { source_fichier: 'janvier.ofx', coherent: true, periode_debut: '2027-01-01', periode_fin: '2027-01-30', solde_final: 1_300 }

describe('le jour laissé ouvert, au premier fichier', () => {
  it('le drapeau est levé depuis la réponse (B) du cabinet du 25/12/2026', () => {
    expect(JOUR_LAISSE_OUVERT_DIT_PREVU).toBe(true)
  })

  it('enchaîné au relevé de décembre, contrôlé jusqu’au 30 : le 31 reste ouvert, dit', () => {
    const ouverture = ouvertureDeLOfx(JANVIER, [DECEMBRE], 'janvier.ofx')
    expect(ouverture).toMatchObject({ etat: 'par_l_enchainement', jourNonClos: '2027-01-31' })
    const controle = controleDeLOfx(ouverture, JANVIER, null)?.controle ?? null
    expect(controle?.coherent).toBe(true)
    expect(phraseDuJourLaisseOuvert(ouverture, controle)).toBe('Le prochain fichier de ce compte doit commencer le 31/01/2027 : s’il '
      + 'commence plus tard, ce jour ne sera couvert par aucun relevé, et janvier 2027 ne comptera jamais comme couvert.')
  })

  it('rien ne se dit quand la banque a répondu après le solde (le jour est clos), ni sans contrôle, ni sur un relevé qui ne boucle pas', () => {
    const clos = { ...JANVIER, serveur: '2027-02-02' }
    const ouverture = ouvertureDeLOfx(clos, [DECEMBRE], 'janvier.ofx')
    expect(phraseDuJourLaisseOuvert(ouverture, controleDeLOfx(ouverture, clos, null)?.controle ?? null)).toBeNull()
    const ouvert = ouvertureDeLOfx(JANVIER, [DECEMBRE], 'janvier.ofx')
    expect(phraseDuJourLaisseOuvert(ouvert, null)).toBeNull()
    const faux = ouvertureDeLOfx(JANVIER, [{ ...DECEMBRE, solde_final: 900 }], 'janvier.ofx')
    expect(phraseDuJourLaisseOuvert(faux, controleDeLOfx(faux, JANVIER, null)?.controle ?? null)).toBeNull()
    expect(phraseDuJourLaisseOuvert(null, null)).toBeNull()
  })

  it('un solde d’ouverture saisi qui boucle : le jour reste ouvert de même', () => {
    const ouverture = ouvertureDeLOfx(JANVIER, [], 'janvier.ofx')
    expect(ouverture.etat).toBe('a_demander')
    const controle = controleDeLOfx(ouverture, JANVIER, { choix: 'saisi', texte: '1 000' })?.controle ?? null
    expect(phraseDuJourLaisseOuvert(ouverture, controle)).toMatch(/^Le prochain fichier de ce compte doit commencer le 31\/01\/2027 :/)
  })
})

describe('les jours sans relevé, au fichier suivant', () => {
  it('février commence le 1er, après le 31 laissé ouvert : le 31 n’est couvert par aucun relevé, dit avant le clic', () => {
    const ouverture = ouvertureDeLOfx(FEVRIER, [DECEMBRE, JANVIER_CONTROLE], 'fevrier.ofx')
    expect(ouverture.etat).toBe('a_demander')
    const jours = joursSansReleve(FEVRIER, ouverture, [DECEMBRE, JANVIER_CONTROLE], 'fevrier.ofx')
    expect(jours).toEqual({ debut: '2027-01-31', fin: '2027-01-31' })
    expect(phraseDesJoursSansReleve(jours!)).toBe('Le 31/01/2027 n’est couvert par aucun relevé contrôlé de ce compte : le relevé '
      + 'précédent s’arrête la veille, et ce fichier commence le lendemain. Retéléchargez le relevé à partir de ce jour (le '
      + '31/01/2027) : sinon, janvier 2027 ne comptera jamais comme couvert. L’import de ce fichier reste possible.')
  })

  it('plusieurs jours : du premier au dernier', () => {
    const tot = { ...JANVIER_CONTROLE, periode_fin: '2027-01-20' }
    const ouverture = ouvertureDeLOfx(FEVRIER, [tot], 'fevrier.ofx')
    const jours = joursSansReleve(FEVRIER, ouverture, [tot], 'fevrier.ofx')
    expect(jours).toEqual({ debut: '2027-01-21', fin: '2027-01-31' })
    expect(phraseDesJoursSansReleve(jours!)).toMatch(/^Du 21\/01\/2027 au 31\/01\/2027, aucun jour n’est couvert .* Retéléchargez le relevé à partir du 21\/01\/2027 : sinon, janvier 2027 ne comptera jamais comme couvert\. /)
    // Plusieurs mois : nommés, accordés ; au passage d'année aussi.
    expect(phraseDesJoursSansReleve({ debut: '2026-12-20', fin: '2027-01-04' }))
      .toMatch(/sinon, décembre 2026 et janvier 2027 ne compteront jamais comme couverts\. L’import/)
  })

  it('rien ne se dit : un fichier enchaîné, des relevés non lus, aucun relevé avant, un relevé qui ne boucle pas, le même fichier, un relevé qui couvre déjà', () => {
    const enchaine = ouvertureDeLOfx(FEVRIER, [{ ...JANVIER_CONTROLE, periode_fin: '2027-01-31' }], 'fevrier.ofx')
    expect(enchaine.etat).toBe('par_l_enchainement')
    expect(joursSansReleve(FEVRIER, enchaine, [{ ...JANVIER_CONTROLE, periode_fin: '2027-01-31' }], 'fevrier.ofx')).toBeNull()
    const demande = ouvertureDeLOfx(FEVRIER, [JANVIER_CONTROLE], 'fevrier.ofx')
    expect(joursSansReleve(FEVRIER, demande, null, 'fevrier.ofx')).toBeNull()
    expect(joursSansReleve(FEVRIER, demande, [], 'fevrier.ofx')).toBeNull()
    expect(joursSansReleve(FEVRIER, demande, [{ ...JANVIER_CONTROLE, coherent: false }], 'fevrier.ofx')).toBeNull()
    expect(joursSansReleve(FEVRIER, demande, [{ ...JANVIER_CONTROLE, source_fichier: 'fevrier.ofx' }], 'fevrier.ofx')).toBeNull()
    const csvQuiCouvre: ControleVoisin = { source_fichier: 'janvier.csv', coherent: true, periode_debut: '2027-01-25', periode_fin: '2027-02-03', solde_final: 1 }
    expect(joursSansReleve(FEVRIER, demande, [JANVIER_CONTROLE, csvQuiCouvre], 'fevrier.ofx')).toBeNull()
    expect(joursSansReleve(FEVRIER, null, [JANVIER_CONTROLE], 'fevrier.ofx')).toBeNull()
  })

  it('les phrases vouvoient le cabinet', () => {
    const phrases = [
      phraseDesJoursSansReleve({ debut: '2027-01-31', fin: '2027-01-31' }), phraseDesJoursSansReleve({ debut: '2027-01-21', fin: '2027-01-31' }),
    ]
    for (const p of phrases) expect(p).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })
})

// LE FICHIER SUIVANT EN CSV OU EN PDF (vague du 26/12/2026) : les jours sans relevé se jugent sur le premier jour que le fichier couvre,
// quel qu'en soit le format — l'attention ne valait que pour un OFX.
describe('les jours sans relevé avant un fichier de tout format', () => {
  it('un fichier qui commence le 1er février, après le 31 laissé ouvert : le 31', () => {
    expect(joursSansReleveAvant('2027-02-01', [DECEMBRE, JANVIER_CONTROLE], 'fevrier.csv')).toEqual({ debut: '2027-01-31', fin: '2027-01-31' })
  })
  it('rien : premier jour inconnu, relevés non lus, enchaîné, le même fichier, déjà couvert', () => {
    expect(joursSansReleveAvant(null, [JANVIER_CONTROLE], 'fevrier.csv')).toBeNull()
    expect(joursSansReleveAvant('2027-02-01', null, 'fevrier.csv')).toBeNull()
    expect(joursSansReleveAvant('2027-01-31', [JANVIER_CONTROLE], 'fevrier.csv')).toBeNull()
    expect(joursSansReleveAvant('2027-02-01', [{ ...JANVIER_CONTROLE, source_fichier: 'fevrier.csv' }], 'fevrier.csv')).toBeNull()
    const csvQuiCouvre: ControleVoisin = { source_fichier: 'janvier.csv', coherent: true, periode_debut: '2027-01-25', periode_fin: '2027-02-03', solde_final: 1 }
    expect(joursSansReleveAvant('2027-02-01', [JANVIER_CONTROLE, csvQuiCouvre], 'fevrier.csv')).toBeNull()
  })
})
