// CE QU'UN RETRAIT LAISSE DERRIÈRE LUI (25/12/2026, `--tout-le-parcours`, l'étape 12u d'enBase.mts, après 12s). Sur l'exercice
// ouvert, sous la session du chef, chaque geste du cabinet que 12s ne défaisait pas est FAIT puis DÉFAIT par la fonction de
// l'application (le module de src/lib/ que l'écran appelle, puis la même fonction SQL ou la même requête, par le PostgREST de
// poche), et le dossier, à la fin, doit être EXACTEMENT celui d'avant : les lignes du brouillon, du relevé, des pièces, des parts,
// des échéances, des règles, de la caisse et des paramètres, à l'octet (identifiants et instants mis à part), la balance du
// brouillon, et la Clôture (validable, ses préalables, les écarts de la concordance, les cases). La validation de 2026 (12v) suit.
//   - la ventilation de 12s retirée (`retirer_ventilation_mouvement_bancaire`), puis refaite ; le règlement groupé de 12s retiré
//     (`retirer_reglement_groupe`, puis `rendreAuxDatesDeFacture`, l'ordre de BanqueTab), puis refait et « Générer » ;
//   - sept mouvements ajoutés au relevé d'octobre (importés après lui : le remède de la carte « Un relevé ne tient plus » les
//     désigne en trop), chacun classé puis déclassé par l'écran : un virement personnel (`classer_virement_personnel`,
//     `retirer_virement_personnel`), un compte de bilan (`ecrire_mouvement_compte_bilan`, `retirer_mouvement_compte_bilan`), une
//     échéance d'emprunt (`rapprocher_echeance_emprunt`, `retirer_echeance_emprunt`), une affectation qui apprend sa règle puis le
//     lot des règles sur son jumeau (`affecter_mouvement_bancaire`, `regles_affectation_bancaire`, `planAffectationParRegles`,
//     `envoisDuLot`, `affecter_mouvements_bancaires`), « Ne pas comptabiliser », « Toujours ignorer » (la règle et son sens) ; le
//     remède refuse chacun tant qu'il est classé, puis les retire tous (`retirerLeMouvement`), la requête de l'écran ;
//   - une précision sur un mouvement (`ecrire_precision_mouvement`, une parole datée : elle reste, et le remède la voit) ;
//   - une échéance payée depuis le compte personnel (`enregistrer_paiement_personnel_cotisation`), régularisée (l'organisme, l'année
//     payée, la nature et la part), le paiement retiré (`retirer_paiement_personnel_cotisation`), l'échéance supprimée ; la
//     régularisation d'une échéance RAPPROCHÉE (son écriture réécrite dans le geste), puis remise ;
//   - les paramètres des cotisations (`enregistrer_parametres_des_cotisations`), puis remis ;
//   - une pièce neuve déposée puis supprimée (la ligne, puis le fichier : `retirerFichiers`) ; la suppression d'une pièce que la
//     caisse paie (refusée, et dite par `refusDeSuppressionParLaCaisse`) ; le changement de type d'une pièce rapprochée (refusé par
//     l'écran et par la base) ; une pièce rapprochée redatée par la fiche, puis remise ; le fichier d'une pièce remplacé, puis remis.
// Chaque affirmation a son contrôle en base ; ce qui n'est pas un défaut établi se dit en constat.
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import type { ContexteDuParcours, LuDuParcours } from './parcoursEnBase.mts'
import type { Categorie, ControleReleveBancaire, CotisationDeclaree, LigneBancaire, Piece, RegleAffectationBancaire } from '../../src/lib/types'
import { modeleDuMouvement } from '../../src/lib/banqueDuMouvement'
import { ecritureDeLaVentilation, refusVentilation, type PartSaisie } from '../../src/lib/ventilationBanque'
import { refusReglementGroupe, rejetAccepte, type PartReglement } from '../../src/lib/reglementGroupe'
import { reglerPieceSurBanque } from '../../src/lib/reglementBanque'
import { rendreAuxDatesDeFacture, synchroniserContrepartieBanque } from '../../src/lib/contrepartieBanque'
import { ecritureDuVirementPersonnel, refusVirementPersonnel } from '../../src/lib/virementPersonnel'
import { comptesDeBilanProposes, ecritureDuCompteDeBilan, refusCompteDeBilanDuMouvement } from '../../src/lib/compteDeBilan'
import { ecritureDeLEcheance, echeancesOccupees, refusDecoupage, refusEcheanceEmprunt, type DecoupageEcheance } from '../../src/lib/echeanceEmprunt'
import { ecritureDuMouvement, refusAffectation } from '../../src/lib/affectationBanque'
import {
  envoisDuLot, justificatifPossible, motifPropose, normaliserPourRegle, planAffectationParRegles, refusMotif, sensDuMouvement,
} from '../../src/lib/reglesAffectation'
import { restesAReglerDesPieces } from '../../src/lib/controles'
import { AUCUN_CANDIDAT } from '../../src/lib/mouvementsDesVentes'
import { refusDeLaRegleNeuveSelon, type RegleDeSens } from '../../src/lib/sensDesReglesIgnorees'
import { argumentsDeLaPrecision } from '../../src/lib/banqueClient'
import { argumentsDeLaDeclaration, refusPaiementPersonnel, refusRetraitPaiementPersonnel } from '../../src/lib/cotisationPersonnelle'
import {
  exercicesDesEcheances, jugerLaModification, lueAvecSaDescription, lueAvecSaPart, saisieDe, type ContexteDesGestes, type ValeursDeLEcheance,
} from '../../src/lib/gestesDesEcheances'
import { lireLesParametresDesCotisations } from '../../src/lib/parametresDesCotisationsLecture'
import {
  memesValeurs, parametresDeLEnregistrement, saisieDe as saisieDesParametres, valeursLues, valeursSaisies,
} from '../../src/lib/parametresDesCotisations'
import { relevesQuiNeTiennentPlus } from '../../src/lib/relevesQuiNeTiennentPlus'
import { identifiantsACiter, mouvementsEnTrop, refusDesCitations } from '../../src/lib/remedeDuReleve'
import { lireLesCitations, retirerLeMouvement } from '../../src/lib/remedeDuReleveLecture'
import { retirerFichiers } from '../../src/lib/stockage'
import { refusDeSuppressionParLaCaisse } from '../../src/lib/paiementParLaCaisseEcran'
import { refusDuTypeDUnePieceReglee } from '../../src/lib/typeDUnePieceReglee'
import { refusDeSuppressionParUneEcritureLibre } from '../../src/lib/pieceCiteeParUneEcritureLibre'
import { composerEcrituresLibres, ecritureLibrePourLaBase, type SaisieDEcritureLibre } from '../../src/lib/ecritureLibre'
import { enregistrerEcritureLibre, retirerEcritureLibre } from '../../src/lib/ecrituresLibresLecture'
import { colonnesRetenues } from '../../src/lib/versionTenueParLaBase'
import { retenirLaVersionLue } from '../../src/lib/versionLue'

/** Ce que l'étape lit de plus que 12s (la lecture d'enBase.mts porte ces tables). */
interface LuDesRetraits extends LuDuParcours {
  controles: ControleReleveBancaire[]; emprunts: { id: string; duree_mois: number }[]
  ventilations: { ligne_bancaire_id: string }[]; reglements: { ligne_bancaire_id: string; piece_id: string | null; montant: number | string }[]
}
export interface ContexteDesRetraits extends ContexteDuParcours {
  /** La Clôture de l'exercice ouvert, comme l'écran la calcule : validable, préalables, écarts de la concordance, cases. */
  cloture: () => Promise<string>
}

const centimes = (x: number | string) => Math.round(Number(x) * 100)
const ligneLue = (l: LigneBancaire): LigneBancaire => ({ ...l, montant: Number(l.montant) })
const decrire = (lignes: LuDuParcours['brouillon']) => lignes.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')
const sql = (s: string) => `'${s.replaceAll("'", "''")}'`

/** Les tables que l'étape touche, et les colonnes qu'un geste refait change sans rien dire (identifiants, instants, auteur). */
const TABLES: readonly [string, readonly string[]][] = [
  ['ecritures_brouillon', ['id', 'created_at']],
  ['lignes_bancaires', ['created_at', 'updated_at']],
  ['pieces', ['updated_at']],
  ['ventilations_bancaires', ['id', 'created_at']],
  ['reglements_groupes', ['id', 'created_at']],
  ['cotisations_declarees', ['updated_at']],
  ['operations_caisse', []],
  ['regles_affectation_bancaire', ['id', 'created_at']],
  ['regles_bancaires_ignorees', ['id', 'created_at']],
  ['parametres_des_cotisations', ['created_at', 'updated_at', 'modifie_par', 'modifie_le']],
  ['debuts_d_activite', ['created_at', 'updated_at', 'modifie_par', 'modifie_le']],
  ['controles_releves_bancaires', []],
  ['tiers_categories', ['id', 'created_at', 'updated_at']],
  ['ecritures_libres', []],
]

export async function jouerLesRetraits(ctx: ContexteDesRetraits): Promise<void> {
  const { an, dossier, run } = ctx
  const lire = () => ctx.lire() as LuDesRetraits
  const duCompte = (lu: LuDuParcours) => lu.lignes.filter((l) => l.compte_bancaire_id === ctx.compteBancaire).map(ligneLue)
  const ligne = (id: string) => duCompte(lire()).find((l) => l.id === id) ?? null
  const modeleDe = (l: LigneBancaire) => {
    const m = modeleDuMouvement(ctx.modele, l, ctx.moteurs(lire()).banques)
    if ('refus' in m) throw new Error(m.refus)
    return m.modele
  }
  const ecritesSur = (id: string) => decrire(lire().brouillon.filter((e) => e.ligne_bancaire_id === id))
  const verdicts: { geste: string; juste: boolean; preuve: string }[] = []
  const juger = (geste: string, juste: boolean, preuve: string) => {
    verdicts.push({ geste, juste, preuve })
    console.log(`  12u. ${geste} : ${juste ? 'juste' : 'DÉFAUT'} — ${preuve}`)
    if (!juste) ctx.constat(`12u. ${geste} : ${preuve}`)
  }
  const rpc = async (fonction: string, args: Record<string, unknown>): Promise<string | null> => {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error } = await poche.rpc(fonction, args)
    return error ? `${error.code ?? ''} « ${String(error.message).slice(0, 240)} »` : null
  }
  const ids = (n: number) => `${run}-0000-4000-8098-${String(n).padStart(12, '0')}`

  // ── L'état d'avant, table par table, et la Clôture ────────────────────────────────────────────────────────────────────
  const etat = (): Map<string, string[]> => new Map(TABLES.map(([t, sans]) => [t, JSON.parse(ctx.requete(
    `select coalesce(json_agg(r order by r), '[]') from (select (to_jsonb(x) - ${sql(`{${sans.join(',')}}`)}::text[])::text r from ${t} x where dossier_id = '${dossier}') s`,
  )) as string[]]))
  const balance = () => ctx.requete(`select coalesce(string_agg(compte || ' ' || s, ', ' order by compte), '') from (select compte, sum(case when sens = 'debit' then montant else -montant end) s from ecritures_brouillon where dossier_id = '${dossier}' group by compte having sum(case when sens = 'debit' then montant else -montant end) <> 0) b`)
  const ecarts = (avant: Map<string, string[]>, apres: Map<string, string[]>, sauf: readonly string[] = []) => {
    const out: string[] = []
    for (const [t] of TABLES) {
      if (sauf.includes(t)) continue
      const a = avant.get(t)!; const b = apres.get(t)!
      const restant = new Map<string, number>(); for (const r of a) restant.set(r, (restant.get(r) ?? 0) + 1)
      const enPlus: string[] = []
      for (const r of b) { const n = restant.get(r) ?? 0; if (n > 0) restant.set(r, n - 1); else enPlus.push(r) }
      const enMoins = [...restant].flatMap(([r, n]) => Array<string>(n).fill(r))
      if (enPlus.length || enMoins.length) out.push(`${t} : ${enMoins.length} ligne(s) d’avant absente(s), ${enPlus.length} en plus — avant ${enMoins.slice(0, 2).map((r) => r.slice(0, 420)).join(' / ')} ; après ${enPlus.slice(0, 2).map((r) => r.slice(0, 420)).join(' / ')}`)
    }
    return out
  }
  const S0 = etat(); const B0 = balance(); const C0 = await ctx.cloture()
  console.log(`12u. l’état d’avant : ${TABLES.map(([t]) => `${t} ${S0.get(t)!.length}`).join(', ')} ; la Clôture : ${C0.slice(0, 400)}`)

  // ── Le remède de la carte « Un relevé ne tient plus », comme 6r le joue ──────────────────────────────────────────────────
  const frontiere = `${an - 1}-12-31`
  const releve = () => {
    const l = lire()
    const ks = l.controles.filter((k) => k.compte_bancaire_id === ctx.compteBancaire)
      .map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements) }))
    const ls = duCompte(l)
    return { ks, ls, releves: relevesQuiNeTiennentPlus([{ nom: null, lignes: ls, controles: ks }]) }
  }
  /** Ce que la carte dit d'un mouvement : offert (nul), ou la raison qui le retient ; « absent » s'il n'est désigné nulle part. */
  const ceQueDitLeRemede = async (id: string): Promise<string | null> => {
    const e = releve()
    if (e.releves === null) return 'le relevé ne se relit pas'
    const sans = e.releves.map((r) => mouvementsEnTrop(r, e.ls, null, frontiere, e.ks))
    const citations = await lireLesCitations(dossier, identifiantsACiter(sans))
    const m = e.releves.map((r) => mouvementsEnTrop(r, e.ls, citations, frontiere, e.ks)).flatMap((r) => r.mouvements).find((x) => x.ligne.id === id)
    return m ? m.refus : 'absent des mouvements désignés'
  }
  const retirerParLeRemede = async (aRetirer: readonly string[]): Promise<string[]> => {
    const refus: string[] = []
    for (const id of aRetirer) {
      const dit = await ceQueDitLeRemede(id)
      if (dit !== null) { refus.push(`${id.slice(-3)} : ${dit.slice(0, 160)}`); continue }
      const relue = ligne(id)!
      const cite = refusDesCitations(id, await lireLesCitations(dossier, [id]))
      if (cite !== null) { refus.push(`${id.slice(-3)} : ${cite.slice(0, 160)}`); continue }
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data, error } = await retirerLeMouvement(dossier, relue)
      if (error || !data) refus.push(`${id.slice(-3)} : ${error ? `${error.code} ${error.message}` : 'aucune ligne retirée'}`)
    }
    return refus
  }

  // ── 1. La ventilation de 12s retirée, puis refaite ─────────────────────────────────────────────────────────────────────
  const lu0 = lire()
  const ventile = duCompte(lu0).find((l) => l.ventilee)
  const groupe = duCompte(lu0).find((l) => l.reglement_groupe)
  const commune = (code: string) => lu0.categories.find((c) => c.dossier_id === null && c.code === code)!
  if (!ventile || !groupe) ctx.constat('12u. la ventilation ou le règlement groupé de 12s manquent : l’étape se joue sans eux')
  if (ventile) {
    const partsAvant = lu0.ventilations.filter((v) => v.ligne_bancaire_id === ventile.id) as unknown as { categorie_id: string | null; part_personnelle: boolean; montant: number | string; taux_tva: number | null }[]
    const avant = ecritesSur(ventile.id)
    const echec = await rpc('retirer_ventilation_mouvement_bancaire', { p_ligne_bancaire_id: ventile.id })
    const l = ligne(ventile.id)!
    const n = Number(ctx.requete(`select count(*) from ventilations_bancaires where ligne_bancaire_id = '${ventile.id}'`))
    juger('« Annuler la ventilation »', echec === null && n === 0 && ecritesSur(ventile.id) === '' && l.statut === 'non_rapprochee' && !l.ventilee && l.categorie_id === null,
      echec ?? `${n} part(s), écriture « ${ecritesSur(ventile.id)} », ${l.statut}, ventilée ${l.ventilee}`)
    const parts: PartSaisie[] = partsAvant.map((p) => ({ categorie_id: p.categorie_id, part_personnelle: p.part_personnelle, montant: Number(p.montant), taux_tva: p.taux_tva }))
    const refus = refusVentilation(l, parts, lire().categories, false)
    const ecriture = refus ? null : ecritureDeLaVentilation(l, parts, lire().categories, modeleDe(l), false)
    const echec2 = refus ?? (ecriture ? await rpc('ventiler_mouvement_bancaire', { p_ligne_bancaire_id: l.id, p_parts: parts, p_ecritures: ecriture }) : 'l’écriture ne se compose pas')
    juger('la ventilation refaite après son retrait', echec2 === null && ecritesSur(ventile.id) === avant, echec2 ?? `écriture « ${ecritesSur(ventile.id)} » (avant « ${avant} »)`)
  }

  // ── 2. Le règlement groupé de 12s retiré, puis refait ──────────────────────────────────────────────────────────────────
  if (groupe) {
    const lu = lire()
    const parts = lu.reglements.filter((r) => r.ligne_bancaire_id === groupe.id && r.piece_id)
      .map((r): PartReglement => ({ piece_id: r.piece_id!, montant: Number(r.montant) }))
    const reglees = parts.map((p) => p.piece_id)
    const avantPieces = decrire(lu.brouillon.filter((e) => e.piece_id !== null && reglees.includes(e.piece_id)))
    const echec = await rpc('retirer_reglement_groupe', { p_ligne_bancaire_id: groupe.id })
    brancherLaPoche(ctx.adresse, ctx.chef)
    if (echec === null) await rendreAuxDatesDeFacture(lire().pieces.filter((p) => reglees.includes(p.id)), ctx.modele, ctx.moteurs(lire()).banques)
    const l = ligne(groupe.id)!
    const n = Number(ctx.requete(`select count(*) from reglements_groupes where ligne_bancaire_id = '${groupe.id}'`))
    const restePieces = decrire(lire().brouillon.filter((e) => e.piece_id !== null && reglees.includes(e.piece_id)))
    // En trésorerie, une pièce que plus aucun paiement ne règle attend son paiement : son écriture se retire (GEN-Q3 (A)).
    juger('« Annuler le règlement groupé »', echec === null && n === 0 && ecritesSur(groupe.id) === '' && l.statut === 'non_rapprochee' && !l.reglement_groupe && restePieces === '',
      echec ?? `${n} part(s), le mouvement ${l.statut} (groupé ${l.reglement_groupe}), « ${ecritesSur(groupe.id)} » ; ses pièces : « ${restePieces || 'aucune écriture'} »`)
    const lu2 = lire()
    const refus = refusReglementGroupe(l, parts, lu2.pieces, ctx.moteurs(lu2).paiements)
    let echec2 = refus ?? await rpc('regler_pieces_par_mouvement', { p_ligne_bancaire_id: l.id, p_parts: parts })
    if (echec2 === null) {
      for (const part of parts) {
        const lu3 = lire()
        const p = lu3.pieces.find((x) => x.id === part.piece_id)!
        const autres = (ctx.moteurs(lu3).paiements.get(part.piece_id) ?? []).filter((x) => !('id' in x) || x.id !== l.id)
        brancherLaPoche(ctx.adresse, ctx.chef)
        // Ce que l'écran dit d'une pièce qui n'a pas suivi la banque (sql-15#1) se dit ici en constat (jourc-23#1).
        const r = rejetAccepte(p, autres, part.montant) ? { piece: p, nonAlignee: null } : await reglerPieceSurBanque(p, [...autres, { montant: part.montant }])
        if (r.nonAlignee) ctx.constat(`12u. le règlement groupé refait : la pièce ne suit pas la banque (${r.nonAlignee})`)
        const reglee = r.piece
        await synchroniserContrepartieBanque(dossier, reglee, { id: l.id, date: l.date, montant: part.montant, compte_bancaire_id: l.compte_bancaire_id }, ctx.modele, ctx.moteurs(lire()).banques)
      }
      const g = await ctx.generer('12u. « Générer » après le règlement groupé refait', reglees)
      if (g === null) echec2 = 'la relecture retient « Générer »'
      else if ([...g.values()].some((i) => !i.ok)) echec2 = `« Générer » refusé (${[...g.values()].map((i) => i.refus).join(' ; ')})`
    }
    const apresPieces = decrire(lire().brouillon.filter((e) => e.piece_id !== null && reglees.includes(e.piece_id)))
    juger('le règlement groupé refait, puis « Générer »', echec2 === null && apresPieces === avantPieces, echec2 ?? `ses pièces « ${apresPieces} » (avant « ${avantPieces} »)`)
  }

  // ── 3. Sept mouvements ajoutés au relevé d'octobre, importés après lui, que l'écran classe puis déclasse ──────────────────
  const controleOctobre = lire().controles.find((k) => k.compte_bancaire_id === ctx.compteBancaire && (k.periode_debut ?? '9999') <= `${an}-10-15` && (k.periode_fin ?? '') >= `${an}-10-15`)
  const T = {
    perso: ids(1), bilan: ids(2), emprunt: ids(3), regle: ids(4), jumeau: ids(5), ignore: ids(6), toujours: ids(7), credit: ids(8),
  }
  const ajoutes = [
    { id: T.perso, date: `${an}-10-12`, libelle: 'VIR COMPTE PERSO DOUZE U', montant: -250 },
    { id: T.bilan, date: `${an}-10-13`, libelle: 'VIR SCM DU CABINET DOUZE U', montant: -180 },
    { id: T.emprunt, date: `${an}-10-14`, libelle: 'ECH PRET MATERIEL DOUZE U', montant: -612.34 },
    { id: T.regle, date: `${an}-10-15`, libelle: 'PRLV LOGICIELZ ABONNEMENT', montant: -39.9 },
    { id: T.jumeau, date: `${an}-10-16`, libelle: 'PRLV LOGICIELZ ABONNEMENT', montant: -39.9 },
    { id: T.ignore, date: `${an}-10-17`, libelle: 'FRAIS TENUE DOUZE U', montant: -15 },
    { id: T.toujours, date: `${an}-10-19`, libelle: 'PRLV ASSOCIATIONZ COTIS', montant: -22 },
    { id: T.credit, date: `${an}-10-20`, libelle: 'REMB ASSOCIATIONZ COTIS', montant: 22 },
  ]
  if (!controleOctobre) ctx.constat(`12u. aucun relevé contrôlé ne couvre le 15/10/${an} : les mouvements ajoutés ne se jouent pas`)
  else {
    ctx.bilan('12u. les mouvements ajoutés au relevé d’octobre (un second fichier)', ctx.jouer(ajoutes.map((m) => ({
      tag: m.id, corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${m.id}', '${dossier}', '${ctx.compteBancaire}', '${m.date}', ${sql(m.libelle)}, ${m.montant}, 'non_rapprochee', 'octobre-repris-12u.csv', ${sql(m.libelle)})`,
    }))))
    const e = releve()
    const tient = e.releves?.find((r) => r.controle.id === controleOctobre.id)
    juger('le relevé d’octobre ne tient plus, de la somme des mouvements ajoutés', tient !== undefined && tient.ecartCentimes === ajoutes.reduce((s, m) => s + centimes(m.montant), 0),
      tient ? `écart ${tient.ecartCentimes / 100}` : 'la carte ne le dit pas')
    const offertsAuDepart = (await Promise.all(ajoutes.map((m) => ceQueDitLeRemede(m.id)))).filter((d) => d === null).length
    console.log(`  le remède, avant tout classement : ${offertsAuDepart} des ${ajoutes.length} mouvement(s) offert(s)`)

    /** Classé, le remède le retient ; puis le geste qui le déclasse doit tout emporter. */
    const classerPuisDeclasser = async (geste: string, id: string, classer: (l: LigneBancaire) => Promise<string | null>, attendu: (l: LigneBancaire) => string,
      declasser: (l: LigneBancaire) => Promise<string | null>) => {
      const l = ligne(id)!
      const echec = await classer(l)
      const ecrite = ecritesSur(id)
      juger(`${geste} : classé`, echec === null && ecrite === attendu(l), echec ?? `écriture « ${ecrite} » (attendue « ${attendu(l)} »)`)
      const dit = await ceQueDitLeRemede(id)
      juger(`${geste} : le remède le retient tant qu’il est classé`, dit !== null, dit ?? 'OFFERT')
      const echec2 = await declasser(ligne(id)!)
      const r = ligne(id)!
      const libre = r.statut === 'non_rapprochee' && !r.prelevement_personnel && r.compte_bilan === null && r.emprunt_id === null && r.categorie_id === null
        && r.piece_id === null && r.emprunt_echeance === null && r.emprunt_interets === null && r.emprunt_assurance === null && r.taux_tva === null
      juger(`${geste} : déclassé`, echec2 === null && ecritesSur(id) === '' && libre,
        echec2 ?? `écriture « ${ecritesSur(id)} », ${r.statut}, perso ${r.prelevement_personnel}, bilan ${r.compte_bilan}, emprunt ${r.emprunt_id ? `${r.emprunt_echeance}/${r.emprunt_interets}/${r.emprunt_assurance}` : '—'}, catégorie ${r.categorie_id}`)
    }
    const banque = ctx.plan.banque
    // 3a. Le virement personnel.
    await classerPuisDeclasser('le virement personnel', T.perso,
      async (l) => refusVirementPersonnel(l) ?? rpc('classer_virement_personnel', { p_ligne_bancaire_id: l.id, p_ecritures: ecritureDuVirementPersonnel(l, modeleDe(l)) }),
      (l) => [`${banque} C ${Math.abs(l.montant).toFixed(2)}`, `${ctx.plan.exploitant} D ${Math.abs(l.montant).toFixed(2)}`].sort().join(', '),
      (l) => rpc('retirer_virement_personnel', { p_ligne_bancaire_id: l.id }))
    // 3b. Le compte de bilan : le premier compte que la fiche propose et accepte, hors de la caisse et du compte de l'exploitant.
    const compte = comptesDeBilanProposes(ctx.plan, ctx.modele.mode).map((c) => c.compte)
      .find((c) => c !== ctx.plan.exploitant && !c.startsWith('53') && refusCompteDeBilanDuMouvement(ligne(T.bilan)!, c, ctx.modele) === null) ?? null
    if (compte === null) ctx.constat('12u. aucun compte de bilan proposé n’est accepté pour un débit')
    else await classerPuisDeclasser(`le compte de bilan (${compte})`, T.bilan,
      async (l) => refusCompteDeBilanDuMouvement(l, compte, ctx.modele) ?? rpc('ecrire_mouvement_compte_bilan', { p_ligne_bancaire_id: l.id, p_compte: compte, p_ecritures: ecritureDuCompteDeBilan(l, compte, modeleDe(l).plan) }),
      (l) => [`${banque} C ${Math.abs(l.montant).toFixed(2)}`, `${compte} D ${Math.abs(l.montant).toFixed(2)}`].sort().join(', '),
      (l) => rpc('retirer_mouvement_compte_bilan', { p_ligne_bancaire_id: l.id }))
    // 3c. L'échéance d'emprunt : la première échéance libre de l'emprunt du dossier, 12,34 d'intérêts et 5 d'assurance.
    const emprunt = lire().emprunts[0]
    if (!emprunt) ctx.constat('12u. le dossier n’a pas d’emprunt')
    else {
      const occupees = echeancesOccupees(duCompte(lire()), emprunt.id, T.emprunt)
      const n = Array.from({ length: emprunt.duree_mois }, (_, i) => i + 1).find((k) => !occupees.has(k)) ?? 1
      const d: DecoupageEcheance = { echeance: n, interets: 12.34, assurance: 5 }
      await classerPuisDeclasser(`l’échéance d’emprunt n° ${n}`, T.emprunt,
        async (l) => refusEcheanceEmprunt(l) ?? refusDecoupage(l, emprunt, d, echeancesOccupees(duCompte(lire()), emprunt.id, l.id))
          ?? rpc('rapprocher_echeance_emprunt', { p_ligne_bancaire_id: l.id, p_emprunt_id: emprunt.id, p_echeance: d.echeance, p_interets: d.interets, p_assurance: d.assurance, p_ecritures: ecritureDeLEcheance(l, d, modeleDe(l).plan) }),
        (l) => decrire(ecritureDeLEcheance(l, d, modeleDe(l).plan).map((x) => ({ ...x, piece_id: null, ligne_bancaire_id: l.id }))),
        (l) => rpc('retirer_echeance_emprunt', { p_ligne_bancaire_id: l.id }))
    }
    // 3d. L'affectation qui apprend sa règle, puis le lot des règles sur le jumeau, puis les deux retirées et la règle retirée.
    const categorie = lire().categories.find((c) => c.dossier_id === null && c.code === 'autre') ?? commune('autre')
    {
      const l = ligne(T.regle)!
      const motif = motifPropose(l, duCompte(lire())) ?? l.libelle
      const refus = refusAffectation(l, categorie, false, null) ?? refusMotif(motif)
      let echec = refus ?? await rpc('affecter_mouvement_bancaire', { p_ligne_bancaire_id: l.id, p_categorie_id: categorie.id, p_ecritures: ecritureDuMouvement(l, categorie.compte_comptable!, null, modeleDe(l).plan), p_taux_tva: null })
      if (echec === null) {
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { error } = await poche.from('regles_affectation_bancaire').upsert(
          { dossier_id: dossier, motif: normaliserPourRegle(motif), sens: sensDuMouvement(l), categorie_id: categorie.id, taux_tva: null }, { onConflict: 'dossier_id,motif,sens' })
        if (error) echec = `la règle : ${error.code} ${error.message}`
      }
      const regles = JSON.parse(ctx.requete(`select coalesce(json_agg(x), '[]') from regles_affectation_bancaire x where dossier_id = '${dossier}'`)) as RegleAffectationBancaire[]
      juger(`l’affectation qui apprend sa règle (« ${normaliserPourRegle(motif)} »)`, echec === null && ecritesSur(l.id) === `${banque} C 39.90, ${categorie.compte_comptable} D 39.90` && regles.some((r) => r.motif === normaliserPourRegle(motif) && r.sens === 'decaissement'),
        echec ?? `écriture « ${ecritesSur(l.id)} », ${regles.length} règle(s)`)
      // Le lot de l'onglet Banque : les mouvements qui ont peut-être leur justificatif écartés, comme l'écran les écarte.
      const lu = lire()
      const m = ctx.moteurs(lu)
      const justificatifs = {
        pieces: lu.pieces, piecesRapprochees: new Set(lu.lignes.flatMap((x) => (x.piece_id ? [x.piece_id] : []))), restesARegler: restesAReglerDesPieces(lu.pieces, m.paiements),
        paiements: m.paiements, cotisations: lu.cotisations, cotisationsRapprochees: new Set(lu.lignes.flatMap((x) => (x.cotisation_id ? [x.cotisation_id] : []))),
        ventes: AUCUN_CANDIDAT, facturesSources: new Map(),
      }
      const plan = planAffectationParRegles(duCompte(lu), regles, lu.categories as Categorie[], false, (x) => justificatifPossible(x, justificatifs as never), new Map())
      const proposes = plan.propositions.map((p) => p.ligne.id)
      const lot = envoisDuLot(plan.propositions, ctx.plan, m.banques)
      let echecLot: string | null = 'refus' in lot ? lot.refus : null
      if (echecLot === null && 'envois' in lot) for (const envoi of lot.envois) echecLot ??= await rpc('affecter_mouvements_bancaires', { p_affectations: envoi })
      juger('le lot des règles sur le jumeau', echecLot === null && proposes.length === 1 && proposes[0] === T.jumeau && ecritesSur(T.jumeau) === `${banque} C 39.90, ${categorie.compte_comptable} D 39.90`,
        echecLot ?? `${proposes.length} proposé(s) (${proposes.map((x) => x.slice(-3)).join(', ')}), le jumeau « ${ecritesSur(T.jumeau)} »`)
      for (const id of [T.regle, T.jumeau]) {
        const dit = await ceQueDitLeRemede(id)
        const echec2 = await rpc('retirer_affectation_mouvement_bancaire', { p_ligne_bancaire_id: id })
        const r = ligne(id)!
        juger(`« Annuler l’affectation » du ${r.date.slice(5)}`, dit !== null && echec2 === null && ecritesSur(id) === '' && r.statut === 'non_rapprochee' && r.categorie_id === null,
          echec2 ?? `remède avant : ${dit ?? 'OFFERT'} ; « ${ecritesSur(id)} », ${r.statut}`)
      }
      const regle = regles.find((r) => r.motif === normaliserPourRegle(motif))!
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data: retiree, error } = await poche.from('regles_affectation_bancaire').delete().eq('id', regle.id).select('id').maybeSingle()
      juger('la règle retirée (« Retirer la règle »)', !error && retiree !== null && Number(ctx.requete(`select count(*) from regles_affectation_bancaire where id = '${regle.id}'`)) === 0,
        error ? `${error.code} ${error.message}` : retiree ? 'retirée' : 'aucune ligne retirée')
    }
    // 3e. « Ne pas comptabiliser », puis remis à traiter comme la fiche le remet (la version lue retenue).
    {
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data, error } = await poche.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null }).eq('id', T.ignore).eq('statut', 'non_rapprochee').select('id').maybeSingle()
      juger('« Ne pas comptabiliser »', !error && data !== null && ligne(T.ignore)!.statut === 'ignoree' && ecritesSur(T.ignore) === '', error ? `${error.code} ${error.message}` : `${ligne(T.ignore)!.statut}`)
      const lu = ligne(T.ignore)!
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data: remis, error: e2 } = await retenirLaVersionLue(
        poche.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false }).eq('id', T.ignore),
        { statut: lu.statut, piece_id: lu.piece_id ?? null }, ['statut', 'piece_id'],
      ).select('id').maybeSingle()
      juger('l’ignoré remis à traiter', !e2 && remis !== null && ligne(T.ignore)!.statut === 'non_rapprochee', e2 ? `${e2.code} ${e2.message}` : `${ligne(T.ignore)!.statut}`)
    }
    // 3f. « Toujours ignorer » : la règle retient le sens du débit ; le crédit du même motif reste à traiter. Puis tout défait.
    {
      const l = ligne(T.toujours)!
      const sens = sensDuMouvement(l)
      const motif = normaliserPourRegle(motifPropose(l, duCompte(lire())) ?? l.libelle)
      const reglesLues = JSON.parse(ctx.requete(`select coalesce(json_agg(x), '[]') from regles_bancaires_ignorees x where dossier_id = '${dossier}'`)) as RegleDeSens[]
      const refus = refusMotif(motif) ?? refusDeLaRegleNeuveSelon(true, sens, motif, reglesLues)
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data: regle, error } = refus ? { data: null, error: null } : await poche.from('regles_bancaires_ignorees').insert({ dossier_id: dossier, motif, sens }).select('id').maybeSingle()
      // La mise à jour des mouvements déjà importés que la règle reconnaît, DANS SON SENS (la règle de l'import, `ignoresParLaRegle`).
      const reconnus = duCompte(lire()).filter((x) => x.statut === 'non_rapprochee' && sensDuMouvement(x) === sens && normaliserPourRegle(x.libelle).split(' ').some((mot) => mot.startsWith(motif)))
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { error: e2 } = refus || error ? { error: null } : await poche.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null })
        .in('id', reconnus.map((x) => x.id)).eq('statut', 'non_rapprochee')
      const count = reconnus.filter((x) => ligne(x.id)!.statut === 'ignoree').length
      const enBase = ctx.requete(`select coalesce(string_agg(motif || ' ' || coalesce(sens, '∅'), ','), '') from regles_bancaires_ignorees where dossier_id = '${dossier}' and motif = ${sql(motif)}`)
      juger(`« Toujours ignorer » (« ${motif} »)`, !refus && !error && !e2 && regle !== null && enBase === `${motif} decaissement` && count === 1 && ligne(T.toujours)!.statut === 'ignoree' && ligne(T.credit)!.statut === 'non_rapprochee',
        refus ?? (error ? `${error.code} ${error.message}` : `règle « ${enBase} », ${count} ignoré(s), le crédit ${ligne(T.credit)!.statut}`))
      if (regle) {
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { data: retiree, error: e3 } = await poche.from('regles_bancaires_ignorees').delete().eq('id', (regle as { id: string }).id).select('id').maybeSingle()
        const lu = ligne(T.toujours)!
        brancherLaPoche(ctx.adresse, ctx.chef)
        const { data: remis, error: e4 } = await retenirLaVersionLue(
          poche.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false }).eq('id', T.toujours),
          { statut: lu.statut, piece_id: lu.piece_id ?? null }, ['statut', 'piece_id'],
        ).select('id').maybeSingle()
        juger('la règle « toujours ignorer » retirée, le mouvement remis à traiter', !e3 && retiree !== null && !e4 && remis !== null && ligne(T.toujours)!.statut === 'non_rapprochee',
          e3 ? `${e3.code} ${e3.message}` : e4 ? `${e4.code} ${e4.message}` : `${ligne(T.toujours)!.statut}`)
      }
    }
    // 3g. Le remède retire les huit, un à un, par la requête de l'écran ; le relevé d'octobre tient de nouveau.
    // Deux mouvements en trop qui s'annulent ne se voient d'aucun contrôle de somme : retirés les six autres, le relevé tiendrait et
    // la carte n'offrirait rien. La limite se mesure ici, puis l'ordre qui laisse toujours un écart : le débit d'abord, le crédit en dernier.
    const sansLaPaire = ajoutes.filter((m) => m.id !== T.toujours && m.id !== T.credit).reduce((s, m) => s + centimes(m.montant), 0)
    console.log(`  le remède : sans la paire −22/+22, l’écart serait ${(sansLaPaire / 100).toFixed(2)} ; la paire seule laisserait le relevé tenir (une limite d’un contrôle de somme, pas un défaut)`)
    const refusDuRemede = await retirerParLeRemede([T.toujours, ...ajoutes.map((m) => m.id).filter((id) => id !== T.toujours && id !== T.credit), T.credit])
    const restent = ajoutes.filter((m) => ligne(m.id) !== null).length
    const tientApres = releve().releves?.some((r) => r.controle.id === controleOctobre.id)
    juger('le remède retire les mouvements ajoutés', refusDuRemede.length === 0 && restent === 0 && tientApres === false,
      `${refusDuRemede.length ? `refus : ${refusDuRemede.join(' | ')} ; ` : ''}${restent} restant(s), le relevé d’octobre ${tientApres === false ? 'tient' : 'NE TIENT PAS'}`)
  }

  // ── 4. Une précision sur un mouvement : une parole datée, qui reste, et que le remède voit ─────────────────────────────────
  if (ventile) {
    const echec = await rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(dossier, ventile.id, 'Loyer partagé avec le remplaçant (12u).'))
    const n = Number(ctx.requete(`select count(*) from precisions_mouvements where ligne_bancaire_id = '${ventile.id}' and origine = 'cabinet'`))
    const vide = await rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(dossier, ventile.id, '   '))
    const citee = refusDesCitations(ventile.id, await lireLesCitations(dossier, [ventile.id]))
    juger('« Préciser » un mouvement', echec === null && n >= 1 && vide !== null && citee !== null, echec ?? `${n} précision(s) du cabinet ; vide : ${vide ?? 'ACCEPTÉE'} ; le remède : ${citee ?? 'ne la voit pas'}`)
  }

  // ── 5. Les échéances : un paiement personnel, sa régularisation, son retrait ; la régularisation d'une échéance rapprochée ───
  const numeriques = (c: CotisationDeclaree): CotisationDeclaree => ({
    ...c, montant_appele: Number(c.montant_appele), montant_verse: c.montant_verse == null ? null : Number(c.montant_verse),
    montant_csg_crds: c.montant_csg_crds == null ? null : Number(c.montant_csg_crds),
    montant_autres_impots: c.montant_autres_impots == null ? c.montant_autres_impots : Number(c.montant_autres_impots),
    part_regularisation: c.part_regularisation == null ? c.part_regularisation : Number(c.part_regularisation),
  })
  const echeance = (id: string) => { const c = lire().cotisations.find((x) => x.id === id); return c ? numeriques(c) : null }
  const contexte = (): ContexteDesGestes => {
    const lu = lire(); const lignes = duCompte(lu)
    return {
      mode: ctx.modele.mode, plan: ctx.plan, banques: ctx.moteurs(lu).banques,
      ...exercicesDesEcheances((c) => lignes.find((l) => l.cotisation_id === c.id && l.statut === 'rapprochee') ?? null, lu.exercices.map((e) => e.annee)),
      ecritures: lu.brouillon as never,
    }
  }
  const mettreAJour = async (c: CotisationDeclaree, valeurs: ValeursDeLEcheance): Promise<string | null> => {
    brancherLaPoche(ctx.adresse, ctx.chef)
    let q = poche.from('cotisations_declarees').update(valeurs).eq('id', c.id).eq('echeance', c.echeance).eq('montant_appele', c.montant_appele).eq('previsionnel', c.previsionnel)
    q = c.paiement_personnel_le == null ? q.is('paiement_personnel_le', null) : q.eq('paiement_personnel_le', c.paiement_personnel_le)
    q = c.montant_verse == null ? q.is('montant_verse', null) : q.eq('montant_verse', c.montant_verse)
    q = c.montant_csg_crds == null ? q.is('montant_csg_crds', null) : q.eq('montant_csg_crds', c.montant_csg_crds)
    if (lueAvecSaDescription(c)) {
      q = c.organisme == null ? q.is('organisme', null) : q.eq('organisme', c.organisme)
      q = c.annee_payee == null ? q.is('annee_payee', null) : q.eq('annee_payee', c.annee_payee)
      q = c.nature == null ? q.is('nature', null) : q.eq('nature', c.nature)
      q = c.part_regularisation == null ? q.is('part_regularisation', null) : q.eq('part_regularisation', c.part_regularisation)
    }
    if (lueAvecSaPart(c)) q = c.montant_autres_impots == null ? q.is('montant_autres_impots', null) : q.eq('montant_autres_impots', c.montant_autres_impots)
    const { data, error } = await q.select('id').maybeSingle()
    return error ? `${error.code} « ${String(error.message).slice(0, 200)} »` : data ? null : 'aucune ligne écrite'
  }
  /** « Modifier » une échéance par sa description (TNS-Q2), comme l'onglet : jugée, écrite, l'écriture réécrite si elle est rapprochée. */
  const modifierLaDescription = async (id: string, description: { organisme: string; annee: string; nature: string; part: string }): Promise<string | null> => {
    const c = echeance(id)!
    const j = jugerLaModification(c, { ...saisieDe(c), description }, contexte())
    if ('refus' in j) return `l’écran refuse (« ${j.refus.message} »)`
    const echec = await mettreAJour(c, j.valeurs)
    if (echec) return echec
    if (j.reecriture) return rpc('rapprocher_cotisation', { p_ligne_bancaire_id: j.reecriture.ligne.id, p_cotisation_id: id, p_ecritures: j.reecriture.ecritures })
    return null
  }
  {
    const C = ids(21)
    ctx.bilan('12u. une échéance à payer depuis le compte personnel', ctx.jouer([{ tag: C, corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel) values ('${C}', '${dossier}', '${an}-10-05', 300, 300, 30, false)` }]))
    const c = echeance(C)!
    const date = `${an}-10-06`
    const refus = refusPaiementPersonnel(c, date, { modele: ctx.modele, mouvement: null, anneesValidees: lire().exercices.map((e) => e.annee), ouverture: null, aujourdHui: `${an + 1}-01-20` })
    const echec = refus ? refus.message : await rpc('enregistrer_paiement_personnel_cotisation', argumentsDeLaDeclaration(dossier, c, date, ctx.modele))
    const ecrite = () => decrire(lire().brouillon.filter((e) => (e as { cotisation_id?: string | null }).cotisation_id === C))
    juger('l’échéance payée depuis le compte personnel', echec === null && echeance(C)!.paiement_personnel_le === date && ecrite() === `${ctx.plan.exploitant} C 270.00, 646000 D 270.00`,
      echec ?? `payée le ${echeance(C)!.paiement_personnel_le}, écriture « ${ecrite()} »`)
    const avant = ecrite()
    const regul = await modifierLaDescription(C, { organisme: 'urssaf', annee: String(an - 1), nature: 'regularisation', part: '' })
    const r = echeance(C)!
    juger('sa régularisation (l’organisme, l’année payée, la nature)', regul === null && r.organisme === 'urssaf' && r.annee_payee === an - 1 && r.nature === 'regularisation' && ecrite() === avant,
      regul ?? `${r.organisme} ${r.annee_payee} ${r.nature}, écriture « ${ecrite()} » (avant « ${avant} »)`)
    const refusRetrait = refusRetraitPaiementPersonnel(echeance(C)!, lire().exercices.map((e) => e.annee))
    const echec2 = refusRetrait ? refusRetrait.message : await rpc('retirer_paiement_personnel_cotisation', { p_dossier_id: dossier, p_cotisation_id: C })
    juger('« Retirer ce paiement »', echec2 === null && echeance(C)!.paiement_personnel_le === null && ecrite() === '', echec2 ?? `payée le ${echeance(C)!.paiement_personnel_le}, écriture « ${ecrite()} »`)
    const echec3 = await rpc('supprimer_echeance_cotisation', { p_cotisation_id: C })
    juger('l’échéance supprimée', echec3 === null && echeance(C) === null, echec3 ?? (echeance(C) === null ? 'supprimée' : 'elle reste'))
  }
  {
    // L'échéance RAPPROCHÉE de 12s (la réunie du 05/08) : une part de régularisation posée, son écriture réécrite dans le geste, puis remise.
    const k = lire().cotisations.map(numeriques).find((c) => c.echeance === `${an}-08-05` && duCompte(lire()).some((l) => l.cotisation_id === c.id))
    if (!k) ctx.constat('12u. l’échéance rapprochée de 12s manque')
    else {
      const ecrite = () => decrire(lire().brouillon.filter((e) => (e as { cotisation_id?: string | null }).cotisation_id === k.id || (e.ligne_bancaire_id !== null && duCompte(lire()).find((l) => l.id === e.ligne_bancaire_id)?.cotisation_id === k.id)))
      const avant = ecrite(); const descAvant = { organisme: k.organisme ?? '', annee: k.annee_payee == null ? '' : String(k.annee_payee), nature: k.nature ?? '', part: k.part_regularisation == null ? '' : String(k.part_regularisation).replace('.', ',') }
      const echec = await modifierLaDescription(k.id, { organisme: k.organisme ?? 'carpimko', annee: String(an), nature: 'provisionnelle', part: '-50' })
      const r = echeance(k.id)!
      juger('la régularisation d’une échéance rapprochée (une part de −50)', echec === null && r.nature === 'provisionnelle' && centimes(r.part_regularisation ?? 0) === -5000,
        echec ?? `${r.organisme} ${r.annee_payee} ${r.nature} part ${r.part_regularisation} ; écriture « ${ecrite()} »`)
      const echec2 = await modifierLaDescription(k.id, descAvant)
      const r2 = echeance(k.id)!
      juger('la régularisation remise', echec2 === null && r2.nature === k.nature && r2.part_regularisation == k.part_regularisation && ecrite() === avant,
        echec2 ?? `${r2.nature} part ${r2.part_regularisation} ; écriture « ${ecrite()} » (avant « ${avant} »)`)
    }
  }

  // ── 6. Les paramètres des cotisations, changés puis remis ──────────────────────────────────────────────────────────────
  {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const lecture = await lireLesParametresDesCotisations(dossier)
    if (lecture.etat !== 'lus') ctx.constat(`12u. les paramètres des cotisations ne se lisent pas (${lecture.etat})`)
    else {
      const lues = valeursLues(lecture, an)
      const saisie = valeursSaisies({ ...saisieDesParametres(lues), debutActivite: `${an - 3}-09-01`, acre: 'non' })
      const echec = saisie.refus ?? await rpc('enregistrer_parametres_des_cotisations', parametresDeLEnregistrement(dossier, an, lues, saisie.valeurs!))
      brancherLaPoche(ctx.adresse, ctx.chef)
      const relue = await lireLesParametresDesCotisations(dossier)
      const apres = relue.etat === 'lus' ? valeursLues(relue, an) : null
      juger('les paramètres des cotisations enregistrés', echec === null && apres !== null && memesValeurs(apres, saisie.valeurs!), echec ?? JSON.stringify(apres))
      const echec2 = apres ? await rpc('enregistrer_parametres_des_cotisations', parametresDeLEnregistrement(dossier, an, apres, lues)) : 'non relus'
      brancherLaPoche(ctx.adresse, ctx.chef)
      const remise = await lireLesParametresDesCotisations(dossier)
      juger('les paramètres remis', echec2 === null && remise.etat === 'lus' && memesValeurs(valeursLues(remise, an), lues), echec2 ?? JSON.stringify(remise.etat === 'lus' ? valeursLues(remise, an) : remise.etat))
    }
  }

  // ── 7. Les pièces : déposée puis supprimée ; la pièce que la caisse paie ; le type d'une pièce réglée ; redatée ; son fichier ───
  {
    const P = ids(31)
    const chemin = `${dossier}/${P}.pdf`
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error: eDepot } = await poche.storage.from('pieces').upload(chemin, new Blob([`%PDF-1.4 12u ${run}`], { type: 'application/pdf' }))
    ctx.bilan('12u. une pièce déposée', ctx.jouer([{ tag: P, corps: `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, date_piece, tiers, montant_ttc, categorie_id, type_piece, statut) values ('${P}', '${dossier}', '${ctx.chef}', 'upload', '${chemin}', 'depot-12u.pdf', '${an}-10-02', 'Papeterie', 12.5, '${commune('autre').id}', 'achat', 'a_valider')` }]))
    const objet = () => Number(ctx.requete(`select count(*) from storage.objects where bucket_id = 'pieces' and name = ${sql(chemin)}`))
    const deposee = objet()
    // Citée par une écriture libre de l'exercice ouvert (non figée) : la suppression se refuse et l'écran le dit ; l'écriture retirée
    // par l'onglet (`retirer_ecriture_libre`, la version lue), la pièce se supprime.
    const saisie: SaisieDEcritureLibre = {
      date: `${an}-10-31`, libelle: 'Frais de papeterie réglés personnellement (12u)', motif: 'Ticket payé en espèces personnelles.', avecExtourne: false,
      lignes: [{ compte: '606400', sens: 'debit', centimes: 1250, poste2035: 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone', compteLib: null },
        { compte: ctx.plan.exploitant, sens: 'credit', centimes: 1250, poste2035: null, compteLib: null }],
    }
    const proposees = composerEcrituresLibres(saisie, { mode: 'tresorerie', frontiere: `${an - 1}-12-31`, ouverture: null, aujourdhui: `${an + 1}-01-20` })
    brancherLaPoche(ctx.adresse, ctx.chef)
    const echecLibre = proposees === null ? 'le module ne compose pas l’écriture' : await enregistrerEcritureLibre(dossier, ecritureLibrePourLaBase(saisie, null, P), proposees, null)
    const libre = JSON.parse(ctx.requete(`select coalesce(json_agg(json_build_object('id', id, 'version', version)), '[]') from ecritures_libres where dossier_id = '${dossier}' and piece_citee_id = '${P}'`)) as { id: string; version: number }[]
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { data: citee, error: eCitee } = await poche.from('pieces').delete().eq('id', P).select('id').maybeSingle()
    const ditCitee = eCitee ? refusDeSuppressionParUneEcritureLibre(eCitee) : null
    juger('la suppression d’une pièce qu’une écriture libre cite', echecLibre === null && libre.length === 1 && eCitee !== null && citee === null && ditCitee !== null && objet() === 1,
      echecLibre ?? (eCitee ? `${eCitee.code} ; l’écran : ${ditCitee ?? `NE LE TRADUIT PAS (« ${eCitee.message} »)`} ; le fichier ${objet() === 1 ? 'reste' : 'RETIRÉ'}` : 'ACCEPTÉE'))
    brancherLaPoche(ctx.adresse, ctx.chef)
    const echecRetrait = libre.length === 1 ? await retirerEcritureLibre(libre[0].id, libre[0].version) : 'aucune écriture'
    const lignesLibres = Number(ctx.requete(`select count(*) from ecritures_brouillon where dossier_id = '${dossier}' and ecriture_libre_id = '${libre[0]?.id ?? '00000000-0000-0000-0000-000000000000'}'`))
    juger('l’écriture libre retirée, ses lignes avec elle', echecRetrait === null && lignesLibres === 0, echecRetrait ?? `${lignesLibres} ligne(s) au brouillon`)
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { data: supprimee, error } = await poche.from('pieces').delete().eq('id', P).select('id').maybeSingle()
    if (!error && supprimee) await retirerFichiers('pieces', [chemin], 'FichePiece', dossier)
    juger('la pièce supprimée, la ligne puis le fichier', !eDepot && deposee === 1 && !error && supprimee !== null && objet() === 0 && lire().pieces.every((p) => p.id !== P),
      eDepot ? `dépôt : ${eDepot.message}` : error ? `${error.code} ${error.message}` : `objet ${deposee} → ${objet()}`)
  }
  {
    // De l'exercice ouvert : une pièce de 2025 est figée par la validation, et la garde de l'exercice refuserait d'abord (23514).
    const payee = lire().caisse.find((o) => o.piece_id !== null && o.retire_le === null && (lire().pieces.find((p) => p.id === o.piece_id)?.date_piece ?? '').startsWith(`${an}-`))
    if (!payee) ctx.constat('12u. aucune pièce payée par la caisse')
    else {
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data, error } = await poche.from('pieces').delete().eq('id', payee.piece_id!).select('id').maybeSingle()
      const dite = error ? refusDeSuppressionParLaCaisse(error) : null
      juger('la suppression d’une pièce que la caisse paie', error !== null && data === null && dite !== null && lire().pieces.some((p) => p.id === payee.piece_id),
        error ? `${error.code} ; l’écran : ${dite ?? `NE LE TRADUIT PAS (« ${error.message} »)`}` : 'ACCEPTÉE')
    }
  }
  const rapprochee = (() => {
    const lu = lire()
    return lu.pieces.find((p) => p.type_piece === 'achat' && p.statut === 'validee' && (p.date_piece ?? '').startsWith(`${an}-`) && duCompte(lu).filter((l) => l.piece_id === p.id).length === 1) ?? null
  })()
  if (!rapprochee) ctx.constat('12u. aucune pièce d’achat rapprochée d’un seul mouvement')
  else {
    const sansPart = lire().pieces.find((p) => p.type_piece === 'achat' && (p.date_piece ?? '').startsWith(`${an}-`) && p.part_personnelle_centimes == null
      && duCompte(lire()).some((l) => l.piece_id === p.id && l.statut === 'rapprochee')) ?? rapprochee
    const refusEcran = refusDuTypeDUnePieceReglee({ typeEnregistre: sansPart.type_piece, typeSaisi: 'autre', rapprochee: true, paiementsDeCaisse: 'aucun' })
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { data, error } = await poche.from('pieces').update({ type_piece: 'autre' }).eq('id', sansPart.id).select('id').maybeSingle()
    juger(`le type d’une pièce rapprochée changé (${sansPart.tiers})`, refusEcran !== null && error !== null && data === null && lire().pieces.find((p) => p.id === sansPart.id)!.type_piece === 'achat',
      `l’écran : ${refusEcran ?? 'N’EN DIT RIEN'} ; la base : ${error ? `${error.code} « ${error.message.slice(0, 160)} »` : 'ACCEPTÉ'}`)
    // Redatée par la fiche (la version lue retenue), la Clôture relue, puis remise.
    const lue = lire().pieces.find((p) => p.id === rapprochee.id)! as Piece
    const fiche = async (depuis: Piece, payload: Record<string, unknown>) => {
      brancherLaPoche(ctx.adresse, ctx.chef)
      const { data: ecrite, error: e } = await retenirLaVersionLue(
        poche.from('pieces').update(payload).eq('id', depuis.id), depuis as unknown as Record<string, unknown>, colonnesRetenues('pieces', Object.keys(payload).filter((c) => c !== 'storage_hash' && c !== 'nom_fichier')),
      ).select('id').maybeSingle()
      return e ? `${e.code} « ${e.message.slice(0, 160)} »` : ecrite ? null : 'aucune ligne écrite'
    }
    const ecrite = () => decrire(lire().brouillon.filter((e) => e.piece_id === rapprochee.id))
    const avant = ecrite()
    const autreDate = `${lue.date_piece!.slice(0, 8)}${lue.date_piece!.slice(8) === '01' ? '02' : '01'}`
    const echec = await fiche(lue, { date_piece: autreDate })
    const clotureRedatee = await ctx.cloture()
    juger(`une pièce rapprochée redatée par la fiche (${lue.date_piece} → ${autreDate})`, echec === null && ecrite() === avant,
      `${echec ?? 'écrite'} ; ses écritures « ${ecrite()} » (avant « ${avant} ») ; la Clôture : ${clotureRedatee.slice(0, 300)}`)
    const echec2 = await fiche(lire().pieces.find((p) => p.id === rapprochee.id)! as Piece, { date_piece: lue.date_piece })
    juger('la pièce remise à sa date', echec2 === null && lire().pieces.find((p) => p.id === rapprochee.id)!.date_piece === lue.date_piece, echec2 ?? 'remise')
    // Le fichier remplacé par la fiche (un dépôt neuf, la ligne qui le désigne), puis l'ancien remis et le neuf retiré.
    const neuf = `${dossier}/${run}-remplace-12u.pdf`
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error: eDepot } = await poche.storage.from('pieces').upload(neuf, new Blob([`%PDF-1.4 remplacé ${run}`], { type: 'application/pdf' }))
    const relue = lire().pieces.find((p) => p.id === rapprochee.id)! as Piece
    const echec3 = eDepot ? eDepot.message : await fiche(relue, { storage_path: neuf, storage_hash: `${run}`.padEnd(64, '0'), nom_fichier: 'remplace-12u.pdf' })
    const apres = lire().pieces.find((p) => p.id === rapprochee.id)!
    juger('le fichier d’une pièce rapprochée remplacé', echec3 === null && apres.storage_path === neuf && ecrite() === avant, echec3 ?? `${apres.storage_path}, écritures « ${ecrite()} »`)
    const echec4 = await fiche(apres as Piece, { storage_path: relue.storage_path, storage_hash: relue.storage_hash, nom_fichier: relue.nom_fichier })
    if (echec4 === null) await retirerFichiers('pieces', [neuf], 'FichePiece', dossier)
    const remise = lire().pieces.find((p) => p.id === rapprochee.id)!
    juger('l’ancien fichier remis, le neuf retiré', echec4 === null && remise.storage_path === relue.storage_path && remise.storage_hash === relue.storage_hash
      && Number(ctx.requete(`select count(*) from storage.objects where bucket_id = 'pieces' and name = ${sql(neuf)}`)) === 0, echec4 ?? `${remise.storage_path}`)
  }

  // ── 8. Le dossier revient-il EXACTEMENT à l'état d'avant ? ──────────────────────────────────────────────────────────────
  const S1 = etat(); const B1 = balance(); const C1 = await ctx.cloture()
  const diff = ecarts(S0, S1, ['parametres_des_cotisations', 'debuts_d_activite'])
  const residus = ctx.requete(`select (select count(*) from parametres_des_cotisations where dossier_id = '${dossier}' and (acre is not null or taux_dentiste is not null or cumul_emploi_retraite is not null or dispense_complementaire is not null or exoneration_zone_prioritaire is not null)) + (select count(*) from debuts_d_activite where dossier_id = '${dossier}' and date_debut is not null)`)
  const lignesNulles = S1.get('parametres_des_cotisations')!.length - S0.get('parametres_des_cotisations')!.length + S1.get('debuts_d_activite')!.length - S0.get('debuts_d_activite')!.length
  juger('les paramètres remis ne laissent que des lignes nulles', residus === '0', `${lignesNulles} ligne(s) de plus, ${residus} portant une valeur`)
  juger('l’état d’avant retrouvé, table par table', diff.length === 0, diff.length ? diff.join(' || ') : 'à l’octet (identifiants et instants mis à part)')
  juger('la balance du brouillon retrouvée', B1 === B0, B1 === B0 ? 'identique' : `avant ${B0} ; après ${B1}`)
  juger('la Clôture retrouvée (validable, préalables, concordance, cases)', C1 === C0, C1 === C0 ? 'identique' : `avant ${C0} ; après ${C1}`)
  const precisions = Number(ctx.requete(`select count(*) from precisions_mouvements where dossier_id = '${dossier}'`))
  console.log(`12u. ${verdicts.filter((v) => v.juste).length} juste(s), ${verdicts.filter((v) => !v.juste).length} défaut(s) sur ${verdicts.length} ; une précision reste (une parole datée), ${precisions} au dossier`)
}
