import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import PiecesTab from './PiecesTab'
import { ModulesFournis } from '../../context/ModulesOuverts'
import { TOUS_LES_MODULES } from '../../lib/modulesDuCabinet'
import type { Piece, PieceCommentaire } from '../../lib/types'
import type { Predicat } from '../../test/filtresPostgrest'
import { AVERTISSEMENT_PAIEMENT_DEFAIT } from '../../lib/controles'
import { AUCUNE_PIECE_SUPPRIMEE } from '../../lib/bilanSuppression'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// L'ÉCRAN OÙ LA PIÈCE SE CORRIGE. Cinq contrôles de la famille « donnée démontrée fausse » y
// envoient l'opérateur depuis la Checklist (`cible: 'pieces'`), et trois seulement marquaient la
// ligne : une date postérieure au dépôt et une devise non convertie annonçaient « 1 pièce,
// corrigez-la » puis renvoyaient vers une liste où RIEN ne la désigne.
//
// Ce test garde la PRÉSENCE du badge, ce qu'aucun test de `src/lib` ne peut faire : les deux
// contrôles étaient justes, ils n'étaient simplement branchés nulle part ici.
const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  // Par table, le rang au-delà duquel le serveur ne rend plus rien TOUT EN annonçant le vrai
  // total : c'est ce qui produit une lecture incomplète, pas une tranche plus courte (que
  // `lireTout` recolle, à juste titre).
  muetApres: {} as Record<string, number>,
  suppressions: [] as unknown[],
  // La base REFUSE la suppression : c'est le seul chemin qui allume l'alerte de fin de lot, et
  // c'est elle qui inventait une cause (« liées à un rapprochement bancaire ou à un pack déjà
  // généré ») au lieu de rendre la raison.
  refusSuppression: null as string | null,
  // La base SUPPRIME la ligne, mais sa réponse se perd (une coupure, 12/12/2026) : la relecture ne la montre plus.
  coupureApresSuppression: false,
  // Et le code de ce refus (une clé étrangère, 23503), quand le test le pose.
  codeRefusSuppression: null as string | null,
  // Les mises à jour de pièces envoyées par la fiche, et de quoi retenir la réponse : c'est la
  // fenêtre pendant laquelle l'opérateur peut ouvrir une autre pièce.
  majPieces: [] as { id: unknown; valeur: Record<string, unknown> }[],
  retenueMaj: null as Promise<void> | null,
  // Les pièces dont le texte OCR est en base, et l'échec éventuel de cette lecture.
  avecTexte: new Set<string>(),
  erreurPresence: null as string | null,
  // Ce que rend la lecture du texte d'UNE pièce (« ▸ texte lu ») : son texte, ou l'échec de la lecture (purges#1).
  lectureTexte: { texte: null, erreur: null } as { texte: string | null; erreur: string | null },
  // Les fichiers retirés du stockage, appel par appel.
  retraits: [] as string[][],
  // Les pièces dont la suppression ne touche AUCUNE ligne sans lever d'erreur — ce que rend PostgREST quand la
  // policy écarte la ligne, ou quand un autre onglet l'a déjà retirée.
  sansEffet: new Set<string>(),
  // La base refuse les mises à jour de pièces (validation, catégorie suggérée), avec cette raison.
  refusMaj: null as string | null,
  // La base refuse les insertions (un sous-dossier), avec cette raison ; et les insertions tentées, par table.
  refusInsertion: null as string | null,
  insertions: [] as { table: string; valeur: unknown }[],
  // L'EXEMPLAIRE D'UNE FACTURE (étape VF1b) : les appels aux deux fonctions de la base, leur refus éventuel, de quoi retenir
  // leur réponse (la fenêtre pendant laquelle l'opérateur peut ouvrir une autre pièce), et la relecture de la pièce refusée.
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  refusRpc: null as string | null,
  retenueRpc: null as Promise<void> | null,
  refusRelecturePiece: null as string | null,
  relecturesDeLaPiece: 0,
  relecturesRefusees: 0,
  // Les tables dont la lecture (un compte, notamment) est refusée par la base : celui des documents qui désignent encore le
  // fichier d'une pièce supprimée (relecture du 12/12/2026).
  lecturesRefusees: new Set<string>(),
  // Les fichiers que la relecture groupée télécharge, et le refus de ce téléchargement que le test pose.
  telechargements: [] as string[],
  refusTelechargement: null as string | null,
  retenueLecturePieces: null as Promise<void> | null,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatIs, predicatNot } = await import('../../test/filtresPostgrest')
  // Les décisions de la révision et leurs preuves aussi (ligne 41, étape R3) : celles d'un autre dossier ne citent rien ici.
  const TABLES_FILTREES = new Set(['factures_emises', 'transmissions_factures', 'revision_justifications', 'revision_preuves', 'dossier_permanent', 'ecritures_libres', 'documents_divers'])
  return {
  supabase: {
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      let operation = 'select'
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      let valeurMaj: Record<string, unknown> = {}
      let tete = false
      // `.not` est APPLIQUÉ à la lecture (voir src/test/filtresPostgrest.ts) : accepté sans effet, il laissait
      // ce test vert avec la lecture des mouvements rapprochés restreinte à ceux qui portent une pièce — le
      // filtre qui cachait les pièces payées par la part d'un virement groupé (ligne 26).
      const predicats: Predicat[] = []
      // Les lignes que CETTE requête vise par leur identifiant (`.eq('id')` ou `.in('id')`).
      const idsVises: unknown[] = []
      // Les filtres d'une mise à jour, APPLIQUÉS (audit du 28/11/2026) : ce sont eux qui retiennent la version lue, et la
      // ligne rendue est celle qu'ils ont laissée passer.
      const predicatsMaj: Predicat[] = []
      // La mise à jour appliquée aux lignes qu'elle vise, après sa retenue éventuelle : elle rend ces lignes.
      const appliquerMaj = async (): Promise<{ id: unknown }[]> => {
        await (faux.retenueMaj ?? Promise.resolve())
        const visees = filtrer(faux.parTable[table] ?? [], predicatsMaj) as { id: unknown }[]
        faux.parTable[table] = (faux.parTable[table] ?? []).map((l) => (visees.includes(l as { id: unknown }) ? { ...(l as object), ...valeurMaj } : l))
        return visees.map((l) => ({ id: l.id }))
      }
      Object.assign(chaine, {
        // Un compte sans lignes (`head: true`) applique ses filtres, quelle que soit la table : celui des pièces qui désignent
        // encore le fichier d'une pièce supprimée (relecture du 12/12/2026, lot 35) compte par dossier et par chemin.
        select: (_colonnes?: string, options?: { head?: boolean }) => { if (options?.head) tete = true; return chaine },
        delete: () => { operation = 'delete'; return chaine },
        update: (valeur: Record<string, unknown>) => { operation = 'update'; valeurMaj = valeur; return chaine },
        insert: (valeur: unknown) => { operation = 'insert'; faux.insertions.push({ table, valeur }); return chaine },
        eq: (colonne: string, valeur: unknown) => {
          if (colonne === 'id') idsVises.push(valeur)
          if (operation === 'delete' && colonne === 'id') faux.suppressions.push(valeur)
          if (operation === 'update' && colonne === 'id') faux.majPieces.push({ id: valeur, valeur: valeurMaj })
          // Les lectures du pont de la ligne 28.6 APPLIQUENT leurs filtres : les factures émises lues sont celles du dossier,
          // VALIDÉES, et les transmissions celles du dossier. Les autres tables ne les appliquent pas : leurs jeux d'essai,
          // plus anciens, ne portent pas toutes les colonnes filtrées.
          if (operation === 'select' && (TABLES_FILTREES.has(table) || tete)) predicats.push(predicatEq(colonne, valeur))
          if (operation === 'update') predicatsMaj.push(predicatEq(colonne, valeur))
          return chaine
        },
        in: (colonne: string, valeurs: unknown[]) => {
          if (colonne === 'id') idsVises.push(...valeurs)
          if (operation === 'update') predicatsMaj.push(predicatIn(colonne, valeurs))
          return chaine
        },
        is: (colonne: string, valeur: null) => { if (operation === 'update') predicatsMaj.push(predicatIs(colonne, valeur)); return chaine },
        not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return chaine },
        or: () => chaine,
        order: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        // La suppression d'une pièce rend la ligne supprimée (`.select('id').maybeSingle()`) : ce que la base rend
        // décide du retrait de ses fichiers. Une ligne que la base écarte sans erreur (`sansEffet`) rend `null`.
        maybeSingle: () => {
          // La relecture d'UNE pièce par son identifiant (après un geste de sa fiche) : la ligne, ou le refus programmé. Les
          // autres lectures d'une ligne (la note interne, le texte lu) ne portent pas `id` : elles ne rendent rien ici.
          if (operation === 'select' && table === 'pieces') {
            faux.relecturesDeLaPiece += 1
            if (faux.refusRelecturePiece) return Promise.resolve({ data: null, error: { message: faux.refusRelecturePiece } })
            // Les N prochaines relectures refusées, et les suivantes servies (étape VF6e) : la relecture de la fiche échoue, celle
            // de l'onglet aboutit.
            if (faux.relecturesRefusees > 0) {
              faux.relecturesRefusees -= 1
              return Promise.resolve({ data: null, error: { message: 'relecture refusée (fictif)' } })
            }
            const lue = ((faux.parTable.pieces ?? []) as { id: unknown }[]).find((l) => idsVises.includes(l.id))
            return Promise.resolve({ data: lue ?? null, error: null })
          }
          // Le réglage du dossier, que la fiche d'une pièce de vente lit pour dire ce qu'elle est (étape VF6c) : ce dossier n'a
          // pas basculé, comme `ventesParLesFactures` le dit à l'onglet.
          if (operation === 'select' && table === 'dossiers') {
            return Promise.resolve({ data: { ventes_par_les_factures: false }, error: null })
          }
          if (operation === 'update') {
            if (faux.refusMaj) return Promise.resolve({ data: null, error: { message: faux.refusMaj } })
            return appliquerMaj().then((rendues) => ({ data: rendues[0] ?? null, error: null }))
          }
          if (operation !== 'delete') return Promise.resolve({ data: null, error: null })
          if (faux.refusSuppression) {
            return Promise.resolve({ data: null, error: { message: faux.refusSuppression, code: faux.codeRefusSuppression ?? undefined } })
          }
          const lignes = (faux.parTable[table] ?? []) as { id: unknown }[]
          const visee = lignes.find((l) => idsVises.includes(l.id) && !faux.sansEffet.has(String(l.id)))
          if (!visee) return Promise.resolve({ data: null, error: null })
          faux.parTable[table] = lignes.filter((l) => l !== visee)
          if (faux.coupureApresSuppression) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } })
          return Promise.resolve({ data: { id: visee.id }, error: null })
        },
        then: (suite: (r: { data: unknown[]; error: { message: string } | null; count: number }) => unknown) => {
          if (operation === 'insert') {
            return Promise.resolve({ data: [], error: faux.refusInsertion ? { message: faux.refusInsertion } : null, count: 0 }).then(suite)
          }
          if (operation === 'delete') {
            const erreur = faux.refusSuppression ? { message: faux.refusSuppression } : null
            if (!erreur) {
              faux.parTable[table] = (faux.parTable[table] ?? []).filter((l) => !faux.suppressions.includes((l as { id: unknown }).id))
            }
            return Promise.resolve({ data: [], error: erreur, count: 0 }).then(suite)
          }
          if (operation === 'update' && faux.refusMaj) {
            // Refusée, la mise à jour n'applique RIEN : la relecture montre la base telle qu'elle est restée.
            return Promise.resolve({ data: [], error: { message: faux.refusMaj }, count: 0 }).then(suite)
          }
          if (operation === 'update') {
            // Le serveur applique vraiment la mise à jour, pour que la relecture qui suit la voie, et rend les lignes écrites.
            return appliquerMaj().then((rendues) => ({ data: rendues, error: null, count: rendues.length })).then(suite)
          }
          // Une relecture de la liste des pièces retenue (le geste fini, la liste pas encore revenue) : posée par un test.
          if (table === 'pieces' && faux.retenueLecturePieces) {
            const retenue = faux.retenueLecturePieces
            const toutesRetenues = filtrer(faux.parTable[table] ?? [], predicats)
            return retenue.then(() => ({ data: toutesRetenues.slice(debut, fin + 1), error: null, count: toutesRetenues.length })).then(suite)
          }
          if (faux.lecturesRefusees.has(table)) {
            return Promise.resolve({ data: null as unknown as unknown[], error: { message: 'permission denied' }, count: null as unknown as number }).then(suite)
          }
          const toutes = filtrer(faux.parTable[table] ?? [], predicats)
          const plafond = faux.muetApres[table]
          const finReelle = plafond === undefined ? debut + (fin - debut + 1) : Math.min(debut + (fin - debut + 1), plafond)
          return Promise.resolve({
            data: toutes.slice(debut, finReelle),
            error: null,
            count: toutes.length,
          }).then(suite)
        },
      })
      return chaine
    },
    // L'écart d'une pièce (e-reporting, étape e5c) : la base l'écrit, la relecture des écarts le voit.
    rpc: async (nom: string, args: Record<string, unknown>) => {
      if (nom === 'designer_exemplaire_facture' || nom === 'defaire_exemplaire_facture') {
        faux.rpcs.push({ nom, args })
        await faux.retenueRpc
        if (faux.refusRpc) return { data: null, error: { message: faux.refusRpc } }
        // Ce que font les deux fonctions de la base : la désignation s'écrit sur la pièce, et la pièce change de date.
        faux.parTable.pieces = (faux.parTable.pieces ?? []).map((l) => (
          (l as { id: unknown }).id === args.p_piece_id
            ? { ...(l as object), facture_id: nom === 'designer_exemplaire_facture' ? args.p_facture_id : null, updated_at: '2026-09-17T09:00:00Z' }
            : l
        ))
        return { data: {}, error: null }
      }
      // Retirer la déclaration d'une vente hors des factures (étape VF6b) : la colonne s'écrit sur la pièce, qui change de date.
      if (nom === 'retirer_declaration_hors_des_factures') {
        faux.rpcs.push({ nom, args })
        faux.parTable.pieces = (faux.parTable.pieces ?? []).map((l) => (
          (l as { id: unknown }).id === args.p_piece_id ? { ...(l as object), vente_hors_des_factures: false, updated_at: '2026-09-17T09:00:00Z' } : l
        ))
        return { data: {}, error: null }
      }
      if (nom === 'ecarter_piece_ereporting') {
        faux.parTable.pieces_ecartees_ereporting = [...(faux.parTable.pieces_ecartees_ereporting ?? []), {
          id: 'x-ecrit', dossier_id: args.p_dossier_id, piece_id: args.p_piece_id, motif: args.p_motif, cree_par: null,
          cree_le: '2027-10-26T10:00:00Z', retire_le: null, retire_par: null,
        }]
      }
      return Promise.resolve({ data: {}, error: null })
    },
    // La fiche d'une pièce enregistre sous l'identité de l'utilisateur, et son aperçu demande une URL
    // signée : les deux répondent sans rien faire ici.
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    storage: {
      from: () => ({
        createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'non utilisé' } }),
        // Le fichier d'une pièce que « Relire les documents » télécharge : la réponse que le test pose (une coupure), sinon rien.
        download: (chemin: string) => {
          faux.telechargements.push(chemin)
          return Promise.resolve(faux.refusTelechargement
            ? { data: null, error: { message: faux.refusTelechargement } }
            : { data: null, error: { message: 'Object not found' } })
        },
        // Le stockage rend les objets qu'il a retirés (`retirerEtVerifier` les lit) : ici, tous.
        remove: (chemins: string[]) => {
          faux.retraits.push(chemins)
          return Promise.resolve({ data: chemins.map((name) => ({ name })), error: null })
        },
      }),
    },
  },
  }
})

// `PiecesTab` lit `monCabinetId` du contexte d'authentification, pour la règle tiers → catégorie
// partagée par le cabinet. Monter un AuthProvider complet ferait dépendre ce test d'une session
// Supabase ; la doublure dit exactement ce dont l'écran a besoin, et rien de plus.
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: 'cabinet-de-test' }) }))
// LA CAISSE DU DOSSIER (ligne 26.6, étape C9b) : le drapeau de la migration `paiement_par_la_caisse`, joué par un accesseur —
// BAISSÉ par défaut, l'état d'aujourd'hui, que tous les cas d'avant jouent —, et la lecture de l'onglet Caisse doublée (elle est
// éprouvée à part, lib/caisseDuDossierLecture.test.ts) : ce qu'elle rend, et qui la demande.
const caisseFaux = vi.hoisted(() => ({
  leve: false,
  demandes: [] as [string, boolean][],
  reponse: null as null | ((dossierId: string) => unknown),
}))
vi.mock('../../lib/paiementParLaCaisse', async (original) => {
  const module = await original<typeof import('../../lib/paiementParLaCaisse')>()
  return { ...module, get PAIEMENT_PAR_LA_CAISSE_EXPORTE() { return caisseFaux.leve } }
})
vi.mock('../../lib/caisseDuDossierLecture', () => ({
  lireLaCaisseDuDossier: async (dossierId: string, ventes: boolean) => {
    caisseFaux.demandes.push([dossierId, ventes])
    return caisseFaux.reponse ? caisseFaux.reponse(dossierId) : { dossierId, etat: 'absente' }
  },
}))
vi.mock('../../lib/doublonsTexte', () => ({ chargerDoublonsDeTexte: async () => [] }))
// La fenêtre de la plateforme du client a ses propres tests : ici, seulement ce que l'onglet lui passe.
// Le double de la fenêtre montre ce qu'elle REÇOIT et rend la main comme elle : « Importer » signale à l'onglet qu'une
// pièce est entrée (`onImported`), qui doit alors relire sa liste.
vi.mock('./PlateformeClientModal', () => ({
  default: (p: { dossierId: string; dossierSiret: string | null; onImported: () => void }) => (
    <div>
      <p>Fenêtre de la plateforme — dossier {p.dossierId}, SIRET {p.dossierSiret ?? 'aucun'}</p>
      <button type="button" onClick={p.onImported}>Importer (double)</button>
    </div>
  ),
}))
// La fenêtre de l'adresse de réception (étape A6b1) a ses propres tests : ici, seulement ce que l'onglet lui passe — l'espace du
// cabinet et le dossier — et de quoi la refermer.
vi.mock('./AdresseReceptionModal', () => ({
  default: (p: { espace: string; dossierId: string; onClose: () => void }) => (
    <div>
      <p>Fenêtre de l’adresse — espace {p.espace}, dossier {p.dossierId}</p>
      <button type="button" onClick={p.onClose}>Fermer (double)</button>
    </div>
  ),
}))
// La forme exacte de `PresenceTexteOcr` compte — `{ avecTexte: Set, erreur: string | null }` : le
// premier est lu en `.has()` à chaque ligne, le second décide de l'affichage du bouton de
// relecture (une lecture refusée retirez le bouton, parce que sa présence coûte des appels Textract
// facturés). Une doublure qui invente ses champs fait planter l'écran avant le premier test.
vi.mock('../../lib/texteOcr', () => ({
  piecesAvecTexteOcr: async () => ({ avecTexte: faux.avecTexte, erreur: faux.erreurPresence }),
  texteOcrDeLaPiece: async () => faux.lectureTexte,
  // La fiche « hors de France » d'une pièce d'achat relit son texte, et le passe par ce filtre (aucun texte ici).
  texteOcrExploitable: (texte: string | null | undefined) => texte?.trim() || null,
}))

// Typé `Piece` SANS `as` : le compilateur vérifie alors chaque champ contre la table, à chaque
// build et exhaustivement. C'est le remède déjà appliqué à ChecklistTab et BanqueTab après un
// `devise: null` qui faisait compter CHAQUE pièce comme « devise non convertie » — un jeu d'essai
// infidèle ne fait pas qu'affaiblir un test, il lui fait prouver autre chose.
function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'dossier-de-test', nom_fichier: 'justificatif.pdf', statut: 'a_valider',
    type_piece: 'achat', date_piece: '2026-03-10', montant_ht: null, montant_tva: null,
    montant_ttc: 120, tiers: 'FOURNISSEUR', categorie_id: null, confiance: 'haute',
    devise: 'EUR', montant_devise: null, taux_change: null, sous_dossier_id: null,
    storage_path: 'dossier-de-test/justificatif.pdf', storage_hash: null,
    // CINQ colonnes que ce jeu d'essai omettait, et que le typage a sorties une par une dès les
    // premières compilations : `uploaded_by`, `source` (`'cabinet'` n'existe pas — c'est déjà
    // l'infidélité qu'un autre écran portait), `conversion_source`, `notes` et
    // `superpdp_invoice_id`. Aucune n'était visible en relisant.
    uploaded_by: null, source: 'upload', conversion_source: null,
    superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, updated_at: '2026-09-16T09:00:00Z',
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-09-16T09:00:00Z', ...o,
  }
}

function poser(pieces: unknown[], commentaires: PieceCommentaire[] = []) {
  faux.muetApres = {}
  faux.suppressions = []
  faux.refusSuppression = null
  faux.coupureApresSuppression = false
  faux.codeRefusSuppression = null
  faux.majPieces = []
  faux.retenueMaj = null
  faux.avecTexte = new Set()
  faux.erreurPresence = null
  faux.lectureTexte = { texte: null, erreur: null }
  faux.retraits = []
  faux.sansEffet = new Set()
  faux.refusMaj = null
  faux.refusInsertion = null
  faux.insertions = []
  faux.rpcs = []
  faux.refusRpc = null
  faux.retenueRpc = null
  faux.refusRelecturePiece = null
  faux.relecturesDeLaPiece = 0
  faux.relecturesRefusees = 0
  faux.lecturesRefusees = new Set()
  faux.telechargements = []
  faux.refusTelechargement = null
  faux.retenueLecturePieces = null
  faux.parTable = {
    pieces, categories: [], sous_dossiers: [], tiers_categories: [],
    tiers_categories_cabinet: [], piece_commentaires: commentaires, lignes_bancaires: [],
  }
}

// Dans la coque du panneau de droite : la fiche d'une pièce s'y ouvre, et `usePanneauDroit` lève hors
// d'elle plutôt que d'offrir des lignes qui ne feraient rien.
function monter(annee: number | 'toutes', ventesParLesFactures = false) {
  return render(
    <FournisseurPanneauDroit>
      <AnneeProvider defaut={annee}>
        <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" ventesParLesFactures={ventesParLesFactures} />
      </AnneeProvider>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

describe('PiecesTab — les badges des données démontrées fausses', () => {
  it('marque la ligne d’une pièce datée après son dépôt', async () => {
    // Le cas réel, reconstruit : datée de 2028, déposée en 2026.
    poser([piece({ id: 'futur', date_piece: '2028-09-27' })])
    monter('toutes')

    expect(await screen.findByText('Date impossible')).toBeDefined()
  })

  it('marque la ligne d’une pièce en devise sans taux de change', async () => {
    poser([piece({ id: 'devise', devise: 'USD', montant_devise: 140, taux_change: null })])
    monter('toutes')

    expect(await screen.findByText('Devise non convertie')).toBeDefined()
  })

  // Le montant du document, à la française (parcours du banc, 01/12/2026) : la ligne disait « 108.00 USD », le point anglais.
  it('dit le montant lu en devise avec la virgule décimale, jamais le point', async () => {
    poser([piece({ id: 'devise', devise: 'USD', montant_devise: 108, montant_ttc: 100, taux_change: 1.08, conversion_source: 'bce' })])
    monter('toutes')

    expect(await screen.findByText(/^108,00\s?USD — provisoire$/)).toBeDefined()
    expect(screen.queryByText(/108\.00/)).toBeNull()
  })

  it('ne marque rien sur une pièce datée avant son dépôt et libellée en euros', async () => {
    poser([piece({ id: 'saine' })])
    monter('toutes')

    // Ancré sur le tiers, qui est présent : vérifier une ABSENCE sur un écran encore en chargement
    // rendrait ce test vert pour une raison fausse.
    await screen.findByText('FOURNISSEUR')
    expect(screen.queryByText('Date impossible')).toBeNull()
    expect(screen.queryByText('Devise non convertie')).toBeNull()
  })
})

describe('PiecesTab — une précision manquante ne doit pas ressembler à un client silencieux', () => {
  const commentaire = (i: number): PieceCommentaire => ({
    id: `c${i}`, dossier_id: 'dossier-de-test', piece_id: 'p1', document_id: null,
    auteur_id: 'u1', origine: 'client', texte: `précision ${i}`,
    created_at: '2026-09-16T10:00:00Z',
  })

  it('DIT que le fil des précisions est tronqué', async () => {
    // `chargerCommentaires` portait depuis toujours la mise en garde — « la précision du client
    // disparaît sur les pièces les plus récentes, précisément celles qu'on arbitre » — au-dessus
    // d'un code qui jetait le drapeau permettant de la voir. Une liste plus courte est
    // indiscernable d'un client qui n'a rien écrit, et c'est l'appel téléphonique que ces
    // précisions existent pour éviter.
    poser([piece()], [commentaire(1), commentaire(2), commentaire(3), commentaire(4)])
    faux.muetApres = { piece_commentaires: 2 }
    monter('toutes')

    expect(await screen.findByText(/Les précisions déposées par le client/)).toBeDefined()
  })

  it('ne dit rien quand le fil a été lu en entier', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « le bandeau apparaît » serait satisfait par un bandeau
    // permanent, qu'on cesserait de lire — et il emporterait ses voisins dans son discrédit.
    poser([piece()], [commentaire(1), commentaire(2)])
    monter('toutes')

    // Ancré sur le tiers, qui est présent : vérifier une ABSENCE sur un écran encore en chargement
    // rendrait ce test vert pour une raison fausse.
    await screen.findByText('FOURNISSEUR')
    expect(screen.queryAllByText(/Les précisions déposées par le client/)).toHaveLength(0)
  })

  it('n’annonce pas les précisions tronquées quand ce sont les PIÈCES qui le sont', async () => {
    // Deux bandeaux, deux conséquences : les fondre en un seul afficherait, sur l'un des deux cas,
    // une phrase qui n'est pas la sienne.
    poser([piece({ id: 'p1' }), piece({ id: 'p2' }), piece({ id: 'p3' })], [commentaire(1)])
    faux.muetApres = { pieces: 1 }
    monter('toutes')

    expect(await screen.findByText(/Les pièces du dossier/)).toBeDefined()
    expect(screen.queryAllByText(/Les précisions déposées par le client/)).toHaveLength(0)
  })
})

// SUPPRIMER UNE SÉLECTION DISAIT LE CONTRAIRE DE CE QU'ELLE FAIT. Le message annonçait que les
// pièces « liées à un rapprochement bancaire ou à un pack déjà généré » n'avaient pas pu être
// supprimées, et envoyait « retirer d'abord ce lien ». Mesuré le 23/09/2026 : les CINQ clés
// étrangères entrantes de `pieces` sont en SET NULL ou CASCADE, aucune en NO ACTION — une
// suppression de pièce ne peut donc JAMAIS lever 23503 —, et `packs` n'a plus aucune clé entrante,
// `pack_pieces` ayant été supprimée. La vraie conséquence, elle, n'était nommée nulle part : le
// mouvement rapproché sur cette pièce garde `statut = 'rapprochee'` et ne désigne plus rien.
describe('PiecesTab — supprimer une sélection dit ce que ça défait', () => {
  async function selectionner() {
    monter(2026)
    const cases = await screen.findAllByRole('checkbox')
    // La première case est « tout sélectionner » (en-tête) ; celle de la ligne vient après.
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    return screen.findByRole('button', { name: /Supprimer la sélection/ })
  }

  it('nomme le rapprochement bancaire défait dans la confirmation', async () => {
    poser([piece({ id: 'p1' })])
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })

    const bouton = await selectionner()
    await act(async () => { bouton.click() })

    expect(message).toContain(AVERTISSEMENT_PAIEMENT_DEFAIT)
    expect(faux.suppressions).toHaveLength(0)
    expect(message).not.toMatch(/pack déjà généré/)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la confirmation nomme ce qu'on perd » serait satisfait par un
  // bouton qui ne supprime JAMAIS.
  it('supprime bien quand on confirme', async () => {
    poser([piece({ id: 'p1' })])
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    const bouton = await selectionner()
    await act(async () => { bouton.click() })

    expect(faux.suppressions).toEqual(['p1'])
  })

  it("rend la RAISON d'un échec au lieu d'en inventer une", async () => {
    poser([piece({ id: 'p1' })])
    faux.refusSuppression = 'new row violates row-level security policy'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })

    const bouton = await selectionner()
    await act(async () => { bouton.click() })

    expect(alerte).toContain('new row violates row-level security policy')
    // La cause inventée d'avant : un lien qui ne bloque rien, et une table qui n'existe plus.
    expect(alerte).not.toMatch(/pack déjà généré/)
  })

  // LE JUSTIFICATIF D'UNE NOTE DE FRAIS (B7, la garde `garder_piece_d_une_note_de_frais`, 23514) : la base le refuse tant qu'une
  // note le cite ; l'écran l'écarte et le nomme AVANT le clic, sous la phrase de la base, comme les autres gardes de suppression.
  const PHRASE_DE_LA_GARDE = readFileSync('supabase/schema/20261203160830_notes_de_frais.sql', 'utf8')
    .match(/'(Cette pièce est le justificatif d''une note de frais[^']*(?:''[^']*)*)'/)?.[1].replace(/''/g, '\'') ?? '(absente)'
  // Une note telle que la section des notes de frais la lit aussi (elle se rend sous l'onglet) : ses colonnes d'ordre et d'état.
  const note = (id: string, pieceId: string | null) => ({
    id, dossier_id: 'dossier-de-test', piece_id: pieceId, etat: 'soumise', date_depense: '2026-03-10', cree_le: '2026-03-10T09:00:00Z',
  })
  async function toutSelectionner() {
    monter(2026)
    const tout = await screen.findByRole('button', { name: 'Tout sélectionner' })
    await act(async () => { tout.click() })
    return screen.findByRole('button', { name: /Supprimer la sélection/ })
  }

  it('écarte et nomme avant le clic la pièce justificatif d’une note de frais', async () => {
    poser([piece({ id: 'p1', nom_fichier: 'ticket-taxi.pdf' }), piece({ id: 'p2', nom_fichier: 'autre.pdf', montant_ttc: 45 })])
    faux.parTable.notes_de_frais = [note('n1', 'p1'), note('n2', null)]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    const bouton = await toutSelectionner()
    await act(async () => { bouton.click() })
    expect(message).toMatch(/^Supprimer définitivement 1 pièce \?/)
    expect(message).toContain(`• ticket-taxi.pdf — ${PHRASE_DE_LA_GARDE.replace(/'/g, '’')}`)
    expect(PHRASE_DE_LA_GARDE).toMatch(/^Cette pièce est le justificatif d’|^Cette pièce est le justificatif d'/)
    expect(faux.suppressions).toEqual(['p2'])
  })

  it('seule sélectionnée, elle ne part pas : la phrase de la base, sans confirmation', async () => {
    poser([piece({ id: 'p1', nom_fichier: 'ticket-taxi.pdf' })])
    faux.parTable.notes_de_frais = [note('n1', 'p1')]
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    const bouton = await toutSelectionner()
    await act(async () => { bouton.click() })
    expect(confirmer).not.toHaveBeenCalled()
    expect(alerte).toBe(PHRASE_DE_LA_GARDE.replace(/'/g, '’'))
    expect(faux.suppressions).toEqual([])
  })

  it('les notes de frais lues en partie : la suppression part, et la confirmation dit ce qu’on ne sait pas', async () => {
    poser([piece({ id: 'p1', nom_fichier: 'ticket-taxi.pdf' })])
    faux.parTable.notes_de_frais = [note('n1', 'p1')]
    faux.muetApres.notes_de_frais = 0
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    const bouton = await toutSelectionner()
    await act(async () => { bouton.click() })
    expect(message).toMatch(/notes de frais du dossier n’ont pas pu être lues en entier/)
    expect(faux.suppressions).toEqual(['p1'])
  })
})

// LA FICHE D'UNE PIÈCE DANS LE PANNEAU DE DROITE (étape 2 de l'interface d'ordinateur). La liste
// reste visible et CLIQUABLE à côté — c'est le gain, et c'est aussi ce que la fenêtre modale d'avant
// interdisait : une autre ligne, « suivante » ou la croix peuvent maintenant chasser une saisie. Ce
// qui la ferait mentir : une fiche qui n'est pas celle de la ligne cliquée, un parcours qui sort de la
// liste affichée, une saisie qui part sans un mot, une validation qui n'enchaîne pas — ou qui
// enchaîne depuis une pièce que l'opérateur a déjà quittée.
// UNE FACTURE REÇUE DE LA PLATEFORME DU CLIENT (ligne 28.5) : la fenêtre qui les reçoit, ce que la ligne en dit, et ce
// qu'une suppression emporte — l'original ET sa version lisible.
describe('PiecesTab — les factures reçues de la plateforme du client', () => {
  const recue = (o: Partial<Piece> = {}) => piece({
    id: 'p-recue', source: 'plateforme', storage_path: 'dossier-de-test/fa.xml', nom_fichier: 'fa.xml',
    lisible_path: 'dossier-de-test/fa-lisible.pdf', flux_hote: 'pa.exemple.fr', flux_id: 'flux-1', tiers: 'FOURNISSEUR RECU', ...o,
  })

  it('« Plateforme du client » ouvre la fenêtre, avec le SIRET du dossier', async () => {
    poser([piece()])
    render(
      <FournisseurPanneauDroit>
        <AnneeProvider defaut="toutes">
          <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" dossierSiret="12345678200010" ventesParLesFactures={false} />
        </AnneeProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>,
    )
    await screen.findByText('FOURNISSEUR')
    expect(screen.queryByText(/Fenêtre de la plateforme/)).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Plateforme du client' }).click() })
    expect(screen.getByText('Fenêtre de la plateforme — dossier dossier-de-test, SIRET 12345678200010')).toBeTruthy()
  })

  // « Adresse de réception » (étape A6b1) : le bouton du cabinet, à côté de « Facture électronique » et de « Plateforme du client ».
  it('« Adresse de réception » ouvre la fenêtre du cabinet pour ce dossier, et se referme', async () => {
    poser([piece()])
    monter('toutes')
    await screen.findByText('FOURNISSEUR')
    expect(screen.queryByText(/Fenêtre de l’adresse/)).toBeNull()
    const ordre = screen.getAllByRole('button').map((b) => b.textContent)
    expect(ordre.indexOf('Adresse de réception')).toBe(ordre.indexOf('Plateforme du client') + 1)
    await act(async () => { screen.getByRole('button', { name: 'Adresse de réception' }).click() })
    expect(screen.getByText('Fenêtre de l’adresse — espace cabinet, dossier dossier-de-test')).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Fermer (double)' }).click() })
    expect(screen.queryByText(/Fenêtre de l’adresse/)).toBeNull()
  })

  // LE CABINET AU SOCLE SEUL (NEUF, 02/12/2026) : la plateforme agréée, la plateforme du client et l'adresse de réception sont le
  // module « Facture électronique » (conception 56, § 1.3, E) ; Justificatifs les offrait toujours, et leurs Edge Functions refusent
  // en 403 un module fermé (OPT5). Sans le module, ni les trois boutons ni leurs fenêtres ; avec lui seul ouvert, les trois.
  it('sans le module « Facture électronique », ni « Facture électronique », ni « Plateforme du client », ni « Adresse de réception »', async () => {
    poser([piece()])
    const montrer = (ouverts: typeof TOUS_LES_MODULES) => render(
      <ModulesFournis etat={{ etat: 'lus', ouverts }}>
        <FournisseurPanneauDroit>
          <AnneeProvider defaut="toutes">
            <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" dossierSiret="12345678200010" ventesParLesFactures={false} />
          </AnneeProvider>
          <EmplacementPanneauDroit />
        </FournisseurPanneauDroit>
      </ModulesFournis>,
    )
    const boutons = () => screen.getAllByRole('button').map((b) => b.textContent ?? '')
      .filter((t) => /Facture électronique|Plateforme du client|Adresse de réception/.test(t))
    const premier = montrer([])
    await screen.findByText('FOURNISSEUR')
    expect(boutons()).toEqual([])
    premier.unmount()
    montrer(['facture_electronique'])
    await screen.findByText('FOURNISSEUR')
    expect(boutons()).toEqual(['🔌 Facture électronique', 'Plateforme du client', 'Adresse de réception'])
  })

  it('une facture importée par la fenêtre paraît dans la liste : l’onglet la relit', async () => {
    poser([piece()])
    monter('toutes')
    await screen.findByText('FOURNISSEUR')
    await act(async () => { screen.getByRole('button', { name: 'Plateforme du client' }).click() })
    // L'import vient d'écrire la pièce en base ; la fenêtre le signale.
    faux.parTable.pieces = [...faux.parTable.pieces, recue()]
    await act(async () => { screen.getByRole('button', { name: 'Importer (double)' }).click() })
    expect(await screen.findByText('FOURNISSEUR RECU')).toBeTruthy()
  })

  it('une facture reçue le dit sur sa ligne ; une pièce déposée, non', async () => {
    poser([recue(), piece({ id: 'p-deposee', tiers: 'FOURNISSEUR DEPOSE' })])
    monter('toutes')
    await screen.findByText('FOURNISSEUR DEPOSE')
    expect(screen.getAllByText('facture électronique')).toHaveLength(1)
    const ligne = screen.getByText('FOURNISSEUR RECU').closest('tr')!
    expect(within(ligne).getByText('facture électronique')).toBeTruthy()
  })

  it('supprimée en lot, elle emporte ses deux fichiers ; une pièce déposée, son seul fichier', async () => {
    poser([recue(), piece({ id: 'p-deposee', tiers: 'FOURNISSEUR DEPOSE' })])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter('toutes')
    await screen.findByText('FOURNISSEUR DEPOSE')
    const cases = screen.getAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
    expect([...faux.suppressions].sort()).toEqual(['p-deposee', 'p-recue'])
    expect(faux.retraits).toEqual(expect.arrayContaining([
      ['dossier-de-test/fa.xml', 'dossier-de-test/fa-lisible.pdf'],
      ['dossier-de-test/justificatif.pdf'],
    ]))
    expect(faux.retraits).toHaveLength(2)
  })
})

describe('PiecesTab — la fiche d’une pièce dans le panneau de droite', () => {
  const trois = () => [
    piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2026-03-01' }),
    piece({ id: 'p2', tiers: 'BETA', date_piece: '2026-03-02', statut: 'validee' }),
    piece({ id: 'p3', tiers: 'GAMMA', date_piece: '2026-03-03' }),
  ]
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  const titreFiche = () => within(volet()).queryByRole('heading', { level: 2 })?.textContent ?? null
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const ttc = () => within(volet()).getByLabelText('Montant TTC') as HTMLInputElement

  it('ouvre la fiche de la ligne cliquée, avec sa place dans la liste affichée', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('BETA')

    expect(titreFiche()).toBe('Justificatif 2 sur 3')
    expect(within(volet()).getByText('BETA')).toBeTruthy()
    expect(screen.getByText('BETA', { selector: 'td' }).closest('tr')!.className).toContain('ligne-ouverte')
  })

  // LA LIGNE MÉMOÏSÉE (CHARGE2-Q1, 30/11/2026) : une ligne ne se refait que si ce qu'elle montre change. Ces trois cas gardent
  // qu'elle change quand il le faut — la fiche passée à une autre pièce, une case cochée puis décochée, la pièce relue après un geste.
  it('la ligne marquée suit la fiche, d’une pièce à l’autre', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('BETA')
    const ligne = (tiers: string) => screen.getByText(tiers, { selector: 'td' }).closest('tr')!
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
    expect(ligne('GAMMA').className).toContain('ligne-ouverte')
    expect(ligne('BETA').className).not.toContain('ligne-ouverte')
    expect(document.querySelectorAll('tr.ligne-ouverte')).toHaveLength(1)
  })

  it('une case cochée se coche, puis se décoche', async () => {
    poser(trois())
    monter('toutes')
    const caseDe = async (tiers: string) =>
      (await screen.findByText(tiers, { selector: 'td' })).closest('tr')!.querySelector('input[type="checkbox"]') as HTMLInputElement
    // Cherchée HORS de l'`act` : elle paraît après le chargement.
    const alpha = await caseDe('ALPHA')
    await act(async () => { fireEvent.click(alpha) })
    expect((await caseDe('ALPHA')).checked).toBe(true)
    expect((await caseDe('GAMMA')).checked).toBe(false)
    const encore = await caseDe('ALPHA')
    await act(async () => { fireEvent.click(encore) })
    expect((await caseDe('ALPHA')).checked).toBe(false)
  })

  // Les gestes de la ligne sont ceux du DERNIER rendu : « texte lu » se replie au second clic (une copie du premier rendu le
  // rouvrirait sans fin, l'état lu au premier rendu disant toujours « replié »).
  it('« texte lu » se déplie, puis se replie', async () => {
    poser(trois())
    faux.avecTexte = new Set(['p1'])
    monter('toutes')
    const deplier = await screen.findByRole('button', { name: '▸ texte lu' })
    await act(async () => { fireEvent.click(deplier) })
    expect(screen.getByText('Texte lu sur le document')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '▾ texte lu' })) })
    expect(screen.queryByText('Texte lu sur le document')).toBeNull()
    expect(screen.getByRole('button', { name: '▸ texte lu' })).toBeTruthy()
  })

  it('le texte lu dont la lecture échoue le dit, sans rester en chargement (purges#1)', async () => {
    poser(trois())
    faux.avecTexte = new Set(['p1'])
    faux.lectureTexte = { texte: null, erreur: 'Accès refusé.' }
    monter('toutes')
    const deplier = await screen.findByRole('button', { name: '▸ texte lu' })
    await act(async () => { fireEvent.click(deplier) })
    await waitFor(() => expect(screen.getByText(/Le texte lu n’a pas pu être relu : Accès refusé\./)).toBeTruthy())
    expect(screen.queryByText('Chargement…')).toBeNull()
  })

  it('le texte lu absent de la base le dit, sans rester en chargement (purges#1)', async () => {
    poser(trois())
    faux.avecTexte = new Set(['p1'])
    faux.lectureTexte = { texte: null, erreur: null }
    monter('toutes')
    const deplier = await screen.findByRole('button', { name: '▸ texte lu' })
    await act(async () => { fireEvent.click(deplier) })
    await waitFor(() => expect(screen.getByText('Aucun texte lu n’est gardé pour cette pièce.')).toBeTruthy())
    expect(screen.queryByText('Chargement…')).toBeNull()
  })

  it('une pièce validée dans sa fiche le dit sur sa ligne', async () => {
    poser(trois())
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    const statut = () => screen.getByText('ALPHA', { selector: 'td' }).closest('tr')!.querySelector('td[data-libelle="Statut"]')!.textContent
    expect(statut()).toContain('À valider')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Valider' })) })
    await waitFor(() => expect(statut()).toContain('Validée'))
  })

  it('« précédent » et « suivant » parcourent la liste affichée, et s’arrêtent à ses bouts', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('BETA')

    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
    expect(titreFiche()).toBe('Justificatif 3 sur 3')
    expect(within(volet()).getByRole('button', { name: 'Justificatif suivant' })).toHaveProperty('disabled', true)

    const precedent = () => within(volet()).getByRole('button', { name: 'Justificatif précédent' })
    await act(async () => { fireEvent.click(precedent()) })
    await act(async () => { fireEvent.click(precedent()) })
    expect(titreFiche()).toBe('Justificatif 1 sur 3')
    expect(precedent()).toHaveProperty('disabled', true)
  })

  it('une saisie non enregistrée ne part pas sans un mot — et la suivante repart de SES valeurs', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.change(ttc(), { target: { value: '99.99' } }) })

    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
      expect(confirmation).toHaveBeenCalledTimes(1)
      expect(titreFiche()).toBe('Justificatif 1 sur 3')
      expect(ttc().value).toBe('99.99')

      // Une autre LIGNE passe par la même garde que « suivant ».
      await ouvrir('GAMMA')
      expect(confirmation).toHaveBeenCalledTimes(2)
      expect(titreFiche()).toBe('Justificatif 1 sur 3')

      confirmation.mockReturnValue(true)
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
      expect(titreFiche()).toBe('Justificatif 2 sur 3')
      expect(ttc().value).toBe('120,00')
    } finally {
      confirmation.mockRestore()
    }
  })

  it('sans saisie, on passe d’une pièce à l’autre sans qu’on demande rien', async () => {
    // Garde SYMÉTRIQUE : sans elle, « la saisie ne part pas sans un mot » serait satisfait par une
    // fiche qui demande à chaque pas — une question posée à tort finit par ne plus être lue.
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    const confirmation = vi.spyOn(window, 'confirm')
    try {
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
      expect(titreFiche()).toBe('Justificatif 2 sur 3')
      expect(confirmation).not.toHaveBeenCalled()
    } finally {
      confirmation.mockRestore()
    }
  })

  it('« Valider » enchaîne sur la prochaine pièce À VALIDER de la liste', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Valider' })) })

    expect(faux.majPieces.map((m) => [m.id, m.valeur.statut])).toEqual([['p1', 'validee']])
    // BETA est déjà validée : l'enchaînement la saute.
    expect(await within(volet()).findByText('GAMMA')).toBeTruthy()
  })

  it('plus aucune pièce à valider : la fiche se ferme', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA' }), piece({ id: 'p2', tiers: 'BETA', statut: 'validee' })])
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Valider' })) })

    expect(faux.majPieces).toHaveLength(1)
    expect(volet().childElementCount).toBe(0)
  })

  it('un brouillon enregistré ferme la fiche sans demander d’abandonner ce qui vient d’être enregistré', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.change(ttc(), { target: { value: '99.99' } }) })
    const confirmation = vi.spyOn(window, 'confirm')
    try {
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Enregistrer sans valider' })) })
      expect(faux.majPieces).toHaveLength(1)
      expect(confirmation).not.toHaveBeenCalled()
      expect(volet().childElementCount).toBe(0)
    } finally {
      confirmation.mockRestore()
    }
  })

  it('la croix passe par la même garde : une saisie non enregistrée n’est pas fermée sans un mot', async () => {
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.change(ttc(), { target: { value: '99.99' } }) })
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Fermer le panneau' })) })
      expect(confirmation).toHaveBeenCalledTimes(1)
      expect(titreFiche()).toBe('Justificatif 1 sur 3')
    } finally {
      confirmation.mockRestore()
    }
  })

  it('pendant un enregistrement, « précédent » et « suivant » sont grisés', async () => {
    // La fiche changerait de pièce sous une réponse encore attendue, et l'enchaînement qui suit une
    // validation partirait de la mauvaise.
    poser(trois())
    let relacher: () => void = () => {}
    faux.retenueMaj = new Promise<void>((resolve) => { relacher = resolve })
    monter('toutes')
    await ouvrir('BETA')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Valider' })) })

    expect(within(volet()).getByRole('button', { name: 'Justificatif suivant' })).toHaveProperty('disabled', true)
    expect(within(volet()).getByRole('button', { name: 'Justificatif précédent' })).toHaveProperty('disabled', true)
    await act(async () => { relacher() })
  })

  // LA LISTE RELUE TRANCHE AUSSI POUR LA FICHE (12/12/2026) : la relecture de l'onglet lui rend les pièces relues ; la pièce absente
  // d'une liste entière est supprimée, son fichier retiré, et l'alerte le dit — la fiche, partie avec sa pièce, ne le pourrait plus.
  it('la fiche coupée pendant « Supprimer » : la liste relue en entier sans la pièce retire son fichier, et le dit', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2026-03-01', storage_path: 'dossier-de-test/alpha.pdf' }),
      piece({ id: 'p2', tiers: 'BETA', date_piece: '2026-03-02', storage_path: 'dossier-de-test/beta.pdf' })])
    faux.coupureApresSuppression = true
    const dites: string[] = []
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { dites.push(String(m ?? '')) })
    monter('toutes')
    await ouvrir('ALPHA')
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      await act(async () => { within(volet()).getByRole('button', { name: 'Supprimer' }).click() })
      expect(faux.suppressions).toEqual(['p1'])
      expect(faux.retraits).toEqual([['dossier-de-test/alpha.pdf']])
      expect(dites).toHaveLength(1)
      expect(dites[0]).toMatch(/ne montre plus la pièce : elle est supprimée\. Son fichier est retiré du stockage\.$/)
      expect(volet().childElementCount).toBe(0)
    } finally {
      confirmation.mockRestore()
    }
  })

  it('une pièce supprimée depuis la liste emporte sa fiche', async () => {
    // Possible maintenant que la liste reste cliquable à côté de la fiche — et une fiche restée
    // ouverte sur une pièce disparue enregistrerait dans le vide : une mise à jour qui ne touche
    // aucune ligne ne lève rien.
    poser(trois())
    monter('toutes')
    await ouvrir('ALPHA')
    const caseAlpha = within(screen.getByText('ALPHA', { selector: 'td' }).closest('tr')!).getByRole('checkbox')
    await act(async () => { fireEvent.click(caseAlpha) })
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })
      expect(faux.suppressions).toEqual(['p1'])
      expect(volet().childElementCount).toBe(0)
    } finally {
      confirmation.mockRestore()
    }
  })

  it('une validation qui répond après qu’on a ouvert une autre pièce ne déplace pas la fiche', async () => {
    poser(trois())
    let relacher: () => void = () => {}
    faux.retenueMaj = new Promise<void>((resolve) => { relacher = resolve })
    monter('toutes')
    await ouvrir('ALPHA')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Valider' })) })

    // Pendant l'enregistrement, l'opérateur ouvre une autre ligne : la liste reste cliquable.
    await ouvrir('BETA')
    expect(titreFiche()).toBe('Justificatif 2 sur 3')

    await act(async () => { relacher() })
    expect(titreFiche()).toBe('Justificatif 2 sur 3')
    expect(within(volet()).getByText('BETA')).toBeTruthy()
  })
})

// « PROPOSER UNE CATÉGORIE » n'a de sens que sur une pièce dont le texte a été lu : c'est lui que le
// modèle cite. L'écran le SAIT par la liste des textes présents, et c'est ce câblage-là qu'aucun test
// de la fiche ne peut voir — la fiche reçoit un booléen, elle ne sait pas d'où il vient.
describe('PiecesTab — la fiche n’offre la proposition de catégorie que si elle a quelque chose à citer', () => {
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  const proposer = () => within(volet()).queryByRole('button', { name: /Proposer une catégorie/ })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }

  it('l’offre sur une pièce dont le texte est lu', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA' })])
    faux.avecTexte = new Set(['p1'])
    monter('toutes')
    await ouvrir('ALPHA')
    expect(proposer()).toBeTruthy()
  })

  it('ne l’offre pas sur une pièce qui n’en a pas — le bouton n’aurait rien à citer', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA' })])
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByLabelText('Montant TTC')).toBeTruthy()
    expect(proposer()).toBeNull()
  })

  it('l’offre dans le doute, quand la liste des textes n’a pas pu être lue', async () => {
    // Refuser ici coûterait une fonctionnalité sur une panne de lecture ; laisser le bouton ne coûte
    // rien de plus — la fonction refuse une pièce sans texte AVANT d'appeler le modèle.
    poser([piece({ id: 'p1', tiers: 'ALPHA' })])
    faux.erreurPresence = 'lecture refusée'
    monter('toutes')
    await ouvrir('ALPHA')
    expect(proposer()).toBeTruthy()
  })
})

// UNE PIÈCE PAYÉE PAR LA PART D'UN VIREMENT GROUPÉ (ligne 26). Le virement ne porte aucune pièce : elles sont
// dans ses parts. Lu comme avant — les seuls mouvements qui portent une pièce —, l'écran dirait « Non
// rapprochée » d'une facture payée, et l'opérateur irait chercher un paiement qui existe.
describe('PiecesTab — une pièce réglée par un virement groupé', () => {
  const ligneDe = async (tiers: string) => {
    const cellules = await screen.findAllByText(tiers)
    const ligne = cellules.map((c) => c.closest('tr')).find((tr) => tr !== null)
    if (!ligne) throw new Error(`Aucune ligne ne porte « ${tiers} »`)
    return ligne
  }

  it('est dite « Rapprochée » comme une autre, et celle que rien ne paie reste « Non rapprochée »', async () => {
    poser([piece({ id: 'p-groupe', statut: 'validee', tiers: 'ALPHA' }), piece({ id: 'p-libre', statut: 'validee', tiers: 'BETA' })])
    faux.parTable.lignes_bancaires = [{ id: 'vir', piece_id: null, date: '2026-03-15', montant: -240, statut: 'rapprochee', reglement_groupe: true }]
    faux.parTable.reglements_groupes = [{ ligne_bancaire_id: 'vir', piece_id: 'p-groupe', montant: -120 }]
    monter('toutes')

    expect(within(await ligneDe('ALPHA')).getByText('Rapprochée')).toBeTruthy()
    expect(within(await ligneDe('BETA')).getByText('Non rapprochée')).toBeTruthy()
  })

  // REJET-Q1 : un prélèvement et son rejet, rapprochés de la même pièce, se soldent à zéro — elle n'est plus payée, la
  // reprise l'attend. « Rapprochée » la dirait réglée ; reprise, elle l'est de nouveau.
  it('dit « Paiement rejeté » d’une pièce dont le prélèvement et son rejet se soldent, « Rapprochée » une fois reprise', async () => {
    poser([piece({ id: 'p-prime', statut: 'validee', tiers: 'ALPHA', montant_ttc: 120 })])
    faux.parTable.lignes_bancaires = [
      { id: 'debit', piece_id: 'p-prime', date: '2026-03-10', montant: -120, statut: 'rapprochee', reglement_groupe: false },
      { id: 'rejet', piece_id: 'p-prime', date: '2026-03-14', montant: 120, statut: 'rapprochee', reglement_groupe: false },
    ]
    const { unmount } = monter('toutes')
    const ligne = await ligneDe('ALPHA')
    expect(within(ligne).getByText('Paiement rejeté')).toBeTruthy()
    expect(within(ligne).queryByText('Rapprochée')).toBeNull()
    unmount()

    faux.parTable.lignes_bancaires = [...faux.parTable.lignes_bancaires,
      { id: 'reprise', piece_id: 'p-prime', date: '2026-03-20', montant: -120, statut: 'rapprochee', reglement_groupe: false }]
    monter('toutes')
    expect(within(await ligneDe('ALPHA')).getByText('Rapprochée')).toBeTruthy()
    expect(screen.queryByText('Paiement rejeté')).toBeNull()
  })

  it('des parts lues en partie : l’écran le dit, au lieu de laisser la pièce « non rapprochée » sans un mot', async () => {
    poser([piece({ id: 'p-groupe', statut: 'validee', tiers: 'ALPHA' })])
    faux.parTable.lignes_bancaires = [{ id: 'vir', piece_id: null, date: '2026-03-15', montant: -240, statut: 'rapprochee', reglement_groupe: true }]
    faux.parTable.reglements_groupes = [{ ligne_bancaire_id: 'vir', piece_id: 'p-groupe', montant: -120 }]
    faux.muetApres = { reglements_groupes: 0 }
    monter('toutes')

    expect(await screen.findByText(/Les listes de référence du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
  })
})

// UNE PIÈCE QU'UN VIREMENT MIXTE PAIE (étape VF5h ; VF2-Q2, selon VF5-Q2) : le virement « mx », classé par ses
// encaissements, porte celui de la facture source et celui d'une facture d'avant la bascule, dont la pièce GAMMA est
// l'exemplaire désigné. Le virement ne porte aucune pièce : l'onglet tire la part de la lecture des ventes facturées
// (lib/ventesFactureesLecture.ts) pour un dossier basculé, et dit l'exemplaire « Rapprochée » comme une autre pièce payée.
describe('PiecesTab — l’exemplaire qu’un virement mixte paie', () => {
  const ligneDe = async (tiers: string) => {
    const cellules = await screen.findAllByText(tiers)
    const ligne = cellules.map((c) => c.closest('tr')).find((tr) => tr !== null)
    if (!ligne) throw new Error(`Aucune ligne ne porte « ${tiers} »`)
    return ligne
  }
  const FACTURE = {
    id: 'f1', dossier_id: 'dossier-de-test', statut: 'validee', type: 'facture', numero: 'F2026-0001', date_emission: '2026-03-01',
    tiers_nom: 'CLIENT', facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services', option_debits: false,
    date_prestation: null, acompte: false,
  }
  const encaissement = (id: string, factureId: string, montant: number) => ({
    id, dossier_id: 'dossier-de-test', facture_id: factureId, date_encaissement: '2026-03-15', montant, moyen: 'virement',
    ligne_bancaire_id: 'mx', annule_id: null, cree_le: '2026-03-15T10:00:00Z', retire_le: null,
  })
  function poserLeVirementMixte() {
    poser([
      piece({ id: 'p-avant', statut: 'validee', type_piece: 'vente', tiers: 'GAMMA', montant_ttc: 60, facture_id: 'f-avant' }),
      piece({ id: 'p-libre', statut: 'validee', type_piece: 'vente', tiers: 'DELTA', montant_ttc: 60 }),
    ])
    faux.parTable.factures_emises = [FACTURE, { ...FACTURE, id: 'f-avant', numero: 'F2025-0042', source_de_la_vente: false }]
    faux.parTable.facture_lignes = [{
      id: 'l1', facture_id: 'f1', ordre: 1, designation: 'Prestation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, remise_centimes: null,
      reprise_facture_id: null,
    }]
    faux.parTable.encaissements_factures = [encaissement('e1', 'f1', 120), encaissement('ea', 'f-avant', 60)]
    faux.parTable.encaissements_factures_taux = [
      { encaissement_id: 'e1', dossier_id: 'dossier-de-test', taux: 20, montant: 120 },
      { encaissement_id: 'ea', dossier_id: 'dossier-de-test', taux: 20, montant: 60 },
    ]
    faux.parTable.lignes_bancaires = [{
      id: 'mx', piece_id: null, date: '2026-03-15', montant: 180, statut: 'rapprochee', reglement_groupe: false, encaissements_de_factures: true,
    }]
  }

  it('est dite « Rapprochée » sur un dossier basculé, et la pièce que rien ne paie reste « Non rapprochée »', async () => {
    poserLeVirementMixte()
    monter('toutes', true)
    expect(within(await ligneDe('GAMMA')).getByText('Rapprochée')).toBeTruthy()
    expect(within(await ligneDe('DELTA')).getByText('Non rapprochée')).toBeTruthy()
  })

  it('des ventes facturées lues en partie : l’écran le dit, au lieu de laisser l’exemplaire « non rapprochée » sans un mot', async () => {
    poserLeVirementMixte()
    faux.muetApres = { encaissements_factures: 0 }
    monter('toutes', true)
    expect(await screen.findByText(/Les listes de référence du dossier n'ont pas pu être lues en entier \(les ventes facturées du dossier : les encaissements/))
      .toBeTruthy()
  })
})

// UNE PIÈCE QU'UN EXERCICE VALIDÉ A FIGÉE (lib/piecesFigeesLecture.ts) : celle qui porte une écriture validée, ou qui
// justifie un bien dont une écriture l'est. La base refuse d'en changer autre chose que les notes et le sous-dossier, et
// de la supprimer (`garder_piece_validee`). L'onglet le dit avant elle : la fiche n'offre que ce qui reste libre, une
// sélection l'écarte de la suppression, et les lots de catégorisation la laissent.
describe('PiecesTab — une pièce figée par un exercice validé', () => {
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const validee = (o: { piece_id?: string; immobilisation_id?: string; date?: string }) => ({
    id: `ev-${o.piece_id ?? o.immobilisation_id}`, statut: 'validee', date: o.date ?? '2025-12-30',
    piece_id: o.piece_id ?? null, immobilisation_id: o.immobilisation_id ?? null,
  })
  const deux = () => [
    piece({ id: 'p-figee', tiers: 'ALPHA', statut: 'validee', date_piece: '2025-12-30' }),
    piece({ id: 'p-libre', tiers: 'BETA', statut: 'validee' }),
  ]

  it('la fiche d’une pièce qui porte une écriture validée le dit, et n’offre que ce qui reste libre', async () => {
    poser(deux())
    faux.parTable.ecritures_brouillon = [validee({ piece_id: 'p-figee' })]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(/L'exercice 2025 est validé : cette pièce justifie une écriture validée/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Enregistrer' })).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()

    // Le garde symétrique : la pièce voisine, que rien ne fige, garde tous ses gestes.
    await ouvrir('BETA')
    expect(within(volet()).queryByText(/cette pièce justifie une écriture validée/)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Valider' })).toBeTruthy()
  })

  it('une pièce figée par le seul bien qu’elle justifie l’est aussi', async () => {
    poser(deux())
    faux.parTable.immobilisations = [{ id: 'bien-1', piece_id: 'p-figee' }]
    faux.parTable.ecritures_brouillon = [validee({ immobilisation_id: 'bien-1', date: '2025-12-31' })]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(/L'exercice 2025 est validé : cette pièce justifie une écriture validée/)).toBeTruthy()
  })

  it('une sélection écarte la pièce figée, et la confirmation le dit', async () => {
    poser(deux())
    faux.parTable.ecritures_brouillon = [validee({ piece_id: 'p-figee' })]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    // Les cases des deux lignes, les dernières de l'écran.
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message).toMatch(/^Supprimer définitivement 1 pièce \?/)
    expect(message).toMatch(/Une pièce de la sélection justifie une écriture validée : elle ne se supprime plus, et reste\.$/)
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('une sélection faite de la seule pièce figée ne demande rien, et dit pourquoi', async () => {
    poser([deux()[0]])
    faux.parTable.ecritures_brouillon = [validee({ piece_id: 'p-figee' })]
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(alerte).toBe('Cette pièce justifie une écriture validée : elle ne se supprime plus. Une erreur trouvée après la validation se corrige sur l’exercice suivant.')
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.suppressions).toEqual([])
  })

  const regle = (tiers: string) => ({
    id: `r-${tiers}`, dossier_id: 'dossier-de-test', tiers_normalise: tiers, categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z',
  })
  function sansCategorie(figee: boolean) {
    poser([
      piece({ id: 'p-figee', tiers: 'TRANSMEDICAL', statut: 'validee' }),
      piece({ id: 'p-libre', tiers: 'BOULANGER', statut: 'validee' }),
    ])
    faux.parTable.tiers_categories = [regle('transmedical'), regle('boulanger')]
    if (figee) faux.parTable.ecritures_brouillon = [validee({ piece_id: 'p-figee' })]
  }

  it('les lots de catégorisation laissent la pièce figée', async () => {
    sansCategorie(true)
    monter('toutes')
    expect(await screen.findByRole('button', { name: 'Appliquer les suggestions (1)' })).toBeTruthy()
    // La fenêtre de catégorisation par fournisseur ne la montre pas non plus : elle montre l'autre.
    const avant = { figee: screen.getAllByText(/TRANSMEDICAL/).length, libre: screen.getAllByText(/BOULANGER/).length }
    await act(async () => { screen.getByRole('button', { name: 'Catégoriser par fournisseur (1)' }).click() })
    expect(screen.getAllByText(/TRANSMEDICAL/)).toHaveLength(avant.figee)
    expect(screen.getAllByText(/BOULANGER/).length).toBeGreaterThan(avant.libre)
  })

  // Le garde symétrique : sans écriture validée, les deux pièces y sont.
  it('sans écriture validée, les lots comptent les deux pièces', async () => {
    sansCategorie(false)
    monter('toutes')
    expect(await screen.findByRole('button', { name: 'Appliquer les suggestions (2)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Catégoriser par fournisseur (2)' })).toBeTruthy()
  })

  // categories-dossier#3 (relecture du 01/01/2027) : les règles lues en partie, « Catégoriser par fournisseur » s'offrait et
  // son upsert remplaçait une règle que l'écran n'avait pas lue. Une lecture partielle ne commande aucune écriture.
  it('une lecture partielle des règles de fournisseurs n’offre ni « Catégoriser par fournisseur » ni « Appliquer les suggestions »', async () => {
    sansCategorie(false)
    faux.muetApres = { tiers_categories: 1 }
    monter('toutes')
    expect(await screen.findByText(/Les listes de référence du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
    const parFournisseur = screen.getByRole('button', { name: /Catégoriser par fournisseur/ }) as HTMLButtonElement
    expect(parFournisseur.disabled).toBe(true)
    expect(parFournisseur.title).toMatch(/lues en partie/)
    const suggestions = screen.getByRole('button', { name: /Appliquer les suggestions/ }) as HTMLButtonElement
    expect(suggestions.disabled).toBe(true)
    await act(async () => { parFournisseur.click() })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('une lecture partielle des pièces figées retient aussi les deux lots', async () => {
    sansCategorie(true)
    faux.parTable.immobilisations = [{ id: 'bien-1', piece_id: null }, { id: 'bien-2', piece_id: null }]
    faux.muetApres = { immobilisations: 1 }
    monter('toutes')
    expect(await screen.findByText(/Les écritures validées et les immobilisations du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Catégoriser par fournisseur/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Appliquer les suggestions/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une lecture partielle des pièces figées le dit', async () => {
    poser(deux())
    faux.parTable.immobilisations = [{ id: 'bien-1', piece_id: null }, { id: 'bien-2', piece_id: null }]
    faux.muetApres = { immobilisations: 1 }
    monter('toutes')
    expect(await screen.findByText(/Les écritures validées et les immobilisations du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.getByText(/Une pièce qu’un exercice validé a figée peut donc paraître modifiable/)).toBeTruthy()
  })
})

// UNE ÉCRITURE REFUSÉE SE DIT (09/10/2026, `ecrituresVerifiees.test.ts`). « Valider la sélection » et « Appliquer les
// suggestions » jetaient le résultat de leur mise à jour : la relecture montrait la pièce inchangée, sans un mot, sur un
// geste que l'opérateur croyait accompli. Et « Supprimer la sélection » retirait les fichiers d'une pièce sur la seule
// absence d'erreur — or PostgREST rend une suppression qui ne touche AUCUNE ligne sans erreur. Rouges sur le code d'avant.
describe('PiecesTab — une écriture refusée se dit', () => {
  function alertes() {
    const dites: string[] = []
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { dites.push(String(m ?? '')) })
    return dites
  }
  async function toutSelectionner() {
    monter('toutes')
    fireEvent.click(await screen.findByRole('button', { name: 'Tout sélectionner' }))
  }
  const deuxPieces = () => [
    piece({ id: 'p1', tiers: 'ALPHA', storage_path: 'dossier-de-test/alpha.pdf' }),
    piece({ id: 'p2', tiers: 'BETA', storage_path: 'dossier-de-test/beta.pdf' }),
  ]

  it('ne retire pas les fichiers d’une pièce que la base n’a pas supprimée, et le dit', async () => {
    poser([piece({ id: 'p1' })])
    faux.sansEffet = new Set(['p1'])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(dites).toEqual([`La pièce n’a pas pu être supprimée, et aucun de ses fichiers n’a été touché : ${AUCUNE_PIECE_SUPPRIMEE}.`])
    expect(faux.retraits).toEqual([])
    expect(screen.getByText('FOURNISSEUR', { selector: 'td' })).toBeTruthy()
  })

  it('compte ce qui est parti et ce qui est resté, et ne retire que les fichiers des pièces parties', async () => {
    poser(deuxPieces())
    faux.sansEffet = new Set(['p2'])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(dites).toEqual([`1 pièce supprimée sur 2. 1 n’a pas pu l’être, et aucun de ses fichiers n’a été touché : ${AUCUNE_PIECE_SUPPRIMEE}.`])
    expect(faux.retraits).toEqual([['dossier-de-test/alpha.pdf']])
    // Relue : la pièce restée est toujours là, l'autre n'y est plus.
    expect(screen.getByText('BETA', { selector: 'td' })).toBeTruthy()
    expect(screen.queryByText('ALPHA', { selector: 'td' })).toBeNull()
  })

  it('ne parle d’aucun échec quand la base a tout supprimé', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « dit ses échecs » serait satisfait par un écran qui crie à chaque suppression.
    poser(deuxPieces())
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(dites).toEqual([])
    expect(faux.retraits).toEqual([['dossier-de-test/alpha.pdf'], ['dossier-de-test/beta.pdf']])
  })

  it('ne supprime chaque pièce qu’une fois quand le bouton est cliqué trois fois de suite', async () => {
    poser(deuxPieces())
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: /Supprimer la sélection/ })

    // TROIS clics dans le MÊME `act` : le troisième distingue un verrou posé avant le `try` d'un verrou posé dedans.
    await act(async () => {
      bouton.click()
      bouton.click()
      bouton.click()
    })

    expect(faux.suppressions).toEqual(['p1', 'p2'])
    expect(faux.retraits).toHaveLength(2)
    expect(dites).toEqual([])
  })

  it('« Valider la sélection » refusée le dit, et garde la sélection', async () => {
    poser(deuxPieces())
    faux.refusMaj = 'permission denied for table pieces'
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Valider la sélection/ }).click() })

    expect(dites).toEqual(['La sélection n’a pas pu être validée : permission denied for table pieces.'])
    expect(screen.getByRole('button', { name: 'Valider la sélection (2)' })).toBeTruthy()
  })

  // UN REFUS DE LA BASE FINIT DÉJÀ SA PHRASE (28/11/2026, vu au banc des gestes) : une fonction qui lève le fait en français, point
  // final compris, et l'alerte en ajoutait un second — « …n’a pas été enregistrée.. ».
  it('« Valider la sélection » refusée par une phrase finie ne double pas son point', async () => {
    poser(deuxPieces())
    faux.refusMaj = 'Une pièce figée ne se valide plus.'
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Valider la sélection/ }).click() })

    expect(dites).toEqual(['La sélection n’a pas pu être validée : Une pièce figée ne se valide plus.'])
  })

  // LE MESSAGE BRUT ET LA COUPURE (relecture adverse du 12/12/2026) : « + Sous-dossier » disait le message seul (l'anglais de la
  // base, « TypeError: Load failed » au téléphone) ; « Valider la sélection », sous une coupure, affirmait un échec que la base a
  // pu ne pas rendre.
  it('« + Sous-dossier » refusé : la phrase nomme le sous-dossier, puis la raison', async () => {
    poser(deuxPieces())
    faux.refusInsertion = 'new row violates row-level security policy for table "sous_dossiers"'
    const dites = alertes()
    vi.spyOn(window, 'prompt').mockReturnValue('Chantier A')
    monter('toutes')
    await act(async () => { (await screen.findByRole('button', { name: '+ Sous-dossier' })).click() })
    expect(faux.insertions.map((i) => i.table)).toEqual(['sous_dossiers'])
    expect(dites).toEqual(['Le sous-dossier « Chantier A » n’a pas été créé : new row violates row-level security policy for table "sous_dossiers".'])
  })

  it('« + Sous-dossier » sans réponse (connexion coupée) : l’issue inconnue, ni l’anglais du navigateur', async () => {
    poser(deuxPieces())
    faux.refusInsertion = 'TypeError: Load failed'
    const dites = alertes()
    vi.spyOn(window, 'prompt').mockReturnValue('Chantier A')
    monter('toutes')
    await act(async () => { (await screen.findByRole('button', { name: '+ Sous-dossier' })).click() })
    expect(dites).toEqual([COUPURE_AVANT_LA_REPONSE])
  })

  it('« Valider la sélection » sans réponse (connexion coupée) : jamais « n’a pas pu être validée »', async () => {
    poser(deuxPieces())
    faux.refusMaj = 'TypeError: Failed to fetch'
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Valider la sélection/ }).click() })
    expect(dites).toEqual([COUPURE_AVANT_LA_REPONSE])
  })

  // LE LOT COUPÉ S'ARRÊTE (relecture adverse du câblage des gestes d'une pièce, 12/12/2026, la règle de Virements et de Banque) :
  // la suppression en lot continuait après une coupure — les suivantes partaient dans le même vide — et le bilan disait « n’a pas
  // pu l’être » d'une pièce que la base a peut-être supprimée.
  it('« Supprimer la sélection » coupée : le lot s’arrête, et dit « N sur M avant la coupure » sans affirmer d’échec', async () => {
    poser(deuxPieces())
    faux.refusSuppression = 'TypeError: Failed to fetch'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    // La liste relue après la coupure revient en partie : elle ne tranche rien (12/12/2026).
    faux.muetApres = { pieces: 1 }
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(faux.suppressions).toEqual(['p1'])
    expect(faux.retraits).toEqual([])
    expect(dites).toHaveLength(1)
    expect(dites[0]).toMatch(/^0 pièce supprimée sur 2 avant la coupure\. La connexion à internet s’est coupée avant la réponse : /)
    expect(dites[0]).toContain('la pièce en cours est peut-être supprimée')
    expect(dites[0]).not.toMatch(/n’a pas pu|Failed to fetch/)
  })

  // LA LISTE RELUE TRANCHE (12/12/2026) : la phrase « peut-être » laissait au stockage le fichier d'une pièce que la base avait
  // bel et bien supprimée, désigné par plus rien. Relue en entier sans elle, son fichier part et le bilan le dit ; encore là, rien.
  it('« Supprimer la sélection » coupée, la pièce absente de la liste relue en entier : son fichier est retiré, et dit', async () => {
    poser(deuxPieces())
    faux.coupureApresSuppression = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(faux.suppressions).toEqual(['p1'])
    expect(faux.retraits).toEqual([['dossier-de-test/alpha.pdf']])
    expect(dites).toEqual(['1 pièce supprimée sur 2. La connexion à internet s’est coupée avant la réponse, mais la liste relue en '
      + 'entier ne montre plus la pièce en cours : elle est supprimée. Son fichier est retiré du stockage. La suivante n’a pas été '
      + 'envoyée : relancez la suppression une fois le réseau revenu.'])
  })

  it('« Supprimer la sélection » coupée, la pièce encore dans la liste relue en entier : rien n’est retiré, elle n’a pas été supprimée', async () => {
    poser(deuxPieces())
    faux.refusSuppression = 'TypeError: Failed to fetch'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })

    expect(faux.retraits).toEqual([])
    expect(dites).toHaveLength(1)
    expect(dites[0]).toMatch(/^0 pièce supprimée sur 2\. .*montre encore la pièce en cours : elle n’a pas été supprimée, et aucun de ses fichiers n’a été touché\./)
  })

  it('« Appliquer les suggestions » coupée : jamais « n’ont pas reçu leur catégorie », l’issue inconnue', async () => {
    poser([
      piece({ id: 'p1', tiers: 'TRANSMEDICAL', statut: 'validee' }),
      piece({ id: 'p2', tiers: 'BOULANGER', statut: 'validee' }),
    ])
    faux.parTable.tiers_categories = [
      { id: 'r-1', dossier_id: 'dossier-de-test', tiers_normalise: 'transmedical', categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z' },
      { id: 'r-2', dossier_id: 'dossier-de-test', tiers_normalise: 'boulanger', categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z' },
    ]
    faux.refusMaj = 'TypeError: Load failed'
    const dites = alertes()
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Appliquer les suggestions (2)' })
    await act(async () => { bouton.click() })

    expect(dites).toHaveLength(1)
    expect(dites[0]).toMatch(/^La connexion à internet s’est coupée avant la réponse : 2 pièces sur 2 ont peut-être reçu leur catégorie\./)
    expect(dites[0]).not.toMatch(/n’ont pas reçu|Load failed/)
  })

  // L'infobulle disait « Montants, tiers et statut ne sont jamais modifiés », quand la relecture écrit les montants lus et le
  // fournisseur sur une pièce à valider que rien n'a lue (lib/relectureDocuments.ts) : elle reprend les mots de la confirmation.
  it('l’infobulle de « Relire les documents » dit qu’une pièce non lue reçoit ses montants', async () => {
    poser([piece({ id: 'p1', storage_path: 'dossier-de-test/alpha.pdf', nom_fichier: 'alpha.pdf' })])
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Relire les documents (1)' })
    const infobulle = bouton.getAttribute('title') ?? ''
    expect(infobulle).toContain('reçoit aussi les montants lus, et son fournisseur s’il manque')
    expect(infobulle).not.toMatch(/Montants, tiers et statut ne sont jamais modifiés/)
  })

  // « Relire les documents » continuait après une coupure : chaque pièce suivante se disait « en échec » sous la phrase de la
  // coupure (« un enregistrement a peut-être abouti »), le lot entier partant dans le même vide.
  it('« Relire les documents » coupée : la relecture s’arrête à la pièce en cours, et le dit sans « en échec »', async () => {
    poser([
      piece({ id: 'p1', tiers: 'ALPHA', storage_path: 'dossier-de-test/alpha.pdf', nom_fichier: 'alpha.pdf' }),
      piece({ id: 'p2', tiers: 'BETA', storage_path: 'dossier-de-test/beta.pdf', nom_fichier: 'beta.pdf' }),
    ])
    faux.refusTelechargement = 'TypeError: Load failed'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Relire les documents (2)' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(dites).toHaveLength(1))

    expect(faux.telechargements).toHaveLength(1)
    expect(dites[0]).toContain('La connexion à internet s’est coupée avant la réponse : la relecture s’est arrêtée à « ')
    expect(dites[0]).toContain('Relancez « Relire les documents » une fois le réseau revenu')
    expect(dites[0]).not.toMatch(/en échec|Load failed/)
  })

  // LE VERROU RELÂCHÉ AVANT LA RELECTURE : le bouton reparaissait sur la liste d'avant (« Relire les documents (1) »), le temps que
  // la relecture revienne, et un second clic repayait la lecture de la même pièce.
  it('« Relire les documents » garde son verrou jusqu’au retour de la liste relue', async () => {
    poser([piece({ id: 'p1', storage_path: 'dossier-de-test/alpha.pdf', nom_fichier: 'alpha.pdf' })])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const dites = alertes()
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Relire les documents (1)' })
    let liberer: () => void = () => {}
    faux.retenueLecturePieces = new Promise<void>((r) => { liberer = () => r() })
    await act(async () => { bouton.click() })
    await act(async () => { await Promise.resolve() })
    await act(async () => { screen.getByRole('button', { name: /Relire les documents|Lecture…/ }).click() })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(faux.telechargements).toEqual(['dossier-de-test/alpha.pdf'])
    faux.retenueLecturePieces = null
    await act(async () => { liberer() })
    await waitFor(() => expect(dites).toHaveLength(1))
  })

  it('« Appliquer les suggestions » : deux clics du même rendu n’envoient qu’un lot', async () => {
    poser([
      piece({ id: 'p1', tiers: 'TRANSMEDICAL', statut: 'validee' }),
      piece({ id: 'p2', tiers: 'BOULANGER', statut: 'validee' }),
    ])
    faux.parTable.tiers_categories = [
      { id: 'r-1', dossier_id: 'dossier-de-test', tiers_normalise: 'transmedical', categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z' },
      { id: 'r-2', dossier_id: 'dossier-de-test', tiers_normalise: 'boulanger', categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z' },
    ]
    const dites = alertes()
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Appliquer les suggestions (2)' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.majPieces).toHaveLength(2)
    expect(dites).toEqual([])
  })

  it('« Valider la sélection » acceptée ne dit rien, et vide la sélection', async () => {
    poser(deuxPieces())
    const dites = alertes()
    await toutSelectionner()
    await act(async () => { screen.getByRole('button', { name: /Valider la sélection/ }).click() })

    expect(dites).toEqual([])
    expect(screen.queryByRole('button', { name: /Valider la sélection/ })).toBeNull()
    expect((faux.parTable.pieces as Piece[]).map((p) => p.statut)).toEqual(['validee', 'validee'])
  })

  const regle = (tiers: string) => ({
    id: `r-${tiers}`, dossier_id: 'dossier-de-test', tiers_normalise: tiers, categorie_id: 'cat-x', updated_at: '2026-01-01T09:00:00Z',
  })
  function sansCategorie() {
    poser([
      piece({ id: 'p1', tiers: 'TRANSMEDICAL', statut: 'validee' }),
      piece({ id: 'p2', tiers: 'BOULANGER', statut: 'validee' }),
    ])
    faux.parTable.tiers_categories = [regle('transmedical'), regle('boulanger')]
  }

  it('« Appliquer les suggestions » refusée le dit, avec sa raison une fois', async () => {
    sansCategorie()
    faux.refusMaj = 'JWT expired'
    const dites = alertes()
    monter('toutes')
    // Cherché HORS de l'`act` : le bouton ne paraît qu'une fois la liste lue.
    const bouton = await screen.findByRole('button', { name: 'Appliquer les suggestions (2)' })
    await act(async () => { bouton.click() })

    expect(dites).toEqual(['2 pièces sur 2 n’ont pas reçu leur catégorie : JWT expired.'])
  })

  it('« Appliquer les suggestions » acceptée ne dit rien', async () => {
    sansCategorie()
    const dites = alertes()
    monter('toutes')
    const bouton = await screen.findByRole('button', { name: 'Appliquer les suggestions (2)' })
    await act(async () => { bouton.click() })

    expect(dites).toEqual([])
    expect(faux.majPieces.map((m) => m.valeur)).toEqual([{ categorie_id: 'cat-x' }, { categorie_id: 'cat-x' }])
  })
})

// LA PIÈCE JUMELLE SE VOIT (ligne 28.6, phase C) : ce que le pont (lib/ventesJumelles.ts, qui en porte les cas un par un)
// ne voit pas — que l'onglet LISE les factures émises validées du dossier et leurs transmissions, marque la ligne et la
// fiche, le dise sur les deux piles, se TAISE sur une lecture partielle de l'une des trois tables, et que la recherche
// trouve le numéro de la facture. Les deux lectures du pont APPLIQUENT leurs filtres (dossier, statut). Données FICTIVES.
describe('PiecesTab — la pièce jumelle d’une facture émise', () => {
  const D = 'dossier-de-test'
  const facture = (o: Record<string, unknown> = {}) => ({
    id: 'f1', dossier_id: D, statut: 'validee', type: 'facture', numero: 'F2026-0007', date_emission: '2026-03-14',
    emetteur_siret: '12345678900012', superpdp_invoice_id: null,
    // Le client et le montant, que la fiche d'une pièce de vente lit pour proposer la facture (étape VF1b).
    tiers_nom: 'CLIENT FICTIF SAS', montant_ttc: 1200, ...o,
  })
  const IDENTITE: Partial<Piece> = {
    identite_numero: 'F2026-0007', identite_siren_vendeur: '123456789', identite_date: '2026-03-14', identite_nature: 'facture',
  }
  const vente = (o: Partial<Piece> = {}) => piece({ type_piece: 'vente', source: 'plateforme', tiers: 'CLIENT FICTIF', ...o })
  function poserVentes(pieces: Piece[], factures: unknown[], transmissions: unknown[] = []) {
    poser(pieces)
    faux.parTable.factures_emises = factures
    faux.parTable.transmissions_factures = transmissions
  }
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const ligne = (tiers: string) => screen.getByText(tiers, { selector: 'td' }).closest('tr')!

  it('par le flux de sa transmission : « Facture émise F2026-0007 », la preuve en infobulle', async () => {
    poserVentes(
      [vente({ id: 'p-flux', flux_hote: 'pa.exemple.fr', flux_id: 'flux-1' }), piece({ id: 'p-achat', tiers: 'FOURNISSEUR' })],
      [facture()],
      [{ id: 't1', dossier_id: D, facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-1' }],
    )
    monter('toutes')
    const pastille = await screen.findByText('Facture émise F2026-0007')
    expect(pastille.className).toBe('badge badge-neutral')
    expect(pastille.getAttribute('title')).toContain('reconnue par le flux de sa transmission.')
    expect(within(ligne('CLIENT FICTIF')).getByText('Facture émise F2026-0007')).toBe(pastille)
    expect(within(ligne('FOURNISSEUR')).queryByText(/Facture émise/)).toBeNull()
  })

  it('par l’identifiant de Super PDP, et par son identité — jamais d’une facture en brouillon ou d’un autre dossier', async () => {
    poserVentes(
      [
        vente({ id: 'p-superpdp', source: 'superpdp', superpdp_invoice_id: 4242 }),
        vente({ id: 'p-identite', tiers: 'AUTRE CLIENT', ...IDENTITE, identite_numero: 'F2026-0008' }),
        vente({ id: 'p-brouillon', tiers: 'CLIENT DU BROUILLON', superpdp_invoice_id: 7 }),
        vente({ id: 'p-ailleurs', tiers: 'CLIENT D’AILLEURS', superpdp_invoice_id: 8 }),
      ],
      [
        facture({ superpdp_invoice_id: 4242 }),
        facture({ id: 'f2', numero: 'F2026-0008' }),
        facture({ id: 'f-brouillon', statut: 'brouillon', numero: 'F2026-0099', superpdp_invoice_id: 7 }),
        facture({ id: 'f-ailleurs', dossier_id: 'autre-dossier', numero: 'F2026-0100', superpdp_invoice_id: 8 }),
      ],
    )
    monter('toutes')
    expect((await screen.findByText('Facture émise F2026-0007')).getAttribute('title'))
      .toContain('reconnue par l’identifiant de Super PDP.')
    expect(within(ligne('AUTRE CLIENT')).getByText('Facture émise F2026-0008').getAttribute('title'))
      .toContain('reconnue par son numéro, son vendeur et son année.')
    expect(within(ligne('CLIENT DU BROUILLON')).queryByText(/Facture émise/)).toBeNull()
    expect(within(ligne('CLIENT D’AILLEURS')).queryByText(/Facture émise/)).toBeNull()
  })

  it('« Comptée deux fois » sur les deux piles, en tête des pièces à valider, et la fiche nomme l’autre pièce', async () => {
    poserVentes(
      [
        piece({ id: 'p-achat', tiers: 'FOURNISSEUR', confiance: 'basse' }),
        vente({ id: 'p-recue', ...IDENTITE, nom_fichier: 'facture-0007.xml' }),
        vente({ id: 'p-sync', tiers: 'CLIENT SYNCHRONISE', source: 'superpdp', statut: 'validee', superpdp_invoice_id: 4242, nom_fichier: 'super-pdp-0007.txt' }),
      ],
      [facture({ superpdp_invoice_id: 4242 })],
    )
    monter('toutes')
    await screen.findByText('FOURNISSEUR')
    const pastilles = screen.getAllByText('Comptée deux fois')
    expect(pastilles).toHaveLength(2)
    expect(pastilles.every((p) => p.className === 'badge badge-danger')).toBe(true)
    expect(within(ligne('CLIENT SYNCHRONISE')).getByText('Comptée deux fois').getAttribute('title'))
      .toContain('La facture F2026-0007 émise dans l’application est portée par 2 pièces')
    expect(screen.queryByText(/Facture émise F2026-0007/)).toBeNull()

    // Démontrée, la vente en double passe avant une confiance basse parmi les pièces à valider.
    await act(async () => { screen.getByRole('button', { name: 'À valider' }).click() })
    const lignes = screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '')
    expect(lignes[0]).toContain('CLIENT FICTIF')
    expect(lignes[1]).toContain('FOURNISSEUR')

    await ouvrir('CLIENT FICTIF')
    expect(within(volet()).getByText('Comptée deux fois').className).toBe('badge badge-danger')
    expect(within(volet()).getByText(/^La facture F2026-0007 émise dans l’application est portée par 2 pièces, dont celle-ci/))
      .toBeTruthy()
    expect(within(volet()).getByText(/L’autre pièce qui la porte/).textContent)
      .toBe('L’autre pièce qui la porte : « super-pdp-0007.txt ».')
  })

  it('la fiche d’une pièce dont les preuves se contredisent dit ce qu’elle désigne', async () => {
    poserVentes(
      [
        vente({ id: 'p-deux', ...IDENTITE, identite_numero: 'F2026-0008', superpdp_invoice_id: 4242 }),
        vente({ id: 'p-nature', tiers: 'CLIENT DE L’AVOIR', ...IDENTITE, identite_numero: 'A2026-0001' }),
      ],
      [facture({ superpdp_invoice_id: 4242 }), facture({ id: 'f2', numero: 'F2026-0008' }), facture({ id: 'a1', type: 'avoir', numero: 'A2026-0001' })],
    )
    monter('toutes')
    const pastille = await screen.findByText('À vérifier : désigne F2026-0007 et F2026-0008')
    expect(pastille.className).toBe('badge badge-warning')
    expect(within(ligne('CLIENT DE L’AVOIR')).getByText('À vérifier : porte le numéro de l’avoir A2026-0001')).toBeTruthy()

    await ouvrir('CLIENT FICTIF')
    expect(within(volet()).getByText('À vérifier : désigne F2026-0007 et F2026-0008').className).toBe('badge badge-warning')
    expect(within(volet()).getByText(/^Ses preuves la rattachent à F2026-0007 et F2026-0008 à la fois : elle n’est tenue pour la pièce d’aucune facture émise\./))
      .toBeTruthy()
    expect(within(volet()).queryByText(/qui la porte/)).toBeNull()
  })

  it('la recherche trouve une pièce par le numéro de sa facture émise, sans toucher au compte des pièces', async () => {
    poserVentes(
      [vente({ id: 'p-sync', superpdp_invoice_id: 4242 }), vente({ id: 'p-autre', tiers: 'AUTRE CLIENT' })],
      [facture({ superpdp_invoice_id: 4242 })],
    )
    monter('toutes')
    await screen.findByText('AUTRE CLIENT')
    fireEvent.change(screen.getByLabelText(/^Fichier, tiers/), { target: { value: 'f2026-0007' } })
    expect(screen.getByText('CLIENT FICTIF', { selector: 'td' })).toBeTruthy()
    expect(screen.queryByText('AUTRE CLIENT', { selector: 'td' })).toBeNull()
    expect(screen.getByText(/1 sur 2/)).toBeTruthy()
  })

  describe('rien sur une lecture partielle, et l’écran dit pourquoi', () => {
    const jeu = () => poserVentes(
      [vente({ id: 'p-sync', superpdp_invoice_id: 4242 }), vente({ id: 'p-recue', tiers: 'AUTRE CLIENT', ...IDENTITE })],
      [facture({ superpdp_invoice_id: 4242 }), facture({ id: 'f2', numero: 'F2026-0008' })],
      [{ id: 't1', dossier_id: D, facture_id: 'f2', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-9' }],
    )

    it('lues en entier, les deux pièces de F2026-0007 la comptent deux fois (le garde des cas qui suivent)', async () => {
      jeu()
      monter('toutes')
      expect(await screen.findAllByText('Comptée deux fois')).toHaveLength(2)
      expect(screen.queryByText(/Les factures émises du dossier et leurs transmissions/)).toBeNull()
    })

    it('les factures émises lues en partie', async () => {
      jeu()
      faux.muetApres = { factures_emises: 1 }
      monter('toutes')
      expect(await screen.findByText(/^Les factures émises du dossier et leurs transmissions n'ont pas pu être lues en entier \(1 ligne lue sur 2 annoncées\)\. Les ventes revenues de la plateforme ne sont donc pas reconnues/))
        .toBeTruthy()
      expect(screen.queryByText(/Comptée|Facture émise|À vérifier/)).toBeNull()
    })

    it('les transmissions lues en partie', async () => {
      jeu()
      faux.muetApres = { transmissions_factures: 0 }
      monter('toutes')
      expect(await screen.findByText(/^Les factures émises du dossier et leurs transmissions n'ont pas pu être lues en entier/)).toBeTruthy()
      expect(screen.queryByText(/Comptée|Facture émise|À vérifier/)).toBeNull()
    })

    it('les pièces lues en partie : la seule pièce lue ne se dit pas jumelle, et le bandeau des pièces le dit', async () => {
      jeu()
      faux.muetApres = { pieces: 1 }
      monter('toutes')
      expect(await screen.findByText(/contrôles posés dessus \(doublon de contenu, doublon probable, mois en double, vente comptée deux fois\) se taisent/))
        .toBeTruthy()
      expect(screen.getByText('CLIENT FICTIF', { selector: 'td' })).toBeTruthy()
      expect(screen.queryByText(/Comptée|Facture émise|À vérifier/)).toBeNull()
    })
  })
})

// LE PONT PAR RÉGIME (ligne 28.65, chantier EC-Q3, étape VF6e ; lib/ventesJumelles.ts). Dans un dossier dont les factures
// sont la source de leurs ventes : l'exemplaire désigné d'une facture source se marque « Exemplaire de la facture … »,
// neutre ; la pièce que le pont rattache sans désignation, « À désigner : c’est la facture … », en attention ; la vente
// déclarée hors des factures, neutre ; et le badge « Devise non convertie » se tait sur l'exemplaire d'une facture source,
// que le pont a lu (étape VF6a laissait la règle d'hier). Ce que le module ne voit pas : que l'écran lise la SOURCE des
// factures avec le pont, et lui passe la bascule. Données FICTIVES.
describe('PiecesTab — le pont par régime (VF6e)', () => {
  const D = 'dossier-de-test'
  const facture = (o: Record<string, unknown> = {}) => ({
    id: 'fs', dossier_id: D, statut: 'validee', type: 'facture', numero: 'F2026-0021', date_emission: '2026-03-14',
    emetteur_siret: '12345678900012', superpdp_invoice_id: 21, tiers_nom: 'CLIENT FICTIF SAS', montant_ttc: 360,
    source_de_la_vente: true, ...o,
  })
  const FACTURES = [facture(), facture({ id: 'fa', numero: 'F2026-0003', superpdp_invoice_id: 3, source_de_la_vente: false })]
  const vente = (o: Partial<Piece> = {}) => piece({ type_piece: 'vente', source: 'superpdp', ...o })
  const ligne = (tiers: string) => screen.getByText(tiers, { selector: 'td' }).closest('tr')!
  function poserVentes(pieces: Piece[], factures: unknown[] = FACTURES) {
    poser(pieces)
    faux.parTable.factures_emises = factures
    faux.parTable.transmissions_factures = []
  }
  const JEU = [
    vente({ id: 'p-recue', tiers: 'CLIENT A DESIGNER', superpdp_invoice_id: 21 }),
    vente({ id: 'p-pdf', tiers: 'CLIENT EXEMPLAIRE', facture_id: 'fs', statut: 'validee' }),
    vente({ id: 'p-avant', tiers: 'CLIENT D AVANT', superpdp_invoice_id: 3, statut: 'validee' }),
    vente({ id: 'p-formation', tiers: 'CLIENT FORMATION', vente_hors_des_factures: true, statut: 'validee' }),
  ]

  it('basculé : l’exemplaire, les pièces à désigner, la vente déclarée — chacune sa pastille et ce qu’elle veut dire', async () => {
    poserVentes(JEU)
    monter('toutes', true)
    const exemplaire = await screen.findByText('Exemplaire de la facture F2026-0021')
    expect(within(ligne('CLIENT EXEMPLAIRE')).getByText('Exemplaire de la facture F2026-0021')).toBe(exemplaire)
    expect(exemplaire.className).toBe('badge badge-neutral')
    expect(exemplaire.getAttribute('title')).toContain('La vente est comptée par la facture, source de sa vente')
    const aDesigner = within(ligne('CLIENT A DESIGNER')).getByText('À désigner : c’est la facture F2026-0021')
    expect(aDesigner.className).toBe('badge badge-warning')
    expect(aDesigner.getAttribute('title')).toContain('désignez-la avant de la valider')
    expect(within(ligne('CLIENT D AVANT')).getByText('À désigner : c’est la facture F2026-0003').getAttribute('title'))
      .toContain('Validée sans être désignée')
    const declaree = within(ligne('CLIENT FORMATION')).getByText('Vente hors des factures de l’application')
    expect(declaree.className).toBe('badge badge-neutral')
    // Aucune vente n'est comptée deux fois : la jumelle et le PDF portent la même facture source, qui compte la vente.
    expect(screen.queryByText(/Comptée/)).toBeNull()
  })

  it('hors d’un dossier basculé, les mêmes pièces portent les marques d’hier', async () => {
    poserVentes(JEU, FACTURES.map((f) => ({ ...f, source_de_la_vente: false })))
    monter('toutes', false)
    expect(await screen.findAllByText('Comptée deux fois')).toHaveLength(2)
    expect(within(ligne('CLIENT D AVANT')).getByText('Facture émise F2026-0003')).toBeTruthy()
    expect(screen.queryByText(/À désigner|Exemplaire de la facture/)).toBeNull()
  })

  it('basculé, la jumelle validée d’une facture source qui n’en est pas l’exemplaire : « Comptée deux fois », en tête', async () => {
    poserVentes([
      vente({ id: 'p-recue', tiers: 'CLIENT VALIDE', superpdp_invoice_id: 21, statut: 'validee' }),
      vente({ id: 'p-pdf', tiers: 'CLIENT EXEMPLAIRE', facture_id: 'fs', statut: 'validee' }),
    ])
    monter('toutes', true)
    const double = await screen.findByText('Comptée deux fois')
    expect(within(ligne('CLIENT VALIDE')).getByText('Comptée deux fois')).toBe(double)
    expect(double.getAttribute('title')).toContain('est la source de sa vente : elle la compte elle-même')
    expect(within(ligne('CLIENT EXEMPLAIRE')).getByText('Exemplaire de la facture F2026-0021')).toBeTruthy()
  })

  it('le badge « Devise non convertie » se tait sur l’exemplaire d’une facture source, que le pont a lu ; pas sur un autre', async () => {
    const enDevise = { devise: 'USD', montant_devise: 400, montant_ttc: null }
    poserVentes([vente({ id: 'p-pdf', tiers: 'CLIENT EXEMPLAIRE', facture_id: 'fs', statut: 'validee', ...enDevise })])
    monter('toutes', true)
    await screen.findByText('Exemplaire de la facture F2026-0021')
    expect(screen.queryByText('Devise non convertie')).toBeNull()
    cleanup()
    // Désignée à une facture d'avant la bascule : elle compte, et son badge se montre.
    poserVentes([vente({ id: 'p-pdf', tiers: 'CLIENT EXEMPLAIRE', facture_id: 'fa', statut: 'validee', ...enDevise })])
    monter('toutes', true)
    expect(await screen.findByText('Devise non convertie')).toBeTruthy()
  })

  it('le pont lu en partie : ni marque ni exemplaire écarté — le badge garde la règle d’hier, et le bandeau le dit', async () => {
    const enDevise = { devise: 'USD', montant_devise: 400, montant_ttc: null }
    poserVentes([vente({ id: 'p-pdf', tiers: 'CLIENT EXEMPLAIRE', facture_id: 'fs', statut: 'validee', ...enDevise })])
    faux.muetApres = { factures_emises: 1 }
    monter('toutes', true)
    expect(await screen.findByText(/^Les factures émises du dossier et leurs transmissions n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.queryByText(/Exemplaire de la facture|À désigner|Comptée|Facture émise/)).toBeNull()
    expect(screen.getByText('Devise non convertie')).toBeTruthy()
  })
})

// UNE PIÈCE CITÉE PAR LA RÉVISION DES SOLDES NE SE SUPPRIME PLUS (ligne 41, étape R3 ; `garder_source_citee`, hypothèse
// Q8) : même citée par une décision remplacée depuis — l'historique garde ses preuves. La fiche le dit sous les mots de la
// base et n'offre pas « Supprimer » ; la sélection l'écarte et la NOMME ; rien ne part que la base refuserait.
describe('PiecesTab — une pièce citée par la révision des soldes', () => {
  const PHRASE = 'Cette pièce est citée par la révision du solde du compte 164000 (exercice 2025) : elle ne se supprime plus, sauf avec son dossier.'
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const deux = () => [
    piece({ id: 'p-citee', tiers: 'ALPHA', statut: 'validee', nom_fichier: 'tableau-emprunt.pdf' }),
    piece({ id: 'p-libre', tiers: 'BETA', statut: 'validee' }),
  ]
  function citer(dossier = 'dossier-de-test') {
    // Deux décisions : la première, remplacée, cite la pièce ; la courante ne la cite plus — elle la garde quand même.
    faux.parTable.revision_justifications = [
      { id: 'j-1', dossier_id: dossier, annee: 2025, compte: '164000' },
      { id: 'j-2', dossier_id: dossier, annee: 2025, compte: '164000' },
    ]
    faux.parTable.revision_preuves = [{ id: 'rp-1', dossier_id: dossier, justification_id: 'j-1', piece_id: 'p-citee', document_id: null }]
  }

  it('la fiche d’une pièce citée le dit sous les mots de la base, et n’offre pas « Supprimer »', async () => {
    poser(deux())
    citer()
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(PHRASE)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()
    // Le reste de la pièce se modifie toujours : seule la suppression est gardée.
    expect(within(volet()).getByRole('button', { name: 'Valider' })).toBeTruthy()

    await ouvrir('BETA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('une citation d’un autre dossier ne garde rien ici', async () => {
    poser(deux())
    citer('autre-dossier')
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('une sélection écarte la pièce citée, et la confirmation la NOMME avec la phrase de la base', async () => {
    poser(deux())
    citer()
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message).toMatch(/^Supprimer définitivement 1 pièce \?/)
    expect(message.endsWith(`Une pièce de la sélection reste, citée par la révision des soldes :\n• tableau-emprunt.pdf — ${PHRASE}`)).toBe(true)
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('une sélection faite de la seule pièce citée ne demande rien, dit la phrase de la base, et n’envoie rien', async () => {
    poser([deux()[0]])
    citer()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(alerte).toBe(PHRASE)
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.suppressions).toEqual([])
  })

  it('une pièce figée ET citée se dit figée, une fois : elle ne paraît pas aussi parmi les citées', async () => {
    poser(deux())
    citer()
    faux.parTable.ecritures_brouillon = [{ id: 'ev-1', statut: 'validee', date: '2025-12-30', piece_id: 'p-citee', immobilisation_id: null }]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message).toMatch(/Une pièce de la sélection justifie une écriture validée : elle ne se supprime plus, et reste\.$/)
    expect(message).not.toContain('citée par la révision')
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('lues en partie, les citations le disent : la base refusera, et dira pourquoi', async () => {
    poser(deux())
    citer()
    faux.muetApres = { revision_preuves: 0 }
    monter('toutes')
    expect(await screen.findByText(/Les décisions de la révision des soldes et leurs preuves n'ont pas pu être lues en entier/)).toBeTruthy()
  })
})

// LE DOSSIER PERMANENT CITE AUSSI (ligne 41, étape R7 ; `garder_source_citee` remplacée) : une pièce citée par une entrée du
// dossier permanent — même remplacée, même retirée — ne se supprime plus. La révision d'un solde se dit d'abord, mot pour
// mot comme avant ; puis la NATURE de l'entrée qui cite, jamais son titre.
describe('PiecesTab — une pièce citée par le dossier permanent', () => {
  const PHRASE = 'Cette pièce est citée par le dossier permanent (lettre de mission) : elle ne se supprime plus, sauf avec son dossier.'
  const PHRASE_REVISION = 'Cette pièce est citée par la révision du solde du compte 164000 (exercice 2025) : elle ne se supprime plus, sauf avec son dossier.'
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const deux = () => [
    piece({ id: 'p-citee', tiers: 'ALPHA', statut: 'validee', nom_fichier: 'lettre-de-mission.pdf' }),
    piece({ id: 'p-libre', tiers: 'BETA', statut: 'validee' }),
  ]
  function entree(champs: Record<string, unknown>) {
    return {
      id: 'e-1', dossier_id: 'dossier-de-test', nature: 'lettre_mission', titre: 'Titre secret de la lettre', texte: null,
      piece_id: 'p-citee', document_id: null, fichier_id: null, empreinte: null, valable_du: null, valable_jusqu_au: null,
      remplace_id: null, retire_le: null, cree_le: '2026-01-01T00:00:00Z', ...champs,
    }
  }
  function citerParLaRevision() {
    faux.parTable.revision_justifications = [{ id: 'j-1', dossier_id: 'dossier-de-test', annee: 2025, compte: '164000' }]
    faux.parTable.revision_preuves = [{ id: 'rp-1', dossier_id: 'dossier-de-test', justification_id: 'j-1', piece_id: 'p-citee', document_id: null }]
  }

  it('la fiche d’une pièce citée le dit sous les mots de la base, sans le titre, et n’offre pas « Supprimer »', async () => {
    poser(deux())
    faux.parTable.dossier_permanent = [entree({})]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(PHRASE)).toBeTruthy()
    expect(screen.queryByText(/Titre secret/)).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Valider' })).toBeTruthy()

    await ouvrir('BETA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('une version remplacée ou une entrée retirée garde sa source', async () => {
    poser(deux())
    faux.parTable.dossier_permanent = [
      entree({}),
      entree({ id: 'e-2', piece_id: null, texte: 'La suite', remplace_id: 'e-1', retire_le: '2026-02-01T00:00:00Z' }),
    ]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(PHRASE)).toBeTruthy()
  })

  it('une entrée d’un AUTRE dossier ne garde rien ici', async () => {
    poser(deux())
    faux.parTable.dossier_permanent = [entree({ dossier_id: 'autre-dossier' })]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('la révision d’un solde se dit D’ABORD, mot pour mot, quand les deux citent — puis le dossier permanent (ELQ8Q1-Q2 (A))', async () => {
    poser(deux())
    citerParLaRevision()
    faux.parTable.dossier_permanent = [entree({})]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(`${PHRASE_REVISION} ${PHRASE}`)).toBeTruthy()
  })

  it('une sélection écarte la pièce citée, et la confirmation la NOMME : « citée par le dossier permanent »', async () => {
    poser(deux())
    faux.parTable.dossier_permanent = [entree({})]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message.endsWith(`Une pièce de la sélection reste, citée par le dossier permanent :\n• lettre-de-mission.pdf — ${PHRASE}`)).toBe(true)
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('deux pièces citées, l’une par la révision et l’autre par le dossier permanent : le message nomme les deux', async () => {
    poser(deux())
    citerParLaRevision()
    faux.parTable.dossier_permanent = [entree({ piece_id: 'p-libre' })]
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(confirmation).not.toHaveBeenCalled()
    expect(alerte).toMatch(/^Citées par la révision des soldes et le dossier permanent, elles ne se suppriment plus :/)
    expect(alerte).toContain(PHRASE_REVISION)
    expect(faux.suppressions).toEqual([])
  })

  it('lues en partie, les entrées le disent à part, et la révision d’un solde garde ses mots', async () => {
    poser(deux())
    faux.parTable.dossier_permanent = [entree({}), entree({ id: 'e-3', piece_id: null, texte: 'Autre' })]
    faux.muetApres = { dossier_permanent: 1 }
    monter('toutes')
    expect(await screen.findByText(/^Les entrées du dossier permanent n'ont pas pu être lues en entier \(1 ligne lue sur 2 annoncées\)\. Une pièce citée par le dossier permanent peut donc paraître supprimable/)).toBeTruthy()
    expect(screen.queryByText(/Les décisions de la révision des soldes et leurs preuves/)).toBeNull()
  })
})

// UNE PIÈCE CITÉE PAR UNE ÉCRITURE LIBRE NE SE SUPPRIME PAS, DIT AVANT LE CLIC (ELQ8Q1-Q1 (A)) : la clé des écritures libres refuse
// sa suppression (EL2), « à valider » comprise (ELQ8-Q1 (B)). La fiche le dit sous la référence de l'écriture et n'offre pas
// « Supprimer » ; la sélection l'écarte et la NOMME ; rien ne part. Jamais le libellé ni le motif de l'écriture.
describe('PiecesTab — une pièce citée par une écriture libre', () => {
  const PHRASE = 'Cette pièce est citée par l’écriture libre EL2026-0003 : elle ne se supprime plus, sauf avec son dossier. '
    + 'Pour la supprimer, retirez d’abord la citation de l’écriture, dans l’onglet Écritures.'
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  // La phrase de la fiche, lue entière : ses références d'écriture vivent dans des `span` (components/NumerosEntiers.tsx).
  const phraseDuVolet = () => [...volet().querySelectorAll('.fiche-piece-figee')].map((e) => e.textContent ?? '')
    .find((t) => t.startsWith('Cette pièce est citée par l’écriture libre')) ?? null
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const deux = () => [
    piece({ id: 'p-citee', tiers: 'ALPHA', statut: 'a_valider', nom_fichier: 'facture-regularisee.pdf' }),
    piece({ id: 'p-libre', tiers: 'BETA', statut: 'validee' }),
  ]
  function citer(dossier = 'dossier-de-test', champs: Record<string, unknown> = {}) {
    faux.parTable.ecritures_libres = [
      { id: 'el-1', dossier_id: dossier, exercice: 2026, numero: 3, piece_citee_id: 'p-citee', libelle: 'Libellé secret', motif: 'Motif secret', ...champs },
      { id: 'el-2', dossier_id: dossier, exercice: 2026, numero: 4, piece_citee_id: null, libelle: 'Autre', motif: 'Autre' },
    ]
  }

  it('la fiche d’une pièce « à valider » citée le dit sous la référence de l’écriture, et n’offre pas « Supprimer »', async () => {
    poser(deux())
    citer()
    monter('toutes')
    await ouvrir('ALPHA')
    expect(phraseDuVolet()).toBe(PHRASE)
    // La référence ne se coupe pas à son trait d'union (vu au banc le 26/11/2026, sur téléphone : « EL2026- / 0003 »).
    // Deux fois : la suppression, puis le remplacement du fichier (RA253-Q3 (A)).
    expect([...volet().querySelectorAll('.fiche-piece-figee .numero-entier')].map((e) => e.textContent)).toEqual(['EL2026-0003', 'EL2026-0003'])
    expect(screen.queryByText(/secret/)).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()

    await ouvrir('BETA')
    expect(phraseDuVolet()).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  // Relecture adverse du 25/11/2026 : l'écriture qui cite est d'un exercice VALIDÉ (2026, ici) — figée, sa citation ne se retire
  // plus, et sa contre-passation ne la retire pas : la fiche ne propose pas ce geste impossible, elle dit que la pièce reste.
  it('citée par une écriture d’un exercice validé : la fiche ne propose pas de retirer la citation', async () => {
    poser(deux())
    citer()
    faux.parTable.exercices_valides = [{ dossier_id: 'dossier-de-test', annee: 2026 }]
    monter('toutes')
    await ouvrir('ALPHA')
    expect(phraseDuVolet()).toBe('Cette pièce est citée par l’écriture libre EL2026-0003 : elle ne se supprime plus, sauf avec son '
      + 'dossier. L’écriture EL2026-0003 est d’un exercice validé : sa citation ne se retire plus, et la pièce reste au dossier.')
    expect([...volet().querySelectorAll('.fiche-piece-figee .numero-entier')].map((e) => e.textContent))
      .toEqual(['EL2026-0003', 'EL2026-0003', 'EL2026-0003', 'EL2026-0003'])
    expect(phraseDuRemplacement()).toBe('Son fichier ne se remplace plus : l’écriture libre EL2026-0003 cite ce fichier-là. '
      + 'L’écriture EL2026-0003 est d’un exercice validé : sa citation ne se retire plus, et le fichier reste celui-ci.')
    expect(remplacement()?.disabled).toBe(true)
    expect(within(volet()).queryByText(/retirez d’abord/)).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()
  })

  it('une écriture libre d’un autre dossier ne garde rien ici', async () => {
    poser(deux())
    citer('autre-dossier')
    monter('toutes')
    await ouvrir('ALPHA')
    expect(phraseDuVolet()).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('une sélection écarte la pièce citée, et la confirmation la NOMME sous la référence de l’écriture', async () => {
    poser(deux())
    citer()
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message).toMatch(/^Supprimer définitivement 1 pièce \?/)
    expect(message.endsWith(`Une pièce de la sélection reste, citée par une écriture libre :\n• facture-regularisee.pdf — ${PHRASE}`)).toBe(true)
    expect(message).not.toContain('secret')
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  // ELQ8Q1-Q2 (A) : une pièce citée aussi par le dossier permanent dit ses deux citations, dans la fiche et dans la sélection.
  it('citée aussi par le dossier permanent : la fiche et la sélection disent les deux citations, à la suite', async () => {
    const PERMANENT = 'Cette pièce est citée par le dossier permanent (bail) : elle ne se supprime plus, sauf avec son dossier.'
    poser(deux())
    citer()
    faux.parTable.dossier_permanent = [{
      id: 'e-1', dossier_id: 'dossier-de-test', nature: 'bail', titre: 'T', texte: null, piece_id: 'p-citee', document_id: null,
      fichier_id: null, empreinte: null, valable_du: null, valable_jusqu_au: null, remplace_id: null, retire_le: null,
      cree_le: '2026-01-01T00:00:00Z',
    }]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    await ouvrir('ALPHA')
    expect([...volet().querySelectorAll('.fiche-piece-figee')].map((e) => e.textContent)).toContain(`${PERMANENT} ${PHRASE}`)
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
    expect(message.endsWith('Une pièce de la sélection reste, citée par le dossier permanent et une écriture libre :\n'
      + `• facture-regularisee.pdf — ${PERMANENT} ${PHRASE}`)).toBe(true)
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('une sélection faite de la seule pièce citée ne demande rien, dit la phrase, et n’envoie rien', async () => {
    poser([deux()[0]])
    citer()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(alerte).toBe(PHRASE)
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.suppressions).toEqual([])
  })

  it('lues en partie, les écritures libres le disent, rien n’est dit cité, et le refus de la base se dit sous les mots de l’écran', async () => {
    poser(deux())
    citer()
    faux.muetApres = { ecritures_libres: 0 }
    faux.refusSuppression = 'update or delete on table "pieces" violates foreign key constraint "ecritures_libres_piece_citee_id_fkey" on table "ecritures_libres"'
    faux.codeRefusSuppression = '23503'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter('toutes')
    expect(await screen.findByText(/^Les écritures libres du dossier n'ont pas pu être lues en entier .*Une pièce citée par une écriture libre peut donc paraître supprimable/)).toBeTruthy()
    await ouvrir('ALPHA')
    expect(phraseDuVolet()).toBeNull()
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Supprimer' })) })
    expect(await within(volet()).findByText(/^Cette pièce est citée par une écriture libre du dossier : elle ne se supprime plus/)).toBeTruthy()
    expect(faux.suppressions).toEqual(['p-citee'])
  })

  // RA253-Q3 (A) : la base refuse de retirer le fichier d'une pièce citée (254) ; la fiche n'offre plus « Remplacer le fichier ».
  const remplacement = () => volet().querySelector<HTMLInputElement>('input#file')
  const phraseDuRemplacement = () => [...volet().querySelectorAll('.fiche-piece-figee')].map((e) => e.textContent ?? '')
    .find((t) => t.startsWith('Son fichier') || t.startsWith('Les écritures libres du dossier')) ?? null

  it('la fiche d’une pièce citée n’offre pas le remplacement de son fichier, et dit pourquoi ; une autre l’offre', async () => {
    poser(deux())
    citer()
    monter('toutes')
    await ouvrir('ALPHA')
    expect(phraseDuRemplacement()).toBe('Son fichier ne se remplace plus : l’écriture libre EL2026-0003 cite ce fichier-là. '
      + 'Pour le remplacer, retirez d’abord la citation de l’écriture, dans l’onglet Écritures.')
    expect(remplacement()?.disabled).toBe(true)

    await ouvrir('BETA')
    expect(phraseDuRemplacement()).toBeNull()
    expect(remplacement()?.disabled).toBe(false)
  })

  it('lues en partie, les écritures libres retiennent le remplacement de toute pièce, et la fiche le dit', async () => {
    poser(deux())
    citer()
    faux.muetApres = { ecritures_libres: 0 }
    monter('toutes')
    await ouvrir('BETA')
    expect(phraseDuRemplacement()).toMatch(/^Les écritures libres du dossier n’ont pas pu être lues en entier \(.*\) : son fichier ne se remplace pas/)
    expect(remplacement()?.disabled).toBe(true)
  })
})

// LA FICHE « FOURNISSEUR ÉTABLI HORS DE FRANCE » PART AVEC SA PIÈCE (ligne 28.5, e-reporting, étape e3) : la clé
// `pieces_hors_de_france.piece_id` est en cascade, toutes versions et ventilation comprises. La confirmation de la
// suppression d'une sélection la NOMME — et, lue en partie, dit qu'elle ne sait pas ce qu'elle emporte.
describe('PiecesTab — supprimer une sélection nomme les fiches « hors de France » emportées', () => {
  function ficheDe(pieceId: string, numero: string) {
    return {
      id: `f-${pieceId}`, dossier_id: 'dossier-de-test', piece_id: pieceId, remplace_id: null, numero, date_facture: '2026-03-01',
      type_document: '380', facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE',
      schema_identifiant: '0223', identifiant: 'IE1234567WA', nature: 'services', autoliquidation: true, date_operation: null,
      periode_debut: null, periode_fin: null, cree_par: null, cree_le: '2026-03-11T08:00:00Z', retire_le: null, retire_par: null,
    }
  }

  async function confirmation(): Promise<string> {
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[0]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
    return message
  }

  it('nomme la fiche de chaque pièce qui en a une', async () => {
    poser([piece({ id: 'p1' }), piece({ id: 'p2', tiers: 'AUTRE' })])
    faux.parTable.pieces_hors_de_france = [ficheDe('p1', 'INV-2026-0042')]
    const message = await confirmation()
    expect(message).toContain('Une pièce de la sélection a une fiche « fournisseur établi hors de France », supprimée avec sa pièce')
    expect(message).toContain('• la facture n° INV-2026-0042 du 01/03/2026 (Irlande)')
    expect(faux.suppressions).toEqual([])
  })

  it('ne dit rien d’une sélection sans fiche, et dit qu’elle ne sait pas sur une lecture partielle', async () => {
    poser([piece({ id: 'p1' })])
    expect(await confirmation()).not.toContain('hors de France')
    cleanup()
    vi.restoreAllMocks()
    poser([piece({ id: 'p1' })])
    faux.parTable.pieces_hors_de_france = [ficheDe('p1', 'INV-1'), ficheDe('p9', 'INV-9')]
    faux.muetApres = { pieces_hors_de_france: 1 }
    expect(await confirmation()).toContain('n’ont pas pu être lues en entier : une pièce de la sélection qui en a une la perd')
  })
})

// UNE PIÈCE DONT LA FICHE EST DÉCLARÉE À L'E-REPORTING NE SE SUPPRIME PLUS (ligne 28.5, étape e5c ; hypothèse E5-Q6,
// `garder_piece_declaree`) : la fiche de la pièce le dit sous les mots de la base et n'offre pas « Supprimer » ; la
// sélection l'écarte et la NOMME ; lues en partie, les déclarations ne disent rien d'elle — la confirmation le dit.
describe('PiecesTab — une pièce dont la fiche est déclarée à l’e-reporting', () => {
  const PHRASE = 'Cette pièce est déclarée à l\'e-reporting des achats du 01/10/2027 au 31/10/2027 : elle ne se supprime plus, sauf avec son dossier — une erreur se corrige par une déclaration rectificative de la période.'
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const deux = () => [
    piece({ id: 'p-declaree', tiers: 'ALPHA', statut: 'validee', nom_fichier: 'facture-logiciel.pdf' }),
    piece({ id: 'p-libre', tiers: 'BETA', statut: 'validee' }),
  ]
  function declarer(o: { dossier?: string; etat?: string; genre?: string } = {}) {
    const dossier = o.dossier ?? 'dossier-de-test'
    faux.parTable.pieces_hors_de_france = [{
      id: 'f-declaree', dossier_id: 'dossier-de-test', piece_id: 'p-declaree', remplace_id: null, numero: 'INV-1', date_facture: '2027-10-05',
      type_document: '380', facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE', schema_identifiant: '0223',
      identifiant: 'IE1234567WA', nature: 'services', autoliquidation: true, date_operation: null, periode_debut: null, periode_fin: null,
      cree_par: null, cree_le: '2027-10-06T08:00:00Z', retire_le: null, retire_par: null,
    }]
    faux.parTable.declarations_ereporting = [{
      id: 'dec-1', dossier_id: dossier, objet: 'achats', periode_debut: '2027-10-01', periode_fin: '2027-10-31', regime_id: 'r1',
      type_transmission: 'IN', remplace_id: null, canal: 'manuel', plateforme: 'Plateforme fictive', contenu: {}, empreinte: 'a'.repeat(64),
      nb_operations: 1, etat: o.etat ?? 'declaree', note: null, cree_par: null, cree_le: '2027-11-02T09:00:00Z',
    }]
    faux.parTable.declarations_ereporting_sources = [{ declaration_id: 'dec-1', dossier_id: dossier, genre: o.genre ?? 'fiche', source_id: 'f-declaree' }]
  }

  it('la fiche d’une pièce déclarée le dit sous les mots de la base, et n’offre pas « Supprimer »', async () => {
    poser(deux())
    declarer()
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).getByText(PHRASE)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Supprimer' })).toBeNull()
    // Le reste de la pièce se modifie toujours : seule la suppression est gardée.
    expect(within(volet()).getByRole('button', { name: 'Valider' })).toBeTruthy()
    await ouvrir('BETA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it.each([
    ['une déclaration remplacée', { etat: 'remplacee' }],
    ['une source qui n’est pas une fiche', { genre: 'facture' }],
  ])('%s ne retient pas la pièce', async (_nom, o) => {
    poser(deux())
    declarer(o)
    monter('toutes')
    await ouvrir('ALPHA')
    expect(within(volet()).queryByText(PHRASE)).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it('une sélection écarte la pièce déclarée, et la confirmation la NOMME avec la phrase de la base', async () => {
    poser(deux())
    declarer()
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return true })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 2]) })
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(message).toMatch(/^Supprimer définitivement 1 pièce \?/)
    expect(message).toContain(`Une pièce de la sélection reste, déclarée à l’e-reporting :\n• facture-logiciel.pdf — ${PHRASE}`)
    expect(faux.suppressions).toEqual(['p-libre'])
  })

  it('une sélection faite de la seule pièce déclarée ne demande rien, dit la phrase de la base, et n’envoie rien', async () => {
    poser([deux()[0]])
    declarer()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alerte = String(m ?? '') })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })

    expect(alerte).toBe(PHRASE)
    expect(confirmation).not.toHaveBeenCalled()
    expect(faux.suppressions).toEqual([])
  })

  it('lues en partie, les déclarations le disent : la base refusera, et dira pourquoi', async () => {
    poser(deux())
    declarer()
    faux.muetApres = { declarations_ereporting_sources: 0 }
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter('toutes')
    const cases = await screen.findAllByRole('checkbox')
    await act(async () => { fireEvent.click(cases[cases.length - 1]) })
    await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
    expect(message).toContain('n’ont pas pu être lues en entier : si la fiche de cette pièce est déclarée, l’application refuse de la supprimer.')
    expect(message).not.toContain('reste, déclarée')
  })
})

// LES PIÈCES ÉCARTÉES DE L'E-REPORTING, LUES PAR L'ONGLET POUR LA FICHE DE LA PIÈCE (étape e5c) : la fiche d'un achat en
// dollars sans fiche « hors de France » offre de l'écarter ; écartée, elle le dit et offre de la reprendre ; les écarts lus
// en partie, elle ne dit rien d'elle et le dit.
describe('PiecesTab — la fiche d’une pièce candidate à l’e-reporting', () => {
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  const enDollars = () => piece({ id: 'p-usd', tiers: 'NUAGE', devise: 'USD', montant_devise: 120, montant_ttc: 110, date_piece: '2027-10-02' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const ecartDe = (o: Record<string, unknown> = {}) => ({
    id: 'x1', dossier_id: 'dossier-de-test', piece_id: 'p-usd', motif: 'Fournisseur établi en France.', cree_par: null,
    cree_le: '2027-10-20T10:00:00Z', retire_le: null, retire_par: null, ...o,
  })

  it('une candidate, les écarts lus en entier : la fiche offre de l’écarter', async () => {
    poser([enDollars()])
    monter('toutes')
    await ouvrir('NUAGE')
    expect(within(volet()).getByRole('button', { name: 'Écarter de l’e-reporting…' })).toBeTruthy()
    expect(within(volet()).queryByText(/Écartée de l’e-reporting/)).toBeNull()
  })

  it('une pièce écartée le dit, avec son motif, et offre de la reprendre', async () => {
    poser([enDollars()])
    faux.parTable.pieces_ecartees_ereporting = [ecartDe()]
    monter('toutes')
    await ouvrir('NUAGE')
    expect(within(volet()).getByText(/Écartée de l’e-reporting/).closest('p')?.textContent).toContain('« Fournisseur établi en France. »')
    expect(within(volet()).getByRole('button', { name: 'Reprendre la pièce' })).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Écarter de l’e-reporting…' })).toBeNull()
  })

  it('des écarts lus en partie : la fiche le dit, n’offre ni l’écart ni la reprise', async () => {
    poser([enDollars()])
    faux.parTable.pieces_ecartees_ereporting = [ecartDe(), ecartDe({ id: 'x2', piece_id: 'autre' })]
    faux.muetApres = { pieces_ecartees_ereporting: 1 }
    monter('toutes')
    await ouvrir('NUAGE')
    expect(within(volet()).getByText(/Les pièces écartées de l’e-reporting n’ont pas pu être lues en entier/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Écarter de l’e-reporting…' })).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Reprendre la pièce' })).toBeNull()
  })

  it('écartée depuis la fiche, la pièce le dit aussitôt : les écarts sont relus par l’onglet', async () => {
    poser([enDollars()])
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    monter('toutes')
    await ouvrir('NUAGE')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Écarter de l’e-reporting…' })) })
    await act(async () => { fireEvent.change(within(volet()).getByLabelText('Ce que la vérification a établi'), { target: { value: 'Établi en France.' } }) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Écarter la pièce' })) })
    expect(await within(volet()).findByText(/Écartée de l’e-reporting/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Reprendre la pièce' })).toBeTruthy()
  })

  it('un achat en euros, sans signal, n’offre rien', async () => {
    poser([piece({ id: 'p-eur', tiers: 'LOCAL' })])
    monter('toutes')
    await ouvrir('LOCAL')
    expect(within(volet()).queryByRole('button', { name: 'Écarter de l’e-reporting…' })).toBeNull()
  })
})

// L'EXEMPLAIRE D'UNE FACTURE ÉMISE, À L'ÉCRAN (ligne 28.6, chantier EC-Q3, étape VF1b ; la base : VF1a). Ce que ces cas gardent
// et qu'aucun test du pont ne voit : la liste marque une pièce DÉSIGNÉE par le cabinet (« Facture émise F… », « Comptée deux
// fois » quand elle double sa jumelle) et la recherche la retrouve par le numéro de sa facture ; la fiche d'une pièce de vente
// désigne et défait — les factures validées lues en entier, le gel de la pièce lu, sinon aucun geste —, et la ligne comme la
// fiche prennent la désignation sans relire l'onglet ni déplacer la fiche ouverte. Données FICTIVES.
describe('PiecesTab — l’exemplaire d’une facture émise', () => {
  const D = 'dossier-de-test'
  const facture = (o: Record<string, unknown> = {}) => ({
    id: 'f1', dossier_id: D, statut: 'validee', type: 'facture', numero: 'F2026-0007', date_emission: '2026-03-14',
    emetteur_siret: '12345678900012', superpdp_invoice_id: null, tiers_nom: 'CLIENT FICTIF SAS', montant_ttc: 1200, ...o,
  })
  const vente = (o: Partial<Piece> = {}) => piece({ type_piece: 'vente', tiers: 'CLIENT FICTIF', nom_fichier: 'vente-0007.pdf', ...o })
  function poserVentes(pieces: Piece[], factures: unknown[] = [facture()]) {
    poser(pieces)
    faux.parTable.factures_emises = factures
    faux.parTable.transmissions_factures = []
  }
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  async function ouvrir(tiers: string) {
    const cellule = await screen.findByText(tiers, { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
  }
  const ligne = (tiers: string) => screen.getByText(tiers, { selector: 'td' }).closest('tr')!
  const choix = () => within(volet()).getByLabelText('Facture dont cette pièce est l’exemplaire') as HTMLSelectElement
  const sansGeste = () => {
    expect(within(volet()).queryByLabelText('Facture dont cette pièce est l’exemplaire')).toBeNull()
    expect(within(volet()).queryByRole('button', { name: /Désigner comme exemplaire|Défaire la désignation/ })).toBeNull()
  }

  describe('la liste', () => {
    it('une pièce désignée seule se marque « Facture émise F… », un exemplaire de la facture, désigné par le cabinet', async () => {
      poserVentes([vente({ id: 'p-pdf', facture_id: 'f1' }), piece({ id: 'p-achat', tiers: 'FOURNISSEUR' })])
      monter('toutes')
      const pastille = await screen.findByText('Facture émise F2026-0007')
      expect(pastille.className).toBe('badge badge-neutral')
      expect(pastille.getAttribute('title')).toContain('Cette pièce est un exemplaire de la facture F2026-0007 émise dans l’application')
      expect(pastille.getAttribute('title')).toContain('désignée comme son exemplaire.')
      expect(within(ligne('CLIENT FICTIF')).getByText('Facture émise F2026-0007')).toBe(pastille)
      expect(within(ligne('FOURNISSEUR')).queryByText(/Facture émise/)).toBeNull()
    })

    it('une jumelle doublée d’un PDF désigné se marque « Comptée deux fois » sur les deux pièces', async () => {
      poserVentes(
        [
          vente({ id: 'p-sync', tiers: 'CLIENT SYNCHRONISE', source: 'superpdp', superpdp_invoice_id: 4242, nom_fichier: 'super-pdp-0007.txt' }),
          vente({ id: 'p-pdf', facture_id: 'f1' }),
        ],
        [facture({ superpdp_invoice_id: 4242 })],
      )
      monter('toutes')
      const pastilles = await screen.findAllByText('Comptée deux fois')
      expect(pastilles).toHaveLength(2)
      expect(pastilles.every((p) => p.className === 'badge badge-danger')).toBe(true)
      expect(within(ligne('CLIENT FICTIF')).getByText('Comptée deux fois').getAttribute('title'))
        .toContain('La facture F2026-0007 émise dans l’application est portée par 2 pièces')
      expect(screen.queryByText(/Facture émise F2026-0007/)).toBeNull()
    })

    it('la recherche trouve le numéro de la facture d’une pièce désignée, comme celui d’une jumelle', async () => {
      poserVentes(
        [
          vente({ id: 'p-pdf', facture_id: 'f1' }),
          vente({ id: 'p-sync', tiers: 'AUTRE CLIENT', superpdp_invoice_id: 4243 }),
          piece({ id: 'p-achat', tiers: 'FOURNISSEUR' }),
        ],
        [facture(), facture({ id: 'f2', numero: 'F2026-0008', superpdp_invoice_id: 4243 })],
      )
      monter('toutes')
      await screen.findByText('FOURNISSEUR')
      const recherche = screen.getByLabelText(/^Fichier, tiers/)
      fireEvent.change(recherche, { target: { value: 'f2026-0007' } })
      expect(screen.getByText('CLIENT FICTIF', { selector: 'td' })).toBeTruthy()
      expect(screen.queryByText('AUTRE CLIENT', { selector: 'td' })).toBeNull()
      expect(screen.queryByText('FOURNISSEUR', { selector: 'td' })).toBeNull()
      fireEvent.change(recherche, { target: { value: 'f2026-0008' } })
      expect(screen.getByText('AUTRE CLIENT', { selector: 'td' })).toBeTruthy()
      expect(screen.queryByText('CLIENT FICTIF', { selector: 'td' })).toBeNull()
    })

    it('les factures émises lues en partie : aucune pièce désignée n’est marquée, et la fiche n’offre aucun geste', async () => {
      poserVentes([vente({ id: 'p-pdf', facture_id: 'f1' })], [facture(), facture({ id: 'f2', numero: 'F2026-0008' })])
      faux.muetApres = { factures_emises: 1 }
      monter('toutes')
      expect(await screen.findByText(/^Les factures émises du dossier et leurs transmissions n'ont pas pu être lues en entier/)).toBeTruthy()
      expect(screen.queryByText(/Comptée|Facture émise|À vérifier/)).toBeNull()
      await ouvrir('CLIENT FICTIF')
      expect(within(volet()).getByText(/^Les factures émises du dossier n’ont pas pu être lues en entier/)).toBeTruthy()
      sansGeste()
    })
  })

  describe('la fiche d’une pièce de vente', () => {
    it('désigne : le choix, la confirmation qui nomme, un appel ; la ligne et la fiche prennent la désignation sans relire l’onglet', async () => {
      poserVentes([vente({ id: 'p-pdf' }), piece({ id: 'p-achat', tiers: 'FOURNISSEUR' })])
      const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      // Une saisie en cours dans la fiche : le geste ne la touche pas.
      fireEvent.change(within(volet()).getByLabelText('Tiers (fournisseur / client)'), { target: { value: 'SAISIE EN COURS' } })
      expect(within(ligne('CLIENT FICTIF')).queryByText(/Facture émise/)).toBeNull()
      expect([...choix().options].map((o) => o.textContent)).toEqual([
        '— Choisir la facture —', expect.stringContaining('Facture F2026-0007 — 14/03/2026 — CLIENT FICTIF SAS'),
      ])
      const relecturesAvant = faux.relecturesDeLaPiece

      fireEvent.change(choix(), { target: { value: 'f1' } })
      await act(async () => { within(volet()).getByRole('button', { name: 'Désigner comme exemplaire' }).click() })

      expect(String(confirmation.mock.calls[0][0])).toContain('la facture F2026-0007')
      expect(String(confirmation.mock.calls[0][0])).toContain('CLIENT FICTIF SAS')
      expect(faux.rpcs).toEqual([{ nom: 'designer_exemplaire_facture', args: { p_dossier_id: D, p_piece_id: 'p-pdf', p_facture_id: 'f1' } }])
      // La pièce relue — sa marque par la fiche, sa ligne par l'onglet (étape VF6c : l'onglet ne recopie à la fiche que la
      // désignation, la déclaration se relit à part), une fois chacune —, la ligne marquée, la fiche passée à « Défaire » — et
      // la saisie en cours, intacte.
      expect(faux.relecturesDeLaPiece).toBe(relecturesAvant + 2)
      expect(within(ligne('CLIENT FICTIF')).getByText('Facture émise F2026-0007')).toBeTruthy()
      expect(within(volet()).getByText('Cette pièce est désignée comme l’exemplaire de la facture F2026-0007.')).toBeTruthy()
      expect(within(volet()).getByRole('button', { name: 'Défaire la désignation' })).toBeTruthy()
      expect((within(volet()).getByLabelText('Tiers (fournisseur / client)') as HTMLInputElement).value).toBe('SAISIE EN COURS')
    })

    // ÉTAPE VF6e : l'onglet recopie aussi la DÉCLARATION dans la fiche ouverte. Sa propre relecture refusée, la fiche ne
    // dirait plus la pièce déclarée que par l'onglet : sans la recopie, elle offrirait encore « Retirer la déclaration ».
    it('retirez la déclaration : l’onglet recopie la déclaration relue dans la fiche, même quand la relecture de la fiche échoue', async () => {
      poserVentes([vente({ id: 'p-formation', vente_hors_des_factures: true })])
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      monter('toutes')
      const marque = await screen.findByText('Vente hors des factures de l’application')
      expect(within(ligne('CLIENT FICTIF')).getByText('Vente hors des factures de l’application')).toBe(marque)
      expect(marque.className).toBe('badge badge-neutral')
      await ouvrir('CLIENT FICTIF')
      const retirer = await within(volet()).findByRole('button', { name: 'Retirer la déclaration' })
      // Le formulaire d'une pièce déclarée dit que sa nature ne change pas (la garde étendue) : le témoin de ce qu'elle porte.
      const NATURE = /^Cette pièce est déclarée vente hors des factures de l'application : elle reste une pièce de vente/
      const type = within(volet()).getByLabelText('Type') as HTMLSelectElement
      fireEvent.change(type, { target: { value: 'achat' } })
      expect(within(volet()).getByText(NATURE)).toBeTruthy()
      fireEvent.change(type, { target: { value: 'vente' } })
      faux.relecturesRefusees = 1
      await act(async () => { retirer.click() })
      expect(faux.rpcs).toEqual([{ nom: 'retirer_declaration_hors_des_factures', args: { p_dossier_id: D, p_piece_id: 'p-formation' } }])
      expect(within(ligne('CLIENT FICTIF')).queryByText('Vente hors des factures de l’application')).toBeNull()
      // La relecture de la fiche refusée, seule la recopie de l'onglet lui apprend que la pièce n'est plus déclarée.
      fireEvent.change(within(volet()).getByLabelText('Type'), { target: { value: 'achat' } })
      expect(within(volet()).queryByText(NATURE)).toBeNull()
    })

    it('défait : la confirmation nomme, un appel, la ligne perd sa marque et la fiche revient au choix', async () => {
      poserVentes([vente({ id: 'p-pdf', facture_id: 'f1' })])
      const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
      monter('toutes')
      await screen.findByText('Facture émise F2026-0007')
      await ouvrir('CLIENT FICTIF')
      await act(async () => { within(volet()).getByRole('button', { name: 'Défaire la désignation' }).click() })
      expect(String(confirmation.mock.calls[0][0])).toContain('la facture F2026-0007')
      expect(faux.rpcs).toEqual([{ nom: 'defaire_exemplaire_facture', args: { p_dossier_id: D, p_piece_id: 'p-pdf' } }])
      expect(screen.queryByText('Facture émise F2026-0007')).toBeNull()
      expect(choix().value).toBe('')
    })

    it('défaire le PDF d’une vente comptée deux fois : la confirmation dit que le double compte reste, et nomme l’autre pièce', async () => {
      poserVentes(
        [
          vente({ id: 'p-sync', tiers: 'CLIENT SYNCHRONISE', source: 'superpdp', superpdp_invoice_id: 4242, nom_fichier: 'super-pdp-0007.txt' }),
          vente({ id: 'p-pdf', facture_id: 'f1' }),
        ],
        [facture({ superpdp_invoice_id: 4242 })],
      )
      const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
      monter('toutes')
      await screen.findAllByText('Comptée deux fois')
      await ouvrir('CLIENT FICTIF')
      await act(async () => { within(volet()).getByRole('button', { name: 'Défaire la désignation' }).click() })
      const texte = String(confirmation.mock.calls[0][0])
      expect(texte).toContain('« super-pdp-0007.txt »')
      expect(texte).toContain('NE RETIRE PAS le double compte : les deux pièces continuent de compter la vente')
      expect(faux.rpcs).toEqual([])
    })

    it('un refus de la base se dit avec sa raison, et la pièce reste ce qu’elle était', async () => {
      poserVentes([vente({ id: 'p-pdf' })])
      faux.refusRpc = 'Facture introuvable dans ce dossier.'
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      fireEvent.change(choix(), { target: { value: 'f1' } })
      await act(async () => { within(volet()).getByRole('button', { name: 'Désigner comme exemplaire' }).click() })
      expect(within(volet()).getByText('Facture introuvable dans ce dossier.')).toBeTruthy()
      expect(within(ligne('CLIENT FICTIF')).queryByText(/Facture émise/)).toBeNull()
      expect(choix().value).toBe('f1')
    })

    it('la relecture de la pièce refusée : la fiche le dit, n’offre plus aucun geste, et la relit sur un clic', async () => {
      poserVentes([vente({ id: 'p-pdf' })])
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      fireEvent.change(choix(), { target: { value: 'f1' } })
      faux.refusRelecturePiece = 'lecture refusée par la base'
      await act(async () => { within(volet()).getByRole('button', { name: 'Désigner comme exemplaire' }).click() })
      expect(within(volet()).getAllByText(/La pièce n’a pas pu être relue après le dernier geste \(lecture refusée par la base\)/).length).toBeGreaterThan(0)
      sansGeste()
      faux.refusRelecturePiece = null
      await act(async () => { within(volet()).getByRole('button', { name: 'Relire la pièce' }).click() })
      expect(within(volet()).getByRole('button', { name: 'Défaire la désignation' })).toBeTruthy()
    })

    it('une réponse qui arrive pour une pièce quittée ne déplace pas la fiche : la ligne prend la désignation, la fiche ouverte reste', async () => {
      poserVentes([vente({ id: 'p-pdf' }), vente({ id: 'p-autre', tiers: 'AUTRE CLIENT', nom_fichier: 'vente-0008.pdf' })])
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      let liberer: () => void = () => {}
      faux.retenueRpc = new Promise<void>((resolve) => { liberer = resolve })
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      fireEvent.change(choix(), { target: { value: 'f1' } })
      await act(async () => { within(volet()).getByRole('button', { name: 'Désigner comme exemplaire' }).click() })
      await ouvrir('AUTRE CLIENT')
      expect(within(volet()).getByText('AUTRE CLIENT')).toBeTruthy()
      await act(async () => { liberer() })
      // La ligne de la première pièce est marquée ; la fiche ouverte est celle de la seconde, que rien ne désigne.
      expect(within(ligne('CLIENT FICTIF')).getByText('Facture émise F2026-0007')).toBeTruthy()
      expect(within(volet()).getByText('AUTRE CLIENT')).toBeTruthy()
      expect(within(volet()).queryByText('Cette pièce est désignée comme l’exemplaire de la facture F2026-0007.')).toBeNull()
      expect(within(volet()).getByRole('button', { name: 'Désigner comme exemplaire' })).toBeTruthy()
    })

    it('une pièce qui n’est pas une vente n’offre rien', async () => {
      poserVentes([piece({ id: 'p-achat', tiers: 'FOURNISSEUR' })])
      monter('toutes')
      await ouvrir('FOURNISSEUR')
      expect(within(volet()).queryByText('Exemplaire d’une facture émise')).toBeNull()
      sansGeste()
    })

    it('une pièce figée par un exercice validé le dit avant le clic, sous les mots de la base, et n’offre aucun geste', async () => {
      poserVentes([vente({ id: 'p-pdf', statut: 'validee', date_piece: '2025-12-30' })])
      faux.parTable.ecritures_brouillon = [{ id: 'ev-1', statut: 'validee', date: '2025-12-30', piece_id: 'p-pdf', immobilisation_id: null }]
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      expect(within(volet()).getByText("Cette pièce porte une écriture validée de l'exercice 2025 : sa désignation ne change plus.")).toBeTruthy()
      sansGeste()
    })

    it('les écritures validées lues en partie : on ne sait pas si la pièce est figée, aucun geste', async () => {
      poserVentes([vente({ id: 'p-pdf' })])
      faux.parTable.ecritures_brouillon = [
        { id: 'ev-1', statut: 'validee', date: '2025-12-30', piece_id: 'autre', immobilisation_id: null },
        { id: 'ev-2', statut: 'validee', date: '2025-12-31', piece_id: 'autre-2', immobilisation_id: null },
      ]
      faux.muetApres = { ecritures_brouillon: 1 }
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      expect(within(volet()).getByText(/faute de savoir si un exercice validé fige cette pièce, sa marque ne change pas d’ici/)).toBeTruthy()
      sansGeste()
    })

    it('un dossier sans facture validée : rien à désigner', async () => {
      poserVentes([vente({ id: 'p-pdf' })], [])
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      expect(within(volet()).getByText('Ce dossier n’a aucune facture émise validée : il n’y a rien à désigner.')).toBeTruthy()
      sansGeste()
    })

    it('une facture en brouillon ou d’un autre dossier ne se propose pas', async () => {
      poserVentes([vente({ id: 'p-pdf' })], [
        facture(), facture({ id: 'f-brouillon', statut: 'brouillon', numero: null }), facture({ id: 'f-ailleurs', dossier_id: 'autre', numero: 'F2026-0100' }),
      ])
      monter('toutes')
      await ouvrir('CLIENT FICTIF')
      expect([...choix().options].map((o) => o.value)).toEqual(['', 'f1'])
    })
  })
})

// LA CAISSE (ligne 26.6, étape C9b) : « Payée en espèces » se dit à part de « Rapprochée », qui dit un mouvement bancaire ; la
// caisse ne se lit que la migration en base et le dossier en trésorerie ; la fiche reçoit de quoi régler la pièce par la caisse.
describe('PiecesTab — une pièce payée en espèces', () => {
  const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const montrer = (modele: ModeleComptable | null) => render(
    <AvecExercicesValides>
      <FournisseurPanneauDroit>
        <AnneeProvider defaut="toutes">
          <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" ventesParLesFactures={false} modele={modele} assujettiTva={false} />
        </AnneeProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>
    </AvecExercicesValides>,
  )
  const ligneDe = async (tiers: string) => {
    const cellules = await screen.findAllByText(tiers)
    const ligne = cellules.map((c) => c.closest('tr')).find((tr) => tr !== null)
    if (!ligne) throw new Error(`Aucune ligne ne porte « ${tiers} »`)
    return ligne
  }
  const paiement = (id: string, pieceId: string, retire: string | null = null) => ({
    id, dossier_id: 'dossier-de-test', genre: 'paiement', date: '2026-03-12', montant: -120, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: pieceId, origine: 'cabinet', remplace_id: null, cree_le: '2026-03-12T08:00:00Z', cree_par: 'u',
    retire_le: retire, retire_par: null,
  })
  const caisseLue = (operations: unknown[]) => (dossierId: string) => ({
    dossierId, etat: 'lue',
    donnees: { operations, ouvertures: [], mouvements: [], especes: { etat: 'sans_objet' }, categories: [], piecesPayees: [] },
  })
  const preparer = () => {
    poser([
      piece({ id: 'p-esp', statut: 'validee', tiers: 'ESPECES' }), piece({ id: 'p-banque', statut: 'validee', tiers: 'BANQUE' }),
      piece({ id: 'p-libre', statut: 'validee', tiers: 'LIBRE' }), piece({ id: 'p-retire', statut: 'validee', tiers: 'RETIRE' }),
    ])
    faux.parTable.lignes_bancaires = [{ id: 'm1', piece_id: 'p-banque', date: '2026-03-15', montant: -120, statut: 'rapprochee', reglement_groupe: false }]
    caisseFaux.demandes = []
    caisseFaux.reponse = caisseLue([paiement('o1', 'p-esp'), paiement('o2', 'p-retire', '2026-03-13T08:00:00Z')])
  }

  it('le drapeau BAISSÉ : la caisse ne se lit pas, et aucune pièce n’est « payée en espèces »', async () => {
    caisseFaux.leve = false
    preparer()
    montrer(TRESORERIE)
    expect(within(await ligneDe('ESPECES')).getByText('Non rapprochée')).toBeTruthy()
    expect(screen.queryByText('Payée en espèces')).toBeNull()
    expect(caisseFaux.demandes).toEqual([])
  })

  it('levé, en trésorerie : la caisse se lit, et la pièce qu’elle paie se dit « Payée en espèces » — jamais « Rapprochée »', async () => {
    caisseFaux.leve = true
    preparer()
    try {
      montrer(TRESORERIE)
      const especes = await ligneDe('ESPECES')
      expect(await within(especes).findByText('Payée en espèces')).toBeTruthy()
      expect(within(especes).queryByText('Rapprochée')).toBeNull()
      expect(within(especes).queryByText('Non rapprochée')).toBeNull()
      expect(within(await ligneDe('BANQUE')).getByText('Rapprochée')).toBeTruthy()
      expect(within(await ligneDe('BANQUE')).queryByText('Payée en espèces')).toBeNull()
      expect(within(await ligneDe('LIBRE')).getByText('Non rapprochée')).toBeTruthy()
      // Un paiement retiré ne paie plus.
      expect(within(await ligneDe('RETIRE')).getByText('Non rapprochée')).toBeTruthy()
      expect(caisseFaux.demandes).toEqual([['dossier-de-test', false]])
    } finally {
      caisseFaux.leve = false
    }
  })

  it('levé, sans modèle ou en engagement : la caisse ne se lit pas', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      const { unmount } = montrer(null)
      expect(within(await ligneDe('ESPECES')).getByText('Non rapprochée')).toBeTruthy()
      unmount()
      cleanup()
      preparer()
      montrer({ ...TRESORERIE, mode: 'engagement' })
      expect(within(await ligneDe('ESPECES')).getByText('Non rapprochée')).toBeTruthy()
      expect(caisseFaux.demandes).toEqual([])
    } finally {
      caisseFaux.leve = false
    }
  })

  it('levé, la caisse lue en partie : le bandeau le dit, au lieu de laisser la pièce « non rapprochée » sans un mot', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      caisseFaux.reponse = (dossierId) => ({ dossierId, etat: 'incomplete', motif: 'les opérations de la caisse : lecture interrompue' })
      montrer(TRESORERIE)
      expect(await screen.findByText(/la caisse du dossier : les opérations de la caisse : lecture interrompue/)).toBeTruthy()
      expect(screen.queryByText('Payée en espèces')).toBeNull()
    } finally {
      caisseFaux.leve = false
    }
  })

  it('levé : la fiche de la pièce payée en espèces dit son paiement, et offre de la régler par la caisse', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      montrer(TRESORERIE)
      const cellule = await screen.findByText('ESPECES', { selector: 'td' })
      await act(async () => { fireEvent.click(cellule) })
      const section = await screen.findByRole('region', { name: 'Payée en espèces' })
      expect(section.textContent).toContain('Le paiement en espèces du 12/03/2026')
      expect(within(section).getByRole('button', { name: 'Régler par la caisse' })).toBeTruthy()
      // La pièce payée ne se supprime plus : la fiche le dit.
      expect(screen.getByText(/^Cette pièce est payée par la caisse : retire d’abord son paiement\. Elle ne se supprime pas pour autant/)).toBeTruthy()
    } finally {
      caisseFaux.leve = false
    }
  })
})

// RELECTURE DE C9B (ligne 26.6) — LA SUPPRESSION D'UNE SÉLECTION ne connaissait pas la pièce payée par la caisse. La fiche d'une
// pièce qu'un paiement cite n'offre plus « Supprimer » et dit pourquoi (`suppressionRetenueParLaCaisse`) ; « Supprimer la
// sélection » écartait, avant la confirmation, les pièces figées, citées par la révision et déclarées à l'e-reporting — pas celle
// qu'un paiement de la caisse cite. Elle partait donc à la base, qui la refusait (la clé `on delete restrict`, ou, quand sa
// contrepartie est au brouillon, la garde de l'écriture : « L'écriture d'une opération de caisse ne se modifie pas : retire
// l'opération, puis saisis-la de nouveau. », relevé sur une réplique — la mise à nul de `piece_id` par la clé du brouillon passe
// avant la clé de la caisse), et le bilan du lot disait cette phrase, qui ne nommait ni la caisse ni le remède. CORRIGÉ le
// 01/11/2026 (le défaut 3) : la caisse lue en entier, la sélection l'écarte et la nomme, sous la phrase de sa fiche ; seule, elle
// ne part pas ; et la garde de la base dit, sous 23503, « payée par la caisse : retirez d'abord son paiement » (caisseSuppression.sql,
// 11h à 11j).
describe('relecture C9b — supprimer une sélection qui porte une pièce payée par la caisse', () => {
  const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const paiement = {
    id: 'o1', dossier_id: 'dossier-de-test', genre: 'paiement', date: '2026-03-12', montant: -120, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: 'p-esp', origine: 'cabinet', remplace_id: null, cree_le: '2026-03-12T08:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  }
  const preparer = () => {
    poser([
      piece({ id: 'p-esp', statut: 'validee', tiers: 'ESPECES', nom_fichier: 'paye-en-especes.pdf' }),
      piece({ id: 'p-libre', statut: 'validee', tiers: 'LIBRE' }),
    ])
    caisseFaux.demandes = []
    caisseFaux.reponse = (dossierId: string) => ({
      dossierId, etat: 'lue',
      donnees: { operations: [paiement], ouvertures: [], mouvements: [], especes: { etat: 'sans_objet' }, categories: [], piecesPayees: [] },
    })
  }
  const montrer = () => render(
    <AvecExercicesValides>
      <FournisseurPanneauDroit>
        <AnneeProvider defaut="toutes">
          <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" ventesParLesFactures={false} modele={TRESORERIE} assujettiTva={false} />
        </AnneeProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>
    </AvecExercicesValides>,
  )

  it('témoin : la caisse est lue, et la pièce qu’elle paie se dit « Payée en espèces »', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      montrer()
      expect(await screen.findByText('Payée en espèces')).toBeTruthy()
    } finally {
      caisseFaux.leve = false
    }
  })

  it('la sélection écarte la pièce payée par la caisse avant la confirmation, comme une pièce figée ou citée, et la nomme', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
      montrer()
      expect(await screen.findByText('Payée en espèces')).toBeTruthy()
      const cases = await screen.findAllByRole('checkbox')
      await act(async () => { fireEvent.click(cases[cases.length - 2]) })
      await act(async () => { fireEvent.click(cases[cases.length - 1]) })
      await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
      expect(faux.suppressions).toEqual(['p-libre'])
      const texte = String(confirmation.mock.calls[0][0])
      expect(texte).toMatch(/^Supprimer définitivement 1 pièce \?/)
      expect(texte).toContain('Une pièce de la sélection reste, citée par un paiement de la caisse :\n• paye-en-especes.pdf — Cette pièce est payée par la caisse : retire d’abord son paiement.')
    } finally {
      caisseFaux.leve = false
    }
  })

  it('seule, la pièce payée par la caisse ne part pas : l’alerte dit la phrase de sa fiche, et rien n’est demandé', async () => {
    caisseFaux.leve = true
    try {
      preparer()
      const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
      const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
      montrer()
      expect(await screen.findByText('Payée en espèces')).toBeTruthy()
      const cases = await screen.findAllByRole('checkbox')
      // La pièce payée seule : la première des deux pièces de la liste.
      const ligneEspeces = cases.find((c) => c.closest('tr')?.textContent?.includes('ESPECES'))
      expect(ligneEspeces).toBeTruthy()
      await act(async () => { fireEvent.click(ligneEspeces!) })
      await act(async () => { (await screen.findByRole('button', { name: /Supprimer la sélection/ })).click() })
      expect(faux.suppressions).toEqual([])
      expect(confirmation).not.toHaveBeenCalled()
      // Seule, la phrase de sa fiche, et elle seule — pas la liste des pièces d'une sélection.
      expect(alerte).toHaveBeenCalledTimes(1)
      expect(String(alerte.mock.calls[0][0])).toMatch(/^Cette pièce est payée par la caisse : retire d’abord son paiement\. Elle ne se supprime pas pour autant/)
    } finally {
      caisseFaux.leve = false
    }
  })
})

// LE TRI PAR UN CLIC SUR L'EN-TÊTE (demande du cabinet du 16/11/2026, lib/triDesTableaux.ts).
describe('PiecesTab — le tri par un clic sur l’en-tête', () => {
  const tiersAffiches = () => [...document.querySelectorAll('tbody tr.clickable')]
    .map((tr) => tr.querySelector('td[data-libelle="Tiers"]')!.firstChild!.textContent)
  const enTete = (nom: string) => screen.getByRole('button', { name: new RegExp(`^${nom}`) })
  const th = (nom: string) => enTete(nom).closest('th')!
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  const titreFiche = () => within(volet()).queryByRole('heading', { level: 2 })?.textContent ?? null
  const trois = () => [
    piece({ id: 'p1', tiers: 'ALPHA', montant_ttc: 300, date_piece: '2026-03-01' }),
    piece({ id: 'p2', tiers: 'BETA', montant_ttc: 100, date_piece: '2026-03-02' }),
    piece({ id: 'p3', tiers: 'GAMMA', montant_ttc: 200, date_piece: '2026-03-03' }),
  ]

  it('croissant, puis décroissant, puis l’ordre d’origine, et aria-sort le dit', async () => {
    poser(trois())
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    const origine = tiersAffiches()
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('none')

    await act(async () => { fireEvent.click(enTete('Montant TTC')) })
    expect(tiersAffiches()).toEqual(['BETA', 'GAMMA', 'ALPHA'])
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('ascending')

    await act(async () => { fireEvent.click(enTete('Montant TTC')) })
    expect(tiersAffiches()).toEqual(['ALPHA', 'GAMMA', 'BETA'])
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('descending')

    await act(async () => { fireEvent.click(enTete('Montant TTC')) })
    expect(tiersAffiches()).toEqual(origine)
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('none')

    await act(async () => { fireEvent.click(enTete('Tiers')) })
    expect(tiersAffiches()).toEqual(['ALPHA', 'BETA', 'GAMMA'])
    expect(th('Tiers').getAttribute('aria-sort')).toBe('ascending')
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('none')
  })

  it('la fiche suit l’ordre TRIÉ : sa place et « suivant »', async () => {
    poser(trois())
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    await act(async () => { fireEvent.click(enTete('Montant TTC')) })
    await act(async () => { fireEvent.click(screen.getByText('BETA', { selector: 'td' })) })
    expect(titreFiche()).toBe('Justificatif 1 sur 3')
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Justificatif suivant' })) })
    expect(titreFiche()).toBe('Justificatif 2 sur 3')
    expect(within(volet()).getByText('GAMMA')).toBeTruthy()
  })

  it('« Tout sélectionner » prend les mêmes lignes quel que soit le tri', async () => {
    poser(trois())
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    await act(async () => { fireEvent.click(enTete('Tiers')) })
    await act(async () => { fireEvent.click(enTete('Tiers')) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tout sélectionner' })) })
    const cochees = [...document.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')].filter((c) => c.checked)
    expect(cochees).toHaveLength(3)
  })

  it('sous « À valider », la pièce non lue en tête est l’ORIGINE : un tri la remplace, le troisième clic la rétablit', async () => {
    poser([
      piece({ id: 'p1', tiers: 'ALPHA', montant_ttc: 300 }),
      piece({ id: 'p2', tiers: 'ZETA', montant_ttc: null }),
      piece({ id: 'p3', tiers: 'BETA', montant_ttc: 100 }),
    ])
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    await act(async () => { screen.getByRole('button', { name: 'À valider' }).click() })
    expect(tiersAffiches()[0]).toBe('ZETA')
    const origine = tiersAffiches()
    await act(async () => { fireEvent.click(enTete('Tiers')) })
    expect(tiersAffiches()).toEqual(['ALPHA', 'BETA', 'ZETA'])
    await act(async () => { fireEvent.click(enTete('Tiers')) })
    await act(async () => { fireEvent.click(enTete('Tiers')) })
    expect(tiersAffiches()).toEqual(origine)
  })

  it('le sélecteur « Trier par » du tableau replié trie de même, et revient à l’origine', async () => {
    poser(trois())
    monter('toutes')
    await screen.findByText('ALPHA', { selector: 'td' })
    const origine = tiersAffiches()
    const selecteur = screen.getByLabelText('Trier par') as HTMLSelectElement
    await act(async () => { fireEvent.change(selecteur, { target: { value: 'montant:decroissant' } }) })
    expect(tiersAffiches()).toEqual(['ALPHA', 'GAMMA', 'BETA'])
    expect(th('Montant TTC').getAttribute('aria-sort')).toBe('descending')
    await act(async () => { fireEvent.change(selecteur, { target: { value: '' } }) })
    expect(tiersAffiches()).toEqual(origine)
  })
})

// BOR6T-Q2 (A) : la Vue d'ensemble renvoie à la fiche d'un bordereau déjà déposé ; l'onglet l'ouvre une fois sa liste lue, rend
// la demande, et dit celle qu'il ne trouve pas. Une demande pour un autre dossier n'ouvre rien.
describe('PiecesTab — la fiche demandée par la Vue d’ensemble', () => {
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  function monterAvecDemande(demande: { dossierId: string; type: 'piece' | 'document'; id: string }, prise: () => void) {
    return render(
      <FournisseurPanneauDroit>
        <AnneeProvider defaut={2025}>
          <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" ventesParLesFactures={false} ficheDemandee={demande} onFicheDemandeePrise={prise} />
        </AnneeProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>,
    )
  }

  it('ouvre la fiche de la pièce demandée, même hors de l’exercice affiché, et rend la demande', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2026-03-01' }), piece({ id: 'p2', tiers: 'BETA', date_piece: '2026-03-02' })])
    const prise = vi.fn()
    monterAvecDemande({ dossierId: 'dossier-de-test', type: 'piece', id: 'p2' }, prise)
    await waitFor(() => expect(within(volet()).queryByRole('heading', { level: 2 })?.textContent).toBe('Justificatif hors de la liste affichée'))
    expect(within(volet()).getByText('BETA')).toBeTruthy()
    expect(prise).toHaveBeenCalledTimes(1)
  })

  it('dit la pièce introuvable, et n’ouvre rien pour un autre dossier ni pour un document', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2026-03-01' })])
    const prise = vi.fn()
    monterAvecDemande({ dossierId: 'dossier-de-test', type: 'piece', id: 'partie' }, prise)
    expect(await screen.findByText(/n’est pas dans la liste lue/)).toBeTruthy()
    cleanup()
    poser([piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2025-03-01' })])
    const autre = vi.fn()
    monterAvecDemande({ dossierId: 'autre-dossier', type: 'piece', id: 'p1' }, autre)
    await screen.findByText('ALPHA', { selector: 'td' })
    expect(autre).not.toHaveBeenCalled()
    expect(within(volet()).queryByRole('heading', { level: 2 })).toBeNull()
  })
})

// LE RENDU PAR TRANCHES (28/11/2026, lib/useTranchesDuTableau.ts) : sur une année réelle, seules les 200 premières lignes de la
// liste affichée se rendent. Ce qui ne doit JAMAIS suivre la tranche : la sélection, son nombre, « Tout sélectionner » et
// « précédent / suivant », qui portent sur la liste entière.
describe('PiecesTab — une année entière se rend par tranches, la sélection et la fiche portent sur toute la liste', () => {
  const nombreux = () => Array.from({ length: 250 }, (_, i) => piece({
    id: `p${i}`, tiers: `TIERS ${String(i).padStart(3, '0')}`, date_piece: '2026-03-10', storage_path: `dossier-de-test/p${i}.pdf`,
  }))
  const rendues = () => screen.queryAllByText(/^TIERS \d{3}$/, { selector: 'td' }).length

  it('rend 200 lignes, dit le reste, et la suite d’un clic', async () => {
    poser(nombreux())
    monter('toutes')
    await screen.findByText('TIERS 000', { selector: 'td' })
    expect(rendues()).toBe(200)
    const suite = screen.getByRole('button', { name: 'Afficher 50 lignes de plus (50 pas encore affichées)' })
    await act(async () => { fireEvent.click(suite) })
    expect(rendues()).toBe(250)
    expect(screen.queryByRole('button', { name: /lignes? de plus/ })).toBeNull()
  })

  it('« Tout sélectionner » prend les 250 pièces, pas les 200 rendues', async () => {
    poser(nombreux())
    monter('toutes')
    await screen.findByText('TIERS 000', { selector: 'td' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tout sélectionner' })) })
    expect(screen.getByRole('button', { name: 'Valider la sélection (250)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tout désélectionner' })).toBeTruthy()
  })

  it('« suivant » depuis la dernière ligne rendue mène à la suivante, rendue avec sa marque', async () => {
    poser(nombreux())
    monter('toutes')
    const derniere = await screen.findByText('TIERS 199', { selector: 'td' })
    await act(async () => { fireEvent.click(derniere) })
    const volet = screen.getByRole('complementary', { name: 'Panneau contextuel' })
    expect(within(volet).getByRole('heading', { level: 2 }).textContent).toBe('Justificatif 200 sur 250')
    await act(async () => { fireEvent.click(within(volet).getByRole('button', { name: 'Justificatif suivant' })) })
    expect(within(volet).getByRole('heading', { level: 2 }).textContent).toBe('Justificatif 201 sur 250')
    expect(screen.getByText('TIERS 200', { selector: 'td' }).closest('tr')!.className).toContain('ligne-ouverte')
  })
})

// LE FICHIER D'UNE PIÈCE QU'UN DOCUMENT DÉSIGNE ENCORE (relecture du 12/12/2026, le cas symétrique de celle du matin) :
// « C'est une facture » crée la pièce sur le MÊME chemin que le document, puis retire le document ; quand ce retrait échoue,
// les deux lignes désignent un seul fichier. Supprimer la pièce retirait ce fichier, et le document restait sans lui. Le
// fichier ne part plus que si aucun document du dossier ne le désigne, compté par la base ; un compte illisible le garde.
describe('PiecesTab — le fichier qu’un document du dossier désigne encore', () => {
  const PARTAGE = 'dossier-de-test/document-converti.pdf'
  const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
  const deuxPieces = () => [
    piece({ id: 'p-nee', tiers: 'NEE', storage_path: PARTAGE }),
    piece({ id: 'p-seule', tiers: 'SEULE', storage_path: 'dossier-de-test/seule.pdf' }),
  ]
  function documentResteSur(dossier = 'dossier-de-test') {
    faux.parTable.documents_divers = [{ id: 'd-reste', dossier_id: dossier, storage_path: PARTAGE }]
  }
  async function toutSupprimer() {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter('toutes')
    fireEvent.click(await screen.findByRole('button', { name: 'Tout sélectionner' }))
    await act(async () => { screen.getByRole('button', { name: /Supprimer la sélection/ }).click() })
  }

  it('la sélection garde le fichier qu’un document désigne encore, et retire celui de l’autre pièce', async () => {
    poser(deuxPieces())
    documentResteSur()
    await toutSupprimer()
    expect(faux.suppressions).toEqual(['p-nee', 'p-seule'])
    expect(faux.retraits).toEqual([['dossier-de-test/seule.pdf']])
  })

  it('la fiche garde le fichier qu’un document désigne encore', async () => {
    poser([piece({ id: 'p-nee', tiers: 'NEE', storage_path: PARTAGE })])
    documentResteSur()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter('toutes')
    const cellule = await screen.findByText('NEE', { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Supprimer' })) })
    await waitFor(() => expect(faux.suppressions).toEqual(['p-nee']))
    expect(faux.retraits).toEqual([])
  })

  it('un document d’un autre dossier ne garde rien ici', async () => {
    poser(deuxPieces())
    documentResteSur('autre-dossier')
    await toutSupprimer()
    expect(faux.retraits).toEqual([[PARTAGE], ['dossier-de-test/seule.pdf']])
  })

  // LOT 35 : deux PIÈCES sur un même chemin (une conversion d'avant la garde de « C'est une facture », ou recliquée après un
  // retrait refusé) : supprimer l'une retirait le fichier de l'autre. Les autres pièces du dossier se comptent aussi, après la
  // suppression de la ligne.
  it('la fiche garde le fichier qu’une autre pièce du dossier désigne encore', async () => {
    poser([piece({ id: 'p-nee', tiers: 'NEE', storage_path: PARTAGE }), piece({ id: 'p-jumelle', tiers: 'JUMELLE', storage_path: PARTAGE })])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter('toutes')
    const cellule = await screen.findByText('NEE', { selector: 'td' })
    await act(async () => { fireEvent.click(cellule) })
    await act(async () => { fireEvent.click(within(volet()).getByRole('button', { name: 'Supprimer' })) })
    await waitFor(() => expect(faux.suppressions).toEqual(['p-nee']))
    expect(faux.retraits).toEqual([])
  })

  it('la sélection des deux pièces sur un même chemin retire le fichier une fois, avec la dernière', async () => {
    poser([piece({ id: 'p-nee', tiers: 'NEE', storage_path: PARTAGE }), piece({ id: 'p-jumelle', tiers: 'JUMELLE', storage_path: PARTAGE })])
    await toutSupprimer()
    expect(faux.suppressions).toEqual(['p-nee', 'p-jumelle'])
    expect(faux.retraits).toEqual([[PARTAGE]])
  })

  it('un compte illisible garde le fichier, et le journal le dit', async () => {
    poser(deuxPieces())
    faux.lecturesRefusees = new Set(['documents_divers'])
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await toutSupprimer()
    expect(faux.retraits).toEqual([])
    expect(journal.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('le fichier reste au stockage'))).toHaveLength(2)
  })
})

// nl-15#1 : la ligne « N pièces à valider » du tableau de bord compte toutes les années et les pièces sans date. L'onglet, ouvert par
// elle, se met sur « À valider » et sur tous les exercices : les pièces comptées se voient sans autre geste. Une demande pour un autre
// dossier ne change rien.
describe('PiecesTab — les pièces à valider demandées par le tableau de bord', () => {
  function monterAvecDemande(dossierId: string, prise: () => void) {
    return render(
      <FournisseurPanneauDroit>
        <AnneeProvider defaut={2026}>
          <PiecesTab codeNaf={undefined} dossierId="dossier-de-test" ventesParLesFactures={false} aValiderDemandees={{ dossierId }} onAValiderPrises={prise} />
        </AnneeProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>,
    )
  }
  const lignes = () => [...document.querySelectorAll('td')].map((td) => td.textContent ?? '')

  it('les pièces à valider de janvier suivant et sans date se voient ; la validée, non', async () => {
    poser([
      piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2027-01-05' }),
      piece({ id: 'p2', tiers: 'BETA', date_piece: null }),
      piece({ id: 'p3', tiers: 'GAMMA', date_piece: '2026-03-01', statut: 'validee' }),
    ])
    const prise = vi.fn()
    monterAvecDemande('dossier-de-test', prise)
    await screen.findByText('ALPHA', { selector: 'td' })
    expect(lignes()).toContain('BETA')
    expect(lignes()).not.toContain('GAMMA')
    expect(prise).toHaveBeenCalledTimes(1)
  })

  it('une demande pour un autre dossier : l’exercice affiché reste, rien n’est pris', async () => {
    poser([piece({ id: 'p1', tiers: 'ALPHA', date_piece: '2027-01-05' }), piece({ id: 'p3', tiers: 'GAMMA', date_piece: '2026-03-01' })])
    const prise = vi.fn()
    monterAvecDemande('autre-dossier', prise)
    await screen.findByText('GAMMA', { selector: 'td' })
    expect(lignes()).not.toContain('ALPHA')
    expect(prise).not.toHaveBeenCalled()
  })
})
