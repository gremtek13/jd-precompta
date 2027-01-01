// LE PARCOURS DU CABINET QUE LA RÉPÉTITION NE JOUAIT PAS (25/12/2026, `--tout-le-parcours`, l'étape 12s d'enBase.mts). Sur l'exercice
// ouvert (2026), un dossier à UN compte bancaire, sous la session du chef : ce que les onglets composent puis écrivent et
// qu'aucune étape n'écrivait encore — chaque geste PAR LA FONCTION DE L'APPLICATION (le module de src/lib/ que l'écran appelle,
// puis la même fonction SQL, ou la même requête, par le PostgREST de poche), jamais une ligne écrite à la main à sa place :
//   - « Annuler l'affectation » d'un mouvement que 12o a classé (`retirer_affectation_mouvement_bancaire`, BanqueTab), pour le
//     classer autrement ;
//   - la VENTILATION d'un loyer, une part au loyer et une part personnelle (lib/ventilationBanque.ts, `ventiler_mouvement_bancaire`),
//     puis ventilé de nouveau (la base remplace ses parts et son écriture) ;
//   - le RÈGLEMENT GROUPÉ de deux pièces par un mouvement (lib/reglementGroupe.ts, `regler_pieces_par_mouvement`, puis, part par
//     part, `reglerPieceSurBanque` et `synchroniserContrepartieBanque`, l'ordre de BanqueTab) ;
//   - le PRÉLÈVEMENT REJETÉ PUIS REPRIS d'une pièce (REJET-Q1 : `refusSecondPaiement`, `rejetAccepte`) — le prélèvement et son rejet
//     ajoutés au relevé de juin par l'outil (deux lignes de somme nulle : la couverture du relevé tient), la reprise étant le loyer
//     du relevé ;
//   - la PART DES REPAS d'une pièce (lib/partNonDeductibleLecture.ts, `jugerLaPart`, `poser_part_des_repas`) ;
//   - le MODE DE RÈGLEMENT de deux mouvements (`argumentsDuMode`, `poser_modes_de_reglement`), que le FEC de 2026 doit porter ;
//   - deux échéances RÉUNIES (`refusDeLaReunion`, `valeursReunies`, puis, comme l'onglet Cotisations depuis le 29/12/2026, la
//     fonction de la n° 192 `reunir_echeances_de_cotisation` d'un seul tenant, `parametresDeLaReunion` ; le drapeau
//     `REUNION_DES_ECHEANCES_EN_BASE_PREVUE` baissé, la mise à jour qui retient la version lue puis `supprimer_echeance_cotisation`,
//     comme hier), rapprochées (`rapprocher_cotisation`), MODIFIÉES (`jugerLaModification`, sa réécriture), le
//     rapprochement annulé (`retirer_rapprochement_cotisation`) puis rétabli ;
//   - la CAISSE : un mois saisi d'un seul tenant (`enregistrer_operations_de_caisse`), une opération corrigée
//     (`remplacer_operation_caisse`), une retirée (`retirer_operation_caisse`), une pièce réglée par la caisse puis son paiement
//     corrigé (`remplacer_paiement_par_la_caisse`) ;
//   - « Générer » les pièces neuves, relu avant d'écrire.
// Chaque affirmation a son contrôle (un constat sinon). La Clôture de 2026, sa validation (12v), le FEC relu et jugé, le
// contre-calcul, l'ouverture de 2027 et la restauration (13) suivent avec ces écritures.
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import type { Categorie, CotisationDeclaree, LigneBancaire, Piece } from '../../src/lib/types'
import type { ModeleComptable } from '../../src/lib/engagement'
import type { PlanComptable } from '../../src/lib/planComptable'
import { modeleDuMouvement } from '../../src/lib/banqueDuMouvement'
import { ecritureDeLaVentilation, refusVentilation, type PartSaisie } from '../../src/lib/ventilationBanque'
import { refusReglementGroupe, refusSecondPaiement, rejetAccepte, type PartReglement } from '../../src/lib/reglementGroupe'
import { reglerPieceSurBanque } from '../../src/lib/reglementBanque'
import { synchroniserContrepartieBanque } from '../../src/lib/contrepartieBanque'
import { lireLaPartDeLaPiece } from '../../src/lib/partNonDeductibleLecture'
import { jugerLaPart } from '../../src/lib/partNonDeductibleVue'
import { argumentsDuMode } from '../../src/lib/modeDeReglement'
import {
  exercicesDesEcheances, jugerLaModification, lueAvecSaDescription, lueAvecSaPart, refusDeLaReunion, saisieDe, valeursReunies,
  type ContexteDesGestes, type ValeursDeLEcheance,
} from '../../src/lib/gestesDesEcheances'
import { ecritureDeLaCotisation, refusRapprochementCotisation } from '../../src/lib/cotisationRapprochee'
import { FONCTION_DE_LA_REUNION, REUNION_DES_ECHEANCES_EN_BASE_PREVUE, parametresDeLaReunion } from '../../src/lib/reunionDesEcheancesEnBase'
import { ecritureDeLOperation, type SaisieDeCaisse } from '../../src/lib/caisse'
import type { BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import type { PaiementsDesPieces } from '../../src/lib/rattachement'

interface Geste { tag: string; corps: string }
interface Issue { ok: boolean; retour: string; refus: string }
/** Ce que l'étape lit du dossier (la lecture d'enBase.mts), et ce que les moteurs en tirent. */
export interface LuDuParcours {
  pieces: Piece[]; categories: Categorie[]; lignes: LigneBancaire[]; cotisations: CotisationDeclaree[]
  brouillon: { piece_id: string | null; ligne_bancaire_id: string | null; operation_caisse_id?: string | null; compte: string; sens: string; montant: number | string }[]
  caisse: { id: string; genre: string; date: string; montant: number | string; piece_id: string | null; retire_le: string | null }[]
  exercices: { annee: number }[]
}
export interface ContexteDuParcours {
  an: number; dossier: string; chef: string; run: string; adresse: string; compteBancaire: string
  plan: PlanComptable; modele: ModeleComptable
  lire: () => LuDuParcours
  moteurs: (lu: LuDuParcours) => { banques: BanquesDuDossier; paiements: PaiementsDesPieces; generation: { lignes: readonly unknown[] } }
  jouer: (gestes: readonly Geste[]) => Map<string, Issue>
  bilan: (etape: string, issues: Map<string, Issue>) => void
  constat: (m: string) => void
  requete: (sql: string) => string
  /** « Générer » les pièces nommées, relu avant d'écrire, comme l'onglet Écritures : nul quand la relecture le retient. */
  generer: (etape: string, pieces: readonly string[]) => Promise<Map<string, Issue> | null>
}

/** Ce que l'étape attend du FEC de 2026, jugé après sa validation (12v). */
export interface SuiteDuParcours {
  juger: (fec: string) => void
}

const centimes = (x: number | string) => Math.round(Number(x) * 100)
const ligneLue = (l: LigneBancaire): LigneBancaire => ({ ...l, montant: Number(l.montant) })
const decrire = (lignes: LuDuParcours['brouillon']) => lignes.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')

export async function jouerLeParcours(ctx: ContexteDuParcours): Promise<SuiteDuParcours> {
  const { an, dossier, run } = ctx
  const lire = () => ctx.lire()
  const moteurs = (lu: LuDuParcours) => ctx.moteurs(lu)
  const duCompte = (lu: LuDuParcours) => lu.lignes.filter((l) => l.compte_bancaire_id === ctx.compteBancaire).map(ligneLue)
  const mouvement = (lu: LuDuParcours, date: string, libelle: string) => duCompte(lu).find((l) => l.date === date && l.libelle === libelle) ?? null
  const commune = (lu: LuDuParcours, code: string) => lu.categories.find((c) => c.dossier_id === null && c.code === code)!
  const modeleDe = (l: LigneBancaire) => {
    const m = modeleDuMouvement(ctx.modele, l, moteurs(lire()).banques)
    if ('refus' in m) throw new Error(m.refus)
    return m.modele
  }
  const rpc = async (etape: string, fonction: string, args: Record<string, unknown>): Promise<boolean> => {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { error } = await poche.rpc(fonction, args)
    if (error) ctx.constat(`${etape} : ${fonction} refusée (${error.code ?? ''} « ${String(error.message).slice(0, 260)} »)`)
    else console.log(`  ${etape} : ${fonction} acceptée`)
    return !error
  }
  const piece = (id: string) => lire().pieces.find((p) => p.id === id) ?? null
  const ids = (n: number) => `${run}-0000-4000-8099-${String(n).padStart(12, '0')}`
  const lu0 = lire()
  const loyer = commune(lu0, 'loyer'); const autre = commune(lu0, 'autre'); const deplacement = commune(lu0, 'carburant_deplacements')

  // ── Les mouvements que 12o a classés, et qu'on classe autrement : « Annuler l'affectation » d'abord ───────────────────────
  const choisis = {
    ventile: mouvement(lu0, `${an}-04-09`, 'PRLV LOYER CABINET'), groupe: mouvement(lu0, `${an}-05-09`, 'PRLV LOYER CABINET'),
    reprise: mouvement(lu0, `${an}-06-09`, 'PRLV LOYER CABINET'), repas: mouvement(lu0, `${an}-06-18`, 'CB FOURNITURES BUREAU'),
    cotisation: mouvement(lu0, `${an}-08-09`, 'PRLV LOYER CABINET'),
  }
  const manquants = Object.entries(choisis).filter(([, l]) => l === null).map(([k]) => k)
  if (manquants.length > 0) { ctx.constat(`12s. les mouvements du parcours manquent au relevé (${manquants.join(', ')}) : l’étape ne se joue pas`); return { juger: () => {} } }
  const [V, G, J, RP, K] = [choisis.ventile!, choisis.groupe!, choisis.reprise!, choisis.repas!, choisis.cotisation!]
  for (const l of [V, G, J, RP, K]) await rpc(`12s. l’affectation du ${l.date} (${l.libelle}) annulée`, 'retirer_affectation_mouvement_bancaire', { p_ligne_bancaire_id: l.id })
  {
    const lu = lire()
    const restent = [V, G, J, RP, K].map((l) => ({ l: duCompte(lu).find((x) => x.id === l.id)!, lignes: lu.brouillon.filter((e) => e.ligne_bancaire_id === l.id) }))
    const pas = restent.filter((r) => r.l.statut !== 'non_rapprochee' || r.l.categorie_id !== null || r.lignes.length > 0)
    console.log(`12s. les cinq affectations annulées : ${pas.length === 0 ? 'chaque mouvement à traiter, sans écriture' : `RESTENT ${pas.map((r) => `${r.l.date} ${r.l.statut} ${r.lignes.length} ligne(s)`).join(', ')}`}`)
    if (pas.length > 0) ctx.constat('12s. « Annuler l’affectation » laisse un classement ou une écriture')
  }

  // ── La ventilation : un loyer, 600 au loyer et 100 de part personnelle ; puis ventilé de nouveau, 560 et 140 ─────────────
  const ventiler = async (tag: string, pro: number, perso: number) => {
    const ligne = duCompte(lire()).find((l) => l.id === V.id)!
    const parts: PartSaisie[] = [
      { categorie_id: loyer.id, part_personnelle: false, montant: -pro, taux_tva: null },
      { categorie_id: null, part_personnelle: true, montant: -perso, taux_tva: null },
    ]
    const categories = lire().categories
    const refus = refusVentilation(ligne, parts, categories, false)
    if (refus) { ctx.constat(`12s. ${tag} : l’écran refuse (« ${refus} »)`); return }
    const ecriture = ecritureDeLaVentilation(ligne, parts, categories, modeleDe(ligne), false)
    if (!ecriture) { ctx.constat(`12s. ${tag} : l’écriture ne se compose pas`); return }
    await rpc(`12s. ${tag}`, 'ventiler_mouvement_bancaire', {
      p_ligne_bancaire_id: ligne.id,
      p_parts: parts.map((p) => ({ categorie_id: p.categorie_id, part_personnelle: p.part_personnelle, montant: p.montant, taux_tva: p.taux_tva })),
      p_ecritures: ecriture,
    })
    const n = Number(ctx.requete(`select count(*) from ventilations_bancaires where ligne_bancaire_id = '${ligne.id}'`))
    const somme = Number(ctx.requete(`select coalesce(sum(montant), 0) from ventilations_bancaires where ligne_bancaire_id = '${ligne.id}'`))
    const ecrites = lire().brouillon.filter((e) => e.ligne_bancaire_id === ligne.id)
    const attendu = [`${ctx.plan.banque} C 700.00`, `${loyer.compte_comptable} D ${pro.toFixed(2)}`, `${ctx.plan.exploitant} D ${perso.toFixed(2)}`].sort().join(', ')
    console.log(`  ${tag} : ${n} part(s), somme ${somme} ; écriture ${decrire(ecrites)}`)
    if (n !== 2 || centimes(somme) !== -70000 || decrire(ecrites) !== attendu) ctx.constat(`12s. ${tag} : la base porte ${n} part(s), ${somme}, ${decrire(ecrites)} au lieu de 2, -700, ${attendu}`)
  }
  await ventiler('la ventilation du loyer d’avril', 600, 100)
  await ventiler('la ventilation du loyer d’avril, refaite', 560, 140)

  // ── Les pièces neuves de 2026 : deux loyers d'un règlement groupé, un loyer rejeté puis repris, un repas, un achat payé en espèces
  const P = { g1: ids(1), g2: ids(2), rejet: ids(3), repas: ids(4), caisse: ids(5) }
  const neuves = [
    { id: P.g1, date: `${an}-05-01`, tiers: 'Bailleur du cabinet', ttc: 500, categorie: loyer.id },
    { id: P.g2, date: `${an}-05-01`, tiers: 'Syndic de l’immeuble', ttc: 200, categorie: autre.id },
    { id: P.rejet, date: `${an}-06-01`, tiers: 'Bailleur du cabinet', ttc: 700, categorie: loyer.id },
    { id: P.repas, date: `${an}-06-18`, tiers: 'Restaurant du marché', ttc: 45.9, categorie: deplacement.id },
    { id: P.caisse, date: `${an}-09-24`, tiers: 'Quincaillerie', ttc: 35, categorie: autre.id },
  ]
  ctx.bilan('12s. les pièces neuves de l’exercice', ctx.jouer(neuves.map((p) => ({
    tag: p.id, corps: `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, date_piece, tiers, montant_ttc, categorie_id, type_piece, statut) values ('${p.id}', '${dossier}', '${ctx.chef}', 'upload', '${dossier}/${p.id}.pdf', '${p.id.slice(-4)}.pdf', '${p.date}', '${p.tiers.replaceAll("'", "''")}', ${p.ttc}, '${p.categorie}', 'achat', 'validee')`,
  }))))
  /** « Associer » comme BanqueTab : le mouvement « à traiter » rapproché, puis la pièce réglée sur ce que la banque a payé (sauf
   *  sur un rejet), puis la contrepartie de CE mouvement (rien tant que la pièce n'a pas d'écriture : « Générer » l'écrira). */
  const associer = async (etape: string, ligne: LigneBancaire, pieceId: string, montant = ligne.montant) => {
    const lu = lire()
    const avant = lu.pieces.find((p) => p.id === pieceId)!
    const paiements = moteurs(lu).paiements
    const deja = paiements.get(pieceId) ?? []
    if (deja.length > 0) {
      const refus = refusSecondPaiement(ligne, avant, deja)
      if (refus) { ctx.constat(`${etape} : l’écran refuse le second paiement (« ${refus} »)`); return }
    }
    brancherLaPoche(ctx.adresse, ctx.chef)
    const { data, error } = await poche.from('lignes_bancaires').update({ statut: 'rapprochee', piece_id: pieceId }).eq('id', ligne.id).eq('statut', 'non_rapprochee').select('id').maybeSingle()
    if (error || !data) { ctx.constat(`${etape} : le rapprochement ${error ? `refusé (${error.code} « ${String(error.message).slice(0, 200)} »)` : 'n’a écrit aucune ligne'}`); return }
    const autres = deja.filter((p) => ('origine' in p && p.origine === 'caisse') || !('id' in p) || p.id !== ligne.id)
    // Ce que l'écran dit d'une pièce qui n'a pas suivi la banque (sql-15#1) se dit ici en constat (jourc-23#1).
    const r = rejetAccepte(avant, autres, montant) ? { piece: avant, nonAlignee: null } : await reglerPieceSurBanque(avant, [...autres, { montant }])
    if (r.nonAlignee) ctx.constat(`${etape} : la pièce ne suit pas la banque (${r.nonAlignee})`)
    const reglee = r.piece
    await synchroniserContrepartieBanque(dossier, reglee, { id: ligne.id, date: ligne.date, montant, compte_bancaire_id: ligne.compte_bancaire_id }, ctx.modele, moteurs(lire()).banques)
    console.log(`  ${etape} : rapproché${rejetAccepte(avant, autres, montant) ? ' (un rejet : la pièce garde son montant)' : ''}`)
  }

  // ── Le règlement groupé : le loyer de mai paie deux pièces, 500 et 200 ────────────────────────────────────────────────────
  {
    const lu = lire()
    const parts: PartReglement[] = [{ piece_id: P.g1, montant: -500 }, { piece_id: P.g2, montant: -200 }]
    const ligne = duCompte(lu).find((l) => l.id === G.id)!
    const refus = refusReglementGroupe(ligne, parts, lu.pieces, moteurs(lu).paiements)
    if (refus) ctx.constat(`12s. le règlement groupé : l’écran refuse (« ${refus} »)`)
    else if (await rpc('12s. le règlement groupé du loyer de mai', 'regler_pieces_par_mouvement', { p_ligne_bancaire_id: ligne.id, p_parts: parts })) {
      for (const part of parts) {
        const lu2 = lire()
        const avant = lu2.pieces.find((p) => p.id === part.piece_id)!
        const autres = (moteurs(lu2).paiements.get(part.piece_id) ?? []).filter((p) => !('id' in p) || p.id !== ligne.id)
        const r = rejetAccepte(avant, autres, part.montant) ? { piece: avant, nonAlignee: null } : await reglerPieceSurBanque(avant, [...autres, { montant: part.montant }])
        if (r.nonAlignee) ctx.constat(`12s. le règlement groupé du loyer de mai : la pièce ne suit pas la banque (${r.nonAlignee})`)
        const reglee = r.piece
        await synchroniserContrepartieBanque(dossier, reglee, { id: ligne.id, date: ligne.date, montant: part.montant, compte_bancaire_id: ligne.compte_bancaire_id }, ctx.modele, moteurs(lire()).banques)
      }
      const relu = duCompte(lire()).find((l) => l.id === ligne.id)!
      const n = Number(ctx.requete(`select count(*) from reglements_groupes where ligne_bancaire_id = '${ligne.id}'`))
      console.log(`  le mouvement : ${relu.statut}, règlement groupé ${relu.reglement_groupe} ; ${n} part(s) en base`)
      if (relu.statut !== 'rapprochee' || !relu.reglement_groupe || n !== 2) ctx.constat('12s. le règlement groupé n’est pas en base tel que l’écran l’a envoyé')
    }
  }

  // ── Le prélèvement rejeté puis repris : le loyer de juin prélevé le 2, rejeté le 4, repris le 9 (le mouvement du relevé) ─────
  // Les deux premiers ajoutés au relevé de juin, sous son fichier : leur somme est nulle, la couverture relue et le solde tiennent.
  const sourceDeJuin = J.source_fichier
  const [PRLV, REJET] = [ids(11), ids(12)]
  ctx.bilan('12s. le prélèvement de juin et son rejet, au relevé', ctx.jouer([
    { tag: 'prélèvement', corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${PRLV}', '${dossier}', '${ctx.compteBancaire}', '${an}-06-02', 'PRLV LOYER CABINET', -700, 'non_rapprochee', '${sourceDeJuin}', 'PRLV LOYER CABINET')` },
    { tag: 'rejet', corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) values ('${REJET}', '${dossier}', '${ctx.compteBancaire}', '${an}-06-04', 'REJET PRLV LOYER CABINET', 700, 'non_rapprochee', '${sourceDeJuin}', 'REJET PRLV LOYER CABINET')` },
  ]))
  {
    const l = () => duCompte(lire())
    await associer('12s. le prélèvement du 02/06', l().find((x) => x.id === PRLV)!, P.rejet)
    await associer('12s. son rejet du 04/06', l().find((x) => x.id === REJET)!, P.rejet)
    await associer('12s. la reprise du 09/06', l().find((x) => x.id === J.id)!, P.rejet)
    const pj = piece(P.rejet)!
    const net = (moteurs(lire()).paiements.get(P.rejet) ?? []).reduce((s, p) => s + centimes(p.montant), 0)
    console.log(`  la pièce rejetée puis reprise : ${pj.montant_ttc} TTC, ${pj.date_piece} ; payée en net ${net / 100}`)
    if (centimes(pj.montant_ttc ?? 0) !== 70000 || net !== -70000) ctx.constat(`12s. la pièce rejetée puis reprise : ${pj.montant_ttc} TTC, payée en net ${net / 100} (700 et -700 attendus)`)
  }

  // ── Le repas : 45,90 € pour deux repas, la part des repas posée comme la fiche la pose ──────────────────────────────────────
  await associer('12s. le repas du 18/06', duCompte(lire()).find((x) => x.id === RP.id)!, P.repas)
  {
    brancherLaPoche(ctx.adresse, ctx.chef)
    const lue = await lireLaPartDeLaPiece(dossier, P.repas)
    if (lue.etat !== 'lue') ctx.constat(`12s. la part des repas : la fiche ne lit pas la pièce (${lue.etat}${'motif' in lue ? ` ${lue.motif}` : ''})`)
    else {
      const jugee = jugerLaPart(lue.piece, 'repas', '2', '')
      if (!jugee.ok) ctx.constat(`12s. la part des repas : la fiche refuse (« ${jugee.refus} »)`)
      else {
        await rpc(`12s. la part des repas (${jugee.personnelleCentimes / 100} € personnels)`, jugee.appel.fonction, jugee.appel.args as Record<string, unknown>)
        const relue = piece(P.repas) as Piece & { part_personnelle_centimes?: number | null }
        if (relue.part_personnelle_centimes !== jugee.personnelleCentimes) ctx.constat(`12s. la part des repas en base (${relue.part_personnelle_centimes}) n’est pas celle de la fiche (${jugee.personnelleCentimes})`)
      }
    }
  }

  // ── Le mode de règlement de deux mouvements (la fiche d'un mouvement) ───────────────────────────────────────────────────────
  const CHEQUES = mouvement(lire(), `${an}-04-06`, 'REMISE CHEQUES 260406'); const PRLV_JUILLET = mouvement(lire(), `${an}-07-09`, 'PRLV LOYER CABINET')
  if (CHEQUES && PRLV_JUILLET) {
    await rpc('12s. le mode « Chèque » de la remise du 06/04', 'poser_modes_de_reglement', argumentsDuMode(dossier, CHEQUES.id, 'Chèque'))
    await rpc('12s. le mode « Prélèvement » du loyer de juillet', 'poser_modes_de_reglement', argumentsDuMode(dossier, PRLV_JUILLET.id, 'Prélèvement'))
    const modes = ctx.requete(`select string_agg(coalesce(mode_reglement, '—'), ',' order by date) from lignes_bancaires where id in ('${CHEQUES.id}', '${PRLV_JUILLET.id}')`)
    if (modes !== 'Chèque,Prélèvement') ctx.constat(`12s. les modes de règlement en base : ${modes}`)
  } else ctx.constat('12s. la remise du 06/04 ou le loyer de juillet manquent au relevé')

  // ── Deux échéances réunies, rapprochées du prélèvement du 09/08, modifiées, le rapprochement annulé puis rétabli ─────────────
  {
    const modeleCot = lu0.cotisations.find((k) => k.organisme === 'carpimko') ?? lu0.cotisations[0]
    const [K1, K2] = [ids(21), ids(22)]
    ctx.bilan('12s. deux échéances de la même période', ctx.jouer([K1, K2].map((id, i) => ({
      tag: id, corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${id}', '${dossier}', '${an}-08-05', ${i === 0 ? 400 : 300}, ${i === 0 ? 400 : 300}, ${i === 0 ? 40 : 30}, false, ${modeleCot?.organisme ? `'${modeleCot.organisme}'` : 'null'}, ${an}, ${modeleCot?.nature ? `'${modeleCot.nature}'` : 'null'})`,
    }))))
    const contexte = (lu: LuDuParcours): ContexteDesGestes => {
      const lignes = duCompte(lu)
      return {
        mode: ctx.modele.mode, plan: ctx.plan, banques: moteurs(lu).banques,
        ...exercicesDesEcheances((c) => lignes.find((l) => l.cotisation_id === c.id && l.statut === 'rapprochee') ?? null, lu.exercices.map((e) => e.annee)),
        ecritures: lu.brouillon as never,
      }
    }
    const numeriques = (c: CotisationDeclaree): CotisationDeclaree => ({
      ...c, montant_appele: Number(c.montant_appele), montant_verse: c.montant_verse == null ? null : Number(c.montant_verse),
      montant_csg_crds: c.montant_csg_crds == null ? null : Number(c.montant_csg_crds),
      montant_autres_impots: c.montant_autres_impots == null ? c.montant_autres_impots : Number(c.montant_autres_impots),
    })
    const echeance = (id: string) => { const c = lire().cotisations.find((x) => x.id === id); return c ? numeriques(c) : null }
    // La mise à jour de l'onglet (`mettreAJourLEcheance`) : la ligne telle que lue, retenue champ par champ.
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
    const k1 = echeance(K1); const k2 = echeance(K2)
    if (!k1 || !k2) ctx.constat('12s. les deux échéances ne sont pas en base')
    else {
      const refus = refusDeLaReunion(k1, k2, contexte(lire()))
      if (refus) ctx.constat(`12s. « Réunir » : l’écran refuse (« ${refus} »)`)
      else if (REUNION_DES_ECHEANCES_EN_BASE_PREVUE) {
        // La voie de l'onglet (CotisationsTab, `reunir`) : une seule fonction, les deux versions lues et la somme nommée.
        await rpc('12s. « Réunir » d’un seul tenant', FONCTION_DE_LA_REUNION, parametresDeLaReunion(dossier, k1, k2, valeursReunies(k1, k2)))
      } else {
        const echec = await mettreAJour(k1, valeursReunies(k1, k2))
        if (echec) ctx.constat(`12s. « Réunir » : la gardée n’est pas portée à la somme (${echec})`)
        else await rpc('12s. « Réunir » : l’autre retirée', 'supprimer_echeance_cotisation', { p_cotisation_id: K2 })
      }
      const reunie = echeance(K1)!
      console.log(`  l’échéance réunie : appelé ${reunie.montant_appele}, versé ${reunie.montant_verse}, CSG-CRDS ${reunie.montant_csg_crds} ; l’autre ${echeance(K2) ? 'RESTE' : 'retirée'}`)
      if (centimes(reunie.montant_verse ?? 0) !== 70000 || centimes(reunie.montant_csg_crds ?? 0) !== 7000 || echeance(K2)) ctx.constat('12s. la réunion n’a pas la somme des deux, ou l’autre reste')
      const rapprocher = async (etape: string) => {
        const ligne = duCompte(lire()).find((l) => l.id === K.id)!
        const c = echeance(K1)!
        const r = refusRapprochementCotisation(ligne, c, ctx.modele.mode)
        if (r) { ctx.constat(`${etape} : l’écran refuse (« ${r} »)`); return }
        await rpc(etape, 'rapprocher_cotisation', { p_ligne_bancaire_id: ligne.id, p_cotisation_id: K1, p_ecritures: ecritureDeLaCotisation(ligne, c, ctx.modele.mode, modeleDe(ligne).plan) })
      }
      await rapprocher('12s. l’échéance réunie rapprochée du 09/08')
      const ecrite = () => decrire(lire().brouillon.filter((e) => e.ligne_bancaire_id === K.id))
      console.log(`  son écriture : ${ecrite()}`)
      // « Modifier » : la CSG-CRDS passe à 60 ; rapprochée, l'écriture se réécrit dans le geste.
      const c = echeance(K1)!
      const jugement = jugerLaModification(c, { ...saisieDe(c), csg: '60' }, contexte(lire()))
      if ('refus' in jugement) ctx.constat(`12s. « Modifier » : l’écran refuse (« ${jugement.refus.message} »)`)
      else {
        const echec = await mettreAJour(c, jugement.valeurs)
        if (echec) ctx.constat(`12s. « Modifier » : l’échéance n’est pas modifiée (${echec})`)
        else if (!jugement.reecriture) ctx.constat('12s. « Modifier » : la CSG-CRDS d’une échéance rapprochée changée, sans réécriture')
        else await rpc('12s. « Modifier » : l’écriture réécrite', 'rapprocher_cotisation', { p_ligne_bancaire_id: jugement.reecriture.ligne.id, p_cotisation_id: K1, p_ecritures: jugement.reecriture.ecritures })
      }
      const apres = ecrite()
      console.log(`  après « Modifier » : ${apres}`)
      if (!apres.includes(`${ctx.plan.exploitant} D 60.00`) || !apres.includes('C 700.00')) ctx.constat(`12s. l’écriture de l’échéance modifiée ne porte pas la CSG-CRDS de 60 : ${apres}`)
      await rpc('12s. le rapprochement de l’échéance annulé', 'retirer_rapprochement_cotisation', { p_ligne_bancaire_id: K.id })
      if (ecrite() !== '') ctx.constat(`12s. le rapprochement annulé laisse ${ecrite()}`)
      await rapprocher('12s. le rapprochement de l’échéance rétabli')
      if (ecrite() !== apres) ctx.constat(`12s. le rapprochement rétabli ne retrouve pas l’écriture (${ecrite()} au lieu de ${apres})`)
    }
  }

  // ── La caisse : septembre saisi d'un seul tenant, une opération corrigée, une retirée, une pièce payée puis son paiement corrigé
  {
    const saisie = (genre: string, date: string, montant: number): SaisieDeCaisse => ({
      genre, date, montant, categorie_id: null, taux_tva: null, encaissements_du_jour: null,
      ecritures: ecritureDeLOperation({ genre: genre as 'apport', date, montant, taux_tva: null, categorie: null }, ctx.modele),
    })
    const avant = new Set(lire().caisse.map((o) => o.id))
    await rpc('12s. la caisse de septembre, d’un seul tenant', 'enregistrer_operations_de_caisse', {
      p_dossier_id: dossier, p_operations: [saisie('apport', `${an}-09-03`, 200), saisie('prelevement', `${an}-09-20`, 150)],
    })
    const neuves = lire().caisse.filter((o) => !avant.has(o.id))
    const apport = neuves.find((o) => o.genre === 'apport'); const prelevement = neuves.find((o) => o.genre === 'prelevement')
    if (!apport || !prelevement) ctx.constat(`12s. la caisse de septembre : ${neuves.length} opération(s) en base au lieu de 2`)
    else {
      await rpc('12s. le prélèvement corrigé (120)', 'remplacer_operation_caisse', {
        p_dossier_id: dossier, p_operation_id: prelevement.id, ...Object.fromEntries(Object.entries(saisie('prelevement', `${an}-09-20`, 120)).map(([k, v]) => [`p_${k}`, v])),
      })
      await rpc('12s. l’apport retiré', 'retirer_operation_caisse', { p_dossier_id: dossier, p_operation_id: apport.id })
      // Signé comme la caisse (une pièce d'achat fait sortir des espèces), comme le formulaire de ReglementParLaCaisse l'envoie.
      await rpc('12s. l’achat du 24/09 payé par la caisse', 'regler_piece_par_la_caisse', { p_dossier_id: dossier, p_piece_id: P.caisse, p_date: `${an}-09-24`, p_montant: -35 })
      const paiement = lire().caisse.find((o) => o.piece_id === P.caisse && o.retire_le == null)
      if (!paiement) ctx.constat('12s. le paiement de l’achat par la caisse n’est pas en base')
      else await rpc('12s. le paiement par la caisse corrigé (le 25/09)', 'remplacer_paiement_par_la_caisse', { p_dossier_id: dossier, p_operation_id: paiement.id, p_date: `${an}-09-25`, p_montant: -35 })
      const vivantes = lire().caisse.filter((o) => !avant.has(o.id) && o.retire_le == null).map((o) => `${o.genre} ${o.date} ${Number(o.montant).toFixed(2)}`).sort()
      const attendues = [`paiement ${an}-09-25 -35.00`, `prelevement ${an}-09-20 120.00`]
      console.log(`  la caisse de septembre en base : ${vivantes.join(', ') || 'rien'}`)
      if (JSON.stringify(vivantes) !== JSON.stringify(attendues)) ctx.constat(`12s. la caisse de septembre : ${vivantes.join(', ')} au lieu de ${attendues.join(', ')}`)
      const ecrites = lire().brouillon.filter((e) => e.operation_caisse_id != null && lire().caisse.some((o) => o.id === e.operation_caisse_id && !avant.has(o.id)))
      console.log(`  leurs écritures : ${decrire(ecrites) || 'aucune'}`)
    }
  }

  // ── « Générer » les pièces neuves, relu avant d'écrire ─────────────────────────────────────────────────────────────────────
  const neuvesIds = Object.values(P)
  const genere = await ctx.generer('12s. « Générer »', neuvesIds)
  if (genere) ctx.bilan('12s. « Générer » les pièces neuves', genere)
  {
    const lu = lire()
    for (const p of neuves) console.log(`  ${p.tiers} : ${decrire(lu.brouillon.filter((e) => e.piece_id === p.id)) || 'AUCUNE ÉCRITURE'}`)
    const repas = decrire(lu.brouillon.filter((e) => e.piece_id === P.repas))
    if (!repas.includes(`${ctx.plan.exploitant} D`)) ctx.constat(`12s. le repas généré ne porte pas sa part à l’exploitant : ${repas}`)
    const sansEcriture = neuves.filter((p) => !lu.brouillon.some((e) => e.piece_id === p.id))
    if (sansEcriture.length > 0) ctx.constat(`12s. pièces sans écriture après « Générer » : ${sansEcriture.map((p) => p.tiers).join(', ')}`)
    // Les seules pièces du parcours : sous `--second-compte` (sans la préparée 76), celles de 12p et 12q restent à écrire, et 12q le dit.
    const reste = (moteurs(lu).generation.lignes as readonly { piece_id?: string | null }[]).filter((l) => l.piece_id != null && neuvesIds.includes(l.piece_id))
    if (reste.length > 0) ctx.constat(`12s. « Générer » compose encore ${reste.length} ligne(s) des pièces du parcours`)
  }

  return {
    juger: (fec: string) => {
      // Le FEC à vingt-deux champs : les lignes du 06/04 et du 09/07 au 512 sous le mode posé (EXP58-Q1), lu par son en-tête.
      const lignes = fec.split(/\r?\n/).filter((l) => l !== '')
      const sep = lignes[0].includes('\t') ? '\t' : '|'
      const tete = lignes[0].replace(/^\uFEFF/, '').split(sep)
      const [iDate, iCompte, iMode] = ['EcritureDate', 'CompteNum', 'ModeRglt'].map((c) => tete.indexOf(c))
      const modesDu = (date: string) => [...new Set(lignes.slice(1).map((l) => l.split(sep))
        .filter((c) => c[iDate] === date.replaceAll('-', '') && c[iCompte] === ctx.plan.banque).map((c) => c[iMode]))].join(',')
      const [cheque, prlv] = [modesDu(`${an}-04-06`), modesDu(`${an}-07-09`)]
      console.log(`12s. le FEC de ${an}, ModeRglt au ${ctx.plan.banque} : le 06/04 « ${cheque} », le 09/07 « ${prlv} »`)
      if (iMode < 0 || cheque !== 'Chèque' || prlv !== 'Prélèvement') ctx.constat('12s. le FEC ne porte pas le mode de règlement posé')
    },
  }
}
