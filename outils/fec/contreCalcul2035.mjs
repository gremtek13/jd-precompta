// LE CONTRE-CALCUL INDÉPENDANT DE LA 2035-A ET DE LA 2035-B (lot du 18/12/2026) — la déclaration d'un BNC en TRÉSORERIE,
// EXONÉRÉ de TVA, recalculée case par case depuis deux entrées seulement : le FEC de l'exercice (dix-huit ou vingt-deux champs)
// et un petit fichier de FAITS hors du FEC (les lignes du formulaire de chaque compte, la CSG-CRDS payée, le registre des
// immobilisations, les véhicules au barème, les saisies du cabinet). RIEN D'ICI N'IMPORTE src/ : un contre-calcul qui partage le
// code qu'il juge partage ses défauts. Il ne prend au contrôleur du FEC (controleur.mjs, indépendant lui aussi) que la lecture
// du fichier.
//
//     node outils/fec/contreCalcul2035.mjs <FEC.txt> <faits.json> [<cases de l'application.json>]
//
// LES SOURCES, LUES LE 18/12/2026, citées à chaque règle par leur lettre :
//   [N]  notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr), renvois (1) à (26) des annexes 2035-A-SD et 2035-B-SD ;
//   [F]  formulaires 2035-A-SD et 2035-B-SD 2026 (revenus 2025, cerfa 11176), le libellé et la case de chaque ligne ;
//   [CGI93]   CGI, art. 93, 1 : recettes encaissées et dépenses payées (le régime « recettes-dépenses ») ; 2° : les amortissements
//             « effectués suivant les règles applicables en matière de bénéfices industriels et commerciaux » ;
//   [AMT]     BOI-BIC-AMT-20-20-30-20120912, § 210 (le temps couru s'apprécie en jours pour le linéaire), § 220 et § 330 (les
//             exemples chiffrés sur une année de 360 jours) ; PCG, art. 214-13 (l'amortissement commence à la mise en service) ;
//   [BAR]     BOI-BAREME-000001-20230720, § 5 (le montant calculé au barème majoré de 20 % pour un véhicule électrique, CGI ann. IV,
//             art. 6 B, II), § 7 (les tableaux n'ont qu'un caractère indicatif), § 10 (automobiles), III (cyclomoteurs, § 20 ;
//             cylindrées de plus de 50 cm³) ; art. 6 B de l'annexe IV dans sa rédaction de l'arrêté du 27/03/2023, reconduit sans
//             revalorisation pour les revenus 2023, 2024 et 2025 ;
//   [CSG]     CGI, art. 154 quinquies, II : de la CSG sur les revenus d'activité (9,2 points), 6,8 points sont déductibles ; la
//             CRDS (0,5 point) ne l'est pas — la part déductible de la CSG-CRDS payée est donc 6,8 / 9,7 ; [N] ligne 14 et renvoi (13) ;
//   [DEP]     BOI-BNC-BASE-40-10-20260722 (lu le 19/12/2026), § 260 : les dépenses professionnelles doivent « avoir été
//             effectivement acquittées au titre de l'année d'imposition » ; § 110 : celles qui ne l'ont pas été ne sont pas
//             déductibles, « la constitution de provisions ne peut pas être admise » ; § 300 : sauf cessation ou décès ;
//   [ARR]     BOI-IR-LIQ-20-20-40-20180704, § 50 (CGI, art. 1657, 1) : l'euro le plus proche, 0,50 € compté pour 1 — appliqué à la
//             2035 par décision du cabinet (2035-ARRONDI-Q2 (A), 14/12/2026 : la notice n'en dit rien).
//   [PV]      LA SORTIE D'UN BIEN DU REGISTRE (lot du 19/12/2026) : CGI, art. 93 quater, I (les plus et moins-values d'un BNC suivent
//             les art. 39 duodecies à 39 quindecies) ; art. 39 duodecies, 2 et 3 ; BOI-BNC-BASE-30-30-10 (lu le 19/12/2026 dans sa
//             version du 03/02/2016, la seule que le site rendait ; la version en vigueur date du 04/07/2018) : § 20 (court terme : un
//             bien acquis ou créé depuis moins de deux ans ; au-delà, « dans la mesure où [la plus-value] correspond à des
//             amortissements déduits pour l'assiette de l'impôt »), § 40 (la moins-value d'un bien amortissable est à court terme
//             « quelle que soit la durée de [sa] détention »), § 60 (le long terme, le reste), § 80 (une compensation générale par
//             année), § 90 (la plus-value nette à court terme s'ajoute au bénéfice), § 120 (la moins-value nette s'en retranche) ;
//   [SD]      formulaire 2035-SD 2026, cadre II, « Plus ou moins-value à court terme (à reporter ligne CB ou CK de l'annexe 2035-B) » ;
//             [F] ligne 35 (CB), ligne 42 (CK), ligne 43 (CL) dont CQ « plus-values à court terme exonérées (art. 151 septies…) », et
//             au cadre 8 DE, les sommes réintégrées au revenu brut social, que [N] renvoi (26) ajoute ; la ligne 6 de la 2035-A n'est
//             pas le prix de cession (la plus-value le porte) ;
//   [VNC]     la valeur nette d'un bien : son prix de revient moins les amortissements pratiqués ([N], le tableau de détermination
//             des plus et moins-values du cadre II) ; ils courent jusqu'à la VEILLE de la sortie (le BOFiP compte cinq mois pour
//             une cession au 1er juin, BOI-BNC-BASE-30-20, § 90) ; la part professionnelle seule d'un bien mixte (même § 100) ;
//   [151S]    CGI, art. 151 septies : l'exonération, totale ou partielle, est un CHOIX du déclarant, qui s'applique au net de chaque
//             terme (BOI-BIC-PVMV-40-10-10-30, § 130) : l'outil reçoit le taux retenu dans les faits, il ne le calcule pas ;
//   [ANC]     règlement ANC n° 2022-06 (le plan comptable des exercices ouverts depuis le 1er janvier 2025) : 657, la valeur comptable
//             des immobilisations cédées ; 757, le produit de leurs cessions ; 462, la créance sur cession. Ces comptes ne sont
//             pas des lignes de la 2035 : la sortie y entre par CB ou CK, recalculée des faits ; le FEC les confronte.
//
// CE QUE L'OUTIL NE FAIT PAS (il le dit dans `horsDuChamp`) : les amortissements déduits d'un véhicule plafonné (art. 39, 4) ou
// sous le barème, l'étalement de la plus-value nette à court terme (art. 39 quaterdecies), les conditions de l'art. 151 septies
// (le taux retenu se reçoit), la page 1 de la 2035-SD (le long terme se calcule, aucune case de la 2035-B ne le porte), le plafond
// de l'art. 39, 4 et la part personnelle d'un véhicule aux frais réels (CC), les plafonds Madelin de l'art. 154 bis, II, les
// déductions des médecins de secteur I (DF, DG, DH), l'engagement (créances-dettes), la TVA d'un redevable (BD, CX à CZ),
// l'annexe 2035-E. Ce que le cabinet saisit (CB à CM, DE, DB, les « dont » de CL) se reçoit dans les faits et se reporte tel quel.

import { controlerLeFec, ENTETE_22 } from './controleur.mjs'

const COLONNE_NATOP = ENTETE_22.indexOf('NatOp')

// ── Le formulaire [F] ──────────────────────────────────────────────────────────────────────────────────────────────────
// Les rubriques d'une ligne de charge ou de produit : la case qui la porte (une case à ligne propre, ou le total groupé BH, BJ,
// BM), et la case « dont » qu'elle alimente AUSSI (BW, BZ, BU, BY), ou DB pour les indemnités journalières comptées en AF.
export const RUBRIQUES = {
  AA: { cadre: 'recettes', ligne: '1' }, AB: { cadre: 'recettes', ligne: '2', aDeduire: true }, AC: { cadre: 'recettes', ligne: '3', aDeduire: true },
  AE: { cadre: 'recettes', ligne: '5' }, AF: { cadre: 'recettes', ligne: '6' },
  BA: { cadre: 'depenses', ligne: '8' }, BB: { cadre: 'depenses', ligne: '9' }, BC: { cadre: 'depenses', ligne: '10' },
  BD: { cadre: 'depenses', ligne: '11' }, JY: { cadre: 'depenses', ligne: '12' }, BS: { cadre: 'depenses', ligne: '13' },
  BV: { cadre: 'depenses', ligne: '14' }, BF: { cadre: 'depenses', ligne: '15' }, BG: { cadre: 'depenses', ligne: '16' },
  BH: { cadre: 'depenses', ligne: '17 à 22' }, BJ: { cadre: 'depenses', ligne: '23 et 24' }, BK: { cadre: 'depenses', ligne: '25' },
  BM: { cadre: 'depenses', ligne: '26 à 30' }, BN: { cadre: 'depenses', ligne: '31' }, BP: { cadre: 'depenses', ligne: '32' },
  CH: { cadre: 'resultat', ligne: '41' },
}
/** Un code de ligne des faits ou d'une NatOp : la case porteuse et la case « dont » (ou DB) qu'il alimente aussi. */
export const CODES_DE_LIGNE = {
  ...Object.fromEntries(Object.keys(RUBRIQUES).map((c) => [c, { porteuse: c, aussi: null }])),
  BW: { porteuse: 'BG', aussi: 'BW' }, // [N] renvoi (9) : les redevances de collaboration, comprises en BG
  BZ: { porteuse: 'BK', aussi: 'BZ' }, BU: { porteuse: 'BK', aussi: 'BU' }, // [N] renvoi (13), [F] ligne 25
  BY: { porteuse: 'BM', aussi: 'BY' }, // [F] ligne 29
  IJ: { porteuse: 'AF', aussi: 'DB' }, // [N] renvois (5) et (25) : les indemnités journalières comprises en AF, retirées du revenu brut social
}

const cle = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// Le libellé imprimé de chaque ligne [F], tel qu'une NatOp à vingt-deux champs l'écrit après « — » (LPF, art. A47 A-1, VIII, 7° :
// la nature de l'opération). Puis les orthographes que l'application écrit et qui ne sont pas l'imprimé : ÉCARTS DÉCLARÉS
// (FEC22F-Q2 : la ligne 10 sans « (parts patronale et ouvrière) », la ligne 21 en « des rétrocessions », « Frais de déplacements »
// sans ligne sûre entre 23 et 24 — la case BJ est la même), et les postes propres des cases « dont ».
const LIBELLES_IMPRIMES = [
  ['Recettes encaissées y compris les remboursements de frais', 'AA'], ['Débours payés pour le compte des clients', 'AB'],
  ['Honoraires rétrocédés', 'AC'], ['Produits financiers', 'AE'], ['Gains divers', 'AF'], ['Achats', 'BA'],
  ['Salaires nets et avantages en nature', 'BB'], ['Charges sociales sur salaires (parts patronale et ouvrière)', 'BC'],
  ['Taxe sur la valeur ajoutée', 'BD'], ['Contribution économique territoriale', 'JY'], ['Autres impôts', 'BS'],
  ['Contribution sociale généralisée déductible', 'BV'], ['Loyer et charges locatives', 'BF'], ['Location de matériel et de mobilier', 'BG'],
  ['Entretien et réparations', 'BH'], ['Personnel intérimaire', 'BH'], ['Petit outillage', 'BH'], ['Chauffage, eau, gaz, électricité', 'BH'],
  ['Honoraires ne constituant pas les rétrocessions', 'BH'], ["Primes d'assurances", 'BH'], ['Frais de véhicules', 'BJ'],
  ['Autres frais de déplacements', 'BJ'], ['Charges sociales personnelles', 'BK'], ['Frais de réception, de représentation et de congrès', 'BM'],
  ['Fournitures de bureau, frais de documentation, de correspondance et de téléphone', 'BM'], ["Frais d'actes et de contentieux", 'BM'],
  ['Cotisations syndicales et professionnelles', 'BY'], ['Autres frais divers de gestion', 'BM'], ['Frais financiers', 'BN'],
  ['Pertes diverses', 'BP'], ['Dotation aux amortissements', 'CH'],
]
const ORTHOGRAPHES_DE_L_APPLICATION = [
  ['Charges sociales sur salaires', 'BC', 'FEC22F-Q2'], ['Honoraires ne constituant pas des rétrocessions', 'BH', 'FEC22F-Q2'],
  ['Frais de déplacements', 'BJ', 'FEC22F-Q2'], ['Redevances de collaboration', 'BW', '2035S1'], ['Cotisations facultatives Madelin', 'BZ', '2035S1'],
  ["Plan d'épargne retraite", 'BU', '2035S1'], ['Indemnités journalières', 'IJ', '2035S-Q3 (A)'],
]
const CODE_PAR_LIBELLE = new Map([...LIBELLES_IMPRIMES, ...ORTHOGRAPHES_DE_L_APPLICATION].map(([l, c]) => [cle(l), c]))
const RENVOI_PAR_LIBELLE = new Map(ORTHOGRAPHES_DE_L_APPLICATION.map(([l, , r]) => [cle(l), r]))

/** Le code de ligne que dit une NatOp « <nature> — <libellé de la ligne> », ou nul. */
export function codeDeLaNatOp(natOp) {
  const i = natOp.indexOf(' — ')
  if (i < 0) return null
  return CODE_PAR_LIBELLE.get(cle(natOp.slice(i + 3))) ?? null
}

// ── L'arithmétique, en centimes entiers ────────────────────────────────────────────────────────────────────────────────
/** a × n / d au centime, le demi vers l'infini (le signe de a), en BigInt. */
function prorata(a, n, d) {
  const s = a < 0 ? -1n : 1n
  const x = BigInt(Math.abs(a)) * BigInt(n)
  return Number(s * ((2n * x + BigInt(d)) / (2n * BigInt(d))))
}
/** [ARR] L'euro le plus proche, 0,50 compté pour 1, un négatif comme sa valeur absolue. Le résultat en euros. */
export function aLEuro(centimes) {
  const e = Math.floor((Math.abs(centimes) + 50) / 100)
  return centimes < 0 && e !== 0 ? -e : e
}
const enCentimes = (euros) => {
  if (typeof euros !== 'number' || !Number.isFinite(euros)) throw new Error(`Montant illisible dans les faits : ${euros}`)
  return Math.round(euros * 100)
}
const euros = (c) => `${c < 0 ? '−' : ''}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`

// ── Le barème kilométrique [BAR] ───────────────────────────────────────────────────────────────────────────────────────
// Coefficients en millièmes d'euro par kilomètre, forfaits en euros ; trois tranches : [jusqu'à, coefficient, forfait].
const voiture = (a, b, f, c) => [[5000, a, 0], [20000, b, f], [Infinity, c, 0]]
const deuxRoues = (a, b, f, c) => [[3000, a, 0], [6000, b, f], [Infinity, c, 0]]
const BAREME_DE_L_ARRETE_DU_27_03_2023 = {
  voiture: [[3, voiture(529, 316, 1065, 370)], [4, voiture(606, 340, 1330, 407)], [5, voiture(636, 357, 1395, 427)],
    [6, voiture(665, 374, 1457, 447)], [Infinity, voiture(697, 394, 1515, 470)]],
  moto: [[2, deuxRoues(395, 99, 891, 248)], [5, deuxRoues(468, 82, 1158, 275)], [Infinity, deuxRoues(606, 79, 1583, 343)]],
  cyclomoteur: [[Infinity, deuxRoues(315, 79, 711, 198)]],
}
// Les millésimes connus. 2026 n'est pas publié (l'arrêté viendra au printemps 2027) : la table de 2025 n'y vaut que par la
// décision du cabinet (septembre 2026, lib/baremeKilometrique.ts, `BAREME_2026`), un ÉCART DÉCLARÉ que le résultat dit.
const BAREMES = { 2023: BAREME_DE_L_ARRETE_DU_27_03_2023, 2024: BAREME_DE_L_ARRETE_DU_27_03_2023, 2025: BAREME_DE_L_ARRETE_DU_27_03_2023 }
const BAREME_2026_SUR_DECISION = BAREME_DE_L_ARRETE_DU_27_03_2023

/** L'indemnité d'un véhicule au barème, en centimes, ou un refus. Le kilométrage est un entier de kilomètres. */
export function indemniteKilometrique(annee, v) {
  const table = BAREMES[annee] ?? (annee === 2026 ? BAREME_2026_SUR_DECISION : null)
  if (!table) return { refus: `aucun barème kilométrique connu pour ${annee}` }
  const lignes = table[v.type]
  if (!lignes) return { refus: `type de véhicule inconnu du barème : ${v.type}` }
  if (!Number.isInteger(v.km) || v.km < 0) return { refus: `kilométrage illisible : ${v.km}` }
  const puissance = v.type === 'cyclomoteur' ? 0 : v.puissance
  if (v.type !== 'cyclomoteur' && (!Number.isInteger(puissance) || puissance < 1)) return { refus: `puissance fiscale illisible : ${v.puissance}` }
  const tranches = lignes.find(([max]) => puissance <= max)[1]
  const [, coef, forfait] = tranches.find(([max]) => v.km <= max)
  // En dixièmes de centime : km × millièmes d'euro, plus le forfait.
  const dixiemes = v.km * coef + forfait * 1000
  // [BAR] § 5 : pour un véhicule électrique, le MONTANT calculé est majoré de 20 % — pas les coefficients arrondis des tables.
  const centimes = v.electrique ? prorata(dixiemes, 12, 100) : prorata(dixiemes, 1, 10)
  return { centimes }
}

// ── Les dotations aux amortissements [CGI93] 2°, [AMT] ─────────────────────────────────────────────────────────────────
// Linéaire, prorata temporis depuis la mise en service, les jours en mois de trente jours (l'année de 360 jours des exemples de
// [AMT]), le jour de mise en service compris (PCG, art. 214-13 : l'amortissement commence à la date de début de consommation
// des avantages). L'exemple du § 220 de [AMT] compte 15 jours du 15 au 31 décembre : il ne compte pas le premier jour. ÉCART
// DÉCLARÉ, une journée d'annuité la première année (voir `ECARTS_DECLARES`). LE CUMUL S'ARRONDIT, PAS L'ANNUITÉ : convention de
// l'application (CLAUDE.md, « Dotations »), qui rend la somme des dotations égale à la valeur ; aucune source ne fixe l'arrondi.
const rang360 = (date) => {
  const [a, m, j] = date.split('-').map(Number)
  return a * 360 + (m - 1) * 30 + Math.min(j, 30) - 1
}
function cumulAuSoir(bien, rang) {
  const valeur = enCentimes(bien.valeur)
  const service = rang360(bien.miseEnService)
  const total = 360 * bien.duree
  if (!bien.cumulRepris) return prorata(valeur, Math.min(Math.max(rang - service + 1, 0), total), total)
  // Le cumul de l'ancien tableau, au jour qu'il dit, puis la valeur nette répartie sur les jours qui restent du plan (EXP58-Q5,
  // la décision de l'expert-comptable du 17/11/2026 : le plan continué depuis l'ancien tableau).
  const repris = enCentimes(bien.cumulRepris.montant)
  const rangRepris = rang360(bien.cumulRepris.au)
  if (rang <= rangRepris) return null
  const debut = Math.max(rangRepris + 1, service)
  const restants = Math.max(service + total - debut, 1)
  return repris + prorata(valeur - repris, Math.min(Math.max(rang - debut + 1, 0), restants), restants)
}
/** [VNC] Le rang du dernier jour amorti d'un bien sorti : la veille de la sortie, le jour de la sortie exclu. Dans la
 *  représentation à 360 jours de l'outil (`rang360`), le jour de la sortie occupe son rang ; tout ce qui le précède est amorti. */
const rangDeLaVeille = (date) => rang360(date) - 1
/** La dotation d'un bien pour l'exercice, en centimes : arrêtée à la veille de sa sortie, nulle après elle. */
export function dotationDeLExercice(bien, annee) {
  let dernier = rang360(`${annee}-12-31`)
  if (bien.sortie) {
    const veille = rangDeLaVeille(bien.sortie.date)
    if (veille <= rang360(`${annee - 1}-12-31`)) return 0
    dernier = Math.min(dernier, veille)
  }
  const fin = cumulAuSoir(bien, dernier)
  const debut = bien.cumulRepris && rang360(`${annee - 1}-12-31`) <= rang360(bien.cumulRepris.au)
    ? enCentimes(bien.cumulRepris.montant) : cumulAuSoir(bien, rang360(`${annee - 1}-12-31`))
  if (fin === null || debut === null) return 0
  return fin - debut
}

// ── La sortie d'un bien [PV], [VNC] ────────────────────────────────────────────────────────────────────────────────────
/** Le même jour deux ans plus tard ; un 29 février donne le 1er mars (aucun 29 février deux ans après). */
export function deuxAnsApres(date) {
  const [a, m, j] = date.split('-').map(Number)
  const bissextile = (x) => (x % 4 === 0 && x % 100 !== 0) || x % 400 === 0
  if (m === 2 && j === 29 && !bissextile(a + 2)) return `${a + 2}-03-01`
  return `${a + 2}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`
}
const fraction = (f, quoi) => {
  if (f === undefined || f === null) return { numerateur: 1, denominateur: 1 }
  if (!Number.isInteger(f.numerateur) || !Number.isInteger(f.denominateur) || f.denominateur <= 0 || f.numerateur < 0 || f.numerateur > f.denominateur) {
    throw new Error(`${quoi} illisible dans les faits : ${JSON.stringify(f)}`)
  }
  return f
}
/**
 * Le résultat de la sortie d'un bien, en centimes : la valeur nette (bien entier), les amortissements pratiqués jusqu'à la veille,
 * la plus ou moins-value professionnelle, et sa part à court terme et à long terme.
 */
export function resultatDeLaSortie(bien) {
  const s = bien.sortie
  if (!s) throw new Error('Ce bien ne sort pas.')
  if (s.baseDeductible !== undefined || (s.anneesSousBareme ?? []).length > 0) {
    return { refus: 'les amortissements déduits d’un véhicule plafonné ou sous le barème ne se recalculent pas ici' }
  }
  const valeur = enCentimes(bien.valeur)
  const repris = bien.cumulRepris ? enCentimes(bien.cumulRepris.montant) : null
  const veille = rangDeLaVeille(s.date)
  const auSoir = cumulAuSoir(bien, veille)
  // Sorti dans les années de l'ancien tableau : le cumul repris est tout ce qu'on sait de ses amortissements.
  const pratiques = auSoir === null ? repris : auSoir
  const vnc = valeur - pratiques
  const prix = enCentimes(s.prix)
  const qp = fraction(s.quotePart, 'la quote-part professionnelle')
  // [VNC] la part professionnelle seule, sur le résultat (BOI-BNC-BASE-30-20, § 100) ; les amortissements déduits, de même.
  const resultat = prorata(prix - vnc, qp.numerateur, qp.denominateur)
  // [PV] § 20 : les amortissements « déduits pour l'assiette de l'impôt » — ce que chaque exercice a déduit, sa dotation à sa part
  // professionnelle, au centime, exercice par exercice (une 2035 par année) ; le cumul repris compte comme déduit, sauf la part
  // que le cabinet en dit ; d'un bien mixte, l'ancien tableau ne dit pas ce qui a été déduit : sans la part dite, pas de partage.
  let deduits = 0
  let premiere = Number((bien.miseEnService).slice(0, 4))
  if (repris !== null) {
    if (s.deduitsDuCumulRepris !== undefined) deduits = enCentimes(s.deduitsDuCumulRepris)
    else if (qp.numerateur === qp.denominateur) deduits = repris
    else deduits = null
    premiere = Math.max(premiere, Number(bien.cumulRepris.au.slice(0, 4)) + 1)
  }
  if (deduits !== null) for (let annee = premiere; annee <= Number(s.date.slice(0, 4)); annee++) deduits += prorata(dotationDeLExercice(bien, annee), qp.numerateur, qp.denominateur)
  const acquis = bien.acquisition ?? bien.miseEnService
  const deuxAns = s.date >= deuxAnsApres(acquis)
  // [PV] § 40 : une moins-value d'un bien amortissable, à court terme ; § 20 : moins de deux ans, tout à court terme ; au-delà,
  // à court terme à hauteur des amortissements déduits, le reste à long terme (§ 60).
  const partage = resultat > 0 && deuxAns
  if (partage && deduits === null) return { refus: 'un bien mixte repris avec son cumul : la part déduite de ce cumul n’est pas dite, elle décide du court terme' }
  const courtTerme = partage ? Math.min(resultat, deduits) : resultat
  return { vnc, pratiques, prix, resultat, deduits, deuxAns, courtTerme, longTerme: resultat - courtTerme }
}

// ── Les écarts déclarés ────────────────────────────────────────────────────────────────────────────────────────────────
// Une règle où l'application suit une DÉCISION écrite (du cabinet ou de l'expert-comptable) plutôt que la lecture la plus stricte
// de la source : l'outil la suit aussi, ou la dit, et la renvoie à son récit (HISTORIQUE.md, sous le titre donné).
export const ECARTS_DECLARES = [
  { id: 'arrondi', cases: ['toutes'], regle: 'l’euro le plus proche, 0,50 compté pour 1, chaque case alimentée arrondie seule et les totaux refaits sur les arrondis', renvoi: '2035-ARRONDI-Q2 (A) → « QUATRE RÉPONSES ÉCRITES : L’ARRONDI DE LA 2035 »' },
  { id: 'cfp-curps', cases: ['BS', 'BK'], regle: 'la CFP et la CURPS de l’échéance de l’Urssaf en « Autres impôts » (ligne 13), hors de BK', renvoi: 'EXP58-Q6 → « EXP58-Q6 ET EXP58-Q7 : LA PART « AUTRES IMPÔTS » D’UNE ÉCHÉANCE »' },
  { id: 'bareme-2026', cases: ['BJ'], regle: 'le barème des revenus 2025 appliqué à 2026, faute de publication', renvoi: 'décision du cabinet de septembre 2026 (lib/baremeKilometrique.ts, BAREME_2026)' },
  { id: 'cumul-arrondi', cases: ['CH'], regle: 'le cumul d’amortissement s’arrondit au centime, la dotation est l’écart de deux cumuls', renvoi: 'CLAUDE.md, « Dotations » → « LES DOTATIONS AUX AMORTISSEMENTS S’ÉCRIVENT »' },
  { id: 'jour-de-mise-en-service', cases: ['CH'], regle: 'le jour de mise en service compté (PCG, art. 214-13) quand l’exemple du § 220 de BOI-BIC-AMT-20-20-30 ne le compte pas', renvoi: 'lib/amortissements.ts, `amortissementCumuleCentimes` ; question CC2035-Q3' },
  { id: 'orthographes-natop', cases: ['BC', 'BH', 'BJ'], regle: 'trois NatOp hors de l’imprimé (ligne 10, ligne 21, « Frais de déplacements »)', renvoi: 'FEC22F-Q2 → « FEC22F : LE FEC FICTIF DE L’ÉPREUVE DU FICHIER »' },
  { id: 'dont-ajustes', cases: ['BW', 'BT', 'BZ', 'BU', 'BY'], regle: 'à l’euro, l’euro de trop retiré du « dont » que l’arrondi a le plus relevé quand les « dont » arrondis dépassent leur porteuse ; l’outil, lui, le dit en remarque sans rien retirer', renvoi: '« LA 2035 : LES CASES « DONT », LA PRÉVISIONNELLE REMPLACÉE ET LE PDF D’UN MILLÉSIME (2035S1, S2 ET S6) » (`ajusterLesDontArrondis`)' },
  { id: 'bt-onglet-cotisations', cases: ['BT'], regle: 'BT ne compte que les échéances de l’onglet Cotisations ; une charge sous le poste générique « Charges sociales personnelles » reste en BK sans nature', renvoi: '2035S-Q2 (A) → « LA 2035 : LES CASES « DONT », LA PRÉVISIONNELLE REMPLACÉE ET LE PDF D’UN MILLÉSIME (2035S1, S2 ET S6) »' },
]

// ── Le contre-calcul ───────────────────────────────────────────────────────────────────────────────────────────────────
// BE, le « dont » de CH (renvoi (20)) : les incorporels d'un fonds ; une part, qui ne change aucun total.
const CASES_SAISIES = ['CB', 'CC', 'CD', 'CG', 'BE', 'CK', 'CL', 'CM', 'DE', 'DB']
// [N] renvoi (26) : les « dont » de CL que le revenu brut social reprend.
const DONT_DE_CL_RENDUS = ['CS', 'AW', 'CU', 'CI', 'DG', 'DH', 'CO', 'CJ']
const DONT_DE_CL = ['CS', 'CT', 'AW', 'CO', 'CU', 'CQ', 'DF', 'DG', 'CI', 'CJ', 'AX', 'DH']
// Les cases que le formulaire porte, alimentées puis calculées [F].
export const CASES_ALIMENTEES = ['AA', 'AB', 'AC', 'AE', 'AF', 'BA', 'BB', 'BC', 'BD', 'JY', 'BS', 'BV', 'BF', 'BW', 'BG', 'BH', 'BJ', 'BT',
  'BZ', 'BU', 'BK', 'BY', 'BM', 'BN', 'BP', 'CB', 'CC', 'CD', 'CG', 'CH', 'BE', 'CK', 'CL', 'CM', 'DE', 'DB', ...DONT_DE_CL]
export const CASES_CALCULEES = ['AD', 'AG', 'BR', 'CA', 'CE', 'CF', 'CN', 'CP', 'CR', 'DC', 'DD']
const LIGNES_8_A_32 = ['BA', 'BB', 'BC', 'BD', 'JY', 'BS', 'BV', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP']

/** Les cases calculées [F], sur des montants d'une même unité (centimes ou euros arrondis). */
function calculer(v, annee) {
  const g = (k) => v[k] ?? 0
  v.AD = g('AA') - g('AB') - g('AC') // [F] ligne 4
  v.AG = g('AD') + g('AE') + g('AF') // [F] ligne 7
  v.BR = LIGNES_8_A_32.reduce((s, k) => s + g(k), 0) // [F] ligne 33
  const ecart = g('AG') - g('BR')
  v.CA = Math.max(0, ecart); v.CF = Math.max(0, -ecart) // [F] lignes 34 et 39
  v.CE = g('CA') + g('CB') + g('CC') + g('CD') // [F] ligne 38
  v.CN = g('CF') + g('CG') + g('CH') + g('CK') + g('CL') + g('CM') // [F] ligne 45
  v.CP = Math.max(0, g('CE') - g('CN')); v.CR = Math.max(0, g('CN') - g('CE')) // [F] lignes 46 et 47
  // [N] renvoi (26), une entreprise individuelle : CE − CN + BK + BV + les exonérations nommées + DE − DB ; depuis les revenus 2025.
  const brut = annee >= 2025 ? g('CE') - g('CN') + g('BK') + g('BV') + DONT_DE_CL_RENDUS.reduce((s, k) => s + g(k), 0) + g('DE') - g('DB') : 0
  v.DD = Math.max(0, brut); v.DC = Math.max(0, -brut)
  return v
}

/**
 * Le contre-calcul. `octets` : le FEC ; `faits` : voir l'en-tête et outils/fec/contreCalcul2035.d.mts.
 * Rend les cases au centime et à l'euro, le détail de chaque case, les anomalies (ce qui empêche de conclure ou contredit une
 * source) et les remarques.
 */
export function contreCalculer2035(octets, faits) {
  const annee = faits.exercice
  if (!Number.isInteger(annee)) throw new Error('Les faits ne disent pas l’exercice.')
  const debut = faits.debut ?? `${annee}-01-01`, fin = faits.fin ?? `${annee}-12-31`
  const fec = controlerLeFec(octets, { exercice: annee })
  const anomalies = [...fec.fautes.map((f) => `FEC : ${f}`)]
  const remarques = []
  const ecartsDeclares = new Set(['arrondi'])
  const cents = Object.fromEntries([...CASES_ALIMENTEES, ...CASES_CALCULEES].map((k) => [k, 0]))
  const detail = new Map()
  const ajouter = (k, compte, c) => {
    cents[k] += c
    const d = detail.get(k) ?? new Map(); d.set(compte, (d.get(compte) ?? 0) + c); detail.set(k, d)
  }
  const lignesDesComptes = faits.lignesDesComptes ?? {}
  const piecesHorsDeLa2035 = new Set(faits.piecesHorsDeLa2035 ?? [])
  const compteDuBareme = faits.bareme?.compte ?? null
  let forfaitDuFec = 0, dotationsDuFec = 0, lignesDeBV = 0, valeursCedeesDuFec = 0, prixDesCessionsDuFec = 0
  const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`
  // [CGI93], [DEP] : une charge ou un produit dont l'écriture n'a pour contrepartie qu'un compte de tiers (classes 40 et 41 :
  // fournisseurs, clients, factures à recevoir ou à établir) n'est ni payé ni encaissé par cette écriture — une charge rattachée
  // à l'exercice, une provision, une créance. Il n'entre pas dans la 2035 ; son paiement ou son encaissement, s'il vient, y
  // entrera à sa date. Toute autre contrepartie (la banque, la caisse, le compte de l'exploitant, un emprunt) vaut paiement.
  const contreparties = new Map()
  for (const l of fec.lignes) {
    if (l.journal === 'AN' || /^[67]/.test(l.compte)) continue
    const k = `${l.journal}|${l.ecriture}`
    const s = contreparties.get(k) ?? new Set(); s.add(l.compte); contreparties.set(k, s)
  }
  const nonReglee = (l) => {
    const s = contreparties.get(`${l.journal}|${l.ecriture}`)
    return s !== undefined && s.size > 0 && [...s].every((c) => /^4[01]/.test(c))
  }
  for (const l of fec.lignes) {
    if (l.journal === 'AN') continue // les à-nouveaux : des comptes de bilan, hors du résultat
    if (!/^[67]/.test(l.compte)) continue
    const date = iso(l.date)
    if (date < debut || date > fin) { anomalies.push(`ligne ${l.numero} : ${l.compte} daté du ${date}, hors de l’exercice`); continue }
    if (nonReglee(l)) {
      const montant = l.compte.startsWith('7') ? l.credit - l.debit : l.debit - l.credit
      remarques.push(`ligne ${l.numero} : ${l.compte} (${euros(montant)}) face à un compte de tiers seul (${[...contreparties.get(`${l.journal}|${l.ecriture}`)].join(', ')}), ni payé ni encaissé : hors de la 2035 [DEP] § 110 et § 260`)
      continue
    }
    // [ANC] la valeur comptable des immobilisations cédées et le produit de leurs cessions : hors des lignes de la 2035 ([SD] : la
    // sortie y entre par CB ou CK), confrontés plus bas au registre.
    if (/^657/.test(l.compte)) { valeursCedeesDuFec += l.debit - l.credit; continue }
    if (/^757/.test(l.compte)) { prixDesCessionsDuFec += l.credit - l.debit; continue }
    const natOp = fec.vingtDeux ? l.champs[COLONNE_NATOP] : null
    const parNatOp = natOp ? codeDeLaNatOp(natOp) : null
    if (natOp && parNatOp && RENVOI_PAR_LIBELLE.has(cle(natOp.slice(natOp.indexOf(' — ') + 3)))) ecartsDeclares.add('orthographes-natop')
    // Une écriture que le cabinet dit hors de la 2035, par sa pièce (une écriture libre de l'expert sans poste, une pénalité) :
    // le classement par compte ne suffit pas quand le compte sert aussi aux charges de l'année (le 606100 d'un achat).
    if (piecesHorsDeLa2035.has(l.pieceRef)) { remarques.push(`ligne ${l.numero} : ${l.compte} hors de la 2035 par sa pièce ${l.pieceRef}`); continue }
    const parFaits = lignesDesComptes[l.compte] ?? null
    if (parFaits && parNatOp && parFaits !== parNatOp && !(parFaits === 'hors')) {
      anomalies.push(`ligne ${l.numero} : le compte ${l.compte} est rangé en ${parFaits} par les faits et en ${parNatOp} par sa NatOp (« ${natOp} »)`)
    }
    const code = parFaits ?? parNatOp
    if (code === 'hors') { remarques.push(`ligne ${l.numero} : ${l.compte} hors de la 2035 par les faits`); continue }
    const rubrique = code ? CODES_DE_LIGNE[code] : null
    if (!rubrique) { anomalies.push(`ligne ${l.numero} : le compte ${l.compte} (« ${l.compteLib} »${natOp ? `, NatOp « ${natOp} »` : ''}) n’a pas de ligne de la 2035`); continue }
    const produit = l.compte.startsWith('7')
    const cadre = RUBRIQUES[rubrique.porteuse].cadre
    // [CGI93] : ce qui est encaissé ou payé dans l'année ; le sens du compte donne celui du montant. AB et AC sont des dépenses
    // retranchées des recettes [F] lignes 2 et 3 : une charge, comptée en positif.
    if (cadre === 'recettes' && RUBRIQUES[rubrique.porteuse].aDeduire ? produit : (cadre === 'recettes') !== produit) {
      anomalies.push(`ligne ${l.numero} : le compte ${l.compte} va en ${rubrique.porteuse}, d’un autre cadre que son sens`); continue
    }
    const montant = produit ? l.credit - l.debit : l.debit - l.credit
    if (rubrique.porteuse === 'BV') { lignesDeBV += montant; continue }
    const estLeForfait = (compteDuBareme && l.compte === compteDuBareme) || (natOp !== null && natOp.startsWith('Frais de véhicule (barème)'))
    if (estLeForfait) { forfaitDuFec += montant; continue }
    if (rubrique.porteuse === 'CH') { dotationsDuFec += montant; continue }
    ajouter(rubrique.porteuse, l.compte, montant)
    if (rubrique.aussi) ajouter(rubrique.aussi, l.compte, montant)
  }

  // BV, la CSG déductible [CSG] : la CSG-CRDS est au compte de l'exploitant en trésorerie, sa part déductible ne se lit pas au FEC.
  if (lignesDeBV !== 0) anomalies.push(`le FEC porte ${euros(lignesDeBV)} sous la ligne 14 : la part déductible de la CSG se calcule des faits, elle compterait deux fois`)
  if (faits.csgCrdsPayee === undefined) anomalies.push('les faits ne disent pas la CSG-CRDS payée dans l’année : BV ne se calcule pas')
  else cents.BV = prorata(enCentimes(faits.csgCrdsPayee), 68, 97)

  // BJ, la ligne 23 au barème [N] renvoi (12), [F] cadre 7 : le total A recalculé des kilomètres.
  const bareme = faits.bareme ?? null
  if (bareme && bareme.option) {
    if (annee === 2026) ecartsDeclares.add('bareme-2026')
    let total = 0
    for (const v of bareme.vehicules) {
      const r = indemniteKilometrique(annee, v)
      if (r.refus) anomalies.push(`barème : ${v.designation ?? 'véhicule'} — ${r.refus}`)
      else total += r.centimes
    }
    ajouter('BJ', 'cadre 7, total A', total)
    if (total !== forfaitDuFec) anomalies.push(`le forfait kilométrique du FEC (${euros(forfaitDuFec)}) n’est pas le barème recalculé (${euros(total)})`)
    // [N] renvoi (12) : « les dépenses couvertes par le barème ne doivent pas être comptabilisées à un poste de charges ».
    const autres = detail.get('BJ')
    const autresCharges = autres ? [...autres].filter(([k]) => k !== 'cadre 7, total A') : []
    if (autresCharges.length > 0) remarques.push(`sous le barème, d’autres frais en BJ (${autresCharges.map(([k, c]) => `${k} ${euros(c)}`).join(', ')}) : péage, parking ou voyage seulement [N] renvoi (12)`)
  } else if (forfaitDuFec !== 0) anomalies.push(`le FEC porte un forfait kilométrique (${euros(forfaitDuFec)}) sans option pour le barème dans les faits`)

  // CH, les dotations [CGI93] 2°, [AMT], [N] renvoi (20) : le registre recalculé.
  let ch = 0
  for (const b of faits.immobilisations ?? []) ch += dotationDeLExercice(b, annee)
  if ((faits.immobilisations ?? []).length > 0) ecartsDeclares.add('cumul-arrondi').add('jour-de-mise-en-service')
  ajouter('CH', 'registre', ch)
  if (ch !== dotationsDuFec) anomalies.push(`les dotations du FEC (${euros(dotationsDuFec)}) ne sont pas celles du registre recalculées (${euros(ch)})`)

  // CB, CK, CL dont CQ, DE : les sorties de l'exercice [PV], [SD], [151S].
  const sorties = []
  for (const b of faits.immobilisations ?? []) {
    if (!b.sortie || b.sortie.date < debut || b.sortie.date > fin) continue
    const r = resultatDeLaSortie(b)
    if (r.refus) { anomalies.push(`sortie de ${b.designation ?? 'un bien'} : ${r.refus}`); continue }
    sorties.push({ designation: b.designation ?? null, date: b.sortie.date, exoneration: b.sortie.exoneration ?? null, ...r })
  }
  const courtTerme = sorties.reduce((x, r) => x + r.courtTerme, 0)
  const longTerme = sorties.reduce((x, r) => x + r.longTerme, 0)
  // [PV] § 80 à § 120 : la compensation de l'année ; le net positif en CB, le net négatif en CK ([SD], cadre II).
  if (courtTerme > 0) ajouter('CB', 'sorties', courtTerme)
  if (courtTerme < 0) ajouter('CK', 'sorties', -courtTerme)
  // [151S] un seul taux pour l'exercice, appliqué au net de chaque terme : CL dont CQ, puis DE pour le revenu brut social.
  const taux = new Set(sorties.map((r) => (r.exoneration ? `${r.exoneration.numerateur}/${r.exoneration.denominateur}` : 'aucun')))
  let exonereCourt = 0, exonereLong = 0
  if (taux.size > 1) anomalies.push(`les sorties de l’exercice ne retiennent pas la même exonération (${[...taux].join(', ')}) : l’art. 151 septies s’applique au net de chaque terme`)
  else if (sorties.length > 0 && sorties[0].exoneration) {
    const e = fraction(sorties[0].exoneration, 'l’exonération retenue')
    exonereCourt = courtTerme > 0 ? prorata(courtTerme, e.numerateur, e.denominateur) : 0
    exonereLong = longTerme > 0 ? prorata(longTerme, e.numerateur, e.denominateur) : 0
    for (const k of ['CL', 'CQ', ...(annee >= 2025 ? ['DE'] : [])]) ajouter(k, 'exonération retenue (art. 151 septies)', exonereCourt)
  }
  // [ANC] le FEC : la valeur nette du bien entier au 657 ; au 757, au plus les prix de l'exercice (un prix encaissé plus tard n'y est pas).
  const vnc = sorties.reduce((x, r) => x + r.vnc, 0)
  const prix = sorties.reduce((x, r) => x + r.prix, 0)
  if (valeursCedeesDuFec !== vnc) anomalies.push(`le FEC porte ${euros(valeursCedeesDuFec)} de valeurs comptables cédées (657) ; les sorties recalculées en font ${euros(vnc)}`)
  if (prixDesCessionsDuFec > prix || prixDesCessionsDuFec < 0) anomalies.push(`le FEC porte ${euros(prixDesCessionsDuFec)} de produits des cessions (757) pour ${euros(prix)} de prix dans les sorties de l’exercice`)
  else if (prixDesCessionsDuFec !== 0) remarques.push(`${euros(prixDesCessionsDuFec)} de produits des cessions (757) au FEC, hors des recettes : la sortie entre par CB ou CK [SD]`)
  const plusEtMoinsValues = { sorties, courtTerme, longTerme, exonereCourt, exonereLong }

  // BT [N] renvoi (13), [F] ligne 25 : les cotisations obligatoires, BK sans ses facultatives ni ce que les faits disent sans nature.
  cents.BT = cents.BK - cents.BZ - cents.BU - enCentimes(faits.bkSansNature ?? 0)
  if ((faits.bkSansNature ?? 0) !== 0) ecartsDeclares.add('bt-onglet-cotisations')
  if (cents.BT < 0) anomalies.push(`BT négatif (${euros(cents.BT)}) : les facultatives dépassent BK`)
  if (faits.cfpCurpsEnBS) ecartsDeclares.add('cfp-curps')

  // Les saisies du cabinet, reportées telles quelles ; DB s'ajoute aux indemnités journalières de AF [N] renvoi (25).
  for (const [k, v] of Object.entries(faits.saisies ?? {})) {
    if (![...CASES_SAISIES, ...DONT_DE_CL].includes(k)) { anomalies.push(`saisie inconnue du formulaire : ${k}`); continue }
    cents[k] += enCentimes(v)
  }
  for (const k of DONT_DE_CL) if (cents[k] > cents.CL) anomalies.push(`la case ${k} dépasse CL`)
  if (cents.BE > cents.CH) anomalies.push('la case BE dépasse CH')

  calculer(cents, annee)
  // [ARR] chaque case alimentée à l'euro, puis les totaux refaits sur les arrondis (un formulaire s'additionne).
  const arrondies = Object.fromEntries(CASES_ALIMENTEES.map((k) => [k, aLEuro(cents[k])]))
  calculer(arrondies, annee)
  for (const [porteuse, dont] of [['BG', ['BW']], ['BK', ['BT', 'BZ', 'BU']], ['BM', ['BY']], ['CH', ['BE']], ['CL', DONT_DE_CL]]) {
    const s = dont.reduce((x, k) => x + arrondies[k], 0)
    if (s > arrondies[porteuse]) {
      ecartsDeclares.add('dont-ajustes')
      remarques.push(`à l’euro, les « dont » de ${porteuse} (${s}) dépassent leur porteuse (${arrondies[porteuse]}) : l’arrondi seul les en fait sortir`)
    }
  }
  return {
    annee, cents, arrondies, anomalies, remarques, vingtDeux: fec.vingtDeux, plusEtMoinsValues,
    ecartsDeclares: ECARTS_DECLARES.filter((e) => ecartsDeclares.has(e.id)),
    detail: Object.fromEntries([...detail].map(([k, d]) => [k, Object.fromEntries(d)])),
    horsDuChamp: ['les amortissements déduits d’un véhicule plafonné ou sous le barème, à sa sortie', 'l’étalement de la plus-value nette à court terme (art. 39 quaterdecies)',
      'les conditions de l’art. 151 septies (le taux retenu se reçoit)', 'la page 1 de la 2035-SD (le long terme)',
      'CC du véhicule aux frais réels (art. 39, 4)', 'plafonds de l’art. 154 bis, II (BZ, BU)',
      'DF, DG, DH (médecins de secteur I)', 'l’engagement', 'BD et le cadre 5 d’un redevable', 'l’annexe 2035-E'],
  }
}

/**
 * La confrontation à la 2035 de l'application : `cases` en euros au centime (l'écran) ; `arrondies` en euros entiers (le PDF).
 * Chaque case que l'un ou l'autre porte, comparée au centime puis à l'euro.
 */
export function confronter(contreCalcul, cases, arrondies) {
  const ecarts = []
  const codes = new Set([...CASES_ALIMENTEES, ...CASES_CALCULEES, ...Object.keys(cases)])
  for (const k of codes) {
    if (!(k in cases) && contreCalcul.cents[k] === 0) continue
    const app = Math.round((cases[k] ?? 0) * 100)
    const nous = contreCalcul.cents[k] ?? 0
    if (app !== nous) ecarts.push({ case: k, unite: 'centime', application: app, contreCalcul: nous })
    if (arrondies && (arrondies[k] ?? 0) !== (contreCalcul.arrondies[k] ?? 0)) ecarts.push({ case: k, unite: 'euro', application: arrondies[k] ?? 0, contreCalcul: contreCalcul.arrondies[k] ?? 0 })
  }
  return ecarts
}

// ── La ligne de commande ───────────────────────────────────────────────────────────────────────────────────────────────
const principal = typeof process !== 'undefined' && process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (principal) {
  const { readFileSync } = await import('node:fs')
  const [fichier, faitsJson, casesJson] = process.argv.slice(2)
  if (!fichier || !faitsJson) { console.error('Usage : node outils/fec/contreCalcul2035.mjs <FEC.txt> <faits.json> [<cases de l’application.json>]'); process.exit(2) }
  const r = contreCalculer2035(new Uint8Array(readFileSync(fichier)), JSON.parse(readFileSync(faitsJson, 'utf8')))
  for (const k of [...CASES_ALIMENTEES, ...CASES_CALCULEES]) if (r.cents[k] !== 0) console.log(`  ${k} : ${euros(r.cents[k])} → ${r.arrondies[k]} €`)
  console.log(`anomalies : ${r.anomalies.length}`); for (const a of r.anomalies) console.log(`  ${a}`)
  console.log(`remarques : ${r.remarques.length}`); for (const a of r.remarques) console.log(`  ${a}`)
  console.log(`écarts déclarés : ${r.ecartsDeclares.map((e) => e.id).join(', ')}`)
  if (casesJson) {
    const app = JSON.parse(readFileSync(casesJson, 'utf8'))
    const e = confronter(r, app.cases ?? app, app.arrondies ?? null)
    console.log(`écarts avec l’application : ${e.length}`); for (const x of e) console.log(`  ${x.case} (${x.unite}) : application ${x.application}, contre-calcul ${x.contreCalcul}`)
    process.exitCode = e.length > 0 || r.anomalies.length > 0 ? 1 : 0
  } else process.exitCode = r.anomalies.length > 0 ? 1 : 0
}
