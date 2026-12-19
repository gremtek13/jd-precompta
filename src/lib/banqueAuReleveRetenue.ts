import type { ControleReleveBancaire, LigneBancaire } from './types'
import { estUnReleveControle } from './couvertureRelue'
import type { BanqueDUnCompteDuPlan, PartDuReleve } from './releveParCompte'
import { detailDesRelevesQuiNeTiennentPlus, relevesQuiNeTiennentPlus } from './relevesQuiNeTiennentPlus'
import { formatMoney } from './format'

// LE 512 QUI NE CONCORDE PAS AVEC LE RELEVÉ CONTRÔLÉ DU 31 DÉCEMBRE RETIENT LA VALIDATION (VALID-BANQUE-Q1, préparé le
// 19/12/2026 sur la réponse recommandée, PAS TRANCHÉ). La répétition en base du 19/12/2026 (outils/repetition/enBase.mts,
// variante a2) : avril réimporté sous un autre format — un OFX après le CSV, les libellés tronqués, que le dédoublonnage de
// l'import ne reconnaît pas —, chaque doublon classé comme son original ; le 512 diffère du relevé du 31 décembre de la somme
// des doublons classés, `banque-au-releve` n'en est qu'un avertissement (MVPD7-Q2), et la validation fige une 2035 qui compte
// avril deux fois.
//
// LA RÈGLE, le drapeau levé : l'écart devient BLOQUANT (`banque-au-releve-retenue`) quand le solde du compte du plan au 31
// décembre est PROUVÉ — chaque compte bancaire qui s'y écrit le dit par un relevé contrôlé à son import, cohérent, daté aux deux
// bouts, dont la période FINIT le 31 décembre (lib/releveAuTrenteEtUn.ts, `solde_final` ; lib/couvertureRelue.ts,
// `estUnReleveControle`), ou il est clos au plus tard ce jour-là (un solde nul, déclaré). Le solde final imprimé par la banque
// fait foi qu'un mouvement de l'année ait changé depuis ou non : un relevé qui ne tient plus (`releves-qui-ne-tiennent-plus`) ne
// retire rien à ce que dit celui du 31 décembre, il dit seulement où chercher — la phrase du préalable le nomme. Un solde que
// seul un relevé à cheval (`corrige`) ou celui de janvier suivant (`solde_initial`) dit, ou que deux relevés contredisent, ou
// qu'aucun ne dit, reste un avertissement : la cause ne se départage pas (MVPD7-Q2).
//
// LE 512 PARTAGÉ (MCBR2-Q2 (A)) n'est pas jugé ici : `banque-partagee-retenue` le retient déjà, écart hérité compris, et la base
// aussi (264) — rien ne se dit deux fois.
//
// L'ÉCART HÉRITÉ D'UNE OUVERTURE FIGÉE ne retient pas : l'exercice précédent validé a reporté son 512 tel quel (un avertissement
// hier), et rien n'y remédie dans cet exercice — une écriture libre ne touche pas la banque (EL-Q4 (A)), les soldes reportés sont
// figés (`garder_a_nouveaux_valides`). Le retenir rendrait l'exercice invalidable à jamais. L'écart hérité est l'ouverture de
// l'exercice, moins ce que les relevés des mêmes comptes disaient au 31 décembre précédent (`banquesAuTrenteEtUn` sur l'année
// d'avant, le même compte du plan ; aucun compte bancaire ne s'y écrivait : zéro) ; seul ce qui s'en écarte — les flux de
// l'exercice que le relevé ne porte pas — retient. Un relevé de ce jour-là qui ne dit pas son solde : rien ne se départage,
// l'avertissement reste. Une ouverture qui n'est pas figée — la balance reprise du premier exercice, que `enregistrer_a_nouveaux`
// remplace tant qu'aucun exercice n'est validé, ou aucune ouverture — n'a rien d'hérité : tout l'écart retient.
//
// MODULE PUR, en centimes entiers.

/** Le drapeau de VALID-BANQUE-Q1 : baissé, la validation d'hier, au caractère près (l'avertissement seul). */
export const BANQUE_AU_RELEVE_BLOQUANTE_PREVUE: boolean = false

type Groupe = BanqueDUnCompteDuPlan<LigneBancaire, ControleReleveBancaire>

/** Ce que la validation fait de l'écart d'un compte du plan au relevé du 31 décembre. */
export type RetenueDeLaBanque =
  | { retenue: true; ecartCentimes: number; heriteCentimes: number }
  | { retenue: false }

const NON_RETENUE: RetenueDeLaBanque = { retenue: false }

/** Le 512 du principal que partage un second compte bancaire non clos, au 31 décembre : la règle de `refusDeLaBanquePartagee`. */
export function estPartage(g: Groupe, role: string): boolean {
  return g.compte === role && g.soldes.some((s) => s.part.compte !== null && !s.part.compte.principal && s.etat !== 'clos')
}

/** Le solde du compte du plan au 31 décembre est-il prouvé par un relevé contrôlé qui finit ce jour-là (ou une clôture) ? */
export function soldeProuveAuTrenteEtUn(g: Groupe): boolean {
  const prouve = (s: Groupe['soldes'][number]) => s.etat === 'clos'
    || (s.etat === 'connu' && s.lu.lu === 'solde_final' && estUnReleveControle(s.lu.controle))
  return g.centimes !== null && g.soldes.every(prouve) && g.soldes.some((s) => s.etat === 'connu')
}

/**
 * L'écart d'un compte du plan au relevé du 31 décembre retient-il la validation ? `soldeCentimes` et `ouvertureCentimes` : le
 * compte tel que la validation le reportera, et son ouverture ; `ouvertureFigee` : l'ouverture vient des soldes reportés par la
 * validation de l'exercice précédent ; `groupesALaVeille` : `banquesAuTrenteEtUn` de l'année précédente (lue seulement alors).
 */
export function retenueDeLaBanque(e: {
  groupe: Groupe
  role: string
  soldeCentimes: number
  ouvertureCentimes: number
  ouvertureFigee: boolean
  groupesALaVeille: () => readonly Groupe[]
}): RetenueDeLaBanque {
  const g = e.groupe
  if (estPartage(g, e.role) || !soldeProuveAuTrenteEtUn(g)) return NON_RETENUE
  const ecartCentimes = e.soldeCentimes - (g.centimes as number)
  if (ecartCentimes === 0) return NON_RETENUE
  let heriteCentimes = 0
  if (e.ouvertureFigee) {
    const veille = e.groupesALaVeille().find((x) => x.compte === g.compte)
    const aLaVeille = veille === undefined ? 0 : veille.centimes
    if (aLaVeille === null) return NON_RETENUE
    heriteCentimes = e.ouvertureCentimes - aLaVeille
  }
  return ecartCentimes === heriteCentimes ? NON_RETENUE : { retenue: true, ecartCentimes, heriteCentimes }
}

/** La phrase ajoutée à la confrontation d'un compte retenu : ce qui est hérité, et pourquoi la validation se retient. */
export function phraseDeLaRetenue(r: Extract<RetenueDeLaBanque, { retenue: true }>, annee: number): string {
  const herite = r.heriteCentimes === 0 ? ''
    : ` ${formatMoney(Math.abs(r.heriteCentimes) / 100)} en viennent de l’ouverture, figée avec l’exercice ${annee - 1} : l’écart propre à `
      + `l’exercice ${annee} est de ${formatMoney(Math.abs(r.ecartCentimes - r.heriteCentimes) / 100)}.`
  return `${herite} Le relevé qui finit le 31/12/${annee} a été contrôlé à son import : il fait foi, et la validation se retient tant que `
    + 'l’écart demeure.'
}

/**
 * Le remède du préalable : chercher d'abord un mois entré deux fois, nommé quand la couverture relue le trouve — les relevés de
 * l'exercice, sur les comptes retenus, dont les mouvements de la période ne font plus la somme de l'import.
 */
export function remedeDeLaRetenue(
  parts: readonly PartDuReleve<LigneBancaire, ControleReleveBancaire>[],
  annee: number,
): string {
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  const releves = relevesQuiNeTiennentPlus(parts.map((p) => ({ nom: p.nom, lignes: p.lignes, controles: p.controles }))) ?? []
  const deLExercice = releves.filter((r) => (r.controle.periode_debut ?? '') <= fin && (r.controle.periode_fin ?? '') >= debut)
  const nommes = detailDesRelevesQuiNeTiennentPlus(deLExercice)
  return 'Chercher d’abord un mois entré deux fois : un relevé réimporté sous un autre format (un OFX après un CSV, des libellés '
    + 'tronqués) ajoute ses mouvements une seconde fois, sans que l’import les reconnaisse — dans Banque, ignorer ou retirer chaque '
    + 'doublon, et défaire le classement qu’il a reçu.'
    + (nommes === undefined ? '' : ` Des relevés de l’exercice ne tiennent plus depuis leur import : ${nommes}`)
}
