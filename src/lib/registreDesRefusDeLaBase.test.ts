import { beforeAll, describe, expect, it } from 'vitest'
import { fichiersDuSchema, finDuCorps } from '../test/schema'
import { sansCommentaires } from '../test/blocsSql'

// LES REFUS DE LA BASE ET LE REGISTRE (NEUF-Q4 (A), VOUV-Q1, 04/12/2026) : le jumeau de registreDuCabinet.test.ts et de
// registreDesEdgeFunctions.test.ts pour ce que la base écrit. Les écrans et les Edge Functions vouvoient le cabinet et
// tutoient le client ; il reste les REFUS de la base — les `raise exception '…'` des fonctions et des déclencheurs, et les
// textes que des fonctions d'aide rendent à un `raise exception '%'` —, que le cabinet lit parfois tels quels. Les changer
// est une migration (des fonctions remplacées, `docs/conceptions/62-refus-de-la-base-et-registre.md`), que le cabinet n'a pas
// encore tranchée : ce test ne la fait pas, il FIGE l'état et refuse l'aggravation.
//
// Le relevé part de TOUTES les dernières définitions de l'export `supabase/schema/` — chaque fonction de `public`, par son
// NOM ET SON NOMBRE DE PARAMÈTRES (les fonctions se surchargent : `changer_droits_acces` a une définition à trois, quatre,
// cinq et huit paramètres, et seule la dernière de chacune est vivante ; un `drop function` retire la sienne). Dans chaque
// définition, hors commentaires, il lit TOUT littéral de plus de trois mots (un refus, mais aussi le texte qu'une fonction
// d'aide rend : `texte_caisse_negative`, `refus_de_la_prevision`), jamais une liste de fonctions tenue à la main. Un littéral
// qui tutoie (la détection de registreDesEdgeFunctions.test.ts — pronoms et impératifs connus, impératif « en tête de
// proposition » — adaptée aux phrases de la base) ou qui porte un libellé que l'écran a renommé (« virement personnel » devenu
// « mouvement personnel », LIB-Q2 ; « Ignorer » devenu « Ne pas comptabiliser », LIB-Q6 ; « (BNC, 2035) » retiré, LIB-Q3)
// est une exception NOMMÉE — la fonction, un extrait, sa raison — avec le NOMBRE exact de littéraux : un refus NEUF qui
// tutoie est une faute dès aujourd'hui, une exception qui ne tutoie plus (la migration du registre l'a reprise) est une faute
// aussi — elle se retire.
//
// Deux raisons : « à reprendre par la migration du registre » (le cabinet, ou les deux espaces, le lit : vouvoiement, ou une
// forme sans pronom) ; « client seul » (la branche ne tourne que pour un accès client — `v_origine = 'client'`, `client_du_dossier`
// sans `admin_du_dossier` —, dont le tutoiement est la règle, NEUF-Q4 (A) : à garder).
//
// LIMITES ADMISES : la liste des impératifs est CONNUE, pas déduite (un verbe qu'elle ne nomme pas, « complète » ou « rectifie »
// en tête de proposition, lui échappe) ; un texte écrit en morceaux (`'a' || 'b'`) n'est lu que morceau par morceau ; un texte
// d'une table (`libelle`, `message`) que la base rend n'est pas un littéral de fonction.

const A_REPRENDRE = 'à reprendre par la migration du registre'
const CLIENT_SEUL = 'client seul : tutoiement conforme à NEUF-Q4 (A), à garder'

const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/giu
const VERBES =
  'annule|choisis|réunis|saisis(?= d\'abord)|remets|remplace|défais|retire|relis|change|enregistre|corrige|établis|dis|décoche|déclare|' +
  'demande|précise|vérifie|ajoute|indique|fournis|supprime|coche|rattache|détache|utilise|reprends|complète|crée|ouvre|valide|modifie|' +
  'efface|mets|pose|sépare|réduis|rends|dépose|rapproche|associe|affecte|reclasse|fais|confirme|écris|donne|laisse|rétablis|redis|' +
  'attends|contacte|essaie|recharge|ressaisis|rouvre|passe|reviens|regarde|rectifie|décompose|ventile|recalcule'
const IMPERATIFS = new RegExp(
  `(?:^|: |, | ou | puis | et |; |\\. |— |\\()(?:${VERBES})(?![\\p{L}\\p{N}_])|` +
    '(?<![\\p{L}\\p{N}_])\\p{L}+(?<!ez)(?<!ons)-(?:le|la|les|lui|en|y|moi)(?![\\p{L}\\p{N}_])',
  'giu',
)
// Un libellé que l'écran ne dit plus ainsi (LIB-Q2, LIB-Q3, LIB-Q6, `grep -n "LIB-Q" HISTORIQUE.md`).
const RENOMMES = /virement personnel|\(BNC, 2035\)|(?<![\p{L}\p{N}_])ignor(?:er|é|ée|és|ées)(?![\p{L}\p{N}_])/giu

interface Definition { cle: string; fonction: string; fichier: string; texte: string }
interface Trouvaille { fonction: string; texte: string; chaine: string }
interface Exception { fonction: string; extrait: string; nombre: number; raison: string }

const parenthese = (t: string, i: number): number => {
  let p = 0
  for (let k = i; k < t.length; k++) {
    if (t[k] === '(') p++
    else if (t[k] === ')' && --p === 0) return k
  }
  return -1
}
const arite = (args: string): number => {
  if (args.trim() === '') return 0
  let p = 0
  let n = 1
  for (const c of args) {
    if (c === '(') p++
    else if (c === ')') p--
    else if (c === ',' && p === 0) n++
  }
  return n
}

// La dernière définition VIVANTE de chaque fonction de `public`, par nom et nombre de paramètres, dans l'ordre où les
// fichiers de l'export s'appliquent (`fichiersDuSchema`, comme `derniereDefinitionSql`).
function dernieresDefinitions(fichiers: readonly { chemin: string; texte: string }[]): Definition[] {
  const vivantes = new Map<string, Definition>()
  for (const { chemin, texte } of fichiers) {
    const evenements: { i: number; creation: boolean; nom: string; n: number; fin: number }[] = []
    for (const m of texte.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\(/gi)) {
      const ouvrante = m.index! + m[0].length - 1
      evenements.push({ i: m.index!, creation: true, nom: m[1], n: arite(texte.slice(ouvrante + 1, parenthese(texte, ouvrante))), fin: finDuCorps(texte, m.index!, m[1]) })
    }
    for (const m of texte.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?public\.(\w+)\(/gi)) {
      const ouvrante = m.index! + m[0].length - 1
      evenements.push({ i: m.index!, creation: false, nom: m[1], n: arite(texte.slice(ouvrante + 1, parenthese(texte, ouvrante))), fin: 0 })
    }
    evenements.sort((a, b) => a.i - b.i)
    for (const e of evenements) {
      const cle = `${e.nom}/${e.n}`
      if (e.creation) vivantes.set(cle, { cle, fonction: e.nom, fichier: chemin, texte: texte.slice(e.i, e.fin) })
      else vivantes.delete(cle)
    }
  }
  return [...vivantes.values()]
}

// Chaque littéral de plus de trois mots d'une définition, commentaires retirés, l'apostrophe doublée de SQL rendue simple.
function litteraux(definition: string): string[] {
  return [...sansCommentaires(definition).matchAll(/'((?:[^']|'')*)'/g)]
    .map((m) => m[1].replace(/''/g, "'"))
    .filter((t) => /\S+\s+\S+\s+\S+\s+\S+/.test(t))
}

function lire(definitions: readonly Definition[], motifs: readonly RegExp[]): Trouvaille[] {
  const trouvees: Trouvaille[] = []
  for (const d of definitions) {
    for (const chaine of litteraux(d.texte)) {
      for (const motif of motifs) {
        const m = [...chaine.matchAll(motif)][0]
        if (m) { trouvees.push({ fonction: d.fonction, texte: m[0], chaine }); break }
      }
    }
  }
  return trouvees
}

// Un littéral par trouvaille (il compte une fois, quel que soit le nombre de ses pronoms). Rangé sous la PREMIÈRE exception
// de sa fonction dont l'extrait est dans sa chaîne ; le reste est une faute ; chaque exception garde son nombre exact.
function juger(trouvees: readonly Trouvaille[], exceptions: readonly Exception[]): string[] {
  const fautes: string[] = []
  const compte = new Map<Exception, number>()
  for (const t of trouvees) {
    const e = exceptions.find((x) => x.fonction === t.fonction && t.chaine.includes(x.extrait))
    if (e === undefined) fautes.push(`${t.fonction} : « ${t.texte} » dans « ${t.chaine.replace(/\s+/g, ' ').slice(0, 90)} »`)
    else compte.set(e, (compte.get(e) ?? 0) + 1)
  }
  for (const e of exceptions) {
    const reel = compte.get(e) ?? 0
    if (reel === 0) fautes.push(`${e.fonction} « ${e.extrait} » : exception de ${e.nombre} qui ne s'applique plus — la retirer`)
    else if (reel !== e.nombre) fautes.push(`${e.fonction} « ${e.extrait} » : ${reel} occurrences, ${e.nombre} permises`)
  }
  return fautes
}

const C = CLIENT_SEUL
const R = A_REPRENDRE
// Chaque exception de tutoiement : la fonction, un extrait du littéral, le nombre EXACT, sa raison. Réunies par fonction.
const EXCEPTIONS_TUTOIEMENT: readonly Exception[] = [
  { fonction: 'affecter_mouvement_bancaire', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'affecter_mouvement_bancaire', extrait: 'porte son taux : choisis-le, ou « exonérée ».', nombre: 1, raison: R },
  { fonction: 'changer_droits_acces', extrait: '« Achats », « Notes de frais » ou « Documents ».', nombre: 1, raison: R },
  { fonction: 'classer_virement_personnel', extrait: 'à une catégorie : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'ecrire_mouvement_compte_bilan', extrait: 'pièces : annule d\'abord ce règlement groupé.', nombre: 1, raison: R },
  { fonction: 'ecrire_mouvement_compte_bilan', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'pour ton dossier : ta saisie n\'en choisit pas.', nombre: 1, raison: C },
  { fonction: 'enregistrer_operation_caisse', extrait: 'recettes en espèces : demande-lui de la poser.', nombre: 1, raison: C },
  { fonction: 'enregistrer_operation_caisse', extrait: 'de ton dossier : demande-lui de la corriger.', nombre: 1, raison: C },
  { fonction: 'enregistrer_operation_caisse', extrait: 'porte son taux : choisis-le, ou « exonérée ».', nombre: 1, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'enregistrées depuis ta lecture : relis ta caisse.', nombre: 1, raison: C },
  { fonction: 'enregistrer_operation_caisse', extrait: 'enregistré depuis ta lecture : relis la caisse.', nombre: 2, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'pas dans la caisse de ce jour : relis ta caisse.', nombre: 1, raison: C },
  { fonction: 'enregistrer_operation_caisse', extrait: 'pas dans la caisse de ce jour : relis la caisse.', nombre: 1, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'pièce de vente de ce jour : relis la caisse.', nombre: 1, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'un encaissement de ce dossier : relis la caisse.', nombre: 1, raison: R },
  { fonction: 'enregistrer_operation_caisse', extrait: 'pas d\'écriture : la base compose la sienne.', nombre: 1, raison: C },
  { fonction: 'enregistrer_paiement_personnel_cotisation', extrait: 'personnel, le % : retire d\'abord ce paiement.', nombre: 1, raison: R },
  { fonction: 'enregistrer_parametres_des_cotisations', extrait: 'lecture : relis-les avant de les enregistrer.', nombre: 1, raison: R },
  { fonction: 'enregistrer_parametres_des_cotisations', extrait: ': dis d\'abord le cumul, ou retire l\'exonération.', nombre: 1, raison: R },
  { fonction: 'enregistrer_reglages_d_export', extrait: 'lecture : relis-les avant de les enregistrer.', nombre: 1, raison: R },
  { fonction: 'enregistrer_saisies_2035', extrait: ': relis les saisies avant de les enregistrer.', nombre: 1, raison: R },
  { fonction: 'enregistrer_saisies_2035e', extrait: 'lecture : relis-les avant de les enregistrer.', nombre: 1, raison: R },
  { fonction: 'garder_ecriture_de_caisse', extrait: 'ce dossier, change ensuite son type en « autre ».', nombre: 1, raison: R },
  { fonction: 'garder_ecriture_de_caisse', extrait: ': retire l\'opération, puis saisis-la de nouveau.', nombre: 1, raison: R },
  { fonction: 'garder_ecriture_paiement_personnel', extrait: ': retire le paiement, puis déclare-le de nouveau.', nombre: 1, raison: R },
  { fonction: 'garder_especes_du_client_hors_des_reprises', extrait: 'pas depuis ton espace : ton cabinet l\'enregistre.', nombre: 1, raison: C },
  { fonction: 'garder_montants_a_la_validation', extrait: 'il est redevable : change son statut de TVA.', nombre: 1, raison: R },
  { fonction: 'garder_signe_et_chronologie_a_la_validation', extrait: 'un avoir qui la cite ; sinon, corrige les lignes.', nombre: 1, raison: R },
  { fonction: 'garder_statut_tva_de_la_caisse', extrait: 'TVA ou en franchise en base : décoche-la d\'abord.', nombre: 1, raison: R },
  { fonction: 'lettrer_pieces', extrait: 'main avec d\'autres : défais d\'abord ce lettrage.', nombre: 1, raison: R },
  { fonction: 'publier_prevision', extrait: 'est déjà publiée pour ce dossier : remplace-la.', nombre: 1, raison: R },
  { fonction: 'publier_situation', extrait: 'est déjà publiée à cette date : remplace-la.', nombre: 1, raison: R },
  { fonction: 'qui_ecrit_la_caisse', extrait: 'franchise en base : ton cabinet tient ta caisse.', nombre: 1, raison: C },
  { fonction: 'rapprocher_cotisation', extrait: 'pièces : annule d\'abord ce règlement groupé.', nombre: 1, raison: R },
  { fonction: 'rapprocher_cotisation', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'rapprocher_cotisation', extrait: 'est ignoré : remets-le d\'abord à traiter.', nombre: 1, raison: R },
  { fonction: 'rapprocher_declaration_tva', extrait: 'pièces : annule d\'abord ce règlement groupé.', nombre: 1, raison: R },
  { fonction: 'rapprocher_declaration_tva', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'rapprocher_declaration_tva', extrait: 'compte de bilan : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'rapprocher_echeance_emprunt', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'refus_de_la_prevision', extrait: 'le jour où elle est établie : recalcule-la.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'pas une pièce de ce dossier : relis ses pièces.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'caisse, c\'est un achat : change d\'abord son type.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'l\'encaissement en espèces de la facture.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'dépasseraient son montant : relis ses paiements.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'montant de tes espèces, ou demande à ton cabinet.', nombre: 1, raison: R },
  { fonction: 'regler_piece_par_la_caisse', extrait: '% € — ou corrige d\'abord le montant de la pièce.', nombre: 1, raison: R },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'pièce figure deux fois : réunis ses parts en une.', nombre: 1, raison: R },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'lu : saisis-le avant de la régler avec d\'autres.', nombre: 1, raison: R },
  { fonction: 'regler_seuil_du_chiffre_d_affaires', extrait: 'sa lecture : relis-le avant de l\'enregistrer.', nombre: 2, raison: R },
  { fonction: 'remplacer_operation_caisse', extrait: 'dans la caisse de ce dossier : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'remplacer_operation_caisse', extrait: 'par ton cabinet : demande-lui de la corriger.', nombre: 1, raison: C },
  { fonction: 'remplacer_operation_caisse', extrait: 'dossier : demande à ton cabinet de la corriger.', nombre: 1, raison: C },
  { fonction: 'remplacer_operation_caisse', extrait: 'ou remplacée depuis ta lecture : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'remplacer_paiement_par_la_caisse', extrait: 'dans la caisse de ce dossier : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'remplacer_paiement_par_la_caisse', extrait: 'par ton cabinet : demande-lui de la corriger.', nombre: 1, raison: C },
  { fonction: 'remplacer_paiement_par_la_caisse', extrait: 'dossier : demande à ton cabinet de la corriger.', nombre: 1, raison: C },
  { fonction: 'remplacer_paiement_par_la_caisse', extrait: 'ou remplacée depuis ta lecture : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'repondre_a_la_demande', extrait: 'est close : ton cabinet n\'attend plus de réponse.', nombre: 1, raison: C },
  { fonction: 'repondre_a_la_demande', extrait: 'pas un dépôt que tu as fait pour cette demande.', nombre: 1, raison: C },
  { fonction: 'retirer_operation_caisse', extrait: 'dans la caisse de ce dossier : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'retirer_operation_caisse', extrait: 'par ton cabinet : demande-lui de la corriger.', nombre: 1, raison: C },
  { fonction: 'retirer_operation_caisse', extrait: 'dossier : demande à ton cabinet de la corriger.', nombre: 1, raison: C },
  { fonction: 'retirer_operation_caisse', extrait: 'ou remplacée depuis ta lecture : relis ta caisse.', nombre: 1, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'd\'abord les recettes en espèces qui le précèdent.', nombre: 2, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'les recettes en espèces qui les précèdent.', nombre: 1, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'ce n\'est pas la caisse : c\'est une note de frais.', nombre: 1, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'd\'abord les sorties d\'espèces qui la suivent.', nombre: 2, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'd\'abord les sorties d\'espèces qui le suivent.', nombre: 3, raison: R },
  { fonction: 'texte_caisse_negative', extrait: 'les recettes en espèces qui précèdent ce jour.', nombre: 1, raison: R },
  { fonction: 'ventiler_mouvement_bancaire', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: R },
  { fonction: 'ventiler_mouvement_bancaire', extrait: 'ou au compte du dirigeant : réunis-les en une.', nombre: 1, raison: R },
  { fonction: 'ventiler_mouvement_bancaire', extrait: 'une recette : choisis son taux, ou « exonérée ».', nombre: 1, raison: R },
]

// Chaque libellé renommé : la même forme ; la reprise suit celle des tutoiements, dans la même migration.
const RENOMME = 'libellé renommé à l\'écran (LIB-Q2, LIB-Q3, LIB-Q6) : '+A_REPRENDRE
const EXCEPTIONS_RENOMMES: readonly Exception[] = [
  { fonction: 'affecter_mouvement_bancaire', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'associer_paiements_assurance_maladie', extrait: 'justifie pas un paiement de l\'assurance maladie.', nombre: 1, raison: RENOMME },
  { fonction: 'ecrire_mouvement_compte_bilan', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'rapprocher_cotisation', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'rapprocher_cotisation', extrait: 'est ignoré : remets-le d\'abord à traiter.', nombre: 1, raison: RENOMME },
  { fonction: 'rapprocher_declaration_tva', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'rapprocher_echeance_emprunt', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'refus_compte_de_bilan', extrait: 'personnel », qui les écrit sur son compte (%s).', nombre: 1, raison: RENOMME },
  { fonction: 'refus_compte_de_bilan', extrait: 'revenu de l\'exploitant est un virement personnel.', nombre: 1, raison: RENOMME },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
  { fonction: 'retirer_virement_personnel', extrait: 'mouvement n\'est pas classé en virement personnel.', nombre: 1, raison: RENOMME },
  { fonction: 'valider_exercice', extrait: 'à traiter : les ignorer avant la validation.', nombre: 1, raison: RENOMME },
  { fonction: 'ventiler_mouvement_bancaire', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
]

describe('les refus de la base vouvoient le cabinet', () => {
  let definitions: Definition[] = []
  let tutoyants: Trouvaille[] = []
  let renommes: Trouvaille[] = []
  beforeAll(() => {
    definitions = dernieresDefinitions(fichiersDuSchema())
    tutoyants = lire(definitions, [TUTOIEMENT, IMPERATIFS])
    renommes = lire(definitions, [RENOMMES])
  }, 120_000)

  it('le relevé part de toutes les dernières définitions, et n’est pas aveugle (plancher)', () => {
    expect(definitions.length).toBeGreaterThanOrEqual(450)
    const cles = new Set(definitions.map((d) => d.cle))
    // Les fonctions surchargées : la dernière définition de CHAQUE nombre de paramètres, jamais celle du dernier fichier seul.
    expect(cles.has('changer_droits_acces/8')).toBe(true)
    expect(cles.has('enregistrer_operation_caisse/8')).toBe(true)
    expect(tutoyants.some((t) => t.fonction === 'changer_droits_acces' && /précise/i.test(t.texte))).toBe(true)
    expect(tutoyants.some((t) => t.fonction === 'texte_caisse_negative')).toBe(true)
    expect(tutoyants.length).toBeGreaterThanOrEqual(60)
    expect(renommes.some((t) => /virement personnel/.test(t.texte))).toBe(true)
  })

  it('aucun refus qui tutoie hors des exceptions, et chaque exception garde son nombre exact', () => {
    expect(juger(tutoyants, EXCEPTIONS_TUTOIEMENT)).toEqual([])
  })

  it('aucun libellé renommé à l’écran hors des exceptions, et chaque exception garde son nombre exact', () => {
    expect(juger(renommes, EXCEPTIONS_RENOMMES)).toEqual([])
  })

  it('chaque exception nomme une fonction existante et un extrait présent dans un de ses littéraux, une raison connue', () => {
    const fonctions = new Set(definitions.map((d) => d.fonction))
    for (const [liste, trouvees, raisons] of [
      [EXCEPTIONS_TUTOIEMENT, tutoyants, [A_REPRENDRE, CLIENT_SEUL]],
      [EXCEPTIONS_RENOMMES, renommes, [RENOMME]],
    ] as const) {
      for (const e of liste) {
        expect(fonctions.has(e.fonction), e.fonction).toBe(true)
        expect(trouvees.some((t) => t.fonction === e.fonction && t.chaine.includes(e.extrait)), `${e.fonction} « ${e.extrait} »`).toBe(true)
        expect(e.nombre, e.extrait).toBeGreaterThan(0)
        expect(raisons, e.extrait).toContain(e.raison)
      }
      const doubles = liste.map((e) => `${e.fonction}|${e.extrait}`)
      expect(new Set(doubles).size, 'deux exceptions identiques').toBe(doubles.length)
    }
  })

  it('le relevé à reprendre : le nombre de littéraux et de fonctions que la migration du registre remplacera', () => {
    const aReprendre = EXCEPTIONS_TUTOIEMENT.filter((e) => e.raison === A_REPRENDRE)
    const fonctions = new Set([...aReprendre, ...EXCEPTIONS_RENOMMES].map((e) => e.fonction))
    expect(aReprendre.reduce((n, e) => n + e.nombre, 0)).toBe(65)
    expect(EXCEPTIONS_TUTOIEMENT.filter((e) => e.raison === CLIENT_SEUL).reduce((n, e) => n + e.nombre, 0)).toBe(16)
    expect(fonctions.size).toBe(34)
  })
})

describe('le scanner des refus de la base mord (défauts plantés)', () => {
  const planter = (nom: string, corps: string, n = 0): Definition[] => dernieresDefinitions([{
    chemin: 'planté.sql',
    texte: `create or replace function public.${nom}(${Array.from({ length: n }, (_, i) => `p${i} int`).join(', ')}) returns void language plpgsql as $$\nbegin\n${corps}\nend\n$$;\n`,
  }])
  const fautes = (defs: Definition[], exceptions: readonly Exception[] = []) => juger(lire(defs, [TUTOIEMENT, IMPERATIFS]), exceptions)

  it('un refus neuf qui tutoie est une faute : un impératif, un pronom, un impératif suivi d’un pronom', () => {
    expect(fautes(planter('fonction_plantee', "raise exception 'Choisis une catégorie avant de continuer.' using errcode = '22023';"))).toHaveLength(1)
    expect(fautes(planter('fonction_plantee', "raise exception 'Ta saisie ne passe pas : votre cabinet la corrige.' using errcode = '22023';"))).toHaveLength(1)
    expect(fautes(planter('fonction_plantee', "raise exception 'La pièce est payée : retire-la d''abord.' using errcode = '22023';"))).toHaveLength(1)
  })

  it('un texte que rend une fonction d’aide est lu aussi, pas seulement un `raise exception`', () => {
    expect(fautes(planter('texte_plante', "return format('Ce paiement de %s € est trop grand : saisis d''abord les recettes.', 1);"))).toHaveLength(1)
  })

  it('un refus au vouvoiement, à l’infinitif ou sans pronom n’est pas une faute', () => {
    expect(fautes(planter('fonction_plantee', "raise exception 'Choisissez une catégorie avant de continuer.' using errcode = '22023';"))).toEqual([])
    expect(fautes(planter('fonction_plantee', "raise exception 'Ce classement est à annuler d''abord, puis la catégorie à choisir.' using errcode = '22023';"))).toEqual([])
    expect(fautes(planter('fonction_plantee', "raise exception 'Une catégorie est à choisir.' using errcode = '22023';"))).toEqual([])
  })

  it('une exception qui ne tutoie plus, ou dont le nombre change, est une faute', () => {
    const e: Exception = { fonction: 'fonction_plantee', extrait: 'Choisis une catégorie', nombre: 1, raison: A_REPRENDRE }
    expect(fautes(planter('fonction_plantee', "raise exception 'Choisis une catégorie avant de continuer.' using errcode = '22023';"), [e])).toEqual([])
    expect(fautes(planter('fonction_plantee', "raise exception 'Choisissez une catégorie avant de continuer.' using errcode = '22023';"), [e])).toHaveLength(1)
    expect(fautes(planter('fonction_plantee', "raise exception 'Choisis une catégorie avant de continuer.' using errcode = '22023';\nraise exception 'Choisis une catégorie ailleurs.' using errcode = '22023';"), [e])).toHaveLength(1)
  })

  it('la dernière définition de chaque nombre de paramètres est vivante, un `drop function` retire la sienne', () => {
    const f = (t: string) => ({ chemin: 'planté.sql', texte: t })
    const corps = (args: string, msg: string) => `create or replace function public.f(${args}) returns void language plpgsql as $$\nbegin\nraise exception '${msg}';\nend\n$$;\n`
    const vivantes = dernieresDefinitions([
      f(corps('a int', 'Choisis une catégorie ici.') + corps('a int, b int', 'Choisis une autre catégorie.')),
      f(corps('a int', 'Choisissez une catégorie ici.') + 'drop function public.f(int, int);\n'),
    ])
    expect(vivantes.map((d) => d.cle)).toEqual(['f/1'])
    expect(vivantes[0].texte).toContain('Choisissez')
  })

  it('un libellé renommé qu’un refus neuf reprendrait est une faute', () => {
    const defs = planter('fonction_plantee', "raise exception 'Ce mouvement est classé en virement personnel.' using errcode = '22023';")
    expect(juger(lire(defs, [RENOMMES]), [])).toHaveLength(1)
  })
})

