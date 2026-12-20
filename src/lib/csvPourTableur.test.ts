import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEBUTS_DE_FORMULE, celluleCsvPourTableur, champCsvPourTableur, ligneCsvPourTableur, nombreCsv } from './csvPourTableur'

// LE CSV QU'UN TABLEUR OUVRE NE PORTE AUCUNE FORMULE (CWE-1236 ; OWASP, « CSV Injection »). Deux parties : la fonction, cas par
// cas ; puis le SCANNER qui dit que tout texte délimité composé dans src/ passe par elle, ou figure, avec sa raison et son nombre,
// parmi les fichiers qu'un programme relit et qui doivent rester fidèles à l'octet.

// Ce que rendait `champCsv` (lib/pisteAudit.ts) jusqu'au 12/12/2026, recopié ici comme TÉMOIN : un champ innocent sort à l'octet
// près comme d'elle.
const champCsvDHier = (valeur: string): string => {
  const propre = valeur.replace(/[\r\n]+/g, ' ').trim()
  return propre.includes(';') || propre.includes('"') ? `"${propre.replace(/"/g, '""')}"` : propre
}

describe('champCsvPourTableur', () => {
  it.each(DEBUTS_DE_FORMULE.filter((c) => c !== '\t' && c !== '\r'))('neutralise un texte qui commence par « %s »', (c) => {
    expect(champCsvPourTableur(`${c}1+1`)).toBe(`"'${c}1+1"`)
  })

  it('les formules connues : HYPERLINK, DDE, « +1+1 », « @SUM(1) », « -2+3 »', () => {
    expect(champCsvPourTableur('=HYPERLINK("https://exemple.invalid/?d="&A2;"Cliquez")'))
      .toBe('"\'=HYPERLINK(""https://exemple.invalid/?d=""&A2;""Cliquez"")"')
    expect(champCsvPourTableur("=cmd|' /C calc'!A0")).toBe(`"'=cmd|' /C calc'!A0"`)
    expect(champCsvPourTableur('+1+1')).toBe(`"'+1+1"`)
    expect(champCsvPourTableur('@SUM(1)')).toBe(`"'@SUM(1)"`)
    expect(champCsvPourTableur('-2+3')).toBe(`"'-2+3"`)
  })

  it('une tabulation ou un retour chariot en tête : rognés, et ce qui suit jugé (« \\t=1+1 » est neutralisé)', () => {
    expect(champCsvPourTableur('\t=1+1')).toBe(`"'=1+1"`)
    expect(champCsvPourTableur('\r=1+1')).toBe(`"'=1+1"`)
    expect(champCsvPourTableur('\r\n-5')).toBe(`"'-5"`)
    // Rien ne commence plus par une tabulation ni un retour chariot : un texte innocent derrière eux sort rogné, comme hier.
    expect(champCsvPourTableur('\tLoyer')).toBe('Loyer')
    expect(champCsvPourTableur('\rLoyer')).toBe('Loyer')
  })

  it('des blancs en tête ne cachent pas une formule, l’espace insécable comprise', () => {
    expect(champCsvPourTableur('   =1+1')).toBe(`"'=1+1"`)
    expect(champCsvPourTableur('\u00a0+1')).toBe(`"'+1"`)
  })

  it('un libellé de banque « -12,50 » écrit par un tiers est neutralisé, même s’il a la forme d’un montant', () => {
    expect(champCsvPourTableur('-12,50')).toBe(`"'-12,50"`)
  })

  it('un champ innocent sort à l’octet près comme de `champCsv` d’hier', () => {
    for (const v of ['', 'VIR SEPA LOYER', 'Libellé écriture', 'A;B', 'dit "oui"', 'ligne 1\nligne 2', '  rogné  ', '512000',
      '2026-01-05', 'Pièce citée — 1 + 2', "L'apostrophe", 'a=b', 'x-y', '12,50', '—tiret long']) {
      expect(champCsvPourTableur(v)).toBe(champCsvDHier(v))
    }
  })
})

describe('celluleCsvPourTableur et ligneCsvPourTableur', () => {
  it('un montant négatif composé par l’application reste un nombre', () => {
    expect(celluleCsvPourTableur(nombreCsv('-12,50'))).toBe('-12,50')
    expect(celluleCsvPourTableur(nombreCsv('0,00'))).toBe('0,00')
    expect(celluleCsvPourTableur(nombreCsv('1234'))).toBe('1234')
  })

  it('un « nombre » qui n’en a pas la forme tombe du côté fermé : il est traité en texte', () => {
    expect(celluleCsvPourTableur(nombreCsv('-2+3'))).toBe(`"'-2+3"`)
    expect(celluleCsvPourTableur(nombreCsv('=1'))).toBe(`"'=1"`)
    expect(celluleCsvPourTableur(nombreCsv('-1.5'))).toBe(`"'-1.5"`)
  })

  it('le TYPE décide : le même texte « -12,50 » est un nombre déclaré ou un texte neutralisé', () => {
    expect(ligneCsvPourTableur(['-12,50', nombreCsv('-12,50'), 'Loyer'])).toBe(`"'-12,50";-12,50;Loyer`)
  })
})

// ── LE SCANNER ──────────────────────────────────────────────────────────────────────────────────────────────────────────
//
// Il part de TOUT src/ (hors tests et src/test/) et y cherche trois marques d'un texte délimité : le doublement des guillemets
// (« '""' », la règle de la RFC 4180), une marque d'ordre UTF-8 (« \uFEFF », le caractère lui-même, « 0xfeff » — la règle des
// états que l'application ouvre dans Excel), une jointure par point-virgule, tabulation ou séparateur réglé. Un fichier marqué :
//  - importe `csvPourTableur` et compose ses lignes par lui seul (ni guillemets doublés, ni jointure à lui) ;
//  - ou figure ci-dessous, avec sa raison ET le nombre exact de ses marques (une marque de plus ou de moins est une faute) ;
//  - sinon, faute.
// Un plancher (le nombre d'états branchés) distingue « zéro faute » d'« aveugle ».

const MARQUES: readonly { nom: string; motif: RegExp }[] = [
  { nom: 'guillemets doublés', motif: /'""'/g },
  { nom: 'marque d’ordre', motif: /\\u[fF][eE][fF][fF]|\uFEFF|0x[fF][eE][fF][fF]/g },
  { nom: 'jointure', motif: /\.join\(\s*(?:';'|'\\t'|"\\t"|";"|sep\w*|separateur\w*|SEPARATEUR\w*)\s*\)/g },
]

/** Les fichiers qu'un PROGRAMME relit, fidèles à l'octet : ne pas les neutraliser, c'est leur contrat. */
const FIDELES_A_L_OCTET: Readonly<Record<string, { raison: string; marques: number }>> = {
  'src/lib/contactsExport.ts': {
    raison: 'la fiche d’un client, que l’import relit (aller-retour, contactsExport.test.ts) : une apostrophe ajoutée entrerait dans le nom',
    marques: 4,
  },
  'src/lib/profilDelimite.ts': { raison: 'le texte délimité vers un logiciel comptable, importé par lui : un texte ne change jamais', marques: 2 },
  'src/lib/fec.ts': { raison: 'le FEC (art. A47 A-1 du LPF), tabulé, que Test Compta Demat et le logiciel de l’expert-comptable relisent', marques: 3 },
  'src/lib/profilsDExport.ts': { raison: 'le FEC remis en forme pour ACD, que le logiciel importe', marques: 2 },
}

/** Les marques qui ne composent aucun fichier : une marque d'ordre LUE, une clé de comparaison. */
const HORS_D_UN_FICHIER: Readonly<Record<string, { raison: string; marques: number }>> = {
  'src/lib/acomptesDesFactures.ts': { raison: 'une clé de comparaison d’ensembles, jamais écrite', marques: 1 },
  'src/lib/journalDesExports.ts': { raison: 'l’empreinte d’une période, calculée sur les lignes du FEC, jamais téléchargée', marques: 1 },
  'src/lib/cdarRecu.ts': { raison: 'la marque d’ordre d’un message CDAR reçu, retirée à la lecture ; les morceaux d’un texte informatif reçu, joints sur une ligne rangée en base', marques: 2 },
  'src/lib/compteAuPlanGeneral.ts': { raison: 'la marque d’ordre d’un fichier lu, retirée', marques: 1 },
  'src/lib/releveOfxQif.ts': { raison: 'la marque d’ordre d’un relevé OFX ou QIF lu, retirée', marques: 1 },
  // Le 20/12/2026 (PRAT-OFX-Q1 (A)), la reconnaissance du format est sortie de releveOfxQif.ts dans une feuille que le dépôt du
  // praticien lit aussi : sa marque l'a suivie.
  'src/lib/formatOfxQif.ts': { raison: 'la marque d’ordre d’un relevé OFX ou QIF lu, retirée pour en reconnaître le format', marques: 1 },
  'src/lib/bordereauDeTeletransmission.ts': { raison: 'la marque d’ordre parmi les caractères invisibles ôtés du texte LU d’un bordereau, jamais écrite', marques: 1 },
  'src/lib/paquetDArchive.ts': { raison: 'la marque d’ordre de la piste d’audit, retirée pour juger qu’elle n’est pas vide', marques: 1 },
}

const MODULE = 'src/lib/csvPourTableur.ts'

function sources(racine: string): string[] {
  return readdirSync(racine).flatMap((nom) => {
    const chemin = join(racine, nom)
    if (statSync(chemin).isDirectory()) return chemin === join('src', 'test') ? [] : sources(chemin)
    if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) return []
    return [chemin]
  })
}

const sansCommentaires = (texte: string) => texte.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

function compter(texte: string): Record<string, number> {
  return Object.fromEntries(MARQUES.map((m) => [m.nom, texte.match(m.motif)?.length ?? 0]))
}

/** Les fautes d'un fichier : vide quand il est en règle. Pure, pour être éprouvée sur un défaut planté. */
function fautesDuFichier(chemin: string, source: string): string[] {
  if (chemin === MODULE) return []
  const texte = sansCommentaires(source)
  const fautes: string[] = []
  if (/\bchampCsv\b/.test(texte)) fautes.push(`${chemin} : \`champCsv\` n’existe plus, \`champCsvPourTableur\` le remplace`)
  const marques = compter(texte)
  const total = Object.values(marques).reduce((s, n) => s + n, 0)
  const importe = /from '(?:\.\.?\/)+(?:lib\/)?csvPourTableur'/.test(texte)
  if (importe) {
    if (!/\b(?:ligneCsvPourTableur|champCsvPourTableur|celluleCsvPourTableur)\(|\.map\(ligneCsvPourTableur\)/.test(texte)) {
      fautes.push(`${chemin} : importe csvPourTableur sans s’en servir`)
    }
    if (marques['guillemets doublés'] > 0 || marques.jointure > 0) {
      fautes.push(`${chemin} : un état pour un tableur compose encore ses lignes à la main (${JSON.stringify(marques)})`)
    }
    return fautes
  }
  if (total === 0) return fautes
  const liste = FIDELES_A_L_OCTET[chemin] ?? HORS_D_UN_FICHIER[chemin]
  if (liste === undefined) fautes.push(`${chemin} : un texte délimité qui ne passe pas par csvPourTableur ni ne se dit fidèle (${JSON.stringify(marques)})`)
  else if (liste.marques !== total) fautes.push(`${chemin} : ${total} marques, ${liste.marques} attendues — la liste est à revoir`)
  return fautes
}

describe('tout texte délimité de src/ passe par csvPourTableur, ou se dit fidèle à l’octet (scanner)', () => {
  const fichiers = sources('src').map((c) => c.split('\\').join('/'))
  const lus = fichiers.map((c) => ({ chemin: c, source: readFileSync(c, 'utf-8') }))

  it('aucune faute', () => {
    expect(lus.flatMap((f) => fautesDuFichier(f.chemin, f.source))).toEqual([])
  })

  it('le plancher : huit états branchés, dont la piste d’audit, les règlements et la DAS2 — sinon le scanner est aveugle', () => {
    const branches = lus.filter((f) => f.chemin !== MODULE && /from '(?:\.\.?\/)+(?:lib\/)?csvPourTableur'/.test(f.source)).map((f) => f.chemin)
    expect(branches.length).toBeGreaterThanOrEqual(8)
    for (const c of ['src/lib/pisteAudit.ts', 'src/lib/reglements.ts', 'src/lib/etatDas2.ts']) expect(branches).toContain(c)
    expect(lus.length).toBeGreaterThan(500)
  })

  it('chaque fichier des deux listes existe et porte encore ses marques (aucune ligne périmée)', () => {
    for (const chemin of [...Object.keys(FIDELES_A_L_OCTET), ...Object.keys(HORS_D_UN_FICHIER)]) {
      const f = lus.find((x) => x.chemin === chemin)
      expect(f, chemin).toBeDefined()
      expect(Object.values(compter(sansCommentaires(f!.source))).reduce((s, n) => s + n, 0), chemin).toBeGreaterThan(0)
    }
  })

  it('éprouvé par des défauts plantés', () => {
    // Un état neuf qui compose son CSV à la main, avec sa propre règle des guillemets.
    const aLaMain = "export const csv = (l: string[][]) => '\\uFEFF' + l.map((c) => c.map((v) => v.includes(';') ? `\"${v.replace(/\"/g, '\"\"')}\"` : v).join(';')).join('\\r\\n')"
    expect(fautesDuFichier('src/lib/etatNeuf.ts', aLaMain)).toHaveLength(1)
    // Un état branché qui garde une jointure à lui.
    const branche = "import { ligneCsvPourTableur } from './csvPourTableur'\nconst a = ligneCsvPourTableur(['x'])\nconst b = ['y', 'z'].join(';')"
    expect(fautesDuFichier('src/lib/etatBranche.ts', branche)).toHaveLength(1)
    // Une page qui joint par tabulation.
    expect(fautesDuFichier('src/pages/Neuve.tsx', "const t = ['a', 'b'].join('\\t')")).toHaveLength(1)
    // Un séparateur réglé.
    expect(fautesDuFichier('src/lib/autre.ts', 'const t = v.join(separateur)')).toHaveLength(1)
    // L'ancien nom revenu.
    expect(fautesDuFichier('src/lib/x.ts', "import { champCsv } from './pisteAudit'")).toHaveLength(1)
    // Un fichier fidèle dont le nombre de marques change.
    expect(fautesDuFichier('src/lib/fec.ts', "a.join('\\t')")).toHaveLength(1)
    // Un fichier sans marque n'est pas une faute.
    expect(fautesDuFichier('src/lib/rien.ts', 'export const a = 1')).toEqual([])
  })
})
