import { phraseDuModuleFerme, phraseDuModuleIllisible } from '../lib/moduleFerme'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Layout from '../components/Layout'
import DossierDetail from './DossierDetail'
import { DOSSIER_FERME_PAR_LE_CABINET, POUR_OUVRIR_LE_DOSSIER } from '../lib/dossiersOuverts'
import { ModulesFournis, type EtatDesModules } from '../context/ModulesOuverts'
import { MOTS_DU_REFUS, TOUS_LES_MODULES } from '../lib/modulesDuCabinet'
import { prechargerLesOngletsDuDossier } from '../test/ongletsDuDossier'
import { PHRASE_DU_MORCEAU_PERIME } from '../lib/morceauPerime'

// La vraie page d'un dossier, montée dans la vraie coque. Deux choses que rien d'autre ne voit :
//
// — le CÂBLAGE de l'assistant : le bouton de l'en-tête existe, et il ouvre l'assistant de CE dossier
//   dans le panneau de droite (le comportement de l'assistant lui-même est gardé par
//   AssistantDossier.test.tsx) ;
// — l'IDENTITÉ du dossier. Cette page ne se remonte pas quand la barre latérale mène d'un dossier à
//   l'autre, et plusieurs onglets RECOPIENT l'identité au montage (le formulaire d'Informations) :
//   montés avec celle de l'ancien dossier, ou avec une identité vide, ils la garderaient, et le
//   premier « Enregistrer » l'écrirait sur le dossier affiché.

interface LigneDossier {
  id: string; nom: string; siret: string | null; assujetti_tva: boolean
  statut_tva: 'redevable' | 'franchise' | 'exonere' | null; article_exoneration: string | null; numero_tva_attribue: boolean
  tva_periodicite: 'mensuelle' | 'trimestrielle'; tva_sur_debits: boolean
  mode_comptable: 'tresorerie' | 'engagement'; compte_notes_de_frais: '455000' | '108000' | '467000'
  // L'identité légale (A5b2) : FACULTATIVE, comme dans `Dossier` — une ligne lue sans ces colonnes ne les porte pas.
  adresse?: string | null
  denomination_imprimee?: string | null; rcs_ville?: string | null; forme_juridique?: string | null; capital?: number | null
  // La bascule des ventes (VF2) : absente des lignes d'essai d'avant, donc jamais une bascule.
  ventes_par_les_factures?: boolean
  // La version que la base tient (VERS-Q1) et la profession détectée : absentes des lignes d'essai d'avant.
  updated_at?: string
  code_naf?: string | null; libelle_naf?: string | null
  // La nature des recettes que l'onglet Accès fixe (VERS2-Q1).
  categorie_recettes_client?: string | null
  // La première année tenue (NEUF3-Q3 (A)) : FACULTATIVE — une ligne lue d'avant la migration ne la porte pas.
  premiere_annee_tenue?: number | null
}

const faux = vi.hoisted(() => ({
  // LE DOSSIER CONSERVÉ (INAL5, 04/12/2026) : les conservations de chaque dossier, levées ou non ; leur lecture retenue jusqu'à
  // ce que le test la relâche, ou refusée ; et le nombre de lectures.
  conservations: {} as Record<string, { id: string; jusqu_au: string; levee_le: string | null }[]>,
  retenuesConservation: {} as Record<string, Promise<void>>,
  erreurConservation: null as string | null,
  lecturesConservation: 0,
  // Le drapeau `PREMIERE_ANNEE_TENUE_PREVUE`, joué par un accesseur : baissé, sauf mention contraire.
  premiereAnneePrevue: false,
  dossiers: {} as Record<string, LigneDossier>,
  // Lecture retenue jusqu'à ce que le test la relâche : c'est ce qui décide quelle réponse arrive
  // la première.
  retenuesIdentite: {} as Record<string, Promise<void>>,
  erreurIdentite: null as { message: string; code?: string } | null,
  // Les dates des pièces de chaque dossier, d'où la page tire ses exercices ; leur lecture peut elle
  // aussi être retenue.
  datesPieces: {} as Record<string, string[]>,
  retenuesAnnees: {} as Record<string, Promise<void>>,
  // Les dates des à-nouveaux d'une balance reprise, par dossier (la sixième source des années).
  datesANouveaux: {} as Record<string, string[]>,
  // Les dates des soldes reportés qu'une validation écrit, par dossier : le 1er janvier de l'exercice qu'ils ouvrent.
  datesSoldesReportes: {} as Record<string, string[]>,
  // Les exercices marqués clos par l'onglet Clôture (`exercices_clotures`), par dossier ; leur lecture refusée à la demande (JANV-Q1).
  clotures: {} as Record<string, number[]>,
  erreurClotures: null as string | null,
  erreurAnnees: null as string | null,
  // Les ventes facturées de chaque dossier (étape VF8g), d'où la page tire aussi ses exercices : les factures (validées ou
  // non, sources ou non) et les encaissements (retirés ou non, d'une facture source ou non). Le faux client APPLIQUE les
  // filtres de la page sur ces deux tables : un filtre oublié ferait paraître une année qui n'a rien d'une vente facturée.
  // Une lecture d'une de ces deux tables se refuse à la demande.
  factures: {} as Record<string, { id: string; date_emission: string; date_prestation: string | null; statut: string; source_de_la_vente: boolean }[]>,
  encaissements: {} as Record<string, { id: string; date_encaissement: string; retire_le: string | null; factures_emises: { source_de_la_vente: boolean } }[]>,
  refusVentes: null as { table: string; message: string } | null,
  // La mise à jour d'un dossier (le code NAF détecté), retenue puis refusée à la demande.
  retenueMaj: null as Promise<void> | null,
  erreurMaj: null as { message: string } | null,
  // VERS-Q2 : les filtres de la dernière mise à jour d'un dossier, et les versions que la base y pose.
  filtresMaj: [] as [string, unknown][],
  versions: 0,
  // La réponse de l'onglet TVA (doublé) à un changement de statut, retenue à la demande, et le nombre de celles
  // qui sont arrivées : c'est ce qui prouve qu'une réponse tardive est bien parvenue à la page.
  retenueStatut: null as Promise<void> | null,
  statutsRendus: 0,
  // Les exercices validés de chaque dossier (ExercicesValidesContext), leur lecture retenue ou refusée à la demande,
  // et le nombre de fois qu'elle a eu lieu.
  valides: {} as Record<string, number[]>,
  retenuesValides: {} as Record<string, Promise<void>>,
  erreurValides: null as string | null,
  lecturesValides: 0,
  // Le plan comptable de chaque dossier (`plan_du_dossier`, ligne 43, étape PC3) : celui qui est posé, sinon le défaut de
  // chaque rôle ; sa lecture retenue ou refusée à la demande, des rôles retirés de la réponse, et le nombre de lectures.
  plans: {} as Record<string, Record<string, string>>,
  retenuesPlan: {} as Record<string, Promise<void>>,
  erreurPlan: null as string | null,
  rolesAbsents: [] as string[],
  lecturesPlan: 0,
  // LES DOSSIERS QUE LE CABINET OUVRE AU COMPTE (23Q2Q2Q1-Q1) : ses accès client (`memberships`, dont la lecture filtre le
  // compte, et le faux client APPLIQUE ce filtre), et l'ouverture de chaque dossier (`admin_du_dossier`) — vraie par défaut, le
  // compte étant le chef du cabinet ; fausse pour un dossier qu'il ne lit que par un accès client ; refusée à la demande ; sa
  // lecture retenue à la demande, et leur nombre. Comme la base, le plan d'un dossier qu'il n'ouvre pas se refuse (42501).
  acces: [] as { id: string; user_id: string; dossier_id: string }[],
  ouvertures: {} as Record<string, boolean | { erreur: string }>,
  retenuesOuverture: {} as Record<string, Promise<void>>,
  lecturesOuverture: 0,
  // LES MODULES DU CABINET DU DOSSIER (OPT3-Q1 (A)) : ce que `modules_ouverts_du_dossier` rend pour chaque dossier (tous par
  // défaut), refusé à la demande ; sa lecture retenue à la demande, et les dossiers lus, dans l'ordre.
  modules: {} as Record<string, readonly string[] | { erreur: string }>,
  retenuesModules: {} as Record<string, Promise<void>>,
  // LE MORCEAU DE L'ONGLET SUPPLÉMENTS (07/12/2026) : son import retenu jusqu'à ce que le test le relâche, puis son écran levant,
  // à la demande, l'erreur d'un morceau périmé (le doublé arrive, c'est son rendu qui lève : vitest enveloppe l'erreur d'une
  // fabrique de `vi.mock`, dont le message ne serait plus celui du navigateur).
  retenueSupplements: null as Promise<void> | null,
  supplementsPerime: false,
  lecturesModules: [] as string[],
  // Le drapeau `OPTIONS_DES_CABINETS_PREVUES`, joué par un accesseur : baissé, sauf mention contraire.
  optionsPrevues: false,
}))

vi.mock('../lib/modulesDuCabinet', async (original) => {
  const vrai = await original<typeof import('../lib/modulesDuCabinet')>()
  return { ...vrai, get OPTIONS_DES_CABINETS_PREVUES() { return faux.optionsPrevues } }
})
// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A)) : le drapeau de sa migration, joué dans ses deux états.
vi.mock('../lib/premiereAnneeTenue', async (original) => ({
  ...(await original<typeof import('../lib/premiereAnneeTenue')>()),
  get PREMIERE_ANNEE_TENUE_PREVUE() { return faux.premiereAnneePrevue },
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    // Le plan effectif d'un dossier, un rôle par ligne dans l'ordre du catalogue, comme la base le rend.
    rpc: (nom: string, args: { p_dossier_id: string }) => {
      const identifiant = args.p_dossier_id
      if (nom === 'modules_ouverts_du_dossier') {
        faux.lecturesModules.push(identifiant)
        return (faux.retenuesModules[identifiant] ?? Promise.resolve()).then(async () => {
          const reponse = faux.modules[identifiant] ?? (await import('../lib/modulesDuCabinet')).TOUS_LES_MODULES
          return 'erreur' in reponse ? { data: null, error: { message: reponse.erreur } } : { data: [...reponse], error: null }
        })
      }
      if (nom === 'admin_du_dossier') {
        faux.lecturesOuverture++
        return (faux.retenuesOuverture[identifiant] ?? Promise.resolve()).then(() => {
          const reponse = faux.ouvertures[identifiant] ?? true
          return typeof reponse === 'object' ? { data: null, error: { message: reponse.erreur } } : { data: reponse, error: null }
        })
      }
      faux.lecturesPlan++
      return (faux.retenuesPlan[identifiant] ?? Promise.resolve())
        .then(() => import('../test/rolesDeLaBase'))
        .then(({ ROLES_DE_LA_BASE }) => {
          if (nom !== 'plan_du_dossier') return { data: null, error: { message: `fonction inconnue du faux client : ${nom}` } }
          if (faux.ouvertures[identifiant] === false) return { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } }
          if (faux.erreurPlan) return { data: null, error: { message: faux.erreurPlan } }
          const plan = faux.plans[identifiant]
          return {
            data: ROLES_DE_LA_BASE.filter((r) => !faux.rolesAbsents.includes(r.role)).map((r) => ({
              role: r.role, compte: plan?.[r.role] ?? r.compteDefaut, libelle: r.libelleDefaut,
              prefixe_auxiliaire: r.prefixeAuxiliaireDefaut, origine: plan ? 'dossier' : 'application',
            })),
            error: null,
          }
        })
    },
    from: (table: string) => {
      let unique = false
      let maj = false
      let valeursMaj: Record<string, unknown> = {}
      const egalites: [string, unknown][] = []
      let id = ''
      let dossierId = ''
      // Les filtres des ventes facturées, appliqués : `.eq` (un chemin pointé suit la jointure) et `.is(colonne, null)`.
      const filtres: ((ligne: Record<string, unknown>) => boolean)[] = []
      const valeurDe = (ligne: Record<string, unknown>, chemin: string) =>
        chemin.split('.').reduce<unknown>((v, cle) => (v as Record<string, unknown> | undefined)?.[cle], ligne)
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        update: (valeurs: Record<string, unknown>) => { maj = true; valeursMaj = valeurs; return chaine },
        eq: (colonne: string, valeur: unknown) => {
          egalites.push([colonne, valeur])
          if (colonne === 'id') id = valeur as string
          if (colonne === 'dossier_id') dossierId = valeur as string
          else filtres.push((l) => valeurDe(l, colonne) === valeur)
          return chaine
        },
        is: (colonne: string, valeur: null) => {
          if (valeur !== null) throw new Error(`forme inconnue du faux client : is(${colonne}, ${String(valeur)})`)
          filtres.push((l) => valeurDe(l, colonne) == null)
          return chaine
        },
        not: () => chaine,
        order: () => chaine,
        range: () => chaine,
        single: () => { unique = true; return chaine },
        // La mise à jour d'un dossier (la profession détectée) : ses filtres d'égalité S'APPLIQUENT — la version retenue
        // (VERS-Q2) comprise —, la base y pose une version neuve, et la ligne écrite la rend.
        maybeSingle: async () => {
          if (table !== 'dossiers' || !maj) throw new Error(`forme inconnue du faux client : maybeSingle sur ${table}`)
          faux.filtresMaj = [...egalites]
          await (faux.retenueMaj ?? Promise.resolve())
          if (faux.erreurMaj) return { data: null, error: faux.erreurMaj }
          const ligne = faux.dossiers[id] as unknown as Record<string, unknown> | undefined
          if (!ligne || !egalites.every(([c, v]) => ligne[c] === v)) return { data: null, error: null }
          faux.versions += 1
          const ecrite: Record<string, unknown> = { ...ligne, ...valeursMaj, updated_at: `2026-11-30T10:00:0${faux.versions}Z` }
          faux.dossiers[id] = ecrite as unknown as LigneDossier
          return { data: { id, updated_at: ecrite.updated_at, categorie_recettes_client: ecrite.categorie_recettes_client ?? null }, error: null }
        },
        then: (suite: (r: unknown) => unknown) => {
          if (table === 'dossiers' && maj) {
            return (faux.retenueMaj ?? Promise.resolve()).then(() => ({ data: null, error: faux.erreurMaj })).then(suite)
          }
          if (table === 'dossiers' && unique) {
            const identifiant = id
            return (faux.retenuesIdentite[identifiant] ?? Promise.resolve()).then(() => (
              faux.erreurIdentite
                ? { data: null, error: faux.erreurIdentite }
                : { data: faux.dossiers[identifiant] ?? null, error: null }
            )).then(suite)
          }
          if (table === 'dossiers') {
            const liste = Object.values(faux.dossiers).map((d) => ({ id: d.id, nom: d.nom }))
            return Promise.resolve({ data: liste, error: null, count: liste.length }).then(suite)
          }
          if (table === 'exercices_valides') {
            faux.lecturesValides++
            const identifiant = dossierId
            const lignes = (faux.valides[identifiant] ?? []).map((annee) => ({ dossier_id: identifiant, annee }))
            return (faux.retenuesValides[identifiant] ?? Promise.resolve())
              .then(() => (faux.erreurValides
                ? { data: null, error: { message: faux.erreurValides }, count: null }
                : { data: lignes, error: null, count: lignes.length }))
              .then(suite)
          }
          // Les trois lectures d'années : les dates des pièces du dossier, rien côté relevés et
          // écritures.
          if (table === 'pieces') {
            const pieces = (faux.datesPieces[dossierId] ?? []).map((date, i) => ({ id: `p${i}`, date_piece: date }))
            return (faux.retenuesAnnees[dossierId] ?? Promise.resolve())
              .then(() => (faux.erreurAnnees
                ? { data: null, error: { message: faux.erreurAnnees }, count: null }
                : { data: pieces, error: null, count: pieces.length }))
              .then(suite)
          }
          if (table === 'exercices_clotures') {
            const lignes = (faux.clotures[dossierId] ?? []).map((annee) => ({ annee }))
            return Promise.resolve(faux.erreurClotures
              ? { data: null, error: { message: faux.erreurClotures } }
              : { data: lignes, error: null }).then(suite)
          }
          if (table === 'a_nouveaux') {
            const lignes = (faux.datesANouveaux[dossierId] ?? []).map((date, i) => ({ id: `an${i}`, date }))
            return Promise.resolve({ data: lignes, error: null, count: lignes.length }).then(suite)
          }
          if (table === 'soldes_reportes') {
            const lignes = (faux.datesSoldesReportes[dossierId] ?? []).map((date, i) => ({ id: `sr${i}`, date }))
            return Promise.resolve({ data: lignes, error: null, count: lignes.length }).then(suite)
          }
          if (table === 'conservations_des_dossiers') {
            faux.lecturesConservation++
            const identifiant = dossierId
            return (faux.retenuesConservation[identifiant] ?? Promise.resolve())
              .then(() => {
                const lignes = faux.conservations[identifiant] ?? []
                return faux.erreurConservation
                  ? { data: null, error: { message: faux.erreurConservation }, count: null }
                  : { data: lignes, error: null, count: lignes.length }
              })
              .then(suite)
          }
          if (table === 'memberships') {
            const lignes = (faux.acces as unknown as Record<string, unknown>[]).filter((l) => filtres.every((f) => f(l)))
            return Promise.resolve({ data: lignes, error: null, count: lignes.length }).then(suite)
          }
          if (table === 'factures_emises' || table === 'encaissements_factures') {
            const toutes = ((table === 'factures_emises' ? faux.factures[dossierId] : faux.encaissements[dossierId]) ?? []) as unknown as Record<string, unknown>[]
            const lignes = toutes.filter((l) => filtres.every((f) => f(l)))
            return Promise.resolve(faux.refusVentes?.table === table
              ? { data: null, error: { message: faux.refusVentes.message }, count: null }
              : { data: lignes, error: null, count: lignes.length }).then(suite)
          }
          return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
        },
      })
      return chaine
    },
  },
}))

// Les onglets sont doublés : ils ont leurs propres tests, et les monter ici ferait dépendre ce test-ci
// de toutes leurs lectures. Le double d'Informations fait ce que fait le vrai : il RECOPIE le SIRET
// reçu au montage, et ne le relit plus ensuite.
// La vue d'ensemble reçoit elle aussi le statut TVA : elle compte les recettes affectées d'un dossier
// assujetti (lib/affectationBanque.ts) et les pièces au montant retenu (lib/montantRetenu.ts).
// Elle lit aussi la frontière de validation du dossier, que la page lui fournit (ExercicesValidesContext) : le
// double la montre.
vi.mock('./dossier/ChecklistTab', async () => {
  const { useExercicesValides } = await import('../context/ExercicesValidesContext')
  return {
    default: function DoubleVueDEnsemble({ assujettiTva, statutTva, modele, premiereAnneeTenue }: {
      assujettiTva: boolean; statutTva: string | null; modele: { plan: { banque: string } }; premiereAnneeTenue: number | null
    }) {
      const { frontiere } = useExercicesValides()
      return (
        <>
          <p>Vue d’ensemble du dossier</p>
          <p>Vue d’ensemble — TVA {assujettiTva ? 'assujetti' : 'exonéré'}</p>
          <p>Vue d’ensemble — statut {statutTva ?? 'à préciser'}</p>
          <p>Vue d’ensemble — frontière {frontiere ?? 'aucune'}</p>
          <p>Vue d’ensemble — banque {modele.plan.banque}</p>
          {/* NEUF3-Q3 (A) : la première année tenue que la page PASSE à la règle de l'exercice précédent — nulle quand le cabinet ne l'a pas dite. */}
          <p>Vue d’ensemble — première année {premiereAnneeTenue ?? 'non dite'}</p>
        </>
      )
    },
  }
})
// La révision reçoit, comme la Vue d'ensemble, la première année tenue du dossier (NEUF3-Q3 (A)) : elle réclame l'exercice précédent
// par la même règle. Doublée : aucun test de cette page n'ouvre son onglet, et l'écran réel lit trop de tables pour s'y monter.
vi.mock('./dossier/RevisionTab', () => ({
  default: ({ premiereAnneeTenue }: { premiereAnneeTenue: number | null }) => (
    <p>Révision — première année {premiereAnneeTenue ?? 'non dite'}</p>
  ),
}))
// Les justificatifs reçoivent le SIRET du dossier : la fenêtre « Plateforme du client » en tire le SIREN sans lequel
// elle ne sait pas à quel dossier une facture reçue est adressée (lib/receptionPlateforme.ts). Le double le montre.
// Le double porte le rappel d'un dépôt (`useRelectureDesAnnees`) : le vrai l'appelle après chaque pièce déposée ou reçue.
vi.mock('./dossier/PiecesTab', async () => {
  const { useRelectureDesAnnees } = await import('../context/AnneeContext')
  return {
    default: function DoubleJustificatifs({ dossierSiret }: { dossierSiret?: string | null }) {
      const relireLesAnnees = useRelectureDesAnnees()
      return (
        <>
          <p>Liste des justificatifs</p>
          <p>Justificatifs — SIRET {dossierSiret ?? '(aucun)'}</p>
          <button type="button" onClick={relireLesAnnees}>Déposer une pièce (double)</button>
        </>
      )
    },
  }
})
// Factures propose la mention de TVA d'une facture et refuse une ligne taxée selon le statut du dossier
// (lib/statutTva.ts) : doublé pour montrer le statut et l'article qu'il REÇOIT.
vi.mock('./dossier/FacturesTab', () => ({
  default: ({ statutTva, articleExoneration, numeroTvaAttribue, reglageDesVentes }: {
    statutTva: string | null; articleExoneration: string | null; numeroTvaAttribue: boolean; reglageDesVentes: unknown
  }) => (
    <p>
      Factures — statut {statutTva ?? 'à préciser'} — {articleExoneration ?? 'sans article'}
      {' '}— {numeroTvaAttribue ? 'numéro de TVA' : 'sans numéro de TVA'}
      <span data-testid="reglage-des-ventes">{JSON.stringify(reglageDesVentes)}</span>
    </p>
  ),
}))
vi.mock('./dossier/InformationsTab', async () => {
  const { useState } = await import('react')
  return {
    default: function InformationsDouble({
      dossierSiret, dossierAdresse, dossierDenomination, dossierRcsVille, dossierFormeJuridique, dossierCapital, modele, onIdentiteUpdated,
      onReglageUpdated, dossierPremiereAnneeTenue, onPremiereAnneeTenueUpdated, versionDuDossier, onDepartEcrit,
    }: {
      dossierSiret: string | null
      dossierAdresse: string | null
      dossierDenomination: string | null | undefined
      dossierRcsVille: string | null | undefined
      dossierFormeJuridique: string | null | undefined
      dossierCapital: number | null | undefined
      modele: { mode: string; compteNotesDeFrais: string }
      onIdentiteUpdated: (identite: Record<string, unknown>) => void
      onReglageUpdated: (dossierId: string, reglage: { ventes_par_les_factures: boolean; ventes_par_les_factures_depuis: string | null }) => void
      dossierPremiereAnneeTenue: number | null | undefined
      onPremiereAnneeTenueUpdated: (modification: { premiere_annee_tenue: number | null; updated_at?: string }) => void
      versionDuDossier: string | null
      onDepartEcrit: () => void
    }) {
      const [siret] = useState(dossierSiret ?? '')
      // Ce que la page PASSE : une colonne que la lecture n'a pas portée arrive `undefined` (dite « non lue »), jamais nulle.
      const dit = (v: unknown) => (v === undefined ? 'non lue' : v === null ? '(vide)' : String(v))
      return (
        <>
          <p>Formulaire d’identité — SIRET {siret || '(vide)'}</p>
          <p>Informations — {modele.mode} — {modele.compteNotesDeFrais}</p>
          {/* NEUF3-Q3 (A) : la colonne telle que la lecture l'a portée, la version du dossier lu, et le geste de la carte — la
              colonne et la version que la base a RENDUES, que la page fusionne dans CE dossier. */}
          <p>Première année tenue — {dit(dossierPremiereAnneeTenue)} — version {versionDuDossier ?? '(aucune)'}</p>
          <button onClick={() => onPremiereAnneeTenueUpdated({ premiere_annee_tenue: 2027, updated_at: '2026-12-03T09:00:00Z' })}>
            Dire 2027 (double)
          </button>
          <p>
            Identité légale — {dit(dossierDenomination)} — {dit(dossierRcsVille)} — {dit(dossierFormeJuridique)} — {dit(dossierCapital)}
            {' '}— adresse {dit(dossierAdresse)} — SIRET passé {dit(dossierSiret)}
          </p>
          {/* Les six valeurs que la base a RENDUES après l'écriture : la page les fusionne dans le dossier lu. */}
          <button onClick={() => onIdentiteUpdated({
            siret: '33333333333333', adresse: '3 rue du Double', denomination_imprimee: 'Rendue', rcs_ville: 'Nantes',
            forme_juridique: '5710', capital: 1500.5,
          })}>Écrire l’identité (double)</button>
          <button onClick={() => onIdentiteUpdated({ siret: '44444444444444', adresse: null })}>Écrire le SIRET seul (double)</button>
          {/* La source des ventes que la base a RENDUE après la bascule (carte « Source des ventes », étape VF8b), avec le
              dossier écrit : la page la fusionne dans CE dossier-là. */}
          {/* La carte du départ : la conservation de d1 posée en base, puis le geste rendu à la page. */}
          <button onClick={() => {
            faux.conservations.d1 = [{ id: 'c1', jusqu_au: '2035-12-31', levee_le: null }]
            onDepartEcrit()
          }}>Conserver d1 (double)</button>
          <button onClick={() => onReglageUpdated('d1', { ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2026-10-26T09:15:00+00:00' })}>
            Basculer d1 (double)
          </button>
        </>
      )
    },
  }
})
// Les quatre onglets dont un montant dépend du statut TVA du dossier (voir lib/montantRetenu.ts) :
// doublés pour lire le statut qu'ils RECOIVENT, c'est-à-dire le câblage de la page.
// Trois d'entre eux reçoivent aussi le modèle comptable (lib/engagement.ts) : le double le montre.
const doubleTva = vi.hoisted(() => (onglet: string) => ({
  // L'onglet reçoit le mode seul, ou le modèle entier (Statistiques, depuis la quatrième tranche de PC3).
  default: ({ assujettiTva, modeComptable, modele }: { assujettiTva: boolean; modeComptable?: string; modele?: { mode: string } }) => (
    <>
      <p>{onglet} — TVA {assujettiTva ? 'assujetti' : 'exonéré'}</p>
      {(modeComptable ?? modele?.mode) && <p>{onglet} — modèle {modeComptable ?? modele?.mode}</p>}
    </>
  ),
}))
// L'onglet Écritures règle le modèle comptable du dossier : doublé pour montrer celui qu'il REÇOIT et
// rendre un changement à la page, qui doit le faire voir dans son badge.
vi.mock('./dossier/EcrituresTab', () => ({
  default: ({ modele, onModeleUpdated }: {
    modele: { mode: string; compteNotesDeFrais: string }
    onModeleUpdated: (m: { mode_comptable?: 'tresorerie' | 'engagement' }) => void
  }) => (
    <>
      <p>Écritures — {modele.mode} — {modele.compteNotesDeFrais}</p>
      <button onClick={() => onModeleUpdated({ mode_comptable: 'engagement' })}>Passer en engagement</button>
    </>
  ),
}))
// Clôture valide un exercice : elle reçoit le modèle ENTIER — la validation juge l'écriture d'un virement
// personnel et d'un forfait sur le compte du dirigeant qu'il désigne — et la navigation, vers l'écran où lever
// chaque préalable.
// La double de Clôture choisit aussi un exercice, comme le fait sa carte de validation quand un préalable réclame
// d'abord un autre exercice — par le vrai contexte d'exercice de la page.
// Elle demande aussi à la page de relire les exercices validés après une validation : le double le fait, comme
// la vraie, sur un clic.
// Les modèles que la double de Clôture a reçus, rendu après rendu (CHARGE2-Q1) : leur IDENTITÉ décide si la vraie refait la 2035
// et la validation de chaque exercice.
const modelesDeCloture = vi.hoisted((): unknown[] => [])
vi.mock('./dossier/ClotureTab', async () => {
  const { useAnnee } = await import('../context/AnneeContext')
  const { useExercicesValides } = await import('../context/ExercicesValidesContext')
  return {
    default: function DoubleCloture({ assujettiTva, modele, onNavigate }: {
      assujettiTva: boolean
      modele: { mode: string; compteNotesDeFrais: string }
      onNavigate: (tab: 'banque') => void
    }) {
      const { setAnnee } = useAnnee()
      const { frontiere, relire } = useExercicesValides()
      modelesDeCloture.push(modele)
      return (
        <>
          <p>Clôture — frontière {frontiere ?? 'aucune'}</p>
          <button onClick={() => { void relire() }}>Relire les exercices validés</button>
          <p>Clôture — TVA {assujettiTva ? 'assujetti' : 'exonéré'}</p>
          <p>Clôture — modèle {modele.mode}</p>
          <p>Clôture — dirigeant {modele.compteNotesDeFrais}</p>
          <button onClick={() => onNavigate('banque')}>Lever un préalable dans Banque</button>
          <button onClick={() => setAnnee(2019)}>Choisir l’exercice 2019</button>
        </>
      )
    },
  }
})
// L'Estimation aussi, depuis l'étape VF8g : son détail par poste compte les frais d'un mouvement d'encaissements.
vi.mock('./dossier/EstimationTab', () => ({
  default: (props: { assujettiTva: boolean; modeComptable: string; ventesParLesFactures: boolean; plan: { services_bancaires: string } }) => {
    const { default: Tva } = doubleTva('Estimation')
    return (
      <>
        <Tva assujettiTva={props.assujettiTva} modeComptable={props.modeComptable} />
        <p>Estimation — {props.ventesParLesFactures ? 'basculé' : 'non basculé'} — services bancaires {props.plan.services_bancaires}</p>
      </>
    )
  },
}))
// Le Financement reçoit aussi, depuis la ligne 28.65, le réglage de la bascule et le plan du dossier : sa situation compte les
// frais d'un mouvement d'encaissements au compte des services bancaires du plan. Doublé pour montrer ce qu'il REÇOIT.
vi.mock('./dossier/FinancementTab', () => ({
  default: (props: { assujettiTva: boolean; modeComptable: string; ventesParLesFactures: boolean; plan: { services_bancaires: string } }) => {
    const { default: Tva } = doubleTva('Financement')
    return (
      <>
        <Tva assujettiTva={props.assujettiTva} modeComptable={props.modeComptable} />
        <p>Financement — {props.ventesParLesFactures ? 'basculé' : 'non basculé'} — services bancaires {props.plan.services_bancaires}</p>
      </>
    )
  },
}))
vi.mock('./dossier/ImmobilisationsTab', () => doubleTva('Immobilisations'))
// Cotisations écrit une échéance payée dans le modèle du dossier (lib/cotisationRapprochee.ts) : sa
// CSG-CRDS au 108000 en trésorerie, au 646000 avec le reste en engagement. Et une échéance payée depuis le compte
// PERSONNEL s'écrit face au compte du dirigeant (lib/cotisationPersonnelle.ts) : l'onglet reçoit le modèle ENTIER.
// Doublé pour montrer ce qu'il REÇOIT.
vi.mock('./dossier/CotisationsTab', () => ({
  default: ({ modele, exerciceReclame }: { modele: { mode: string; compteNotesDeFrais: string; plan: { banque: string; exploitant: string } }; exerciceReclame: number }) => (
    <>
      <p>Cotisations — exercice réclamé {exerciceReclame}</p>
      <p>Cotisations — modèle {modele.mode}</p>
      <p>Cotisations — dirigeant {modele.compteNotesDeFrais}</p>
      <p>Cotisations — plan : banque {modele.plan.banque}, exploitant {modele.plan.exploitant}</p>
    </>
  ),
}))
// La Balance des comptes porte, en engagement, les comptes de tiers à une date (lib/lettrage.ts) : doublée pour
// montrer le modèle qu'elle REÇOIT — elle ne lit pas le statut TVA, que le double affiche sans conséquence.
vi.mock('./dossier/StatistiquesTab', () => doubleTva('Balance des comptes'))
// Le Bilan (lib/bilan.ts) reçoit le modèle ENTIER : le compte du dirigeant décide de la forme de l'entreprise, donc de ses
// capitaux propres — un modèle venu d'un autre dossier rangerait le compte de l'exploitant d'une entreprise individuelle
// parmi les comptes à classer d'une société.
vi.mock('./dossier/BilanTab', () => ({
  default: function DoubleBilan({ modele }: { modele: { mode: string; compteNotesDeFrais: string } }) {
    return <p>{`Bilan — modèle ${modele.mode} — dirigeant ${modele.compteNotesDeFrais}`}</p>
  },
}))
// Banque refuse, avant le clic, d'affecter une recette sans facture à un dossier assujetti (sa TVA ne
// se lit pas sur un relevé) : un statut qui ne lui parviendrait pas laisserait passer l'affectation, que
// seule la base refuserait alors.
vi.mock('./dossier/BanqueTab', () => doubleTva('Banque'))
// L'ONGLET CAISSE (ligne 26.6, étape C4) : doublé pour montrer ce qu'il REÇOIT de la page — le modèle comptable, le statut de TVA
// du dossier, sa bascule des ventes — et la navigation. Et le drapeau de la caisse (`CAISSE_EXPORTEE`) joué par un accesseur : baissé
// (par défaut), l'adresse /caisse n'est pas routable et la page tombe sur la Vue d'ensemble, comme pour toute valeur invalide.
const drapeauDeLaCaisse = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/caisse', async (original) => {
  const vrai = await original<typeof import('../lib/caisse')>()
  return { ...vrai, get CAISSE_EXPORTEE() { return drapeauDeLaCaisse.leve } }
})
// La même valeur pour la feuille que lit la coque (lib/caisseDrapeau.ts, réexportée par lib/caisse.ts).
vi.mock('../lib/caisseDrapeau', async (original) => {
  const vrai = await original<typeof import('../lib/caisseDrapeau')>()
  return { ...vrai, get CAISSE_EXPORTEE() { return drapeauDeLaCaisse.leve } }
})
vi.mock('./dossier/CaisseTab', () => ({
  default: ({ dossierId, modele, assujettiTva, ventesParLesFactures, onNavigate }: {
    dossierId: string; modele: { mode: string }; assujettiTva: boolean; ventesParLesFactures: boolean; onNavigate: (t: 'banque') => void
  }) => (
    <>
      <p>Caisse — {dossierId} — {modele.mode} — TVA {assujettiTva ? 'assujetti' : 'exonéré'} — ventes {ventesParLesFactures ? 'facturées' : 'par les pièces'}</p>
      <button onClick={() => onNavigate('banque')}>Aller à Banque</button>
    </>
  ),
}))
// L'ONGLET INVENTAIRE (ligne 35, INV5) : doublé pour montrer ce qu'il REÇOIT de la page — le dossier, son nom, son modèle comptable,
// son statut de TVA. Et le drapeau (`INVENTAIRE_EXPORTE`) joué par un accesseur : baissé (par défaut), l'adresse /inventaire n'est pas
// routable et la page tombe sur la Vue d'ensemble ; levé, il ne se monte qu'en engagement.
const drapeauDeLInventaire = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/inventaire', async (original) => {
  const vrai = await original<typeof import('../lib/inventaire')>()
  return { ...vrai, get INVENTAIRE_EXPORTE() { return drapeauDeLInventaire.leve } }
})
// La même valeur pour la feuille que lit la coque (lib/inventaireDrapeau.ts, réexportée par lib/inventaire.ts).
vi.mock('../lib/inventaireDrapeau', async (original) => {
  const vrai = await original<typeof import('../lib/inventaireDrapeau')>()
  return { ...vrai, get INVENTAIRE_EXPORTE() { return drapeauDeLInventaire.leve } }
})
vi.mock('./dossier/InventaireTab', () => ({
  default: ({ dossierId, dossierNom, modele, assujettiTva }: { dossierId: string; dossierNom: string; modele: { mode: string }; assujettiTva: boolean }) => (
    <p>Inventaire — {dossierId} — {dossierNom} — {modele.mode} — TVA {assujettiTva ? 'assujetti' : 'exonéré'}</p>
  ),
}))
// L'onglet TVA lit le régime du dossier (périodicité, option pour les débits) et peut le changer :
// doublé pour montrer ce qu'il REÇOIT et rendre un changement à la page, qui doit le faire voir.
// Le STATUT de TVA s'y règle aussi (StatutTvaCard) : le double rend à la page ce que la base aurait écrit, le
// booléen déduit compris, et peut retenir sa réponse.
vi.mock('./dossier/TvaTab', () => ({
  default: ({
    assujettiTva, statutTva, articleExoneration, numeroTvaAttribue, siret, onStatutUpdated, periodicite, surDebits, onRegimeUpdated,
    versionDuDossier, onDossierARelire,
  }: {
    assujettiTva: boolean
    statutTva: string | null
    articleExoneration: string | null
    numeroTvaAttribue: boolean
    siret: string | null
    onStatutUpdated: (m: {
      statut_tva: 'redevable' | 'franchise' | 'exonere'; article_exoneration: null; assujetti_tva: boolean; numero_tva_attribue: boolean
    }) => void
    periodicite: string
    surDebits: boolean
    onRegimeUpdated: (m: { tva_periodicite?: 'mensuelle' | 'trimestrielle'; updated_at?: string }) => void
    versionDuDossier: string
    onDossierARelire: () => void
  }) => (
    <>
      <p>Version du dossier : {versionDuDossier}</p>
      <button onClick={() => onRegimeUpdated({ tva_periodicite: 'mensuelle', updated_at: '2026-11-30T11:00:00Z' })}>Écrire au mois (version rendue)</button>
      <button onClick={onDossierARelire}>Relire le dossier</button>
      <p>
        TVA — {assujettiTva ? 'assujetti' : 'exonéré'} — {statutTva ?? 'à préciser'}{articleExoneration ? ` (${articleExoneration})` : ''}
        {' '}— {periodicite} — {surDebits ? 'débits' : 'encaissements'}
      </p>
      <p>Numéro de TVA : {numeroTvaAttribue ? 'oui' : 'non'} — SIRET {siret ?? 'aucun'}</p>
      <button onClick={() => onRegimeUpdated({ tva_periodicite: 'trimestrielle' })}>Passer au trimestre</button>
      <button
        onClick={() => {
          void (faux.retenueStatut ?? Promise.resolve()).then(() => {
            faux.statutsRendus++
            onStatutUpdated({ statut_tva: 'franchise', article_exoneration: null, assujetti_tva: false, numero_tva_attribue: false })
          })
        }}
      >
        Passer en franchise
      </button>
      <button onClick={() => onStatutUpdated({ statut_tva: 'redevable', article_exoneration: null, assujetti_tva: true, numero_tva_attribue: false })}>
        Devenir redevable
      </button>
    </>
  ),
}))
// L'ONGLET ACCÈS (VERS2-Q1, 30/11/2026) : doublé pour montrer ce qu'il REÇOIT de la page — la version du dossier lu — et rendre à la page ce
// que la base a posé. Il écrit par la VRAIE `fixerLaNatureDesRecettes` (le faux client applique les filtres de version, comme la base), puis
// rend sa réponse à la page comme l'onglet réel (AccesTab.caisse.test.tsx tient ce câblage-là).
vi.mock('./dossier/AccesTab', async () => {
  const { fixerLaNatureDesRecettes } = await import('../lib/natureDesRecettesLecture')
  return {
    default: ({ dossierId, versionDuDossier, onNatureUpdated, onDossierARelire }: {
      dossierId: string
      versionDuDossier: string | null
      onNatureUpdated: (dossierEcrit: string, categorieId: string | null, version: string | null) => void
      onDossierARelire: () => void
    }) => (
      <>
        <p>Version du dossier (Accès) : {versionDuDossier}</p>
        <button
          onClick={async () => {
            const ecrite = await fixerLaNatureDesRecettes(dossierId, 'honoraires', versionDuDossier)
            if (ecrite.ecrite) {
              onNatureUpdated(dossierId, ecrite.categorieId, ecrite.version)
              if (ecrite.version === null) onDossierARelire()
            } else if (ecrite.refus === null) onDossierARelire()
          }}
        >
          Fixer la nature
        </button>
      </>
    ),
  }
})
vi.mock('./dossier/AssistantTab', () => ({
  default: ({ dossierId, dossierNom }: { dossierId: string; dossierNom: string | null }) => (
    <p>Assistant de {dossierNom} ({dossierId})</p>
  ),
}))
// pdf.js touche au navigateur DÈS L'IMPORT (DOMMatrix), et la page importe tous les onglets : les deux
// modules qui le chargent sont doublés, comme dans les tests de Banque et de Clôture.
vi.mock('./dossier/SupplementsTab', async () => {
  if (faux.retenueSupplements) await faux.retenueSupplements
  return {
    default: () => {
      if (faux.supplementsPerime) throw new TypeError('Failed to fetch dynamically imported module: https://compta.example/assets/SupplementsTab-abc.js')
      return <p>Suppléments (double)</p>
    },
  }
})
vi.mock('../lib/pdfText', () => ({
  extractPdfLignes: () => { throw new Error('la lecture d’un relevé ne doit pas être atteinte par ce test') },
}))
vi.mock('../lib/remplir2035', () => ({
  remplir2035: () => { throw new Error('la génération ne doit pas être atteinte par ce test') },
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-equipe', email: 'chef@cabinet-de-test.fr' } },
    role: 'cabinet', isSuperAdmin: false, estChef: true, mesSocietes: [], dossierActifId: null,
    setDossierActifId: () => {}, signOut: async () => {},
  }),
}))
vi.mock('../lib/branding', () => ({ useCabinetBranding: () => null }))
vi.mock('../lib/theme', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))
// La recherche publique d'un SIRET (lib/sirene.ts) : aucun appel réseau, une profession fictive, les appels comptés.
// `introuvable` : l'annuaire ne rend rien (réseau indisponible, SIRET inconnu).
// `porte` : la réponse attend quand le test la pose (la détection d'un dossier quitté encore en cours).
const sirene = vi.hoisted(() => ({ appels: 0, introuvable: false, porte: null as Promise<void> | null }))
vi.mock('../lib/sirene', () => ({
  rechercherCodeNaf: async () => {
    sirene.appels += 1
    await sirene.porte
    return sirene.introuvable ? null : { codeNaf: '86.23Z', libelleNaf: 'Pratique dentaire' }
  },
}))

// `auDessus` : les modules du cabinet du COMPTE, que la coque reçoit de l'application (OptionsDuCabinetContext) ; sans lui,
// aucun fournisseur, comme dans les tests d'hier.
// Les onglets chargés à leur première visite (`lazy`) : chargés d'avance, ils se montent dans l'`act` du rendu (src/test/ongletsDuDossier.ts).
beforeAll(() => prechargerLesOngletsDuDossier(['SupplementsTab']))

async function afficher(chemin: string, auDessus?: EtatDesModules) {
  const routes = (
    <MemoryRouter initialEntries={[chemin]}>
        <Routes>
          {/* Les deux routes de l'application (voir App.tsx) : la barre latérale mène à /dossiers/:id,
              que la page complète aussitôt par son onglet — sans quitter la page. */}
          <Route element={<Layout />}>
            <Route path="/dossiers/:id" element={<DossierDetail />} />
            <Route path="/dossiers/:id/:tab" element={<DossierDetail />} />
          </Route>
        </Routes>
      </MemoryRouter>
  )
  await act(async () => {
    render(auDessus === undefined ? routes : <ModulesFournis etat={auDessus}>{routes}</ModulesFournis>)
  })
}

function retenue(): { promesse: Promise<void>; relacher: () => void } {
  let relacher: () => void = () => {}
  const promesse = new Promise<void>((resolve) => { relacher = resolve })
  return { promesse, relacher }
}

// Passer à un autre dossier comme l'opérateur le fait : par la barre latérale, sans quitter la page.
async function allerAuDossier(nom: string) {
  await act(async () => {
    fireEvent.click(within(screen.getByRole('region', { name: 'Dossiers' })).getByRole('link', { name: nom }))
  })
}

const titre = () => screen.queryByRole('heading', { level: 1 })?.textContent ?? null

beforeEach(() => {
  // La barre latérale retient ses groupes dépliés et sa réduction dans ce navigateur : chaque test
  // repart de ses réglages par défaut.
  localStorage.clear()
  faux.dossiers = {
    d1: {
      id: 'd1', nom: 'Cabinet Hélène', siret: '11111111111111', assujetti_tva: false, statut_tva: 'exonere',
      article_exoneration: 'cgi_261_4_1', numero_tva_attribue: true, tva_periodicite: 'trimestrielle',
      tva_sur_debits: false, mode_comptable: 'tresorerie', compte_notes_de_frais: '455000',
    },
    d2: {
      id: 'd2', nom: 'Bravo Santé', siret: '22222222222222', assujetti_tva: true, statut_tva: 'redevable',
      article_exoneration: null, numero_tva_attribue: false, tva_periodicite: 'mensuelle',
      tva_sur_debits: true, mode_comptable: 'engagement', compte_notes_de_frais: '108000',
      adresse: '2 rue des Essais', denomination_imprimee: 'Bravo Santé SELARL', rcs_ville: 'Lille', forme_juridique: '5485', capital: 40000,
    },
  }
  faux.retenuesIdentite = {}
  faux.erreurIdentite = null
  // Deux exercices chacun — le sélecteur d'exercice ne s'affiche qu'à partir de deux —, et pas les
  // mêmes : c'est ce qui permet de voir d'où vient l'exercice proposé.
  faux.datesPieces = { d1: ['2025-03-01', '2026-02-01'], d2: ['2023-05-01', '2024-06-01'] }
  faux.retenuesAnnees = {}
  faux.datesANouveaux = {}
  faux.datesSoldesReportes = {}
  faux.clotures = {}
  faux.erreurClotures = null
  faux.erreurAnnees = null
  faux.factures = {}
  faux.encaissements = {}
  faux.refusVentes = null
  faux.retenueMaj = null
  faux.retenueStatut = null
  faux.statutsRendus = 0
  faux.erreurMaj = null
  faux.filtresMaj = []
  faux.versions = 0
  sirene.appels = 0
  sirene.introuvable = false
  sirene.porte = null
  faux.valides = {}
  faux.retenuesValides = {}
  faux.erreurValides = null
  faux.lecturesValides = 0
  faux.plans = {}
  faux.retenuesPlan = {}
  faux.erreurPlan = null
  faux.rolesAbsents = []
  faux.lecturesPlan = 0
  faux.acces = []
  faux.ouvertures = {}
  faux.retenuesOuverture = {}
  faux.lecturesOuverture = 0
  faux.modules = {}
  faux.retenuesModules = {}
  faux.lecturesModules = []
  faux.optionsPrevues = false
  faux.premiereAnneePrevue = false
  faux.conservations = {}
  faux.retenuesConservation = {}
  faux.erreurConservation = null
  faux.lecturesConservation = 0
})

describe('Page d’un dossier — l’assistant dans le panneau de droite', () => {
  it('le bouton « Assistant » de l’en-tête ouvre l’assistant de CE dossier dans le volet de la coque', async () => {
    await afficher('/dossiers/d1/checklist')
    const volet = screen.getByRole('complementary', { name: 'Panneau contextuel' })
    expect(volet.childElementCount).toBe(0)

    // L'en-tête du dossier, retrouvé par son titre : le volet porte lui aussi un <header>.
    const entete = screen.getByRole('heading', { level: 1, name: 'Cabinet Hélène' }).closest('header')!
    await act(async () => { fireEvent.click(within(entete).getByRole('button', { name: 'Assistant' })) })
    expect(within(volet).getByText('Assistant de Cabinet Hélène (d1)')).toBeTruthy()
  })
})

describe('Page d’un dossier — l’identité est toujours celle du dossier de l’URL', () => {
  it('pendant la lecture du nouveau dossier, ni l’en-tête ni les onglets ne portent l’ancien', async () => {
    await afficher('/dossiers/d1/checklist')
    expect(titre()).toBe('Cabinet Hélène')

    const b = retenue()
    faux.retenuesIdentite.d2 = b.promesse
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBeNull()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()

    await act(async () => { b.relacher() })
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
  })

  it('une lecture de l’ancien dossier arrivée APRÈS celle du nouveau ne le remplace pas', async () => {
    const a = retenue()
    faux.retenuesIdentite.d1 = a.promesse
    await afficher('/dossiers/d1/checklist')
    await allerAuDossier('Bravo Santé')
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()

    await act(async () => { a.relacher() })
    // La réponse de l'ancien dossier a eu le temps d'arriver : le titre n'a pas bougé.
    await act(async () => { await a.promesse })
    expect(titre()).toBe('Bravo Santé')
  })

  it('les années arrivées avant l’identité ne font pas monter un formulaire au SIRET vide', async () => {
    const identite = retenue()
    faux.retenuesIdentite.d1 = identite.promesse
    await afficher('/dossiers/d1/informations')
    expect(screen.queryByText(/Formulaire d’identité/)).toBeNull()

    await act(async () => { identite.relacher() })
    expect(screen.getByText('Formulaire d’identité — SIRET 11111111111111')).toBeTruthy()
  })

  // Sans SIRET, la fenêtre « Plateforme du client » refuse d'importer, et sous un autre elle prendrait pour adressées
  // à ce dossier les factures d'une autre entreprise.
  it('l’onglet Justificatifs reçoit le SIRET du dossier affiché', async () => {
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByText('Justificatifs — SIRET 11111111111111')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/pieces')
    expect(screen.getByText('Justificatifs — SIRET 22222222222222')).toBeTruthy()
  })

  it('sur un onglet à exercice, l’identité qui tarde ne fait pas tomber la page', async () => {
    // Les années arrivent AVANT l'identité : l'en-tête se rend alors pendant l'attente, hors du
    // fournisseur d'exercice — s'il y portait déjà le sélecteur, celui-ci lèverait et la page entière
    // disparaîtrait.
    const identite = retenue()
    faux.retenuesIdentite.d1 = identite.promesse
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByLabelText('Chargement')).toBeTruthy()
    expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()

    await act(async () => { identite.relacher() })
    expect(screen.getByRole('heading', { level: 1, name: 'Cabinet Hélène' })).toBeTruthy()
    expect(screen.getByRole('tablist', { name: 'Exercice' })).toBeTruthy()
    expect(screen.getByText('Liste des justificatifs')).toBeTruthy()
  })

  it('l’exercice proposé sur le dossier suivant vient de SES années, pas de celles du précédent', async () => {
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByRole('heading', { level: 1, name: 'Cabinet Hélène' })).toBeTruthy()

    // L'identité du suivant arrive tout de suite, ses années plus tard : monté à ce moment-là, son
    // fournisseur d'exercice partirait des années du PRÉCÉDENT, et il ne relit jamais son défaut.
    const annees = retenue()
    faux.retenuesAnnees.d2 = annees.promesse
    await allerAuDossier('Bravo Santé')
    await act(async () => { annees.relacher() })
    // La barre latérale ouvre un dossier sur sa vue d'ensemble : on retourne à ses justificatifs,
    // sans quitter le dossier — donc sans remonter son fournisseur d'exercice.
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()
    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: 'Justificatifs' })) })

    const exercice = await screen.findByRole('tablist', { name: 'Exercice' })
    expect(within(exercice).getByRole('tab', { selected: true }).textContent).toBe('2024')
  })

  // La limite d'erreur du morceau périmé (components/LimiteDuChargement.tsx) entoure l'écran dans la coque : une clé par adresse la
  // remonterait à chaque onglet — l'onglet est dans le chemin —, et DossierDetail avec elle : l'exercice choisi perdu, le plan relu.
  it('passer d’un onglet à l’autre garde l’exercice choisi et ne relit pas le plan : la page n’est pas remontée', async () => {
    await afficher('/dossiers/d1/pieces')
    const exercice = await screen.findByRole('tablist', { name: 'Exercice' })
    await act(async () => { fireEvent.click(within(exercice).getByRole('tab', { name: '2025' })) })
    expect(within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { selected: true }).textContent).toBe('2025')
    const lecturesDuPlan = faux.lecturesPlan
    expect(lecturesDuPlan).toBeGreaterThan(0)

    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: 'Banque' })) })
    const apres = await screen.findByRole('tablist', { name: 'Exercice' })
    expect(within(apres).getByRole('tab', { selected: true }).textContent).toBe('2025')
    expect(faux.lecturesPlan).toBe(lecturesDuPlan)
  })

  it('l’erreur de lecture d’un dossier ne s’affiche pas sous le suivant', async () => {
    faux.erreurIdentite = { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText(/Ce dossier n’a pas pu être lu/)).toBeTruthy()

    const b = retenue()
    faux.retenuesIdentite.d2 = b.promesse
    await allerAuDossier('Bravo Santé')
    expect(screen.queryByText(/Ce dossier n’a pas pu être lu/)).toBeNull()

    faux.erreurIdentite = null
    await act(async () => { b.relacher() })
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()
  })

  it('un dossier illisible le dit aussi sur un onglet à exercice', async () => {
    faux.erreurIdentite = { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByText(/Ce dossier n’a pas pu être lu/)).toBeTruthy()
    expect(screen.queryByText('Liste des justificatifs')).toBeNull()
  })

  it('un statut de TVA rendu APRÈS qu’on a quitté son dossier ne s’écrit pas sur le suivant', async () => {
    await afficher('/dossiers/d1/tva')
    const reponse = retenue()
    faux.retenueStatut = reponse.promesse
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Passer en franchise' })) })

    await allerAuDossier('Bravo Santé')
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()
    await act(async () => { reponse.relacher() })
    // La réponse est bien arrivée : sans elle, le test ne prouverait rien.
    expect(faux.statutsRendus).toBe(1)
    // Bravo Santé est redevable : la réponse visait Cabinet Hélène, pas lui.
    expect(screen.getByRole('button', { name: 'TVA : redevable' })).toBeTruthy()
  })

  it('un dossier illisible le dit et n’affiche pas ses écrans ; « Réessayer » relit', async () => {
    faux.erreurIdentite = { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }
    await afficher('/dossiers/d1/informations')
    expect(screen.getByText(/Ce dossier n’a pas pu être lu \(ce dossier est introuvable, ou ce compte n’y a pas accès\)/)).toBeTruthy()
    expect(screen.queryByText(/Formulaire d’identité/)).toBeNull()

    faux.erreurIdentite = null
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(screen.getByText('Formulaire d’identité — SIRET 11111111111111')).toBeTruthy()
  })
})

// LES EXERCICES DU SÉLECTEUR, LUS EN PARTIE, LE DISENT. Le commentaire au-dessus de ces trois
// lectures décrivait le dégât depuis le début — un exercice qui disparaît du sélecteur, et tout ce
// que le cabinet regarde ensuite filtré par lui — pendant que leur drapeau partait à la poubelle :
// écrites en `Promise.all([…]).then(…)`, elles échappaient au scanner qui garde cette règle.
describe('Page d’un dossier — les exercices du sélecteur', () => {
  it('lus en partie, ils le disent : un exercice peut manquer au sélecteur', async () => {
    faux.erreurAnnees = 'refus simulé'
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText(/Les dates des justificatifs, relevés, écritures, à-nouveaux, soldes reportés, factures et encaissements n'ont pas pu être lues en entier \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu\)/)).toBeTruthy()
    expect(document.body.textContent).not.toContain('refus simulé')
  })

  // LES VENTES FACTURÉES (ligne 28.65, chantier EC-Q3, étape VF8g) : un dossier basculé peut avoir un exercice que seules ses
  // factures sources et leurs encaissements portent. Données FICTIVES.
  const exercices = () => within(screen.getByRole('tablist', { name: 'Exercice' })).getAllByRole('tab').map((t) => t.textContent)
  const facture = (o: Partial<{ id: string; date_emission: string; date_prestation: string | null; statut: string; source_de_la_vente: boolean }>) => ({
    id: 'f', date_emission: '2026-01-01', date_prestation: null, statut: 'validee', source_de_la_vente: true, ...o,
  })
  const encaissement = (o: Partial<{ id: string; date_encaissement: string; retire_le: string | null; source: boolean }>) => ({
    id: o.id ?? 'e', date_encaissement: o.date_encaissement ?? '2026-01-01', retire_le: o.retire_le ?? null,
    factures_emises: { source_de_la_vente: o.source ?? true },
  })

  it('une année d’encaissements seuls, de la facture source, sa livraison : chacune proposée au sélecteur', async () => {
    faux.factures = { d1: [facture({ id: 'fs', date_emission: '2023-12-15' }), facture({ id: 'fb', date_emission: '2023-11-02', date_prestation: '2022-12-20' })] }
    faux.encaissements = { d1: [encaissement({ id: 'e1', date_encaissement: '2024-01-10' })] }
    await afficher('/dossiers/d1/pieces')
    expect(exercices()).toEqual(['Toutes', '2026', '2025', '2024', '2023', '2022'])
    expect(screen.queryAllByText(/n'ont pas pu être lues en entier/)).toHaveLength(0)
  })

  it('ni une facture qui n’est pas source, ni un brouillon, ni un encaissement retiré ou d’une facture qui n’est pas source', async () => {
    faux.factures = { d1: [facture({ id: 'fp', date_emission: '2021-03-01', source_de_la_vente: false }), facture({ id: 'fbr', date_emission: '2020-03-01', statut: 'brouillon' })] }
    faux.encaissements = { d1: [
      encaissement({ id: 'er', date_encaissement: '2019-03-01', retire_le: '2019-03-02T10:00:00Z' }),
      encaissement({ id: 'ep', date_encaissement: '2018-03-01', source: false }),
    ] }
    // Et les ventes facturées d'un autre dossier n'atteignent pas celui-ci.
    faux.encaissements.d2 = [encaissement({ id: 'e2', date_encaissement: '2017-03-01' })]
    await afficher('/dossiers/d1/pieces')
    expect(exercices()).toEqual(['Toutes', '2026', '2025'])
  })

  it.each(['factures_emises', 'encaissements_factures'])('lue en partie (%s) : le motif d’aujourd’hui, sans rien affirmer', async (table) => {
    faux.encaissements = { d1: [encaissement({ id: 'e1', date_encaissement: '2024-01-10' })] }
    faux.refusVentes = { table, message: 'refus simulé des ventes' }
    await afficher('/dossiers/d1/pieces')
    expect(screen.getByText(/Les dates des justificatifs, relevés, écritures, à-nouveaux, soldes reportés, factures et encaissements n'ont pas pu être lues en entier \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu\)/)).toBeTruthy()
    expect(document.body.textContent).not.toContain('refus simulé des ventes')
    expect(screen.getByText(/un exercice absent de la liste n’est pas forcément vide/)).toBeTruthy()
  })

  // L'EXERCICE OUVERT PAR DÉFAUT SUIT LE JOUR DE PARIS (12/12/2026), comme l'exercice que la base tient pour en cours : lu sur
  // l'appareil, Auckland ouvrait 2027 dès le 31 décembre à 13 h de Paris, et New York ouvrait encore l'exercice d'avant le
  // 1er janvier passé à Paris. Une pièce datée de 2025 et une du 1er janvier 2027 : l'exercice par défaut est l'année en
  // cours si elle a de l'activité, sinon la précédente.
  describe('l’exercice par défaut, au jour de Paris', () => {
    afterEach(() => { vi.useRealTimers() })
    const choisi = () => within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { selected: true }).textContent

    it('le 31 décembre à 13 h à Paris : 2025, l’année d’avant celle de Paris, quel que soit le fuseau de l’appareil', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
      faux.datesPieces.d1 = ['2025-03-01', '2027-01-01']
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2025')
    })

    it('le 1er janvier à 0 h 30 à Paris : 2027, quel que soit le fuseau de l’appareil', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
      faux.datesPieces.d1 = ['2025-03-01', '2027-01-01']
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2027')
    })
  })

  // JANV-Q1 (décision du cabinet du 19/12/2026) : tant que l'exercice précédent n'est ni clos ni validé, le dossier s'ouvre sur
  // lui — un relevé de janvier importé ouvrait hier la nouvelle année, au moment où le cabinet clôt l'ancienne. La règle de la Vue
  // d'ensemble (`exerciceEncoreReclame`), jamais recopiée ; le choix à la main reste libre.
  describe('le 12 janvier 2027, l’exercice encore réclamé', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2027-01-12T09:00:00Z'))
      faux.datesPieces.d1 = ['2026-03-01', '2027-01-05']
    })
    afterEach(() => { vi.useRealTimers() })
    const choisi = () => within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { selected: true }).textContent

    it('ni clos ni validé : 2026, et le cabinet choisit 2027 à la main', async () => {
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2026')
      await act(async () => { fireEvent.click(within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { name: '2027' })) })
      expect(choisi()).toBe('2027')
    })

    // scen-annee-2025-puis-2026#1 (relecture du 01/01/2027) : 2025 validé avant toute donnée de 2026 — seuls les soldes reportés
    // que la validation a écrits au 01/01/2026 portent 2026. Sans eux, le dossier s'ouvrait sur 2025, déjà figé, et 2026 n'était
    // pas au sélecteur.
    it('2025 validé, seuls les soldes reportés au 01/01/2026 : 2026 au sélecteur, et le dossier s’ouvre sur lui', async () => {
      faux.datesPieces.d1 = ['2025-03-01']
      faux.valides.d1 = [2025]
      faux.datesSoldesReportes.d1 = ['2026-01-01']
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2026')
      expect(within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { name: '2025' })).toBeTruthy()
    })

    it('2026 clos, ou validé : 2027', async () => {
      faux.clotures.d1 = [2026]
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2027')
      cleanup()
      faux.clotures.d1 = []
      faux.valides.d1 = [2026]
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2027')
    })

    it('les clôtures illisibles : 2026, le côté qui réclame, comme la Vue d’ensemble', async () => {
      faux.erreurClotures = 'refus simulé des clôtures'
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2026')
      expect(document.body.textContent).not.toContain('refus simulé des clôtures')
    })

    // JANV-Q3 : la carte des paramètres de Cotisations prend, sous « Toutes », l'exercice que la page lui passe.
    it('Cotisations reçoit l’exercice que le cabinet clôt encore : 2026, puis 2027 une fois 2026 clos', async () => {
      await afficher('/dossiers/d1/cotisations')
      expect(await screen.findByText('Cotisations — exercice réclamé 2026')).toBeTruthy()
      cleanup()
      faux.clotures.d1 = [2026]
      await afficher('/dossiers/d1/cotisations')
      expect(await screen.findByText('Cotisations — exercice réclamé 2027')).toBeTruthy()
    })

    // Relecture adverse du 19/12/2026 : le défaut dépend des clôtures et des exercices validés, relus à chaque changement
    // d'onglet ; suivi indéfiniment, il faisait passer l'en-tête seul de 2026 à 2027 dès 2026 coché « clos ».
    it('2026 clos en cours de route : l’exercice ouvert reste 2026, au changement d’onglet comme pour un dossier neuf', async () => {
      const arbre = () => screen.getByRole('region', { name: 'Dossier ouvert' })
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2026')
      // Une année de plus avec la clôture : son apparition prouve que la relecture est revenue.
      faux.clotures.d1 = [2026]
      faux.datesPieces.d1 = ['2025-06-01', '2026-03-01', '2027-01-05']
      await act(async () => { fireEvent.click(within(arbre()).getByRole('link', { name: 'Banque' })) })
      await waitFor(() => expect(exercices()).toEqual(['Toutes', '2027', '2026', '2025']))
      expect(choisi()).toBe('2026')
      cleanup()

      // Le dossier neuf : « toutes » pendant que rien n'est lu, puis 2026 au premier défaut numérique, gardé ensuite.
      faux.clotures.d1 = []
      faux.datesPieces.d1 = []
      await afficher('/dossiers/d1/pieces')
      await screen.findByText('Liste des justificatifs')
      expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()
      faux.datesPieces.d1 = ['2026-03-01', '2027-01-05']
      await act(async () => { fireEvent.click(within(arbre()).getByRole('link', { name: 'Banque' })) })
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2026')
      faux.clotures.d1 = [2026]
      faux.datesPieces.d1 = ['2025-06-01', '2026-03-01', '2027-01-05']
      await act(async () => { fireEvent.click(within(arbre()).getByRole('link', { name: 'Justificatifs' })) })
      await waitFor(() => expect(exercices()).toEqual(['Toutes', '2027', '2026', '2025']))
      expect(choisi()).toBe('2026')
    })

    it('la première année tenue 2027 (drapeau levé) : 2027, l’année d’avant ne se propose pas', async () => {
      faux.premiereAnneePrevue = true
      faux.dossiers.d1.premiere_annee_tenue = 2027
      await afficher('/dossiers/d1/pieces')
      await screen.findByRole('tablist', { name: 'Exercice' })
      expect(choisi()).toBe('2027')
    })
  })

  // UN DOSSIER NEUF (relecture du 18/12/2026) : ouvert vide, il n'avait aucun sélecteur ; un premier relevé importé sans quitter
  // la page n'en faisait paraître aucun, l'exercice restait « toutes ». Les années se relisent au changement d'onglet, et la
  // sélection que personne n'a choisie suit le défaut recalculé ; un « Toutes » choisi reste.
  it('un dossier neuf : l’année apparue sans quitter la page se propose au changement d’onglet, un « Toutes » choisi reste', async () => {
    faux.datesPieces.d1 = []
    await afficher('/dossiers/d1/pieces')
    // L'onglet monté : le fournisseur de l'exercice l'est aussi, parti de « toutes » (sans quoi il naîtrait du défaut d'après).
    await screen.findByText('Liste des justificatifs')
    expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()

    faux.datesPieces.d1 = ['2025-03-01', '2026-02-01']
    const arbre = () => screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre()).getByRole('link', { name: 'Banque' })) })
    const exercice = await screen.findByRole('tablist', { name: 'Exercice' })
    expect(exercices()).toEqual(['Toutes', '2026', '2025'])
    expect(within(exercice).getByRole('tab', { selected: true }).textContent).toMatch(/^20\d\d$/)

    await act(async () => { fireEvent.click(within(exercice).getByRole('tab', { name: 'Toutes' })) })
    faux.datesPieces.d1 = ['2024-05-01', '2025-03-01', '2026-02-01']
    await act(async () => { fireEvent.click(within(arbre()).getByRole('link', { name: 'Justificatifs' })) })
    await waitFor(() => expect(exercices()).toEqual(['Toutes', '2026', '2025', '2024']))
    expect(within(screen.getByRole('tablist', { name: 'Exercice' })).getByRole('tab', { selected: true }).textContent).toBe('Toutes')
  })

  // APRÈS UN GESTE, SANS CHANGER D'ONGLET (18/12/2026) : un relevé importé, une pièce déposée, une balance reprise, une saisie de
  // caisse peuvent créer la première année ; l'onglet appelle le rappel de la page (`useRelectureDesAnnees`), qui relit par la
  // même lecture que le changement d'onglet.
  it('un dossier neuf : la pièce déposée fait paraître le sélecteur sans changer d’onglet', async () => {
    faux.datesPieces.d1 = []
    await afficher('/dossiers/d1/pieces')
    await screen.findByText('Liste des justificatifs')
    expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()

    faux.datesPieces.d1 = ['2025-03-01', '2026-02-01']
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Déposer une pièce (double)' })) })
    const exercice = await screen.findByRole('tablist', { name: 'Exercice' })
    expect(exercices()).toEqual(['Toutes', '2026', '2025'])
    expect(within(exercice).getByRole('tab', { selected: true }).textContent).toMatch(/^20\d\d$/)
    expect(screen.getByText('Liste des justificatifs')).toBeTruthy()
  })

  it('deux gestes de suite : la relecture partie la première, revenue la dernière, n’écrit pas', async () => {
    faux.datesPieces.d1 = []
    await afficher('/dossiers/d1/pieces')
    await screen.findByText('Liste des justificatifs')

    // La première relecture part sur une seule année et reste en route ; la seconde part sur deux et revient.
    const lente = retenue()
    faux.datesPieces.d1 = ['2025-03-01']
    faux.retenuesAnnees.d1 = lente.promesse
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Déposer une pièce (double)' })) })
    faux.datesPieces.d1 = ['2025-03-01', '2026-02-01']
    delete faux.retenuesAnnees.d1
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Déposer une pièce (double)' })) })
    await waitFor(() => expect(exercices()).toEqual(['Toutes', '2026', '2025']))

    await act(async () => { lente.relacher(); await lente.promesse })
    expect(exercices()).toEqual(['Toutes', '2026', '2025'])
  })

  it('une balance reprise ouvre son exercice : les à-nouveaux comptent dans les années', async () => {
    faux.datesPieces.d1 = ['2025-03-01']
    faux.datesANouveaux.d1 = ['2026-01-01']
    await afficher('/dossiers/d1/pieces')
    await screen.findByRole('tablist', { name: 'Exercice' })
    expect(exercices()).toEqual(['Toutes', '2026', '2025'])
  })

  it('lus en entier, ils se taisent', async () => {
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByRole('heading', { level: 1, name: 'Cabinet Hélène' })).toBeTruthy()
    expect(screen.queryAllByText(/n'ont pas pu être lues en entier/)).toHaveLength(0)
  })
})

// UN MONTANT DÉPEND DU STATUT TVA DU DOSSIER : TVA comprise pour un dossier exonéré, hors taxes pour
// un assujetti (voir lib/montantRetenu.ts). La page le lit une fois, avec l'identité, et le passe aux
// onglets qui en ont besoin ; un statut resté codé en dur dans l'un d'eux déclarerait les dépenses
// d'une infirmière exonérée hors taxes, sur la 2035 qu'elle signe. Banque et la vue d'ensemble s'y
// ajoutent avec l'affectation d'un mouvement (ligne 26.6) : l'une refuse d'affecter une recette sans
// facture à un dossier assujetti, l'autre compte celles qui le sont quand même.
describe('Page d’un dossier — le statut TVA atteint les onglets dont un montant dépend', () => {
  it.each([
    ['cloture', 'Clôture'], ['estimation', 'Estimation'], ['financement', 'Financement'], ['immobilisations', 'Immobilisations'],
    ['banque', 'Banque'], ['checklist', 'Vue d’ensemble'],
  ])('l’onglet %s reçoit le statut du dossier affiché', async (onglet, libelle) => {
    await afficher(`/dossiers/d1/${onglet}`)
    expect(screen.getByText(`${libelle} — TVA exonéré`)).toBeTruthy()
    cleanup()

    await afficher(`/dossiers/d2/${onglet}`)
    expect(screen.getByText(`${libelle} — TVA assujetti`)).toBeTruthy()
  })

  it('le badge mène à l’onglet TVA, où le statut se règle ; un statut changé se voit aussitôt, badge compris', async () => {
    await afficher('/dossiers/d1/cloture')
    expect(screen.getByText('Clôture — TVA exonéré')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'TVA : exonéré' })) })
    expect(screen.getByText('TVA — exonéré — exonere (cgi_261_4_1) — trimestrielle — encaissements')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Devenir redevable' })) })
    expect(screen.getByText('TVA — assujetti — redevable — trimestrielle — encaissements')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'TVA : redevable' })).toBeTruthy()
  })

  // Le STATUT, et pas seulement le booléen qu'on en déduit : la Vue d'ensemble réclame un statut à préciser, Factures
  // en tire la mention d'une facture et son refus d'une ligne taxée.
  it('la Vue d’ensemble et Factures reçoivent le statut et l’article du dossier affiché', async () => {
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText('Vue d’ensemble — statut exonere')).toBeTruthy()
    cleanup()
    await afficher('/dossiers/d1/factures')
    expect(screen.getByText('Factures — statut exonere — cgi_261_4_1 — numéro de TVA')).toBeTruthy()
    cleanup()

    faux.dossiers.d2 = { ...faux.dossiers.d2, statut_tva: null, assujetti_tva: false }
    await afficher('/dossiers/d2/checklist')
    expect(screen.getByText('Vue d’ensemble — statut à préciser')).toBeTruthy()
    cleanup()
    await afficher('/dossiers/d2/factures')
    expect(screen.getByText('Factures — statut à préciser — sans article — sans numéro de TVA')).toBeTruthy()
  })

  it('le badge nomme les trois statuts, et un statut à préciser se signale', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, statut_tva: 'franchise', article_exoneration: null }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByRole('button', { name: 'TVA : franchise en base' }).className).toContain('badge-neutral')
    cleanup()

    faux.dossiers.d1 = { ...faux.dossiers.d1, statut_tva: null }
    await afficher('/dossiers/d1/checklist')
    const badge = screen.getByRole('button', { name: 'TVA : à préciser' })
    expect(badge.className).toContain('badge-warning')
    expect(badge.getAttribute('title')).toMatch(/^Statut de TVA à préciser\. Réception des factures électroniques/)
    cleanup()

    await afficher('/dossiers/d2/checklist')
    expect(screen.getByRole('button', { name: 'TVA : redevable' }).className).toContain('badge-ok')
  })

  // LE TEXTE FAUX NE REVIENT PAS (ligne 28.5, étape e1) : l'infobulle du badge disait d'un dossier exonéré « Réception
  // des factures électroniques seulement » — faux pour ses achats à un fournisseur établi hors de France, qu'il déclare
  // par l'e-reporting à partir du 1er septembre 2027 comme tout assujetti.
  it('l’infobulle du badge d’un dossier exonéré dit ses achats à l’étranger, et plus « réception seulement »', async () => {
    await afficher('/dossiers/d1/checklist')
    const infobulle = screen.getByRole('button', { name: 'TVA : exonéré' }).getAttribute('title') ?? ''
    expect(infobulle).toContain('Réception des factures électroniques depuis le 1er septembre 2026 ; au 1er septembre 2027, '
      + 'e-reporting de ses achats à l’étranger, et émission et e-reporting de ses opérations taxables s’il en a : ses '
      + 'opérations exonérées en sortent. Il se règle dans l’onglet TVA.')
    expect(infobulle).not.toMatch(/seulement/)
    cleanup()

    faux.dossiers.d1 = { ...faux.dossiers.d1, statut_tva: null, article_exoneration: null }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByRole('button', { name: 'TVA : à préciser' }).getAttribute('title'))
      .toContain('e-reporting de ses achats à l’étranger au 1er septembre 2027 ; le reste dépend du statut de TVA, à préciser.')
  })
})

// L'ONGLET TVA PRÉPARE LA DÉCLARATION SELON LE RÉGIME DU DOSSIER : une périodicité ou une option
// venues d'un autre dossier — ou codées en dur — prépareraient la CA3 d'une autre période, avec une
// autre règle de date, sans que rien ne le dise.
// LA PROFESSION DÉTECTÉE DEPUIS LE SIRET (VERS-Q2, 30/11/2026) : la mise à jour retient la version du dossier lu, sous un verrou
// posé avant l'appel à SIRENE ; la version rendue se garde ; sans ligne rendue, la page le dit et relit le dossier.
describe('Page d’un dossier — la profession détectée retient la version du dossier', () => {
  const detecter = () => screen.getByRole('button', { name: 'Détecter la profession (SIRET)' })

  it('deux clics du même rendu, une écriture ; la version lue retenue, la rendue gardée', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/tva')
    await act(async () => { fireEvent.click(detecter()); fireEvent.click(detecter()) })
    expect(sirene.appels).toBe(1)
    expect(faux.filtresMaj).toEqual([['id', 'd1'], ['updated_at', '2026-11-29T08:00:00Z']])
    expect(faux.dossiers.d1).toMatchObject({ code_naf: '86.23Z', updated_at: '2026-11-30T10:00:01Z' })
    expect(screen.getByText('Pratique dentaire')).toBeTruthy()
    expect(screen.getByText('Version du dossier : 2026-11-30T10:00:01Z')).toBeTruthy()
  })

  // Relecture du 12/12/2026 : les échecs se disent À CÔTÉ du bouton, dans la page, jamais par une fenêtre `window.alert`.
  it('un dossier changé depuis sa lecture : rien d’écrit, la page le dit à côté du bouton et le relit', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/tva')
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T09:00:00Z' }
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { fireEvent.click(detecter()) })
    expect(alerte).not.toHaveBeenCalled()
    expect(screen.getByTestId('echec-de-la-detection').textContent)
      .toMatch(/^La profession n’a pas été enregistrée : le dossier a changé depuis sa lecture/)
    expect(faux.dossiers.d1.code_naf).toBeUndefined()
    expect(screen.getByText('Version du dossier : 2026-11-29T09:00:00Z')).toBeTruthy()
    alerte.mockRestore()
  })

  // UNE RÉPONSE PERDUE N'EST PAS UN ÉCHEC (relecture adverse du lot 5, 13/12/2026) : la profession a pu s'écrire sans que la réponse
  // revienne ; la page gardait l'ancienne version du dossier, et le geste suivant d'un autre onglet se serait refusé « changé depuis ».
  it('une réponse perdue : la coupure se dit sans anglais, et le dossier se relit (la profession écrite se montre)', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/tva')
    // La base a écrit ; seule la réponse se perd.
    faux.dossiers.d1 = { ...faux.dossiers.d1, code_naf: '86.23Z', libelle_naf: 'Pratique dentaire', updated_at: '2026-11-30T10:00:05Z' }
    faux.erreurMaj = { message: 'TypeError: Load failed' }
    await act(async () => { fireEvent.click(detecter()) })
    const echec = screen.getByTestId('echec-de-la-detection').textContent ?? ''
    expect(echec).not.toMatch(/Load failed/)
    expect(echec).toMatch(/s’est coupée avant la réponse/)
    await waitFor(() => expect(screen.getByText('Version du dossier : 2026-11-30T10:00:05Z')).toBeTruthy())
    expect(screen.getByText('Pratique dentaire')).toBeTruthy()
  })

  it('l’annuaire ne rend rien : rien d’écrit, la page le dit à côté du bouton et renvoie à la saisie du code ; un nouvel essai l’efface', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    sirene.introuvable = true
    await afficher('/dossiers/d1/tva')
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { fireEvent.click(detecter()) })
    expect(alerte).not.toHaveBeenCalled()
    const echec = screen.getByTestId('echec-de-la-detection')
    expect(echec.getAttribute('role')).toBe('alert')
    expect(echec.textContent).toMatch(/^Profession introuvable pour ce SIRET .*carte « Code NAF \(APE\) »\.$/)
    expect(faux.filtresMaj).toEqual([])
    expect(faux.dossiers.d1.code_naf).toBeUndefined()
    // Un nouvel essai qui aboutit efface l'échec d'avant.
    sirene.introuvable = false
    await act(async () => { fireEvent.click(detecter()) })
    expect(screen.queryByTestId('echec-de-la-detection')).toBeNull()
    expect(faux.dossiers.d1).toMatchObject({ code_naf: '86.23Z' })
    alerte.mockRestore()
  })

  it('la détection SIRENE du dossier quitté ne grise pas le bouton du dossier ouvert (lens-attentes-sans-numero#1)', async () => {
    let ouvrir = () => {}
    sirene.porte = new Promise<void>((r) => { ouvrir = r })
    await afficher('/dossiers/d1/tva')
    await act(async () => { fireEvent.click(detecter()) })
    expect(screen.getByRole('button', { name: 'Détection…' })).toBeTruthy()
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBe('Bravo Santé')
    expect((detecter() as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByRole('button', { name: 'Détection…' })).toBeNull()
    // Le bouton du dossier ouvert répond : sa détection part, sans attendre celle du dossier quitté.
    await act(async () => { fireEvent.click(detecter()) })
    expect(sirene.appels).toBe(2)
    sirene.porte = null
    await act(async () => { ouvrir() })
  })

  it('l’échec d’un dossier ne se dit pas sur un autre : la page ne se remonte pas', async () => {
    sirene.introuvable = true
    await afficher('/dossiers/d1/tva')
    await act(async () => { fireEvent.click(detecter()) })
    expect(screen.getByTestId('echec-de-la-detection')).toBeTruthy()
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBe('Bravo Santé')
    expect(screen.queryByTestId('echec-de-la-detection')).toBeNull()
  })
})

// LA NATURE DES RECETTES DE L'ONGLET ACCÈS RETIENT LA VERSION DU DOSSIER ET LA RENDRE À LA PAGE (VERS2-Q1 (A), 30/11/2026) : sans cela, le
// geste suivant d'un autre onglet partait de la version d'avant et se refusait « changé depuis ».
describe('Page d’un dossier — la nature des recettes de l’onglet Accès rend la version à la page', () => {
  const fixer = () => screen.getByRole('button', { name: 'Fixer la nature' })
  const detecter = () => screen.getByRole('button', { name: 'Détecter la profession (SIRET)' })

  it('écrite à la version lue, la nature rend la version posée : le geste suivant d’un autre onglet passe du premier coup', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/acces')
    expect(screen.getByText('Version du dossier (Accès) : 2026-11-29T08:00:00Z')).toBeTruthy()
    await act(async () => { fireEvent.click(fixer()) })
    expect(faux.filtresMaj).toEqual([['id', 'd1'], ['updated_at', '2026-11-29T08:00:00Z']])
    expect(faux.dossiers.d1).toMatchObject({ categorie_recettes_client: 'honoraires', updated_at: '2026-11-30T10:00:01Z' })
    expect(screen.getByText('Version du dossier (Accès) : 2026-11-30T10:00:01Z')).toBeTruthy()
    // Le geste suivant, d'un autre onglet (la profession détectée, dans l'en-tête) : la version qu'il retient est celle que la nature a posée.
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { fireEvent.click(detecter()) })
    expect(alerte).not.toHaveBeenCalled()
    expect(faux.filtresMaj).toEqual([['id', 'd1'], ['updated_at', '2026-11-30T10:00:01Z']])
    expect(faux.dossiers.d1).toMatchObject({ code_naf: '86.23Z', categorie_recettes_client: 'honoraires', updated_at: '2026-11-30T10:00:02Z' })
    alerte.mockRestore()
  })

  it('un dossier changé depuis sa lecture : la nature n’est pas écrite, et la page relit le dossier', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/acces')
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T09:00:00Z' }
    await act(async () => { fireEvent.click(fixer()) })
    expect(faux.dossiers.d1.categorie_recettes_client).toBeUndefined()
    expect(screen.getByText('Version du dossier (Accès) : 2026-11-29T09:00:00Z')).toBeTruthy()
  })
})

describe('Page d’un dossier — l’onglet TVA reçoit le régime du dossier affiché', () => {
  it('passe le statut, la périodicité et l’option de CE dossier', async () => {
    await afficher('/dossiers/d1/tva')
    expect(screen.getByText('TVA — exonéré — exonere (cgi_261_4_1) — trimestrielle — encaissements')).toBeTruthy()
    // La case du numéro de TVA et le SIRET dont il se calcule : ceux de CE dossier.
    expect(screen.getByText('Numéro de TVA : oui — SIRET 11111111111111')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/tva')
    expect(screen.getByText('TVA — assujetti — redevable — mensuelle — débits')).toBeTruthy()
    expect(screen.getByText('Numéro de TVA : non — SIRET 22222222222222')).toBeTruthy()
  })

  // VERS-Q2 (30/11/2026) : la page passe la version du dossier lu, garde celle que l'écriture d'un onglet rend, et relit la ligne
  // quand l'onglet le demande.
  it('passe la version du dossier, garde celle qu’une écriture rend, et relit la ligne à la demande', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, updated_at: '2026-11-29T08:00:00Z' }
    await afficher('/dossiers/d1/tva')
    expect(screen.getByText('Version du dossier : 2026-11-29T08:00:00Z')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire au mois (version rendue)' })) })
    expect(screen.getByText('Version du dossier : 2026-11-30T11:00:00Z')).toBeTruthy()
    expect(screen.getByText('TVA — exonéré — exonere (cgi_261_4_1) — mensuelle — encaissements')).toBeTruthy()
    // Une autre session a changé le dossier : relu, il montre ce que la base porte, et sa version.
    faux.dossiers.d1 = { ...faux.dossiers.d1, tva_sur_debits: true, updated_at: '2026-11-30T12:00:00Z' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Relire le dossier' })) })
    expect(screen.getByText('Version du dossier : 2026-11-30T12:00:00Z')).toBeTruthy()
    expect(screen.getByText('TVA — exonéré — exonere (cgi_261_4_1) — trimestrielle — débits')).toBeTruthy()
  })

  it('un régime changé dans l’onglet se voit aussitôt', async () => {
    await afficher('/dossiers/d2/tva')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Passer au trimestre' })) })
    expect(screen.getByText('TVA — assujetti — redevable — trimestrielle — débits')).toBeTruthy()
  })
})

// LE MODÈLE COMPTABLE DU DOSSIER (lib/engagement.ts) décide de toutes ses écritures : la page le lit
// avec l'identité, le montre dans l'en-tête, et le passe aux onglets qui en dépendent — un modèle
// venu d'un autre dossier, ou supposé, ferait lire en trésorerie le brouillon d'une société à l'IS.
describe('Page d’un dossier — le modèle comptable', () => {
  it('le badge de l’en-tête dit le modèle du dossier affiché, et mène à l’onglet Écritures', async () => {
    await afficher('/dossiers/d1/checklist')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Comptabilité : trésorerie' })) })
    expect(screen.getByText('Écritures — tresorerie — 455000')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/ecritures')
    expect(screen.getByRole('button', { name: 'Comptabilité : engagement' })).toBeTruthy()
    expect(screen.getByText('Écritures — engagement — 108000')).toBeTruthy()
  })

  it.each([
    ['cloture', 'Clôture'], ['estimation', 'Estimation'], ['financement', 'Financement'], ['cotisations', 'Cotisations'],
    ['statistiques', 'Balance des comptes'],
  ])(
    'l’onglet %s reçoit le modèle du dossier affiché',
    async (onglet, libelle) => {
      await afficher(`/dossiers/d1/${onglet}`)
      expect(screen.getByText(`${libelle} — modèle tresorerie`)).toBeTruthy()
      cleanup()

      await afficher(`/dossiers/d2/${onglet}`)
      expect(screen.getByText(`${libelle} — modèle engagement`)).toBeTruthy()
    },
  )

  it('l’onglet Bilan reçoit le modèle entier du dossier affiché, sous le sélecteur d’exercice', async () => {
    await afficher('/dossiers/d1/bilan')
    expect(screen.getByText('Bilan — modèle tresorerie — dirigeant 455000')).toBeTruthy()
    expect(screen.getByRole('tablist', { name: 'Exercice' })).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/bilan')
    expect(screen.getByText('Bilan — modèle engagement — dirigeant 108000')).toBeTruthy()
  })

  it('l’onglet Cotisations reçoit le modèle entier : le compte du dirigeant compris', async () => {
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText('Cotisations — dirigeant 455000')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/cotisations')
    expect(screen.getByText('Cotisations — dirigeant 108000')).toBeTruthy()
  })

  it('l’onglet Clôture reçoit le modèle entier, et mène à l’écran où lever un préalable', async () => {
    await afficher('/dossiers/d1/cloture')
    expect(screen.getByText('Clôture — dirigeant 455000')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Lever un préalable dans Banque' })) })
    expect(screen.getByText('Banque — TVA exonéré')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/cloture')
    expect(screen.getByText('Clôture — dirigeant 108000')).toBeTruthy()
  })

  // Clôture mène à l'exercice que la validation réclame d'abord, qui peut ne porter ni pièce, ni mouvement, ni écriture :
  // l'en-tête le montre choisi, plutôt que de laisser croire qu'on lit un autre exercice que celui affiché.
  it('l’en-tête montre l’exercice choisi depuis Clôture, même quand rien ne le porte', async () => {
    await afficher('/dossiers/d1/cloture')
    expect(within(screen.getByRole('tablist', { name: 'Exercice' })).queryAllByRole('tab', { name: '2019' })).toHaveLength(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Choisir l’exercice 2019' })) })
    const exercice = screen.getByRole('tablist', { name: 'Exercice' })
    expect(within(exercice).getByRole('tab', { selected: true }).textContent).toBe('2019')
    // Rangé avec les autres, du plus récent au plus ancien.
    expect(within(exercice).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Toutes', '2026', '2025', '2019'])
  })

  // La carte Véhicules de l'onglet Informations écrit le forfait kilométrique face au compte du dirigeant que
  // désigne le modèle (lib/forfaitKilometrique.ts).
  it('l’onglet Informations reçoit le modèle du dossier affiché', async () => {
    await afficher('/dossiers/d1/informations')
    expect(screen.getByText('Informations — tresorerie — 455000')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/informations')
    expect(screen.getByText('Informations — engagement — 108000')).toBeTruthy()
  })

  // L'IDENTITÉ LÉGALE (A5b2) : l'onglet Informations reçoit les quatre colonnes du dossier AFFICHÉ — `undefined` quand la lecture
  // ne les portait pas, jamais nul — et la page fusionne dans son dossier ce que la base a rendu après l'écriture.
  it('l’onglet Informations reçoit l’identité légale du dossier affiché, et « non lue » une colonne que la lecture n’a pas portée', async () => {
    await afficher('/dossiers/d2/informations')
    expect(screen.getByText(/Identité légale — Bravo Santé SELARL — Lille — 5485 — 40000 — adresse 2 rue des Essais/)).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d1/informations')
    expect(screen.getByText(/Identité légale — non lue — non lue — non lue — non lue — adresse \(vide\)/)).toBeTruthy()
  })

  it('fusionne dans le dossier les six valeurs que la base a rendues, et rien d’autre', async () => {
    await afficher('/dossiers/d2/informations')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire l’identité (double)' })) })
    expect(screen.getByText(/Identité légale — Rendue — Nantes — 5710 — 1500.5 — adresse 3 rue du Double — SIRET passé 33333333333333/)).toBeTruthy()

    // Une écriture qui ne portait que le SIRET et l'adresse laisse les quatre colonnes comme elles étaient.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire le SIRET seul (double)' })) })
    expect(screen.getByText(/Identité légale — Rendue — Nantes — 5710 — 1500.5 — adresse \(vide\) — SIRET passé 44444444444444/)).toBeTruthy()
  })

  it('ne fusionne pas dans l’autre dossier : l’identité écrite sur d2 ne touche pas d1', async () => {
    await afficher('/dossiers/d2/informations')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Écrire l’identité (double)' })) })
    cleanup()
    await afficher('/dossiers/d1/informations')
    expect(screen.getByText(/Identité légale — non lue — non lue — non lue — non lue/)).toBeTruthy()
  })

  it('un modèle changé dans l’onglet Écritures se voit aussitôt dans l’en-tête', async () => {
    await afficher('/dossiers/d1/ecritures')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Passer en engagement' })) })
    expect(screen.getByRole('button', { name: 'Comptabilité : engagement' })).toBeTruthy()
    expect(screen.getByText('Écritures — engagement — 455000')).toBeTruthy()
  })
})

// LES EXERCICES VALIDÉS (ligne 26.6, étape d) : la page les lit avec l'identité du dossier et les fournit à ses
// onglets, qui y lisent la FRONTIÈRE — ce que la validation a figé. Un onglet qui ne la connaîtrait pas proposerait
// de modifier ce que la base refuse, et crierait « à régénérer » sur ce que rien ne réécrira plus.
describe('Page d’un dossier — les exercices validés', () => {
  it('chaque onglet reçoit la frontière du dossier affiché', async () => {
    faux.valides = { d1: [2024, 2025] }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText('Vue d’ensemble — frontière 2025-12-31')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/checklist')
    expect(screen.getByText('Vue d’ensemble — frontière aucune')).toBeTruthy()
  })

  it('pendant la lecture des exercices validés du dossier suivant, aucun onglet ne garde la frontière du précédent', async () => {
    faux.valides = { d1: [2025] }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText('Vue d’ensemble — frontière 2025-12-31')).toBeTruthy()

    const b = retenue()
    faux.retenuesValides.d2 = b.promesse
    await allerAuDossier('Bravo Santé')
    expect(screen.queryAllByText(/Vue d’ensemble — frontière/)).toHaveLength(0)

    await act(async () => { b.relacher() })
    expect(await screen.findByText('Vue d’ensemble — frontière aucune')).toBeTruthy()
  })

  it('illisibles, ils le disent et les écrans ne s’affichent pas ; « Réessayer » relit', async () => {
    faux.erreurValides = 'refus simulé'
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText(/Les exercices validés de ce dossier n’ont pas pu être lus \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu\)/)).toBeTruthy()
    expect(document.body.textContent).not.toContain('refus simulé')
    expect(screen.queryAllByText('Vue d’ensemble du dossier')).toHaveLength(0)
    // L'identité, elle, a été lue : l'en-tête le dit.
    expect(titre()).toBe('Cabinet Hélène')

    faux.erreurValides = null
    faux.valides = { d1: [2025] }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(screen.getByText('Vue d’ensemble — frontière 2025-12-31')).toBeTruthy()
  })

  it('un exercice validé reste au sélecteur de l’en-tête, même quand rien ne le porte', async () => {
    faux.valides = { d1: [2020] }
    await afficher('/dossiers/d1/pieces')
    const exercice = screen.getByRole('tablist', { name: 'Exercice' })
    expect(within(exercice).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Toutes', '2026', '2025', '2020'])
  })

  // CHARGE2-Q1 (30/11/2026) : recomposé à chaque rendu de la page, le modèle était un objet neuf, et Clôture refaisait la 2035 et
  // les préalables de chaque exercice (son `useMemo` en dépend). Il garde son identité tant que le dossier et son plan ne changent
  // pas — et se refait quand ils changent.
  it('le modèle garde son identité d’un rendu de la page à l’autre, et se refait avec le dossier', async () => {
    faux.valides = { d1: [2024] }
    await afficher('/dossiers/d1/cloture')
    expect(screen.getByText('Clôture — modèle tresorerie')).toBeTruthy()
    const premier = modelesDeCloture.at(-1)
    modelesDeCloture.length = 0
    faux.valides = { d1: [2024, 2025] }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Relire les exercices validés' })) })
    expect(screen.getByText('Clôture — frontière 2025-12-31')).toBeTruthy()
    // La page s'est rendue de nouveau (la frontière a changé), avec le même modèle.
    expect(modelesDeCloture.length).toBeGreaterThan(0)
    expect(modelesDeCloture.every((m) => m === premier)).toBe(true)

    // Un autre dossier, sans quitter la page : par la barre latérale, puis son onglet Clôture.
    await allerAuDossier('Bravo Santé')
    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('button', { name: 'Comptabilité' })) })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: 'Clôture' })) })
    expect(await screen.findByText('Clôture — modèle engagement')).toBeTruthy()
    expect(modelesDeCloture.at(-1)).not.toBe(premier)
  })

  it('une validation faite dans Clôture déplace la frontière pour tous les onglets', async () => {
    faux.valides = { d1: [2024] }
    await afficher('/dossiers/d1/cloture')
    expect(screen.getByText('Clôture — frontière 2024-12-31')).toBeTruthy()
    const lectures = faux.lecturesValides

    faux.valides = { d1: [2024, 2025] }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Relire les exercices validés' })) })
    expect(faux.lecturesValides).toBe(lectures + 1)
    expect(screen.getByText('Clôture — frontière 2025-12-31')).toBeTruthy()
    // Et l'onglet suivant la lit aussi.
    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: "Vue d'ensemble" })) })
    expect(screen.getByText('Vue d’ensemble — frontière 2025-12-31')).toBeTruthy()
  })
})

// LE PLAN COMPTABLE DU DOSSIER (ligne 43, étape PC3) : lu avec le dossier, par `plan_du_dossier`, il entre dans le modèle
// comptable que chaque onglet reçoit ; entier ou rien — absent, refusé, incomplet ou illisible, aucun onglet ne se monte et
// la page le dit ; et le compte du dirigeant n'entre au modèle que validé par lui.
describe('Page d’un dossier — le plan comptable', () => {
  // Un plan où chaque rôle se tient sur un autre compte que son défaut (lib/planComptable.ts, `PLAN_DECALE`) : le dirigeant
  // du dossier d1 y est donc au 455100, plus au 455000.
  const decale = async () => (await import('../lib/planComptable')).PLAN_DECALE

  it('lu avec le dossier, il atteint les onglets par le modèle — le plan du dossier, pas le défaut', async () => {
    faux.plans = { d1: { ...(await decale()) } }
    faux.dossiers.d1.compte_notes_de_frais = '455100' as never
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText('Cotisations — plan : banque 512100, exploitant 108100')).toBeTruthy()
    expect(screen.getByText('Cotisations — dirigeant 455100')).toBeTruthy()
    cleanup()

    await afficher('/dossiers/d2/cotisations')
    expect(screen.getByText('Cotisations — plan : banque 512000, exploitant 108000')).toBeTruthy()
  })

  // Ligne 28.65 : la situation du Financement compte les frais d'un mouvement d'encaissements d'un dossier basculé, au compte
  // des services bancaires de SON plan. Le réglage absent de la ligne lue n'est jamais une bascule.
  // Ligne 28.65, étape VF8c : l'onglet Factures reçoit la source des ventes, lue avec le dossier, et ses exercices validés,
  // lus en entier avant qu'il se monte ; le réglage absent de la ligne lue est illisible, jamais « pas basculé ».
  it('Factures reçoit la source des ventes et les exercices validés du dossier', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, ventes_par_les_factures: false }
    await afficher('/dossiers/d1/factures')
    expect(screen.getByTestId('reglage-des-ventes').textContent).toBe('{"etat":"non_bascule","anneesValidees":[]}')
    cleanup()

    faux.dossiers.d2 = { ...faux.dossiers.d2, ventes_par_les_factures: true }
    faux.valides.d2 = [2024, 2025]
    await afficher('/dossiers/d2/factures')
    expect(JSON.parse(screen.getByTestId('reglage-des-ventes').textContent ?? ''))
      .toEqual({ etat: 'bascule', modeComptable: faux.dossiers.d2.mode_comptable, anneesValidees: [2024, 2025] })
    cleanup()

    const { ventes_par_les_factures: _omise, ...sansReglage } = faux.dossiers.d1
    faux.dossiers.d1 = sansReglage
    await afficher('/dossiers/d1/factures')
    expect(screen.getByTestId('reglage-des-ventes').textContent).toBe('{"etat":"illisible","motif":"le réglage n’est pas lisible"}')
  })

  // Étape VF8b : la carte « Source des ventes » de l'onglet Informations rend à la page le réglage écrit, avec le dossier écrit ;
  // la page le fusionne dans CE dossier, et l'onglet Factures le voit sans relire la ligne.
  it('la source des ventes rendue par la carte se fusionne dans le dossier écrit, et Factures la voit', async () => {
    faux.dossiers.d1 = { ...faux.dossiers.d1, ventes_par_les_factures: false }
    faux.dossiers.d2 = { ...faux.dossiers.d2, ventes_par_les_factures: false }
    await afficher('/dossiers/d1/informations')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Basculer d1 (double)' })) })
    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: 'Factures émises' })) })
    expect(JSON.parse(screen.getByTestId('reglage-des-ventes').textContent ?? ''))
      .toEqual({ etat: 'bascule', modeComptable: faux.dossiers.d1.mode_comptable, anneesValidees: [] })
    cleanup()

    // Écrite pour d1 pendant que d2 est affiché : d2 n'en reçoit rien.
    await afficher('/dossiers/d2/informations')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Basculer d1 (double)' })) })
    const arbre2 = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre2).getByRole('link', { name: 'Factures émises' })) })
    expect(screen.getByTestId('reglage-des-ventes').textContent).toBe('{"etat":"non_bascule","anneesValidees":[]}')
  })

  it('le Financement reçoit le plan du dossier et le réglage de la bascule', async () => {
    faux.plans = { d1: { ...(await decale()) } }
    faux.dossiers.d1.compte_notes_de_frais = '455100' as never
    await afficher('/dossiers/d1/financement')
    expect(screen.getByText('Financement — non basculé — services bancaires 627100')).toBeTruthy()
    cleanup()

    faux.dossiers.d2 = { ...faux.dossiers.d2, ventes_par_les_factures: true }
    await afficher('/dossiers/d2/financement')
    expect(screen.getByText('Financement — basculé — services bancaires 627000')).toBeTruthy()
  })

  it('l’Estimation reçoit le plan du dossier et le réglage de la bascule (étape VF8g)', async () => {
    faux.plans = { d1: { ...(await decale()) } }
    faux.dossiers.d1.compte_notes_de_frais = '455100' as never
    await afficher('/dossiers/d1/estimation')
    expect(screen.getByText('Estimation — non basculé — services bancaires 627100')).toBeTruthy()
    cleanup()

    faux.dossiers.d2 = { ...faux.dossiers.d2, ventes_par_les_factures: true }
    await afficher('/dossiers/d2/estimation')
    expect(screen.getByText('Estimation — basculé — services bancaires 627000')).toBeTruthy()
  })

  it('pendant sa lecture, aucun onglet ne se monte ; revenu, l’onglet reçoit le plan', async () => {
    const p = retenue()
    faux.retenuesPlan.d1 = p.promesse
    await afficher('/dossiers/d1/cotisations')
    expect(titre()).toBe('Cabinet Hélène')
    expect(screen.queryAllByText(/^Cotisations — /)).toHaveLength(0)
    expect(screen.getByLabelText('Chargement')).toBeTruthy()

    await act(async () => { p.relacher() })
    expect(await screen.findByText('Cotisations — plan : banque 512000, exploitant 108000')).toBeTruthy()
  })

  it('refusé, il le dit et les écrans ne s’affichent pas ; « Réessayer » le relit', async () => {
    faux.erreurPlan = 'refus simulé'
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText(/Le plan comptable de ce dossier n’a pas pu être lu \(plan comptable refusé : refus simulé\)/)).toBeTruthy()
    expect(screen.queryAllByText(/^Cotisations — /)).toHaveLength(0)
    expect(titre()).toBe('Cabinet Hélène')
    const lectures = faux.lecturesPlan

    faux.erreurPlan = null
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(faux.lecturesPlan).toBe(lectures + 1)
    expect(screen.getByText('Cotisations — plan : banque 512000, exploitant 108000')).toBeTruthy()
  })

  it('incomplet — un rôle du catalogue absent —, il le dit : un rôle non lu ne s’écrit pas à son défaut', async () => {
    faux.rolesAbsents = ['banque', 'tva_collectee']
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText(/plan comptable incomplet : 2 rôle\(s\) sur 32 absent\(s\) \(banque, tva_collectee\)/)).toBeTruthy()
    expect(screen.queryAllByText(/^Cotisations — /)).toHaveLength(0)
  })

  it('un compte hors des racines de son rôle le rend illisible', async () => {
    faux.plans = { d1: { banque: '411000' } }
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText(/plan comptable illisible : « 411000 » n’est pas un compte du rôle « banque »/)).toBeTruthy()
    expect(screen.queryAllByText(/^Cotisations — /)).toHaveLength(0)
  })

  it('le compte du dirigeant n’entre au modèle que s’il est celui d’un des trois rôles du plan', async () => {
    // Le plan du dossier tient son associé au 455100 : le 455000 enregistré n'est le compte d'aucun dirigeant.
    faux.plans = { d1: { ...(await decale()) } }
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText(/Le compte du dirigeant de ce dossier \(455000\) n’est le compte d’aucun des trois rôles que son plan comptable lui ouvre \(455100, 108100, 467100\)\. Ses écrans ne s’affichent pas/)).toBeTruthy()
    expect(screen.queryAllByText(/^Cotisations — /)).toHaveLength(0)
  })

  it('pendant la lecture du plan du dossier suivant, aucun onglet ne garde celui du précédent', async () => {
    // Un plan qui ne règle que la banque : gardé à tort, il ferait un modèle valide pour le dossier suivant, dont le
    // dirigeant est au compte par défaut — et ses onglets composeraient à la banque du précédent.
    faux.plans = { d1: { banque: '512100' } }
    await afficher('/dossiers/d1/cotisations')
    expect(screen.getByText('Cotisations — plan : banque 512100, exploitant 108000')).toBeTruthy()

    const p = retenue()
    faux.retenuesPlan.d2 = p.promesse
    // La barre latérale mène à la Vue d'ensemble du dossier suivant : elle aussi reçoit le modèle, donc le plan.
    await allerAuDossier('Bravo Santé')
    expect(screen.queryAllByText(/^(Cotisations — plan|Vue d’ensemble — banque)/)).toHaveLength(0)

    await act(async () => { p.relacher() })
    expect(await screen.findByText('Vue d’ensemble — banque 512000')).toBeTruthy()
  })
})

// UN DOSSIER QUE LE CABINET N'OUVRE PAS AU COMPTE (23Q2Q2Q1-Q1, voir lib/dossiersOuverts.ts). La base rend à un membre de
// l'équipe les dossiers dont il est client, et une adresse directe y mène encore ; leurs écrans n'en montreraient que ce qu'un
// client lit — ses pièces, rien des écritures ni de la TVA — et le plan s'y refuse. La page le dit, sans onglet, sans parcours,
// sans assistant ; illisible, son ouverture retient les écrans et se relit. Données FICTIVES.
describe('Page d’un dossier — un dossier que le cabinet n’ouvre pas au compte', () => {
  const ferme = () => screen.queryByText(DOSSIER_FERME_PAR_LE_CABINET)

  it('ouvert par son adresse, il le dit, sans onglet, parcours, geste ni assistant', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd1' }]
    faux.ouvertures = { d1: false }
    await afficher('/dossiers/d1/checklist')
    expect(titre()).toBe('Cabinet Hélène')
    expect(screen.getByRole('status').textContent).toBe(DOSSIER_FERME_PAR_LE_CABINET + POUR_OUVRIR_LE_DOSSIER)
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()
    // Le plan s'y refuse : la page dit pourquoi les écrans manquent, pas que le plan n'a pas pu être lu.
    expect(screen.queryByText(/Le plan comptable de ce dossier n’a pas pu être lu/)).toBeNull()
    expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()
    // Ni la barre des onglets du dossier (DossierParcours), qui ne mènerait qu'à cette même page.
    expect(document.querySelector('.nav-groupes')).toBeNull()
    expect(screen.queryByRole('button', { name: /^TVA :|^Comptabilité :|Détecter la profession/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull()
    // Ni la bulle du téléphone : l'assistant de ce dossier n'est pas monté.
    expect(screen.queryByRole('button', { name: "Ouvrir l'assistant" })).toBeNull()
    // La barre ne le connaît pas : il n'est pas parmi les dossiers que le cabinet ouvre au compte.
    expect(within(screen.getByRole('region', { name: 'Dossier ouvert' })).getByText('Ce dossier')).toBeTruthy()
  })

  it('dont il est client, et que le cabinet lui ouvre aussi, il se monte comme les autres', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd1' }]
    faux.ouvertures = { d1: true }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    expect(ferme()).toBeNull()
    expect(screen.getByRole('button', { name: 'Assistant' })).toBeTruthy()
  })

  it('son ouverture illisible, la page le dit et ne monte aucun écran ; « Réessayer » la relit', async () => {
    faux.ouvertures = { d1: { erreur: 'canceling statement due to statement timeout' } }
    await afficher('/dossiers/d1/checklist')
    expect(screen.getByText('L’ouverture de ce dossier à votre compte n’a pas pu être vérifiée (canceling statement due to statement '
      + 'timeout). Ses écrans ne s’affichent pas : ils pourraient n’en montrer que ce qu’un client lit.')).toBeTruthy()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()
    expect(ferme()).toBeNull()
    const lectures = faux.lecturesOuverture

    faux.ouvertures = {}
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(faux.lecturesOuverture).toBe(lectures + 1)
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
  })

  // Une liste lue AVANT que le chef retirez l'assignation : la page ne la croit pas, elle relit l'ouverture. Et l'assistant
  // ouvert sur le dossier précédent ne passe pas sur celui-ci.
  it('une assignation retirée après la lecture de la liste : la page le dit, et l’assistant se retire', async () => {
    faux.acces = [{ id: 'm2', user_id: 'u-equipe', dossier_id: 'd2' }]
    faux.ouvertures = { d2: true }
    await afficher('/dossiers/d1/checklist')
    const volet = screen.getByRole('complementary', { name: 'Panneau contextuel' })
    const entete = screen.getByRole('heading', { level: 1, name: 'Cabinet Hélène' }).closest('header')!
    await act(async () => { fireEvent.click(within(entete).getByRole('button', { name: 'Assistant' })) })
    expect(within(volet).getByText('Assistant de Cabinet Hélène (d1)')).toBeTruthy()

    faux.ouvertures = { d2: false }
    await allerAuDossier('Bravo Santé')
    expect(await screen.findByText(DOSSIER_FERME_PAR_LE_CABINET)).toBeTruthy()
    expect(titre()).toBe('Bravo Santé')
    expect(within(volet).queryByText(/^Assistant de/)).toBeNull()
  })

  // L'ouverture se garde AVEC le dossier lu : celle du dossier quitté ne vaut pas pour le suivant.
  it('pendant la lecture de l’ouverture du dossier suivant, la fermeture du précédent ne s’y affiche pas', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd1' }]
    faux.ouvertures = { d1: false }
    await afficher('/dossiers/d1/checklist')
    expect(ferme()).toBeTruthy()

    const o = retenue()
    faux.retenuesOuverture.d2 = o.promesse
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBe('Bravo Santé')
    expect(ferme()).toBeNull()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()

    await act(async () => { o.relacher() })
    expect(await screen.findByText('Vue d’ensemble du dossier')).toBeTruthy()
  })

  // Le plan d'un dossier fermé se refuse, souvent AVANT le retour de l'ouverture : son refus ne se dit pas comme une panne.
  it('avant le retour de son ouverture, le refus de son plan ne se dit pas ; revenue, la page dit la fermeture', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u-equipe', dossier_id: 'd1' }]
    faux.ouvertures = { d1: false }
    const o = retenue()
    faux.retenuesOuverture.d1 = o.promesse
    await afficher('/dossiers/d1/checklist')
    expect(titre()).toBe('Cabinet Hélène')
    expect(faux.lecturesPlan).toBeGreaterThan(0)
    expect(screen.queryByText(/Le plan comptable de ce dossier n’a pas pu être lu/)).toBeNull()
    expect(ferme()).toBeNull()
    expect(screen.getByLabelText('Chargement')).toBeTruthy()

    await act(async () => { o.relacher() })
    expect(await screen.findByText(DOSSIER_FERME_PAR_LE_CABINET)).toBeTruthy()
    expect(screen.queryByText(/Le plan comptable de ce dossier n’a pas pu être lu/)).toBeNull()
  })

  // Une lecture plus lente écrit en dernier : l'ouverture du dossier quitté, revenue APRÈS celle du suivant, ne la remplace pas
  // — elle remettrait la page du suivant en attente, sans plus rien pour l'en sortir.
  it('l’ouverture du dossier quitté, revenue après celle du suivant, ne la remplace pas', async () => {
    const o = retenue()
    faux.retenuesOuverture.d1 = o.promesse
    await afficher('/dossiers/d1/checklist')
    await allerAuDossier('Bravo Santé')
    expect(await screen.findByText('Vue d’ensemble du dossier')).toBeTruthy()

    await act(async () => { o.relacher() })
    await act(async () => { await o.promesse })
    expect(titre()).toBe('Bravo Santé')
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
  })
})

// L'ONGLET CAISSE N'EXISTE QUE LA CAISSE EN BASE (ligne 26.6, étape C4) : routable, offert par les deux navigations et affecté de
// l'exercice partagé — l'adresse /dossiers/:id/caisse, sinon, retombe sur la Vue d'ensemble, et la navigation est celle d'hier.
describe('Page d’un dossier — l’onglet Caisse', () => {
  afterEach(() => { drapeauDeLaCaisse.leve = false })

  it('baissé : l’adresse de l’onglet retombe sur la Vue d’ensemble, et aucune navigation ne l’offre', async () => {
    await afficher('/dossiers/d1/caisse')
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    expect(screen.queryByText(/^Caisse — /)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Caisse' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Caisse/ })).toBeNull()
  })

  it('levé : l’onglet se monte avec le modèle, le statut de TVA et la source des ventes du dossier affiché ; la barre latérale y mène', async () => {
    drapeauDeLaCaisse.leve = true
    await afficher('/dossiers/d1/caisse')
    expect(screen.getByText('Caisse — d1 — tresorerie — TVA exonéré — ventes par les pièces')).toBeTruthy()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()
    expect(screen.getByRole('link', { name: 'Caisse' }).getAttribute('href')).toBe('/dossiers/d1/caisse')
    // La navigation de l'onglet mène aux autres : « Banque » (le versement d'espèces s'y classe).
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aller à Banque' })) })
    expect(screen.getByText('Banque — TVA exonéré')).toBeTruthy()
  })

  it('levé : l’exercice partagé s’affiche en tête de l’onglet, comme pour Banque', async () => {
    drapeauDeLaCaisse.leve = true
    await afficher('/dossiers/d1/caisse')
    expect(screen.getByRole('tablist', { name: 'Exercice' })).toBeTruthy()
    cleanup()
    await afficher('/dossiers/d1/informations')
    expect(screen.queryByRole('tablist', { name: 'Exercice' })).toBeNull()
  })
})

// L'ONGLET INVENTAIRE N'EXISTE QUE LE DRAPEAU `INVENTAIRE_EXPORTE` LEVÉ, ET QU'EN ENGAGEMENT (ligne 35, INV5) : baissé, l'adresse
// /dossiers/:id/inventaire retombe sur la Vue d'ensemble, rien ne se monte, aucune navigation ne l'offre ; levé, un dossier en
// engagement le monte avec son modèle, son nom et son statut de TVA, un dossier en trésorerie dit seulement pourquoi il n'en a pas.
describe('Page d’un dossier — l’onglet Inventaire', () => {
  afterEach(() => { drapeauDeLInventaire.leve = false })

  it('baissé : l’adresse retombe sur la Vue d’ensemble, rien ne se monte, aucune navigation ne l’offre', async () => {
    await afficher('/dossiers/d2/inventaire')
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    expect(screen.queryByText(/^Inventaire — /)).toBeNull()
    expect(screen.queryByText(/L’inventaire ne s’écrit qu’en comptabilité d’engagement/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Inventaire' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Inventaire/ })).toBeNull()
  })

  it('levé, en engagement : l’onglet se monte avec le dossier, son nom, son modèle et son statut de TVA ; la barre latérale y mène', async () => {
    drapeauDeLInventaire.leve = true
    await afficher('/dossiers/d2/inventaire')
    expect(screen.getByText(`Inventaire — d2 — ${faux.dossiers.d2.nom} — engagement — TVA ${faux.dossiers.d2.assujetti_tva ? 'assujetti' : 'exonéré'}`)).toBeTruthy()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()
    expect(screen.getByRole('link', { name: 'Inventaire' }).getAttribute('href')).toBe('/dossiers/d2/inventaire')
  })

  it('levé, en trésorerie : l’onglet ne se monte pas ; la page dit que l’inventaire ne s’écrit qu’en engagement', async () => {
    drapeauDeLInventaire.leve = true
    await afficher('/dossiers/d1/inventaire')
    expect(screen.getByText('L’inventaire ne s’écrit qu’en comptabilité d’engagement.')).toBeTruthy()
    expect(screen.queryByText(/^Inventaire — /)).toBeNull()
  })

  it('levé : l’exercice partagé s’affiche en tête de l’onglet', async () => {
    drapeauDeLInventaire.leve = true
    await afficher('/dossiers/d2/inventaire')
    expect(screen.getByRole('tablist', { name: 'Exercice' })).toBeTruthy()
  })
})

// OPT3-Q1 (A), 19/11/2026 : à l'intérieur d'un dossier, les onglets, la barre latérale et l'assistant suivent les modules du
// cabinet DU DOSSIER (`modules_ouverts_du_dossier`), lus une fois pour la coque et la page, gardés avec l'identifiant du dossier ;
// hors d'un dossier, ceux du cabinet du compte. Le drapeau baissé : aucune lecture, tout ouvert, comme hier.
// LIB-Q4 (A), 04/12/2026 : l'écran Bilan d'un dossier tenu en trésorerie se nomme « Situation de clôture » dans la barre latérale
// (que la coque rend, sans lire le dossier : la page lui publie le mode qu'elle a lu) et dans la barre d'onglets ; « Bilan » en
// engagement, et « Bilan » tant que le mode du dossier affiché n'est pas lu — jamais le mode du dossier quitté.
describe('Page d’un dossier — l’écran Bilan nommé selon le mode du dossier (LIB-Q4)', () => {
  const arbre = () => screen.getByRole('region', { name: 'Dossier ouvert' })
  const lienDuBilan = (id: string) => arbre().querySelector<HTMLAnchorElement>(`a.barre-lien[href="/dossiers/${id}/bilan"]`)

  it('en trésorerie « Situation de clôture », dans les deux barres ; puis « Bilan » pendant la lecture du dossier suivant et en engagement', async () => {
    await afficher('/dossiers/d1/bilan')
    expect(lienDuBilan('d1')?.textContent).toBe('Situation de clôture')
    expect(within(arbre()).queryByRole('link', { name: 'Bilan' })).toBeNull()
    // La barre d'onglets du dossier (le téléphone, ou la barre latérale réduite), son groupe « Comptabilité » déroulé.
    fireEvent.click([...document.querySelectorAll<HTMLButtonElement>('.nav-groupes .nav-groupe-bouton')]
      .find((x) => x.querySelector('.nav-label-full')?.textContent === 'Comptabilité')!)
    const menu = document.querySelector('.nav-groupes .nav-menu') as HTMLElement
    expect([...menu.querySelectorAll('button')].map((x) => x.textContent)).toContain('Situation de clôture')

    const b = retenue()
    faux.retenuesIdentite.d2 = b.promesse
    await allerAuDossier('Bravo Santé')
    // Le groupe « Comptabilité » déplié d'un clic : l'onglet affiché n'y vit plus.
    const groupe = within(arbre()).getByRole('button', { name: 'Comptabilité' })
    if (groupe.getAttribute('aria-expanded') !== 'true') fireEvent.click(groupe)
    expect(lienDuBilan('d2')?.textContent).toBe('Bilan')

    await act(async () => { b.relacher() })
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo Santé' })).toBeTruthy()
    expect(lienDuBilan('d2')?.textContent).toBe('Bilan')
    expect(within(arbre()).queryByRole('link', { name: 'Situation de clôture' })).toBeNull()
  })
})

describe('Page d’un dossier — les modules du cabinet du dossier (OPT3-Q1)', () => {
  const boutonAssistant = () => {
    const titre1 = screen.queryByRole('heading', { level: 1 })
    return titre1 ? within(titre1.closest('header')!).queryByRole('button', { name: 'Assistant' }) : null
  }
  const TOUT_AU_COMPTE: EtatDesModules = { etat: 'lus', ouverts: TOUS_LES_MODULES }
  const RIEN_AU_COMPTE: EtatDesModules = { etat: 'illisibles', ouverts: [], motif: 'le cabinet du compte n’est pas connu' }

  it('le drapeau baissé : aucune lecture, tous les onglets et l’assistant, comme hier', async () => {
    await afficher('/dossiers/d1/bilan')
    expect(screen.getByText(/^Bilan — modèle/)).toBeTruthy()
    expect(boutonAssistant()).not.toBeNull()
    expect(faux.lecturesModules).toEqual([])
  })

  it('le super-administrateur, sans modules au compte, ouvre le dossier d’un cabinet qui a tout : les modules DU DOSSIER, lus une fois', async () => {
    faux.optionsPrevues = true
    await afficher('/dossiers/d1/bilan', RIEN_AU_COMPTE)
    expect(screen.getByText(/^Bilan — modèle/)).toBeTruthy()
    expect(boutonAssistant()).not.toBeNull()
    expect(screen.queryByText(/n’est pas ouvert au cabinet de ce dossier/)).toBeNull()
    // La barre latérale aussi : l'écran de la tenue y est (son groupe déplié, l'onglet affiché y vivant), nommé « Situation de
    // clôture » dans ce dossier tenu en trésorerie (LIB-Q4 (A)).
    expect(within(screen.getByRole('region', { name: 'Dossier ouvert' })).getByRole('link', { name: 'Situation de clôture' })).toBeTruthy()
    // La coque et la page partagent la même lecture.
    expect(faux.lecturesModules).toEqual(['d1'])
  })

  it('au compte, tout ; le dossier d’un cabinet au socle seul : l’onglet de la tenue mène à la Vue d’ensemble, qui le dit', async () => {
    faux.optionsPrevues = true
    faux.modules = { d1: [] }
    await afficher('/dossiers/d1/bilan', TOUT_AU_COMPTE)
    expect(screen.queryByText(/^Bilan — modèle/)).toBeNull()
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    // NEUF-Q2 (A) : l'onglet et son module nommés, avec qui l'ouvre ; sous le nom que la barre lui donne dans ce dossier tenu
    // en trésorerie (LIB-Q4 (A)).
    expect(screen.getByText(phraseDuModuleFerme('L’onglet « Situation de clôture »', 'tenue', 'dossier'))).toBeTruthy()
    expect(boutonAssistant()).toBeNull()
    // Ni sous un nom ni sous l'autre (LIB-Q4 (A)) : aucun lien vers l'écran.
    expect(screen.getByRole('region', { name: 'Dossier ouvert' }).querySelector('a[href="/dossiers/d1/bilan"]')).toBeNull()
  })

  it('le même avis d’un dossier tenu en engagement nomme « Bilan » (LIB-Q4 (A))', async () => {
    faux.optionsPrevues = true
    faux.modules = { d2: [] }
    await afficher('/dossiers/d2/bilan', TOUT_AU_COMPTE)
    expect(screen.getByText(phraseDuModuleFerme('L’onglet « Bilan »', 'tenue', 'dossier'))).toBeTruthy()
    expect(screen.queryByText(/Situation de clôture/)).toBeNull()
  })

  it('en lecture : aucun onglet, ni l’onglet de l’adresse jugé fermé, et la barre latérale attend ; puis les onglets', async () => {
    faux.optionsPrevues = true
    const r = retenue()
    faux.retenuesModules = { d1: r.promesse }
    await afficher('/dossiers/d1/bilan', TOUT_AU_COMPTE)
    expect(screen.queryByText(/^Bilan — modèle/)).toBeNull()
    expect(screen.queryByText('Vue d’ensemble du dossier')).toBeNull()
    expect(screen.queryByText(/n’est pas ouvert au cabinet de ce dossier/)).toBeNull()
    expect(screen.getByLabelText('Chargement des écrans du dossier')).toBeTruthy()
    await act(async () => { r.relacher() })
    expect(screen.getByText(/^Bilan — modèle/)).toBeTruthy()
    expect(screen.queryByLabelText('Chargement des écrans du dossier')).toBeNull()
  })

  it('illisibles : le côté fermé, le socle seul, et la page le dit', async () => {
    faux.optionsPrevues = true
    faux.modules = { d1: { erreur: 'refusé' } }
    await afficher('/dossiers/d1/bilan', TOUT_AU_COMPTE)
    expect(screen.getByText(MOTS_DU_REFUS.optionsDuDossierIllisibles)).toBeTruthy()
    // NEUF-Q2 (A) : l'onglet de l'adresse se nomme avec son module, jamais dit fermé d'une lecture ratée.
    expect(screen.getByText(phraseDuModuleIllisible('L’onglet « Situation de clôture »', 'tenue', 'dossier'))).toBeTruthy()
    expect(screen.queryByText(/n’est pas ouvert/)).toBeNull()
    expect(screen.queryByText(/^Bilan — modèle/)).toBeNull()
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    expect(boutonAssistant()).toBeNull()
  })

  it('la réponse d’un dossier quitté, arrivée la dernière, ne s’affiche pas dans le suivant', async () => {
    faux.optionsPrevues = true
    const r = retenue()
    faux.retenuesModules = { d1: r.promesse }
    faux.modules = { d1: TOUS_LES_MODULES, d2: ['tenue'] }
    await afficher('/dossiers/d1/checklist', TOUT_AU_COMPTE)
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBe('Bravo Santé')
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    // Celle de d1 (l'assistant ouvert) revient après : d2 reste sans assistant.
    await act(async () => { r.relacher() })
    expect(titre()).toBe('Bravo Santé')
    expect(boutonAssistant()).toBeNull()
    // Et d2 garde SES modules lus : ses onglets restent montés, la page ne repart pas en lecture.
    expect(screen.getByText('Vue d’ensemble du dossier')).toBeTruthy()
    expect(screen.queryByLabelText('Chargement des écrans du dossier')).toBeNull()
    expect(faux.lecturesModules).toEqual(['d1', 'd2'])
  })
})

// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts) : la page la lit du dossier AFFICHÉ et la passe à la règle de « l'exercice
// précédent réclamé » de la Vue d'ensemble et de la révision — SOUS le drapeau de sa migration, joué dans ses deux états : baissé, nulle,
// et la règle d'hier tourne à l'identique, même sur une ligne qui porterait déjà l'année. L'onglet Informations reçoit la colonne
// TELLE QUE LA LECTURE L'A PORTÉE (`undefined` quand elle ne l'a pas portée : la carte ne s'offre pas), et la page fusionne dans CE
// dossier l'année et la version que la base a rendues.
describe('Page d’un dossier — la première année tenue (NEUF3-Q3 (A))', () => {
  describe('le drapeau baissé : la règle d’hier', () => {
    it('la Vue d’ensemble et la révision reçoivent « non dite », même sur un dossier qui porte une année', async () => {
      faux.dossiers.d1.premiere_annee_tenue = 2026
      await afficher('/dossiers/d1/checklist')
      expect(screen.getByText('Vue d’ensemble — première année non dite')).toBeTruthy()
      cleanup()
      await afficher('/dossiers/d1/revision')
      expect(screen.getByText('Révision — première année non dite')).toBeTruthy()
    })
  })

  describe('le drapeau levé', () => {
    beforeEach(() => { faux.premiereAnneePrevue = true })

    it('la Vue d’ensemble et la révision reçoivent l’année du dossier affiché', async () => {
      faux.dossiers.d1.premiere_annee_tenue = 2026
      await afficher('/dossiers/d1/checklist')
      expect(screen.getByText('Vue d’ensemble — première année 2026')).toBeTruthy()
      cleanup()
      await afficher('/dossiers/d1/revision')
      expect(screen.getByText('Révision — première année 2026')).toBeTruthy()
    })

    it('une année nulle, ou une colonne que la lecture n’a pas portée : « non dite » — tout se réclame comme hier', async () => {
      faux.dossiers.d1.premiere_annee_tenue = null
      await afficher('/dossiers/d1/checklist')
      expect(screen.getByText('Vue d’ensemble — première année non dite')).toBeTruthy()
      cleanup()
      // d2 ne porte pas la colonne : la lecture d'avant la migration.
      await afficher('/dossiers/d2/checklist')
      expect(screen.getByText('Vue d’ensemble — première année non dite')).toBeTruthy()
      cleanup()
      await afficher('/dossiers/d2/revision')
      expect(screen.getByText('Révision — première année non dite')).toBeTruthy()
    })

    it('l’année d’un dossier ne passe pas à l’autre : d2, sans année, reste « non dite » quand d1 porte 2026', async () => {
      faux.dossiers.d1.premiere_annee_tenue = 2026
      await afficher('/dossiers/d1/checklist')
      expect(screen.getByText('Vue d’ensemble — première année 2026')).toBeTruthy()
      await allerAuDossier('Bravo Santé')
      expect(titre()).toBe('Bravo Santé')
      expect(screen.getByText('Vue d’ensemble — première année non dite')).toBeTruthy()
      expect(screen.queryByText('Vue d’ensemble — première année 2026')).toBeNull()
    })
  })

  describe('l’onglet Informations', () => {
    it('reçoit la colonne telle que la lecture l’a portée — « non lue » quand elle ne l’était pas, jamais nulle —, la version du dossier lu', async () => {
      faux.premiereAnneePrevue = true
      faux.dossiers.d2.premiere_annee_tenue = 2026
      faux.dossiers.d2.updated_at = '2026-11-29T08:00:00Z'
      await afficher('/dossiers/d2/informations')
      expect(screen.getByText('Première année tenue — 2026 — version 2026-11-29T08:00:00Z')).toBeTruthy()
      cleanup()
      await afficher('/dossiers/d1/informations')
      expect(screen.getByText('Première année tenue — non lue — version (aucune)')).toBeTruthy()
      cleanup()
      faux.dossiers.d1.premiere_annee_tenue = null
      await afficher('/dossiers/d1/informations')
      expect(screen.getByText('Première année tenue — (vide) — version (aucune)')).toBeTruthy()
    })

    it('fusionne dans le dossier l’année ET la version que la base a rendues : le geste suivant les trouve', async () => {
      faux.premiereAnneePrevue = true
      faux.dossiers.d2.premiere_annee_tenue = null
      faux.dossiers.d2.updated_at = '2026-11-29T08:00:00Z'
      await afficher('/dossiers/d2/informations')
      expect(screen.getByText('Première année tenue — (vide) — version 2026-11-29T08:00:00Z')).toBeTruthy()
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Dire 2027 (double)' })) })
      expect(screen.getByText('Première année tenue — 2027 — version 2026-12-03T09:00:00Z')).toBeTruthy()
    })

    it('ne fusionne pas dans l’autre dossier : l’année dite sur d2 ne touche pas d1', async () => {
      faux.premiereAnneePrevue = true
      await afficher('/dossiers/d2/informations')
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Dire 2027 (double)' })) })
      cleanup()
      await afficher('/dossiers/d1/informations')
      expect(screen.getByText('Première année tenue — non lue — version (aucune)')).toBeTruthy()
    })
  })
})

// LE DOSSIER CONSERVÉ DIX ANS (ligne 44, INAL5 ; 04/12/2026) : la coque le dit sur chaque onglet, une ligne qui mène à l'onglet
// Informations ; jamais d'une lecture pas revenue, refusée, levée, ni d'un autre dossier.
describe('Page d’un dossier — l’avis du dossier conservé', () => {
  const AVIS = 'Ce dossier est conservé jusqu’au 31/12/2035 : il ne reçoit plus de pièce, d’écriture, d’accès client ni de '
    + 'validation. La conservation se lève dans l’onglet Informations.'
  const avis = () => screen.queryByTestId('avis-du-dossier-conserve')

  it('conservé, l’avis se dit sur chaque onglet et mène à l’onglet Informations', async () => {
    faux.conservations = { d1: [{ id: 'c0', jusqu_au: '2026-12-31', levee_le: '2026-01-02T10:00:00Z' }, { id: 'c1', jusqu_au: '2035-12-31', levee_le: null }] }
    await afficher('/dossiers/d1/checklist')
    expect(avis()?.textContent).toContain(AVIS)
    const lien = within(avis()!).getByRole('link', { name: 'Ouvrir l’onglet Informations' })
    expect(lien.getAttribute('href')).toBe('/dossiers/d1/informations')
    await act(async () => { fireEvent.click(lien) })
    expect(screen.getByText(/Formulaire d’identité/)).toBeTruthy()
    // Sur l'onglet Informations, la phrase reste, sans le lien vers lui-même.
    expect(avis()?.textContent).toContain(AVIS)
    expect(within(avis()!).queryByRole('link')).toBeNull()
  })

  it('aucune conservation en cours (levée, ou aucune) : rien', async () => {
    faux.conservations = { d1: [{ id: 'c0', jusqu_au: '2035-12-31', levee_le: '2026-11-02T10:00:00Z' }] }
    await afficher('/dossiers/d1/checklist')
    expect(faux.lecturesConservation).toBeGreaterThan(0)
    expect(avis()).toBeNull()
  })

  it('illisible : rien — jamais « conservé » d’une lecture ratée', async () => {
    faux.conservations = { d1: [{ id: 'c1', jusqu_au: '2035-12-31', levee_le: null }] }
    faux.erreurConservation = 'panne'
    await afficher('/dossiers/d1/checklist')
    expect(faux.lecturesConservation).toBeGreaterThan(0)
    expect(titre()).toBe('Cabinet Hélène')
    expect(avis()).toBeNull()
  })

  it('pas encore revenue : rien ; revenue, l’avis', async () => {
    faux.conservations = { d1: [{ id: 'c1', jusqu_au: '2035-12-31', levee_le: null }] }
    const lecture = retenue()
    faux.retenuesConservation = { d1: lecture.promesse }
    await afficher('/dossiers/d1/checklist')
    expect(avis()).toBeNull()
    await act(async () => { lecture.relacher() })
    expect(avis()?.textContent).toContain(AVIS)
  })

  it('l’avis de d1 ne se dit pas sous d2', async () => {
    faux.conservations = { d1: [{ id: 'c1', jusqu_au: '2035-12-31', levee_le: null }] }
    const lecture = retenue()
    faux.retenuesConservation = { d2: lecture.promesse }
    await afficher('/dossiers/d1/checklist')
    expect(avis()).not.toBeNull()
    await allerAuDossier('Bravo Santé')
    expect(titre()).toBe('Bravo Santé')
    expect(avis()).toBeNull()
    await act(async () => { lecture.relacher() })
    expect(avis()).toBeNull()
  })

  it('posée par la carte du départ, la coque relit la conservation et l’avis paraît', async () => {
    await afficher('/dossiers/d1/informations')
    expect(avis()).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Conserver d1 (double)' })) })
    expect(avis()?.textContent).toContain(AVIS)
  })
})

// LES ONGLETS SE CHARGENT À LEUR PREMIÈRE VISITE (07/12/2026, `lazy`) : pendant que le morceau arrive, seul l'onglet dit
// « Chargement… », l'en-tête et le parcours restent ; un morceau périmé se dit dans l'onglet avec « Recharger », sans démonter la
// page ; l'onglet suivant efface l'avis, la page restée montée (le plan n'est pas relu). Une navigation par la barre passe, elle, en
// transition (react-router) : l'onglet quitté reste affiché jusqu'à l'arrivée du morceau, jamais un vide.
describe('Page d’un dossier — un onglet chargé à sa première visite', () => {
  afterEach(() => { faux.retenueSupplements = null; faux.supplementsPerime = false; vi.restoreAllMocks() })

  it('« Chargement… » dans l’onglet seul, puis l’avis du morceau périmé, puis l’onglet suivant, la page restée montée', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const recharger = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload: recharger })
    const morceau = retenue()
    faux.retenueSupplements = morceau.promesse
    faux.supplementsPerime = true
    await afficher('/dossiers/d1/supplements')
    expect(titre()).toBe('Cabinet Hélène')
    expect(screen.getByRole('region', { name: 'Dossier ouvert' })).toBeTruthy()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByText(PHRASE_DU_MORCEAU_PERIME)).toBeNull()
    const lecturesDuPlan = faux.lecturesPlan
    expect(lecturesDuPlan).toBeGreaterThan(0)

    await act(async () => { morceau.relacher() })
    expect(await screen.findByText(PHRASE_DU_MORCEAU_PERIME)).toBeTruthy()
    expect(titre()).toBe('Cabinet Hélène')
    expect(screen.queryByText('Chargement…')).toBeNull()
    expect(recharger).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(recharger).toHaveBeenCalledTimes(1)

    const arbre = screen.getByRole('region', { name: 'Dossier ouvert' })
    await act(async () => { fireEvent.click(within(arbre).getByRole('link', { name: 'Justificatifs' })) })
    expect(screen.queryByText(PHRASE_DU_MORCEAU_PERIME)).toBeNull()
    expect(screen.getByText('Justificatifs — SIRET 11111111111111')).toBeTruthy()
    expect(faux.lecturesPlan).toBe(lecturesDuPlan)
  })
})
