import { beforeAll, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { composerLeFecFictif, type FecFictif } from '../test/fecFictif'
import { ecriture } from '../test/revision'
import type { LigneFec, NumerotationFec } from './fec'
import {
  encoderWindows1252, EXPORT_VERS_UN_LOGICIEL_OFFERT, extensionDuType, horsDeWindows1252, journauxDuFec, justificatifsDeLExport,
  mettreEnFormePourAcd, nomDeLArchive, octetWindows1252, phraseDesJournauxReunis, phraseDUnRemplacement, REFUS_NOMMES_AU_PLUS,
  lignesQuiPartent, remplacantDans, remplacantWindows1252, remplacerHorsDe, remplacerHorsDeWindows1252, REGLAGES_PROPOSES_ACD,
  type ReglagesDuProfil, comptesConfondus,
} from './profilsDExport'

// LE PROFIL « ACD » DE L'EXPORT VERS UN LOGICIEL COMPTABLE (EXP1). Ce que ces cas gardent : l'encodeur Windows-1252 relu par
// le décodeur de la plateforme (indépendant du nôtre) ; le fichier mis en forme depuis le FEC fictif (src/test/fecFictif.ts,
// celui que outils/fec/ écrit) qui ne change NI un montant, NI une date, NI une pièce, NI un libellé du FEC — seuls le code du
// journal, l'EcritureNum (continu), le compte (complété de zéros) et, sur choix, les quatre champs du BNC ; les refus avant
// tout fichier, chacun nommé par sa ligne ; les justificatifs sous la référence neutre de leur pièce.

const decoder = new TextDecoder('windows-1252')
// Le fichier finit par une fin de ligne (comme celui d'ACD) : la dernière, vide, n'est pas une ligne du fichier.
const colonnesDe = (texte: string) => texte.replace(/\r\n$/, '').split('\r\n').map((l) => l.split('\t'))
const reglages = (o: Partial<ReglagesDuProfil> = {}): ReglagesDuProfil => ({ ...REGLAGES_PROPOSES_ACD, ...o })

const ENTETE_18 = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
  'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise']
const ligne18 = (o: { journal?: string; num?: string; compte?: string; libelle?: string; debit?: string; credit?: string } = {}) => [
  o.journal ?? 'BQ', o.journal === 'AN' ? 'À-nouveaux' : 'Banque', o.num ?? 'BQ00001', '20260105', o.compte ?? '512000', 'Banque', '', '',
  'REL-1', '20260105', o.libelle ?? 'Relevé du 05/01/2026', o.debit ?? '100,00', o.credit ?? '0,00', '', '', '20260105', '', '',
].join('\t')
const fec18 = (...lignes: string[]) => [ENTETE_18.join('\t'), ...lignes].join('\r\n')

describe('le drapeau', () => {
  it('est levé depuis le 17/11/2026, sur l’accord du cabinet : l’onglet Écritures offre l’export', () => {
    expect(EXPORT_VERS_UN_LOGICIEL_OFFERT).toBe(true)
  })
})

describe('l’encodeur Windows-1252', () => {
  it('écrit les caractères des libellés, relus à l’identique par le décodeur de la plateforme', () => {
    const texte = 'À-nouveaux — Dépense — Achats ; œuvre, l’été : 12 € ; « Ÿ » ; ½\t\r\n'
    expect(decoder.decode(encoderWindows1252(texte))).toBe(texte)
    expect([...encoderWindows1252('—€’œ')]).toEqual([0x97, 0x80, 0x92, 0x9c])
  })

  it('ne connaît ni les cinq octets vides de la page, ni ce qui n’y est pas, et lève plutôt que de remplacer', () => {
    for (const p of [0x81, 0x8d, 0x8f, 0x90, 0x9d, 0x80, 0x9f, 0x0103, 0x2260, 0x1f600]) expect(octetWindows1252(p)).toBeNull()
    expect(horsDeWindows1252('Patiente Ștefan')).toBe('Ș')
    expect(horsDeWindows1252('Dépense — Achats')).toBeNull()
    expect(() => encoderWindows1252('ă')).toThrow(/U\+0103/)
  })
})

describe('le profil ACD sur le FEC fictif', () => {
  let fictif: FecFictif
  beforeAll(() => { fictif = composerLeFecFictif({ sansReglement: 'vides' }) })

  it('à vingt-deux colonnes : ne change que le journal, le numéro et le compte — ni montant, ni date, ni pièce, ni libellé', () => {
    const r = mettreEnFormePourAcd(fictif.vingtDeux, reglages())
    if (!r.ok) throw new Error(r.refus.join(' '))
    expect(r.vingtDeux).toBe(true)
    expect(decoder.decode(r.octets)).toBe(r.texte)
    expect(r.texte).not.toMatch(/\r(?!\n)|(?<!\r)\n/)
    const avant = colonnesDe(fictif.vingtDeux)
    const apres = colonnesDe(r.texte)
    expect(apres[0]).toEqual(avant[0])
    expect(apres.length).toBe(avant.length)
    expect(r.lignes).toBe(avant.length - 1)
    const inchangees = [0, 1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]
    for (let i = 1; i < avant.length; i++) {
      expect(apres[i].length).toBe(22)
      for (const k of inchangees) expect(apres[i][k]).toBe(avant[i][k])
      expect(apres[i][4]).toHaveLength(8)
      expect(apres[i][4]).toBe(avant[i][4].padEnd(8, '0'))
    }
    // L'EcritureNum : un entier continu sur tout le fichier, qui change exactement là où celui du FEC change.
    let attendu = 0
    for (let i = 1; i < avant.length; i++) {
      if (i === 1 || avant[i][2] !== avant[i - 1][2]) attendu++
      expect(apres[i][2]).toBe(String(attendu))
    }
    expect(r.ecritures).toBe(attendu)
    expect(r.ecritures).toBe(new Set(avant.slice(1).map((l) => l[2])).size)
  })

  it('les journaux traduits, deux des nôtres pouvant aller au même ; nos codes par défaut', () => {
    const codes = journauxDuFec(fictif.vingtDeux).map((j) => j.code)
    expect(codes[0]).toBe('AN')
    expect(codes).toContain('BQ')
    const r = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ journaux: { BQ: 'CA1', OD: 'OD' } }))
    if (!r.ok) throw new Error(r.refus.join(' '))
    expect(colonnesDe(r.texte).slice(1).some((l) => l[0] === 'BQ')).toBe(false)
    expect(colonnesDe(r.texte).slice(1).filter((l) => l[0] === 'CA1').length)
      .toBe(colonnesDe(fictif.vingtDeux).slice(1).filter((l) => l[0] === 'BQ').length)
    expect(r.journaux.find((j) => j.nous === 'BQ')).toEqual({ nous: 'BQ', eux: 'CA1', libelle: 'Banque' })
    expect(r.journaux.find((j) => j.nous === 'AN')?.eux).toBe('AN')
  })

  it('les quatre champs du BNC selon EXP-Q5 : nos valeurs, NatOp et IdClient vides, ou les quatre vides', () => {
    const avant = colonnesDe(fictif.vingtDeux).slice(1)
    const b = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ quatreChamps: 'sans_natop_ni_idclient' }))
    const c = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ quatreChamps: 'vides' }))
    if (!b.ok || !c.ok) throw new Error('refusé')
    colonnesDe(b.texte).slice(1).forEach((l, i) => {
      expect(l.slice(18)).toEqual([avant[i][18], avant[i][19], '', ''])
    })
    colonnesDe(c.texte).slice(1).forEach((l) => expect(l.slice(18)).toEqual(['', '', '', '']))
    expect(avant.some((l) => l[20] !== '')).toBe(true)
  })

  // EXPPER-Q4 (A), réponse du cabinet du 14/12/2026 : la numérotation compte toujours l'exercice à-nouveaux compris. Ce test disait
  // hier « la numérotation part de 1 sur la première écriture qui reste » ; elle part désormais du numéro que cette écriture a
  // dans l'exercice, et chaque écriture garde le numéro qu'elle a avec les à-nouveaux.
  it('sans le journal des à-nouveaux : aucune ligne AN, et chaque écriture garde le numéro qu’elle a avec eux (EXPPER-Q4)', () => {
    const avec = mettreEnFormePourAcd(fictif.vingtDeux, reglages())
    const r = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ sansANouveaux: true }))
    if (!r.ok || !avec.ok) throw new Error('refusé')
    const lignes = colonnesDe(r.texte).slice(1)
    expect(lignes.some((l) => l[0] === 'AN')).toBe(false)
    expect(fictif.aNouveaux).toBeGreaterThan(0)
    const lignesAvec = colonnesDe(avec.texte).slice(1)
    const ecrituresAN = new Set(lignesAvec.filter((l) => l[0] === 'AN').map((l) => l[2]))
    expect(lignes[0][2]).toBe(String(ecrituresAN.size + 1))
    expect(lignes.map((l) => l[2])).toEqual(lignesAvec.filter((l) => l[0] !== 'AN').map((l) => l[2]))
    expect([...r.numeros]).toEqual([...avec.numeros].filter(([, n]) => !ecrituresAN.has(String(n))))
    expect(r.ecritures).toBe(avec.ecritures - ecrituresAN.size)
    expect(lignes.length).toBe(colonnesDe(fictif.vingtDeux).length - 1 - fictif.aNouveaux)
  })

  it('la forme des comptes de tiers : nos auxiliaires tels quels, ou les deux colonnes vides — rien d’autre ne bouge', () => {
    const ENTETE = colonnesDe(fictif.dixHuit)[0].join('\t')
    const avecAux = (num: string, compte: string, aux: string, lib: string, debit: string, credit: string) =>
      ['VE', 'Ventes', num, '20260105', compte, 'Compte', aux, lib, 'F2026-1', '20260105', 'Facture F2026-1', debit, credit, 'A', '20260110', '20260105', '', ''].join('\t')
    const fec = [ENTETE, avecAux('VE00001', '411000', 'CDUPONT', 'Dupont SA', '100,00', '0,00'), avecAux('VE00001', '706000', '', '', '0,00', '100,00')].join('\r\n')
    const nos = mettreEnFormePourAcd(fec, reglages())
    const sans = mettreEnFormePourAcd(fec, reglages({ formeDesTiers: 'sans_auxiliaires' }))
    if (!nos.ok || !sans.ok) throw new Error('refusé')
    expect(colonnesDe(nos.texte)[1].slice(6, 8)).toEqual(['CDUPONT', 'Dupont SA'])
    expect(colonnesDe(sans.texte)[1].slice(6, 8)).toEqual(['', ''])
    colonnesDe(sans.texte).forEach((l, i) => {
      const n = colonnesDe(nos.texte)[i]
      expect([...l.slice(0, 6), ...l.slice(8)], String(i)).toEqual([...n.slice(0, 6), ...n.slice(8)])
    })
    // Sur le FEC fictif : chaque ligne qui portait un auxiliaire le perd, toute autre colonne et toute autre ligne restent.
    const a = mettreEnFormePourAcd(fictif.vingtDeux, reglages())
    const b = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ formeDesTiers: 'sans_auxiliaires' }))
    if (!a.ok || !b.ok) throw new Error('refusé')
    const la = colonnesDe(a.texte)
    const lb = colonnesDe(b.texte)
    expect(lb.length).toBe(la.length)
    lb.slice(1).forEach((l, i) => {
      expect(l.slice(6, 8), String(i)).toEqual(['', ''])
      expect([...l.slice(0, 6), ...l.slice(8)], String(i)).toEqual([...la[i + 1].slice(0, 6), ...la[i + 1].slice(8)])
    })
  })

  it('à dix-huit colonnes : le fichier les garde, et le choix des quatre champs est sans objet', () => {
    const r = mettreEnFormePourAcd(fictif.dixHuit, reglages({ quatreChamps: 'vides' }))
    if (!r.ok) throw new Error(r.refus.join(' '))
    expect(r.vingtDeux).toBe(false)
    expect(colonnesDe(r.texte).every((l) => l.length === 18)).toBe(true)
  })
})

// EXPACD-Q1 (A) : DEUX DE NOS JOURNAUX SOUS UN MÊME CODE DU LOGICIEL. Accepté ; ce code n'écrit qu'un libellé de journal, celui du
// premier journal du fichier qui le porte, et le résultat le dit ; sans code partagé, le fichier d'hier, à l'octet.
describe('deux journaux sous un même code du logiciel (EXPACD-Q1)', () => {
  const ligneDe = (journal: string, libelle: string, num: string, compte: string, debit: string, credit: string) =>
    ligne18({ num, compte, debit, credit }).replace(/^BQ\tBanque\t/, `${journal}\t${libelle}\t`)
  const FEC_DEUX = fec18(
    ligneDe('AC', 'Achats', 'AC00001', '606100', '100,00', '0,00'), ligneDe('AC', 'Achats', 'AC00001', '401000', '0,00', '100,00'),
    ligneDe('BQ', 'Banque', 'BQ00001', '401000', '100,00', '0,00'), ligneDe('BQ', 'Banque', 'BQ00001', '512000', '0,00', '100,00'),
    ligneDe('OD', 'Opérations diverses', 'OD00001', '108000', '5,00', '0,00'), ligneDe('OD', 'Opérations diverses', 'OD00001', '512000', '0,00', '5,00'),
  )

  it('accepté : sous le code partagé, un seul libellé, celui du premier journal du fichier qui le porte ; les autres intacts', () => {
    const r = mettreEnFormePourAcd(FEC_DEUX, reglages({ journaux: { AC: 'HA', BQ: 'HA' } }))
    if (!r.ok) throw new Error(r.refus.join(' '))
    expect(colonnesDe(r.texte).slice(1).map((l) => [l[0], l[1]])).toEqual([
      ['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats'], ['OD', 'Opérations diverses'], ['OD', 'Opérations diverses'],
    ])
    expect(r.journaux).toEqual([
      { nous: 'AC', eux: 'HA', libelle: 'Achats' }, { nous: 'BQ', eux: 'HA', libelle: 'Achats' }, { nous: 'OD', eux: 'OD', libelle: 'Opérations diverses' },
    ])
    expect(r.reunis).toEqual([{ eux: 'HA', libelle: 'Achats', journaux: [{ nous: 'AC', libelleDuFec: 'Achats' }, { nous: 'BQ', libelleDuFec: 'Banque' }] }])
    expect(phraseDesJournauxReunis(r.reunis[0])).toBe('Les journaux AC (Achats) et BQ (Banque) partent sous le même code HA, sous un '
      + 'seul libellé de journal : « Achats », celui du premier journal du fichier qui porte ce code.')
    // Le premier du FICHIER, pas celui de la saisie : OD réuni à BQ prend « Banque ».
    const r2 = mettreEnFormePourAcd(FEC_DEUX, reglages({ journaux: { OD: 'BQ' } }))
    if (!r2.ok) throw new Error(r2.refus.join(' '))
    expect(colonnesDe(r2.texte).slice(5).map((l) => [l[0], l[1]])).toEqual([['BQ', 'Banque'], ['BQ', 'Banque']])
    expect(r2.reunis.map((x) => [x.eux, x.journaux.map((j) => j.nous).join('+')])).toEqual([['BQ', 'BQ+OD']])
  })

  it('sans code partagé : aucun réuni, et le fichier fictif sort identique à l’octet à celui d’avant EXPACD-Q1', () => {
    const fictif = composerLeFecFictif({ sansReglement: 'vides' })
    const empreinte = (journaux: Record<string, string>) => {
      const r = mettreEnFormePourAcd(fictif.vingtDeux, reglages({ journaux }))
      if (!r.ok) throw new Error(r.refus.join(' '))
      expect(r.reunis).toEqual([])
      return createHash('sha256').update(r.octets).digest('hex')
    }
    // Les empreintes relevées sur le code d'avant EXPACD-Q1, le 01/12/2026 (identiques sous Paris et Auckland).
    expect(empreinte({})).toBe('78046334cb3cfa13a4000adba086cd85959508544e341ae7111ec979dd1d427f')
    expect(empreinte({ BQ: 'CA1', OD: 'OD', AC: 'HA', VE: 'VT', AN: 'RAN' })).toBe('0aa4b2d03eecc434701bac317eb07f933c76bc62bf2a8ba88badd464c14c569c')
  })
})

// EXPACD-Q2 (A) : UN CARACTÈRE HORS DE WINDOWS-1252 D'UN EXERCICE VALIDÉ. Sa forme sans signe diacritique quand elle s'écrit en
// Windows-1252, sinon « ? » ; chaque remplacement nommé (le caractère, par quoi, combien de fois, dans quelles écritures) ; un FEC
// qui n'en porte aucun revient à l'identique ; l'en-tête n'est jamais touché.
describe('le caractère hors de Windows-1252 d’un exercice validé (EXPACD-Q2)', () => {
  it('la forme sans signe diacritique quand elle existe en Windows-1252, sinon « ? »', () => {
    expect(['ă', 'ő', 'Ș', 'ț', 'ĉ', 'ǎ'].map(remplacantWindows1252)).toEqual(['a', 'o', 'S', 't', 'c', 'a'])
    // Un symbole que NFD décompose ne perd pas sa négation : « ≠ » ne devient jamais « = ».
    expect(['≠', '≮', '→', 'ﬁ', '中', 'ǅ'].map(remplacantWindows1252)).toEqual(['?', '?', '?', '?', '?', '?'])
  })

  it('remplace hors de l’en-tête, compte et nomme les écritures ; le fichier ACD part alors, le FEC sans eux revient tel quel', () => {
    const fec = fec18(
      ligne18({ libelle: 'Soins Ștefan — ă' }), ligne18({ libelle: 'Soins Ștefan' }),
      ligne18({ num: 'BQ00002', libelle: 'Achat ≠ facture ă' }),
    )
    expect(mettreEnFormePourAcd(fec, reglages()).ok).toBe(false)
    const { texte, remplacements } = remplacerHorsDeWindows1252(fec)
    expect(horsDeWindows1252(texte)).toBeNull()
    expect(texte.split('\r\n')[0]).toBe(ENTETE_18.join('\t'))
    expect(colonnesDe(texte).slice(1).map((l) => l[10])).toEqual(['Soins Stefan — a', 'Soins Stefan', 'Achat ? facture a'])
    expect(remplacements).toEqual([
      { caractere: 'Ș', par: 'S', fois: 2, ecritures: ['BQ00001'] },
      { caractere: 'ă', par: 'a', fois: 2, ecritures: ['BQ00001', 'BQ00002'] },
      { caractere: '≠', par: '?', fois: 1, ecritures: ['BQ00002'] },
    ])
    expect(phraseDUnRemplacement(remplacements[1])).toBe('Le caractère « ă » (U+0103) devient « a », 2 fois, dans les écritures BQ00001 et BQ00002.')
    expect(phraseDUnRemplacement(remplacements[2])).toBe('Le caractère « ≠ » (U+2260) devient « ? », 1 fois, dans l’écriture BQ00002.')
    expect(mettreEnFormePourAcd(texte, reglages()).ok).toBe(true)
    const sansRien = fec18(ligne18(), ligne18({ num: 'BQ00002', libelle: 'Fournitures — été €' }))
    expect(remplacerHorsDeWindows1252(sansRien)).toEqual({ texte: sansRien, remplacements: [] })
  })

  // Relecture adverse du 01/12/2026 : un libellé saisi en forme DÉCOMPOSÉE (« e » puis l'accent combinant U+0301, ce que
  // produisent un nom de fichier venu d'un Mac ou un copier-coller) porte un « é » que Windows-1252 écrit ; remplacé point de
  // code par point de code, l'accent isolé devenait « ? » et « Café » partait « Cafe? ». La forme composée (NFC) d'abord.
  it('une lettre accentuée en forme décomposée se recompose, jamais « e? »', () => {
    const fec = fec18(ligne18({ libelle: `Cafe${String.fromCodePoint(0x301)} S${String.fromCodePoint(0x326)}x` }))
    const { texte, remplacements } = remplacerHorsDeWindows1252(fec)
    expect(colonnesDe(texte)[1][10]).toBe('Café Sx')
    expect(remplacements.map((r) => [r.caractere, r.par])).toEqual([['Ș', 'S']])
    // Une marque qu'aucune lettre ne compose en Windows-1252 reste un « ? », nommé.
    expect(colonnesDe(remplacerHorsDeWindows1252(fec18(ligne18({ libelle: `x${String.fromCodePoint(0x20dd)}` }))).texte)[1][10]).toBe('x?')
  })

  // Relecture adverse du 12/12/2026 : d'un exercice NON validé, la même forme décomposée — un nom de balance venu d'un Mac
  // (la PieceRef des à-nouveaux), un libellé lu par l'OCR — se refusait : « le caractère « ́ » (U+0301) n'existe pas en
  // Windows-1252 », un accent isolé que le cabinet ne voit ni ne peut corriger dans l'application. La ligne se recompose (NFC)
  // avant d'être jugée : le même texte, que Windows-1252 écrit ; un texte déjà composé ne change pas d'un octet.
  it('d’un exercice non validé, une lettre décomposée se recompose dans le fichier ACD, sans refus', () => {
    const decompose = mettreEnFormePourAcd(fec18(ligne18({ libelle: `Cafe${String.fromCodePoint(0x301)}` })), reglages())
    const compose = mettreEnFormePourAcd(fec18(ligne18({ libelle: 'Café' })), reglages())
    if (!decompose.ok || !compose.ok) throw new Error('refusé')
    expect(decompose.octets).toEqual(compose.octets)
    expect(colonnesDe(decoder.decode(decompose.octets))[1][10]).toBe('Café')
    // Une marque qu'aucune lettre ne compose reste refusée, nommée.
    expect(mettreEnFormePourAcd(fec18(ligne18({ libelle: `x${String.fromCodePoint(0x20dd)}` })), reglages()).ok).toBe(false)
  })

  // REVUE-Q2 (A) : la liste ne nomme que les remplacements des lignes qui partent ; le texte, lui, ne bouge pas d'un octet.
  it('sans les à-nouveaux, un caractère d’une ligne AN seulement ne s’annonce plus, et le texte reste le même', () => {
    const fec = fec18(
      ligne18({ journal: 'AN', num: 'AN00001', libelle: 'Reprise Ștefan ≠' }),
      ligne18({ num: 'BQ00002', libelle: 'Soins ă ≠' }),
    )
    const tout = remplacerHorsDeWindows1252(fec)
    const sansAN = remplacerHorsDeWindows1252(fec, lignesQuiPartent(true))
    expect(sansAN.texte).toBe(tout.texte)
    expect(remplacerHorsDeWindows1252(fec, lignesQuiPartent(false))).toEqual(tout)
    expect(tout.remplacements.map((r) => [r.caractere, r.fois, r.ecritures])).toEqual([
      ['Ș', 1, ['AN00001']], ['≠', 2, ['AN00001', 'BQ00002']], ['ă', 1, ['BQ00002']],
    ])
    expect(sansAN.remplacements.map((r) => [r.caractere, r.fois, r.ecritures])).toEqual([['ă', 1, ['BQ00002']], ['≠', 1, ['BQ00002']]])
    // Les fichiers des profils, faits du même texte, sont les mêmes octets quel que soit ce que la liste nomme.
    for (const sansANouveaux of [false, true]) {
      const r = reglages({ sansANouveaux })
      const a = mettreEnFormePourAcd(tout.texte, r)
      const b = mettreEnFormePourAcd(remplacerHorsDeWindows1252(fec, lignesQuiPartent(sansANouveaux)).texte, r)
      expect(a.ok).toBe(true)
      expect(a.ok && b.ok && a.octets).toEqual(b.ok && b.octets)
    }
  })

  // EXPACD2-Q1 (A) : la même règle vers l'ASCII strict ; une lettre sans forme ASCII d'une lettre devient « ? », jamais deux caractères.
  it('vers l’ASCII strict : la lettre perd son accent, « œ », « æ », « ß » et les symboles deviennent « ? »', () => {
    expect(['é', 'À', 'ç', 'ă', 'Ș', 'ő'].map((c) => remplacantDans(c, 'ascii'))).toEqual(['e', 'A', 'c', 'a', 'S', 'o'])
    expect(['œ', 'Æ', 'ß', 'ø', '≠', '€', '’', '—'].map((c) => remplacantDans(c, 'ascii'))).toEqual(['?', '?', '?', '?', '?', '?', '?', '?'])
    // Windows-1252 garde ce qu'il écrit : la même fonction, l'autre cible.
    expect(['ă', 'ő', '≠'].map((c) => remplacantDans(c, 'windows-1252'))).toEqual(['a', 'o', '?'])
    const fec = fec18(ligne18({ libelle: `Cafe${String.fromCodePoint(0x301)} — Ștefan œ` }))
    const { texte } = remplacerHorsDe(fec, 'ascii')
    expect(colonnesDe(texte)[1][10]).toBe('Cafe ? Stefan ?')
    expect([...texte].every((c) => c.codePointAt(0)! <= 0x7f)).toBe(true)
    expect(remplacerHorsDe(fec, 'windows-1252')).toEqual(remplacerHorsDeWindows1252(fec))
  })

  it('au-delà du plafond, les écritures se comptent', () => {
    const lignes = Array.from({ length: REFUS_NOMMES_AU_PLUS + 2 }, (_, i) => ligne18({ num: `BQ${String(i + 1).padStart(5, '0')}`, libelle: 'ă' }))
    const { remplacements } = remplacerHorsDeWindows1252(fec18(...lignes))
    expect(phraseDUnRemplacement(remplacements[0])).toMatch(/BQ00011 et BQ00012 \(et 2 autres\)\.$/)
  })
})

describe('les refus, avant tout fichier', () => {
  it('une longueur de comptes hors de 6 à 12, ou qui n’est pas un nombre entier', () => {
    for (const n of [5, 13, Number.NaN, 7.5]) {
      const r = mettreEnFormePourAcd(fec18(ligne18()), reglages({ longueurDesComptes: n }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.refus[0]).toMatch(/de 6 à 12/)
    }
    for (const n of [6, 12]) expect(mettreEnFormePourAcd(fec18(ligne18()), reglages({ longueurDesComptes: n })).ok).toBe(true)
  })

  it('un compte plus long que la longueur choisie : nommé par sa ligne, jamais tronqué', () => {
    const r = mettreEnFormePourAcd(fec18(ligne18(), ligne18({ compte: '4011234567', debit: '0,00', credit: '100,00' })), reglages())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.refus).toEqual([expect.stringMatching(/^Ligne 3 du fichier \(écriture BQ00001\) : le compte 4011234567 a 10 caractères/)])
  })

  it('un caractère hors de Windows-1252 : nommé par sa ligne, son écriture et sa colonne, jamais remplacé', () => {
    const r = mettreEnFormePourAcd(fec18(ligne18(), ligne18({ num: 'BQ00002', libelle: 'Achat ≠ facture' })), reglages())
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.refus).toHaveLength(1)
      expect(r.refus[0]).toMatch(/^Ligne 3 du fichier \(écriture BQ00002, colonne EcritureLib\) : le caractère « ≠ » \(U\+2260\)/)
    }
  })

  it('un code de journal du logiciel vide ou avec une espace', () => {
    for (const code of ['', 'B Q', 'BQ\t']) {
      const r = mettreEnFormePourAcd(fec18(ligne18()), reglages({ journaux: { BQ: code } }))
      expect(r.ok).toBe(false)
    }
  })

  it('les refus d’un même genre se nomment jusqu’à un plafond, puis se comptent', () => {
    const lignes = Array.from({ length: REFUS_NOMMES_AU_PLUS + 3 }, (_, i) => ligne18({ num: `BQ${String(i + 1).padStart(5, '0')}`, libelle: `n° ${i} ă` }))
    const r = mettreEnFormePourAcd(fec18(...lignes), reglages())
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.refus).toHaveLength(REFUS_NOMMES_AU_PLUS + 1)
      expect(r.refus.at(-1)).toBe('… et 3 autres du même genre.')
    }
  })

  it('deux comptes distincts du FEC que le bourrage de zéros rendrait égaux : nommés, jamais réunis en silence (28/11/2026)', () => {
    // « 512 » (un à-nouveau repris d'une balance à trois chiffres) et « 512000 » (la banque du plan) deviennent tous deux
    // « 51200000 » à huit : un seul compte du logiciel, sous deux CompteLib — et deux postes de la 2035 pour « 6064 » et « 606400 ».
    const r = mettreEnFormePourAcd(fec18(
      ligne18({ journal: 'AN', num: 'AN00001', compte: '512' }), ligne18({ journal: 'AN', num: 'AN00001', compte: '101000', debit: '0,00', credit: '100,00' }),
      ligne18(), ligne18({ compte: '6064', debit: '0,00', credit: '100,00' }),
      ligne18({ num: 'BQ00002', compte: '606400' }), ligne18({ num: 'BQ00002', debit: '0,00', credit: '100,00' }),
    ), reglages())
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.refus).toEqual([
        expect.stringMatching(/^Les comptes 512 et 512000 du FEC deviendraient tous deux 51200000 dans le fichier/),
        expect.stringMatching(/^Les comptes 6064 et 606400 du FEC deviendraient tous deux 60640000 dans le fichier/),
      ])
    }
    // Sans les à-nouveaux, le « 512 » ne part pas : seul le second couple se refuse.
    const sans = mettreEnFormePourAcd(fec18(ligne18({ journal: 'AN', num: 'AN00001', compte: '512' }), ligne18()), reglages({ sansANouveaux: true }))
    expect(sans.ok).toBe(true)
  })

  it('un FEC sans ses colonnes ou sans écriture', () => {
    expect(mettreEnFormePourAcd('n’importe quoi', reglages()).ok).toBe(false)
    expect(mettreEnFormePourAcd(fec18(ligne18({ journal: 'AN', num: 'AN00001' })), reglages({ sansANouveaux: true })))
      .toEqual({ ok: false, refus: ['Aucune écriture à exporter.'] })
  })
})

describe('les justificatifs', () => {
  const ligne = (o: Partial<LigneFec>): LigneFec => ({
    ecriture: ecriture({}), journal: 'BQ', numero: 1, pieceRef: 'REL', pieceDate: '2026-01-05', compteLib: 'Banque',
    compAuxNum: null, compAuxLib: null, validDate: '2026-01-05', champsBnc: null, ...o,
  })
  const numerotation = (lignes: LigneFec[]): NumerotationFec => ({ aNouveaux: [], lignes, champsBnc: 'non_calcules', horsFec: [] })
  const pieces = [
    { id: 'p1', storage_path: 'd/1-Ordonnance de Mme X.pdf', lisible_path: null },
    { id: 'p2', storage_path: 'd/2.pdf', lisible_path: null },
    { id: 'p3', storage_path: 'd/3.pdf', lisible_path: null },
    { id: 'p4', storage_path: 'd/4.pdf', lisible_path: null },
    { id: 'p5', storage_path: 'autre/5.pdf', lisible_path: null },
  ]

  it('une pièce une fois, sous sa référence neutre ; ce qui ne se joint pas, dit sans nom de fichier', () => {
    const n = numerotation([
      ligne({ ecriture: ecriture({ id: 'a', piece_id: 'p1' }), numero: 1, pieceRef: '20260105-0a1b2c3d' }),
      ligne({ ecriture: ecriture({ id: 'b', piece_id: 'p1' }), numero: 2, pieceRef: '20260105-0a1b2c3d' }),
      ligne({ ecriture: ecriture({ id: 'c', piece_id: 'p2' }), numero: 3, pieceRef: 'Ordonnance de Mme X.pdf' }),
      ligne({ ecriture: ecriture({ id: 'd', piece_id: 'absente' }), numero: 4, pieceRef: '20260106-aaaaaaaa' }),
      ligne({ ecriture: ecriture({ id: 'e', piece_id: 'p3' }), numero: 5, pieceRef: '20260105-0a1b2c3d' }),
      ligne({ ecriture: ecriture({ id: 'f', piece_id: null }), numero: 6 }),
      ligne({ ecriture: ecriture({ id: 'h', piece_id: 'p5' }), numero: 8, pieceRef: '20260108-cccccccc' }),
      ligne({ ecriture: ecriture({ id: 'g', piece_id: 'p4' }), numero: 7, pieceRef: '20260107-bbbbbbbb' }),
    ])
    // L'écriture 7 ne part pas (les à-nouveaux écartés, par exemple) : son fichier non plus.
    const numeros = new Map(['BQ00001', 'BQ00002', 'BQ00003', 'BQ00004', 'BQ00005', 'BQ00006', 'BQ00008'].map((k, i) => [k, i + 1]))
    const j = justificatifsDeLExport('d', n, pieces, numeros)
    expect(j.aJoindre).toEqual([{ pieceId: 'p1', reference: '20260105-0a1b2c3d', chemin: 'd/1-Ordonnance de Mme X.pdf' }])
    expect(j.ecartes).toHaveLength(4)
    expect(j.ecartes.at(-1)).toMatch(/^Écriture BQ00008 : son chemin de stockage n’est pas dans ce dossier/)
    expect(j.ecartes.join(' ')).not.toMatch(/Ordonnance|Mme|autre\//)
    expect(j.ecrituresSansJustificatif).toBe(5)
  })

  it('une écriture dont la pièce est écartée reste sans justificatif, sur chacune de ses lignes et dans toute autre écriture qui la cite (28/11/2026)', () => {
    const n = numerotation([
      ligne({ ecriture: ecriture({ id: 'a', piece_id: 'p2' }), numero: 1, pieceRef: 'Ordonnance de Mme X.pdf' }),
      ligne({ ecriture: ecriture({ id: 'b', piece_id: 'p2' }), numero: 1, pieceRef: 'Ordonnance de Mme X.pdf' }),
      ligne({ ecriture: ecriture({ id: 'c', piece_id: 'p2' }), numero: 2, pieceRef: 'Ordonnance de Mme X.pdf' }),
      ligne({ ecriture: ecriture({ id: 'd', piece_id: 'p4' }), numero: 3, pieceRef: '20260107-bbbbbbbb' }),
      ligne({ ecriture: ecriture({ id: 'e', piece_id: 'p4' }), numero: 3, pieceRef: '20260107-bbbbbbbb' }),
    ])
    const numeros = new Map(['BQ00001', 'BQ00002', 'BQ00003'].map((k, i) => [k, i + 1]))
    const j = justificatifsDeLExport('d', n, pieces, numeros)
    expect(j.aJoindre.map((x) => x.pieceId)).toEqual(['p4'])
    expect(j.ecartes).toHaveLength(1)
    expect(j.ecrituresSansJustificatif).toBe(2)
  })

  // UNE FACTURE REÇUE D'UNE PLATEFORME EN XML (nl-10#1, relecture adverse du 01/01/2027) : son original part au seau en texte brut
  // (`<dossier>/<horodatage>-<hex>.txt`, lib/receptionPlateforme.ts), sa version lisible en PDF sous `lisible_path`. Le PDF part,
  // comme la fiche de la pièce et le pack le montrent (`fichierAMontrer`, lib/fichiersPiece.ts) ; un texte sans version lisible se
  // dit avant le clic, sous un motif vrai.
  it('une facture reçue en XML part sous sa version lisible en PDF ; sans elle, écartée avant le clic sous un motif vrai (nl-10#1)', () => {
    const recues = [
      { id: 'x1', storage_path: 'd/1700000000000-0123456789abcdef0123456789abcdef.txt', lisible_path: 'd/1700000000000-fedcba9876543210fedcba9876543210.pdf' },
      { id: 'x2', storage_path: 'd/1700000000001-00000000000000000000000000000000.txt', lisible_path: null },
      { id: 'x3', storage_path: 'd/1700000000002-11111111111111111111111111111111.txt', lisible_path: 'autre/1700000000002-22222222222222222222222222222222.pdf' },
    ]
    const n = numerotation([
      ligne({ ecriture: ecriture({ id: 'a', piece_id: 'x1' }), numero: 1, pieceRef: '20260105-0a1b2c3d' }),
      ligne({ ecriture: ecriture({ id: 'b', piece_id: 'x2' }), numero: 2, pieceRef: '20260106-aaaaaaaa' }),
      ligne({ ecriture: ecriture({ id: 'c', piece_id: 'x3' }), numero: 3, pieceRef: '20260107-bbbbbbbb' }),
    ])
    const numeros = new Map(['BQ00001', 'BQ00002', 'BQ00003'].map((k, i) => [k, i + 1]))
    const j = justificatifsDeLExport('d', n, recues, numeros)
    expect(j.aJoindre).toEqual([{ pieceId: 'x1', reference: '20260105-0a1b2c3d', chemin: 'd/1700000000000-fedcba9876543210fedcba9876543210.pdf' }])
    expect(j.ecartes).toEqual([
      'Écriture BQ00002 : son fichier est un texte (une facture électronique reçue d’une plateforme) sans version lisible en PDF, que le profil ne joint pas.',
      expect.stringMatching(/^Écriture BQ00003 : son chemin de stockage n’est pas dans ce dossier/),
    ])
    expect(j.ecrituresSansJustificatif).toBe(2)
  })

  it('l’extension d’après le type que l’application décide, et le nom de l’archive', () => {
    expect(extensionDuType('application/pdf')).toBe('pdf')
    expect(extensionDuType('image/jpeg')).toBe('jpg')
    expect(extensionDuType('image/png')).toBe('png')
    expect(extensionDuType('text/csv')).toBe('csv')
    expect(extensionDuType('image/svg+xml')).toBeNull()
    expect(extensionDuType(null)).toBeNull()
    expect(nomDeLArchive('123456789FEC20261231.txt')).toBe('123456789FEC20261231.zip')
  })
})

describe('le refus des comptes confondus (export-logiciel#2)', () => {
  it('vouvoie le cabinet d’un bout à l’autre', () => {
    const [refus] = comptesConfondus(new Map([['6061000', '606100'], ['6061001', '606100']]))
    expect(refus).toContain('renumérotez l’un d’eux dans l’application')
    expect(refus).toContain('exportez sans eux')
    expect(refus).not.toMatch(/renumérote l/)
  })
})

describe('les remplacements d’une période (export-logiciel#3)', () => {
  it('le prédicat reçoit l’EcritureNum : la liste ne compte que les écritures qui partent, le texte ne change pas d’un octet', () => {
    const fec = fec18(ligne18({ num: 'BQ00001', libelle: 'Relevé ă' }), ligne18({ num: 'BQ00002', libelle: 'Relevé ă ă' }))
    const tout = remplacerHorsDe(fec, 'windows-1252')
    const une = remplacerHorsDe(fec, 'windows-1252', (_j, numero) => numero === 'BQ00002')
    expect(une.texte).toBe(tout.texte)
    expect(tout.remplacements).toEqual([{ caractere: 'ă', par: 'a', fois: 3, ecritures: ['BQ00001', 'BQ00002'] }])
    expect(une.remplacements).toEqual([{ caractere: 'ă', par: 'a', fois: 2, ecritures: ['BQ00002'] }])
  })
})

describe('Filet du 01/01/2027 — l’encodeur Windows-1252 et ses remplacements', () => {
  // filet-export#1 : les bornes de la moitié haute, l'espace insécable (U+00A0) et « ÿ » (U+00FF), sont l'identité.
  it('l’espace insécable et « ÿ » s’écrivent tels quels, sans remplacement ni refus', () => {
    expect(octetWindows1252(0xa0)).toBe(0xa0)
    expect(octetWindows1252(0xff)).toBe(0xff)
    expect([...encoderWindows1252('a\u00a0b\u00ff')]).toEqual([0x61, 0xa0, 0x62, 0xff])
    const fec = fec18(ligne18({ libelle: 'Honoraires\u00a0: janvier' }))
    expect(remplacerHorsDeWindows1252(fec)).toEqual({ texte: fec, remplacements: [] })
    const r = mettreEnFormePourAcd(fec, reglages())
    if (!r.ok) throw new Error('refusé')
    expect(decoder.decode(r.octets)).toContain('Honoraires\u00a0: janvier')
  })

  // filet-export#2 : chaque octet de 0x80 à 0x9F, confronté au décodeur de la plateforme (indépendant de notre table).
  it('la table des octets 0x80 à 0x9F est celle du décodeur, octet par octet', () => {
    let vus = 0
    for (let o = 0x80; o <= 0x9f; o++) {
      if ([0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(o)) continue
      const p = decoder.decode(Uint8Array.of(o)).codePointAt(0)!
      expect(octetWindows1252(p), `octet 0x${o.toString(16)}`).toBe(o)
      vus++
    }
    expect(vus).toBe(27)
    expect([...encoderWindows1252('–“”…Œ')]).toEqual([0x96, 0x93, 0x94, 0x85, 0x8c])
  })

  // filet-export#3 : une lettre dont la forme sans accent reste hors de la cible devient « ? », jamais une autre lettre hors de la cible.
  it('la forme sans accent qui reste hors de la cible devient « ? », et l’export d’un exercice validé part', () => {
    expect(remplacantDans('й', 'windows-1252')).toBe('?')
    expect(remplacantDans('ά', 'ascii')).toBe('?')
    expect(remplacantDans('ǿ', 'ascii')).toBe('?')
    // En Windows-1252, « ǿ » garde sa forme sans accent, « ø », que la page écrit.
    expect(remplacantDans('ǿ', 'windows-1252')).toBe('ø')
    const { texte } = remplacerHorsDeWindows1252(fec18(ligne18({ libelle: 'Андрей' })))
    expect(colonnesDe(texte)[1][10]).toBe('??????')
    expect(mettreEnFormePourAcd(texte, reglages()).ok).toBe(true)
  })
})
