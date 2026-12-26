import { supabase } from './supabase'
import { comptesDeBanqueDuDossier, planDuMouvement, type BanquesDuDossier } from './banqueDuMouvement'
import { estContrepartieCaisse, ligneContrepartieBanque } from './ecritures'
import { lignesReglementEngagement, type ModeleComptable } from './engagement'
import { autresPaiementsDesReglements, reglementDuMouvementAvecEcart } from './ecartsDeReglement'
import { ECARTS_DE_REGLEMENT_PREVUS } from './rolesDuChange'
import { dateLocaleDe } from './format'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE } from './paiementParLaCaisse'
import { PAIEMENT_DE_LA_DETTE_REPRISE_PREVU } from './paiementDeLaDetteReprise'
import { ecritureRedateeSansPaiement, estNoteDeLExploitant } from './noteDeFraisEnTresorerie'
import type { PlanComptable } from './planComptable'
import { partsDesPaiements, type PaiementParLeReleve } from './rattachement'
import type { Piece } from './types'

// Les comptes qu'une note de frais porte sans que ce soit sa CHARGE : la banque d'un paiement — l'un des 512 du dossier
// (MCB5, quatrième partie) —, sa TVA, et la contrepartie au compte de l'exploitant — ceux du PLAN du dossier.
function comptesHorsCharge(plan: PlanComptable, comptesDeBanque: ReadonlySet<string>): ReadonlySet<string> {
  return new Set([...comptesDeBanque, plan.exploitant, plan.tva_deductible, plan.tva_immobilisations])
}

// LES 512 DU DOSSIER DANS UNE REQUÊTE (MCB5, quatrième partie). Un seul — drapeau baissé, ou un dossier dont aucun compte ne
// tient son 512 — : le filtre d'hier, `eq` ou `neq` au caractère près (contrepartieBanque.test.ts relit les filtres). Plusieurs :
// `in` ou `not in` sur l'ensemble. Les numéros de compte sont des chiffres (`comptes_bancaires_512_propre`, MCB1 ; le plan
// les juge de même) : la liste de PostgREST n'a rien à échapper.
function listeDesComptes(comptes: ReadonlySet<string>): string {
  return `(${[...comptes].sort().join(',')})`
}

// Les deux seules opérations d'écritures qui parlent à Supabase, tenues à l'écart de `ecritures.ts`
// pour que celui-ci reste purement calculatoire. Ce n'est pas qu'une question de rangement : un
// module qui importe le client Supabase lève au chargement quand les variables d'environnement
// manquent, ce qui rendait tout le cœur comptable — soldes, contrôle débit = crédit, balance —
// impossible à exécuter en test. Même raison que pour `comptes.ts` (voir son en-tête).

// Palier 5+ — vraie partie double. Une écriture générée depuis une pièce (voir EcrituresTab) n'a
// jusqu'ici qu'une moitié : la charge/le produit (+ la TVA le cas échéant), jamais la contrepartie
// banque — donc jamais un débit=crédit exploitable tel quel par un logiciel de comptabilité. Cette
// fonction ajoute cette contrepartie dès qu'on connaît le mouvement bancaire réel (le rapprochement),
// avec le montant réel du mouvement (celui de la pièce peut différer d'un centime — frais bancaires,
// arrondi...) et son sens déduit du signe de ce même mouvement — jamais du type de la pièce (achat/
// vente) : un compte banque est un compte d'actif, une entrée d'argent (montant positif) l'augmente
// donc au débit, une sortie (négatif) le diminue au crédit, quel que soit le type de la pièce en face.
// Déduire le sens du type de pièce fonctionne pour le cas normal (une vente encaissée, un achat payé)
// mais se trompe dès que le mouvement réel va dans l'autre sens que prévu (un remboursement, un avoir
// réglé) — dépendre du signe réel évite ce piège. Best-effort et idempotente : appelée aussi bien
// depuis un rapprochement (Banque) que depuis une génération d'écritures sur une pièce déjà
// rapprochée (Écritures) — sans jamais dupliquer la ligne si elle existe déjà.
//
// Les deux fonctions lèvent si la base refuse l'écriture, plutôt que de rendre la main comme si de
// rien n'était. Ce sont des écritures comptables : leur absence ne se voit qu'indirectement, une
// pièce comptée « en attente de rapprochement bancaire » dans la Checklist sans qu'on sache que
// l'écriture a en réalité été refusée. BanqueTab vérifiait déjà l'erreur du rapprochement lui-même
// avant d'enchaîner ici (voir son commentaire) ; le contrôle s'arrêtait à cette frontière.
//
// EN ENGAGEMENT (lib/engagement.ts), le rapprochement écrit le RÈGLEMENT de la pièce : le compte de
// tiers contre la banque, à la date du mouvement. Rien n'y est redaté — la facture reste à sa date,
// c'est tout l'objet de ce modèle. Sans valeur par défaut pour le modèle : appelée en trésorerie sur un
// dossier en engagement, elle redaterait sa facture au paiement.
//
// `paiement` : le mouvement entier d'un rapprochement simple, ou la PART d'un virement qui règle
// plusieurs pièces (lib/reglementGroupe.ts) — la contrepartie porte ce qu'il paie de CETTE pièce.
//
// LES COMPTES SONT CEUX DU PLAN DU DOSSIER, que le modèle porte (lib/planComptable.ts) : la banque qu'elle écrit, et
// celles qu'elle RETROUVE — la banque d'un autre paiement, le compte de l'exploitant d'une note de frais, la dette d'un
// bien. Retrouvées sur un numéro par défaut, dans un dossier qui en tient un autre, elles se tairaient : la
// contrepartie de l'exploitant ne serait jamais retirée, et la pièce resterait redatée à tort.
//
// UN PAIEMENT PAR LE RELEVÉ SEULEMENT (le type le dit) : celui de la caisse (étape C9a) n'a pas de mouvement, et sa
// contrepartie s'écrit avec les écritures de sa pièce, par la génération et « Régénérer » (`lignesPourPiece`). Ici, une
// pièce déjà payée par la caisse est une pièce qu'un AUTRE paiement règle : ses lignes ne se redatent pas, et le contrôle
// des écritures demande « Régénérer », qui les répartit entre les deux moyens. Et la ligne d'une opération de caisse ne se
// redate jamais : la garde du brouillon refuse de la modifier (`garder_ecriture_de_caisse`), et la refuser emporterait la
// redate de toute la pièce. Tant que la migration n'est pas en base (`PAIEMENT_PAR_LA_CAISSE_EXPORTE` baissé), aucune ligne
// ne cite à la fois une pièce et une opération de caisse — la garde d'aujourd'hui le refuse : rien à écarter, et les
// requêtes sont celles d'hier, filtre pour filtre (contrepartieBanque.test.ts joue les deux états).
//
// LA BANQUE EST CELLE DU COMPTE DU MOUVEMENT (MCB5, quatrième partie ; lib/banqueDuMouvement.ts) : la contrepartie et le
// règlement s'écrivent au 512 de son compte bancaire (`planDuMouvement` ; le plan lui-même au rôle : hier), et la banque
// qu'elle RETROUVE est l'un des 512 du dossier. Une banque qui ne se sait pas LÈVE avant toute lecture : rien ne s'écrit,
// l'appelant le dit (le rapprochement est déjà enregistré, et « Régénérer » écrira la contrepartie une fois les comptes lus).
export async function synchroniserContrepartieBanque(
  dossierId: string, piece: Piece, paiement: Pick<PaiementParLeReleve, 'id' | 'date' | 'montant' | 'compte_bancaire_id'>,
  modele: ModeleComptable, banques: BanquesDuDossier,
) {
  const duMouvement = planDuMouvement(modele.plan, paiement, banques)
  if ('refus' in duMouvement) throw new Error(duMouvement.refus)
  const plan = duMouvement.plan
  const comptesDeBanque = comptesDeBanqueDuDossier(modele.plan, banques)
  const { data: existantes, error: lectureError } = await supabase
    .from('ecritures_brouillon')
    .select('id, compte, ligne_bancaire_id, piece_id, operation_caisse_id')
    .eq('piece_id', piece.id)
  if (lectureError) throw lectureError
  if (modele.mode === 'engagement') {
    // Même garde qu'en trésorerie : rien tant que la facture n'est pas générée — la génération écrira
    // la facture ET ses règlements. Et idempotente PAR MOUVEMENT, non par pièce : une pièce payée en
    // plusieurs fois reçoit un règlement par paiement, et un second passage n'en double aucun.
    if (!existantes || !existantes.some((e) => !e.ligne_bancaire_id)) return
    if (existantes.some((e) => e.ligne_bancaire_id === paiement.id)) return
    // Le règlement solde le compte de tiers que la FACTURE a crédité : 404000 pour la facture d'un bien
    // immobilisé, que l'écriture générée porte déjà — le lire là évite de relire le registre ici, et un
    // règlement au 401 laisserait au 404 une dette payée.
    const immobilisation = existantes.some((e) => !e.ligne_bancaire_id && e.compte === plan.fournisseurs_immobilisations)
    // LE DRAPEAU DU CHANGE LEVÉ (ligne 31, lib/ecartsDeReglement.ts), le règlement qui solde une facture porte son écart à
    // part : il se juge sur le total des paiements de la pièce, que disent les banques de ses autres règlements, relues
    // avec leur sens, leur montant et leur date. Drapeau baissé, rien de plus n'est lu : la requête d'hier, seule.
    let reglement = lignesReglementEngagement(dossierId, piece, paiement, modele.compteNotesDeFrais, immobilisation, plan)
    if (ECARTS_DE_REGLEMENT_PREVUS) {
      const { data: banques, error: banquesError } = await supabase
        .from('ecritures_brouillon')
        .select('compte, ligne_bancaire_id, sens, montant, date')
        .eq('piece_id', piece.id)
      if (banquesError) throw banquesError
      reglement = reglementDuMouvementAvecEcart(dossierId, piece, paiement,
        autresPaiementsDesReglements(banques ?? [], comptesDeBanque, paiement.id), modele.compteNotesDeFrais, immobilisation, plan)
    }
    if (reglement.length === 0) return
    const { error } = await supabase.from('ecritures_brouillon').insert(reglement)
    if (error) throw error
    return
  }
  // Rien à faire tant que la pièce n'a pas encore sa ligne de charge/produit (catégorie sans compte
  // comptable, ou "Générer les écritures" pas encore lancé) — la contrepartie viendra d'elle-même au
  // prochain passage. À distinguer d'une lecture en échec, ci-dessus : sans ce contrôle, une lecture
  // refusée rendait `existantes` nul et ressemblait à « pas encore d'écriture », donc à un abandon
  // silencieux et légitime.
  if (!existantes || existantes.length === 0) return
  // LA FACTURE D'UN BIEN REPRIS DONT LA DETTE EST PAYÉE (la préparée n° 131, son drapeau levé ; la relecture adverse du 25/12/2026) :
  // ses seules lignes sont ce paiement — le compte du rôle `fournisseurs_immobilisations` et la banque, qui citent leur mouvement —,
  // aucune charge à contre-passer. Un second mouvement rapproché d'elle recevait une ligne de 512 seule, l'écriture déséquilibrée
  // jusqu'à « Réécrire » ; son écriture est le paiement de la dette reprise, que le geste de sa fiche écrit, et la validation le
  // retient sans lui (le filet de la 131). En trésorerie, seule la 131 écrit ce compte sous une pièce. Baissé : la requête d'hier.
  if (PAIEMENT_DE_LA_DETTE_REPRISE_PREVU && existantes.every((e) => e.ligne_bancaire_id != null
    && (comptesDeBanque.has(e.compte) || e.compte === modele.plan.fournisseurs_immobilisations))) return
  // IDEMPOTENTE PAR MOUVEMENT, et non plus par pièce : elle sortait dès que la pièce portait UNE
  // contrepartie, donc une pièce payée en deux fois — un acompte puis un virement groupé — ne recevait
  // jamais la seconde, et son écriture restait déséquilibrée.
  if (existantes.some((e) => comptesDeBanque.has(e.compte) && e.ligne_bancaire_id === paiement.id)) return
  const contrepartie = ligneContrepartieBanque(dossierId, piece, paiement, plan)
  if (!contrepartie) return

  // L'ÉCRITURE PASSE À LA DATE DU PAIEMENT, comme la 2035 compte la pièce (lib/rattachement.ts) :
  // générée avant le rapprochement, elle portait la date de facture, et une facture de décembre
  // réglée en janvier aurait gardé sa charge dans l'exercice d'avant. Seulement quand CE paiement
  // RÈGLE la pièce à lui seul, et qu'aucun autre ne la paie déjà : un paiement partiel, ou le second
  // d'une pièce payée en plusieurs fois, laisse les lignes où elles sont, et le contrôle des écritures
  // demande alors « Régénérer », qui les répartit entre les paiements et la facture.
  //
  // AVANT la contrepartie, et c'est l'ordre qui garde les messages vrais : si la date échoue, rien
  // n'est écrit ; si la contrepartie échoue ensuite, l'écriture est à la bonne date et l'appelant dit
  // bien que la contrepartie n'a pas été créée.
  const autrePaiement = existantes.some((e) => comptesDeBanque.has(e.compte) || estContrepartieCaisse(e))
  if (!autrePaiement && partsDesPaiements(piece, [paiement]).reste === 0) {
    // Une NOTE DE FRAIS que ce virement rembourse en entier n'est plus due au dirigeant : sa contrepartie au compte
    // de l'exploitant (`ligneContrepartieDirigeant`) part AVANT la redate — redatée, elle resterait à côté de la
    // banque, et l'écriture compterait deux fois ce que la banque paie déjà. Un remboursement partiel la laisse en
    // place, comme la charge : le contrôle des écritures demande alors « Régénérer », qui la recalcule. Seulement
    // quand la charge est AILLEURS : rangée dans une catégorie au 108000, la note y porte sa charge et n'a pas de
    // contrepartie à part (`estContrepartieDirigeant`) — la retirer effacerait la dépense.
    const horsCharge = comptesHorsCharge(plan, comptesDeBanque)
    const chargeAilleurs = existantes.some((e) => !horsCharge.has(e.compte))
    if (piece.type_piece === 'note_frais' && chargeAilleurs && existantes.some((e) => e.compte === plan.exploitant)) {
      const { error: dirigeantError } = await supabase.from('ecritures_brouillon')
        .delete().eq('piece_id', piece.id).eq('compte', plan.exploitant)
      if (dirigeantError) throw dirigeantError
    }
    const sansBanque = supabase.from('ecritures_brouillon').update({ date: paiement.date }).eq('piece_id', piece.id)
    const redate = comptesDeBanque.size === 1
      ? sansBanque.neq('compte', modele.plan.banque)
      : sansBanque.not('compte', 'in', listeDesComptes(comptesDeBanque))
    const { error: dateError } = await (PAIEMENT_PAR_LA_CAISSE_EXPORTE ? redate.is('operation_caisse_id', null) : redate)
    if (dateError) throw dateError
  }

  const { error } = await supabase.from('ecritures_brouillon').insert(contrepartie)
  if (error) throw error
}

// Retire la contrepartie banque d'une pièce — appelée quand un rapprochement est annulé, sinon la
// ligne banque resterait affichée comme si le mouvement était toujours rapproché. Celle de CE mouvement
// seulement : elle retirait toutes celles de la pièce, donc annuler l'un de ses deux paiements effaçait
// aussi la contrepartie de l'autre.
//
// Et l'écriture RETOURNE À LA DATE DE SA FACTURE quand plus aucun paiement ne la date (voir
// `rendreAuxDatesDeFacture`). `piece` nul — une pièce que l'écran n'a pas sous la main — laisse la date
// telle quelle, et le contrôle des écritures la signalera.
//
// EN ENGAGEMENT, elle retire le RÈGLEMENT de CE mouvement, ses deux lignes, et rien d'autre : la
// facture reste à sa date, et les règlements des autres paiements de la pièce restent en place.
//
// Les lignes PROPRES au mouvement, jamais une ligne qui porte une facture ou un encaissement (le lot de R1, migration
// `lignes_propres_au_mouvement`, comme les dix-huit fonctions du relevé) : un mouvement libéré peut porter encore les
// lignes d'une vente facturée — la banque d'un encaissement contre-passé sans mouvement, et celle de sa contre-passation —,
// qui ne se retirent que par leur fonction ; les emporter, G5 le refuserait, APRÈS que l'écran a délié le mouvement, et
// le règlement de la pièce resterait au brouillon. En trésorerie, le filtre de la pièce suffit : aucune ligne d'une vente
// facturée ne porte de pièce (`ecrire_vente_facturee` les écrit sans pièce, et G5 refuse qu'une autre écriture les change).
export async function retirerContrepartieBanque(
  ligneId: string, pieceId: string, piece: Pick<Piece, 'date_piece' | 'created_at' | 'type_piece'> | null, modele: ModeleComptable,
  banques: BanquesDuDossier,
) {
  if (modele.mode === 'engagement') {
    const { error } = await supabase.from('ecritures_brouillon').delete().eq('ligne_bancaire_id', ligneId)
      .is('facture_id', null).is('encaissement_id', null)
    if (error) throw error
    return
  }
  // Les 512 du dossier qui ne se savent pas : la pièce ne pourrait pas retourner à sa facture (`rendreAuxDatesDeFacture`) —
  // rien ne s'efface, pas même la ligne de ce mouvement, et l'appelant dit que l'écriture reste.
  if (piece && banques.cas === 'retenu') throw new Error(banques.raison)
  const { error } = await supabase.from('ecritures_brouillon').delete().eq('piece_id', pieceId).eq('ligne_bancaire_id', ligneId)
  if (error) throw error
  if (!piece) return
  await rendreAuxDatesDeFacture([{ id: pieceId, ...piece }], modele, banques)
}

// Les pièces qu'un mouvement a cessé de payer — un rapprochement annulé, un règlement groupé retiré ou
// réglé de nouveau sans elles — RETOURNENT À LA DATE DE LEUR FACTURE quand plus aucune contrepartie
// banque ni caisse ne les date : elles comptent de nouveau là où la 2035 les compte (lib/rattachement.ts). Une
// pièce qu'un autre paiement date encore garde ses lignes, et le contrôle des écritures demande
// « Régénérer », qui les répartit entre les paiements qui restent. La base a déjà retiré les lignes du
// mouvement quand c'est elle qui l'a défait (`retirer_reglement_groupe`, `regler_pieces_par_mouvement`).
//
// UNE PIÈCE PAYÉE AUSSI PAR LA CAISSE (étape C9a) est datée par ce paiement-là : elle ne retourne pas à sa facture, et
// garde ses lignes jusqu'à « Régénérer ». Et la ligne d'une opération de caisse ne se redate jamais (la garde du
// brouillon la refuse) : elle est écartée de la mise à jour. Le drapeau baissé, ni l'une ni l'autre ne se lit : les
// requêtes sont celles d'hier.
//
// EN ENGAGEMENT, rien : la facture n'a jamais quitté sa date.
//
// UNE CONTREPARTIE SUR L'UN DES 512 DU DOSSIER (MCB5, quatrième partie) date encore la pièce : un paiement du livret aussi.
// `banques` sans défaut ; un seul 512, le filtre d'hier.
//
// LA DATE ET LE TYPE SE RELISENT EN BASE AU MOMENT D'ÉCRIRE (REGLGROUPE-Q1 (A), réponse du cabinet du 25/12/2026) : la pièce qu'un
// règlement refait relâche n'est pas relue sous sa version par l'écran (seules celles qu'il règle le sont, VERROU57-Q4), et sa date
// a pu changer ailleurs depuis la lecture. `pieces` ne sert plus qu'à nommer les pièces ; une relecture refusée lève avant toute
// écriture (l'appelant le dit, « Régénérer » remet en place) ; une pièce qui n'est plus en base n'a plus aucune ligne à son
// identifiant (la clé du brouillon est `on delete set null`) : rien ne s'écrit.
export async function rendreAuxDatesDeFacture(
  pieces: readonly Pick<Piece, 'id'>[], modele: ModeleComptable, banques: BanquesDuDossier,
) {
  if (modele.mode === 'engagement') return
  // Les comptes bancaires en cours de lecture ou illisibles (contrepartie-banque#1) : seul le 512 du rôle se compterait, et la
  // pièce encore payée par un second compte au 512 propre perdrait toute son écriture. Rien ne se lit ni ne s'efface : le refus dit
  // pourquoi, et l'appelant ce qui n'est pas fait.
  if (banques.cas === 'retenu') throw new Error(banques.raison)
  const comptesDeBanque = comptesDeBanqueDuDossier(modele.plan, banques)
  for (const piece of pieces) {
    const compte = supabase.from('ecritures_brouillon').select('id', { count: 'exact', head: true }).eq('piece_id', piece.id)
    const { count, error: lectureError } = await (comptesDeBanque.size === 1
      ? compte.eq('compte', modele.plan.banque)
      : compte.in('compte', [...comptesDeBanque].sort()))
    if (lectureError) throw lectureError
    // Un compte que la base n'a pas rendu ne dit pas « plus aucun paiement » : on ne redate rien plutôt
    // que de ramener à sa facture une pièce qu'un paiement date peut-être encore.
    if (count == null || count > 0) continue
    if (PAIEMENT_PAR_LA_CAISSE_EXPORTE) {
      const { count: parLaCaisse, error: caisseError } = await supabase.from('ecritures_brouillon')
        .select('id', { count: 'exact', head: true }).eq('piece_id', piece.id).not('operation_caisse_id', 'is', null)
      if (caisseError) throw caisseError
      if (parLaCaisse == null || parLaCaisse > 0) continue
    }
    const { data: lue, error: relectureError } = await supabase.from('pieces')
      .select('date_piece, created_at, type_piece').eq('id', piece.id).maybeSingle()
    if (relectureError) throw relectureError
    if (!lue) continue
    // GEN-Q3 (A), 03/12/2026 : une pièce que plus aucun paiement ne règle ATTEND SON PAIEMENT (`attendSonPaiement`,
    // lib/ecritures.ts, DEMO2-Q4) — rien ne s'écrit pour elle, donc son écriture se RETIRE au lieu de retourner à la date de
    // sa facture, où elle compterait une charge que la 2035 ne compte pas. SAUF la note de frais de l'exploitant écrite face à
    // lui (une ligne à son compte) : elle n'attend aucun paiement et garde son écriture, rendue à sa date comme hier. Le type
    // d'abord (`ecritureRedateeSansPaiement`, lib/noteDeFraisEnTresorerie.ts) : la part personnelle d'un achat est aussi au
    // compte de l'exploitant (PARTND), et l'achat ne lit pas ce compte. Un compte que la base n'a pas rendu ne dit pas « aucune
    // ligne à l'exploitant » : côté prudent, la note est redatée.
    let faceALExploitant: number | null = null
    if (estNoteDeLExploitant(lue, modele.mode)) {
      const { count, error: exploitantError } = await supabase.from('ecritures_brouillon')
        .select('id', { count: 'exact', head: true }).eq('piece_id', piece.id).eq('compte', modele.plan.exploitant)
      if (exploitantError) throw exploitantError
      faceALExploitant = count
    }
    if (!ecritureRedateeSansPaiement(lue, modele.mode, faceALExploitant)) {
      const { error: retraitError } = await supabase.from('ecritures_brouillon').delete().eq('piece_id', piece.id)
      if (retraitError) throw retraitError
      continue
    }
    const redate = supabase.from('ecritures_brouillon')
      .update({ date: lue.date_piece ?? dateLocaleDe(lue.created_at) }).eq('piece_id', piece.id)
    const { error: dateError } = await (PAIEMENT_PAR_LA_CAISSE_EXPORTE ? redate.is('operation_caisse_id', null) : redate)
    if (dateError) throw dateError
  }
}
