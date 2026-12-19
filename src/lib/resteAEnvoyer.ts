// CE QU'IL RESTE À ENVOYER — L'ARITHMÉTIQUE D'EXERCICE PARTAGÉE PAR LES TROIS ÉCRANS.
//
// `ClientHome`, `ClientUpload` et la Checklist du cabinet posent la même question à trois publics
// différents, et CLAUDE.md exige depuis toujours qu'ils « disent la même chose au même moment ».
// Cette exigence était tenue par recopie : le même calcul écrit trois fois, à trois endroits, et il
// a déjà divergé deux fois (le mois en cours compté comme dû d'un côté seulement, puis l'année figée
// au chargement du module sur un seul des trois). Une règle recopiée trois fois n'attend pas de
// diverger, elle attend un quatrième appelant.
//
// CE QUI VIT ICI est ce qui a divergé : QUELS EXERCICES sont encore réclamés, et quels MOIS sont
// attendus dans chacun. Ce qui reste aux écrans est ce qui diffère LÉGITIMEMENT — les libellés (on
// tutoie le client, on vouvoie le cabinet) et surtout le critère de comptage des pièces : les écrans
// client comptent les DÉPÔTS (« ai-je envoyé quelque chose ? »), la Checklist compte les pièces
// DATÉES de l'exercice (« ai-je de quoi travailler dessus ? »). Mesuré sur le dossier vivant, 43
// pièces déposées en 2026 pour UNE SEULE datée de 2026 : les fondre serait une régression, pas une
// simplification.
//
// ── LE 1ER JANVIER, LA LISTE REPARTAIT À ZÉRO ET CESSAIT DE RÉCLAMER L'EXERCICE QU'ON CLÔTURE ──
//
// Les trois écrans ne connaissaient que l'année en cours. Au 1er janvier, « ce qu'il reste à
// envoyer » oubliait d'un coup décembre — et les onze autres mois — de l'exercice révolu, au moment
// précis où un cabinet court après les pièces de l'exercice qu'il clôture. Une bonne nouvelle
// fabriquée, le pire sens de cette famille : personne ne va vérifier une bonne nouvelle.
//
// La borne retenue est la CLÔTURE (`exercices_clotures`, posée par le bouton de `ClotureTab`), et
// c'est le choix du cabinet du 22/09/2026 : on continue de réclamer l'exercice précédent tant que
// personne n'a coché qu'il est clos. Une date fixe (« jusqu'au 30 avril ») aurait été arbitraire, et
// se serait trompée sur tous les dossiers en retard — c'est-à-dire ceux qui ont justement besoin
// qu'on réclame.
import { anneeDe, anneeLocaleDe, moisDe } from './format'
import { exerciceReclame } from './premiereAnneeTenue'

export interface ExerciceAReclamer {
  annee: number
  // Les mois (1-12) pour lesquels un relevé est attendu. L'exercice révolu les attend tous ; celui
  // en cours n'attend que les mois RÉVOLUS — réclamer un relevé du mois en cours, c'est réclamer un
  // document qui n'existe pas encore.
  moisAttendus: number[]
  enCours: boolean
  /** L'exercice en cours d'un dossier dont la tenue commence plus tard (CABNEUF-Q5) : la première année tenue, et aucun mois
   *  attendu — rien ne se réclame avant elle. Absente pour tout exercice tenu. */
  tenueDes?: number
}

// CE QUI EST RÉCLAMÉ, ET CE QUI NE L'EST PLUS — un arbitrage écrit, parce qu'il a une limite.
//
// On rend l'exercice en cours, et le PRÉCÉDENT tant qu'il n'est pas clôturé. Pas ceux d'avant : un
// dossier ouvert depuis cinq ans dont personne n'a jamais coché la clôture afficherait cinq
// exercices réclamés en permanence, et une mise en garde permanente cesse d'être lue puis emporte
// ses voisines dans son discrédit (même arbitrage que `detailPiecesSansDate`).
//
// CE QUE ÇA LAISSE DEHORS, dit plutôt que tu : un exercice jamais clôturé cesse d'être réclamé ici
// quand il devient N-2. Ce n'est pas un oubli silencieux — l'onglet Clôture, lui, porte l'exercice
// choisi dans l'en-tête et ne dépend d'aucune fenêtre glissante.
//
// `anneesCloturees` INCONNU (lecture refusée) se passe en liste vide, donc on continue de réclamer :
// l'échec tombe du côté qui demande un document de trop, jamais du côté qui se tait. L'inverse
// fabriquerait la bonne nouvelle que ce module existe pour empêcher.
//
// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A), 03/12/2026) : un exercice antérieur à l'année que le cabinet dit tenir depuis ne se réclame
// pas — un dossier ouvert en décembre 2026, tenu depuis 2026, n'a jamais eu de 2025 à clôturer, et le lui réclamer serait du bruit.
// Nulle (« non dite »), tout se réclame comme hier (lib/premiereAnneeTenue.ts). PARAMÈTRE OBLIGATOIRE, sans valeur par défaut : un
// appelant qui l'oublierait réclamerait encore ce que le cabinet a dit ne pas tenir ; il choisit, par écrit, et `null` est le choix
// d'hier.
//
// RIEN N'EST RÉCLAMÉ AVANT LA PREMIÈRE ANNÉE TENUE, L'EXERCICE EN COURS COMPRIS (CABNEUF-Q5) : un dossier créé en décembre 2026 pour une
// tenue qui commence en 2027 se voyait réclamer les onze relevés de 2026, ses appels et ses pièces. L'exercice en cours reste rendu
// (dernier de la liste, que les écrans lisent), sans aucun mois attendu et sous `tenueDes` : ses relevés n'attendent rien, et ses
// pièces et ses appels ne se réclament pas (`piecesEtAppelsReclames`, le même signal que janvier).
export function exercicesAReclamer(
  annee: number, moisEcoules: number, anneesCloturees: number[], premiereAnneeTenue: number | null,
): ExerciceAReclamer[] {
  const exercices: ExerciceAReclamer[] = []
  if (!anneesCloturees.includes(annee - 1) && exerciceReclame(annee - 1, premiereAnneeTenue)) {
    exercices.push({ annee: annee - 1, moisAttendus: MOIS_DE_L_ANNEE, enCours: false })
  }
  const tenueDes = exerciceReclame(annee, premiereAnneeTenue) ? null : premiereAnneeTenue
  exercices.push(tenueDes === null
    ? { annee, moisAttendus: Array.from({ length: moisEcoules }, (_, i) => i + 1), enCours: true }
    : { annee, moisAttendus: [], enCours: true, tenueDes })
  return exercices
}

// UN EXERCICE VALIDÉ NE SE RÉCLAME PLUS (VUE-Q1 (A), réponse du cabinet du 29/11/2026) : la règle de la clôture date du
// 22/09/2026, d'avant la validation. Un exercice validé est figé en base — un relevé ne peut plus y être importé —, et le
// réclamer demanderait ce que la base refuse ; la seule façon de faire taire la demande était de cocher la clôture, qui purge.
// Pour la seule liste de la Vue d'ensemble, un exercice validé compte donc comme clos, sans marque posée ni purge. Les écrans
// du client gardent la règle d'hier : ils ne lisent pas les exercices validés (`ANNEES_ILLISIBLES`). Une liste des validés
// illisible se passe vide : on continue de réclamer, le côté qui demande un document de trop.
export function anneesQuiNeSeReclamentPlus(anneesCloturees: readonly number[], anneesValidees: readonly number[]): number[] {
  return [...new Set([...anneesCloturees, ...anneesValidees])].sort((a, b) => a - b)
}

// L'EXERCICE QUE LE CABINET CLÔT ENCORE (JANV-Q1 à Q3, décisions du cabinet du 19/12/2026) : l'exercice précédent tant qu'il se
// réclame — ni clos, ni validé, ni antérieur à la première année tenue —, sinon l'année en cours. La règle même de la liste de la
// Vue d'ensemble et du tableau de bord (`exercicesAReclamer`, `anneesQuiNeSeReclamentPlus`, VUE-Q1 et VUE-Q2 (A)), jamais
// recopiée : l'exercice qu'un dossier ouvre d'emblée, la tuile « Relevés » de la Vue d'ensemble et la carte des paramètres de
// Cotisations sous « Toutes » la suivent. Des marques illisibles se passent vides : l'exercice précédent reste celui qu'on tient,
// le côté qui demande. `premiereAnneeTenue` SANS valeur par défaut, comme `exercicesAReclamer`. Pur : ni base, ni horloge.
export function exerciceEncoreReclame(
  annee: number, anneesCloturees: readonly number[], anneesValidees: readonly number[], premiereAnneeTenue: number | null,
): number {
  return exercicesAReclamer(annee, 0, anneesQuiNeSeReclamentPlus(anneesCloturees, anneesValidees), premiereAnneeTenue)[0].annee
}

const MOIS_DE_L_ANNEE = Array.from({ length: 12 }, (_, i) => i + 1)

// Les mois de CET exercice dont aucune ligne bancaire ne porte la date. `lignes` est la collection
// entière du dossier : c'est le module qui filtre sur l'année, pas l'appelant — c'est exactement
// l'appariement année/mois qui a déjà été fait de travers.
export function moisManquantsDe(
  exercice: ExerciceAReclamer, lignes: { date: string }[],
): number[] {
  const presents = new Set(
    lignes.filter((l) => anneeDe(l.date) === exercice.annee).map((l) => moisDe(l.date)),
  )
  return exercice.moisAttendus.filter((m) => !presents.has(m))
}

// UN POINT SATISFAIT SUR UN EXERCICE RÉVOLU N'APPREND RIEN, DONC IL NE S'AFFICHE PAS.
//
// Sans ce filtre, un dossier parfaitement à jour afficherait SIX points là où trois suffisent, et la
// liste « ce qu'il reste à envoyer » passerait son temps à dire qu'il ne reste rien. L'exercice en
// cours garde ses points satisfaits — ils disent où on en est (« 8/8 mois reçus »), ce qui est le
// métier de cet écran ; l'exercice révolu, lui, n'a plus d'avancement à raconter, seulement un
// éventuel manque.
export function pointsUtiles<T extends { annee: number; ok: boolean }>(
  points: T[], anneeEnCours: number,
): T[] {
  return points.filter((p) => p.annee === anneeEnCours || !p.ok)
}

// CE QU'ON DIT QUAND ON N'A PAS PU SAVOIR SI L'EXERCICE EST CLOS.
//
// La lecture refusée se passe en « rien de clos », donc on CONTINUE de réclamer : c'est le sens sûr,
// mais il n'est pas gratuit — le cabinet peut se voir redemander des documents d'un exercice qu'il a
// déjà bouclé. Le taire rendrait ces points-là incompréhensibles ; les fabriquer en bonne nouvelle
// serait pire. On le dit donc, une fois, et dans les DEUX registres depuis un seul endroit : ces
// trois écrans ne doivent pas pouvoir diverger sur la phrase comme ils ont divergé sur le calcul.
//
// Rendue `null` quand la lecture a réussi — une mise en garde permanente cesse d'être lue.
export function reserveCloturesInconnues(
  motif: string | null, annee: number, options: { technique: boolean; premiereAnneeTenue: number | null },
): string | null {
  if (!motif) return null
  // L'exercice précédent n'est pas réclamé (NEUF3-Q3) : la clôture qu'on n'a pas pu lire ne change rien à la liste, et la phrase qui
  // dit « il reste donc réclamé » serait fausse. Le même paramètre que `exercicesAReclamer`, pour que les deux ne divergent pas.
  if (!exerciceReclame(annee - 1, options.premiereAnneeTenue)) return null
  if (!options.technique) {
    return 'Certains documents demandés ci-dessus peuvent concerner une année déjà clôturée par ton cabinet ; dans ce cas, '
      + 'rien à faire de ton côté.'
  }
  return `Impossible de vérifier si l'exercice ${annee - 1} est clôturé (${motif}) : il reste donc `
    + `réclamé ci-dessous. Si sa clôture est déjà cochée dans l'onglet Clôture, ces points-là sont à ignorer.`
}

// LES POINTS DE « CE QU'IL RESTE À ENVOYER », écrits une fois pour l'accueil et « Mes pièces » (PRAT-Q2 (A), 02/12/2026, sur la
// recommandation, en autonomie). Chaque point repose sur SA liste : les relevés (ou leur couverture), les appels de cotisation, les
// dépôts (pièces et documents). Une liste qui n'est pas lue en entier ne dit rien de son point : ni « Aucun appel reçu » (une lecture
// refusée rend une liste vide, et l'affirmation devenait fausse), ni « Envoyer » (on réclamerait un document déjà envoyé), et le point
// ne compte pas dans l'anneau. Le point se montre quand même, sous « lecture incomplète, recharge la page » : le taire ferait croire
// le dossier plus à jour qu'on ne le sait.
export const POINT_LU_EN_PARTIE = 'lecture incomplète, recharge la page'

const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export interface PointAEnvoyer {
  annee: number
  id: string
  label: string
  /** La liste du point lue en entier : sinon, ni « reçu » ni « en attente » — rien ne se compte ni ne s'offre. */
  lu: boolean
  /** Reçu, sur une liste lue en entier ; toujours faux sur une liste lue en partie. */
  ok: boolean
  detail: string
  /** Rien n'est encore attendu sous ce point (les relevés de l'année qui commence, en janvier) : il se dit, ni reçu ni en attente,
   *  et ne compte pas dans l'anneau (JANV-Q6). */
  pasEncoreAttendu?: true
  /** La première année tenue, quand le point est celui d'un exercice qu'elle précède (CABNEUF-Q5). */
  tenueDes?: number
}

/** Ce qui se dit au client d'une année que la tenue ne couvre pas encore (CABNEUF-Q5). */
export function rienAvantLaTenue(tenueDes: number): string {
  return `Rien à envoyer avant janvier ${tenueDes}`
}

// LES PIÈCES ET LES APPELS DE L'EXERCICE EN COURS NE SE RÉCLAMENT QU'APRÈS SON PREMIER MOIS (JANV-Q4, décision du cabinet du
// 19/12/2026). Le 1er janvier, « Factures et documents » et « Appels de cotisation » de l'année qui commence se disaient « en attente »
// et comptaient dans l'anneau de l'accueil (25 % le 1er janvier 2027) : on réclamait au client des documents qui n'existent pas
// encore, au jour même où il doit envoyer ceux de l'année qu'on clôture. Ils suivent donc la règle des relevés : rien n'est attendu
// tant qu'aucun mois de l'année n'est fini, soit jusqu'au 31 janvier inclus (jour de Paris, `anneeEtMoisEcoules`), et dès le 1er
// février comme hier. L'exercice précédent, lui, attend tous ses mois : il reste réclamé comme hier. Le même signal que les relevés
// (`moisAttendus`), pour que les deux ne puissent pas diverger. L'exercice en cours d'une tenue qui commence plus tard (`tenueDes`,
// CABNEUF-Q5) n'attend aucun mois : rien ne s'y réclame, en décembre comme en janvier.
export function piecesEtAppelsReclames(exercice: ExerciceAReclamer): boolean {
  return !exercice.enCours || exercice.moisAttendus.length > 0
}

export function pointsAEnvoyer(e: {
  exercices: readonly ExerciceAReclamer[]
  anneeEnCours: number
  lignes: { date: string }[]
  cotisations: readonly { echeance: string }[]
  depots: readonly { createdAt: string }[]
  /** Chaque liste lue en entier, ou non. Sans valeur par défaut : un écran qui l'oublierait affirmerait sur une liste tronquée. */
  entieres: { releves: boolean; cotisations: boolean; depots: boolean }
}): PointAEnvoyer[] {
  const point = (annee: number, id: string, label: string, lu: boolean, ok: boolean, detail: string): PointAEnvoyer =>
    lu ? { annee, id, label, lu, ok, detail } : { annee, id, label, lu, ok: false, detail: POINT_LU_EN_PARTIE }
  // `pointsUtiles` garde ce qui n'est pas « ok » : un point d'un exercice révolu lu en partie reste donc dit.
  return pointsUtiles(e.exercices.flatMap((ex) => {
    const manquants = moisManquantsDe(ex, e.lignes)
    const cotisationsEx = e.cotisations.filter((c) => anneeDe(c.echeance) === ex.annee)
    const depotsEx = e.depots.filter((d) => anneeLocaleDe(d.createdAt) === ex.annee)
    // Aucun mois attendu (janvier, ou une tenue qui commence plus tard, CABNEUF-Q5) : la lecture du relevé n'y change rien, rien
    // n'est réclamé ni reçu (JANV-Q6).
    const releves: PointAEnvoyer = ex.moisAttendus.length === 0
      ? {
        annee: ex.annee, id: `banque-${ex.annee}`, label: `Relevés bancaires ${ex.annee}`, lu: true, ok: true,
        detail: ex.tenueDes === undefined ? 'Aucun mois encore terminé cette année' : rienAvantLaTenue(ex.tenueDes),
        pasEncoreAttendu: true, ...(ex.tenueDes === undefined ? {} : { tenueDes: ex.tenueDes }),
      }
      : point(ex.annee, `banque-${ex.annee}`, `Relevés bancaires ${ex.annee}`, e.entieres.releves, manquants.length === 0,
        manquants.length > 0
          ? `Mois manquants : ${manquants.map((m) => NOMS_MOIS[m - 1]).join(', ')}`
          : `${ex.moisAttendus.length}/${ex.moisAttendus.length} mois reçus`)
    // Avant la fin du premier mois de l'exercice en cours, ni ses pièces ni ses appels : ni réclamés, ni comptés (JANV-Q4).
    if (!piecesEtAppelsReclames(ex)) return [releves]
    return [
      releves,
      point(ex.annee, `cotisations-${ex.annee}`, `Appels de cotisation ${ex.annee}`, e.entieres.cotisations, cotisationsEx.length > 0,
        cotisationsEx.length > 0 ? `${cotisationsEx.length} ${cotisationsEx.length > 1 ? 'échéances reçues' : 'échéance reçue'}` : 'Aucun appel reçu pour l’instant'),
      point(ex.annee, `depots-${ex.annee}`, `Factures et documents ${ex.annee}`, e.entieres.depots, depotsEx.length > 0,
        // Accordé au nombre : « Aucun fichier déposé », « 1 déposé », « 2 déposés » (le client lit ces mots sur son téléphone ;
        // « 0 déposé » se lisait comme un compteur, parcours du 04/12/2026).
        depotsEx.length === 0 ? 'Aucun fichier déposé' : `${depotsEx.length} ${depotsEx.length > 1 ? 'déposés' : 'déposé'}`),
    ]
  }), e.anneeEnCours)
}

/** Ce que l'anneau compte : les points LUS seulement ; les autres se disent à part. Un point sous lequel rien n'est encore attendu
 *  ne compte nulle part (JANV-Q6) : le relevé de janvier se comptait « reçu », et l'anneau disait « 1 sur 1 » d'une année qui
 *  n'attend encore rien. */
export function comptesDesPoints(points: readonly PointAEnvoyer[]): { lus: number; recus: number; manquants: number; illisibles: number } {
  const comptes = points.filter((p) => !p.pasEncoreAttendu)
  const lus = comptes.filter((p) => p.lu)
  const recus = lus.filter((p) => p.ok).length
  return { lus: lus.length, recus, manquants: lus.length - recus, illisibles: comptes.length - lus.length }
}

/** À LA PLACE DE L'ANNEAU (JANV-Q6) : quand il ne reste rien à compter — aucun point lu ni illisible — parce que l'année en cours
 *  n'attend encore rien, la phrase le dit ; sinon nulle (l'anneau, ou rien comme hier). L'exercice précédent encore réclamé garde
 *  ses points, donc son anneau. */
export function rienAEnvoyerEncore(points: readonly PointAEnvoyer[], anneeEnCours: number): string | null {
  const { lus, illisibles } = comptesDesPoints(points)
  if (lus > 0 || illisibles > 0) return null
  const attendu = points.find((p) => p.pasEncoreAttendu && p.annee === anneeEnCours)
  if (!attendu) return null
  return attendu.tenueDes === undefined ? `Rien à envoyer encore pour ${anneeEnCours}` : rienAvantLaTenue(attendu.tenueDes)
}
