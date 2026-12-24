// LE NUMÉRO DE SÉCURITÉ SOCIALE DANS LA LECTURE D'UN DOCUMENT : UN COMPTE, JAMAIS LE NUMÉRO (PATIENT-DOC-Q1 (A), préparé le
// 24/12/2026 ; HISTORIQUE.md, « 24/12/2026 — RELECTURE ADVERSE : AUCUNE DONNÉE DE PATIENT SOUS L'ACCÈS DU PREMIER PRATICIEN »).
// Une feuille de soins, une ordonnance, un décompte de mutuelle ou un état des paiements nominatif, déposés par un praticien de
// santé, passaient par Textract puis par le modèle de citation, et leur texte lu se gardait (`piece_textes_ocr`, le stockage) :
// BOR6 ne reconnaît que le bordereau de télétransmission, et l'application n'est pas hébergée pour des données de santé (RGPD.md
// § 8.7). Ce module reconnaît, dans les lignes que Textract rend, un numéro d'inscription au répertoire (NIR) à clé juste — le
// numéro que ces documents portent presque toujours — ; extract-piece le copie (numeroDeSecuriteSocialeCopie.test.ts) et s'en
// sert, sa constante `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` levée, pour refuser le document APRÈS Textract et AVANT le modèle.
//
// LES SOURCES : la forme et ses bornes, le cahier technique de la DSN (GIP-MDS, net-entreprises.fr, version 2022.1, rubrique
// S21.G00.30.001, p. 158-159, et ses contrôles CCH-13 et CCH-16) ; les numéros provisoires des Cpam, qui commencent par 7 ou 8, le
// même cahier et la fiche « Veillez à la bonne identification de vos salariés » (net-entreprises.fr, octobre 2014) ; la clé, 97
// moins le reste de la division par 97, l'exemple de l'INSEE (insee.fr, « Le numéro d'inscription au répertoire », 1 21 12 77 131
// 232, clé 50). La Corse lue 19 (2A) et 18 (2B) pour la clé est la convention partout répandue, qu'aucune page publique de
// l'INSEE ni de net-entreprises consultée n'écrit : fausse, elle ne ferait que manquer un numéro né en Corse, jamais en inventer
// un. Les sexes 3 et 4 qu'on lit parfois n'ont aucune source publique : refusés. CCH-11 (2A, 2B, 20 et 96 selon l'année de
// naissance) ne s'applique pas : il veut l'année sur quatre chiffres, qu'un numéro ne porte pas.
//
// LES FAUX POSITIFS, MESURÉS (numeroDeSecuriteSociale.test.ts, graine fixe) : sur une suite quelconque de quinze chiffres, la
// clé seule passe une fois sur cent (une valeur sur cent est la bonne : 01 à 97 pour un corps donné) ; la forme du cahier de la
// DSN (le sexe, le mois, le département, la commune et le rang) divise encore par trois et demi — trois sur mille. Ce qui fait
// descendre bien plus bas, c'est la DISPOSITION : un numéro groupé comme il s'imprime (1 85 05 78 006 084 36) n'arrive jamais par
// hasard ; seule une suite isolée d'exactement quinze chiffres (ou treize, puis la clé) se juge à ces trois sur mille. Sur les
// textes fictifs du dépôt (relevés, factures, exemples de facture électronique), aucun.
//
// CE QU'IL NE VOIT PAS, dit plutôt que laissé croire : un numéro écrit à la main, ou mal lu (une lettre pour un chiffre) ; un
// numéro coupé sur deux lignes de la lecture, ou dont chaque case est une ligne ; un numéro sans sa clé (treize chiffres seuls) ;
// une disposition qui n'est pas l'une des quatre du bloc ; un document qui ne porte aucun numéro (une ordonnance n'en porte pas
// toujours). Et il reconnaît aussi le numéro du praticien lui-même, sur ses propres documents (indemnités journalières,
// attestations, bulletins de paie) : c'est un numéro de sécurité sociale, la règle (A) le refuse comme un autre.
//
// Un module PUR : ni base, ni horloge, ni journal ; il n'importe rien.

// ── DÉBUT COPIE numeroDeSecuriteSociale ─────────────────────────────────────────────────────────────────────────────────
// LE NUMÉRO DE SÉCURITÉ SOCIALE DANS UNE LECTURE (PATIENT-DOC-Q1 (A)). Ce bloc est copié À L'IDENTIQUE dans extract-piece, qui
// refuse, sa constante levée, le document dont la lecture porte un numéro d'inscription au répertoire (NIR) à clé juste ;
// numeroDeSecuriteSocialeCopie.test.ts compare la copie au caractère près et l'exécute contre l'original. Rien n'en sort qu'un
// compte : jamais un numéro, ni un morceau de ligne qu'un journal porterait.
//
// La forme (cahier technique de la DSN, GIP-MDS, 2022.1, rubrique S21.G00.30.001) : SAAMMDDCCCNNN, puis la clé, 97 moins le reste
// de la division du nombre par 97. S vaut 1 ou 2, ou 7 ou 8 pour un numéro provisoire d'une Cpam ; MM, 01 à 12, 20, 30 à 42 ou 50
// à 99 ; DD, 01 à 99, ou 2A et 2B, lus 19 et 18 pour la clé ; CCC et NNN, 001 à 999 ; jamais plus de cinq 9 à la fin du corps,
// ce qui écarte aussi 1999999999999 et 2999999999999 (CCH-13, CCH-16).
//
// Quatre dispositions, et elles seules, chacune isolée de ce qui l'entoure : les quinze caractères d'un bloc ; les treize du
// corps, puis la clé après une espace ou un tiret ; les sept groupes 1, 2, 2, 2, 3, 3 et 2 séparés par une même espace, un même
// point ou un même tiret (la clé, aussi après « - ») ; les cases d'un formulaire, un caractère par case séparé d'une espace. Une
// suite collée à une autre par un trait d'union, une barre, un point ou une virgule (une référence, un montant) n'est pas un
// numéro ; des cases dans une suite plus longue de chiffres isolés non plus.

/** Le corps de treize caractères (2A et 2B compris) et sa clé de deux chiffres : un NIR à clé juste ? */
function nirAClefJuste(corps: string, cle: string): boolean {
  if (!/^[1278]\d{4}(?:\d{2}|2[AB])\d{6}$/.test(corps) || !/^\d{2}$/.test(cle)) return false
  const mois = Number(corps.slice(3, 5))
  if (!((mois >= 1 && mois <= 12) || mois === 20 || (mois >= 30 && mois <= 42) || mois >= 50)) return false
  const departement = corps.slice(5, 7)
  if (departement === "00" || corps.slice(7, 10) === "000" || corps.slice(10, 13) === "000" || /9{6}$/.test(corps)) return false
  const chiffres = corps.slice(0, 5) + (departement === "2A" ? "19" : departement === "2B" ? "18" : departement) + corps.slice(7)
  let reste = 0
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97
  return Number(cle) === 97 - reste
}

/** Une suite de lettres ou de chiffres d'une ligne, et ce qui la sépare de la précédente (ou du début de la ligne). */
interface Morceau { texte: string; avant: string }

/** Les morceaux d'une ligne, et ce qui suit le dernier. Toute espace vaut une espace, tout tiret un trait d'union. */
function morceauxDeLaLigne(ligne: string): { morceaux: Morceau[]; queue: string } {
  // « º » et « ª », que l'écriture « Nº » colle au numéro, séparent comme « ° ».
  const texte = ligne.replace(/\s/g, " ").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[ºª]/g, " ")
  const morceaux: Morceau[] = []
  let fin = 0
  for (const m of texte.matchAll(/[\p{L}\p{N}]+/gu)) {
    const debut = m.index ?? 0
    morceaux.push({ texte: m[0], avant: texte.slice(fin, debut) })
    fin = debut + m[0].length
  }
  return { morceaux, queue: texte.slice(fin) }
}

/** Ce qui colle deux morceaux en un seul nombre ou une seule référence : un seul signe, sans espace. */
const LIEN = /^[-/._,'’]$/
/** Ce qui peut précéder la clé : une à trois espaces, ou un tiret entouré ou non d'une espace. */
const AVANT_LA_CLE = /^(?: {1,3}| ?- ?)$/
const UN_CHIFFRE = /^\d$/

/** Les numéros des morceaux d'une ligne, ajoutés à `vus` (corps et clé, jamais rendus) ; vrai dès qu'un est trouvé. */
function relever(morceaux: readonly Morceau[], queue: string, vus: Set<string>): boolean {
  const n = morceaux.length
  const apres = (j: number) => (j + 1 < n ? morceaux[j + 1].avant : queue)
  // Isolé : ni collé par un lien au morceau d'avant ou d'après.
  const isole = (i: number, j: number) => !(i > 0 && LIEN.test(morceaux[i].avant)) && !(j + 1 < n && LIEN.test(apres(j)))
  const garder = (corps: string, cle: string) => {
    if (!nirAClefJuste(corps, cle)) return false
    vus.add(corps + cle)
    return true
  }
  let trouve = false
  for (let i = 0; i < n; i++) {
    const t = morceaux[i].texte
    // Les quinze caractères d'un bloc.
    if (t.length === 15 && isole(i, i) && garder(t.slice(0, 13), t.slice(13))) trouve = true
    // Le corps, puis la clé.
    if (t.length === 13 && i + 1 < n && AVANT_LA_CLE.test(morceaux[i + 1].avant) && isole(i, i + 1)
      && garder(t, morceaux[i + 1].texte)) trouve = true
    // Les sept groupes, sous un même séparateur.
    if (t.length === 1 && i + 6 < n) {
      const groupes = morceaux.slice(i, i + 7)
      const separateur = groupes[1].avant
      if ((separateur === " " || separateur === "." || separateur === "-")
        && groupes.map((g) => g.texte.length).join() === "1,2,2,2,3,3,2"
        && groupes.slice(2, 6).every((g) => g.avant === separateur)
        && (groupes[6].avant === separateur || AVANT_LA_CLE.test(groupes[6].avant)) && isole(i, i + 6)
        && garder(groupes.slice(0, 6).map((g) => g.texte).join(""), groupes[6].texte)) trouve = true
    }
    // Les cases d'un formulaire : treize caractères isolés, puis la clé en deux cases ou d'un bloc ; ni précédés ni suivis d'un
    // chiffre isolé (une suite plus longue n'est pas un numéro).
    if (t.length === 1 && i + 13 < n && !(i > 0 && morceaux[i].avant === " " && UN_CHIFFRE.test(morceaux[i - 1].texte))) {
      const cases = morceaux.slice(i, i + 13)
      if (cases.every((c, k) => c.texte.length === 1 && (k === 0 || c.avant === " "))) {
        const corps = cases.map((c) => c.texte).join("")
        const k = i + 13
        const enDeuxCases = k + 1 < n && morceaux[k].texte.length === 1 && morceaux[k + 1].texte.length === 1
          && morceaux[k + 1].avant === " "
        const fin = enDeuxCases ? k + 1 : k
        const cle = enDeuxCases ? morceaux[k].texte + morceaux[k + 1].texte : morceaux[k].texte
        if (AVANT_LA_CLE.test(morceaux[k].avant) && isole(i, fin)
          && !(fin + 1 < n && apres(fin) === " " && UN_CHIFFRE.test(morceaux[fin + 1].texte))
          && garder(corps, cle)) trouve = true
      }
    }
  }
  return trouve
}

/** Le nombre de numéros de sécurité sociale DISTINCTS, à clé juste, que portent ces lignes de lecture ; jamais lesquels. */
export function nombreDeNumerosDeSecuriteSociale(lignes: readonly string[]): number {
  const vus = new Set<string>()
  for (const ligne of lignes) {
    const { morceaux, queue } = morceauxDeLaLigne(ligne)
    relever(morceaux, queue, vus)
  }
  return vus.size
}

/** Vrai dès que ces lignes de lecture portent un numéro de sécurité sociale à clé juste. */
export function porteUnNumeroDeSecuriteSociale(lignes: readonly string[]): boolean {
  const vus = new Set<string>()
  for (const ligne of lignes) {
    const { morceaux, queue } = morceauxDeLaLigne(ligne)
    if (relever(morceaux, queue, vus)) return true
  }
  return false
}
// ── FIN COPIE numeroDeSecuriteSociale ───────────────────────────────────────────────────────────────────────────────────
