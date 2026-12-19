import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { AuthWeakPasswordError, FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccesTab from './AccesTab'
import {
  CE_QUE_COMPTENT_SES_FACTURES, CE_QUE_DONNE_UN_ACCES, ceQueDisentLesCasesDuDossier, ceQueDonneUnAccesSousLesModules, messageDuRefus,
  raisonDuDossierNonBascule, raisonDuReglageIllisible, REFUS_VENTES_DOSSIER_NON_BASCULE,
} from '../../lib/droitsAcces'
import { COUVERTURE_EXPORTEE } from '../../lib/couvertureReleve'
import { BASCULE_OFFERTE } from '../../lib/basculeDesVentes'
import { REGLE_DU_MOT_DE_PASSE, refusDuMotDePasse } from '../../lib/recuperationMotDePasse'
import { CE_QUE_DIT_LA_COLLECTE } from '../../lib/piecesJointesEcarteesClient'
import { typo } from '../../lib/typographie'
import { ModulesFournis } from '../../context/ModulesOuverts'
import type { ModuleOptionnel } from '../../lib/modulesDuCabinet'

// L'ÉCRAN QUI DIT QUI PEUT ENTRER DANS UN DOSSIER, et il se trompait dans les deux sens.
//
// « Aucun accès client pour ce dossier » est une AFFIRMATION, pas un écran vide : une lecture
// refusée rendait exactement la même chose, et c'est le pire sens possible pour ce geste-là —
// on coupe l'accès d'un client qui part, et on croit l'avoir fait.
//
// Et « Retirer » partait sans rien demander, dans une colonne d'actions où il voisine
// « Relancer ». Il ne se défait pas d'un clic : il faut recréer l'accès.
//
// Aucun test de `src/lib` ne peut voir l'un ni l'autre : il n'y a pas de calcul ici, seulement un
// écran qui affirme ou qui se tait.
//
// Le troisième geste de l'écran, la CRÉATION d'un accès, porte un verrou d'exécution posé par la
// Routine du 24/09/2026 (commit fa0454a sur `main`), avec ses trois cas repris tels quels plus bas.
// La base rattrape bien le doublon d'ACCÈS (`memberships` est unique par utilisateur et dossier),
// mais pas le doublon d'APPEL : deux soumissions rapprochées lancent deux `create-client-access`
// pour la même adresse, et le second échoue sur le compte que le premier vient de créer — un
// message d'erreur affiché sur un accès pourtant bien créé.
//
// Le quatrième, depuis l'espace client (étape P1) : les DEUX CASES de chaque accès, « Ventes » et « Banque », écrites par
// `changer_droits_acces` sous un verrou relâché après la relecture, jamais offertes sur une liste pas encore revenue ou lue
// en partie.
type LigneAcces = {
  id: string; user_id: string; email: string | null; dossier_id: string; created_at: string
  droit_ventes: unknown; droit_banque: unknown; droit_caisse: unknown
}

const faux = vi.hoisted(() => ({
  lignes: [] as LigneAcces[],
  erreurLecture: null as { message: string; code: string } | null,
  // Le total que la base annonce, quand il doit mentir : plus grand que ce qu'elle rend, la liste est lue en partie.
  compteAnnonce: null as number | null,
  erreurSuppression: null as { message: string } | null,
  suppressions: 0,
  // create-client-access : la promesse du premier appel reste EN ATTENTE, c'est la fenêtre réelle
  // pendant laquelle une seconde soumission arrive. La résoudre tout de suite supprimerait la fenêtre
  // que le verrou ferme.
  appels: [] as unknown[],
  resoudre: null as null | ((v: unknown) => void),
  // La lecture des accès attend que le test la libère (voir `retenir`) : c'est ainsi qu'on regarde l'écran PENDANT la
  // lecture, au lieu de parier sur la vitesse du faux client.
  porte: null as Promise<void> | null,
  lectures: 0,
  // `changer_droits_acces` : ses appels, sa réponse retenue au besoin, ou une réponse imposée (un refus).
  appelsRpc: [] as { nom: string; args: Record<string, unknown> }[],
  porteRpc: null as Promise<void> | null,
  reponseRpc: null as null | { data: unknown; error: unknown },
  // Le lien de réinitialisation : un DOUBLE du service d'authentification, qui n'envoie rien à personne. Ses appels, sa
  // réponse retenue au besoin, l'erreur qu'il rend ou l'exception qu'il lève.
  appelsLien: [] as { adresse: string; options: unknown }[],
  porteLien: null as Promise<void> | null,
  erreurLien: null as unknown,
  exceptionLien: null as unknown,
}))

// L'ÉTAT D'AVANT LA CASE « COMPTES » (étape C4a, en production depuis le 07/11/2026) : ce fichier joue l'onglet du drapeau
// baissé, éprouvé tant que son code existe ; le drapeau levé se joue dans AccesTab.comptes.test.tsx.
vi.mock('../../lib/situationsPubliees', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/situationsPubliees')>(),
  SITUATIONS_PUBLIEES_EXPORTEES: false,
}))
// Et l'état d'avant les trois cases de B1 (en production depuis le 03/12/2026), qui supposent C4a : baissé avec lui ; le
// drapeau levé se joue dans AccesTab.troisCases.test.tsx.
vi.mock('../../lib/troisCasesDeLAcces', () => ({ TROIS_CASES_EXPORTEES: false }))
// Et l'état d'avant la case « Dossier » (B6a, rangée dans l'export sous 296), qui suppose B1 : baissée avec lui — sinon la
// garde de « Dossier », redite avant le clic, refuserait « Banque » et « Caisse » à un accès qui ne la porte pas ; le drapeau
// levé se joue dans AccesTab.caseDossier.test.tsx.
vi.mock('../../lib/caseDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/caseDossier')>(),
  CASE_DOSSIER_PREVUE: false,
}))
// La désignation du dossier du cabinet (LM1, en production depuis le 12/11/2026), lue pour CE dossier : elle n'est pas lui, et
// le formulaire est offert. Sa lecture a son test (dossierDuCabinetLecture.test.ts), l'onglet sur le dossier du cabinet le sien
// (AccesTab.dossierDuCabinet.test.tsx, qui joue aussi le drapeau baissé) ; ici, les lectures que ce fichier compte restent
// celles des accès.
vi.mock('../../lib/dossierDuCabinetLecture', () => ({
  useDesignationDuDossier: (dossierId: string) => ({ etat: 'lue', dossierId, dossierActuel: null }),
}))
// La trace des droits (étape P1-trace) a sa lecture et son écran testés à part (traceDesDroitsLecture.test.ts, AccesTab.trace.test.tsx) :
// ici, lue en entier et vide, pour que les lectures que ce fichier compte restent celles des accès.
vi.mock('../../lib/traceDesDroitsLecture', () => ({
  lireLaTraceDuDossier: async (dossierId: string) => ({ dossierId, lignes: [], motif: null }),
  // Les adresses des accès retirés (P1T-E2, en base depuis le 11/11/2026), lues avec la trace : en entier, et aucune.
  lireLesAdressesDesAccesRetires: async (dossierId: string) => ({ dossierId, parAcces: new Map(), motif: null }),
  // Qui a ouvert un accès (P1TQ2-Q1, en base depuis le 16/11/2026), lu avec la trace : en entier, et aucune attestation.
  lireLesOuverturesAttestees: async (dossierId: string) => ({ dossierId, parTrace: new Map(), equipe: new Map(), motif: null }),
}))
vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  // Ce que fait la fonction en base (la forme à quatre de la migration `caisse_du_client`) : un accès inconnu se refuse comme
  // un accès interdit, un droit nul reste tel quel, et l'accès rendu est celui que l'écriture a laissé. La forme à trois
  // (sans `p_caisse`) n'est pas modélisée : la demander lève, pour qu'aucun appel ne la prenne sans qu'on le voie.
  function changerDroitsAcces(args: Record<string, unknown>) {
    if (!('p_caisse' in args)) throw new Error('Faux client : changer_droits_acces à trois paramètres n’est pas modélisée.')
    const acces = faux.lignes.find((l) => l.id === args.p_membership_id)
    if (!acces) return { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } }
    if (args.p_ventes === null && args.p_banque === null && args.p_caisse === null) {
      return { data: null, error: { message: 'Aucun droit à changer : précise « Ventes », « Banque » ou « Caisse ».', code: '22023' } }
    }
    if (args.p_ventes !== null) acces.droit_ventes = args.p_ventes
    if (args.p_banque !== null) acces.droit_banque = args.p_banque
    if (args.p_caisse !== null) acces.droit_caisse = args.p_caisse
    return { data: { ...acces }, error: null }
  }
  return {
    supabase: {
      from: () => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        const tri: string[] = []
        let suppression = false
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const chaine: Record<string, unknown> = {}
        Object.assign(chaine, {
          select: () => chaine,
          delete: () => { suppression = true; faux.suppressions += 1; return chaine },
          eq: (colonne: string, valeur: unknown) => {
            // VERS-Q4 : la suppression lit la ligne retirée (`.select('id').maybeSingle()`) ; refusée, aucune.
            if (suppression) {
              return { select: () => ({ maybeSingle: () => Promise.resolve({ data: faux.erreurSuppression ? null : { id: valeur }, error: faux.erreurSuppression }) }) }
            }
            predicats.push(predicatEq(colonne, valeur))
            return chaine
          },
          order: (colonne: string) => { tri.push(colonne); return chaine },
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          then: (suite: (r: { data: unknown[] | null; error: unknown; count: number | null }) => unknown) => {
            faux.lectures += 1
            // La réponse se compose quand elle PART : une lecture retenue rend l'état de la base à sa libération.
            const repondre = () => {
              if (faux.erreurLecture) return { data: null, error: faux.erreurLecture, count: null }
              const lignes = [...filtrer(faux.lignes, predicats)].sort((a, b) =>
                tri.map((c) => String(a[c as keyof LigneAcces])).join('\u0000')
                  .localeCompare(tri.map((c) => String(b[c as keyof LigneAcces])).join('\u0000')))
              return { data: lignes.slice(debut, fin + 1).map((l) => ({ ...l })), error: null, count: faux.compteAnnonce ?? lignes.length }
            }
            return (faux.porte ? faux.porte.then(repondre) : Promise.resolve(repondre())).then(suite)
          },
        })
        return chaine
      },
      functions: {
        invoke: (nom: string, options: unknown) => {
          faux.appels.push({ nom, options })
          return new Promise((resolve) => { faux.resoudre = resolve })
        },
      },
      auth: {
        resetPasswordForEmail: (adresse: string, options: unknown) => {
          faux.appelsLien.push({ adresse, options })
          const repondre = () => {
            if (faux.exceptionLien) throw faux.exceptionLien
            return { data: faux.erreurLien ? null : {}, error: faux.erreurLien }
          }
          return faux.porteLien ? faux.porteLien.then(repondre) : Promise.resolve().then(repondre)
        },
      },
      rpc: (nom: string, args: Record<string, unknown>) => {
        faux.appelsRpc.push({ nom, args })
        const repondre = () => faux.reponseRpc ?? changerDroitsAcces(args)
        return faux.porteRpc ? faux.porteRpc.then(repondre) : Promise.resolve(repondre())
      },
    },
  }
})

// Le réglage du dossier (étape VF8d), doublé : son état, le dossier que la réponse dit avoir lu (une réponse pour un autre
// dossier), et une porte pour la retenir. Basculé par défaut : la case « Ventes » s'offre comme avant VF8d. La lecture
// elle-même a son test (reglageDuDossierLecture.test.ts).
// Depuis l'étape C11, la même ligne porte le statut de TVA (exonéré par défaut : la case « Caisse » s'offre) et la nature
// des recettes du client (pas fixée) ; AccesTab.caisse.test.tsx joue leurs états.
const reglageFaux = vi.hoisted(() => ({
  reglage: { etat: 'bascule' } as { etat: 'bascule' } | { etat: 'non_bascule' } | { etat: 'illisible'; motif: string },
  dossierLu: null as string | null,
  porte: null as Promise<void> | null,
  lectures: 0,
}))
vi.mock('../../lib/reglageDuDossierLecture', () => ({
  lireLeReglageDuDossier: async (dossierId: string) => {
    reglageFaux.lectures += 1
    if (reglageFaux.porte) await reglageFaux.porte
    return {
      dossierId: reglageFaux.dossierLu ?? dossierId, reglage: reglageFaux.reglage,
      caisse: { etat: 'exclu', statut: 'exonere' }, nature: { etat: 'lue', categorieId: null },
    }
  },
}))
// Les catégories de la nature (étape C11), doublées : lues en entier, aucune ; l'écriture n'est pas jouée ici.
vi.mock('../../lib/natureDesRecettesLecture', () => ({
  lireLesCategoriesDeLaNature: async (dossierId: string) => ({ dossierId, etat: 'lues', categories: [] }),
  fixerLaNatureDesRecettes: async () => { throw new Error('non jouée ici') },
}))

// La modale de relance fait ses propres appels et n'a rien à voir avec ce qu'on garde ici.
vi.mock('../../components/EnvoyerEmailModal', () => ({ default: () => null }))

// La double authentification des accès (C7, second temps) : l'onglet passe au composant les cases de chaque accès lu en
// entier, pour la recommandation de SEC-Q2. Le composant (qui ne rend rien drapeau baissé) a ses propres tests ; ici, ce
// que l'onglet lui donne.
const deuxFacteurs = vi.hoisted(() => ({ props: [] as { perimetre: unknown; cases: unknown }[] }))
vi.mock('../../components/DeuxFacteursDesComptes', () => ({
  default: (p: { perimetre: unknown; cases?: unknown }) => {
    deuxFacteurs.props.push({ perimetre: p.perimetre, cases: p.cases })
    return null
  },
}))

function monter(ouverts?: readonly ModuleOptionnel[]) {
  const onglet = <AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />
  // Sans liste, l'écran rendu seul voit tout ouvert ; avec elle, les modules du cabinet sont ceux-là.
  return render(ouverts === undefined ? onglet : <ModulesFournis etat={{ etat: 'lus', ouverts }}>{onglet}</ModulesFournis>)
}

// Un mot de passe initial qui suit la règle du projet (lib/recuperationMotDePasse.ts) : sans elle, le formulaire refuse
// avant tout appel.
const MOT_DE_PASSE = 'Mot-de-passe-1'

const acces = (o: Partial<LigneAcces> & { id: string }): LigneAcces => ({
  user_id: `u-${o.id}`, email: null, dossier_id: 'd1', created_at: '2026-10-01T08:00:00Z', droit_ventes: false, droit_banque: false,
  droit_caisse: false, ...o,
})

// Retient les lectures suivantes jusqu'à ce que le test appelle la fonction rendue.
function retenir(): () => Promise<void> {
  let ouvrir = () => {}
  faux.porte = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux.porte = null
    await act(async () => { ouvrir() })
  }
}

// Retient la réponse de `changer_droits_acces` : la fenêtre pendant laquelle un second clic arrive.
function retenirLEcriture(): () => Promise<void> {
  let ouvrir = () => {}
  faux.porteRpc = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux.porteRpc = null
    await act(async () => { ouvrir() })
  }
}

// Un tour d'horloge DANS l'`act` : ce que l'écran avait à faire des réponses déjà livrées est rendu avant qu'on le regarde.
function laisserPasserUnTour() {
  return act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })
}

async function cliquerRetirer() {
  // « Retirer » vit dans la ligne du client, à côté de « Relancer » : on s'ancre sur l'adresse.
  // Attendue HORS de l'`act` : la ligne n'existe qu'une fois la lecture revenue.
  const ligne = (await screen.findByText('client@exemple.fr')).closest('tr')
  if (!ligne) throw new Error('ligne de l’accès introuvable')
  await act(async () => { within(ligne).getByRole('button', { name: /^Retirer$/ }).click() })
}

const caseDe = (droit: 'Ventes' | 'Banque' | 'Caisse', personne = 'client@exemple.fr') =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: `Droit « ${droit} » de ${personne}` })

beforeEach(() => {
  faux.porte = null
  faux.lectures = 0
  faux.lignes = [acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr' })]
  faux.erreurLecture = null
  faux.compteAnnonce = null
  faux.erreurSuppression = null
  faux.suppressions = 0
  faux.appels = []
  faux.resoudre = null
  faux.appelsRpc = []
  faux.porteRpc = null
  faux.reponseRpc = null
  faux.appelsLien = []
  faux.porteLien = null
  faux.erreurLien = null
  faux.exceptionLien = null
  window.confirm = () => true
  reglageFaux.reglage = { etat: 'bascule' }
  reglageFaux.dossierLu = null
  reglageFaux.porte = null
  reglageFaux.lectures = 0
})

describe('« Aucun accès » est une affirmation, pas un écran vide', () => {
  it('DIT que la liste n’a pas pu être lue, au lieu d’affirmer qu’il n’y a personne', async () => {
    faux.erreurLecture = { message: 'JWT expired', code: 'PGRST301' }
    monter()

    expect(await screen.findByText(/code PGRST301/)).toBeTruthy()
    expect(screen.getByText(/ne pas en conclure que personne ne l'a/)).toBeTruthy()
    expect(screen.queryAllByText(/Aucun accès client pour ce dossier/)).toHaveLength(0)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('dit « aucun accès » quand il n’y en a vraiment aucun', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « l'écran n'affirme pas » serait satisfait par un écran qui
    // crie à l'erreur sur un dossier neuf, c'est-à-dire le cas le plus courant.
    faux.lignes = []
    faux.erreurLecture = null
    monter()

    expect(await screen.findByText(/Aucun accès client pour ce dossier/)).toBeTruthy()
  })

  it('ne lit que les accès de SON dossier', async () => {
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr' }),
      acces({ id: 'm9', user_id: 'u9', email: 'ailleurs@exemple.fr', dossier_id: 'd9' }),
    ]
    monter()
    expect(await screen.findByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByText('ailleurs@exemple.fr')).toHaveLength(0)
  })
})

describe('« Aucun accès » ne se dit qu’une fois la liste revenue', () => {
  // Au premier rendu la liste est vide faute d'avoir été lue : l'écran disait « Aucun accès client pour ce dossier. » d'un
  // dossier qui en a un — le pire sens pour cet écran-là, celui où l'on vérifie qu'un client qui part n'entre plus.
  it('dit « Chargement… » tant que la lecture n’est pas revenue, puis la liste lue', async () => {
    const liberer = retenir()
    monter()
    await laisserPasserUnTour()

    expect(faux.lectures).toBe(1)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryAllByText(/Aucun accès client pour ce dossier/)).toHaveLength(0)
    expect(screen.queryAllByText('client@exemple.fr')).toHaveLength(0)

    await liberer()
    expect(await screen.findByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)
  })

  it('ne dit « aucun accès » d’un dossier vide qu’après l’avoir lu', async () => {
    faux.lignes = []
    const liberer = retenir()
    monter()
    await laisserPasserUnTour()
    expect(screen.queryAllByText(/Aucun accès client pour ce dossier/)).toHaveLength(0)

    await liberer()
    expect(await screen.findByText(/Aucun accès client pour ce dossier/)).toBeTruthy()
  })

  it('une lecture refusée laisse le refus, pas « Chargement… »', async () => {
    faux.erreurLecture = { message: 'JWT expired', code: 'PGRST301' }
    const liberer = retenir()
    monter()
    await laisserPasserUnTour()
    await liberer()

    expect(await screen.findByText(/code PGRST301/)).toBeTruthy()
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)
  })

  it('une lecture plus lente qu’une suivante ne réécrit pas la liste après elle', async () => {
    // Un retrait puis une création rapprochés : deux relectures en vol. La plus ancienne revient la dernière, avec la base
    // d'avant la création ; laissée écrire, elle ferait disparaître l'accès qui vient d'être créé.
    monter()
    await screen.findByText('client@exemple.fr')
    const libererLaPremiere = retenir()
    window.confirm = () => true
    await cliquerRetirer()
    const libererLaSeconde = retenir()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'nouveau@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    await act(async () => { faux.resoudre?.({ data: { ok: true }, error: null }) })
    expect(faux.lectures).toBe(3)

    faux.lignes = [...faux.lignes, acces({ id: 'm3', user_id: 'u3', email: 'nouveau@exemple.fr', created_at: '2026-10-03T08:00:00Z' })]
    await libererLaSeconde()
    expect(await screen.findByText('nouveau@exemple.fr')).toBeTruthy()

    // La première relecture revient enfin, avec l'état d'avant la création.
    faux.lignes = faux.lignes.filter((l) => l.id !== 'm3')
    await libererLaPremiere()
    await laisserPasserUnTour()
    expect(screen.getByText('nouveau@exemple.fr')).toBeTruthy()
  })

  it('la relecture qui suit un retrait laisse sous les yeux la liste déjà lue', async () => {
    // La règle de `ClientUpload` : le chargement ne vaut que pour la PREMIÈRE lecture.
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenir()
    await cliquerRetirer()
    await laisserPasserUnTour()

    expect(faux.lectures).toBe(2)
    expect(screen.getByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByText('Chargement…')).toHaveLength(0)
    await liberer()
  })
})

describe('retirer un accès client : on demande avant, on dit après', () => {
  it('ne retire rien quand la confirmation est refusée', async () => {
    window.confirm = () => false
    monter()
    await cliquerRetirer()
    expect(faux.suppressions).toBe(0)
  })

  it('NOMME le client dans la question posée', async () => {
    let question = ''
    window.confirm = (m?: string) => { question = m ?? ''; return false }
    monter()
    await cliquerRetirer()
    expect(question).toContain('client@exemple.fr')
    // Un accès sans droit n'a rien d'autre à perdre.
    expect(question).not.toContain('droits')
    // Et elle ne promet pas de nouveau mot de passe : un accès recréé reprend le même compte, qui garde le sien
    // (décision du cabinet du 10/10/2026).
    expect(question).not.toContain('mot de passe')
  })

  it('NOMME les droits que l’accès emporte avec lui', async () => {
    faux.lignes = [acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr', droit_banque: true })]
    let question = ''
    window.confirm = (m?: string) => { question = m ?? ''; return false }
    monter()
    await cliquerRetirer()
    expect(question).toContain('Ses droits « Banque » partent avec lui : un nouvel accès n\'en a pas, il faudra les recocher.')
    expect(question).not.toContain('« Ventes »')
  })

  it('DIT pourquoi quand le retrait échoue', async () => {
    // Le `load()` qui suit montre normalement l'échec — la ligne réapparaît — SAUF quand il échoue
    // pour la même raison : la liste se vide alors au lieu de garder sa ligne, ce qui retourne le
    // signal au lieu de le donner.
    faux.erreurSuppression = { message: 'permission denied' }
    monter()
    await cliquerRetirer()

    expect(faux.suppressions).toBe(1)
    expect(screen.getByText(/permission denied/)).toBeTruthy()
  })

  it('deux clics sur « Retirer » dans le même geste ne retirent qu’une fois', async () => {
    // Le second retrait ne trouverait plus la ligne : la base ne rendrait rien, et l'écran dirait « changé depuis, ou refusé »
    // d'un accès pourtant retiré par le premier.
    monter()
    const ligne = (await screen.findByText('client@exemple.fr')).closest('tr')
    if (!ligne) throw new Error('ligne de l’accès introuvable')
    const retirer = within(ligne).getByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click(); retirer.click() })
    expect(faux.suppressions).toBe(1)
  })

  it('le refus d’un retrait se dit sous la liste des accès, pas sous le formulaire de création', async () => {
    faux.erreurSuppression = { message: 'permission denied' }
    monter()
    await cliquerRetirer()
    const refus = screen.getByText(/permission denied/)
    expect(refus.closest('form')).toBeNull()
    expect(refus.getAttribute('role')).toBe('alert')
  })

  it('retire sans rien dire quand tout se passe bien', async () => {
    monter()
    await cliquerRetirer()

    expect(faux.suppressions).toBe(1)
    expect(screen.queryAllByText(/n'a pas pu être retiré/)).toHaveLength(0)
  })
})

async function monterFormulaireRempli() {
  render(<AccesTab dossierId="d1" dossierNom="Dossier Test" codeEmail={null} versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
  // Champs requis (HTML `required`) : jsdom bloque la soumission d'un formulaire tant qu'ils sont
  // vides, donc sans ça le clic n'atteindrait jamais `handleCreateAccess`.
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'client@exemple.fr' } })
    fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
  })
  return screen.getByRole('button', { name: /Créer l'accès/ })
}

describe('AccesTab — le verrou de création d’un accès client', () => {
  it("n'appelle qu'une fois create-client-access quand on soumet deux fois de suite", async () => {
    const bouton = await monterFormulaireRempli()

    // LES DEUX SOUMISSIONS DANS LE MÊME `act`. Deux `fireEvent.click` successifs ouvrent chacun leur
    // `act`, qui rend le composant en sortant : le second tomberait sur un bouton déjà re-rendu, avec
    // `inviting` à jour, et le test resterait VERT avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.appels).toHaveLength(1)
  })

  // IL FAUT TROIS CLICS pour distinguer un verrou posé avant le `try` d'un verrou posé dedans : si la
  // vérification/pose du verrou vivait DANS le `try`, le `return` du deuxième clic sortirait par le
  // `finally`, qui relâcherait le verrou du PREMIER, encore en cours, et le troisième clic repartirait
  // pour un second appel (CLAUDE.md, motif déjà vu sur FactureAvoirModal et consorts).
  it("un troisième clic ne déclenche pas de second appel", async () => {
    const bouton = await monterFormulaireRempli()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels).toHaveLength(1)
  })

  it('relâche le verrou sur un échec, pour laisser réessayer', async () => {
    const bouton = await monterFormulaireRempli()
    await act(async () => { bouton.click() })
    expect(faux.appels).toHaveLength(1)

    // La fonction répond une erreur : `handleCreateAccess` l'attrape et son `finally` doit relâcher
    // le verrou — sinon le formulaire resterait bloqué jusqu'au rechargement de l'onglet.
    await act(async () => { faux.resoudre?.({ data: { error: 'Adresse refusée' }, error: null }) })
    expect(screen.getByText(/Adresse refusée/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(2)
  })
})

// LES DEUX CASES D'UN ACCÈS (espace client, étape P1).
describe('AccesTab — les droits « Ventes » et « Banque » de chaque accès', () => {
  beforeEach(() => {
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr', droit_ventes: true }),
      acces({ id: 'm2', user_id: 'u2', email: 'secretariat@exemple.fr', created_at: '2026-10-02T08:00:00Z' }),
    ]
  })

  it('chaque accès porte ses trois cases, cochées comme la base les tient', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    expect(caseDe('Ventes').checked).toBe(true)
    expect(caseDe('Banque').checked).toBe(false)
    expect(caseDe('Caisse').checked).toBe(false)
    expect(caseDe('Ventes', 'secretariat@exemple.fr').checked).toBe(false)
    expect(caseDe('Banque', 'secretariat@exemple.fr').checked).toBe(false)
    expect(caseDe('Caisse', 'secretariat@exemple.fr').checked).toBe(false)
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
  })

  it('une valeur qui n’est pas strictement vraie ne coche rien', async () => {
    faux.lignes = [acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr', droit_ventes: 'true', droit_banque: null })]
    monter()
    await screen.findByText('client@exemple.fr')
    expect(caseDe('Ventes').checked).toBe(false)
    expect(caseDe('Banque').checked).toBe(false)
  })

  it('cocher une case écrit CE droit seul par changer_droits_acces, puis relit : la case montre ce que la base a gardé', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    expect(faux.lectures).toBe(1)

    await act(async () => { caseDe('Banque', 'secretariat@exemple.fr').click() })

    expect(faux.appelsRpc).toEqual([
      { nom: 'changer_droits_acces', args: { p_membership_id: 'm2', p_ventes: null, p_banque: true, p_caisse: null } },
    ])
    expect(faux.lectures).toBe(2)
    expect(caseDe('Banque', 'secretariat@exemple.fr').checked).toBe(true)
    expect(caseDe('Ventes', 'secretariat@exemple.fr').checked).toBe(false)
    // L'autre accès n'a pas bougé.
    expect(caseDe('Ventes').checked).toBe(true)
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
  })

  it('décocher retirez le droit, et seulement lui', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { caseDe('Ventes').click() })
    expect(faux.appelsRpc.map((a) => a.args)).toEqual([{ p_membership_id: 'm1', p_ventes: false, p_banque: null, p_caisse: null }])
    expect(caseDe('Ventes').checked).toBe(false)
  })

  it('deux clics du même rendu n’écrivent qu’une fois', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLEcriture()
    // DANS LE MÊME `act`, comme pour tout verrou. Ici le second clic trouve pourtant déjà la case grisée : React vide les
    // mises à jour d'une entrée contrôlée à la fin de l'événement. Ce test garde donc l'EFFET — une écriture —, que tiennent
    // les cases grisées et le verrou ; le verrou seul s'y voit dès que les cases restent libres (mutations d'ordre deux,
    // HISTORIQUE.md, étape P1).
    await act(async () => { caseDe('Banque').click(); caseDe('Banque').click() })
    expect(faux.appelsRpc).toHaveLength(1)
    await liberer()
  })

  it('trois clics non plus : le verrou est posé avant le `try`', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLEcriture()
    await act(async () => {
      caseDe('Banque').click()
      caseDe('Ventes', 'secretariat@exemple.fr').click()
      caseDe('Banque', 'secretariat@exemple.fr').click()
    })
    expect(faux.appelsRpc).toHaveLength(1)
    await liberer()
  })

  it('pendant l’écriture, la case montre la valeur demandée et toutes les cases attendent', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLEcriture()
    await act(async () => { caseDe('Banque').click() })
    expect(caseDe('Banque').checked).toBe(true)
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((c) => c.disabled)).toBe(true)
    await liberer()
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((c) => !c.disabled)).toBe(true)
  })

  it('le verrou ne se relâche qu’APRÈS la relecture : pendant elle, les cases attendent et l’écran le dit', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const libererLaLecture = retenir()
    await act(async () => { caseDe('Banque').click() })
    await laisserPasserUnTour()
    // L'écriture est revenue, la relecture non.
    expect(faux.appelsRpc).toHaveLength(1)
    expect(faux.lectures).toBe(2)
    expect(screen.getByRole('status').textContent).toBe('Relecture de la liste des accès : les cases attendent son retour.')
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((c) => c.disabled)).toBe(true)
    // La case garde la valeur demandée jusqu'au retour de la relecture : relâchée avant, elle reviendrait un instant à la
    // liste d'avant l'écriture, décochée, puis se recocherait.
    expect(caseDe('Banque').checked).toBe(true)
    // Un clic pendant la relecture ne part pas.
    await act(async () => { caseDe('Ventes', 'secretariat@exemple.fr').click() })
    expect(faux.appelsRpc).toHaveLength(1)

    await libererLaLecture()
    expect(screen.queryAllByRole('status')).toHaveLength(0)
    expect(caseDe('Banque').checked).toBe(true)
    await act(async () => { caseDe('Ventes', 'secretariat@exemple.fr').click() })
    expect(faux.appelsRpc).toHaveLength(2)
  })

  it('la relecture qui suit une création attend aussi : les cases sont grisées tant qu’elle n’est pas revenue', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'nouveau@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    const liberer = retenir()
    await act(async () => { faux.resoudre?.({ data: { ok: true }, error: null }) })
    await laisserPasserUnTour()
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((c) => c.disabled)).toBe(true)
    await act(async () => { caseDe('Banque').click() })
    expect(faux.appelsRpc).toHaveLength(0)
    await liberer()
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((c) => !c.disabled)).toBe(true)
  })

  it('un refus de la base se dit, avec le droit et la personne, et la relecture remet la case comme la base l’a gardée', async () => {
    faux.reponseRpc = { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { caseDe('Banque').click() })
    expect(screen.getByRole('alert').textContent)
      .toBe(typo('Le droit « Banque » de client@exemple.fr n’a pas été enregistré : Accès refusé à ce dossier.'))
    expect(caseDe('Banque').checked).toBe(false)
    expect(faux.lectures).toBe(2)
    // Le verrou s'est relâché : on peut réessayer.
    faux.reponseRpc = null
    await act(async () => { caseDe('Banque').click() })
    expect(faux.appelsRpc).toHaveLength(2)
    expect(caseDe('Banque').checked).toBe(true)
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
  })

  it('un accès retiré entre-temps : le refus se dit, et la relecture le fait disparaître', async () => {
    monter()
    await screen.findByText('secretariat@exemple.fr')
    faux.lignes = faux.lignes.filter((l) => l.id !== 'm2')
    await act(async () => { caseDe('Banque', 'secretariat@exemple.fr').click() })
    expect(screen.getByRole('alert').textContent).toContain('Accès refusé à ce dossier.')
    expect(screen.queryAllByText('secretariat@exemple.fr')).toHaveLength(0)
  })

  it('une réponse qui ne porte pas le droit demandé ne passe pas pour un succès', async () => {
    faux.reponseRpc = { data: { id: 'm1', droit_ventes: true, droit_banque: false }, error: null }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { caseDe('Banque').click() })
    expect(screen.getByRole('alert').textContent)
      .toBe(typo('Le droit « Banque » de client@exemple.fr n’a pas été enregistré : la base n’a pas rendu le droit demandé ; la liste relue fait foi.'))
  })

  it('aucune case tant que la liste n’est pas revenue', async () => {
    const liberer = retenir()
    monter()
    await laisserPasserUnTour()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    await liberer()
    expect(await screen.findAllByRole('checkbox')).toHaveLength(6)
  })

  it('aucune case sur une liste lue en partie : les droits lus se disent, le bandeau dit pourquoi', async () => {
    faux.compteAnnonce = 3
    monter()
    expect(await screen.findByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    const ligne = screen.getByText('client@exemple.fr').closest('tr')!
    expect(within(ligne).getAllByText(/^(Oui|Non)$/).map((e) => e.textContent)).toEqual(['Oui', 'Non', 'Non'])
    expect(screen.getByText(/La liste des accès n'a pas pu être lue en entier \(2 lignes lues sur 3 annoncées\)/)).toBeTruthy()
    expect(screen.getByText(/Les droits ne se changent pas depuis une liste incomplète/)).toBeTruthy()
    // La liste n'est pas vide pour autant : elle ne se dit pas « aucun accès ».
    expect(screen.queryAllByText(/Aucun accès client pour ce dossier/)).toHaveLength(0)
  })
})

// LE LIEN DE RÉINITIALISATION (décision du cabinet du 10/10/2026) : le même lien que « Mot de passe oublié », envoyé par
// le cabinet vers l'adresse d'un accès, sur un clic confirmé, sous un verrou. Tout se joue sur un double : aucun lien ne
// part vers personne.
const LIEN = 'Envoyer un lien de réinitialisation'

function retenirLeLien(): () => Promise<void> {
  let ouvrir = () => {}
  faux.porteLien = new Promise<void>((resolve) => { ouvrir = resolve })
  return async () => {
    faux.porteLien = null
    await act(async () => { ouvrir() })
  }
}

const boutonLienDe = (personne = 'client@exemple.fr') => {
  const ligne = screen.getByText(personne).closest('tr')
  if (!ligne) throw new Error('ligne de l’accès introuvable')
  return within(ligne).getByRole<HTMLButtonElement>('button', { name: /lien/ })
}

describe('AccesTab — envoyer un lien de réinitialisation au client', () => {
  beforeEach(() => {
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr' }),
      acces({ id: 'm2', user_id: 'u2', email: 'secretariat@exemple.fr', created_at: '2026-10-02T08:00:00Z' }),
    ]
  })

  it('un bouton par accès qui a une adresse, et aucun pour un accès sans adresse', async () => {
    faux.lignes = [...faux.lignes, acces({ id: 'm3', user_id: 'u-sans-adresse', created_at: '2026-10-03T08:00:00Z' })]
    monter()
    await screen.findByText('client@exemple.fr')
    expect(screen.getAllByRole('button', { name: LIEN })).toHaveLength(2)
    const sansAdresse = screen.getByText('u-sans-adresse').closest('tr')!
    expect(within(sansAdresse).queryAllByRole('button', { name: LIEN })).toHaveLength(0)
    // Rien ne part au chargement.
    expect(faux.appelsLien).toHaveLength(0)
  })

  it('la confirmation NOMME l’adresse ; le lien part vers elle avec l’adresse de retour du module, et le succès le dit', async () => {
    const questions: string[] = []
    window.confirm = (m?: string) => { questions.push(m ?? ''); return true }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe('secretariat@exemple.fr').click() })

    expect(questions).toEqual([
      'Envoyer à secretariat@exemple.fr un lien pour choisir un nouveau mot de passe ? '
      + "Le mot de passe actuel reste valable tant que le client n'en a pas choisi un autre par ce lien.",
    ])
    // L'adresse de retour écrite en clair : une constante changée dans le module se verrait ici aussi.
    expect(faux.appelsLien).toEqual([{ adresse: 'secretariat@exemple.fr', options: { redirectTo: 'https://compta.jdarnis.fr/' } }])
    expect(screen.getByRole('status').textContent)
      .toBe("Un lien de réinitialisation est parti vers secretariat@exemple.fr. Il ne sert qu'une fois.")
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
    // Rien n'est écrit en base, et rien n'est relu.
    expect(faux.appelsRpc).toHaveLength(0)
    expect(faux.suppressions).toBe(0)
    expect(faux.lectures).toBe(1)
  })

  it('la confirmation refusée n’envoie rien et ne dit rien', async () => {
    window.confirm = () => false
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe().click() })
    expect(faux.appelsLien).toHaveLength(0)
    expect(screen.queryAllByRole('status')).toHaveLength(0)
    // Le refus ne laisse aucun verrou derrière lui : le clic suivant, confirmé, part.
    window.confirm = () => true
    await act(async () => { boutonLienDe().click() })
    expect(faux.appelsLien).toHaveLength(1)
  })

  it('deux clics du même rendu n’envoient qu’un lien', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLeLien()
    await act(async () => { boutonLienDe().click(); boutonLienDe().click() })
    expect(faux.appelsLien).toHaveLength(1)
    await liberer()
  })

  it('trois clics non plus : le verrou est posé avant le `try`', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLeLien()
    await act(async () => {
      boutonLienDe().click()
      boutonLienDe('secretariat@exemple.fr').click()
      boutonLienDe().click()
    })
    expect(faux.appelsLien).toHaveLength(1)
    await liberer()
  })

  it('pendant l’envoi, le bouton le dit et tous les boutons de lien attendent ; après, ils reviennent', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenirLeLien()
    await act(async () => { boutonLienDe().click() })
    expect(boutonLienDe().textContent).toBe('Envoi du lien…')
    expect(boutonLienDe().disabled).toBe(true)
    expect(boutonLienDe('secretariat@exemple.fr').disabled).toBe(true)
    await liberer()
    expect(boutonLienDe().textContent).toBe(LIEN)
    expect(boutonLienDe().disabled).toBe(false)
    expect(boutonLienDe('secretariat@exemple.fr').disabled).toBe(false)
  })

  it('un nouvel envoi efface l’avis du précédent : rien ne dit « parti » d’un lien encore en vol', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe().click() })
    expect(screen.getByRole('status').textContent).toContain('client@exemple.fr')
    const liberer = retenirLeLien()
    await act(async () => { boutonLienDe('secretariat@exemple.fr').click() })
    expect(screen.queryAllByRole('status')).toHaveLength(0)
    await liberer()
    expect(screen.getByRole('status').textContent).toContain('secretariat@exemple.fr')
  })

  it('le refus pour trop de demandes se dit en français, avec l’adresse, et le verrou se relâche', async () => {
    faux.erreurLien = { name: 'AuthApiError', message: 'For security purposes, you can only request this after 42 seconds.', status: 429, code: 'over_email_send_rate_limit' }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe().click() })
    expect(screen.getByRole('alert').textContent).toBe(
      typo("Trop de demandes rapprochées : le service d'authentification n'a pas envoyé de nouveau lien vers client@exemple.fr. "
      + "Un lien vient peut-être d'y partir ; sinon, patientez quelques minutes, puis réessayez."),
    )
    expect(screen.queryAllByRole('status')).toHaveLength(0)

    faux.erreurLien = null
    await act(async () => { boutonLienDe().click() })
    expect(faux.appelsLien).toHaveLength(2)
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
    expect(screen.getByRole('status').textContent).toContain('client@exemple.fr')
  })

  it('une autre erreur du service se dit par son message', async () => {
    faux.erreurLien = { name: 'AuthRetryableFetchError', message: 'Error sending recovery email', status: 500 }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe().click() })
    expect(screen.getByRole('alert').textContent).toBe(typo("Le lien n'a pas pu partir vers client@exemple.fr : Error sending recovery email"))
  })

  it('une exception se dit aussi, et relâche le verrou', async () => {
    faux.exceptionLien = new TypeError('réseau coupé')
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { boutonLienDe().click() })
    expect(screen.getByRole('alert').textContent).toBe(typo("Le lien n'a pas pu partir vers client@exemple.fr : réseau coupé"))
    faux.exceptionLien = null
    await act(async () => { boutonLienDe().click() })
    expect(faux.appelsLien).toHaveLength(2)
  })

  it('aucun bouton tant que la liste n’est pas revenue', async () => {
    const liberer = retenir()
    monter()
    await laisserPasserUnTour()
    expect(screen.queryAllByRole('button', { name: LIEN })).toHaveLength(0)
    await liberer()
    expect(await screen.findAllByRole('button', { name: LIEN })).toHaveLength(2)
  })

  it('aucun bouton sur une liste lue en partie', async () => {
    faux.compteAnnonce = 3
    monter()
    expect(await screen.findByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: LIEN })).toHaveLength(0)
  })

  it('aucun bouton sur une liste illisible', async () => {
    faux.erreurLecture = { message: 'JWT expired', code: 'PGRST301' }
    monter()
    expect(await screen.findByText(/code PGRST301/)).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: LIEN })).toHaveLength(0)
  })

  it('pendant une relecture, les boutons de lien attendent', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const liberer = retenir()
    await act(async () => { caseDe('Banque').click() })
    await laisserPasserUnTour()
    expect(boutonLienDe().disabled).toBe(true)
    await liberer()
    expect(boutonLienDe().disabled).toBe(false)
  })
})

// CE QUE L'ÉCRAN DIT D'UN ACCÈS CRÉÉ (décision du cabinet du 10/10/2026 : un compte qui existe déjà garde son mot de passe).
// La fonction dit lequel des deux cas s'est produit ; l'écran le dit au cabinet, faute de quoi il communiquerait au client
// un mot de passe qui n'a jamais été posé.
describe('AccesTab — ce que l’écran dit d’un accès créé', () => {
  async function creer(adresse: string, reponse: unknown) {
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: adresse } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    // L'accès créé, tel que la relecture le trouvera.
    faux.lignes = [...faux.lignes, acces({ id: 'm9', user_id: 'u9', email: adresse, created_at: '2026-10-09T08:00:00Z' })]
    await act(async () => { faux.resoudre?.(reponse) })
    await laisserPasserUnTour()
  }
  const avis = () => screen.queryAllByRole('status').map((e) => e.textContent ?? '')

  it('un compte créé : l’avis nomme l’adresse, et le mot de passe saisi se communique', async () => {
    await creer('nouveau@exemple.fr', { data: { ok: true, compte: 'cree' }, error: null })
    expect(avis()).toEqual([typo("L'accès de nouveau@exemple.fr est créé : communiquez-lui le mot de passe initial que vous avez saisi.")])
  })

  it('un compte existant : il garde son mot de passe, celui saisi ne se communique pas, et le bouton du lien est là', async () => {
    await creer('ancien@exemple.fr', { data: { ok: true, compte: 'existant' }, error: null })
    const [texte, ...autres] = avis()
    expect(autres).toEqual([])
    expect(texte).toContain("L'accès de ancien@exemple.fr est créé.")
    expect(texte).toContain('le client garde son mot de passe actuel')
    expect(texte).toContain("celui saisi ici n'a pas été posé — ne le lui communiquez pas")
    expect(texte).not.toContain('communique-lui')
    // Le bouton que l'avis nomme existe, sur la ligne de l'accès relu.
    expect(texte).toContain(typo('« Envoyer un lien de réinitialisation »'))
    const ligne = screen.getByText('ancien@exemple.fr').closest('tr')
    if (!ligne) throw new Error('ligne de l’accès créé introuvable')
    expect(within(ligne).getByRole('button', { name: 'Envoyer un lien de réinitialisation' })).toBeTruthy()
  })

  it('une fonction d’avant le 10/10/2026, sans le champ : l’avis d’un compte créé — elle avait posé le mot de passe', async () => {
    await creer('nouveau@exemple.fr', { data: { ok: true }, error: null })
    expect(avis()).toEqual([typo("L'accès de nouveau@exemple.fr est créé : communiquez-lui le mot de passe initial que vous avez saisi.")])
  })

  it('une réponse qui ne dit rien de sûr : aucune promesse sur le mot de passe', async () => {
    await creer('nouveau@exemple.fr', { data: { ok: true, compte: 'repris' }, error: null })
    const [texte] = avis()
    expect(texte).toContain("le mot de passe saisi n'est peut-être pas le sien")
    expect(texte).not.toContain('communique-lui')
  })

  it('un refus de la fonction se dit, sans avis de création', async () => {
    const refus = "Un compte existe déjà avec cet e-mail, mais il n'est rattaché à aucun dossier ou membre de ce cabinet."
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'ailleurs@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    await act(async () => { faux.resoudre?.({ data: { error: refus }, error: null }) })
    expect(screen.getByText(refus)).toBeTruthy()
    expect(avis()).toEqual([])
  })

  it('un nouvel envoi efface l’avis du précédent : rien ne dit « créé » d’un accès encore en vol', async () => {
    await creer('ancien@exemple.fr', { data: { ok: true, compte: 'existant' }, error: null })
    expect(avis()).toHaveLength(1)
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'nouveau@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(2)
    expect(avis()).toEqual([])
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'cree' }, error: null }) })
    await laisserPasserUnTour()
    expect(avis()).toEqual([typo("L'accès de nouveau@exemple.fr est créé : communiquez-lui le mot de passe initial que vous avez saisi.")])
  })

  it('le formulaire le dit avant le clic : le mot de passe saisi ne sert qu’à un compte neuf', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(/Il ne sert qu'à un compte neuf : un client qui a déjà un compte garde le sien\./)).toBeTruthy()
  })
})

describe('AccesTab — ce que la phrase promet', () => {
  it('dit ce qu’un accès donne aujourd’hui, et ce qu’une case n’y change pas encore', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    expect(screen.getByText(CE_QUE_DONNE_UN_ACCES)).toBeTruthy()
    expect(screen.getByText(ceQueDisentLesCasesDuDossier({ etat: 'bascule' }))).toBeTruthy()
    // L'ancienne phrase promettait ce que le code ne tenait pas : la simulation du client montre des montants.
    expect(screen.queryAllByText(/aucun accès aux montants/)).toHaveLength(0)
  })
})

// « Copier » l'adresse de collecte affiche « Copié ✓ » deux secondes. Le minuteur ne partait pas avec l'écran : la
// suite démonte chaque écran à la fin de son test, et un rappel resté en vol tombait, sous la charge, sur un
// environnement déjà détruit — une erreur non gérée qui faisait échouer la suite au hasard. Et un presse-papiers
// refusé partait lui aussi en erreur non gérée, le clic ne disant rien.
describe('AccesTab — « Copier » l’adresse de collecte', () => {
  let ecrire: ReturnType<typeof vi.fn>

  beforeEach(() => {
    ecrire = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: ecrire } })
    // Seuls les minuteurs sont simulés : la lecture du faux client passe par des promesses, que rien ne retient.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('le minuteur du « Copié ✓ » part avec l’écran', async () => {
    const { unmount } = monter()
    await act(async () => { screen.getByRole('button', { name: 'Copier' }).click() })

    expect(ecrire).toHaveBeenCalledWith('abc123@precompta.jdarnis.fr')
    expect(screen.getByRole('button', { name: 'Copié ✓' })).toBeTruthy()
    // Le garde voit bien le minuteur armé : sans cette ligne, « zéro après le démontage » passerait aussi pour un écran
    // qui n'en arme aucun.
    expect(vi.getTimerCount()).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('le « Copié ✓ » s’efface au bout de deux secondes', async () => {
    monter()
    await act(async () => { screen.getByRole('button', { name: 'Copier' }).click() })
    expect(screen.getByRole('button', { name: 'Copié ✓' })).toBeTruthy()

    await act(async () => { vi.advanceTimersByTime(1999) })
    expect(screen.getByRole('button', { name: 'Copié ✓' })).toBeTruthy()
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(screen.getByRole('button', { name: 'Copier' })).toBeTruthy()
  })

  it('deux copies rapprochées ne laissent qu’un minuteur, qui part avec l’écran', async () => {
    const { unmount } = monter()
    await act(async () => { screen.getByRole('button', { name: 'Copier' }).click() })
    await act(async () => { vi.advanceTimersByTime(1000) })
    await act(async () => { screen.getByRole('button', { name: 'Copié ✓' }).click() })
    // Le premier minuteur, laissé armé, effacerait le « Copié ✓ » du second une seconde trop tôt, et survivrait au
    // démontage : seul le dernier est gardé.
    expect(vi.getTimerCount()).toBe(1)
    await act(async () => { vi.advanceTimersByTime(1500) })
    expect(screen.getByRole('button', { name: 'Copié ✓' })).toBeTruthy()

    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('une copie revenue après le démontage n’arme aucun minuteur', async () => {
    let liberer = () => {}
    ecrire.mockImplementation(() => new Promise<void>((resolve) => { liberer = resolve }))
    const { unmount } = monter()
    await act(async () => { screen.getByRole('button', { name: 'Copier' }).click() })

    unmount()
    await act(async () => { liberer() })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('un presse-papiers refusé se dit, sans « Copié ✓ » ni minuteur', async () => {
    ecrire.mockRejectedValue(new DOMException('Refusé', 'NotAllowedError'))
    monter()
    await act(async () => { screen.getByRole('button', { name: 'Copier' }).click() })

    expect(screen.getByText(/Le navigateur a refusé la copie/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copié ✓' })).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})

// LA RÈGLE DES MOTS DE PASSE DU PROJET (défaut 23.5, 10/10/2026). Le service d'authentification refusait un mot de passe
// que la règle posée au tableau de bord n'admet pas, et `create-client-access` le disait « Un compte existe déjà… ».
// L'écran dit désormais la règle avant le clic, refuse avant tout appel ce qui ne la suit pas, et montre tel quel le
// refus que la fonction traduit (une règle réglée autrement au tableau de bord que son reflet).
describe('AccesTab — la règle des mots de passe du projet', () => {
  async function saisir(motDePasse: string) {
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'nouveau@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: motDePasse } })
    })
  }

  it('dit la règle sous le champ, avant le clic — et le navigateur n’y remplit pas le mot de passe du cabinet', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    const champ = screen.getByLabelText<HTMLInputElement>('Mot de passe initial')
    const regle = screen.getByText(REGLE_DU_MOT_DE_PASSE)
    expect(champ.getAttribute('aria-describedby')).toBe(regle.id)
    expect(champ.autocomplete).toBe('new-password')
    expect(champ.minLength).toBe(10)
  })

  it('un mot de passe qui ne suit pas la règle ne part pas : aucun appel, et l’écran dit ce qui manque', async () => {
    await saisir('1234567890')
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toEqual([])
    expect(screen.getByText('Ce mot de passe ne suit pas la règle du mot de passe : il doit contenir une minuscule, une majuscule et un symbole.')).toBeTruthy()
    // Le refus ne prend pas le verrou : le mot de passe corrigé part aussitôt.
    await act(async () => { fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } }) })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(1)
    expect(screen.queryAllByText(/ne suit pas la règle du projet/)).toHaveLength(0)
  })

  // 23-Q5 : le maximum de bcrypt, 72 OCTETS. Trente-neuf caractères qui pèsent soixante-quatorze octets : la fonction le
  // rendait en 500 et en anglais ; l'écran le dit avant l'appel, en français, et dit déjà la limite sous le champ.
  it('un mot de passe de plus de 72 octets ne part pas, même court en caractères : la limite est dite avant le clic, puis le refus', async () => {
    await saisir(`${'é'.repeat(35)}Aa1!`)
    expect(screen.getByText(REGLE_DU_MOT_DE_PASSE).textContent).toContain('72 caractères au plus')
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toEqual([])
    expect(screen.getByText(
      'Ce mot de passe ne suit pas la règle du mot de passe : il doit faire 72 caractères au plus (une lettre accentuée ou un symbole comme « € » en compte plusieurs, et celui-ci en compte 74).',
    )).toBeTruthy()
    // Soixante-douze octets tout juste : il part.
    await act(async () => { fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: `${'é'.repeat(34)}Aa1!` } }) })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(1)
    expect(screen.queryAllByText(/ne suit pas la règle du projet/)).toHaveLength(0)
  })

  it('un refus de la règle efface l’avis de la création précédente : rien ne dit « créé » à côté de lui', async () => {
    await saisir(MOT_DE_PASSE)
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    faux.lignes = [...faux.lignes, acces({ id: 'm9', user_id: 'u9', email: 'nouveau@exemple.fr', created_at: '2026-10-09T08:00:00Z' })]
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'cree' }, error: null }) })
    await laisserPasserUnTour()
    expect(screen.queryAllByRole('status').map((e) => e.textContent ?? '').filter((t) => t.includes('est créé'))).toHaveLength(1)
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'autre@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'motdepassesimple' } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(1)
    expect(screen.getByText('Ce mot de passe ne suit pas la règle du mot de passe : il doit contenir une majuscule, un chiffre et un symbole.')).toBeTruthy()
    expect(screen.queryAllByRole('status').map((e) => e.textContent ?? '').filter((t) => t.includes('est créé'))).toEqual([])
  })

  it('le refus du service, traduit par la fonction (400), se dit tel quel, sans avis de création', async () => {
    const refus = refusDuMotDePasse(new AuthWeakPasswordError('Password should be at least 12 characters.', 422, ['length']))
    expect(refus).toMatch(/il est trop court\.$/)
    await saisir(MOT_DE_PASSE)
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    // La réponse réelle d'un statut non-2xx : supabase-js ne remplit pas `data`, le corps se lit sur le contexte.
    const reponse = new Response(JSON.stringify({ error: refus }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    await act(async () => { faux.resoudre?.({ data: null, error: new FunctionsHttpError(reponse) }) })
    expect(await screen.findByText(refus as string)).toBeTruthy()
    expect(screen.queryAllByText(/Un compte existe déjà/)).toHaveLength(0)
    expect(screen.queryAllByRole('status').map((e) => e.textContent ?? '').filter((t) => t.includes('est créé'))).toEqual([])
  })
})

// LA PHRASE DE LA COLLECTE PAR E-MAIL (S229-Q5, ligne 22.9) : les cinq raisons d'une pièce jointe écartée et où le cabinet
// les voit — et, une fois la lecture du client en base, ce que la base en ouvre au client. L'onglet dit ce que la base ouvre
// à la SESSION du client : la phrase est celle du module à l'état du drapeau (lib/piecesJointesEcarteesClient.ts, où ses deux
// états se jouent).
describe('AccesTab — la phrase de la collecte par e-mail', () => {
  it('dit ce qui arrive, ce qui n’est pas déposé et où — la phrase du module, à l’état du drapeau', () => {
    monter()
    const carte = screen.getByRole('heading', { name: 'Collecte automatique par e-mail' }).parentElement
    // Les blancs ordinaires seulement : une espace insécable tient « 20 Mo » ensemble.
    expect((carte?.textContent ?? '').replace(/[ \t\r\n]+/g, ' ')).toContain(CE_QUE_DIT_LA_COLLECTE)
    expect(CE_QUE_DIT_LA_COLLECTE).toMatch(/arrivée vide, dont le dépôt a échoué, ou qui a la forme d’un bordereau de télétransmission/)
  })
})

// LE RATTACHEMENT D'UN COMPTE QUE CE CABINET NE CONNAÎT PAS, OU PLUS (23-Q2, décision du cabinet du 18/10/2026 : « rattacher
// après une confirmation qui nomme l'adresse et ce qu'elle ouvre »). La fonction refuse le premier appel en 409 et ne dit
// qu'une chose de plus, par un marqueur : qu'une confirmation est possible. L'onglet ouvre alors une fenêtre de la page —
// jamais `window.confirm` — qui nomme l'adresse TELLE QU'ELLE PARTIRA ; « Annuler » n'envoie rien ; confirmé, le second
// appel porte la confirmation, sous le verrou de la création, relâché après la relecture.
describe('AccesTab — rattacher un compte que ce cabinet ne connaît pas, ou plus (23-Q2)', () => {
  const REFUS = "Un compte existe déjà avec cet e-mail, mais il n'est rattaché à aucun dossier ou membre de ce cabinet : rien n'y a été changé, et il ne reçoit d'accès d'ici qu'après votre confirmation."
  const PARTICULIER = "Ce compte ne peut pas recevoir d'accès client : il sert déjà à l'équipe d'un cabinet ou à l'administration de l'application, et rien n'y a été changé. Demandez à cette personne d'utiliser une autre adresse e-mail."

  // La réponse réelle d'un statut non-2xx : supabase-js ne remplit pas `data`, le corps se lit sur le contexte.
  const refusHttp = (corps: unknown, statut = 409) => ({
    data: null,
    error: new FunctionsHttpError(new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } })),
  })
  const fenetre = () => screen.queryByRole('alertdialog')
  const dansLaFenetre = (nom: string) => {
    const f = fenetre()
    if (!f) throw new Error('la fenêtre de confirmation n’est pas ouverte')
    return within(f).getByRole<HTMLButtonElement>('button', { name: nom })
  }
  const avisDeCreation = () => screen.queryAllByRole('status').map((e) => e.textContent ?? '').filter((t) => t.includes('est créé'))
  const formulaire = () => {
    const f = screen.getByLabelText('Email du client').closest('form')
    if (!f) throw new Error('formulaire introuvable')
    return f
  }
  const corpsDeLAppel = (rang: number) => (faux.appels[rang] as { options: { body: unknown } }).options.body

  async function soumettre(adresse: string, ouverts?: readonly ModuleOptionnel[]) {
    monter(ouverts)
    await screen.findByText('client@exemple.fr')
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: adresse } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
  }

  // Le premier appel, refusé avec le marqueur : la fenêtre s'ouvre (cherchée hors de l'`act`, elle paraît après lecture du corps).
  async function ouvrirLaConfirmation(adresse = 'ancien@exemple.fr', ouverts?: readonly ModuleOptionnel[]) {
    await soumettre(adresse, ouverts)
    await act(async () => { faux.resoudre?.(refusHttp({ error: REFUS, rattachementAConfirmer: true })) })
    return screen.findByRole('alertdialog')
  }

  it('le refus qui porte le marqueur ouvre une fenêtre de la page, jamais window.confirm, qui nomme l’adresse telle qu’elle part, le dossier, ce que l’accès ouvre et que le mot de passe ne sert pas', async () => {
    const confirmer = vi.fn(() => true)
    window.confirm = confirmer
    const dialogue = await ouvrirLaConfirmation('Ancien.Client@exemple.fr')
    expect(confirmer).not.toHaveBeenCalled()
    const texte = dialogue.textContent ?? ''
    expect(texte).toContain("L'adresse Ancien.Client@exemple.fr a déjà un compte, que ce cabinet ne connaît pas, ou plus")
    expect(texte).toContain('le dossier « Cabinet Martin »')
    expect(texte).toContain(CE_QUE_DONNE_UN_ACCES)
    expect(texte).toContain('sans les cases « Ventes », « Banque » et « Caisse »')
    expect(texte).toContain('Le mot de passe initial que vous avez saisi ne sert pas : ce compte garde le sien')
    // L'adresse porte `.courriel` : elle ne se coupe pas au milieu d'un mot.
    expect(within(dialogue).getByText('Ancien.Client@exemple.fr').className).toBe('courriel')
    // Rien d'autre n'est parti, rien ne se dit « créé », et le refus ne s'affiche pas en erreur : la fenêtre le dit.
    expect(faux.appels).toHaveLength(1)
    expect(corpsDeLAppel(0)).toEqual({ dossierId: 'd1', email: 'Ancien.Client@exemple.fr', password: MOT_DE_PASSE })
    expect(avisDeCreation()).toEqual([])
    expect(screen.queryByText(REFUS)).toBeNull()
    // Le formulaire attend la réponse de la fenêtre.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Créer l'accès/ }).disabled).toBe(true)
  })

  it('« Annuler » n’envoie rien : la fenêtre se ferme, aucun second appel, rien ne dit « créé », et le formulaire garde sa saisie', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Annuler').click() })
    expect(fenetre()).toBeNull()
    expect(faux.appels).toHaveLength(1)
    expect(avisDeCreation()).toEqual([])
    expect(screen.getByLabelText<HTMLInputElement>('Email du client').value).toBe('ancien@exemple.fr')
    expect(screen.getByLabelText<HTMLInputElement>('Mot de passe initial').value).toBe(MOT_DE_PASSE)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Créer l'accès/ }).disabled).toBe(false)
  })

  it('au socle seul, la fenêtre du rattachement ne promet ni « Banque » ni la simulation : la phrase du formulaire, modules fermés', async () => {
    const dialogue = await ouvrirLaConfirmation('ancien@exemple.fr', [])
    const phrase = typo(ceQueDonneUnAccesSousLesModules(COUVERTURE_EXPORTEE, false, false))
    const paragraphe = within(dialogue).getByText(/^Avec son accès/)
    expect(paragraphe.textContent).toBe(ceQueDonneUnAccesSousLesModules(COUVERTURE_EXPORTEE, false, false))
    expect(paragraphe.textContent).not.toMatch(/simulation/)
    expect(phrase).not.toMatch(/simulation/)
    // La liste des cases manquantes, elle, reste la sienne (une case se coche ensuite si son module s'ouvre).
    expect(dialogue.textContent).toContain('sans les cases')
    expect(within(dialogue).queryByText(/avec la case « Banque », il voit aussi sa banque/)).toBeNull()
  })

  it('« Rattacher ce compte » envoie le second appel — l’adresse et le mot de passe du premier, la confirmation à true — ; l’avis dit le compte existant, et la liste relue le montre', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    expect(faux.appels).toHaveLength(2)
    expect(faux.appels[1]).toEqual({
      nom: 'create-client-access',
      options: { body: { dossierId: 'd1', email: 'ancien@exemple.fr', password: MOT_DE_PASSE, rattachementConfirme: true } },
    })
    faux.lignes = [...faux.lignes, acces({ id: 'm9', user_id: 'u9', email: 'ancien@exemple.fr', created_at: '2026-10-09T08:00:00Z' })]
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'existant' }, error: null }) })
    await laisserPasserUnTour()
    expect(fenetre()).toBeNull()
    const [texte, ...autres] = avisDeCreation()
    expect(autres).toEqual([])
    expect(texte).toContain("L'accès de ancien@exemple.fr est créé.")
    expect(texte).toContain("celui saisi ici n'a pas été posé — ne le lui communiquez pas")
    expect(screen.getByText('ancien@exemple.fr').closest('tr')).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>('Email du client').value).toBe('')
  })

  it('l’adresse que la fenêtre nomme est celle qui part, avec le mot de passe du premier appel : les champs changés derrière elle n’y changent rien', async () => {
    const dialogue = await ouvrirLaConfirmation()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'autre@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: 'court' } })
    })
    expect(dialogue.textContent).toContain('ancien@exemple.fr')
    expect(dialogue.textContent).not.toContain('autre@exemple.fr')
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    expect(corpsDeLAppel(1)).toEqual({ dossierId: 'd1', email: 'ancien@exemple.fr', password: MOT_DE_PASSE, rattachementConfirme: true })
  })

  it('deux clics sur « Rattacher ce compte » dans le même act n’envoient qu’un appel, trois non plus : le verrou est posé avant le `try`', async () => {
    await ouvrirLaConfirmation()
    const rattacher = dansLaFenetre('Rattacher ce compte')
    await act(async () => { rattacher.click(); rattacher.click(); rattacher.click() })
    expect(faux.appels).toHaveLength(2)
  })

  it('pendant le second appel, la fenêtre reste ouverte et ses deux boutons attendent', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    expect(fenetre()).not.toBeNull()
    expect(dansLaFenetre('Annuler').disabled).toBe(true)
    expect(dansLaFenetre('Enregistrement…').disabled).toBe(true)
  })

  it('le verrou ne se relâche qu’après la relecture : soumis pendant elle, le formulaire n’envoie rien', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    const liberer = retenir()
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'existant' }, error: null }) })
    await laisserPasserUnTour()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'nouveau@exemple.fr' } })
      fireEvent.change(screen.getByLabelText('Mot de passe initial'), { target: { value: MOT_DE_PASSE } })
    })
    // `submit` passe outre le bouton grisé : c'est le verrou seul qui retient l'envoi.
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toHaveLength(2)
    await liberer()
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toHaveLength(3)
    expect(corpsDeLAppel(2)).toEqual({ dossierId: 'd1', email: 'nouveau@exemple.fr', password: MOT_DE_PASSE })
  })

  it('un refus sans marqueur n’ouvre rien : il se dit sous le formulaire, comme avant', async () => {
    await soumettre('ancien@exemple.fr')
    await act(async () => { faux.resoudre?.(refusHttp({ error: REFUS })) })
    expect(await screen.findByText(REFUS)).toBeTruthy()
    expect(fenetre()).toBeNull()
    expect(faux.appels).toHaveLength(1)
  })

  // Relecture adverse du 12/12/2026 : depuis ce jour, un compte de l'équipe d'un cabinet se refuse dès le PREMIER appel, sans
  // marqueur, même connu du cabinet. Le refus se dit tel quel, sans fenêtre, sans avis de création, et rien du mot de passe.
  it('un compte de l’équipe refusé au premier appel : le refus se dit, sans fenêtre ni avis, et le mot de passe ne s’affiche nulle part', async () => {
    await soumettre('collegue@exemple.fr')
    await act(async () => { faux.resoudre?.(refusHttp({ error: PARTICULIER })) })
    expect(await screen.findByText(PARTICULIER)).toBeTruthy()
    expect(fenetre()).toBeNull()
    expect(avisDeCreation()).toEqual([])
    expect(faux.appels).toHaveLength(1)
    expect(document.body.textContent).not.toContain(MOT_DE_PASSE)
    expect(screen.getByLabelText<HTMLInputElement>('Mot de passe initial').type).toBe('password')
    expect(faux.appelsLien).toEqual([])
  })

  it('un marqueur qui n’est pas le booléen true n’ouvre rien', async () => {
    await soumettre('ancien@exemple.fr')
    await act(async () => { faux.resoudre?.(refusHttp({ error: REFUS, rattachementAConfirmer: 'true' })) })
    expect(await screen.findByText(REFUS)).toBeTruthy()
    expect(fenetre()).toBeNull()
  })

  it('le refus du second appel se dit sous le formulaire, la fenêtre fermée, sans avis — et sans boucle, même s’il portait le marqueur', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    await act(async () => { faux.resoudre?.(refusHttp({ error: PARTICULIER, rattachementAConfirmer: true })) })
    expect(await screen.findByText(PARTICULIER)).toBeTruthy()
    expect(fenetre()).toBeNull()
    expect(faux.appels).toHaveLength(2)
    expect(avisDeCreation()).toEqual([])
    // Le verrou s'est relâché : le formulaire, resté rempli, repart — sans confirmation.
    expect(screen.getByLabelText<HTMLInputElement>('Email du client').value).toBe('ancien@exemple.fr')
    await act(async () => { screen.getByRole('button', { name: /Créer l'accès/ }).click() })
    expect(faux.appels).toHaveLength(3)
    expect(corpsDeLAppel(2)).toEqual({ dossierId: 'd1', email: 'ancien@exemple.fr', password: MOT_DE_PASSE })
  })

  // ACCES-Q1 (A), réponse du cabinet du 27/11/2026 : le mot de passe d'un compte rattaché sur confirmation a pu être choisi
  // ailleurs ; la fenêtre le dit, et envoie au titulaire, dans le même geste, le lien « Mot de passe oublié » (la case cochée
  // d'emblée). Le lien part après le rattachement réussi, par le même appel que la liste ; son échec ne défait rien.
  const caseDuLien = () => {
    const f = fenetre()
    if (!f) throw new Error('la fenêtre de confirmation n’est pas ouverte')
    return within(f).getByRole<HTMLInputElement>('checkbox', { name: 'Envoyer aussi à cette adresse le lien « Mot de passe oublié »' })
  }
  async function rattacherAvecSucces() {
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    faux.lignes = [...faux.lignes, acces({ id: 'm9', user_id: 'u9', email: 'ancien@exemple.fr', created_at: '2026-10-09T08:00:00Z' })]
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'existant' }, error: null }) })
    await laisserPasserUnTour()
  }

  it('la fenêtre dit que le mot de passe a pu être choisi ailleurs, et propose le lien, la case cochée d’emblée', async () => {
    const dialogue = await ouvrirLaConfirmation()
    expect(dialogue.textContent).toContain('Ce mot de passe a pu être choisi ailleurs, par un autre cabinet')
    expect(dialogue.textContent).toContain("l'ancien reste valable tant qu'il n'en a pas choisi un autre par ce lien")
    expect(caseDuLien().checked).toBe(true)
    // Rien n'est parti à l'ouverture de la fenêtre.
    expect(faux.appelsLien).toEqual([])
  })

  it('« Rattacher ce compte », la case cochée : le lien part vers l’adresse rattachée, APRÈS le rattachement, et se dit', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    // Le second appel est en vol : aucun lien avant sa réponse.
    expect(faux.appelsLien).toEqual([])
    faux.lignes = [...faux.lignes, acces({ id: 'm9', user_id: 'u9', email: 'ancien@exemple.fr', created_at: '2026-10-09T08:00:00Z' })]
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'existant' }, error: null }) })
    await laisserPasserUnTour()
    expect(faux.appelsLien).toEqual([{ adresse: 'ancien@exemple.fr', options: { redirectTo: 'https://compta.jdarnis.fr/' } }])
    expect(await screen.findByText('Un lien de réinitialisation est parti vers ancien@exemple.fr. Il ne sert qu\'une fois.')).toBeTruthy()
    expect(avisDeCreation()[0]).toContain("L'accès de ancien@exemple.fr est créé.")
  })

  it('la case décochée : le rattachement seul, aucun lien', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { fireEvent.click(caseDuLien()) })
    expect(caseDuLien().checked).toBe(false)
    await rattacherAvecSucces()
    expect(avisDeCreation()[0]).toContain("L'accès de ancien@exemple.fr est créé.")
    expect(faux.appelsLien).toEqual([])
  })

  it('le lien refusé par le service : le rattachement tient, l’échec se dit, avec le geste qui reste', async () => {
    faux.erreurLien = { name: 'AuthApiError', message: 'For security purposes, you can only request this after 42 seconds.', status: 429, code: 'over_email_send_rate_limit' }
    await ouvrirLaConfirmation()
    await rattacherAvecSucces()
    expect(faux.appelsLien).toHaveLength(1)
    expect(avisDeCreation()[0]).toContain("L'accès de ancien@exemple.fr est créé.")
    const alerte = (await screen.findAllByRole('alert')).map((e) => e.textContent ?? '').find((t) => t.includes('bien rattaché'))
    expect(alerte).toContain(typo("Le compte est bien rattaché au dossier, mais le lien n'est pas parti : Trop de demandes rapprochées"))
    expect(alerte).toContain(typo('« Envoyer un lien de réinitialisation »'))
    expect(screen.getByText('ancien@exemple.fr').closest('tr')).toBeTruthy()
  })

  it('le rattachement refusé : aucun lien ne part', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    await act(async () => { faux.resoudre?.(refusHttp({ error: PARTICULIER })) })
    expect(await screen.findByText(PARTICULIER)).toBeTruthy()
    expect(faux.appelsLien).toEqual([])
  })

  it('une nouvelle soumission ferme la confirmation restée ouverte, et ne porte aucune confirmation', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { fireEvent.change(screen.getByLabelText('Email du client'), { target: { value: 'autre@exemple.fr' } }) })
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(fenetre()).toBeNull()
    expect(faux.appels).toHaveLength(2)
    expect(corpsDeLAppel(1)).toEqual({ dossierId: 'd1', email: 'autre@exemple.fr', password: MOT_DE_PASSE })
  })

  it('un compte disparu entre les deux appels se crée : l’avis suit la réponse, et le mot de passe saisi se communique', async () => {
    await ouvrirLaConfirmation()
    await act(async () => { dansLaFenetre('Rattacher ce compte').click() })
    await act(async () => { faux.resoudre?.({ data: { ok: true, compte: 'cree' }, error: null }) })
    await laisserPasserUnTour()
    expect(avisDeCreation()).toEqual([typo("L'accès de ancien@exemple.fr est créé : communiquez-lui le mot de passe initial que vous avez saisi.")])
  })
})

// LA CASE « VENTES » SUIT LA SOURCE DES VENTES DU DOSSIER (chantier EC-Q3, étape VF8d) : l'onglet lit le réglage du dossier
// avec la liste, et rien ne s'offre avant son retour. Basculé, les deux cases comme hier ; non basculé, « Ventes » décochée
// est grisée et la phrase dit pourquoi, cochée elle se décoche ; illisible, « Ventes » ne se change dans aucun état. « Banque »
// ne regarde pas le réglage. Rien de tout cela ne change ce que la base accepte : l'écran refuse avant le clic.
describe('AccesTab — la case « Ventes » suit la source des ventes du dossier (étape VF8d)', () => {
  beforeEach(() => {
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr', droit_ventes: true }),
      acces({ id: 'm2', user_id: 'u2', email: 'secretariat@exemple.fr', created_at: '2026-10-02T08:00:00Z' }),
    ]
  })

  const phraseAffichee = () => document.getElementById('ce-que-disent-les-cases')?.textContent ?? null

  it('basculé : les six cases s’offrent, et la phrase dit ce que comptent les factures du client', async () => {
    monter()
    await screen.findByText('client@exemple.fr')
    for (const c of screen.getAllByRole<HTMLInputElement>('checkbox')) expect(c.disabled, c.getAttribute('aria-label') ?? '').toBe(false)
    expect(phraseAffichee()).toBe(typo(ceQueDisentLesCasesDuDossier({ etat: 'bascule' })))
    expect(phraseAffichee()).toContain(typo(CE_QUE_COMPTENT_SES_FACTURES))
    await act(async () => { caseDe('Ventes', 'secretariat@exemple.fr').click() })
    expect(faux.appelsRpc.map((a) => a.args)).toEqual([{ p_membership_id: 'm2', p_ventes: true, p_banque: null, p_caisse: null }])
    expect(caseDe('Ventes', 'secretariat@exemple.fr').checked).toBe(true)
  })

  it('non basculé : « Ventes » décochée est grisée et désigne sa raison ; rien ne part au clic', async () => {
    reglageFaux.reglage = { etat: 'non_bascule' }
    monter()
    await screen.findByText('client@exemple.fr')
    const grisee = caseDe('Ventes', 'secretariat@exemple.fr')
    expect(grisee.disabled).toBe(true)
    expect(grisee.getAttribute('aria-describedby')).toBe('ce-que-disent-les-cases')
    expect(grisee.title).toBe(raisonDuDossierNonBascule(BASCULE_OFFERTE))
    expect(phraseAffichee()).toBe(typo(ceQueDisentLesCasesDuDossier({ etat: 'non_bascule' })))
    expect(phraseAffichee()).toContain(typo(raisonDuDossierNonBascule(BASCULE_OFFERTE)))
    await act(async () => { grisee.click() })
    expect(faux.appelsRpc).toEqual([])
    expect(grisee.checked).toBe(false)
    // « Banque » ne regarde pas le réglage.
    expect(caseDe('Banque', 'secretariat@exemple.fr').disabled).toBe(false)
    expect(caseDe('Banque').disabled).toBe(false)
  })

  it('non basculé : « Ventes » cochée se décoche, et seulement elle part', async () => {
    reglageFaux.reglage = { etat: 'non_bascule' }
    monter()
    await screen.findByText('client@exemple.fr')
    const cochee = caseDe('Ventes')
    expect(cochee.checked).toBe(true)
    expect(cochee.disabled).toBe(false)
    expect(cochee.getAttribute('aria-describedby')).toBeNull()
    await act(async () => { cochee.click() })
    expect(faux.appelsRpc.map((a) => a.args)).toEqual([{ p_membership_id: 'm1', p_ventes: false, p_banque: null, p_caisse: null }])
    // Décochée, elle ne se recoche plus : la relecture l'a rendue grisée.
    expect(caseDe('Ventes').checked).toBe(false)
    expect(caseDe('Ventes').disabled).toBe(true)
  })

  it('illisible : « Ventes » ne se change dans aucun état, la phrase dit pourquoi avec le motif ; « Banque », si', async () => {
    reglageFaux.reglage = { etat: 'illisible', motif: 'lecture refusée' }
    monter()
    await screen.findByText('client@exemple.fr')
    for (const personne of ['client@exemple.fr', 'secretariat@exemple.fr']) {
      const ventes = caseDe('Ventes', personne)
      expect(ventes.disabled, personne).toBe(true)
      expect(ventes.title).toBe(raisonDuReglageIllisible('lecture refusée'))
      await act(async () => { ventes.click() })
      expect(caseDe('Banque', personne).disabled, personne).toBe(false)
    }
    expect(faux.appelsRpc).toEqual([])
    expect(caseDe('Ventes').checked).toBe(true)
    expect(phraseAffichee()).toContain('ne se lit pas (lecture refusée)')
    await act(async () => { caseDe('Banque').click() })
    expect(faux.appelsRpc.map((a) => a.args)).toEqual([{ p_membership_id: 'm1', p_ventes: null, p_banque: true, p_caisse: null }])
  })

  it('aucune case ni phrase des cases tant que le réglage n’est pas revenu, même la liste lue', async () => {
    let ouvrir = () => {}
    reglageFaux.porte = new Promise<void>((resolve) => { ouvrir = resolve })
    monter()
    await laisserPasserUnTour()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(phraseAffichee()).toBeNull()
    await act(async () => { ouvrir() })
    expect(await screen.findAllByRole('checkbox')).toHaveLength(6)
    expect(phraseAffichee()).toBe(typo(ceQueDisentLesCasesDuDossier({ etat: 'bascule' })))
  })

  it('un réglage rendu pour un autre dossier ne juge pas celui-ci : aucune case, les droits se lisent', async () => {
    reglageFaux.dossierLu = 'd2'
    monter()
    expect(await screen.findByText('client@exemple.fr')).toBeTruthy()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    const ligne = screen.getByText('client@exemple.fr').closest('tr')!
    expect(within(ligne).getAllByText(/^(Oui|Non)$/).map((e) => e.textContent)).toEqual(['Oui', 'Non', 'Non'])
    expect(phraseAffichee()).toBeNull()
  })

  it('le réglage se relit avec la liste : changé entre deux lectures, la case suit la relecture', async () => {
    reglageFaux.reglage = { etat: 'non_bascule' }
    monter()
    await screen.findByText('client@exemple.fr')
    expect(caseDe('Ventes', 'secretariat@exemple.fr').disabled).toBe(true)
    reglageFaux.reglage = { etat: 'bascule' }
    // Un retrait relit la liste — et le réglage avec elle.
    await act(async () => { within(screen.getByText('client@exemple.fr').closest('tr')!).getByRole('button', { name: /^Retirer$/ }).click() })
    await laisserPasserUnTour()
    expect(reglageFaux.lectures).toBe(2)
    expect(caseDe('Ventes', 'secretariat@exemple.fr').disabled).toBe(false)
  })
})

// LE RESSERREMENT (chantier EC-Q3, étape VF8f) : la base refuse « Ventes » qui ARRIVE sur un accès d'un dossier qui n'a pas
// basculé (`garder_droit_ventes`). L'écran ne l'offre pas sur un tel dossier ; mais le réglage baissé dans un autre onglet
// après la lecture laisse la case libre ici. La base refuse alors (23514, ses mots, que le module redit à la lettre :
// `REFUS_VENTES_DOSSIER_NON_BASCULE`), l'écran dit son refus avec la personne et le droit, et la relecture rend la case
// grisée. La réponse de la base est imposée : le faux client ne rejoue pas la garde, que son essai éprouve en base
// (supabase/essais/droitsAcces.sql, contrôles 70 à 83).
describe('AccesTab — la base refuse « Ventes » sur un dossier qui n’a pas basculé (étape VF8f)', () => {
  beforeEach(() => {
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@example.test', droit_ventes: true }),
      acces({ id: 'm2', user_id: 'u2', email: 'secretariat@example.test', created_at: '2026-10-02T08:00:00Z' }),
    ]
  })

  it('le réglage baissé ailleurs après la lecture : le refus de la base se dit à ses mots, et la case relue est grisée', async () => {
    monter()
    await screen.findByText('secretariat@example.test')
    const libre = caseDe('Ventes', 'secretariat@example.test')
    expect(libre.disabled).toBe(false)
    // Un autre onglet baisse le réglage : la base le porte, l'écran ne l'a pas relu.
    reglageFaux.reglage = { etat: 'non_bascule' }
    faux.reponseRpc = {
      data: null, error: { message: REFUS_VENTES_DOSSIER_NON_BASCULE.message, code: REFUS_VENTES_DOSSIER_NON_BASCULE.code },
    }
    await act(async () => { libre.click() })
    expect(faux.appelsRpc.map((a) => a.args)).toEqual([{ p_membership_id: 'm2', p_ventes: true, p_banque: null, p_caisse: null }])
    expect(screen.getByRole('alert').textContent)
      .toBe(typo(messageDuRefus('ventes', 'secretariat@example.test', REFUS_VENTES_DOSSIER_NON_BASCULE.message)))
    // La relecture : le réglage avec la liste. La case reste décochée, grisée, et dit pourquoi.
    expect(reglageFaux.lectures).toBe(2)
    const relue = caseDe('Ventes', 'secretariat@example.test')
    expect(relue.checked).toBe(false)
    expect(relue.disabled).toBe(true)
    expect(relue.title).toBe(raisonDuDossierNonBascule(BASCULE_OFFERTE))
    // L'accès qui portait déjà « Ventes » se décoche encore : la base ne juge que ce qui arrive.
    faux.reponseRpc = null
    expect(caseDe('Ventes', 'client@example.test').disabled).toBe(false)
    await act(async () => { caseDe('Ventes', 'client@example.test').click() })
    expect(faux.appelsRpc.map((a) => a.args).at(-1)).toEqual({ p_membership_id: 'm1', p_ventes: false, p_banque: null, p_caisse: null })
    expect(caseDe('Ventes', 'client@example.test').checked).toBe(false)
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
  })
})

describe('la double authentification des accès (C7, second temps ; SEC-Q2)', () => {
  it('passe au composant les cases de chaque accès, une fois la liste lue en entier ; aucune avant son retour', async () => {
    deuxFacteurs.props.length = 0
    faux.lignes = [
      acces({ id: 'm1', user_id: 'u1', email: 'client@exemple.fr', droit_banque: true }),
      acces({ id: 'm2', user_id: 'u2', email: 'autre@exemple.fr', droit_caisse: true }),
    ]
    const ouvrir = retenir()
    monter()
    expect(deuxFacteurs.props.length).toBeGreaterThan(0)
    expect(deuxFacteurs.props.every((p) => p.cases === undefined)).toBe(true)
    await ouvrir()
    await screen.findByText('client@exemple.fr')
    const dernier = deuxFacteurs.props[deuxFacteurs.props.length - 1]
    expect(dernier.perimetre).toEqual({ genre: 'acces', dossierId: 'd1' })
    expect(dernier.cases).toMatchObject({ u1: { banque: true, ventes: false, caisse: false }, u2: { banque: false, caisse: true } })
  })

  it('une liste lue en partie ne passe aucune case', async () => {
    deuxFacteurs.props.length = 0
    faux.compteAnnonce = 5
    monter()
    await screen.findByText('client@exemple.fr')
    expect(deuxFacteurs.props[deuxFacteurs.props.length - 1].cases).toBeUndefined()
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : UNE RÉPONSE PERDUE (« Load failed » au téléphone, « Failed to fetch » ailleurs). La base a pu
// écrire sans que la réponse revienne : l'écran ne dit pas « n’a pas été enregistré » d'un geste peut-être fait, et se relit avant
// de relâcher son verrou — sinon il montre l'accès d'avant, et le geste refait part sur une liste fausse.
describe('AccesTab — une réponse perdue dite « peut-être faite », la liste relue', () => {
  it('une case : le droit est « peut-être enregistré », jamais « n’a pas été enregistré », et la liste se relit', async () => {
    faux.reponseRpc = { data: null, error: { message: 'TypeError: Load failed', details: '', hint: '', code: '' } }
    monter()
    await screen.findByText('client@exemple.fr')
    await act(async () => { caseDe('Banque').click() })
    const alerte = screen.getByRole('alert').textContent ?? ''
    expect(alerte).toContain('est peut-être enregistré')
    expect(alerte).not.toContain('n’a pas été enregistré')
    expect(alerte).not.toMatch(/Load failed/)
    expect(faux.lectures).toBe(2)
  })

  it('un retrait : l’accès est « peut-être retiré », et la liste se relit avant que « Retirer » revienne', async () => {
    faux.erreurSuppression = { message: 'TypeError: Failed to fetch' }
    monter()
    await cliquerRetirer()
    const alerte = screen.getByRole('alert').textContent ?? ''
    expect(alerte).toContain('l’accès de client@exemple.fr est peut-être retiré')
    expect(alerte).not.toMatch(/Failed to fetch/)
    expect(faux.lectures).toBe(2)
  })

  it('une création sans réponse de la fonction : la liste se relit, et l’accès créé quand même s’y voit', async () => {
    const bouton = await monterFormulaireRempli()
    await screen.findByText('client@exemple.fr')
    await act(async () => { bouton.click() })
    expect(faux.lectures).toBe(1)
    // La fonction a créé l'accès, mais sa réponse s'est perdue.
    faux.lignes.push(acces({ id: 'm9', user_id: 'u9', email: 'nouveau@exemple.fr', created_at: '2026-10-05T08:00:00Z' }))
    await act(async () => { faux.resoudre?.({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) }) })
    expect(faux.lectures).toBe(2)
    expect(screen.getByText('nouveau@exemple.fr')).toBeTruthy()
    expect(screen.getByText(/l’opération a peut-être abouti/)).toBeTruthy()
  })
})
