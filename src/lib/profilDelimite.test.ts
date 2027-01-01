import { beforeAll, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { ANNEE_DU_FEC_FICTIF, composerLeFecFictif, type FecFictif } from '../test/fecFictif'
import { exerciceCivil, moisDeLExercice, nomDuFichierDeLaPeriode, restreindreALaPeriode, jugerLaPeriode } from './exportParPeriode'
import {
  colonne, dateDansLeFormat, mettreEnFormeDelimite, montantDansLeFormat, nomDeLArchiveDelimitee, nomDuFichierDelimite,
  nomDuJustificatifDelimite, PREREGLAGES_DELIMITE, PROFIL_DELIMITE_OFFERT, refusDesReglages, REGLAGES_DELIMITE_A_CHOISIR,
  type ExportDelimite, type ReglagesDelimite, type SeparateurDelimite,
} from './profilDelimite'
import { mettreEnFormePourAcd, REGLAGES_PROPOSES_ACD } from './profilsDExport'

// LE PROFIL « TEXTE DÉLIMITÉ PARAMÉTRABLE » (EXP5). Ce que ces cas gardent : aucun réglage par défaut (chaque nul se dit) ; chaque
// réglage écrit ce qu'il dit ; les refus — colonnes obligatoires, montants contradictoires, séparateur dans un texte sans
// guillemets, caractère hors de Windows-1252, journal à saisir, compte trop long — avant tout fichier ; un fichier relu par un
// petit lecteur qui ne sait rien du module retrouve débit = crédit et autant de lignes que le FEC fictif, et l'exercice entier
// autant de lignes que le profil ACD ; une période, les lignes de la tranche d'ACD.

const JOURNAUX = { AC: 'HA', VE: 'VT', BQ: 'BQ1', OD: 'OD', AN: 'AN' }
const COLONNES_DE_BASE = [
  colonne('journal_code'), colonne('numero_ecriture'), colonne('date'), colonne('compte'), colonne('libelle'), colonne('debit'), colonne('credit'),
]
const regles = (o: Partial<ReglagesDelimite> = {}): ReglagesDelimite => ({
  separateur: 'point_virgule', encodage: 'utf8', finDeLigne: 'crlf', entete: true, formatDeDate: 'jj/mm/aaaa',
  separateurDecimal: 'virgule', montants: 'debit_credit', guillemets: 'si_necessaire', longueurDesComptes: 8, journaux: JOURNAUX,
  colonnes: COLONNES_DE_BASE, sansANouveaux: false, ...o,
})
function reussi(e: ExportDelimite): Extract<ExportDelimite, { ok: true }> {
  if (!e.ok) throw new Error(e.refus.join(' '))
  return e
}
function refuse(e: ExportDelimite): string[] {
  if (e.ok) throw new Error('le fichier devait se refuser')
  return e.refus
}

// Un petit lecteur de texte délimité, écrit ici sans rien du module : la RFC 4180 (guillemets doublés), le séparateur et la fin de
// ligne donnés. Il rend les lignes en champs.
function lire(texte: string, sep: string, fin: string): string[][] {
  const lignes: string[][] = []
  let champs: string[] = []
  let champ = ''
  let dedans = false
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]
    if (dedans) {
      if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++ } else if (c === '"') dedans = false
      else champ += c
      continue
    }
    if (c === '"' && champ === '') { dedans = true; continue }
    if (c === sep) { champs.push(champ); champ = ''; continue }
    if (texte.startsWith(fin, i)) { champs.push(champ); lignes.push(champs); champs = []; champ = ''; i += fin.length - 1; continue }
    champ += c
  }
  if (champ !== '' || champs.length > 0) { champs.push(champ); lignes.push(champs) }
  return lignes
}
const centimes = (t: string, decimal: ',' | '.') => {
  const m = new RegExp(`^(-?)(\\d+)\\${decimal}(\\d{2})$`).exec(t)
  if (!m) throw new Error(`montant illisible : ${t}`)
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3]))
}

let fictif: FecFictif
beforeAll(() => { fictif = composerLeFecFictif({ sansReglement: 'vides' }) })
const lignesDuFec = (fec: string) => fec.split('\r\n').slice(1).filter((l) => l !== '')

describe('le drapeau', () => {
  it('est levé : rien en base, un fichier qu’on télécharge', () => {
    expect(PROFIL_DELIMITE_OFFERT).toBe(true)
  })
})

describe('aucun réglage par défaut', () => {
  it('tout à choisir : chaque réglage se nomme, et rien ne part', () => {
    const refus = refusDesReglages(REGLAGES_DELIMITE_A_CHOISIR)
    expect(refus).toEqual([
      'Le séparateur des colonnes : à choisir.', 'L’encodage : à choisir.', 'La fin de ligne : à choisir.',
      'La ligne d’en-tête (oui ou non) : à choisir.', 'Le format des dates : à choisir.', 'Le séparateur décimal : à choisir.',
      'La forme des montants : à choisir.', 'Les guillemets : à choisir.', 'La longueur des comptes dans le logiciel : à saisir.',
      'Aucune colonne n’est choisie : à choisir, dans l’ordre que l’import attend.',
    ])
    expect(mettreEnFormeDelimite(fictif.vingtDeux, REGLAGES_DELIMITE_A_CHOISIR, null, null).ok).toBe(false)
  })

  it('les colonnes : la date, le compte et un montant complet ; une colonne de montant d’une autre forme ; un doublon', () => {
    expect(refusDesReglages(regles({ colonnes: [colonne('libelle')] }))).toEqual(expect.arrayContaining([
      expect.stringMatching(/« Date de l’écriture » manque/), expect.stringMatching(/« Numéro de compte » manque/),
      expect.stringMatching(/« Débit » manque à la forme choisie/), expect.stringMatching(/« Crédit » manque à la forme choisie/),
    ]))
    expect(refusDesReglages(regles({ montants: 'signe', colonnes: [...COLONNES_DE_BASE, colonne('montant')] }))).toEqual([
      'La colonne « Débit » contredit la forme choisie des montants (Un montant signé (le débit positif, le crédit négatif)) : retirez-la.',
      'La colonne « Crédit » contredit la forme choisie des montants (Un montant signé (le débit positif, le crédit négatif)) : retirez-la.',
    ])
    expect(refusDesReglages(regles({ montants: 'montant_sens', colonnes: [colonne('date'), colonne('compte'), colonne('montant')] })))
      .toEqual([expect.stringMatching(/« Sens \(D ou C\) » manque/)])
    expect(refusDesReglages(regles({ colonnes: [...COLONNES_DE_BASE, colonne('date')] }))).toEqual(['La colonne « Date de l’écriture » est choisie deux fois.'])
    // Deux colonnes vides se tiennent : un import en attend parfois plusieurs.
    expect(refusDesReglages(regles({ colonnes: [...COLONNES_DE_BASE, colonne('vide', 'A'), colonne('vide', 'B')] }))).toEqual([])
  })

  it('la virgule ne sépare pas à la fois les colonnes et les décimales ; la longueur va de 6 à 12 ; un titre vide se dit', () => {
    expect(refusDesReglages(regles({ separateur: 'virgule' }))).toEqual([expect.stringMatching(/La virgule ne peut pas séparer à la fois/)])
    expect(refusDesReglages(regles({ separateur: 'virgule', separateurDecimal: 'point' }))).toEqual([])
    expect(refusDesReglages(regles({ longueurDesComptes: 13 }))).toEqual(['La longueur des comptes va de 6 à 12 caractères.'])
    expect(refusDesReglages(regles({ longueurDesComptes: Number.NaN }))).toEqual(['La longueur des comptes va de 6 à 12 caractères.'])
    expect(refusDesReglages(regles({ colonnes: [...COLONNES_DE_BASE, colonne('libelle', ' ')].filter((_, i) => i !== 4) })))
      .toEqual([expect.stringMatching(/n’a pas de titre dans la ligne d’en-tête/)])
  })

  it('un journal sans code se dit à saisir, jamais le nôtre par défaut ; un code fait d’autre chose que lettres et chiffres se refuse', () => {
    expect(refuse(mettreEnFormeDelimite(fictif.vingtDeux, regles({ journaux: { ...JOURNAUX, AC: '' } }), null, null)))
      .toEqual([expect.stringMatching(/^Le code du journal AC \(.+\) dans le logiciel : à saisir\.$/)])
    expect(refuse(mettreEnFormeDelimite(fictif.vingtDeux, regles({ journaux: { ...JOURNAUX, BQ: 'B Q' } }), null, null)))
      .toEqual([expect.stringMatching(/journal BQ .* 1 à 20 lettres ou chiffres/)])
  })
})

describe('chaque réglage écrit ce qu’il dit', () => {
  it('le séparateur, la fin de ligne et la ligne d’en-tête', () => {
    const cas: [SeparateurDelimite, string][] = [['point_virgule', ';'], ['virgule', ','], ['tabulation', '\t'], ['barre', '|']]
    for (const [separateur, c] of cas) {
      const e = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ separateur, separateurDecimal: 'point', finDeLigne: 'lf' }), null, null))
      const premiere = e.texte.split('\n')[0]
      expect(premiere).toBe(['JournalCode', 'EcritureNum', 'EcritureDate', 'CompteNum', 'EcritureLib', 'Debit', 'Credit'].join(c))
      expect(e.texte.includes('\r')).toBe(false)
    }
    const crlf = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles(), null, null))
    expect(crlf.texte.endsWith('\r\n')).toBe(true)
    expect(crlf.texte.split('\r\n')).toHaveLength(crlf.lignes + 2)
    const sansEntete = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ entete: false }), null, null))
    expect(sansEntete.texte.split('\r\n')).toHaveLength(sansEntete.lignes + 1)
    expect(sansEntete.apercu.titres).toBeNull()
  })

  it('l’encodage : UTF-8 sans BOM, avec BOM, Windows-1252 ; un caractère hors de Windows-1252 se refuse, nommé, en Windows-1252 seulement', () => {
    const fec = fictif.vingtDeux
    const utf8 = reussi(mettreEnFormeDelimite(fec, regles(), null, null))
    expect(Array.from(utf8.octets.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder('utf-8').decode(utf8.octets)).toBe(utf8.texte)
    const bom = reussi(mettreEnFormeDelimite(fec, regles({ encodage: 'utf8_bom' }), null, null))
    expect(Array.from(bom.octets.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder('utf-8', { ignoreBOM: false }).decode(bom.octets)).toBe(bom.texte)
    const ansi = reussi(mettreEnFormeDelimite(fec, regles({ encodage: 'windows-1252' }), null, null))
    expect(new TextDecoder('windows-1252').decode(ansi.octets)).toBe(ansi.texte)
    // Un « ă » dans un libellé : refusé en Windows-1252, nommé par son écriture et sa colonne ; écrit tel quel en UTF-8.
    const lignes = fec.split('\r\n')
    const champs = lignes[1].split('\t')
    champs[10] = `${champs[10]} ă`
    lignes[1] = champs.join('\t')
    const avec = lignes.join('\r\n')
    expect(refuse(mettreEnFormeDelimite(avec, regles({ encodage: 'windows-1252' }), null, null)))
      .toEqual([expect.stringMatching(new RegExp(`^Écriture ${champs[2]}, colonne « EcritureLib » : le caractère « ă » \\(U\\+0103\\) n’existe pas en Windows-1252`))])
    expect(reussi(mettreEnFormeDelimite(avec, regles(), null, null)).texte).toContain(' ă')
  })

  it('les formats de date et le séparateur décimal', () => {
    expect(['jj/mm/aaaa', 'aaaammjj', 'aaaa-mm-jj', 'jjmmaa'].map((f) => dateDansLeFormat('20250307', f as never)))
      .toEqual(['07/03/2025', '20250307', '2025-03-07', '070325'])
    expect(dateDansLeFormat('', 'jjmmaa')).toBe('')
    expect(dateDansLeFormat('2025-03-07', 'jjmmaa')).toBeNull()
    expect([montantDansLeFormat(123456, 'virgule'), montantDansLeFormat(-5, 'point'), montantDansLeFormat(0, 'virgule')])
      .toEqual(['1234,56', '-0.05', '0,00'])
    const e = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ formatDeDate: 'aaaa-mm-jj', separateurDecimal: 'point', entete: false }), null, null))
    const premiere = lire(e.texte, ';', '\r\n')[0]
    expect(premiere[2]).toMatch(new RegExp(`^${ANNEE_DU_FEC_FICTIF}-\\d{2}-\\d{2}$`))
    expect(premiere[5]).toMatch(/^\d+\.\d{2}$/)
  })

  it('les trois formes des montants disent la même chose', () => {
    const base = [colonne('date'), colonne('compte'), colonne('numero_ecriture')]
    const deux = lire(reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ entete: false, colonnes: [...base, colonne('debit'), colonne('credit')] }), null, null)).texte, ';', '\r\n')
    const sens = lire(reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ entete: false, montants: 'montant_sens', colonnes: [...base, colonne('montant'), colonne('sens')] }), null, null)).texte, ';', '\r\n')
    const signe = lire(reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ entete: false, montants: 'signe', colonnes: [...base, colonne('montant')] }), null, null)).texte, ';', '\r\n')
    expect(sens).toHaveLength(deux.length)
    expect(signe).toHaveLength(deux.length)
    deux.forEach((l, i) => {
      const net = centimes(l[3], ',') - centimes(l[4], ',')
      expect(centimes(signe[i][3], ',')).toBe(net)
      expect(sens[i][4]).toBe(net >= 0 ? 'D' : 'C')
      expect(centimes(sens[i][3], ',')).toBe(Math.abs(net))
    })
  })

  it('les guillemets : toujours autour des textes, si nécessaire, et « jamais » refuse un texte qui porte le séparateur', () => {
    const lignes = fictif.vingtDeux.split('\r\n')
    const champs = lignes[1].split('\t')
    champs[10] = 'Achat; dit "urgent"'
    lignes[1] = champs.join('\t')
    const avec = lignes.join('\r\n')
    const toujours = reussi(mettreEnFormeDelimite(avec, regles({ guillemets: 'toujours', entete: false }), null, null))
    const premiere = toujours.texte.split('\r\n')[0].split(';')
    expect(premiere[0]).toMatch(/^"[A-Z0-9]+"$/)
    expect(premiere[1]).toMatch(/^\d+$/) // un nombre, une date, un montant ne s'entourent pas
    expect(toujours.texte.split('\r\n')[0]).toContain('"Achat; dit ""urgent"""')
    const siNecessaire = reussi(mettreEnFormeDelimite(avec, regles({ entete: false }), null, null))
    expect(siNecessaire.texte.split('\r\n')[0]).toContain(';"Achat; dit ""urgent""";')
    expect(siNecessaire.texte.split('\r\n')[1].split(';')[0]).not.toContain('"')
    expect(lire(siNecessaire.texte, ';', '\r\n')[0][4]).toBe('Achat; dit "urgent"')
    expect(refuse(mettreEnFormeDelimite(avec, regles({ guillemets: 'jamais' }), null, null)))
      .toEqual([expect.stringMatching(/colonne « EcritureLib » : le texte « Achat; dit "urgent" » porte le séparateur des colonnes/)])
  })

  it('la longueur des comptes : complétés de zéros comme ACD, un compte trop long refusé, jamais tronqué', () => {
    const e = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ longueurDesComptes: 10 }), null, null))
    expect(e.comptes.every((c) => c.eux.length === 10 && c.eux.startsWith(c.nous))).toBe(true)
    expect(reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ longueurDesComptes: 6 }), null, null)).comptes.every((c) => c.eux === c.nous)).toBe(true)
    const long = fictif.vingtDeux.replace(/\t512000\t/, '\t5120000001\t')
    expect(refuse(mettreEnFormeDelimite(long, regles({ longueurDesComptes: 8 }), null, null)))
      .toEqual([expect.stringMatching(/le compte 5120000001 a 10 caractères, plus que la longueur choisie \(8\) — il ne se tronque pas/)])
  })

  it('les champs du BNC : seulement d’un FEC à vingt-deux colonnes', () => {
    const avecBnc = regles({ colonnes: [...COLONNES_DE_BASE, colonne('nature_operation'), colonne('mode_reglement')] })
    expect(reussi(mettreEnFormeDelimite(fictif.vingtDeux, avecBnc, null, null)).apercu.titres).toContain('NatOp')
    expect(refuse(mettreEnFormeDelimite(fictif.dixHuit, avecBnc, null, null)))
      .toEqual(expect.arrayContaining([expect.stringMatching(/« Nature de l’opération \(BNC\) » n’existe que dans le FEC à vingt-deux colonnes/)]))
  })

  it('la colonne « Justificatif » : vide tant que l’archive n’est pas composée, puis le nom de chaque fichier joint', () => {
    const avec = regles({ entete: false, colonnes: [...COLONNES_DE_BASE, colonne('piece_ref'), colonne('justificatif')] })
    const sans = lire(reussi(mettreEnFormeDelimite(fictif.vingtDeux, avec, null, null)).texte, ';', '\r\n')
    expect(sans.every((l) => l[8] === '')).toBe(true)
    const reference = sans.map((l) => l[7]).find((r) => /^\d{8}-[0-9a-f]{8}$/.test(r))!
    const noms = new Map([[reference, nomDuJustificatifDelimite(reference, 'pdf')!]])
    const nommes = lire(reussi(mettreEnFormeDelimite(fictif.vingtDeux, avec, null, noms)).texte, ';', '\r\n')
    expect(nommes.filter((l) => l[7] === reference).every((l) => l[8] === `${reference}.pdf`)).toBe(true)
    expect(nommes.filter((l) => l[7] !== reference).every((l) => l[8] === '')).toBe(true)
    expect(nomDuJustificatifDelimite('Facture Dupont', 'pdf')).toBeNull()
  })
})

describe('le fichier relu', () => {
  it('un lecteur qui ne sait rien du module retrouve débit = crédit, et autant de lignes que le FEC fictif et que le profil ACD', () => {
    for (const fec of [fictif.vingtDeux, fictif.dixHuit]) {
      const e = reussi(mettreEnFormeDelimite(fec, regles({ separateur: 'tabulation', guillemets: 'toujours' }), null, null))
      const lignes = lire(e.texte, '\t', '\r\n')
      expect(lignes[0]).toEqual(['JournalCode', 'EcritureNum', 'EcritureDate', 'CompteNum', 'EcritureLib', 'Debit', 'Credit'])
      const corps = lignes.slice(1)
      expect(corps).toHaveLength(lignesDuFec(fec).length)
      const acd = mettreEnFormePourAcd(fec, REGLAGES_PROPOSES_ACD)
      if (!acd.ok) throw new Error(acd.refus.join(' '))
      expect(e.lignes).toBe(acd.lignes)
      expect(e.ecritures).toBe(acd.ecritures)
      const debit = corps.reduce((s, l) => s + centimes(l[5], ','), 0)
      const credit = corps.reduce((s, l) => s + centimes(l[6], ','), 0)
      expect(debit).toBe(credit)
      expect(debit).toBe(e.debit)
      // Le numéro continu est celui d'ACD, ligne pour ligne.
      const numerosAcd = acd.texte.replace(/\r\n$/, '').split('\r\n').slice(1).map((l) => l.split('\t')[2])
      expect(corps.map((l) => l[1])).toEqual(numerosAcd)
    }
  })

  it('sans les à-nouveaux : autant de lignes de moins que le journal AN en porte', () => {
    const tout = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles(), null, null))
    const sansAN = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ sansANouveaux: true }), null, null))
    const an = lignesDuFec(fictif.vingtDeux).filter((l) => l.startsWith('AN\t')).length
    expect(an).toBeGreaterThan(0)
    expect(sansAN.lignes).toBe(tout.lignes - an)
  })

  it('une période : les lignes de la tranche d’ACD, les mêmes numéros ; une période vide se dit', () => {
    const fictifExercice = exerciceCivil(ANNEE_DU_FEC_FICTIF)
    const acd = mettreEnFormePourAcd(fictif.vingtDeux, REGLAGES_PROPOSES_ACD)
    if (!acd.ok) throw new Error(acd.refus.join(' '))
    let total = 0
    for (const m of moisDeLExercice(fictifExercice)) {
      const tranche = restreindreALaPeriode(fictif.vingtDeux, acd, false, m)
      const e = mettreEnFormeDelimite(fictif.vingtDeux, regles({ entete: false }), m, null)
      if (!tranche.ok) { expect(e.ok).toBe(false); continue }
      const ok = reussi(e)
      expect(ok.lignes).toBe(tranche.lignes)
      expect([...ok.numeros]).toEqual([...tranche.numeros])
      expect(ok.debit).toBe(tranche.debit)
      total += ok.lignes
    }
    expect(total).toBe(acd.lignes)
    const p = jugerLaPeriode({ sorte: 'mois', mois: `${ANNEE_DU_FEC_FICTIF}-03` }, fictifExercice)
    if (!p.ok) throw new Error(p.refus)
    expect(nomDuFichierDelimite(nomDuFichierDeLaPeriode('123456789FEC20251231.txt', p), 'point_virgule'))
      .toBe('123456789ECRITURES20251231_20250301-20250331.csv')
  })
})

describe('les préréglages', () => {
  it('chacun cite sa source et laisse à choisir ce qu’elle ne dit pas ; complété, il produit un fichier', () => {
    expect(PREREGLAGES_DELIMITE.map((p) => p.id)).toEqual(['myunisoft', 'tiime'])
    for (const p of PREREGLAGES_DELIMITE) {
      expect(p.source.length).toBeGreaterThan(40)
      expect(refusDesReglages({ ...p.forme, longueurDesComptes: 8, journaux: JOURNAUX, sansANouveaux: false }).length).toBeGreaterThan(0)
    }
    const myunisoft = PREREGLAGES_DELIMITE[0].forme
    expect(myunisoft.colonnes.map((c) => c.titre)).toEqual(['JournalCode', 'EcritureDate', 'CompteNum', 'EcritureLib', 'Piece 1',
      'Piece 2', 'Debit', 'Credit', 'Auxiliaire', 'DateEcheance', 'LibelleCompte', 'CodeLettrage'])
    const complete = { ...myunisoft, separateurDecimal: 'virgule' as const, guillemets: 'si_necessaire' as const, longueurDesComptes: 8, journaux: JOURNAUX, sansANouveaux: false }
    const e = reussi(mettreEnFormeDelimite(fictif.vingtDeux, complete, null, null))
    expect(Array.from(e.octets.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    expect(lire(e.texte, ';', '\n')).toHaveLength(e.lignes + 1)
    const tiime = PREREGLAGES_DELIMITE[1].forme
    expect(tiime.colonnes).toHaveLength(11)
    expect(tiime.colonnes.at(-1)).toEqual({ id: 'justificatif', titre: 'NumDoc' })
  })
})

describe('les noms', () => {
  it('le fichier et l’archive', () => {
    expect(nomDuFichierDelimite('123456789FEC20261231.txt', 'tabulation')).toBe('123456789ECRITURES20261231.txt')
    expect(nomDuFichierDelimite('123456789FEC20261231.txt', 'barre')).toBe('123456789ECRITURES20261231.csv')
    expect(nomDeLArchiveDelimitee('123456789ECRITURES20261231.csv')).toBe('123456789ECRITURES20261231.zip')
  })
})

describe('Filet du 01/01/2027 — les journaux réunis sous un même code du logiciel', () => {
  // Deux écritures écrites à la main (FEC à dix-huit colonnes) : les Achats le 10 janvier, la Banque le 10 février.
  const ENTETE = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
    'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise'].join('\t')
  const ligne = (journal: string, lib: string, num: string, date: string, compte: string, debit: string, credit: string) =>
    [journal, lib, num, date, compte, 'Compte', '', '', 'P-1', date, 'Libellé', debit, credit, '', '', date, '', ''].join('\t')
  const FEC = [
    ENTETE,
    ligne('AC', 'Achats', 'AC00001', '20260110', '606100', '10,00', '0,00'),
    ligne('AC', 'Achats', 'AC00001', '20260110', '401000', '0,00', '10,00'),
    ligne('BQ', 'Banque', 'BQ00001', '20260210', '627000', '5,00', '0,00'),
    ligne('BQ', 'Banque', 'BQ00001', '20260210', '512000', '0,00', '5,00'),
  ].join('\r\n') + '\r\n'
  const reglagesReunis = regles({
    journaux: { AC: 'HA', BQ: 'HA' }, entete: false,
    colonnes: [colonne('journal_code'), colonne('journal_lib'), colonne('date'), colonne('compte'), colonne('debit'), colonne('credit')],
  })

  it('chaque ligne du code HA porte le libellé du premier journal écrit (« Achats »), comme la note le dit', () => {
    const e = reussi(mettreEnFormeDelimite(FEC, reglagesReunis, null, null))
    const corps = lire(e.texte, ';', '\r\n')
    expect(corps).toHaveLength(4)
    expect(corps.map((l) => l.slice(0, 2))).toEqual([['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats']])
    expect(e.reunis).toEqual([{
      eux: 'HA', libelle: 'Achats', journaux: [{ nous: 'AC', libelleDuFec: 'Achats' }, { nous: 'BQ', libelleDuFec: 'Banque' }],
    }])
  })

  it('février ne porte que la Banque : aucune réunion ne se dit, un seul journal', () => {
    const e = reussi(mettreEnFormeDelimite(FEC, reglagesReunis, { du: '2026-02-01', au: '2026-02-28' }, null))
    expect(e.lignes).toBe(2)
    expect(e.journaux.map((j) => j.nous)).toEqual(['BQ'])
    expect(e.reunis).toEqual([])
  })
})

describe('Filet du 01/01/2027 — la numérotation compte toujours les à-nouveaux (filet-exports-profils#1, EXPPER-Q4 (A))', () => {
  // Le FEC fictif (vingt-deux colonnes) porte 123 écritures ; la première, AN00001, est celle des à-nouveaux (deux lignes).
  // L'exercice entier, à-nouveaux compris, numérote AN00001 → 1, BQ00001 → 2, BQ00002 → 3, VE00001 → 4, BQ00003 → 5 ; janvier
  // porte dix écritures (1 à 10, BQ00005 → 10), février les dix suivantes (BQ00006 → 11 à BQ00011 → 20). Écarter les à-nouveaux
  // ne change le numéro d'aucune autre écriture : avant la correction, le texte délimité repartait de 1 (BQ00001 → 1), et
  // février sans eux commençait à 10, le numéro de la dernière écriture de janvier exporté avec eux.
  const numerosDu = (e: Extract<ExportDelimite, { ok: true }>, n: number) => [...e.numeros].slice(0, n)

  it('l’exercice entier sans les à-nouveaux : les mêmes numéros qu’avec eux, les mêmes qu’ACD', () => {
    const tout = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles(), null, null))
    const sansAN = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ sansANouveaux: true }), null, null))
    expect(numerosDu(tout, 5)).toEqual([['AN00001', 1], ['BQ00001', 2], ['BQ00002', 3], ['VE00001', 4], ['BQ00003', 5]])
    expect(numerosDu(sansAN, 4)).toEqual([['BQ00001', 2], ['BQ00002', 3], ['VE00001', 4], ['BQ00003', 5]])
    expect(tout.ecritures).toBe(123)
    expect(sansAN.ecritures).toBe(122)
    // Tout le fichier : les numéros d'avec les à-nouveaux, la seule AN00001 en moins.
    expect([...sansAN.numeros]).toEqual([...tout.numeros].filter(([n]) => n !== 'AN00001'))
    // Et la colonne écrite : la première ligne qui part porte 2.
    const corps = lire(sansAN.texte, ';', '\r\n').slice(1)
    expect(corps[0].slice(0, 2)).toEqual(['BQ1', '2'])
    // ACD, pour les mêmes écritures.
    const acd = mettreEnFormePourAcd(fictif.vingtDeux, { ...REGLAGES_PROPOSES_ACD, sansANouveaux: true })
    if (!acd.ok) throw new Error(acd.refus.join(' '))
    expect([...sansAN.numeros]).toEqual([...acd.numeros])
    const numerosAcd = acd.texte.replace(/\r\n$/, '').split('\r\n').slice(1).map((l) => l.split('\t')[2])
    expect(corps.map((l) => l[1])).toEqual(numerosAcd)
  })

  it('une période : janvier avec les à-nouveaux (1 à 10) et février sans eux (11 à 20) ne partagent aucun numéro', () => {
    const janvier = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles(), { du: '2025-01-01', au: '2025-01-31' }, null))
    const fevrier = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ sansANouveaux: true }), { du: '2025-02-01', au: '2025-02-28' }, null))
    const de = (e: Extract<ExportDelimite, { ok: true }>) => [...e.numeros.values()]
    expect(de(janvier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(janvier.numeros.get('BQ00005')).toBe(10)
    expect(de(fevrier)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
    expect(fevrier.numeros.get('BQ00006')).toBe(11)
    expect(de(janvier).filter((n) => de(fevrier).includes(n))).toEqual([])
    // Janvier sans les à-nouveaux garde aussi ses numéros : 2 à 10.
    const janvierSans = reussi(mettreEnFormeDelimite(fictif.vingtDeux, regles({ sansANouveaux: true }), { du: '2025-01-01', au: '2025-01-31' }, null))
    expect(de(janvierSans)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('l’exercice entier, à-nouveaux compris, reste à l’octet ce qu’il était (empreinte relevée avant la correction)', () => {
    for (const fec of [fictif.vingtDeux, fictif.dixHuit]) {
      const e = reussi(mettreEnFormeDelimite(fec, regles(), null, null))
      expect(createHash('sha256').update(e.octets).digest('hex')).toBe('da35dc1559500a8ca96be597fc40e1e6ab4bb35e14e0da8815a0d42405c0af50')
      expect([e.ecritures, e.lignes]).toEqual([123, 259])
    }
  })
})
