import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InformationsTab from './InformationsTab'
import {
  CAPITAL_ILLISIBLE, IDENTITE_NON_ENREGISTREE, PHRASE_IDENTITE_LEGALE, PHRASE_IDENTITE_LEGALE_FIGEE, PHRASE_IDENTITE_LEGALE_NON_LUE, RAISON_DENOMINATION_EI,
} from '../../lib/identiteLegaleVue'
import { LIBELLE_ADRESSE_IDENTITE, LIBELLE_DENOMINATION_IDENTITE, LIBELLE_RCS_VILLE_IDENTITE } from '../../lib/droitsAcces'
import { CATEGORIES_JURIDIQUES } from '../../lib/categoriesJuridiques'
import { REFUS_IDENTITE_LEGALE } from '../../lib/parametresFacturation'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { RENVOI_AVANT_LA_SUPPRESSION, rappelDeLaSauvegarde } from '../../lib/avantLaSuppression'
import { ModulesFournis } from '../../context/ModulesOuverts'
import type { ModuleOptionnel } from '../../lib/modulesDuCabinet'
import { typo } from '../../lib/typographie'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'
import { INFORMATIONS_PAS_ENCORE_RENSEIGNEES, PHRASE_DU_VEHICULE_DECLARE } from '../../lib/informationsDossier'

// LA SUPPRESSION D'UN DOSSIER EST LE GESTE LE PLUS IRRÉVERSIBLE DE L'APPLICATION, et c'est celui
// auquel se ramène une demande d'effacement — les données de patients sont dans les FICHIERS, pas
// dans les tables (RGPD.md §4).
//
// `suppressionDossier.test.ts` garde le CALCUL : la fonction sait dire ce qu'elle n'a pas retiré.
// Aucun test de `src/lib` ne peut garder ce que ce fichier-ci garde — que l'écran le MONTRE. Le
// piège est visible dans le code : le gestionnaire naviguait vers la liste des dossiers dès que la
// suppression avait réussi, et un message posé après ce `navigate` partirait avec l'écran. C'est la
// même famille que le bilan d'un pack : un livrable incomplet le DIT, il ne se contente pas d'être
// incomplet.
const faux = vi.hoisted(() => ({
  // Le drapeau du départ d'un client (INAL5, en production depuis le 04/12/2026), joué dans ses deux états ; levé, ce que la
  // lecture du départ rend (`null` : pas encore lue).
  departLeve: true,
  depart: null as unknown,
  // Le drapeau de la première année tenue (NEUF3-Q3 (A)), joué dans ses deux états.
  premiereAnneeTenuePrevue: false,
  // Le drapeau de la section des paiements de l'assurance maladie (NOE3/NOE4), joué dans ses deux états.
  paiementsAssuranceMaladie: false,
  // Ce que la lecture des imports rend (NOE4Q1-Q2 (A)) : `null`, pas revenue.
  paiementsLus: null as unknown,
  // Ce que la lecture d'un import du facturé rend (PURGE-Q1 (A)) : vrai seulement d'une ligne lue ; et le module qu'elle a reçu.
  factureLu: false,
  facturesDemandees: [] as { dossierId: string; actif: boolean }[],
  bilan: { demandes: 0, retires: 0, echecs: [] as unknown[], inventaireIncomplet: false },
  message: '',
  navigations: [] as string[],
  // Ce que la lecture des informations rend. `erreur` non nulle veut dire « on ne SAIT PAS ce que
  // porte le dossier » — et le formulaire, lui, a exactement la même tête que sur un dossier neuf.
  lecture: { informations: null as unknown, erreur: null as string | null },
  enregistrements: [] as unknown[],
  // La ligne que chaque enregistrement retient (VERS-Q1), le refus qu'il rend, et le nombre de lectures parties.
  lignesRetenues: [] as unknown[],
  refusEnregistrement: null as { message: string; changee: boolean; coupee?: boolean } | null,
  lecturesInformations: 0,
  // Les montages de la carte Véhicules (relecture adverse du 12/12/2026) : un enregistrement ne remonte pas les cartes voisines.
  montagesVehicules: 0,
  // La lecture des informations retenue tant que le cas ne la libère pas.
  porteLecture: null as Promise<void> | null,
  // Les générations d'archive et les lignes `packs` (SAUV-Q1 (A) : plus aucune ne part d'ici), et les suppressions parties,
  // qui attendent leur porte quand le test la pose — la fenêtre pendant laquelle un second clic arrive.
  generations: 0,
  insertionsPacks: 0,
  erreurPack: null as { message: string } | null,
  suppressions: 0,
  porteSuppression: null as Promise<void> | null,
  erreurSuppression: null as Error | null,
  // L'écriture de l'identité du dossier (`dossiers`, une seule fois pour les six colonnes) : ce qui est parti avec ses colonnes
  // relues, la porte qui la retient, la réponse de la base (une erreur, aucune ligne, ou une ligne qui n'est pas celle qu'on a
  // envoyée), et ce que la page en a reçu.
  ecritures: [] as { mise: Record<string, unknown>; colonnes: string }[],
  porteIdentite: null as Promise<void> | null,
  erreurIdentite: null as { message: string; code?: string } | null,
  aucuneLigne: false,
  reponseIdentite: null as ((mise: Record<string, unknown>) => Record<string, unknown>) | null,
  identitesRendues: [] as unknown[],
  // VERS-Q2 : les filtres d'égalité de l'écriture de l'identité (la version du dossier retenue), et les relectures demandées.
  filtresIdentite: [] as [string, unknown][],
  relecturesDuDossier: 0,
  // La conservation posée ou levée par la carte du départ, relayée à la coque (`onDepartEcrit`), et le geste de la carte.
  departsEcrits: 0,
  gesteDuDepart: null as null | (() => void),
  // Ce que la carte « Source des ventes » a passé à la page (étape VF8b) : le dossier écrit et le réglage rendu.
  reglagesRendus: [] as unknown[],
  // LE DOSSIER DU CABINET (LM1-Q1 (B)) : le drapeau, la désignation et les factures qui partiraient, tels que leurs lectures
  // les rendent (le drapeau baissé par défaut : rien ne change d'hier) ; ce que la suppression a reçu.
  dossierDuCabinetLeve: false,
  designation: null as unknown,
  facturesQuiPartent: null as unknown,
  argumentsSuppression: [] as unknown[],
  // La lecture des copies des fichiers du cabinet (SAUV-Q1 (A)) : ce qu'elle rend, et pour quels cabinets elle est partie.
  copies: { lue: true, derniere: null, derniereAttestee: null, derniereComplete: null } as unknown,
  copiesLues: [] as string[],
  // La dernière sauvegarde que la base garde (SAUVQ1-Q1 (A)) : ce que sa lecture rend, et pour quels dossiers elle est partie.
  derniereSauvegarde: { etat: 'aucune' } as unknown,
  sauvegardesLues: [] as string[],
}))

// LE DÉPART D'UN CLIENT (INAL5) : le drapeau par un accesseur, la lecture rendue par le faux, la carte à son propre test
// (DepartDuClientCard.test.tsx) — ici, seulement ce que la suppression en attend.
vi.mock('../../lib/departDuClient', async (original) => {
  const reel = await original<typeof import('../../lib/departDuClient')>()
  return { ...reel, get DEPART_DU_CLIENT_PREVU() { return faux.departLeve } }
})
vi.mock('../../lib/departDuClientLecture', async (original) => {
  const reel = await original<typeof import('../../lib/departDuClientLecture')>()
  // Rendue pour le dossier demandé : l'onglet ne prend qu'une lecture faite pour SON dossier.
  return {
    ...reel,
    useDepartDuDossier: (dossierId: string) => (faux.departLeve && faux.depart !== null ? { ...(faux.depart as object), dossierId } : null),
  }
})
// La carte du départ, doublée : elle rend le geste qu'elle reçoit, que la page relaie à la coque (la conservation relue).
vi.mock('./DepartDuClientCard', () => ({ default: ({ onDepartEcrit }: { onDepartEcrit: () => void }) => { faux.gesteDuDepart = onDepartEcrit; return null } }))

vi.mock('../../lib/dossierDuCabinet', async (original) => {
  const reel = await original<typeof import('../../lib/dossierDuCabinet')>()
  return { ...reel, get DOSSIER_DU_CABINET_PREVU() { return faux.dossierDuCabinetLeve } }
})
vi.mock('../../lib/dossierDuCabinetLecture', async (original) => {
  const reel = await original<typeof import('../../lib/dossierDuCabinetLecture')>()
  return {
    ...reel,
    useDesignationDuDossier: () => (faux.dossierDuCabinetLeve ? faux.designation : null),
    useFacturesQuiPartent: (_id: string, actif: boolean) => (faux.dossierDuCabinetLeve && actif ? faux.facturesQuiPartent : null),
  }
})

// LA PREMIÈRE ANNÉE TENUE (NEUF3-Q3 (A)) : le drapeau de la migration, joué par un accesseur ; la carte a son propre test
// (PremiereAnneeTenueCard.test.tsx) — ici, seulement où et sous quoi l'onglet la monte, et ce qu'elle reçoit.
vi.mock('../../lib/premiereAnneeTenue', async (original) => ({
  ...await original<typeof import('../../lib/premiereAnneeTenue')>(),
  get PREMIERE_ANNEE_TENUE_PREVUE() { return faux.premiereAnneeTenuePrevue },
}))
vi.mock('./PremiereAnneeTenueCard', () => ({
  default: ({ dossierId, premiereAnnee, versionDuDossier }: { dossierId: string; premiereAnnee: number | null; versionDuDossier: string }) => (
    <p>Carte de la première année — {dossierId} — {premiereAnnee === null ? 'non dite' : premiereAnnee} — {versionDuDossier}</p>
  ),
}))

vi.mock('../../lib/paiementsAssuranceMaladie', async (original) => ({
  ...await original<typeof import('../../lib/paiementsAssuranceMaladie')>(),
  get PAIEMENTS_ASSURANCE_MALADIE_PREVUS() { return faux.paiementsAssuranceMaladie },
}))
vi.mock('../../lib/lecturePaiementsAssuranceMaladie', () => ({
  useLesPaiementsAssuranceMaladie: () => ({ lu: faux.paiementsLus, relire: async () => {} }),
}))
vi.mock('../../lib/lectureDuFactureAssuranceMaladie', () => ({
  useUnImportDuFacture: (dossierId: string, actif: boolean) => {
    faux.facturesDemandees.push({ dossierId, actif })
    return actif && faux.factureLu
  },
}))
vi.mock('../../lib/informationsDossier', async (importOriginal) => ({
  // Les phrases de l'écran restent celles du module (le client Supabase est simulé plus bas) ; seuls la lecture et l'écriture sont fausses.
  ...await importOriginal<typeof import('../../lib/informationsDossier')>(),
  chargerInformationsDossier: async () => {
    faux.lecturesInformations += 1
    if (faux.porteLecture) await faux.porteLecture
    return faux.lecture
  },
  enregistrerInformationsDossier: (_id: string, saisie: unknown, lue: unknown) => {
    faux.enregistrements.push(saisie)
    faux.lignesRetenues.push(lue)
    return Promise.resolve(faux.refusEnregistrement)
  },
}))

// Les deux purges de minimisation (RGPD5-Q1 et Q2) : leurs sections ont leur propre test (PurgesDeMinimisation.test.tsx) ;
// ici, seulement où et sous quoi l'onglet les monte.
vi.mock('./PurgesDeMinimisation', () => ({
  PurgeDesEmpreintesAssuranceMaladie: ({ dossierId }: { dossierId: string }) => <p>Purge des empreintes — {dossierId}</p>,
  PurgeDesConversationsDeLAssistant: ({ dossierId }: { dossierId: string }) => <p>Purge des conversations — {dossierId}</p>,
}))

vi.mock('../../lib/suppressionDossier', () => ({
  supprimerDossierDefinitivement: async (_id: string, qui: unknown) => {
    faux.argumentsSuppression.push(qui)
    faux.suppressions += 1
    await faux.porteSuppression
    if (faux.erreurSuppression) throw faux.erreurSuppression
    return faux.bilan
  },
  messageNettoyage: () => faux.message,
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => (cible: string) => { faux.navigations.push(cible) },
}))

// Le contexte d'authentification décide de l'affichage du bouton : `estChef` seul importe ici, et
// monter un AuthProvider complet ferait dépendre le test d'une session Supabase.
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: true }) }))

// Les cartes voisines font leurs propres lectures et n'ont rien à voir avec ce qu'on garde.
// La carte Véhicules écrit le forfait kilométrique face au compte du dirigeant que désigne le modèle du dossier
// (lib/forfaitKilometrique.ts) : doublée pour montrer le modèle qu'elle REÇOIT.
vi.mock('./VehiculesCard', async () => {
  const { useEffect } = await import('react')
  return {
    default: function VehiculesDouble({ modele }: { modele: { mode: string; compteNotesDeFrais: string } }) {
      useEffect(() => { faux.montagesVehicules += 1 }, [])
      return <p>Véhicules — {modele.mode} — {modele.compteNotesDeFrais}</p>
    },
  }
})
// La carte de la sauvegarde a ses propres tests (SauvegardeCard.test.tsx) : doublée pour rendre à l'onglet une sauvegarde
// téléchargée (SAUV-Q1 (A)), que la confirmation de la suppression rappelle.
vi.mock('./SauvegardeCard', () => ({
  default: ({ onSauvegardee }: { onSauvegardee: (s: unknown) => void }) => (
    <button type="button" onClick={() => onSauvegardee({ nom: 'sauvegarde-fictive.json', faiteLe: '2026-11-28T08:05:00Z', restaurable: true, logosManquants: false, affectationsNonPortees: false })}>
      Télécharger la sauvegarde
    </button>
  ),
}))
// La dernière copie des fichiers du cabinet (SAUV-Q1 (A)) : son module a ses propres tests.
vi.mock('../../lib/copieDesFichiersLecture', () => ({
  lireLesCopiesDuCabinet: async (cabinetId: string) => {
    faux.copiesLues.push(cabinetId)
    return faux.copies
  },
}))
// La dernière sauvegarde téléchargée que la base garde (SAUVQ1-Q1 (A)) : son module a ses propres tests.
vi.mock('../../lib/sauvegardesTelechargeesLecture', () => ({
  lireLaDerniereSauvegardeDuDossier: async (dossierId: string) => {
    faux.sauvegardesLues.push(dossierId)
    return faux.derniereSauvegarde
  },
}))
// La carte « Source des ventes » (étape VF8b) lit et écrit seule, et a ses propres tests (SourceDesVentesCard.test.tsx) :
// doublée pour montrer ce que l'onglet lui PASSE — son dossier, et le chemin du réglage rendu jusqu'à la page.
vi.mock('./SourceDesVentesCard', () => ({
  default: ({ dossierId, onReglageRendu }: {
    dossierId: string
    onReglageRendu: (id: string, r: { ventes_par_les_factures: boolean; ventes_par_les_factures_depuis: string | null }) => void
  }) => (
    <button
      type="button"
      onClick={() => onReglageRendu(dossierId, { ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2026-10-26T09:00:00+00:00' })}
    >
      Source des ventes — {dossierId}
    </button>
  ),
}))
vi.mock('./BalanceCard', () => ({ default: () => null }))
vi.mock('./ModeleDuCabinetDossierCarte', () => ({ default: () => null }))
// La carte « Numérotation des factures » (A9b), offerte depuis A9B-Q0, lit et écrit seule sous l'exercice partagé, et a ses
// propres tests (NumerotationDesFacturesCard.test.tsx) : doublée pour montrer le dossier que l'onglet lui passe.
vi.mock('./NumerotationDesFacturesCard', () => ({
  default: ({ dossierId }: { dossierId: string }) => <p>Numérotation des factures — {dossierId}</p>,
}))
vi.mock('../../lib/packGenerator', () => ({
  generatePack: async () => {
    faux.generations += 1
    return {
      nbPieces: 4, storagePathZip: 'd1/p/pack.zip', storagePathExcel: 'd1/p/recap.xlsx',
      totalTtc: 1200, manquantes: [],
    }
  },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const chaine: Record<string, unknown> = {}
      let mise: Record<string, unknown> | null = null
      let colonnes = ''
      const filtres: [string, unknown][] = []
      Object.assign(chaine, {
        select: (lues?: string) => { colonnes = lues ?? ''; return chaine },
        eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
        // La base rend la ligne qu'elle a écrite, limitée aux colonnes demandées ; sans `update`, rien à rendre.
        maybeSingle: async () => {
          if (mise === null) return { data: null, error: null }
          faux.ecritures.push({ mise, colonnes })
          faux.filtresIdentite = [...filtres]
          await faux.porteIdentite
          if (faux.erreurIdentite) return { data: null, error: faux.erreurIdentite }
          if (faux.aucuneLigne) return { data: null, error: null }
          // VERS-Q1 : la base pose une version neuve, que la ligne écrite rend (VERS-Q2).
          const ecrite: Record<string, unknown> = { updated_at: '2026-11-30T10:00:01Z', ...(faux.reponseIdentite ? faux.reponseIdentite(mise) : mise) }
          const demandees = colonnes.split(',').map((c) => c.trim())
          return { data: Object.fromEntries(demandees.map((c) => [c, ecrite[c] ?? null])), error: null }
        },
        update: (valeurs: Record<string, unknown>) => { mise = valeurs; return chaine },
        // Une ligne `packs` : plus aucune ne part d'ici (SAUV-Q1 (A)) ; compter garde qu'elle ne revient pas.
        insert: () => {
          faux.insertionsPacks += 1
          return Promise.resolve({ error: faux.erreurPack })
        },
      })
      return chaine
    },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
  },
}))

/**
 * Ouvre la confirmation et tape le nom du dossier, comme le fait un opérateur.
 *
 * `ConfirmationSuppression` n'active son bouton que si la saisie vaut EXACTEMENT le nom — on passe
 * donc par le vrai champ (`#confirmation-nom`) plutôt que d'appeler le gestionnaire à la main : c'est
 * cette garde-là qui rend la suppression difficile à déclencher par distraction, et un test qui la
 * contourne ne décrirait plus le geste réel.
 */
async function supprimer(nom: string) {
  const ouvrir = screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ })
  await act(async () => { ouvrir.click() })
  const champ = screen.getByLabelText(/pour confirmer/)
  await act(async () => { fireEvent.change(champ, { target: { value: nom } }) })
  const confirmer = screen.getByRole('button', { name: /^Supprimer définitivement$/ })
  await act(async () => { confirmer.click() })
}

function monter(
  modele: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
  identite: Partial<ComponentProps<typeof InformationsTab>> = {},
  ouverts?: ModuleOptionnel[],
) {
  const onglet = (surcharge: Partial<ComponentProps<typeof InformationsTab>> = {}) => (
    <InformationsTab
      dossierId="d1"
      dossierNom="Cabinet Martin"
      dossierSiret={null}
      dossierAdresse={null}
      dossierCabinetId={null}
      dossierDenomination={null}
      dossierRcsVille={null}
      dossierFormeJuridique={null}
      dossierCapital={null}
      dossierCodeNaf={null}
      onCodeNafUpdated={() => {}}
      modele={modele}
      onIdentiteUpdated={(rendue) => { faux.identitesRendues.push(rendue) }}
      versionDuDossier="2026-11-29T08:00:00Z"
      onDossierARelire={() => { faux.relecturesDuDossier += 1 }}
      onReglageUpdated={(id, reglage) => { faux.reglagesRendus.push([id, reglage]) }}
      onPlanRelu={() => {}}
      onDepartEcrit={() => { faux.departsEcrits += 1 }}
      dossierPremiereAnneeTenue={undefined}
      exercicesClosOuValides={{ cloturees: [], validees: [] }}
      onPremiereAnneeTenueUpdated={() => {}}
      {...identite}
      {...surcharge}
    />
  )
  const enveloppe = (surcharge: Partial<ComponentProps<typeof InformationsTab>>) =>
    ouverts === undefined ? onglet(surcharge) : <ModulesFournis etat={{ etat: 'lus', ouverts }}>{onglet(surcharge)}</ModulesFournis>
  const rendu = render(enveloppe({}))
  // Le même onglet repris sous un autre dossier, comme `DossierDetail`, qui ne se remonte pas d'un dossier à l'autre.
  return { ...rendu, versUnAutreDossier: (surcharge: Partial<ComponentProps<typeof InformationsTab>>) => rendu.rerender(enveloppe(surcharge)) }
}

beforeEach(() => {
  faux.departsEcrits = 0
  faux.gesteDuDepart = null
  faux.departLeve = true
  faux.depart = { etat: 'lue', dossierId: 'd1', exercices: [], paquets: [], conservation: null, accesClient: 0 }
  faux.premiereAnneeTenuePrevue = false
  faux.bilan = { demandes: 0, retires: 0, echecs: [], inventaireIncomplet: false }
  faux.message = ''
  faux.navigations = []
  faux.lecture = { informations: null, erreur: null }
  faux.enregistrements = []
  faux.lignesRetenues = []
  faux.refusEnregistrement = null
  faux.lecturesInformations = 0
  faux.porteLecture = null
  faux.generations = 0
  faux.insertionsPacks = 0
  faux.erreurPack = null
  faux.suppressions = 0
  faux.porteSuppression = null
  faux.erreurSuppression = null
  faux.ecritures = []
  faux.porteIdentite = null
  faux.erreurIdentite = null
  faux.aucuneLigne = false
  faux.reponseIdentite = null
  faux.identitesRendues = []
  faux.filtresIdentite = []
  faux.relecturesDuDossier = 0
  faux.dossierDuCabinetLeve = false
  faux.designation = null
  faux.facturesQuiPartent = null
  faux.argumentsSuppression = []
  faux.copies = { lue: true, derniere: null, derniereAttestee: null, derniereComplete: null }
  faux.copiesLues = []
  faux.derniereSauvegarde = { etat: 'aucune' }
  faux.sauvegardesLues = []
})

describe('le dossier du cabinet : son chef le supprime, la confirmation nomme ses factures (LM1-Q1 (B))', () => {
  const DESIGNATION = {
    etat: 'lue', dossierId: 'd1', cabinetId: 'c1', dossierActuel: 'd1', nomDeLActuel: 'Cabinet Martin',
    actuelPorteUneFactureValidee: true, actuelPorteDesFichesLiees: false, actuelPorteDesLettres: false, porteUnAccesClient: false, porteUneFactureEnMandataire: false,
  }
  const FACTURES = [{ id: 'f2', numero: 'F2026-10' }, { id: 'f1', numero: 'F2026-9' }]

  it('la confirmation dit le nombre et les numéros des factures qui partent, et la suppression reçoit celles qu’elle a nommées', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = DESIGNATION
    faux.facturesQuiPartent = { etat: 'lue', dossierId: 'd1', factures: FACTURES }
    monter()
    await screen.findByRole('button', { name: /Supprimer ce dossier définitivement/ })
    await act(async () => { screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ }).click() })
    expect(document.body.textContent).toContain('C’est le dossier du cabinet : ses 2 factures validées partent avec lui, les factures F2026-9, F2026-10.')
    await act(async () => { fireEvent.change(screen.getByLabelText(/pour confirmer/), { target: { value: 'Cabinet Martin' } }) })
    const confirmer = screen.getByRole('button', { name: /^Supprimer définitivement$/ })
    // Deux clics dans le même `act` : une seule suppression part (le verrou).
    await act(async () => { confirmer.click(); confirmer.click() })
    expect(faux.suppressions).toBe(1)
    expect(faux.argumentsSuppression).toEqual([{ superAdministrateur: undefined, facturesNommees: ['f2', 'f1'] }])
  })

  it('ses factures pas encore lues, puis illisibles : aucun bouton, la raison dite avant le clic', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = DESIGNATION
    const { unmount } = monter()
    expect(await screen.findByText(/Les factures du dossier du cabinet se lisent : la suppression attend leur lecture/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeNull()
    unmount()
    faux.facturesQuiPartent = { etat: 'illisible', dossierId: 'd1', motif: 'délai dépassé' }
    monter()
    expect(await screen.findByText(/n’ont pas pu être lues \(délai dépassé\)/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeNull()
  })

  it('un dossier client se supprime comme hier, sans rien nommer ; la désignation pas encore lue, rien ne s’offre', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = { ...DESIGNATION, dossierActuel: 'autre' }
    const { unmount } = monter()
    await screen.findByRole('button', { name: /Supprimer ce dossier définitivement/ })
    await supprimer('Cabinet Martin')
    expect(faux.argumentsSuppression).toEqual([{ superAdministrateur: undefined, facturesNommees: undefined }])
    unmount()
    faux.designation = null
    monter()
    expect(await screen.findByText(/La désignation du dossier du cabinet se lit : la suppression attend sa lecture/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeNull()
  })
})

describe('la suppression et le départ d’un client (INAL5)', () => {
  it('le drapeau levé, la suppression attend la lecture du départ, puis s’offre sur un dossier sans exercice validé', async () => {
    faux.depart = null
    const { versUnAutreDossier } = monter()
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeNull()
    expect(screen.getByText(/la suppression attend leur lecture/)).toBeTruthy()
    faux.depart = { etat: 'lue', dossierId: 'd1', exercices: [], paquets: [], conservation: null, accesClient: 0 }
    versUnAutreDossier({})
    await act(async () => {})
    expect(screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeTruthy()
  })

  it('une conservation posée ou levée par la carte se relaie à la coque, qui relit la sienne et son avis', async () => {
    monter()
    await act(async () => {})
    expect(faux.gesteDuDepart).not.toBeNull()
    act(() => { faux.gesteDuDepart?.() })
    expect(faux.departsEcrits).toBe(1)
  })

  it('l’état d’avant (le drapeau baissé) : rien de lu, la suppression s’offre comme hier', async () => {
    faux.departLeve = false
    faux.depart = null
    monter()
    await act(async () => {})
    expect(screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ })).toBeTruthy()
    expect(screen.queryByText(/la suppression attend leur lecture/)).toBeNull()
  })
})

describe('suppression d’un dossier : ce qui reste dans le stockage se dit', () => {
  it('retient l’écran et montre le reste quand le nettoyage n’est pas propre', async () => {
    faux.message = "Le dossier est supprimé, mais 3 fichiers n'ont pas pu être retirés du stockage."
    monter()
    await act(async () => {})
    await supprimer('Cabinet Martin')

    expect(screen.getByText(/3 fichiers n'ont pas pu être retirés/)).toBeTruthy()
    // LE CŒUR DU TEST : naviguer tout de suite emporterait le message avec l'écran, et c'est la
    // seule occasion de le lire — plus aucun écran ne peut retrouver ces fichiers ensuite.
    expect(faux.navigations).toEqual([])
  })

  it('laisse repartir vers la liste une fois le message acquitté', async () => {
    faux.message = "Le dossier est supprimé, mais 3 fichiers n'ont pas pu être retirés du stockage."
    monter()
    await act(async () => {})
    await supprimer('Cabinet Martin')

    const acquitter = screen.getByRole('button', { name: /J'ai compris/ })
    await act(async () => { acquitter.click() })
    expect(faux.navigations).toEqual(['/dossiers'])
  })

  it('ne dit rien et repart quand tout a été retiré', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « l'écran ne navigue pas » serait satisfait par un écran qui
    // ne navigue JAMAIS, c'est-à-dire un dossier supprimé dont on ne sort plus.
    faux.message = ''
    monter()
    await act(async () => {})
    await supprimer('Cabinet Martin')

    expect(faux.navigations).toEqual(['/dossiers'])
    expect(screen.queryAllByText(/restés dans le stockage/)).toHaveLength(0)
  })
})

// SAUV-Q1 (A) : la zone dangereuse ne construit plus de pack ; elle renvoie à la sauvegarde et à la copie des fichiers
// attestée, avant le clic, et la confirmation de la suppression rappelle leur date, en plus de nommer ce qu'on perd.
describe('la zone dangereuse renvoie à la sauvegarde et à la copie des fichiers attestée (SAUV-Q1 (A))', () => {
  const COPIE = {
    id: 'c1', faite_le: '2026-11-20T10:00:00Z', nb_fichiers: 12, empreinte_du_manifeste: 'e'.repeat(64), nb_ecarts: 0,
    nb_manquants: 0, rangee_le: '2026-11-20T11:00:00Z',
  }

  it('aucun pack ne s’offre ni ne part ; le renvoi et les deux rappels se disent avant le clic', async () => {
    faux.copies = { lue: true, derniere: COPIE, derniereAttestee: COPIE, derniereComplete: COPIE }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByRole('button', { name: /Supprimer ce dossier définitivement/ })
    expect(screen.queryByRole('button', { name: /Exporter/ })).toBeNull()
    expect(screen.getByText(RENVOI_AVANT_LA_SUPPRESSION)).toBeTruthy()
    const rappels = screen.getByTestId('rappel-avant-la-suppression')
    await waitFor(() => expect(rappels.textContent).toContain(typo(rappelDeLaSauvegarde(null, { etat: 'aucune' }))))
    await screen.findByText(/la dernière complète et attestée date du 20\/11\/2026/)
    expect(faux.copiesLues).toEqual(['cab-1'])
    expect(faux.generations).toBe(0)
    expect(faux.insertionsPacks).toBe(0)
  })

  it('la confirmation nomme ce qui part, puis rappelle la sauvegarde téléchargée et la date de la copie', async () => {
    faux.copies = { lue: true, derniere: COPIE, derniereAttestee: COPIE, derniereComplete: COPIE }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByText(/la dernière complète et attestée date du 20\/11\/2026/)
    await act(async () => { screen.getByRole('button', { name: 'Télécharger la sauvegarde' }).click() })
    await act(async () => { screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ }).click() })
    const texte = document.body.textContent ?? ''
    expect(texte).toContain('supprime définitivement "Cabinet Martin" et tout ce qui lui est rattaché')
    expect(texte).toContain('Sauvegarde des données : « sauvegarde-fictive.json », téléchargée le 28/11/2026 à 09:05.')
    expect(texte).toContain('Copie des fichiers : la dernière complète et attestée date du 20/11/2026')
  })

  it('sans sauvegarde de l’onglet, la confirmation rappelle la dernière que la base garde, lue pour ce dossier (SAUVQ1-Q1 (A))', async () => {
    faux.derniereSauvegarde = { etat: 'lue', faiteLe: '2026-11-27T23:30:00Z', nbLignes: 42 }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByText(/Dernière sauvegarde complète téléchargée : le 28\/11\/2026 à 00:30 \(42 lignes\)/)
    expect(faux.sauvegardesLues).toEqual(['d1'])
    await act(async () => { screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ }).click() })
    expect((document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ').split('Dernière sauvegarde complète téléchargée : le 28/11/2026 à 00:30').length).toBeGreaterThanOrEqual(3)
  })

  // Relecture adverse du 30/11/2026. Rouge avant : lue une seule fois au montage, la confirmation disait « aucune sauvegarde
  // gardée en base » alors qu'une avait été téléchargée depuis, d'un autre onglet ou par un autre membre.
  it('la confirmation relit la dernière sauvegarde et la copie : une sauvegarde faite depuis le montage se rappelle', async () => {
    faux.copies = { lue: true, derniere: COPIE, derniereAttestee: COPIE, derniereComplete: COPIE }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    const rappels = await screen.findByTestId('rappel-avant-la-suppression')
    await waitFor(() => expect(rappels.textContent).toContain(typo(rappelDeLaSauvegarde(null, { etat: 'aucune' }))))
    // Un autre onglet télécharge une sauvegarde, attestée en base.
    faux.derniereSauvegarde = { etat: 'lue', faiteLe: '2026-11-29T09:00:00Z', nbLignes: 7 }
    await act(async () => { screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ }).click() })
    await waitFor(() => expect(document.body.textContent ?? '').toContain('Dernière sauvegarde complète téléchargée : le 29/11/2026 à 10:00 (7 lignes).'))
    expect(document.body.textContent ?? '').not.toContain('Aucune sauvegarde de ce dossier n’est gardée en base')
    expect(faux.sauvegardesLues).toEqual(['d1', 'd1'])
    expect(faux.copiesLues).toEqual(['cab-1', 'cab-1'])
  })

  it('la dernière sauvegarde illisible se dit, jamais « aucune »', async () => {
    faux.derniereSauvegarde = { etat: 'illisible', message: 'lecture refusée' }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByText(/la date de la dernière sauvegarde n’a pas pu être lue/i)
    expect(screen.getByTestId('rappel-avant-la-suppression').textContent).not.toContain('Aucune sauvegarde')
  })

  it('aucune copie attestée, ou illisible, ou sans cabinet connu : le rappel le dit, jamais une date', async () => {
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByText(/aucune copie complète et attestée n’a encore été faite/)
    cleanup()
    faux.copies = { lue: false, motif: 'lecture refusée' }
    monter(undefined, { dossierCabinetId: 'cab-1' })
    await screen.findByText(/n’a pas pu être lue \(lecture refusée\)/)
    cleanup()
    faux.copiesLues = []
    monter()
    await screen.findByText(/n’a pas pu être lue \(le cabinet du dossier n’est pas connu\)/)
    expect(faux.copiesLues).toEqual([])
  })
})

describe('informations du client : on n’écrase jamais ce qu’on n’a pas su lire', () => {
  // `informationsDossier.test.ts` garde le CALCUL — la lecture sait dire qu'elle a échoué. Ce qui
  // suit garde le CÂBLAGE, et aucun test de `src/lib` ne le peut : la fonction est juste, c'est
  // l'écran qui décidait d'enregistrer par-dessus. Le piège est visible dans le code : l'upsert
  // porte TOUS les champs, et le formulaire non rempli est identique à un formulaire non LU.

  // Deux boutons « Enregistrer » cohabitent sur cet écran (identité, puis informations) : on
  // s'ancre donc sur le formulaire qui porte le champ Véhicule, pas sur un rang dans le document.
  function formulaireInformations() {
    const champ = screen.getByLabelText('Véhicule')
    const form = champ.closest('form')
    if (!form) throw new Error('formulaire des informations introuvable')
    return within(form)
  }

  it('REFUSE d’enregistrer et DIT pourquoi quand la lecture a échoué', async () => {
    // Le motif tel que la lecture le compose depuis PRAT3-Q1 : la phrase d'abord, le message de la base entre parenthèses
    // (informationsDossier.test.ts le garde) ; l'écran le dit en tête, avant ce qu'il empêche.
    faux.lecture = { informations: null, erreur: "Les informations du dossier n'ont pas pu être lues (JWT expired)." }
    monter()
    await act(async () => {})

    expect(screen.getByText(/^Les informations du dossier n'ont pas pu être lues \(JWT expired\)\. Le formulaire ci-dessus/)).toBeTruthy()
    expect(screen.getByText(/enregistrer maintenant les écraserait/)).toBeTruthy()

    const bouton = formulaireInformations().getByRole('button', { name: /^Enregistrer$/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.enregistrements).toEqual([])

    // À SAVOIR POUR LA PROCHAINE MUTATION : retirer la seconde ceinture du gestionnaire
    // (`if (erreurChargement) return`) laisse ces huit tests VERTS, et c'est juste — un bouton
    // grisé n'appelle pas son gestionnaire, et la soumission implicite par « Entrée » ne trouve
    // pas de bouton par défaut actif. Elle est gardée pour le jour où un autre chemin mènera à ce
    // gestionnaire, pas parce qu'un clic l'atteint : la dire mordante serait faux. Même arbitrage
    // que la seconde ceinture de ClotureTab.
  })

  it('laisse enregistrer un dossier qui n’a simplement jamais rien rempli', async () => {
    // Le garde SYMÉTRIQUE, et il porte tout : sans lui, « l'écran refuse d'écraser » serait
    // satisfait par un écran qui refuse TOUJOURS — donc par un formulaire qu'on ne peut plus
    // remplir, sur le cas le plus courant de tous.
    faux.lecture = { informations: null, erreur: null }
    monter()
    await act(async () => {})

    expect(screen.queryAllByText(/enregistrer maintenant les écraserait/)).toHaveLength(0)
    const bouton = formulaireInformations().getByRole('button', { name: /^Enregistrer$/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    await act(async () => { bouton.click() })
    expect(faux.enregistrements).toHaveLength(1)
  })

  // « Véhicule : Aucun » à côté d'une voiture au barème (banc, dossier de démonstration, 18/12/2026) : le dossier n'avait aucune
  // ligne d'informations, et le choix ne commande ni le forfait ni la case BJ. L'écran dit l'un et l'autre.
  it('un dossier sans informations le dit, et le choix du véhicule renvoie à la carte du barème', async () => {
    faux.lecture = { informations: null, erreur: null }
    monter()
    await act(async () => {})
    expect(document.querySelector('[data-informations-non-renseignees]')?.textContent).toBe(typo(INFORMATIONS_PAS_ENCORE_RENSEIGNEES))
    const choix = screen.getByLabelText('Véhicule')
    const portee = document.getElementById(choix.getAttribute('aria-describedby') ?? '')
    expect(portee?.textContent).toBe(typo(PHRASE_DU_VEHICULE_DECLARE))
    expect(PHRASE_DU_VEHICULE_DECLARE).toContain('« Véhicules et barème kilométrique »')
  })

  it('une lecture ratée ne se dit pas « rien de renseigné » ; une ligne lue non plus', async () => {
    faux.lecture = { informations: null, erreur: "Les informations du dossier n'ont pas pu être lues (JWT expired)." }
    monter()
    await act(async () => {})
    expect(document.querySelector('[data-informations-non-renseignees]')).toBeNull()
    cleanup()
    faux.lecture = {
      informations: {
        id: 'i1', dossier_id: 'd1', vehicule_type: 'aucun', vehicule_libelle: null, jours_travailles_an: null,
        tickets_restaurant: false, justificatif_tickets_restaurant_recu: false, cheques_vacances: false,
        justificatif_cheques_vacances_recu: false, notes: null, updated_at: '2026-09-20T10:00:00Z',
      },
      erreur: null,
    }
    monter()
    await act(async () => {})
    expect(document.querySelector('[data-informations-non-renseignees]')).toBeNull()
    expect(document.getElementById('vehiculeTypePortee')?.textContent).toBe(typo(PHRASE_DU_VEHICULE_DECLARE))
  })

  it('préremplit le formulaire avec ce que le dossier porte', async () => {
    // Troisième garde : « le formulaire est vide » ne doit pas être vrai TOUT LE TEMPS, sinon le
    // premier test passerait pour une raison fausse et l'écran aurait perdu sa fonction.
    faux.lecture = {
      informations: {
        id: 'i1', dossier_id: 'd1', vehicule_type: 'personnel_ik', vehicule_libelle: 'Peugeot 308',
        jours_travailles_an: 218, tickets_restaurant: true,
        justificatif_tickets_restaurant_recu: false, cheques_vacances: false,
        justificatif_cheques_vacances_recu: false, notes: 'Local partagé',
        updated_at: '2026-09-20T10:00:00Z',
      },
      erreur: null,
    }
    monter()
    await act(async () => {})

    expect((screen.getByLabelText('Véhicule') as HTMLSelectElement).value).toBe('personnel_ik')
    expect((screen.getByLabelText(/Jours travaillés/) as HTMLInputElement).value).toBe('218')
    expect((screen.getByLabelText(/Autres informations/) as HTMLTextAreaElement).value).toBe('Local partagé')
  })

  it('VERS-Q1 : l’enregistrement retient la ligne lue ; changée depuis, il le dit et la relit', async () => {
    const lue = {
      id: 'i1', dossier_id: 'd1', vehicule_type: 'aucun', vehicule_libelle: null, jours_travailles_an: 210,
      tickets_restaurant: false, justificatif_tickets_restaurant_recu: false, cheques_vacances: false,
      justificatif_cheques_vacances_recu: false, notes: null, updated_at: '2026-11-30T08:00:00.000001+00:00',
    }
    faux.lecture = { informations: lue, erreur: null }
    faux.refusEnregistrement = { message: 'Les informations ont changé depuis leur lecture', changee: true }
    monter()
    await act(async () => {})
    const lecturesAvant = faux.lecturesInformations
    await act(async () => { formulaireInformations().getByRole('button', { name: /^Enregistrer$/ }).click() })
    expect(faux.lignesRetenues).toEqual([lue])
    expect(screen.getByText(/ont changé depuis leur lecture/)).toBeTruthy()
    expect(faux.lecturesInformations).toBe(lecturesAvant + 1)

    // Un refus qui n'est pas un changement (la base, le réseau) se dit sans relire : la saisie reste.
    faux.refusEnregistrement = { message: 'réseau coupé', changee: false }
    await act(async () => { formulaireInformations().getByRole('button', { name: /^Enregistrer$/ }).click() })
    expect(screen.getByText(/réseau coupé/)).toBeTruthy()
    expect(faux.lecturesInformations).toBe(lecturesAvant + 1)
  })
})

describe('les informations du dossier : une réponse perdue (relecture adverse du 13/12/2026)', () => {
  const lue = {
    id: 'i1', dossier_id: 'd1', vehicule_type: 'aucun' as const, vehicule_libelle: null, jours_travailles_an: 210,
    tickets_restaurant: false, justificatif_tickets_restaurant_recu: false, cheques_vacances: false,
    justificatif_cheques_vacances_recu: false, notes: null, updated_at: '2026-11-30T08:00:00.000001+00:00',
  }
  const enregistrer = () => screen.getAllByRole('button', { name: /^Enregistrer$/ })
    .find((b) => b.closest('form')?.contains(screen.getByLabelText('Véhicule')))!

  // L'écriture a pu aboutir : la ligne lue est périmée (le réessai dirait « rien n'est enregistré » alors que c'était écrit, ou, sans
  // ligne lue, heurterait la contrainte unique). La ligne se relit, mais la saisie du cabinet reste telle qu'il l'a tapée.
  it('une connexion coupée relit la ligne sans toucher à la saisie, et le réessai part de la ligne relue', async () => {
    faux.lecture = { informations: lue, erreur: null }
    monter()
    await act(async () => {})
    fireEvent.change(screen.getByLabelText(/Jours travaillés/), { target: { value: '220' } })
    const lecturesAvant = faux.lecturesInformations
    const relue = { ...lue, jours_travailles_an: 999, updated_at: '2026-12-13T08:00:00.000001+00:00' }
    faux.lecture = { informations: relue, erreur: null }
    faux.refusEnregistrement = { message: COUPURE_AVANT_LA_REPONSE, changee: false, coupee: true }
    await act(async () => { enregistrer().click() })
    expect(screen.getByText(COUPURE_AVANT_LA_REPONSE)).toBeTruthy()
    expect(faux.lecturesInformations).toBe(lecturesAvant + 1)
    expect((screen.getByLabelText(/Jours travaillés/) as HTMLInputElement).value).toBe('220')

    faux.refusEnregistrement = null
    await act(async () => { enregistrer().click() })
    expect(faux.lignesRetenues.at(-1)).toEqual(relue)
  })

  it('une coupure sans ligne lue relit aussi : le réessai met à jour la ligne écrite au lieu d’insérer', async () => {
    faux.lecture = { informations: null, erreur: null }
    monter()
    await act(async () => {})
    const relue = { ...lue, updated_at: '2026-12-13T08:00:00.000001+00:00' }
    faux.lecture = { informations: relue, erreur: null }
    faux.refusEnregistrement = { message: COUPURE_AVANT_LA_REPONSE, changee: false, coupee: true }
    await act(async () => { enregistrer().click() })
    faux.refusEnregistrement = null
    await act(async () => { enregistrer().click() })
    expect(faux.lignesRetenues).toEqual([null, relue])
  })
})

describe('la carte « Source des ventes » (étape VF8b)', () => {
  it('se monte avec le dossier de l’onglet, et le réglage qu’elle rend va à la page, avec le dossier écrit', async () => {
    faux.reglagesRendus = []
    monter()
    const carte = await screen.findByRole('button', { name: 'Source des ventes — d1' })
    await act(async () => { carte.click() })
    expect(faux.reglagesRendus).toEqual([
      ['d1', { ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2026-10-26T09:00:00+00:00' }],
    ])
  })
})

describe('la carte « Numérotation des factures » (A9b, offerte depuis A9B-Q0)', () => {
  it('se monte avec le dossier de l’onglet', async () => {
    monter()
    expect(await screen.findByText('Numérotation des factures — d1')).toBeTruthy()
  })
})

// LE CABINET NEUF (la relecture du 02/12/2026) : un cabinet qui n'a que le socle voyait dans cet onglet « Compter les ventes par
// les factures », la numérotation des factures, « Désigner ce dossier comme celui du cabinet » et ses missions — des gestes de
// modules qu'il n'a pas. Chaque carte suit son module ; la désignation reste sur le dossier encore désigné, pour se défaire.
describe('les cartes de la facturation et des honoraires suivent leur module', () => {
  const DESIGNATION = {
    etat: 'lue', dossierId: 'd1', cabinetId: 'c1', dossierActuel: 'autre', nomDeLActuel: 'Cabinet Martin',
    actuelPorteUneFactureValidee: false, actuelPorteDesFichesLiees: false, actuelPorteDesLettres: false, porteUnAccesClient: false, porteUneFactureEnMandataire: false,
  }

  it('le socle seul : ni la source des ventes, ni la numérotation, ni le dossier du cabinet, ni ses missions', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = DESIGNATION
    monter(undefined, {}, [])
    expect(await screen.findByText('Informations du client')).toBeTruthy()
    expect(screen.queryByText('Source des ventes — d1')).toBeNull()
    expect(screen.queryByText('Numérotation des factures — d1')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Dossier du cabinet' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Missions confiées au cabinet' })).toBeNull()
  })

  it('la facturation et les honoraires ouverts : les quatre cartes', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = DESIGNATION
    monter(undefined, {}, ['facturation', 'honoraires'])
    expect(await screen.findByText('Source des ventes — d1')).toBeTruthy()
    expect(screen.getByText('Numérotation des factures — d1')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Dossier du cabinet' })).toBeTruthy()
  })

  it('les honoraires fermés sur le dossier encore désigné : sa carte reste, pour défaire la désignation', async () => {
    faux.dossierDuCabinetLeve = true
    faux.designation = { ...DESIGNATION, dossierActuel: 'd1' }
    monter(undefined, {}, ['facturation'])
    expect(await screen.findByRole('heading', { name: 'Dossier du cabinet' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Missions confiées au cabinet' })).toBeNull()
  })
})

// LE CODE NAF (APE) SAISI PAR LE CABINET (relecture du 12/12/2026, CodeNafCard.tsx, qui a son test) : la carte s'offre sur un code
// LU, nul compris, avec la version du dossier ; jamais sur un code non lu ni une version non lue — elle écraserait ce qu'elle ignore.
describe('la carte « Code NAF (APE) » : offerte sur un code lu seulement', () => {
  const titre = () => screen.queryByRole('heading', { name: 'Code NAF (APE)' })
  it('un code lu, ou nul : la carte s’offre, sur le code enregistré', async () => {
    const vue = monter(undefined, { dossierCodeNaf: '86.90D' })
    expect(await screen.findByRole('heading', { name: 'Code NAF (APE)' })).toBeTruthy()
    expect((screen.getByLabelText('Code NAF (APE)') as HTMLInputElement).value).toBe('86.90D')
    vue.unmount()
    monter(undefined, { dossierCodeNaf: null })
    expect(await screen.findByRole('heading', { name: 'Code NAF (APE)' })).toBeTruthy()
    expect((screen.getByLabelText('Code NAF (APE)') as HTMLInputElement).value).toBe('')
  })

  it('un code non lu, ou une version du dossier non lue : aucune saisie', async () => {
    const vue = monter(undefined, { dossierCodeNaf: undefined })
    expect(await screen.findByText('Numérotation des factures — d1')).toBeTruthy()
    expect(titre()).toBeNull()
    vue.unmount()
    monter(undefined, { dossierCodeNaf: '86.90D', versionDuDossier: null })
    expect(await screen.findByText('Numérotation des factures — d1')).toBeTruthy()
    expect(titre()).toBeNull()
  })
})

describe('la phrase des paiements de l’assurance maladie (NOE4-Q1 (C)) : au cabinet, jamais le silence', () => {
  const titre = () => screen.queryByRole('heading', { name: 'Paiements de l’assurance maladie' })
  it('drapeau baissé : la section n’existe nulle part, et rien ne se dit', async () => {
    faux.paiementsAssuranceMaladie = false
    monter(undefined, { dossierCodeNaf: '86.90D' })
    expect(await screen.findByText('Numérotation des factures — d1')).toBeTruthy()
    expect(titre()).toBeNull()
  })

  it('drapeau levé : offerte sur un code de santé, et sinon pourquoi — hors santé, absent, illisible, pas lu', async () => {
    faux.paiementsAssuranceMaladie = true
    try {
      const cas: [string | null | undefined, RegExp][] = [
        ['86.90D', /est offerte : le code NAF du dossier \(86\.90D\)/],
        ['69.20Z', /n’est pas offerte : le code NAF du dossier \(69\.20Z\) n’est ni celui d’une activité de santé/],
        // NOE4Q1-Q1 (B) : la liste fermée hors de la division 86.
        ['47.78A', /est offerte : le code NAF du dossier \(47\.78A\) est de la liste fermée/],
        [null, /n’est pas offerte : le dossier n’a pas de code NAF/],
        ['Infirmier', /n’est pas offerte : le code NAF enregistré n’a pas la forme d’un code NAF/],
        [undefined, /n’est pas offerte : le code NAF du dossier n’a pas été lu/],
      ]
      for (const [code, phrase] of cas) {
        const vue = monter(undefined, { dossierCodeNaf: code })
        const carte = (await screen.findByRole('heading', { name: 'Paiements de l’assurance maladie' })).closest('.card') as HTMLElement
        expect(within(carte).getByText(phrase)).toBeTruthy()
        vue.unmount()
      }
    } finally {
      faux.paiementsAssuranceMaladie = false
    }
  })

  it('dès qu’un import est lu (NOE4Q1-Q2 (A)) : la section reste offerte, et la phrase dit pourquoi', async () => {
    faux.paiementsAssuranceMaladie = true
    faux.paiementsLus = {
      dossierId: 'd1', etat: 'lus', paiements: { lignes: [], complete: true, motif: null }, associations: null,
      imports: { lignes: [{ id: 'i1', dossier_id: 'd1' }], complete: true, motif: null },
    }
    try {
      monter(undefined, { dossierCodeNaf: '69.20Z' })
      const carte = (await screen.findByRole('heading', { name: 'Paiements de l’assurance maladie' })).closest('.card') as HTMLElement
      expect(within(carte).getByText(/reste offerte : des paiements ont déjà été importés pour ce dossier, alors que le code NAF du dossier \(69\.20Z\)/)).toBeTruthy()
    } finally {
      faux.paiementsAssuranceMaladie = false
      faux.paiementsLus = null
    }
  })
})

describe('la purge des empreintes suit aussi un import du facturé lu (PURGE-Q1 (A))', () => {
  afterEach(() => {
    faux.paiementsAssuranceMaladie = false
    faux.factureLu = false
    faux.facturesDemandees = []
  })

  it('hors de la santé, un import du facturé lu : les empreintes sont offertes, la phrase de la section des paiements ne dit rien de plus', async () => {
    faux.paiementsAssuranceMaladie = true
    faux.factureLu = true
    monter(undefined, { dossierCodeNaf: '69.20Z' })
    expect(await screen.findByText('Purge des empreintes — d1')).toBeTruthy()
    expect(screen.getByText('Purge des conversations — d1')).toBeTruthy()
    const carte = screen.getByRole('heading', { name: 'Paiements de l’assurance maladie' }).closest('.card') as HTMLElement
    expect(within(carte).getByText(/n’est pas offerte : le code NAF du dossier \(69\.20Z\)/)).toBeTruthy()
  })

  it('hors de la santé, aucun import du facturé lu (pas lu, refusé ou partiel sans ligne : faux) : pas d’empreintes', async () => {
    faux.paiementsAssuranceMaladie = true
    faux.factureLu = false
    monter(undefined, { dossierCodeNaf: '69.20Z' })
    expect(await screen.findByText('Purge des conversations — d1')).toBeTruthy()
    expect(screen.queryByText(/Purge des empreintes/)).toBeNull()
  })

  it('le module fermé : l’import du facturé ne rouvre rien, et rien ne se lit pour lui ; la lecture porte le dossier de l’onglet', async () => {
    faux.paiementsAssuranceMaladie = true
    faux.factureLu = true
    monter(undefined, { dossierCodeNaf: '69.20Z' }, ['assistant'])
    expect(await screen.findByText('Purge des conversations — d1')).toBeTruthy()
    expect(screen.queryByText(/Purge des empreintes/)).toBeNull()
    expect(faux.facturesDemandees.every((d) => d.dossierId === 'd1' && d.actif === false)).toBe(true)
  })

  it('un code de santé offre toujours les empreintes, sans import du facturé', async () => {
    faux.paiementsAssuranceMaladie = true
    faux.factureLu = false
    monter(undefined, { dossierCodeNaf: '86.90D' })
    expect(await screen.findByText('Purge des empreintes — d1')).toBeTruthy()
  })
})

describe('les purges de minimisation (RGPD5-Q1 et Q2) : chacune sous son module, les empreintes sous la règle de la section', () => {
  it('tout ouvert, un code de santé : les deux sections, pour le dossier de l’onglet', async () => {
    faux.paiementsAssuranceMaladie = true
    try {
      monter(undefined, { dossierCodeNaf: '86.90D' })
      expect(await screen.findByText('Purge des empreintes — d1')).toBeTruthy()
      expect(screen.getByText('Purge des conversations — d1')).toBeTruthy()
    } finally {
      faux.paiementsAssuranceMaladie = false
    }
  })

  it('hors de la santé, sans import : pas d’empreintes, les conversations restent', async () => {
    faux.paiementsAssuranceMaladie = true
    try {
      monter(undefined, { dossierCodeNaf: '69.20Z' })
      expect(await screen.findByText('Purge des conversations — d1')).toBeTruthy()
      expect(screen.queryByText(/Purge des empreintes/)).toBeNull()
    } finally {
      faux.paiementsAssuranceMaladie = false
    }
  })

  it('les modules fermés : aucune des deux ; le seul module de l’assistant : les conversations seules', async () => {
    faux.paiementsAssuranceMaladie = true
    try {
      const vue = monter(undefined, { dossierCodeNaf: '86.90D' }, [])
      expect(await screen.findByText('Informations du client')).toBeTruthy()
      expect(screen.queryByText(/Purge des/)).toBeNull()
      vue.unmount()
      monter(undefined, { dossierCodeNaf: '86.90D' }, ['assistant'])
      expect(await screen.findByText('Purge des conversations — d1')).toBeTruthy()
      expect(screen.queryByText(/Purge des empreintes/)).toBeNull()
    } finally {
      faux.paiementsAssuranceMaladie = false
    }
  })
})

describe('la carte Véhicules reçoit le modèle comptable du dossier', () => {
  it('lui passe celui de l’onglet, dont dépend le compte que son forfait crédite', async () => {
    monter({ mode: 'engagement', compteNotesDeFrais: '467000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT })
    expect(await screen.findByText('Véhicules — engagement — 467000')).toBeTruthy()
  })
})

// LA SUPPRESSION NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `enCours={suppressionEnCours}` ne prend effet qu'au rendu
// suivant : deux suppressions du même dossier couraient l'une contre l'autre dans le stockage —
// la seconde, qui ne trouve plus les fichiers que la première vient de retirer, compte `retires < demandes` et
// affirme qu'ils sont restés (« préviens l'administrateur »), sur un dossier proprement supprimé. Le cas à TROIS clics est
// le seul à distinguer un verrou posé dans le `try`.
function retenir(porte: 'porteSuppression' | 'porteIdentite'): () => Promise<void> {
  let ouvrir = () => {}
  faux[porte] = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux[porte] = null
    await act(async () => { ouvrir() })
  }
}

describe('le verrou de la suppression définitive', () => {
  // Le nom tapé comme le fait un opérateur : c'est cette garde-là qui active le bouton (voir `supprimer`, plus haut).
  async function boutonDeConfirmation() {
    monter()
    await act(async () => {})
    await act(async () => { screen.getByRole('button', { name: /Supprimer ce dossier définitivement/ }).click() })
    await act(async () => { fireEvent.change(screen.getByLabelText(/pour confirmer/), { target: { value: 'Cabinet Martin' } }) })
    return screen.getByRole('button', { name: /^Supprimer définitivement$/ }) as HTMLButtonElement
  }

  it('ne supprime qu’une fois quand la confirmation part deux fois dans le même rendu', async () => {
    const bouton = await boutonDeConfirmation()
    const liberer = retenir('porteSuppression')

    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.suppressions).toBe(1)
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Suppression…')
    await liberer()
    expect(faux.navigations).toEqual(['/dossiers'])
  })

  it('trois clics dans le même rendu ne suppriment qu’une fois', async () => {
    const bouton = await boutonDeConfirmation()
    const liberer = retenir('porteSuppression')

    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    expect(faux.suppressions).toBe(1)
    await liberer()
  })

  it('relâche le verrou sur un refus, et le dit', async () => {
    faux.erreurSuppression = new Error('permission denied')
    const bouton = await boutonDeConfirmation()

    await act(async () => { bouton.click() })
    expect(screen.getByText(/permission denied/)).toBeTruthy()
    await act(async () => { bouton.click() })

    expect(faux.suppressions).toBe(2)
    expect(faux.navigations).toEqual([])
  })
})

// L'IDENTITÉ DU DOSSIER, EN UNE ÉCRITURE (espace client, étape A5b2). La carte « Identité du dossier » écrit le SIRET, l'adresse
// et les quatre colonnes d'identité légale d'un seul tenant, relit la ligne que la base rend, et ne s'offre pas d'écrire une
// colonne que la lecture du dossier n'a pas portée. Le module (`lib/identiteLegaleVue.ts`) garde ce que la carte DIT ; ce qui
// suit garde le câblage : la ligne rendue, le verrou, le refus avant le clic, la colonne absente.
describe('l’identité du dossier : six colonnes, une écriture', () => {
  const SAS = '5710'
  const LIGNE_COMPLETE: Partial<ComponentProps<typeof InformationsTab>> = {
    dossierSiret: '12345678901234', dossierAdresse: '1 rue des Essais, 69000 Lyon', dossierDenomination: 'Société Fictive',
    dossierRcsVille: 'Lyon', dossierFormeJuridique: SAS, dossierCapital: 150000,
  }

  const formulaire = () => {
    const form = screen.getByLabelText('SIRET').closest('form')
    if (!form) throw new Error('formulaire de l’identité introuvable')
    return form
  }
  const bouton = () => within(formulaire()).getByRole('button', { name: /^Enregistrer$|^Enregistrement…$/ }) as HTMLButtonElement
  const champ = (libelle: string | RegExp) => screen.getByLabelText(libelle) as HTMLInputElement
  const saisir = (libelle: string | RegExp, valeur: string) => { fireEvent.change(champ(libelle), { target: { value: valeur } }) }
  const choisirForme = (code: string) => { fireEvent.change(champ('Forme juridique'), { target: { value: code } }) }

  async function montee(identite: Partial<ComponentProps<typeof InformationsTab>> = LIGNE_COMPLETE) {
    monter(undefined, identite)
    await act(async () => {})
  }

  it('préremplit le formulaire avec ce que le dossier porte, le capital au centime', async () => {
    await montee()
    expect(champ('SIRET').value).toBe('12345678901234')
    expect(champ(LIBELLE_ADRESSE_IDENTITE).value).toBe('1 rue des Essais, 69000 Lyon')
    expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('Société Fictive')
    expect(champ(LIBELLE_RCS_VILLE_IDENTITE).value).toBe('Lyon')
    expect(champ('Forme juridique').value).toBe(SAS)
    expect(champ(/^Capital social/).value).toBe('150000,00')
  })

  // Relecture adverse du 12/12/2026 : un SIRET mal formé se DIT sous le champ, sans retenir l'enregistrement.
  it('dit sous le champ un SIRET de treize chiffres ou à la clé fausse, et se tait sur un SIRET bien formé', async () => {
    await montee({})
    saisir('SIRET', '7328293200007')
    expect(screen.getByText(/^Un SIRET a quatorze chiffres ; celui-ci en a 13/)).toBeTruthy()
    saisir('SIRET', '73282932000075')
    expect(screen.getByText(/^La clé de contrôle de ce SIRET ne correspond pas/)).toBeTruthy()
    expect(bouton().disabled).toBe(false)
    saisir('SIRET', '732 829 320 00074')
    expect(screen.queryByText(/quatorze chiffres|clé de contrôle/)).toBeNull()
  })

  it('garde le contrôle inverse : un dossier neuf offre les quatre champs vides, la forme « Non renseignée »', async () => {
    await montee({})
    expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('')
    expect(champ('Forme juridique').value).toBe('')
    expect(champ(/^Capital social/).value).toBe('')
    // Depuis l'étape A7b, la phrase dit que la facture fige ces champs ; l'état d'avant se joue dans identiteLegaleVue.test.ts.
    expect(screen.getByText(PHRASE_IDENTITE_LEGALE_FIGEE)).toBeTruthy()
    // La phrase des quatre champs ne redit pas le SIRET et l'adresse : la phrase qui la précède le dit, une fois.
    expect(screen.getAllByText(/repris automatiquement sur chaque nouvelle facture émise/)).toHaveLength(1)
    expect(bouton().disabled).toBe(false)
  })

  it('dit, dans les libellés, que le client du dossier lit l’adresse, la dénomination et la ville du greffe', async () => {
    await montee()
    expect(screen.getByText(LIBELLE_ADRESSE_IDENTITE)).toBeTruthy()
    expect(screen.getByText(LIBELLE_DENOMINATION_IDENTITE)).toBeTruthy()
    expect(screen.getByText(LIBELLE_RCS_VILLE_IDENTITE)).toBeTruthy()
    expect(LIBELLE_ADRESSE_IDENTITE).toContain('le client du dossier')
  })

  it('offre la forme sous son code et son libellé de l’INSEE : « Non renseignée », puis les 260 catégories dans l’ordre', async () => {
    await montee({})
    const options = Array.from((champ('Forme juridique') as unknown as HTMLSelectElement).options)
    expect(options).toHaveLength(261)
    expect(options[0].textContent).toBe('Non renseignée')
    expect(options.slice(1).map((o) => o.value)).toEqual(CATEGORIES_JURIDIQUES.map((c) => c.code))
    expect(options[2].textContent).toBe('1000 — Entrepreneur individuel')
  })

  it('écrit les six colonnes EN UNE FOIS, telles qu’elles partent : blancs retirés, vide nul, capital en nombre', async () => {
    await montee({})
    saisir('SIRET', ' 12345678901234 ')
    saisir(LIBELLE_ADRESSE_IDENTITE, '  1 rue des Essais  ')
    saisir(LIBELLE_DENOMINATION_IDENTITE, '  Société Fictive ')
    saisir(LIBELLE_RCS_VILLE_IDENTITE, '   ')
    choisirForme(SAS)
    saisir(/^Capital social/, '1 500,50')
    await act(async () => { bouton().click() })

    expect(faux.ecritures).toEqual([{
      mise: {
        siret: '12345678901234', adresse: '1 rue des Essais', denomination_imprimee: 'Société Fictive', rcs_ville: null,
        forme_juridique: SAS, capital: 1500.5,
      },
      colonnes: 'siret, adresse, denomination_imprimee, rcs_ville, forme_juridique, capital, updated_at',
    }])
    // VERS-Q2 : la version du dossier lu se retient.
    expect(faux.filtresIdentite).toEqual([['id', 'd1'], ['updated_at', '2026-11-29T08:00:00Z']])
    expect(screen.getByText('Enregistré ✓')).toBeTruthy()
  })

  it('passe à la page les six valeurs TELLES QUE LA BASE LES A RENDUES, et le formulaire repart de la ligne rendue', async () => {
    await montee({})
    // La base garde autre chose que ce qu'on lui a envoyé (une normalisation, un déclencheur) : c'est ce qu'elle rend qui fait foi.
    faux.reponseIdentite = (mise) => ({ ...mise, denomination_imprimee: 'RENDUE PAR LA BASE', capital: 1500.5 })
    saisir(LIBELLE_DENOMINATION_IDENTITE, 'Tapée')
    choisirForme(SAS)
    await act(async () => { bouton().click() })

    expect(faux.identitesRendues).toEqual([{
      siret: null, adresse: null, denomination_imprimee: 'RENDUE PAR LA BASE', rcs_ville: null, forme_juridique: SAS, capital: 1500.5,
      updated_at: '2026-11-30T10:00:01Z',
    }])
    expect(faux.relecturesDuDossier).toBe(0)
    expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('RENDUE PAR LA BASE')
    expect(champ(/^Capital social/).value).toBe('1500,50')
  })

  it('retire « Enregistré ✓ » dès qu’on retouche un champ : il ne parle que de ce qui a été écrit', async () => {
    await montee({})
    await act(async () => { bouton().click() })
    expect(screen.getByText('Enregistré ✓')).toBeTruthy()
    saisir(LIBELLE_RCS_VILLE_IDENTITE, 'Lyon')
    expect(screen.queryByText('Enregistré ✓')).toBeNull()
  })

  it('AUCUNE ligne rendue : rien n’est écrit, la carte le dit, sans « Enregistré ✓», et ne passe rien à la page', async () => {
    await montee({})
    faux.aucuneLigne = true
    saisir(LIBELLE_DENOMINATION_IDENTITE, 'Société Fictive')
    await act(async () => { bouton().click() })

    expect(faux.ecritures).toHaveLength(1)
    expect(screen.getByText(IDENTITE_NON_ENREGISTREE)).toBeTruthy()
    expect(screen.queryByText('Enregistré ✓')).toBeNull()
    expect(faux.identitesRendues).toEqual([])
    // VERS-Q2 : changée depuis, ou refusée — la ligne du dossier se relit, pour que le prochain enregistrement parte de la base.
    expect(faux.relecturesDuDossier).toBe(1)
    // Le formulaire garde la saisie.
    expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('Société Fictive')
  })

  // informations-dossier#2 : après un refus sans ligne, le dossier relu revenait sous une nouvelle version, et un second
  // « Enregistrer » écrasait sans un mot ce qui avait changé ailleurs. La phrase dit que le dossier a pu changer ; relu, les champs
  // que le cabinet n'a pas retouchés reprennent la ligne relue, les siens restent, et l'écran le dit.
  it('relu après un refus sans ligne : les champs non retouchés reprennent la ligne relue, rien d’ailleurs n’est écrasé', async () => {
    const { versUnAutreDossier } = monter(undefined, LIGNE_COMPLETE)
    await act(async () => {})
    faux.aucuneLigne = true
    saisir(LIBELLE_RCS_VILLE_IDENTITE, 'Paris')
    await act(async () => { bouton().click() })
    expect(document.body.textContent).toContain('le dossier a pu changer depuis sa lecture')
    // La relecture revient : la dénomination a changé ailleurs.
    faux.aucuneLigne = false
    await act(async () => { versUnAutreDossier({ ...LIGNE_COMPLETE, dossierDenomination: 'Changée ailleurs', versionDuDossier: '2026-11-30T09:00:00Z' }) })
    expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('Changée ailleurs')
    expect(champ(LIBELLE_RCS_VILLE_IDENTITE).value).toBe('Paris')
    expect(document.body.textContent).toContain('Le dossier a été relu')
    await act(async () => { bouton().click() })
    const derniere = faux.ecritures.at(-1) as { mise: Record<string, unknown> }
    expect(derniere.mise.denomination_imprimee).toBe('Changée ailleurs')
    expect(derniere.mise.rcs_ville).toBe('Paris')
  })

  it.each(REFUS_IDENTITE_LEGALE.map((r) => [r.contrainte, r.message]))('le refus de la base « %s » se dit sous les mots du module', async (contrainte, message) => {
    await montee({})
    faux.erreurIdentite = { code: '23514', message: `new row for relation "dossiers" violates check constraint "${contrainte}"` }
    saisir(LIBELLE_DENOMINATION_IDENTITE, 'Société Fictive')
    await act(async () => { bouton().click() })

    expect(screen.getByText(message)).toBeTruthy()
    expect(screen.queryByText(/violates check constraint/)).toBeNull()
    expect(screen.queryByText('Enregistré ✓')).toBeNull()
    expect(faux.identitesRendues).toEqual([])
  })

  it('toute autre erreur de la base se dit par son message', async () => {
    await montee({})
    faux.erreurIdentite = { code: '23505', message: 'duplicate key value violates unique constraint "dossiers_siret_key"' }
    await act(async () => { bouton().click() })
    expect(screen.getByText(/duplicate key value violates unique constraint/)).toBeTruthy()
    expect(faux.identitesRendues).toEqual([])
  })

  // Une connexion coupée (relecture adverse, 12/12/2026) : « TypeError: Load failed » se recopiait tel quel, alors que l'identité a pu
  // s'écrire sans que la réponse revienne. La phrase de `refusDUnGesteDesVentes`, au cabinet.
  it('une connexion coupée se dit telle, l’identité peut-être enregistrée ; jamais le message du navigateur', async () => {
    await montee({})
    faux.erreurIdentite = { message: 'TypeError: Load failed' }
    await act(async () => { bouton().click() })
    expect(screen.queryByText(/Load failed/)).toBeNull()
    expect(screen.getByText(/ce geste est peut-être enregistré\. Vérifiez-le une fois le réseau revenu/)).toBeTruthy()
    expect(faux.identitesRendues).toEqual([])
  })

  // L'écriture a pu aboutir et changer la version du dossier : sans relecture, la page gardait l'ancienne, et l'essai suivant
  // était refusé « changé depuis » d'une identité qu'il venait d'écrire. Un refus rendu (23505) ne relit rien.
  it('une connexion coupée fait relire le dossier ; un refus rendu non', async () => {
    await montee({})
    faux.relecturesDuDossier = 0
    faux.erreurIdentite = { code: '23505', message: 'duplicate key value violates unique constraint "dossiers_siret_key"' }
    await act(async () => { bouton().click() })
    expect(faux.relecturesDuDossier).toBe(0)

    faux.erreurIdentite = { message: 'TypeError: Load failed' }
    await act(async () => { bouton().click() })
    expect(faux.relecturesDuDossier).toBe(1)
  })

  it('« Enregistrer » est grisé sous un refus dit avant le clic, et ne part pas', async () => {
    await montee({})
    choisirForme(SAS)
    saisir(/^Capital social/, '12,345')
    expect(screen.getByText(CAPITAL_ILLISIBLE)).toBeTruthy()
    expect(bouton().disabled).toBe(true)
    await act(async () => { bouton().click() })
    expect(faux.ecritures).toEqual([])

    // Le refus d'une contrainte, redit par le module : une dénomination trop longue.
    // La règle commune des nombres : une espace hors d'un groupe de milliers se refuse, « 1 234,56 » se lit.
    saisir(/^Capital social/, '12 50')
    expect(screen.getByText(CAPITAL_ILLISIBLE)).toBeTruthy()
    expect(bouton().disabled).toBe(true)
    saisir(/^Capital social/, '1 234,56')
    expect(screen.queryByText(CAPITAL_ILLISIBLE)).toBeNull()
    saisir(/^Capital social/, '1500')
    expect(screen.queryByText(CAPITAL_ILLISIBLE)).toBeNull()
    expect(bouton().disabled).toBe(false)
    saisir(LIBELLE_DENOMINATION_IDENTITE, 'x'.repeat(201))
    expect(screen.getByText(/deux cents caractères au plus/)).toBeTruthy()
    expect(bouton().disabled).toBe(true)
    await act(async () => { bouton().click() })
    expect(faux.ecritures).toEqual([])
  })

  it('refuse un capital à zéro, avant le clic', async () => {
    await montee({})
    choisirForme(SAS)
    saisir(/^Capital social/, '0')
    expect(screen.getByText(/strictement positif/)).toBeTruthy()
    expect(bouton().disabled).toBe(true)
  })

  it('un code de forme que la nomenclature ne connaît pas se dit tel quel, et retient l’enregistrement', async () => {
    await montee({ ...LIGNE_COMPLETE, dossierFormeJuridique: '9999' })
    const select = champ('Forme juridique') as unknown as HTMLSelectElement
    expect(select.value).toBe('9999')
    expect(select.options[1].textContent).toContain('9999 — code que la nomenclature de l’INSEE ne connaît pas')
    expect(bouton().disabled).toBe(true)
    choisirForme(SAS)
    expect(bouton().disabled).toBe(false)
  })

  // LE VERROU : `savingIdentite` ne prend effet qu'au rendu suivant, et deux clics du même rendu écrivaient deux fois.
  it('n’écrit qu’une fois quand le bouton part deux fois dans le même rendu', async () => {
    await montee({})
    const liberer = retenir('porteIdentite')
    const b = bouton()
    await act(async () => { b.click(); b.click() })

    expect(faux.ecritures).toHaveLength(1)
    expect(b.disabled).toBe(true)
    expect(b.textContent).toBe('Enregistrement…')
    await liberer()
    expect(faux.identitesRendues).toHaveLength(1)
  })

  it('trois clics dans le même rendu n’en font qu’une, et le verrou se relâche ensuite', async () => {
    await montee({})
    const liberer = retenir('porteIdentite')
    const b = bouton()
    await act(async () => { b.click(); b.click(); b.click() })
    expect(faux.ecritures).toHaveLength(1)
    await liberer()

    saisir(LIBELLE_DENOMINATION_IDENTITE, 'Autre')
    await act(async () => { bouton().click() })
    expect(faux.ecritures).toHaveLength(2)
  })

  it('relâche le verrou sur un refus de la base, pour laisser réessayer', async () => {
    await montee({})
    faux.erreurIdentite = { message: 'permission denied' }
    await act(async () => { bouton().click() })
    expect(screen.getByText(/permission denied/)).toBeTruthy()

    faux.erreurIdentite = null
    await act(async () => { bouton().click() })
    expect(faux.ecritures).toHaveLength(2)
    expect(screen.getByText('Enregistré ✓')).toBeTruthy()
  })

  describe('une colonne que la lecture du dossier n’a pas portée', () => {
    const SANS_IDENTITE_LEGALE: Partial<ComponentProps<typeof InformationsTab>> = {
      dossierSiret: '12345678901234', dossierAdresse: '1 rue des Essais',
      dossierDenomination: undefined, dossierRcsVille: undefined, dossierFormeJuridique: undefined, dossierCapital: undefined,
    }

    it('n’offre pas les quatre champs, dit pourquoi, et n’écrit que le SIRET et l’adresse', async () => {
      await montee(SANS_IDENTITE_LEGALE)
      expect(screen.queryByLabelText(LIBELLE_DENOMINATION_IDENTITE)).toBeNull()
      expect(screen.queryByLabelText(LIBELLE_RCS_VILLE_IDENTITE)).toBeNull()
      expect(screen.queryByLabelText('Forme juridique')).toBeNull()
      expect(screen.queryByLabelText(/^Capital social/)).toBeNull()
      expect(screen.getByText(PHRASE_IDENTITE_LEGALE_NON_LUE)).toBeTruthy()
      expect(screen.queryByText(PHRASE_IDENTITE_LEGALE)).toBeNull()
      expect(screen.queryByText(PHRASE_IDENTITE_LEGALE_FIGEE)).toBeNull()

      saisir('SIRET', ' 99999999999999 ')
      await act(async () => { bouton().click() })
      expect(faux.ecritures).toEqual([{ mise: { siret: '99999999999999', adresse: '1 rue des Essais' }, colonnes: 'siret, adresse, updated_at' }])
      // Jamais nul sur ce qu'on n'a pas lu : la clé n'est même pas dans l'écriture.
      expect(Object.keys(faux.ecritures[0].mise)).toEqual(['siret', 'adresse'])
      expect(faux.identitesRendues).toEqual([{ siret: '99999999999999', adresse: '1 rue des Essais', updated_at: '2026-11-30T10:00:01Z' }])
    })

    it('une seule colonne absente suffit : rien ne s’offre', async () => {
      await montee({ ...LIGNE_COMPLETE, dossierCapital: undefined })
      expect(screen.queryByLabelText(LIBELLE_DENOMINATION_IDENTITE)).toBeNull()
      await act(async () => { bouton().click() })
      expect(Object.keys(faux.ecritures[0].mise)).toEqual(['siret', 'adresse'])
    })
  })

  describe('l’entrepreneur individuel', () => {
    it('propose « <nom> EI » avec sa raison, sans rien écrire ; le bouton remplit le champ', async () => {
      await montee({})
      expect(screen.queryByText(RAISON_DENOMINATION_EI)).toBeNull()
      choisirForme('1000')
      expect(screen.getByText(RAISON_DENOMINATION_EI)).toBeTruthy()
      expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('')

      await act(async () => { screen.getByRole('button', { name: /^Utiliser « Cabinet Martin EI »$/ }).click() })
      expect(champ(LIBELLE_DENOMINATION_IDENTITE).value).toBe('Cabinet Martin EI')
      expect(faux.ecritures).toEqual([])
      // Déjà reprise : plus de proposition.
      expect(screen.queryByText(RAISON_DENOMINATION_EI)).toBeNull()
    })

    it('ne propose rien tant que la forme n’est pas connue, ni pour une société', async () => {
      await montee({})
      expect(screen.queryByRole('button', { name: /^Utiliser « / })).toBeNull()
      choisirForme(SAS)
      expect(screen.queryByRole('button', { name: /^Utiliser « / })).toBeNull()
    })

    it('cache le capital, dit qu’il sera effacé, et l’écrit nul dans la même écriture', async () => {
      await montee(LIGNE_COMPLETE)
      expect(screen.queryByText(/capital enregistré/)).toBeNull()
      choisirForme('1000')

      expect(screen.queryByLabelText(/^Capital social/)).toBeNull()
      // `getByText` ramène l'insécable à une espace (CLAUDE.md : « UN MONTANT SE COUPAIT EN FIN DE LIGNE »).
      expect(screen.getByText(/le capital enregistré \(150 000,00 €\) sera effacé/)).toBeTruthy()
      await act(async () => { bouton().click() })

      expect(faux.ecritures).toHaveLength(1)
      expect(faux.ecritures[0].mise).toMatchObject({ forme_juridique: '1000', capital: null })
      expect(faux.identitesRendues).toEqual([expect.objectContaining({ forme_juridique: '1000', capital: null })])
      // Une fois écrit, il n'y a plus rien à effacer : la phrase n'est plus dite.
      expect(screen.queryByText(/capital enregistré/)).toBeNull()
    })

    it('un capital seulement tapé : dit qu’il ne sera pas écrit, retrouvé en revenant à une société', async () => {
      await montee({})
      choisirForme(SAS)
      saisir(/^Capital social/, '5000')
      choisirForme('1000')
      expect(screen.getByText(/capital saisi ne sera pas enregistré/)).toBeTruthy()
      await act(async () => { bouton().click() })
      expect(faux.ecritures[0].mise.capital).toBeNull()
    })

    it('un capital illisible dans le champ caché ne retient pas l’enregistrement', async () => {
      await montee({})
      choisirForme(SAS)
      saisir(/^Capital social/, 'abc')
      expect(bouton().disabled).toBe(true)
      choisirForme('1000')
      expect(bouton().disabled).toBe(false)
      choisirForme(SAS)
      expect(champ(/^Capital social/).value).toBe('abc')
    })
  })
})

describe('la première année tenue (NEUF3-Q3 (A)) : la carte ne se monte que sous le drapeau, sur une colonne que la lecture a portée', () => {
  const carte = () => screen.queryByText(/Carte de la première année/)
  const attendreLOnglet = () => screen.findByRole('button', { name: /Supprimer ce dossier définitivement/ })

  it('le drapeau baissé : aucune carte, même sur un dossier qui porte une année — la colonne n’existe pas encore en base', async () => {
    monter(undefined, { dossierPremiereAnneeTenue: 2026 })
    await attendreLOnglet()
    expect(carte()).toBeNull()
  })

  it('levé, sur une colonne que la lecture n’a pas portée : aucune carte — jamais une année « non dite » inventée', async () => {
    faux.premiereAnneeTenuePrevue = true
    monter(undefined, { dossierPremiereAnneeTenue: undefined })
    await attendreLOnglet()
    expect(carte()).toBeNull()
  })

  it('levé, année nulle : la carte se monte, dite « non dite », sur la version du dossier lu', async () => {
    faux.premiereAnneeTenuePrevue = true
    monter(undefined, { dossierPremiereAnneeTenue: null })
    await attendreLOnglet()
    expect(carte()?.textContent).toBe('Carte de la première année — d1 — non dite — 2026-11-29T08:00:00Z')
  })

  it('levé, année dite : la carte la reçoit', async () => {
    faux.premiereAnneeTenuePrevue = true
    monter(undefined, { dossierPremiereAnneeTenue: 2026 })
    await attendreLOnglet()
    expect(carte()?.textContent).toBe('Carte de la première année — d1 — 2026 — 2026-11-29T08:00:00Z')
  })
  it('d’un dossier à l’autre, une seule carte, et aucune clé en double : deux cartes de l’onglet ne portent pas la même clé', async () => {
    faux.premiereAnneeTenuePrevue = true
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { versUnAutreDossier } = monter(undefined, { dossierPremiereAnneeTenue: null })
      await attendreLOnglet()
      versUnAutreDossier({ dossierId: 'd2', dossierPremiereAnneeTenue: 2026 })
      await attendreLOnglet()
      expect(carte()?.textContent).toBe('Carte de la première année — d2 — 2026 — 2026-11-29T08:00:00Z')
      versUnAutreDossier({ dossierId: 'd1', dossierPremiereAnneeTenue: null })
      await attendreLOnglet()
      expect(screen.getAllByText(/Carte de la première année/)).toHaveLength(1)
      expect(carte()?.textContent).toBe('Carte de la première année — d1 — non dite — 2026-11-29T08:00:00Z')
      expect(erreurs.mock.calls.filter(([message]) => String(message).includes('same key'))).toEqual([])
    } finally {
      erreurs.mockRestore()
    }
  })
})

// RELECTURE ADVERSE DU 12/12/2026 (l'onglet Informations, deuxième écran d'un dossier). Données FICTIVES.
describe('informations du client : relecture adverse du 12/12/2026', () => {
  const lue = {
    id: 'i1', dossier_id: 'd1', vehicule_type: 'aucun' as const, vehicule_libelle: null, jours_travailles_an: 210,
    tickets_restaurant: false, justificatif_tickets_restaurant_recu: false, cheques_vacances: false,
    justificatif_cheques_vacances_recu: false, notes: null, updated_at: '2026-11-30T08:00:00.000001+00:00',
  }
  function formulaireInformations() {
    return within(screen.getByLabelText('Véhicule').closest('form') as HTMLElement)
  }

  it('enregistrées, les informations se relisent sans remonter les cartes voisines (leur saisie en cours resterait)', async () => {
    faux.lecture = { informations: lue, erreur: null }
    faux.montagesVehicules = 0
    monter()
    await act(async () => {})
    expect(faux.montagesVehicules).toBe(1)
    const lecturesAvant = faux.lecturesInformations
    let liberer = () => {}
    faux.porteLecture = new Promise<void>((r) => { liberer = () => r() })
    await act(async () => { formulaireInformations().getByRole('button', { name: /^Enregistrer$/ }).click() })
    // La relecture pas encore revenue : l'onglet reste affiché, pas « Chargement… ».
    expect(faux.lecturesInformations).toBe(lecturesAvant + 1)
    expect(screen.queryByText('Chargement…')).toBeNull()
    await act(async () => { liberer() })
    expect(faux.montagesVehicules).toBe(1)
    expect(screen.getByText('Enregistré ✓')).toBeTruthy()
  })

  it('deux clics dans le même act : un seul enregistrement', async () => {
    faux.lecture = { informations: lue, erreur: null }
    monter()
    await act(async () => {})
    const bouton = formulaireInformations().getByRole('button', { name: /^Enregistrer$/ })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.enregistrements).toHaveLength(1)
  })

  it('la carte renvoie à la Vue d’ensemble, son nom d’aujourd’hui, et ne promet aucun calcul à venir', async () => {
    monter()
    await act(async () => {})
    expect(screen.getByText(/voir la Vue d’ensemble/)).toBeTruthy()
    expect(screen.queryByText(/Checklist/)).toBeNull()
    expect(screen.queryByText(/plus tard/)).toBeNull()
    expect(screen.queryByText(/via Super PDP/)).toBeNull()
  })
})
