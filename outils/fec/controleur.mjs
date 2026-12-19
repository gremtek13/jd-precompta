// LE CONTRÔLEUR INDÉPENDANT DU FEC (relecture adverse du 02/12/2026) — il juge un fichier des écritures comptables comme un
// expert-comptable ou l'outil de la DGFiP le jugerait, SANS AUCUNE FONCTION DE L'APPLICATION : rien d'ici n'importe src/, et
// rien de src/ ne doit s'y glisser (un contrôleur qui partage le code qu'il juge partage ses défauts). Ses règles se tirent de
// l'article A47 A-1 du livre des procédures fiscales (Légifrance, LEGIARTI000027804775 et suivants : I, les dix-huit
// informations et leur ordre ; II, le fichier à plat, séparateur tabulation ou barre verticale, l'en-tête ; III, les dates
// AAAAMMJJ, les montants à virgule sans séparateur de milliers ; VIII, 7°, les vingt-deux informations d'un BNC en trésorerie),
// du plan comptable général (règlement ANC n° 2014-03 consolidé au 1er janvier 2026, art. 1111-1, 1121-1 et 1131-1 : le cadre, les
// comptes à trois chiffres et leurs subdivisions) et de la
// notice de la déclaration n° 2035-A (cerfa 11176, les lignes BA à BR et CH). Pour ACD : le jeu Windows-1252 (code page 1252,
// cinq octets non attribués 0x81, 0x8D, 0x8F, 0x90, 0x9D), et l'archive ZIP (APPNOTE de PKWARE, le répertoire central).
//
//     node outils/fec/controleur.mjs fec <FEC.txt> [<exercice AAAA>]
//     node outils/fec/controleur.mjs acd <FEC ACD.txt> <archive.zip> <longueur des comptes> [<exercice AAAA>]
//     node outils/fec/controleur.mjs confronter <FEC.txt> <reference.json>      (reference.json : outils/fec/exportDemonstration.mts)
//
// Chaque contrôle rend des FAUTES (le fichier n'est pas conforme) et des REMARQUES (ce qu'un lecteur verrait sans que la règle
// le refuse). Gardé par src/lib/controleurDuFec.test.ts, qui le fait tourner sur le FEC fictif et y plante des défauts.

export const ENTETE_18 = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum',
  'CompAuxLib', 'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise']
export const ENTETE_22 = [...ENTETE_18, 'DateRglt', 'ModeRglt', 'NatOp', 'IdClient']

const MONTANT = /^\d+,\d{2}$/
const OCTETS_NON_ATTRIBUES_1252 = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d])
// Le haut de Windows-1252 (0x80 à 0x9F), tel que le publie l'Unicode Consortium (MAPPINGS/VENDORS/MICSFT/WINDOWS/CP1252.TXT).
const HAUT_1252 = [0x20ac, null, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, null, 0x017d, null,
  null, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, null, 0x017e, 0x0178]

/** Une date AAAAMMJJ du calendrier, ou nul. */
export function dateLue(t) {
  if (!/^\d{8}$/.test(t)) return null
  const a = Number(t.slice(0, 4)), m = Number(t.slice(4, 6)), j = Number(t.slice(6, 8))
  const d = new Date(Date.UTC(a, m - 1, j))
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? t : null
}
/** Un montant « 1234,56 » en centimes entiers, ou nul. */
export function centimes(t) {
  if (!MONTANT.test(t)) return null
  const [e, c] = t.split(',')
  return Number(e) * 100 + Number(c)
}
const euros = (c) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`

/** Le texte d'un fichier : UTF-8 strict (sans BOM, qui se dit), ou Windows-1252 strict. */
export function decoder(octets, encodage) {
  const fautes = []
  if (encodage === 'utf-8') {
    if (octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) fautes.push('le fichier commence par une marque d’ordre des octets (BOM)')
    try { return { texte: new TextDecoder('utf-8', { fatal: true }).decode(octets), fautes } } catch {
      return { texte: null, fautes: [...fautes, 'le fichier n’est pas de l’UTF-8 valide'] }
    }
  }
  let texte = ''
  for (let i = 0; i < octets.length; i++) {
    const b = octets[i]
    if (OCTETS_NON_ATTRIBUES_1252.has(b)) { fautes.push(`octet ${i} : 0x${b.toString(16)} n’est attribué à aucun caractère en Windows-1252`); continue }
    texte += String.fromCharCode(b >= 0x80 && b <= 0x9f ? HAUT_1252[b - 0x80] : b)
  }
  return { texte, fautes }
}

// Le plan comptable général consolidé au 1er janvier 2026 (règlement ANC n° 2014-03, anc.gouv.fr, « PCG--1er-janvier-2026.pdf ») :
// les comptes à deux chiffres des classes 1 à 7 (le cadre de l'art. 1111-1, avec le 36 et le 38 que l'art. 1121-1 ouvre « le cas
// échéant ») et les 261 comptes à trois chiffres de l'art. 1121-1. Le plan de 2026 n'a plus de 79 (« - » au cadre), ni de 19, 24,
// 25, 30, 54 à 57, 73 ; la classe 8 (« comptes spéciaux ») ne porte pas d'écriture du FEC. RECOPIÉS du relevé de
// src/lib/compteAuPlanGeneral.ts, jamais importés (le contrôleur ne partage rien avec l'application) : controleurDuFec.test.ts
// confronte les deux listes, une différence est une faute du test.
export const COMPTES_A_DEUX_CHIFFRES_PCG = new Set(('10 11 12 13 14 15 16 17 18 20 21 22 23 26 27 28 29 31 32 33 34 35 36 37 38 39 40 41 42 '
  + '43 44 45 46 47 48 49 50 51 52 53 58 59 60 61 62 63 64 65 66 67 68 69 70 71 72 74 75 76 77 78').split(' '))
export const RACINES_PCG = new Set(('101 102 104 105 106 107 108 109 110 119 120 129 131 139 143 145 148 151 152 161 162 163 164 165 166 167 '
  + '168 169 171 174 178 181 186 187 188 201 203 205 206 207 208 211 212 213 214 215 218 229 231 232 237 238 261 262 266 267 268 269 271 '
  + '272 273 274 275 276 277 278 279 280 281 282 290 291 292 293 296 297 321 322 326 331 335 341 345 351 355 358 391 392 393 394 395 397 '
  + '401 403 404 405 408 409 411 413 416 418 419 421 422 424 425 426 427 428 431 437 438 439 441 442 444 445 446 447 448 449 451 455 456 '
  + '457 458 462 464 465 467 468 471 474 475 476 477 478 481 486 487 488 491 495 496 502 503 504 505 506 507 508 509 511 512 517 518 519 '
  + '521 522 523 524 590 601 602 603 604 605 606 607 608 609 611 612 613 614 615 616 617 618 619 621 622 623 624 625 626 627 628 629 631 '
  + '633 635 637 638 641 644 645 646 647 648 649 651 653 654 655 656 657 658 661 664 665 666 667 668 672 678 681 686 687 691 695 696 698 '
  + '699 701 702 703 704 705 706 707 708 709 713 721 722 741 742 747 751 752 753 754 755 756 757 758 761 762 763 764 765 766 767 768 772 '
  + '778 781 786 787').split(' '))

/**
 * Le jugement des trois premiers chiffres d'un compte (art. A47 A-1, champ 5 : « respectant les normes du plan comptable
 * français ») : 'faute' hors des classes 1 à 7 ou hors du cadre ; 'remarque' pour une racine que l'art. 1121-1 ne nomme pas
 * — une subdivision que l'entité a pu ouvrir (art. 1131-1), à vérifier ; nul sinon, le zéro terminal d'un compte du cadre
 * (530, 580) valant regroupement (art. 1131-2).
 */
export function compteAuPlan(compte) {
  const racine = compte.slice(0, 3)
  if (!/^[1-7]/.test(racine) || !COMPTES_A_DEUX_CHIFFRES_PCG.has(racine.slice(0, 2))) return 'faute'
  if (RACINES_PCG.has(racine) || racine[2] === '0') return null
  return 'remarque'
}

/**
 * Le contrôle d'un FEC (article A47 A-1). `options` : `encodage` ('utf-8' ou 'windows-1252'), `exercice` (l'année civile que
 * le fichier couvre, ou nul), `fin` (la fin de ligne attendue, '\r\n' par défaut).
 */
export function controlerLeFec(octets, options = {}) {
  const fautes = []
  const remarques = []
  const { texte, fautes: fautesDEncodage } = decoder(octets, options.encodage ?? 'utf-8')
  fautes.push(...fautesDEncodage)
  if (texte === null) return { fautes, remarques, lignes: [], entete: [], ecritures: 0, vingtDeux: false }
  const fin = options.fin ?? '\r\n'
  if (fin === '\r\n' && /[^\r]\n/.test(texte)) fautes.push('une fin de ligne LF seule dans un fichier en CRLF')
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(texte)) fautes.push('un caractère de contrôle dans le texte')
  const brutes = texte.split(fin)
  if (brutes[brutes.length - 1] === '') brutes.pop()
  const entete = brutes[0].split('\t')
  const vingtDeux = entete.length === 22
  const attendu = vingtDeux ? ENTETE_22 : ENTETE_18
  if (entete.join('|') !== attendu.join('|')) fautes.push(`l’en-tête n’est pas celui de l’article A47 A-1 (${entete.length} champs : ${entete.join(', ')})`)
  const col = Object.fromEntries(attendu.map((n, i) => [n, i]))
  const lignes = []
  for (const [n, brute] of brutes.slice(1).entries()) {
    const numero = n + 2
    const c = brute.split('\t')
    if (c.length !== attendu.length) { fautes.push(`ligne ${numero} : ${c.length} champs au lieu de ${attendu.length}`); continue }
    const v = (nom) => c[col[nom]]
    const ici = `ligne ${numero} (${v('EcritureNum')})`
    for (const nom of ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'PieceRef', 'PieceDate', 'EcritureLib', 'ValidDate']) {
      if (v(nom).trim() === '') fautes.push(`${ici} : ${nom} vide`)
      else if (v(nom) !== v(nom).trim()) remarques.push(`${ici} : ${nom} porte des espaces en tête ou en fin`)
    }
    for (const nom of ['EcritureDate', 'PieceDate', 'ValidDate']) if (v(nom) !== '' && dateLue(v(nom)) === null) fautes.push(`${ici} : ${nom} « ${v(nom)} » n’est pas une date AAAAMMJJ`)
    const debit = centimes(v('Debit')), credit = centimes(v('Credit'))
    if (debit === null || credit === null) { fautes.push(`${ici} : un montant n’a pas la forme 1234,56 (« ${v('Debit')} », « ${v('Credit')} »)`); continue }
    if (debit === 0 && credit === 0) fautes.push(`${ici} : ligne à zéro`)
    if (debit !== 0 && credit !== 0) fautes.push(`${ici} : débit et crédit à la fois`)
    if (!/^\d+$/.test(v('CompteNum')) || v('CompteNum').length < 3) fautes.push(`${ici} : CompteNum « ${v('CompteNum')} » n’est pas un compte numérique d’au moins trois chiffres`)
    else if (compteAuPlan(v('CompteNum')) === 'faute') fautes.push(`${ici} : CompteNum ${v('CompteNum')} n’est dans aucun chapitre du plan comptable général (classes 1 à 7, cadre de l’art. 1111-1 au 1er janvier 2026)`)
    else if (compteAuPlan(v('CompteNum')) === 'remarque') remarques.push(`${ici} : CompteNum ${v('CompteNum')} : la racine ${v('CompteNum').slice(0, 3)} n’est pas un compte de l’art. 1121-1 — une subdivision ouverte par l’entité (art. 1131-1), à vérifier`)
    if ((v('CompAuxNum') === '') !== (v('CompAuxLib') === '')) fautes.push(`${ici} : CompAuxNum et CompAuxLib vont ensemble`)
    if ((v('EcritureLet') === '') !== (v('DateLet') === '')) fautes.push(`${ici} : EcritureLet et DateLet vont ensemble`)
    if (v('DateLet') !== '' && dateLue(v('DateLet')) === null) fautes.push(`${ici} : DateLet n’est pas une date`)
    if ((v('Montantdevise') === '') !== (v('Idevise') === '')) fautes.push(`${ici} : Montantdevise et Idevise vont ensemble`)
    if (dateLue(v('ValidDate')) && dateLue(v('EcritureDate')) && v('ValidDate') < v('EcritureDate')) remarques.push(`${ici} : validée (${v('ValidDate')}) avant sa date (${v('EcritureDate')})`)
    if (options.exercice && dateLue(v('EcritureDate')) && v('EcritureDate').slice(0, 4) !== String(options.exercice)) fautes.push(`${ici} : EcritureDate ${v('EcritureDate')} hors de l’exercice ${options.exercice}`)
    if (vingtDeux) {
      if (v('DateRglt') !== '' && dateLue(v('DateRglt')) === null) fautes.push(`${ici} : DateRglt n’est pas une date`)
      if (v('NatOp').trim() === '') fautes.push(`${ici} : NatOp vide (VIII, 7°)`)
    }
    lignes.push({ numero, journal: v('JournalCode'), journalLib: v('JournalLib'), ecriture: v('EcritureNum'), date: v('EcritureDate'), compte: v('CompteNum'),
      compteLib: v('CompteLib'), pieceRef: v('PieceRef'), pieceDate: v('PieceDate'), libelle: v('EcritureLib'), debit, credit, champs: c })
  }

  // Les écritures : lignes contiguës, une date, un journal, équilibrées au centime.
  const parEcriture = new Map()
  let precedente = null
  for (const l of lignes) {
    const cle = `${l.journal}|${l.ecriture}`
    if (parEcriture.has(cle) && precedente !== cle) fautes.push(`écriture ${l.ecriture} du journal ${l.journal} : ses lignes ne se suivent pas (ligne ${l.numero})`)
    if (!parEcriture.has(cle)) parEcriture.set(cle, [])
    parEcriture.get(cle).push(l)
    precedente = cle
  }
  const parNumeroSeul = new Map()
  for (const [cle, ls] of parEcriture) {
    const num = cle.split('|')[1]
    parNumeroSeul.set(num, (parNumeroSeul.get(num) ?? 0) + 1)
    const solde = ls.reduce((s, l) => s + l.debit - l.credit, 0)
    if (solde !== 0) fautes.push(`écriture ${num} (${ls[0].journal}) : déséquilibrée de ${euros(solde)}`)
    if (new Set(ls.map((l) => l.date)).size > 1) fautes.push(`écriture ${num} (${ls[0].journal}) : plusieurs dates`)
    if (new Set(ls.map((l) => l.pieceRef)).size > 1) remarques.push(`écriture ${num} (${ls[0].journal}) : plusieurs PieceRef`)
    if (ls.length < 2) fautes.push(`écriture ${num} (${ls[0].journal}) : une seule ligne`)
  }
  for (const [num, n] of parNumeroSeul) if (n > 1) fautes.push(`le numéro ${num} sert à ${n} écritures de journaux différents`)

  // Une PieceRef désigne UNE pièce justificative : l'article A47 A-1, I, lui donne « la date de la pièce justificative »
  // (PieceDate), une seule. Dans un journal, deux PieceDate sous une même PieceRef, ce sont deux pièces que la référence
  // confond — le lecteur ne sait plus laquelle ouvrir, et l'archive n'en porte qu'un fichier. Les MONTANTS ne se jugent pas :
  // une pièce payée en plusieurs règlements fait légitimement plusieurs écritures de montants différents sous sa référence
  // (le FEC d'un BNC en trésorerie écrit une écriture par règlement). Deux pièces confondues d'un même jour ne se voient pas
  // ici : elles ont la même PieceDate.
  const datesParReference = new Map()
  for (const l of lignes) {
    if (l.pieceRef.trim() === '' || dateLue(l.pieceDate) === null) continue
    const cle = `${l.journal}\t${l.pieceRef}`
    if (!datesParReference.has(cle)) datesParReference.set(cle, new Set())
    datesParReference.get(cle).add(l.pieceDate)
  }
  for (const [cle, dates] of datesParReference) {
    const [journal, reference] = cle.split('\t')
    if (dates.size > 1) fautes.push(`journal ${journal} : la PieceRef ${reference} désigne des pièces de dates différentes (${[...dates].sort().join(', ')})`)
  }

  // Les journaux : un libellé chacun, équilibrés, numérotés sans trou dans l'ordre chronologique.
  const journaux = new Map()
  for (const l of lignes) {
    const j = journaux.get(l.journal) ?? { libelles: new Set(), solde: 0, ecritures: [] }
    j.libelles.add(l.journalLib)
    j.solde += l.debit - l.credit
    if (j.ecritures[j.ecritures.length - 1]?.num !== l.ecriture) j.ecritures.push({ num: l.ecriture, date: l.date })
    journaux.set(l.journal, j)
  }
  for (const [code, j] of journaux) {
    if (j.libelles.size > 1) fautes.push(`journal ${code} : plusieurs libellés (${[...j.libelles].join(', ')})`)
    if (j.solde !== 0) fautes.push(`journal ${code} : déséquilibré de ${euros(j.solde)}`)
    // Le rang de chaque écriture : la partie numérique de fin de son numéro (« BQ00012 » → 12, « 12 » → 12).
    const rangs = j.ecritures.map((e) => Number(/(\d+)$/.exec(e.num)?.[1] ?? NaN))
    if (rangs.some((r) => Number.isNaN(r))) { fautes.push(`journal ${code} : un numéro d’écriture sans partie numérique`); continue }
    if (options.numerotation !== 'globale') {
      rangs.forEach((r, i) => { if (i > 0 && r !== rangs[i - 1] + 1) fautes.push(`journal ${code} : la numérotation saute de ${j.ecritures[i - 1].num} à ${j.ecritures[i].num}`) })
      if (rangs[0] !== 1 && code !== 'AN') remarques.push(`journal ${code} : la numérotation commence à ${j.ecritures[0].num}`)
    }
    j.ecritures.forEach((e, i) => { if (i > 0 && e.date < j.ecritures[i - 1].date) fautes.push(`journal ${code} : ${e.num} (${e.date}) précède ${j.ecritures[i - 1].num} (${j.ecritures[i - 1].date}) dans le temps`) })
  }
  if (options.numerotation === 'globale') {
    // Une numérotation unique pour tout le fichier (l'export ACD) : 1, 2, 3… dans l'ordre du fichier.
    const ordre = [...parEcriture.values()].map((ls) => Number(ls[0].ecriture))
    ordre.forEach((r, i) => { if (r !== i + 1) fautes.push(`l’écriture de rang ${i + 1} porte le numéro ${r}`) })
  }
  // La caisse (comptes 53) ne se lit jamais créditrice en fin de journée : des espèces sorties qui ne sont jamais entrées
  // (PCG art. 941-53 ; le premier regard d'un vérificateur sur un brouillard de caisse).
  const parJour = new Map()
  for (const l of lignes) if (l.compte.startsWith('53')) parJour.set(l.date, (parJour.get(l.date) ?? 0) + l.debit - l.credit)
  let caisse = 0
  for (const jour of [...parJour.keys()].sort()) {
    caisse += parJour.get(jour)
    if (caisse < 0) { fautes.push(`la caisse est créditrice de ${euros(-caisse)} le ${jour}`); break }
  }
  const total = lignes.reduce((s, l) => ({ debit: s.debit + l.debit, credit: s.credit + l.credit }), { debit: 0, credit: 0 })
  if (total.debit !== total.credit) fautes.push(`le fichier est déséquilibré : débit ${euros(total.debit)}, crédit ${euros(total.credit)}`)
  return { fautes, remarques, lignes, entete, ecritures: parEcriture.size, vingtDeux, journaux: [...journaux.keys()], total }
}

/** Les noms des fichiers d'une archive ZIP, lus de son répertoire central (APPNOTE 4.3.12, 4.3.16). */
export function nomsDeLArchive(zip) {
  const vue = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  let fin = -1
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) if (vue.getUint32(i, true) === 0x06054b50) { fin = i; break }
  if (fin < 0) throw new Error('archive sans fin de répertoire central')
  const n = vue.getUint16(fin + 10, true)
  let p = vue.getUint32(fin + 16, true)
  const noms = []
  for (let k = 0; k < n; k++) {
    if (vue.getUint32(p, true) !== 0x02014b50) throw new Error('répertoire central illisible')
    const longueur = vue.getUint16(p + 28, true), extra = vue.getUint16(p + 30, true), commentaire = vue.getUint16(p + 32, true)
    noms.push(new TextDecoder().decode(zip.subarray(p + 46, p + 46 + longueur)))
    p += 46 + longueur + extra + commentaire
  }
  return noms
}

/**
 * L'export ACD : le FEC remis en forme (Windows-1252 strict, numérotation unique, comptes à la longueur choisie, journaux en
 * lettres et chiffres) et son archive (le fichier d'écritures, puis un justificatif par PieceRef « date-empreinte », un pour un).
 */
export function controlerLExportAcd(octetsDuFec, octetsDuZip, nomDuFec, longueur, exercice = null) {
  const fec = controlerLeFec(octetsDuFec, { encodage: 'windows-1252', exercice, numerotation: 'globale' })
  const fautes = [...fec.fautes]
  const remarques = [...fec.remarques]
  for (const l of fec.lignes) {
    if (l.compte.length !== longueur) fautes.push(`ligne ${l.numero} : le compte ${l.compte} n’a pas ${longueur} caractères`)
    if (!/^[A-Za-z0-9]+$/.test(l.journal)) fautes.push(`ligne ${l.numero} : le journal « ${l.journal} » n’est pas fait de lettres et de chiffres`)
  }
  const noms = nomsDeLArchive(octetsDuZip)
  if (noms[0] !== nomDuFec) fautes.push(`l’archive ne commence pas par le fichier d’écritures (${noms[0]})`)
  const fichiers = noms.slice(1)
  const parReference = new Map()
  for (const f of fichiers) {
    const reference = f.replace(/\.[a-z0-9]+$/, '')
    if (f.includes('/') || f === reference) fautes.push(`fichier « ${f} » : pas un nom « PieceRef.extension » à la racine`)
    parReference.set(reference, (parReference.get(reference) ?? 0) + 1)
  }
  for (const [r, n] of parReference) if (n > 1) fautes.push(`la PieceRef ${r} a ${n} fichiers dans l’archive`)
  const references = new Set(fec.lignes.map((l) => l.pieceRef))
  for (const r of parReference.keys()) if (!references.has(r)) fautes.push(`le fichier ${r} ne correspond à aucune PieceRef du FEC`)
  const neutres = [...references].filter((r) => /^\d{8}-[0-9a-f]{8}$/.test(r))
  const sansFichier = neutres.filter((r) => !parReference.has(r))
  if (sansFichier.length > 0) fautes.push(`${sansFichier.length} PieceRef de pièce sans fichier dans l’archive (${sansFichier.slice(0, 5).join(', ')}…)`)
  return { ...fec, fautes, remarques, fichiers: fichiers.length, piecesDuFec: neutres.length }
}

// ── La confrontation à la 2035 (notice de la 2035-A, cadre 2 ; PCG, classes 6 et 7) ──────────────────────────────────────
// Le compte (préfixe le plus long) → la ligne de la 2035-A où sa charge ou son produit se déclare, d'après la notice : 60 achats
// (BA) ; 6132 locations immobilières (BF) ; 6135 locations mobilières (BG) ; 615, 616, 622, 6061 (BH : entretien, assurances,
// honoraires, énergie) ; 6251 et 6257 (BJ : déplacements, réceptions) ; 625 autres et 618, 623, 626, 628, 6181 (BM : frais
// divers de gestion) ; 627 et 661 (BN : frais financiers) ; 641 (BB) ; 645, 647 (BC) ; 646 (BK) ; 63511 (JY : la contribution
// économique territoriale, ligne 12) ; 635 autres, 637 (BS) ; 658, 67 (BP) ;
// 68 (CH, les dotations) ; 70 (AA), 75 et 77 (AF), 76 (AE).
const POSTES = [
  ['6061', 'BH'], ['60', 'BA'], ['6132', 'BF'], ['6135', 'BG'], ['613', 'BF'], ['615', 'BH'], ['616', 'BH'], ['622', 'BH'],
  ['6251', 'BJ'], ['6257', 'BM'], ['625', 'BJ'], ['618', 'BM'], ['623', 'BM'], ['626', 'BM'], ['628', 'BM'], ['627', 'BN'], ['661', 'BN'],
  ['641', 'BB'], ['645', 'BC'], ['647', 'BC'], ['646', 'BK'], ['63511', 'JY'], ['635', 'BS'], ['637', 'BS'], ['658', 'BP'], ['67', 'BP'], ['68', 'CH'],
  ['70', 'AA'], ['75', 'AF'], ['77', 'AF'], ['76', 'AE'],
]
export function posteDuCompte(compte) {
  let retenu = null
  for (const [prefixe, poste] of POSTES) if (compte.startsWith(prefixe) && (retenu === null || prefixe.length > retenu[0].length)) retenu = [prefixe, poste]
  return retenu?.[1] ?? null
}

/**
 * Les totaux du FEC (hors à-nouveaux) contre les cases de la 2035 et le solde du relevé au 31/12. `cases` : les montants de la
 * 2035 en euros ; `banque` : le compte de banque et le solde du relevé. La CSG déductible (BV) n'a pas de compte en trésorerie
 * (la CSG-CRDS entière au compte de l'exploitant) : elle s'ajoute aux charges du FEC pour faire BR, et se dit.
 */
export function confronterA2035(fec, cases, banque) {
  const ecarts = []
  const parPoste = new Map()
  const horsPoste = new Map()
  for (const l of fec.lignes) {
    if (l.journal === 'AN') continue
    if (!/^[67]/.test(l.compte)) continue
    const poste = posteDuCompte(l.compte)
    const net = l.compte.startsWith('7') ? l.credit - l.debit : l.debit - l.credit
    if (poste === null) horsPoste.set(l.compte, (horsPoste.get(l.compte) ?? 0) + net)
    else parPoste.set(poste, (parPoste.get(poste) ?? 0) + net)
  }
  for (const [compte, net] of horsPoste) ecarts.push(`le compte ${compte} (${euros(net)}) n’a pas de ligne de la 2035-A connue du contrôleur`)
  const enCentimes = (x) => Math.round((x ?? 0) * 100)
  const lignes = []
  for (const poste of ['AA', 'AE', 'AF', 'BA', 'BB', 'BC', 'BD', 'JY', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP', 'BS', 'CH']) {
    const duFec = parPoste.get(poste) ?? 0
    const de2035 = enCentimes(cases[poste])
    lignes.push({ poste, fec: euros(duFec), declaration: euros(de2035), ecart: euros(de2035 - duFec) })
    if (duFec !== de2035) ecarts.push(`${poste} : FEC ${euros(duFec)}, 2035 ${euros(de2035)}`)
  }
  const charges = [...parPoste].filter(([p]) => /^B|^JY$/.test(p)).reduce((s, [, v]) => s + v, 0)
  const bv = enCentimes(cases.BV)
  if (charges + bv !== enCentimes(cases.BR)) ecarts.push(`BR : charges du FEC ${euros(charges)} + BV ${euros(bv)} ≠ ${euros(enCentimes(cases.BR))}`)
  const recettes = (parPoste.get('AA') ?? 0) + (parPoste.get('AE') ?? 0) + (parPoste.get('AF') ?? 0)
  const resultat = recettes - charges - bv - (parPoste.get('CH') ?? 0)
  const declare = enCentimes(cases.CP) - enCentimes(cases.CR)
  // Le résultat de la 2035 (CP ou CR) porte aussi les plus-values et les divers à réintégrer ou à déduire (CA à CN) : le FEC
  // ne les connaît pas ; on ne confronte que quand ils sont nuls.
  const autres = ['CB', 'CC', 'CD', 'CF', 'CG', 'CK', 'CL', 'CM'].reduce((s, k) => s + enCentimes(cases[k]), 0)
  if (autres === 0 && resultat !== declare) ecarts.push(`résultat : FEC ${euros(resultat)} (moins BV), 2035 ${euros(declare)}`)
  let soldeBanque = null
  if (banque) {
    soldeBanque = fec.lignes.filter((l) => l.compte === banque.compte).reduce((s, l) => s + l.debit - l.credit, 0)
    const releve = enCentimes(banque.releve)
    if (soldeBanque !== releve) ecarts.push(`banque ${banque.compte} au 31/12 : FEC ${euros(soldeBanque)}, relevé ${euros(releve)}`)
  }
  return { ecarts, lignes, recettes: euros(recettes), charges: euros(charges), bv: euros(bv), resultat: euros(resultat), soldeBanque: soldeBanque === null ? null : euros(soldeBanque) }
}

// ── La ligne de commande ───────────────────────────────────────────────────────────────────────────────────────────────
const principal = typeof process !== 'undefined' && process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (principal) {
  const { readFileSync } = await import('node:fs')
  const { basename } = await import('node:path')
  const [mode, a, b, c, d] = process.argv.slice(2)
  const dire = (r) => {
    console.log(`${r.lignes?.length ?? 0} lignes, ${r.ecritures ?? 0} écritures, journaux ${(r.journaux ?? []).join(' ')}${r.fichiers !== undefined ? `, ${r.fichiers} justificatifs pour ${r.piecesDuFec} PieceRef de pièce` : ''}`)
    console.log(`fautes : ${r.fautes.length}`); for (const f of r.fautes.slice(0, 40)) console.log(`  ${f}`)
    console.log(`remarques : ${r.remarques.length}`); for (const f of r.remarques.slice(0, 20)) console.log(`  ${f}`)
    process.exitCode = r.fautes.length > 0 ? 1 : 0
  }
  if (mode === 'fec') dire(controlerLeFec(new Uint8Array(readFileSync(a)), { exercice: b ? Number(b) : null }))
  else if (mode === 'acd') dire(controlerLExportAcd(new Uint8Array(readFileSync(a)), new Uint8Array(readFileSync(b)), basename(a), Number(c), d ? Number(d) : null))
  else if (mode === 'confronter') {
    const ref = JSON.parse(readFileSync(b, 'utf8'))
    const fec = controlerLeFec(new Uint8Array(readFileSync(a)), { exercice: ref.annee })
    const r = confronterA2035(fec, ref.declaration.cases, { compte: ref.banque, releve: ref.soldeReleve3112[0] })
    for (const l of r.lignes) console.log(`  ${l.poste} : FEC ${l.fec}, 2035 ${l.declaration}`)
    console.log(`recettes ${r.recettes}, charges ${r.charges} + BV ${r.bv}, résultat ${r.resultat}, banque ${r.soldeBanque}`)
    console.log(`écarts : ${r.ecarts.length}`); for (const e of r.ecarts) console.log(`  ${e}`)
    process.exitCode = r.ecarts.length > 0 ? 1 : 0
  } else { console.error('Usage : node outils/fec/controleur.mjs fec|acd|confronter …'); process.exitCode = 2 }
}
