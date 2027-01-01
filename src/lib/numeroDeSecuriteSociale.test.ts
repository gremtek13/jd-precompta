import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as leModule from './numeroDeSecuriteSociale'
import { nombreDeNumerosDeSecuriteSociale as nombre, porteUnNumeroDeSecuriteSociale as porte } from './numeroDeSecuriteSociale'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LE NUMÉRO DE SÉCURITÉ SOCIALE DANS UNE LECTURE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026). Des numéros FICTIFS : l'exemple
// que publie l'INSEE (1 21 12 77 131 232, clé 50), et des corps dont la commune est 999 (aucune commune ne porte ce code dans
// les départements choisis) ; leurs clés ont été calculées à part (97 moins le reste par 97, la Corse lue 19 et 18), jamais
// par le module. Puis les faux positifs : les numéros qui ressemblent (IBAN, RIB, SIRET, téléphone, ADELI, RPPS, FINESS, une
// facture, un montant), mesurés sur des suites tirées d'une graine fixe et sur les textes fictifs du dépôt.

const INSEE = '1211277131232'
const UN = (l: string) => nombre([l])

describe('les numéros reconnus, dans les quatre dispositions', () => {
  it('l’exemple de l’INSEE : d’un bloc, le corps puis la clé, groupé par espaces, points ou tirets, en cases', () => {
    for (const ligne of [
      '121127713123250', '1211277131232 50', '1211277131232 - 50', '1211277131232-50', '1211277131232   50',
      '1 21 12 77 131 232 50', '1 21 12 77 131 232 - 50', '1.21.12.77.131.232.50', '1-21-12-77-131-232-50', '1.21.12.77.131.232 50',
      '1 2 1 1 2 7 7 1 3 1 2 3 2 5 0', '1 2 1 1 2 7 7 1 3 1 2 3 2 50', '1 2 1 1 2 7 7 1 3 1 2 3 2 - 5 0',
    ]) expect(UN(ligne), ligne).toBe(1)
  })

  it('dans une ligne qui le nomme, ou qui continue après lui ; sous les espaces insécables et les tirets typographiques', () => {
    for (const ligne of [
      'N° SS : 1 21 12 77 131 232 50', 'Nº121127713123250', 'Immatriculation: 1211277131232 50', 'NIR 121127713123250.',
      'Assuré 1 21 12 77 131 232 50 né le 12/03/1921', '(121127713123250)', 'N° d’assuré : 1\u00a021\u00a012\u00a077\u00a0131\u00a0232\u00a050',
      '1 21 12 77 131 232 \u2013 50', '1\u202f21\u202f12\u202f77\u202f131\u202f232\u202f50',
    ]) expect(UN(ligne), ligne).toBe(1)
  })

  it('la Corse (2A lu 19, 2B lu 18), les numéros provisoires des Cpam (7, 8), les mois du cahier de la DSN, une clé 01', () => {
    for (const ligne of [
      '2 85 07 2A 999 456 22', '285072A99945622', '2 8 5 0 7 2 A 9 9 9 4 5 6 2 2', '1 80 11 2B 999 321 58',
      '7 85 07 75 999 123 48', '8 92 03 75 999 124 75',
      '1 60 20 99 999 101 88', '1 50 35 75 999 123 86', '2 65 65 75 999 124 71', '2 93 12 99 999 042 01',
    ]) expect(UN(ligne), ligne).toBe(1)
    // La Corse lue autrement (2A pour 20, ou les lettres laissées) ne donne pas la même clé : ces clés-là sont refusées.
    expect(UN('2 85 07 2A 999 456 23')).toBe(0)
    expect(UN('285072a99945622')).toBe(0)
  })

  it('un compte de numéros DISTINCTS : le même sous deux dispositions compte une fois, deux numéros deux fois', () => {
    expect(nombre(['Assuré : 1 21 12 77 131 232 50', 'Rappel : 121127713123250'])).toBe(1)
    expect(nombre(['1 21 12 77 131 232 50 et 1 92 03 75 999 123 38'])).toBe(2)
    expect(nombre(['1 21 12 77 131 232 50', '2 01 01 60 999 201 86', '7 85 07 75 999 123 48'])).toBe(3)
    expect(porte(['Facture', 'Total 23,00 €', '1 21 12 77 131 232 50'])).toBe(true)
    expect(porte(['Facture', 'Total 23,00 €'])).toBe(false)
    expect(nombre([])).toBe(0)
  })
})

describe('ce qui n’est pas un numéro de sécurité sociale', () => {
  it('une clé fausse, dans chaque disposition', () => {
    for (const ligne of ['121127713123251', '1211277131232 49', '1 21 12 77 131 232 51', '1 2 1 1 2 7 7 1 3 1 2 3 2 5 1', '1.21.12.77.131.232.00']) {
      expect(UN(ligne), ligne).toBe(0)
    }
  })

  it('une forme que le cahier de la DSN refuse, même sous une clé juste : le sexe, le mois, le département, la commune, le rang, les 9', () => {
    // Chaque corps porte sa clé juste (calculée à part) : seule la forme le refuse.
    for (const [corps, cle] of [
      ['3920375999123', '35'], ['4920375999123', '82'], ['5920375999123', '32'], ['9920375999123', '26'], ['0920375999123', '88'],
      ['1920075999123', '87'], ['1921375999123', '04'], ['1921975999123', '03'], ['1922175999123', '35'], ['1922975999123', '66'],
      ['1924375999123', '96'], ['1924975999123', '95'], ['1920300999123', '26'], ['1920375000123', '35'], ['1920375999000', '64'],
      ['1920375999999', '35'], ['1999999999999', '95'], ['2999999999999', '45'],
    ] as const) {
      expect(UN(`${corps}${cle}`), corps).toBe(0)
      expect(UN(`${corps} ${cle}`), corps).toBe(0)
    }
  })

  it('un IBAN, un RIB, un SIRET suivi de chiffres, un numéro de facture long, un montant', () => {
    for (const ligne of [
      'FR76 3000 6000 0112 3456 7890 189', 'FR7630006000011234567890189', 'IBAN : FR76 1211 2771 3123 2501 2345 678',
      'RIB : 30006 00001 12345678901 89', '30006000011234567890189',
      'SIRET 123 456 789 00012 12', '12345678900012 12', 'SIRET : 121 127 713 12325 0',
      'Facture n° 2026121127713123250', 'Facture FA-2026-121127713123250', 'Réf. 121127713123250-01', 'Commande 121127713123250/2',
      'Total 121127713123250,00 €', '1 21 12 77 131 232 50,00 €', '12.121127713123250', 'Montant 1 211 277 131 232,50',
    ]) expect(UN(ligne), ligne).toBe(0)
  })

  it('des téléphones collés, et les numéros ADELI, RPPS et FINESS d’un praticien', () => {
    for (const ligne of [
      '0612345678 0698765432', '06 12 34 56 78 06 98 76 54 32', '+33 1 21 12 77 13 12 32 50', 'Tél. 01 21 12 77 13 — 06 31 23 25 01',
      'ADELI 751234567', 'RPPS 10101234567', 'FINESS 750712184', 'RPPS 10101234567 12', 'ADELI 751234567 RPPS 10101234567',
      'N° AM 751234567 — RPPS 10003456789 50',
    ]) expect(UN(ligne), ligne).toBe(0)
  })

  it('un numéro collé à une lettre ou à un chiffre de plus ; des cases dans une suite plus longue ; des groupes mêlés', () => {
    for (const ligne of [
      'SS121127713123250', '1211277131232509', '0121127713123250', '121127713123250A',
      '9 1 2 1 1 2 7 7 1 3 1 2 3 2 5 0', '1 2 1 1 2 7 7 1 3 1 2 3 2 5 0 4',
      '1 21.12 77 131 232 50', '1 21 12 77 131232 50', '12 1 12 77 131 232 50',
    ]) expect(UN(ligne), ligne).toBe(0)
  })

  it('ce que le module ne voit pas, dit dans son en-tête : un numéro coupé sur deux lignes, ou sans sa clé', () => {
    expect(nombre(['1 21 12 77 131', '232 50'])).toBe(0)
    expect(UN(INSEE)).toBe(0)
    expect(UN('1 21 12 77 131 232')).toBe(0)
  })
})

describe('les faux positifs, mesurés', () => {
  // Une suite quelconque de quinze chiffres, tirée d'une graine fixe : la clé seule passe une fois sur cent (pour un corps donné,
  // une seule des cent valeurs de deux chiffres est la bonne) ; la forme du cahier de la DSN la divise encore par trois et demi.
  // Les bornes sont à quatre écarts types de la valeur attendue : un écart plus grand dit un module qui a changé.
  const N = 200_000
  const suivant = tirage(20261224)
  const suite = () => Array.from({ length: 15 }, () => String(entierTire(suivant, 10))).join('')
  const cleJuste = (s: string) => {
    let reste = 0
    for (const c of s.slice(0, 13)) reste = (reste * 10 + Number(c)) % 97
    return Number(s.slice(13)) === 97 - reste
  }
  const groupee = (s: string) => `${s[0]} ${s.slice(1, 3)} ${s.slice(3, 5)} ${s.slice(5, 7)} ${s.slice(7, 10)} ${s.slice(10, 13)} ${s.slice(13)}`
  const dans = (mesure: number, attendu: number) => {
    const ecart = 4 * Math.sqrt(attendu * (1 - attendu) / N)
    expect(mesure).toBeGreaterThan(attendu - ecart)
    expect(mesure).toBeLessThan(attendu + ecart)
  }

  it('la clé seule : 1 sur 100 ; la forme du cahier de la DSN : 3 sur 1 000 ; la forme stricte (1 ou 2, mois 01 à 12) : 2,4 sur 10 000', () => {
    let cle = 0
    let reconnues = 0
    let strictes = 0
    let groupeesReconnues = 0
    for (let i = 0; i < N; i++) {
      const s = suite()
      const juste = cleJuste(s)
      if (juste) cle++
      const vu = UN(s) === 1
      // Le module ne reconnaît jamais ce que la clé refuse.
      if (vu && !juste) throw new Error('un numéro à clé fausse reconnu')
      if (vu) {
        reconnues++
        const mois = Number(s.slice(3, 5))
        if ((s[0] === '1' || s[0] === '2') && mois >= 1 && mois <= 12) strictes++
      }
      // Groupée comme elle s'imprime, la même suite se juge de même : la disposition ne change rien à la forme.
      if ((UN(groupee(s)) === 1) !== vu) throw new Error('la disposition groupée ne se juge pas comme le bloc')
      if (vu) groupeesReconnues++
    }
    dans(cle / N, 1 / 100)
    // S (4 valeurs sur 10) × MM (76 sur 100) × DD (99 sur 100) × CCC et NNN (999 sur 1 000 chacun) × la clé (1 sur 100).
    dans(reconnues / N, 0.4 * 0.76 * 0.99 * 0.999 * 0.999 / 100)
    dans(strictes / N, 0.2 * 0.12 * 0.99 * 0.999 * 0.999 / 100)
    expect(groupeesReconnues).toBe(reconnues)
  })
})

describe('les textes fictifs du dépôt : aucun numéro', () => {
  // Les relevés et l'état des paiements de la démonstration, les factures électroniques, les messages de statut et les
  // déclarations d'e-reporting d'exemple, les référentiels : des milliers de lignes de montants, d'IBAN, de SIRET et de dates.
  const racine = new URL('../../', import.meta.url)
  const fichiers = (dossier: string, extension: RegExp): string[] => {
    const trouves: string[] = []
    const parcourir = (chemin: string) => {
      for (const e of readdirSync(new URL(chemin, racine), { withFileTypes: true })) {
        if (e.isDirectory()) parcourir(`${chemin}${e.name}/`)
        else if (extension.test(e.name)) trouves.push(`${chemin}${e.name}`)
      }
    }
    parcourir(dossier)
    return trouves
  }

  it('aucune ligne d’aucun fichier ne porte un numéro reconnu — et la lecture a lu (un plancher)', () => {
    const lus = [
      ...fichiers('outils/demonstration/fichiers/', /\.(csv|ofx)$/),
      ...fichiers('outils/facturation/', /\.xml$/),
      ...fichiers('docs/referentiel/', /\.txt$/),
    ]
    let lignes = 0
    const touches: string[] = []
    for (const f of lus) {
      const texte = readFileSync(new URL(f, racine), 'utf8').split(/\r?\n/)
      lignes += texte.length
      texte.forEach((l, i) => { if (UN(l) > 0) touches.push(`${f}:${i + 1}`) })
    }
    expect(touches).toEqual([])
    expect(lus.length).toBeGreaterThan(40)
    expect(lignes).toBeGreaterThan(5_000)
  })
})

describe('ce qui sort du module', () => {
  it('deux fonctions, un nombre et un booléen : jamais un numéro', () => {
    expect(Object.keys(leModule).sort()).toEqual(['nombreDeNumerosDeSecuriteSociale', 'porteUnNumeroDeSecuriteSociale'])
    expect(typeof nombre(['1 21 12 77 131 232 50'])).toBe('number')
    expect(typeof porte(['1 21 12 77 131 232 50'])).toBe('boolean')
  })

  it('un module pur : il n’importe rien, ne journalise rien, ne lit ni l’horloge ni le réseau', () => {
    const source = readFileSync(new URL('./numeroDeSecuriteSociale.ts', import.meta.url), 'utf8')
    const code = source.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n')
    expect(code).not.toMatch(/\bimport\b|\brequire\(|\bconsole\.|\bDate\b|\bfetch\(|\bDeno\b/)
  })
})

describe('Filet du 01/01/2027 — les bornes des mois, les cinq 9 et le séparateur du sixième groupe', () => {
  // Des numéros FICTIFS (commune 999 de Paris, ou 099, qu'aucune commune ne porte) ; la clé fabriquée ici, 97 moins le reste par
  // 97, jamais par le module, et confrontée à celle calculée à la main.
  const cle = (corps: string) => String(97 - Number(BigInt(corps) % 97n)).padStart(2, '0')
  const groupe = (corps: string) =>
    [corps.slice(0, 1), corps.slice(1, 3), corps.slice(3, 5), corps.slice(5, 7), corps.slice(7, 10), corps.slice(10, 13), cle(corps)].join(' ')

  it('les mois 30, 42, 50 et 51, bornes des plages du cahier de la DSN, sont reconnus', () => {
    const corps = { 30: '1853075999123', 42: '1854275999123', 50: '1855075999123', 51: '1855175999123' }
    expect(Object.values(corps).map(cle)).toEqual(['37', '35', '66', '82'])
    for (const c of Object.values(corps)) {
      expect(groupe(c)).toMatch(/^1 85 \d\d 75 999 123 \d\d$/)
      expect(UN(groupe(c)), groupe(c)).toBe(1)
      expect(UN(c + cle(c)), c).toBe(1)
    }
  })

  it('un corps qui finit par cinq 9 exactement (commune 099, rang 999) est reconnu ; six 9 ne le sont pas', () => {
    const corps = '1920375099999'
    expect(cle(corps)).toBe('69')
    expect(UN('1 92 03 75 099 999 69')).toBe(1)
    expect(UN('192037509999969')).toBe(1)
    expect(UN(groupe('1920375999999'))).toBe(0)
  })

  it('des groupes mêlés au sixième séparateur (un point, puis des espaces ; des points, puis une espace) ne sont pas un numéro', () => {
    expect(cle(INSEE)).toBe('50')
    expect(UN('1 21 12 77 131.232 50')).toBe(0)
    expect(UN('1.21.12.77.131 232.50')).toBe(0)
    // Le même numéro, un seul séparateur : reconnu (le cas témoin).
    expect(UN('1.21.12.77.131.232.50')).toBe(1)
  })
})
