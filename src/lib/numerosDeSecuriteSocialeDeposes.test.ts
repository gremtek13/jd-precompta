import { describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { porteUnNumeroDeSecuriteSociale } from './numeroDeSecuriteSociale'
import {
  BOUTON_CHERCHER_LES_NUMEROS, cibleDesNumerosDeSecuriteSociale, ciblesDesNumerosDeSecuriteSociale,
  DETAIL_DES_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES, LIBELLE_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES, nombreDeNumerosDeSecuriteSocialeDeposes,
  phraseDeLaRechercheDesNumeros, PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE, PRESENTATION_DE_LA_RECHERCHE_DES_NUMEROS,
  TITRE_DE_LA_CARTE_DES_NUMEROS, type RechercheDesNumerosDeSecuriteSociale,
} from './numerosDeSecuriteSocialeDeposes'

// LES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A), la limite des pièces déjà déposées). Des numéros FICTIFS :
// l'exemple de l'INSEE (1 21 12 77 131 232, clé 50) et des corps tirés d'une graine fixe, leurs clés calculées ici, à part.

const INSEE = '1 21 12 77 131 232 50'
const AUCUN = { pieces: 0, documents: 0 }

describe('ciblesDesNumerosDeSecuriteSociale', () => {
  it('retient la pièce et le document dont le texte porte un numéro à clé juste, et rien d’autre', () => {
    expect(ciblesDesNumerosDeSecuriteSociale([
      { piece_id: 'p-nir', document_id: null, texte: `FEUILLE FICTIVE\nN° : ${INSEE}\nTotal 25,00` },
      { piece_id: null, document_id: 'd-nir', texte: 'page 2\n121127713123250' },
      { piece_id: 'p-cle-fausse', document_id: null, texte: '1 21 12 77 131 232 51' },
      { piece_id: 'p-iban', document_id: null, texte: 'IBAN FR76 3000 6000 0112 3456 7890 189' },
      { piece_id: 'p-vide', document_id: null, texte: null },
      // Coupé sur deux lignes de la lecture : la règle du refus ne le voit pas, la recherche non plus.
      { piece_id: 'p-coupe', document_id: null, texte: '1 21 12 77\n131 232 50' },
    ])).toEqual({ pieces: ['p-nir'], documents: ['d-nir'] })
  })

  it('un texte reconnu deux fois se compte une fois', () => {
    expect(ciblesDesNumerosDeSecuriteSociale([
      { piece_id: 'p', document_id: null, texte: INSEE },
      { piece_id: 'p', document_id: null, texte: INSEE },
    ]).pieces).toEqual(['p'])
  })
})

describe('le tri de la base, un sur-ensemble du jugement', () => {
  // Le tri est une expression POSIX de PostgreSQL ; ses seules constructions (classes, répétitions bornées, groupe) se lisent de
  // même en JavaScript.
  const tri = new RegExp(PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE)

  function cle(corps: string): string {
    const chiffres = corps.slice(0, 5) + (corps.slice(5, 7) === '2A' ? '19' : corps.slice(5, 7) === '2B' ? '18' : corps.slice(5, 7)) + corps.slice(7)
    return String(97 - Number(BigInt(chiffres) % 97n)).padStart(2, '0')
  }

  function dispositions(corps: string, k: string): string[] {
    const groupes = [corps.slice(0, 1), corps.slice(1, 3), corps.slice(3, 5), corps.slice(5, 7), corps.slice(7, 10), corps.slice(10, 13), k]
    const cases = [...corps].join(' ')
    return [
      corps + k, `${corps} ${k}`, `${corps}   ${k}`, `${corps} - ${k}`, `${corps}-${k}`,
      groupes.join(' '), groupes.join('.'), groupes.join('-'), `${groupes.slice(0, 6).join(' ')} - ${k}`,
      groupes.join('\u00a0'), groupes.join('\u202f'), `${groupes.slice(0, 6).join(' ')} \u2013 ${k}`,
      `${cases} ${k[0]} ${k[1]}`, `${cases} ${k}`, `${cases} - ${k}`,
      `N° SS : ${groupes.join(' ')}`, `Nº${corps}${k}`, `(${corps}${k})`,
    ]
  }

  it('l’exemple de l’INSEE, chaque disposition : reconnue, et retenue par le tri', () => {
    for (const ligne of dispositions('1211277131232', '50')) {
      expect(porteUnNumeroDeSecuriteSociale([ligne]), ligne).toBe(true)
      expect(tri.test(`Avant\n${ligne}\nAprès`), ligne).toBe(true)
    }
  })

  it('des corps tirés (la Corse comprise) : tout ce que le jugement reconnaît, le tri le retient', () => {
    const suivant = tirage(20261224)
    const chiffres = (n: number) => Array.from({ length: n }, () => String(entierTire(suivant, 10))).join('')
    let reconnues = 0
    for (let i = 0; i < 3_000; i++) {
      const sexe = '1278'[entierTire(suivant, 4)]
      const mois = String(1 + entierTire(suivant, 12)).padStart(2, '0')
      const departement = ['75', '2A', '2B', '13', '99', '69'][entierTire(suivant, 6)]
      const corps = `${sexe}${chiffres(2)}${mois}${departement}${String(1 + entierTire(suivant, 999)).padStart(3, '0')}${String(1 + entierTire(suivant, 999)).padStart(3, '0')}`
      for (const ligne of dispositions(corps, cle(corps))) {
        if (!porteUnNumeroDeSecuriteSociale([ligne])) continue
        reconnues++
        expect(tri.test(ligne), ligne).toBe(true)
      }
    }
    // Un plancher : le jugement a bien reconnu (sinon l'épreuve ne prouverait rien).
    expect(reconnues).toBeGreaterThan(40_000)
  })

  it('le tri écarte ce qui ne peut pas être un numéro', () => {
    for (const texte of ['Facture n° 12\nTotal 25,00 €', '06 12 34 56 78', 'SIREN 123 456 789', 'Total 12 345,67 €']) {
      expect(tri.test(texte), texte).toBe(false)
    }
  })
})

describe('le point et la carte', () => {
  const trouves = (types: ('piece' | 'document')[]): RechercheDesNumerosDeSecuriteSociale => ({
    etat: 'trouves', dossierId: 'd', sansTexte: AUCUN,
    depots: types.map((type, i) => ({ type, id: `x${i}`, deposeLe: '2026-03-12T10:00:00Z' })),
  })

  it('ne compte que d’une recherche finie ; la cible suit les pièces', () => {
    expect(nombreDeNumerosDeSecuriteSocialeDeposes(null)).toBe(0)
    expect(nombreDeNumerosDeSecuriteSocialeDeposes({ etat: 'incomplete', dossierId: 'd', motif: 'coupée' })).toBe(0)
    expect(nombreDeNumerosDeSecuriteSocialeDeposes(trouves(['piece', 'document']))).toBe(2)
    expect(cibleDesNumerosDeSecuriteSociale(trouves(['document']))).toBe('documents')
    expect(cibleDesNumerosDeSecuriteSociale(trouves(['document', 'piece']))).toBe('pieces')
    expect(cibleDesNumerosDeSecuriteSociale(trouves([]))).toBe('pieces')
    expect(cibleDesNumerosDeSecuriteSociale(null)).toBe('pieces')
  })

  it('les phrases : rien de conclu sur une recherche incomplète, jamais un numéro', () => {
    expect(phraseDeLaRechercheDesNumeros({ etat: 'incomplete', dossierId: 'd', motif: 'coupée' })).toMatch(/rien ne se conclut/)
    expect(phraseDeLaRechercheDesNumeros(trouves([]))).toMatch(/^Aucune pièce/)
    expect(phraseDeLaRechercheDesNumeros(trouves(['piece']))).toMatch(/^Celui-ci/)
    expect(phraseDeLaRechercheDesNumeros(trouves(['piece', 'piece']))).toMatch(/^Ces 2/)
    for (const mots of [
      BOUTON_CHERCHER_LES_NUMEROS, DETAIL_DES_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES, LIBELLE_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES,
      PRESENTATION_DE_LA_RECHERCHE_DES_NUMEROS, TITRE_DE_LA_CARTE_DES_NUMEROS,
    ]) expect(mots).not.toMatch(/\d{2}/)
  })
})
