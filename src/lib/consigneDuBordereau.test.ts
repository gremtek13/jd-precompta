import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  importsDesLecturesDExistence, LIGNE_DU_BORDEREAU_DANS_MES_PIECES, LIGNE_DU_BORDEREAU_SANS_MA_BANQUE, ligneDuBordereau,
  moduleDuFactureOuvert, PREMIERE_PHRASE_DU_BORDEREAU, renvoiAMaBanque,
} from './consigneDuBordereau'
import { MODULES_OPTIONNELS } from './modulesDuCabinet'
import { motsDuCabinet } from './espaceVentes'
import { CONSIGNE_DU_BORDEREAU_AU_CLIENT } from './refusDesBordereaux'
import { CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT } from './refusDesNumerosDeSecuriteSociale'

// Le drapeau du refus d'un numéro de sécurité sociale (PATIENT-DOC-Q1 (A)) joué dans ses deux états par un accesseur, baissé par
// défaut : tous les tests d'avant le jouent ainsi.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./numerosDeSecuriteSocialeDrapeau', () => ({ get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return drapeau.leve } }))
afterEach(() => { drapeau.leve = false })

// LA LIGNE DU BORDEREAU DANS « MES PIÈCES » (BOR6TQ1-Q1 (A)) : sur les seuls dossiers de santé, par la règle de la section de
// l'assurance maladie ; muette tant que rien ne la décide ; aux mots du client. Données FICTIVES.

describe('la ligne du bordereau dans « Mes pièces »', () => {
  it('reprend la consigne de BOR6T-Q1, aux mots du client', () => {
    expect(LIGNE_DU_BORDEREAU_DANS_MES_PIECES).toBe('Un bordereau de télétransmission ne se dépose pas ici : il porte les noms '
      + 'de tes patients. Un bordereau ne se photographie pas : il s’enregistre en PDF depuis ton logiciel de télétransmission, '
      + 'puis s’importe dans « Ma banque », section « Facturé à l’assurance maladie ».')
    expect(LIGNE_DU_BORDEREAU_DANS_MES_PIECES).toContain(CONSIGNE_DU_BORDEREAU_AU_CLIENT.slice(1))
    expect(motsDuCabinet(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)).toEqual([])
  })

  it('dite sur un code NAF de santé ou de la liste fermée, sans attendre les imports', () => {
    for (const code of ['86.90D', '8621Z', '47.73Z', '49.32Z']) {
      expect(ligneDuBordereau(code, 'inconnu', true), code).toBe(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)
    }
  })

  it('dite hors de la santé dès qu’un import est lu, d’un côté ou de l’autre', () => {
    expect(ligneDuBordereau('62.01Z', importsDesLecturesDExistence(true, false), true)).toBe(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)
    expect(ligneDuBordereau(null, importsDesLecturesDExistence(false, true), true)).toBe(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)
  })

  it('muette hors de la santé sans import lu, et tant que le code n’est pas lu', () => {
    expect(ligneDuBordereau('62.01Z', importsDesLecturesDExistence(false, false), true)).toBeNull()
    expect(ligneDuBordereau(null, 'inconnu', true)).toBeNull()
    expect(ligneDuBordereau('pas un code', 'inconnu', true)).toBeNull()
    expect(ligneDuBordereau(undefined, 'inconnu', true)).toBeNull()
    // Une lecture vide ne dit jamais « aucun » : seule une ligne lue change la règle.
    expect(importsDesLecturesDExistence(false, false)).toBe('inconnu')
    expect(importsDesLecturesDExistence(null, null)).toBe('inconnu')
  })

  // BOR6TQ1Q1-Q1 (B) : la première phrase partout ; le renvoi à « Ma banque » seulement à qui y voit la section du facturé.
  describe('le renvoi à « Ma banque » (BOR6TQ1Q1-Q1 (B))', () => {
    it('sans renvoi : la première phrase, puis le seul PDF du logiciel, aux mots du client', () => {
      expect(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE).toBe('Un bordereau de télétransmission ne se dépose pas ici : il porte les noms '
        + 'de tes patients. Ne le dépose pas ici : remets-le à ton cabinet de la main à la main, ou demande-lui d’ouvrir « Ma banque ».')
      expect(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE).not.toContain('Facturé à')
      expect(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE.startsWith(PREMIERE_PHRASE_DU_BORDEREAU)).toBe(true)
      expect(LIGNE_DU_BORDEREAU_DANS_MES_PIECES.startsWith(PREMIERE_PHRASE_DU_BORDEREAU)).toBe(true)
      expect(motsDuCabinet(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)).toEqual([])
      expect(ligneDuBordereau('86.90D', 'inconnu', false)).toBe(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)
      // Hors de la santé, rien, renvoi ou pas.
      expect(ligneDuBordereau('62.01Z', 'inconnu', false)).toBeNull()
    })

    it('le module ouvert ET la case « Banque » relue : le renvoi ; l’un des deux manque, ou la case est illisible : non', () => {
      expect(renvoiAMaBanque(true, true)).toBe(true)
      expect(renvoiAMaBanque(false, true)).toBe(false)
      expect(renvoiAMaBanque(true, false)).toBe(false)
      expect(renvoiAMaBanque(true, null)).toBe(false)
    })

    it('le module est celui de la section du facturé, jugé comme « Ma banque »', () => {
      expect(moduleDuFactureOuvert(MODULES_OPTIONNELS)).toBe(true)
      expect(moduleDuFactureOuvert(MODULES_OPTIONNELS.filter((m) => m !== 'assurance_maladie'))).toBe(false)
      expect(moduleDuFactureOuvert([])).toBe(false)
    })
  })
})

describe('la consigne du numéro de sécurité sociale (PATIENT-DOC-Q1 (A)), derrière son drapeau', () => {
  it('baissé : la ligne d’hier, au caractère près, avec ou sans renvoi', () => {
    expect(ligneDuBordereau('86.90D', 'inconnu', true)).toBe(LIGNE_DU_BORDEREAU_DANS_MES_PIECES)
    expect(ligneDuBordereau('86.90D', 'inconnu', false)).toBe(LIGNE_DU_BORDEREAU_SANS_MA_BANQUE)
  })

  it('levé : la consigne nomme ce qui ne se dépose pas, après le bordereau, sous la même règle de la section', () => {
    drapeau.leve = true
    expect(ligneDuBordereau('86.90D', 'inconnu', true)).toBe(`${LIGNE_DU_BORDEREAU_DANS_MES_PIECES} ${CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT}`)
    expect(ligneDuBordereau('86.90D', 'inconnu', false)).toBe(`${LIGNE_DU_BORDEREAU_SANS_MA_BANQUE} ${CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT}`)
    expect(CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT).toMatch(/feuille de soins, une ordonnance, un décompte de mutuelle/)
    expect(motsDuCabinet(CONSIGNE_DES_NUMEROS_DE_SECURITE_SOCIALE_AU_CLIENT)).toEqual([])
    // Hors de la santé, ou tant que rien ne la décide : rien, levé ou non.
    expect(ligneDuBordereau('62.01Z', importsDesLecturesDExistence(false, false), true)).toBeNull()
    expect(ligneDuBordereau(undefined, 'inconnu', true)).toBeNull()
  })
})
