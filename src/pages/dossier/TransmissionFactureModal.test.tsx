import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TransmissionFactureModal from './TransmissionFactureModal'
import { facture as factureCii, ligne } from '../../test/facturesCii'
import type { FactureEmise, StatutTva, TransmissionFacture } from '../../lib/types'
import { ACCES_EN_COURS, type AccesDuDossier } from '../../lib/auteursVentes'
import { DETAIL_DE_LA_TRANSMISSION_AU_CLIENT } from '../../lib/transmissionsFactures'
import { motsDuCabinet, pourLEspace } from '../../lib/espaceVentes'
import { REFUS_DE_LA_GARDE_DES_TRANSMISSIONS } from '../../lib/refusDeLaReservation'

// LA FENÊTRE QUI TRANSMET UNE FACTURE VALIDÉE (ligne 28.5, étape c4), par la plateforme du client ou par Super PDP.
// Le doublon, ici, sort de l'application : une facture transmise deux fois à une plateforme agréée ne se reprend pas.
// Ce que ces cas gardent : un seul envoi pour plusieurs clics, et le verrou tenu jusqu'après la relecture ; la
// confirmation qui nomme ce qui part ; rien de proposé tant qu'on ne sait pas si la facture est déjà partie, ni quand
// le jugement des fonctions la refuse ; le suivi d'une transmission active. Les factures sont FICTIVES
// (src/test/facturesCii.ts).
const faux = vi.hoisted(() => ({
  lignes: [] as unknown[],
  origine: null as unknown,
  transmissions: [] as unknown[],
  refusTransmissions: null as string | null,
  lecturesTransmissions: 0,
  // La relecture des transmissions qui suit une action peut rester EN ATTENTE : la fenêtre que le verrou doit couvrir.
  suspendreRelecture: false,
  libererRelecture: null as null | (() => void),
  // La relecture qui suit une action LÈVE (le constructeur rejette : la connexion coupée sous `lireTout`).
  leverRelecture: false,
  evenements: [] as unknown[],
  connexion: null as unknown,
  lecturesConnexion: 0,
  // Pour un avoir : les rejets de la facture qu'il corrige, ses refus chez Super PDP (210, 213), et ceux lus sur la
  // plateforme du client (210, 213, étape d7).
  rejetsOrigine: 0,
  refusOrigine: 0,
  refusLusOrigine: 0,
  // Les statuts lus sur la plateforme du client (étape d7), filtrés comme la base ; une lecture qui s'arrête avant le
  // compte annoncé est incomplète.
  statuts: [] as Record<string, unknown>[],
  statutsMuetsApres: null as number | null,
  filtresStatuts: [] as string[],
  // Ces deux comptes peuvent rester EN ATTENTE : tant qu'on ne sait pas si l'avoir est interne, rien n'est proposé.
  retenirOrigine: false,
  libererOrigine: [] as (() => void)[],
  superpdp: false,
  appels: [] as { nom: string; body: Record<string, unknown> }[],
  // La promesse d'une action reste en attente jusqu'à ce que le cas la résolve.
  resoudre: null as null | ((v: unknown) => void),
}))

// `ACOMPTES_PREVUS` forcé BAISSÉ : ces cas éprouvent l'écran d'avant l'acompte d'un devis, qui reste éprouvé tant que son
// code existe ; leur faux client ne sert pas les lectures de l'acompte. Le drapeau levé : TransmissionFactureModalAcompte.test.tsx.
vi.mock('../../lib/devis', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/devis')>()),
  ACOMPTES_PREVUS: false,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  const compteDeLOrigine = (reponse: unknown) => (faux.retenirOrigine
    ? new Promise((resolve) => { faux.libererOrigine.push(() => resolve(reponse)) })
    : Promise.resolve(reponse))
  const requete = (reponse: () => unknown, fin: string) => {
    const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => q }
    q[fin] = () => Promise.resolve(reponse())
    return q
  }
  return {
    supabase: {
      from: (table: string) => {
        if (table === 'facture_lignes') {
          const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => Promise.resolve({ data: faux.lignes, error: null }) }
          return q
        }
        if (table === 'factures_emises') return requete(() => ({ data: faux.origine, error: null }), 'maybeSingle')
        if (table === 'statuts_factures_recus') {
          let compte = false
          let plage: [number, number] = [0, Number.MAX_SAFE_INTEGER]
          const predicats: ((l: Record<string, unknown>) => boolean)[] = []
          const q: Record<string, unknown> = {
            select: (_: string, options?: { head?: boolean }) => { compte = options?.head === true; return q },
            eq: (colonne: string, valeur: unknown) => { faux.filtresStatuts.push(`${colonne}=${String(valeur)}`); predicats.push(predicatEq(colonne, valeur)); return q },
            order: () => q,
            // Le compte des refus lus de la facture qu'un avoir corrige.
            in: (colonne: string, valeurs: unknown[]) => {
              faux.filtresStatuts.push(`${colonne} in ${valeurs.join(',')}`)
              return compteDeLOrigine({ data: null, error: null, count: faux.refusLusOrigine })
            },
            range: (debut: number, fin: number) => {
              plage = [debut, fin]
              if (compte) throw new Error('compte des statuts avec range')
              const toutes = filtrer(faux.statuts, predicats)
              const borne = Math.min(plage[1] + 1, faux.statutsMuetsApres ?? Infinity)
              return Promise.resolve({ data: toutes.slice(plage[0], borne), error: null, count: toutes.length })
            },
          }
          return q
        }
        if (table === 'facture_superpdp_events') {
          const q: Record<string, unknown> = {
            select: () => q, eq: () => q,
            order: () => Promise.resolve({ data: faux.evenements, error: null }),
            // Le compte des refus de la facture qu'un avoir corrige.
            in: () => compteDeLOrigine({ data: null, error: null, count: faux.refusOrigine }),
          }
          return q
        }
        if (table === 'transmissions_factures') {
          let compte = false
          // Les colonnes demandées, et elles seules, comme PostgREST : une colonne oubliée dans le `select` manque à l'écran.
          let colonnes: string[] | null = null
          const q: Record<string, unknown> = {
            select: (liste: string, options?: { head?: boolean }) => {
              compte = options?.head === true
              colonnes = liste === '*' ? null : liste.split(',').map((x) => x.trim())
              return q
            },
            eq: () => q, order: () => q,
            // Le compte des rejets de la facture qu'un avoir corrige : une lecture sans lignes, attendue telle quelle.
            then: (suite: (r: unknown) => unknown) => {
              if (!compte) throw new Error('lecture des transmissions sans range')
              return compteDeLOrigine({ data: null, error: null, count: faux.rejetsOrigine }).then(suite)
            },
          }
          q.range = () => {
            faux.lecturesTransmissions += 1
            const reponse = faux.refusTransmissions
              ? { data: null, error: { message: faux.refusTransmissions }, count: null }
              : {
                data: (faux.transmissions as Record<string, unknown>[])
                  .map((l) => (colonnes ? Object.fromEntries(colonnes.map((k) => [k, l[k]])) : l)),
                error: null, count: faux.transmissions.length,
              }
            if (faux.lecturesTransmissions > 1 && faux.leverRelecture) return Promise.reject(new TypeError('Failed to fetch'))
            if (faux.lecturesTransmissions > 1 && faux.suspendreRelecture) {
              return new Promise((resolve) => { faux.libererRelecture = () => resolve(reponse) })
            }
            return Promise.resolve(reponse)
          }
          return q
        }
        throw new Error(`Table non attendue dans ce test : ${table}`)
      },
      rpc: (nom: string, args: Record<string, unknown>) => {
        faux.appels.push({ nom, body: args })
        return new Promise((resolve) => { faux.resoudre = resolve })
      },
      functions: {
        invoke: (nom: string, options: { body: Record<string, unknown> }) => {
          if (nom === 'plateforme-agreee' && options.body.action === 'statut') {
            faux.lecturesConnexion += 1
            return Promise.resolve({ data: { connexion: faux.connexion }, error: null })
          }
          if (nom === 'superpdp-credentials') return Promise.resolve({ data: { configured: faux.superpdp }, error: null })
          faux.appels.push({ nom, body: options.body })
          return new Promise((resolve) => { faux.resoudre = resolve })
        },
      },
    },
  }
})

const CONNEXION = {
  nom: 'Plateforme Démo', url_flux: 'https://flux.plateforme-demo.fr', url_jeton: 'https://flux.plateforme-demo.fr/jeton',
  hote: 'flux.plateforme-demo.fr', client_id: 'cabinet', organisation_id: null, portee: null, recherche_depuis: null,
  derniere_recuperation: null, cycle_vie_depuis: null, cycle_vie_lu_le: null, created_at: '2026-10-01T08:00:00+00:00',
  version: 'v1',
}

function transmission(o: Partial<TransmissionFacture> = {}): TransmissionFacture {
  return {
    id: 't1', dossier_id: 'd1', facture_id: 'f1', canal: 'plateforme', hote: 'flux.plateforme-demo.fr', flux_id: 'FLUX-1',
    sha256: 'a'.repeat(64), etat: 'depose', detail: null, cree_par: null, cree_le: '2026-10-08T08:00:00+00:00',
    maj_le: '2026-10-08T08:00:00+00:00', ...o,
  }
}

// Une facture validée que rien n'empêche de partir : celle des exemples jugés par le validateur officiel.
const FACTURE: FactureEmise = factureCii([ligne()])

function monter(o: {
  facture?: FactureEmise; lignes?: unknown[]; origine?: unknown; connexion?: unknown; superpdp?: boolean
  transmissions?: TransmissionFacture[]; refusTransmissions?: string; rejetsOrigine?: number; refusOrigine?: number
  statutTva?: StatutTva; numeroTvaAttribue?: boolean; retenirOrigine?: boolean; refusLusOrigine?: number
  statuts?: Record<string, unknown>[]; statutsMuetsApres?: number
  // Les accès du dossier que l'onglet a lus (étape P4c) ; « en cours » par défaut : rien n'est dit « par le client ».
  acces?: AccesDuDossier
} = {}) {
  faux.lignes = o.lignes ?? [ligne()]
  faux.origine = o.origine ?? null
  faux.transmissions = o.transmissions ?? []
  faux.refusTransmissions = o.refusTransmissions ?? null
  faux.lecturesTransmissions = 0
  faux.suspendreRelecture = false
  faux.libererRelecture = null
  faux.leverRelecture = false
  faux.evenements = []
  faux.connexion = o.connexion === undefined ? CONNEXION : o.connexion
  faux.lecturesConnexion = 0
  faux.rejetsOrigine = o.rejetsOrigine ?? 0
  faux.refusOrigine = o.refusOrigine ?? 0
  faux.refusLusOrigine = o.refusLusOrigine ?? 0
  faux.statuts = o.statuts ?? []
  faux.statutsMuetsApres = o.statutsMuetsApres ?? null
  faux.filtresStatuts = []
  faux.retenirOrigine = o.retenirOrigine ?? false
  faux.libererOrigine = []
  faux.superpdp = o.superpdp ?? false
  faux.appels = []
  faux.resoudre = null
  render(
    <TransmissionFactureModal espace="cabinet" acces={o.acces ?? ACCES_EN_COURS}
      dossierId="d1" facture={o.facture ?? FACTURE} statutTva={o.statutTva ?? 'redevable'} articleExoneration={null}
      numeroTvaAttribue={o.numeroTvaAttribue ?? false} onClose={() => {}} onUpdated={() => {}}
    />,
  )
}

const deposer = () => screen.findByRole('button', { name: 'Déposer sur Plateforme Démo' })

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

describe('TransmissionFactureModal — un seul envoi', () => {
  // LES TROIS CLICS DANS LE MÊME `act` : deux suffisent à voir un verrou absent, il en faut trois pour voir un verrou
  // posé dans le `try`, que le `finally` du deuxième relâcherait pendant que le premier court (CLAUDE.md).
  it('dépose une seule fois quand on clique trois fois, et la confirmation nomme ce qui part', async () => {
    monter()
    const bouton = await deposer()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels).toEqual([{ nom: 'plateforme-agreee', body: { action: 'deposer', dossierId: 'd1', factureId: 'f1', version: 'v1' } }])
    expect(confirmation).toHaveBeenCalledTimes(1)
    expect(confirmation.mock.calls[0][0]).toMatch(/^Transmettre la facture F2026-0001 à Client Fictif SAS par Plateforme Démo \?/)
    expect(confirmation.mock.calls[0][0]).toContain('seul un avoir la corrige')
  })

  it('une confirmation refusée n’envoie rien', async () => {
    monter()
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { bouton.click() })
    expect(faux.appels).toEqual([])
  })

  it('le verrou tient jusqu’après la relecture qui suit un dépôt', async () => {
    monter()
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.suspendreRelecture = true
    await act(async () => { bouton.click() })
    faux.transmissions = [transmission()]
    await act(async () => { faux.resoudre?.({ data: { transmission: transmission() }, error: null }) })
    expect(faux.lecturesTransmissions).toBe(2)
    // La relecture court : le bouton dit qu'un dépôt est en cours, et rien ne repart.
    const enCours = screen.getByRole('button', { name: 'Dépôt…' })
    expect(enCours).toHaveProperty('disabled', true)
    await act(async () => { enCours.click() })
    expect(faux.appels).toHaveLength(1)
    await act(async () => { faux.libererRelecture?.() })
    expect(screen.getByRole('status').textContent).toBe('Déposée sur Plateforme Démo.')
    expect(screen.queryByRole('button', { name: /Déposer sur/ })).toBeNull()
  })

  it('Super PDP seul : « Envoyer par Super PDP », une seule fois', async () => {
    monter({ connexion: null, superpdp: true })
    const bouton = await screen.findByRole('button', { name: 'Envoyer par Super PDP' })
    expect(screen.queryByRole('button', { name: /Déposer sur/ })).toBeNull()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels).toEqual([{ nom: 'superpdp-emit', body: { dossierId: 'd1', factureId: 'f1', action: 'envoyer' } }])
  })
})

// UN DÉPÔT PARTI SANS RÉPONSE (relecture adverse du câblage, 12/12/2026). La fonction réserve la transmission AVANT de partir chez
// la plateforme : la relecture qui suit une issue inconnue trouve la réservation, et la fenêtre dit « Issue inconnue », sans
// rien offrir. Mais une relecture qui LÈVE (la connexion encore coupée) laissait la liste d'AVANT le clic — sans transmission —,
// remplaçait la phrase de l'issue inconnue par celle de la lecture, et offrait « Déposer » de nouveau, sur une liste périmée.
describe('TransmissionFactureModal — un dépôt parti sans réponse', () => {
  it('la relecture qui suit lève : rien n’est offert, et l’issue inconnue reste dite', async () => {
    monter({ superpdp: true })
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.leverRelecture = true
    await act(async () => { bouton.click() })
    await act(async () => {
      faux.resoudre?.({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } })
    })
    expect(screen.getByText(/l’opération a peut-être abouti, il faut le vérifier avant de recommencer/)).toBeTruthy()
    expect(screen.getByText(/On ne sait donc pas si elle est déjà partie : rien n’est proposé/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    expect(document.body.textContent).not.toMatch(/Failed to|TypeError/)
  })

  it('une passerelle qui coupe (504) : la réservation relue dit l’issue inconnue, et rien ne repart', async () => {
    monter({ superpdp: true })
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click() })
    faux.transmissions = [transmission({ etat: 'envoi', flux_id: null })]
    await act(async () => { faux.resoudre?.({ data: null, error: { context: new Response('<html>délai</html>', { status: 504 }) } }) })
    expect(screen.getByText(/Le serveur n’a pas répondu à temps : l’opération a pu aboutir quand même/)).toBeTruthy()
    expect(screen.getAllByText('Issue inconnue').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })
})

describe('TransmissionFactureModal — rien n’est proposé sans savoir', () => {
  it('ce qui empêche la facture de partir se dit, et aucun envoi n’est proposé', async () => {
    monter({ facture: factureCii([ligne()], { tiers_siren: null }) })
    expect(await screen.findByText(/Le SIREN du client manque/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  // La case du numéro de TVA (décision du cabinet du 08/10/2026) : la fenêtre juge comme les fonctions, sur le dossier
  // tel que la page l'a lu.
  it('un dossier en franchise sans numéro de TVA : le refus dit où le cocher ; avec, la facture part', async () => {
    const sansTva = [ligne({ taux_tva: 0 })]
    monter({ facture: factureCii(sansTva), lignes: sansTva, statutTva: 'franchise' })
    expect(await screen.findByText(/sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    cleanup()

    monter({ facture: factureCii(sansTva), lignes: sansTva, statutTva: 'franchise', numeroTvaAttribue: true })
    expect(await deposer()).toBeTruthy()
    expect(screen.queryByText(/règle G1\.47/)).toBeNull()
  })

  it('des transmissions illisibles : on ne sait pas si elle est partie, rien n’est proposé', async () => {
    monter({ refusTransmissions: 'JWT expired', superpdp: true })
    expect(await screen.findByText(/On ne sait donc pas si elle est déjà partie/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('aucune plateforme reliée au dossier : le dire', async () => {
    monter({ connexion: null, superpdp: false })
    expect(await screen.findByText(/Aucune plateforme n’est reliée à ce dossier/)).toBeTruthy()
  })

  // « Suivre » et « Actualiser » ne se confirment pas : seul le verrou de la fenêtre les retient.
  it('« Suivre » et « Actualiser » ne partent qu’une fois pour trois clics', async () => {
    monter({ transmissions: [transmission()] })
    const suivre = await screen.findByRole('button', { name: 'Suivre' })
    await act(async () => { suivre.click(); suivre.click(); suivre.click() })
    expect(faux.appels).toHaveLength(1)
    cleanup()

    monter({ facture: { ...FACTURE, superpdp_invoice_id: 42 }, superpdp: true })
    const actualiser = await screen.findByRole('button', { name: 'Actualiser le statut Super PDP' })
    await act(async () => { actualiser.click(); actualiser.click(); actualiser.click() })
    expect(faux.appels).toHaveLength(1)
  })

  it('un dépôt refusé parce que la connexion a changé relit la connexion, et rien ne repart seul', async () => {
    monter()
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click() })
    const corps = JSON.stringify({ error: 'La connexion à la plateforme a changé entre-temps : relancez la récupération.', perimee: true })
    await act(async () => { faux.resoudre?.({ data: null, error: { context: new Response(corps, { status: 409 }) } }) })
    expect(screen.getByText(/La connexion à la plateforme a changé entre-temps/)).toBeTruthy()
    expect(faux.lecturesConnexion).toBe(2)
    expect(faux.appels).toHaveLength(1)
  })

  // La garde des transmissions refuse la réservation (25/12/2026) : la phrase de la fonction, en 409, atteint l'opérateur telle
  // quelle, sans le texte de la base ni un repli générique ; dans l'espace du client aussi, que `pourLEspaceSiTexte` ne réécrit pas.
  it('une réservation refusée par la garde (facture refusée par son acheteur) : la phrase de la fonction, telle quelle', async () => {
    const { phrase } = REFUS_DE_LA_GARDE_DES_TRANSMISSIONS[2]
    expect(pourLEspace('client', phrase)).toBe(phrase)
    monter()
    const bouton = await deposer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click() })
    await act(async () => {
      faux.resoudre?.({ data: null, error: { context: new Response(JSON.stringify({ error: phrase }), { status: 409 }) } })
    })
    expect(screen.getByText(phrase)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Le dépôt de la facture a échoué|pas pu être réservée/)
    expect(faux.appels).toHaveLength(1)
  })
})

describe('TransmissionFactureModal — une facture déjà partie', () => {
  it('une transmission active : son état, « Suivre », et pas de nouvel envoi', async () => {
    monter({ transmissions: [transmission()] })
    expect(await screen.findByText(/La plateforme l’a reçue ; son accusé dira si elle l’accepte/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Suivre' }).click() })
    expect(faux.appels).toEqual([{ nom: 'plateforme-agreee', body: { action: 'suivre', dossierId: 'd1', transmissionId: 't1' } }])
    faux.transmissions = [transmission({ etat: 'accepte' })]
    await act(async () => { faux.resoudre?.({ data: { transmission: transmission({ etat: 'accepte' }), message: null }, error: null }) })
    expect(screen.getByRole('status').textContent).toBe('Acceptée.')
    expect(screen.queryByRole('button', { name: 'Suivre' })).toBeNull()
  })

  it('un échec ne bloque pas : la facture peut repartir', async () => {
    monter({ transmissions: [transmission({ etat: 'echec', flux_id: null, detail: 'Refusée : format.' })] })
    expect(await deposer()).toBeTruthy()
    expect(screen.getByText('Refusée : format.')).toBeTruthy()
  })

  it('partie par Super PDP avant les transmissions : pas de nouvel envoi, et son statut s’actualise', async () => {
    monter({ facture: { ...FACTURE, superpdp_invoice_id: 42 }, superpdp: true })
    expect(await screen.findByText(/avant que l’application garde chaque transmission/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Actualiser le statut Super PDP' }).click() })
    expect(faux.appels).toEqual([{ nom: 'superpdp-emit', body: { dossierId: 'd1', factureId: 'f1', action: 'actualiser' } }])
  })
})

// UNE FACTURE PARTIE PAR SUPER PDP SANS EN PORTER LE NUMÉRO : l'envoi a réussi, l'écriture du numéro a échoué, et sa
// transmission l'a gardé. Elle se suit quand même — superpdp-emit retrouve le numéro par la transmission.
describe('TransmissionFactureModal — partie par Super PDP sans en porter le numéro', () => {
  it('son historique et « Actualiser » restent offerts', async () => {
    monter({ transmissions: [transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'depose', flux_id: '42' })], superpdp: true })
    const bouton = await screen.findByRole('button', { name: 'Actualiser le statut Super PDP' })
    expect(screen.getByText('Historique chez Super PDP')).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.appels).toEqual([{ nom: 'superpdp-emit', body: { dossierId: 'd1', factureId: 'f1', action: 'actualiser' } }])
  })

  it('une facture jamais partie par Super PDP n’en montre rien', async () => {
    monter({ transmissions: [transmission({ etat: 'depose' })], superpdp: true })
    await screen.findByText(/La plateforme l’a reçue/)
    expect(screen.queryByText('Historique chez Super PDP')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Actualiser le statut Super PDP' })).toBeNull()
  })
})

describe('TransmissionFactureModal — un avoir', () => {
  // Deux jours crédités : la base garde l'avoir et ses lignes négatifs.
  const credit = [ligne({ designation: 'Mission de conseil — septembre 2026', quantite: -2, prix_unitaire_ht: 85.5 })]
  const avoir = {
    facture: factureCii(credit, { type: 'avoir', numero: 'A2026-0003', facture_origine_id: 'f-origine', date_emission: '2026-10-02', date_echeance: null }),
    lignes: credit,
  }

  it('lit la facture qu’il corrige, et se dépose', async () => {
    monter({ facture: avoir.facture, lignes: avoir.lignes, origine: { numero: 'F2026-0012', date_emission: '2026-09-15' } })
    expect(screen.getByRole('heading', { name: 'Transmettre l’avoir A2026-0003' })).toBeTruthy()
    expect(await deposer()).toBeTruthy()
  })

  // Le garde symétrique : sans la facture qu'il corrige, l'avoir ne part pas — et c'est la lecture qui le dit.
  it('sans la facture qu’il corrige, il ne part pas', async () => {
    monter({ facture: avoir.facture, lignes: avoir.lignes, origine: null })
    expect(await screen.findByText(/L’avoir doit citer la facture qu’il corrige/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur/ })).toBeNull()
  })
})

// L'ABANDON D'UNE TRANSMISSION RESTÉE SANS ISSUE CONNUE (`abandonner_transmission`) : elle bloque tout nouvel envoi. Le
// bouton n'existe qu'un quart d'heure après son départ — la base refuserait plus tôt —, la confirmation dit quoi
// vérifier, et un seul abandon part pour plusieurs clics.
describe('TransmissionFactureModal — l’abandon d’une transmission sans issue connue', () => {
  const ilYA = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

  it('pas avant un quart d’heure : la fenêtre dit quand', async () => {
    monter({ transmissions: [transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'envoi', flux_id: null, cree_le: ilYA(5) })] })
    expect(await screen.findByText(/un quart d’heure après son départ, elle s’abandonne, vérification faite sur Super PDP/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Abandonner' })).toBeNull()
  })

  it('passé le délai : confirmé en disant quoi vérifier, un seul abandon, et la facture peut repartir', async () => {
    const envoi = transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'envoi', flux_id: null, cree_le: ilYA(20) })
    monter({ transmissions: [envoi] })
    const bouton = await screen.findByRole('button', { name: 'Abandonner' })
    expect(screen.queryByRole('button', { name: /Déposer sur/ })).toBeNull()

    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { bouton.click() })
    expect(faux.appels).toEqual([])
    expect(confirmation.mock.calls[0][0]).toContain('Vérifiez d’abord sur Super PDP que la facture F2026-0001 n’y est pas (elle y porterait l’identifiant externe f1)')
    expect(confirmation.mock.calls[0][0]).toContain('le client la recevra deux fois')

    confirmation.mockReturnValue(true)
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels).toEqual([{ nom: 'abandonner_transmission', body: { p_transmission_id: 't1' } }])
    faux.transmissions = [{ ...envoi, etat: 'echec', detail: 'Abandonnée par le cabinet.' }]
    await act(async () => { faux.resoudre?.({ data: null, error: null }) })
    expect(screen.getByRole('status').textContent).toBe('Transmission abandonnée : la facture peut repartir.')
    expect(await deposer()).toBeTruthy()
  })

  // R2-abandon (01/01/2027) : Super PDP a reçu la facture (son numéro est sur la facture), mais la transmission ne l'a pas
  // enregistré — superpdp-emit la reprend à l'actualisation (superpdp-emit#1). La fenêtre ne la dit pas d'issue inconnue à
  // abandonner : son abandon écrirait « la plateforme ne l'a pas reçue ».
  it('reçue par Super PDP sous le numéro de la facture : ni « Abandonner » ni « issue inconnue », « Actualiser » la reprend', async () => {
    monter({
      facture: { ...FACTURE, superpdp_invoice_id: 43 }, superpdp: true,
      transmissions: [transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'envoi', flux_id: null, cree_le: ilYA(20) })],
    })
    expect(await screen.findByText(/Super PDP l’a reçue sous le numéro 43, mais sa transmission ne l’a pas encore enregistré : elle ne s’abandonne pas/))
      .toBeTruthy()
    expect(screen.queryByText(/la plateforme l’a peut-être reçue/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abandonner' })).toBeNull()
    expect(screen.getByRole('button', { name: /Actualiser/ })).toBeTruthy()
  })

  it('un abandon refusé par la base se dit', async () => {
    monter({ transmissions: [transmission({ etat: 'envoi', flux_id: null, cree_le: ilYA(20) })] })
    const bouton = await screen.findByRole('button', { name: 'Abandonner' })
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { bouton.click() })
    expect(confirmation.mock.calls[0][0]).toContain('Vérifiez d’abord sur la plateforme (flux.plateforme-demo.fr) que la facture F2026-0001 n’y est pas')
    await act(async () => { faux.resoudre?.({ data: null, error: { message: 'Accès refusé à ce dossier.' } }) })
    expect(screen.getByText('Accès refusé à ce dossier.')).toBeTruthy()
  })
})

// UNE FACTURE REJETÉE OU REFUSÉE S'ANNULE PAR UN AVOIR INTERNE, QUI NE SE TRANSMET PAS (spécifications externes de la
// DGFiP, § 3.6.4). La base le refuse (garder_transmission_facture) ; la fenêtre le dit avant, et ne propose rien.
describe('TransmissionFactureModal — l’avoir interne d’une facture rejetée ou refusée', () => {
  const credit = [ligne({ designation: 'Mission de conseil', quantite: -1, prix_unitaire_ht: 100 })]
  const avoir = factureCii(credit, { id: 'a1', type: 'avoir', numero: 'A2026-0001', facture_origine_id: 'f1', date_emission: '2026-10-02', date_echeance: null })
  const ORIGINE = { numero: 'F2026-0001', date_emission: '2026-09-15' }

  it('une facture rejetée ne repart pas, et la fenêtre dit pourquoi', async () => {
    monter({ transmissions: [transmission({ etat: 'rejete', detail: 'Error : SIREN inconnu.' })], superpdp: true })
    expect(await screen.findByText(/Rejetée par la plateforme du client \(flux.plateforme-demo.fr\) : elle ne repart pas/)).toBeTruthy()
    expect(screen.getByText(/s’annule par un avoir interne — qui ne se transmet pas —, puis une nouvelle facture \(spécifications externes de la DGFiP, § 3.6.4\)/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('l’avoir d’une facture rejetée par une plateforme est interne : il ne se propose pas', async () => {
    monter({ facture: avoir, lignes: credit, origine: ORIGINE, rejetsOrigine: 1, superpdp: true })
    expect(await screen.findByText(/Cet avoir annule une facture rejetée ou refusée : c’est un avoir interne, qui ne se transmet pas/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('l’avoir d’une facture refusée chez Super PDP aussi', async () => {
    monter({ facture: avoir, lignes: credit, origine: ORIGINE, refusOrigine: 1, superpdp: true })
    expect(await screen.findByText(/Cet avoir annule une facture rejetée ou refusée/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('tant qu’on ne sait pas si la facture corrigée a été rejetée ou refusée, rien n’est proposé', async () => {
    monter({ facture: avoir, lignes: credit, origine: ORIGINE, superpdp: true, retenirOrigine: true })
    // Tout le reste est lu — ses transmissions, ses lignes, les plateformes reliées — ; les trois comptes attendent.
    await vi.waitFor(() => expect(faux.lecturesConnexion).toBe(1))
    await act(async () => {})
    expect(faux.libererOrigine).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    await act(async () => { for (const liberer of faux.libererOrigine) liberer() })
    expect(await deposer()).toBeTruthy()
  })

  // Le garde symétrique : un avoir d'une facture simplement transmise se transmet.
  it('l’avoir d’une facture ni rejetée ni refusée se dépose', async () => {
    monter({ facture: avoir, lignes: credit, origine: ORIGINE })
    expect(await deposer()).toBeTruthy()
    expect(screen.queryByText(/avoir interne/)).toBeNull()
  })

  it('une facture refusée par le client chez Super PDP le dit', async () => {
    faux.evenements = []
    monter({
      facture: { ...FACTURE, superpdp_invoice_id: 42 }, superpdp: true,
      transmissions: [transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'accepte', flux_id: '42' })],
    })
    faux.evenements = [{ id: 'e1', facture_id: 'f1', superpdp_event_id: 2, status_code: 'fr:210', status_text: 'Refusée', occurred_at: '2026-10-08T09:00:00+00:00' }]
    await act(async () => { screen.getByRole('button', { name: 'Actualiser le statut Super PDP' }).click() })
    await act(async () => { faux.resoudre?.({ data: { ok: true }, error: null }) })
    expect(await screen.findByText(/Refusée par le client : elle s’annule par un avoir interne/)).toBeTruthy()
  })
})

// UNE FACTURE REFUSÉE OU REJETÉE SUR LA PLATEFORME DU CLIENT (ligne 28.5, étape d7) : peut-être déposée par le client
// lui-même, elle n'a aucune transmission ici — rien d'autre ne retiendrait l'envoi, et la base refuserait la réservation
// (23514), que la fonction rendrait en erreur 500. La fenêtre lit ses statuts et le dit AVANT le clic.
describe('TransmissionFactureModal — les statuts lus sur la plateforme du client', () => {
  const statut = (o: Record<string, unknown> = {}) => ({
    id: 's1', dossier_id: 'd1', facture_id: 'f1', code: '210', hote: 'flux.plateforme-demo.fr', emis_le: '20261005101500',
    lu_le: '2026-10-08T09:00:00+00:00', ...o,
  })

  it('refusée (210) : elle ne part pas, et la fenêtre dit pourquoi, sous les libellés de la DGFiP', async () => {
    monter({ statuts: [statut()], superpdp: true })
    expect(await screen.findByText(
      'Refusée sur la plateforme du client (flux.plateforme-demo.fr) : elle ne part pas — elle s’annule par un avoir interne, '
      + 'qui ne se transmet pas, puis une nouvelle facture (spécifications externes de la DGFiP, § 3.6.4).',
    )).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    // Filtrée sur le dossier ET la facture.
    expect(faux.filtresStatuts).toEqual(['dossier_id=d1', 'facture_id=f1'])
  })

  it('rejetée (213) : de même', async () => {
    monter({ statuts: [statut({ code: '213' })] })
    expect(await screen.findByText(/^Rejetée sur la plateforme du client/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('le refus d’une AUTRE facture ne la retient pas, ni un statut qui n’annule pas', async () => {
    monter({ statuts: [statut({ facture_id: 'f-autre' }), statut({ id: 's2', code: '207' })] })
    expect(await deposer()).toBeTruthy()
    expect(screen.queryByText(/sur la plateforme du client \(/)).toBeNull()
  })

  it('des statuts lus en partie : on ne sait pas si l’acheteur l’a refusée, rien n’est proposé', async () => {
    monter({ statuts: [statut({ code: '205' }), statut({ id: 's2', code: '210' })], statutsMuetsApres: 1, superpdp: true })
    expect(await screen.findByText(/On ne sait donc pas si l’acheteur l’a refusée : rien n’est proposé/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
  })

  it('l’avoir d’une facture refusée sur la plateforme du client est interne : il ne se propose pas', async () => {
    const credit = [ligne({ designation: 'Mission de conseil', quantite: -1, prix_unitaire_ht: 100 })]
    const avoir = factureCii(credit, { id: 'a1', type: 'avoir', numero: 'A2026-0001', facture_origine_id: 'f1', date_emission: '2026-10-02', date_echeance: null })
    monter({ facture: avoir, lignes: credit, origine: { numero: 'F2026-0001', date_emission: '2026-09-15' }, refusLusOrigine: 1, superpdp: true })
    expect(await screen.findByText(/Cet avoir annule une facture rejetée ou refusée : c’est un avoir interne/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Déposer sur|Envoyer par/ })).toBeNull()
    // Le compte porte sur la facture corrigée, et sur les deux codes qui l'annulent.
    expect(faux.filtresStatuts).toContain('facture_id=f1')
    expect(faux.filtresStatuts).toContain('code in 210,213')
  })
})

// « PAR LE CLIENT » (espace client, étape P4c) : le cabinet reconnaît, parmi les accès du dossier que l'onglet a lus, le compte
// qui a déposé une transmission. Seuls les comptes d'un accès, sur une liste lue en entier, sont reconnus ; le client, lui,
// n'en lit aucun.
describe('TransmissionFactureModal — « par le client »', () => {
  const LUS: AccesDuDossier = { etat: 'lus', comptes: ['u-client'] }
  const MENTION = 'par le client'

  it('dit « par le client » d’une transmission déposée par un accès client, et rien d’une autre', async () => {
    monter({
      acces: LUS,
      transmissions: [
        transmission({ id: 't1', etat: 'echec', flux_id: null, cree_par: 'u-client', cree_le: '2026-10-08T08:00:00+00:00' }),
        transmission({ id: 't2', etat: 'echec', flux_id: null, cree_par: 'u-cabinet', cree_le: '2026-10-09T08:00:00+00:00' }),
        transmission({ id: 't3', etat: 'echec', flux_id: null, cree_par: null, cree_le: '2026-10-10T08:00:00+00:00' }),
        transmission({ id: 't4', etat: 'echec', flux_id: null, cree_par: 'u-ancien', cree_le: '2026-10-11T08:00:00+00:00' }),
      ],
    })
    await deposer()
    const mentions = screen.getAllByText(MENTION)
    expect(mentions).toHaveLength(1)
    expect(mentions[0].getAttribute('title')).toBe('Transmission déposée par le client')
    // Sur la ligne de la transmission du client, et sur elle seule.
    const ligneDuClient = mentions[0].closest('tr') as HTMLElement
    expect(ligneDuClient.textContent).toContain('08/10/2026')
    expect(screen.queryByText(/par le cabinet/i)).toBeNull()
  })

  it('aucune mention tant que les accès ne sont pas lus en entier : en cours, partiels', async () => {
    for (const acces of [ACCES_EN_COURS, { etat: 'incomplets', motif: 'coupée' } satisfies AccesDuDossier]) {
      monter({ acces, transmissions: [transmission({ etat: 'echec', flux_id: null, cree_par: 'u-client' })] })
      await deposer()
      expect(screen.queryByText(MENTION)).toBeNull()
      cleanup()
    }
  })

  it('dans l’espace du client, rien ne se dit, même d’une transmission qu’il a déposée', async () => {
    faux.lignes = [ligne()]
    faux.origine = null
    faux.transmissions = [transmission({ etat: 'echec', flux_id: null, cree_par: 'u-client' })]
    faux.connexion = CONNEXION
    faux.statuts = []
    render(
      <TransmissionFactureModal espace="client"
        dossierId="d1" facture={FACTURE} statutTva="redevable" articleExoneration={null}
        numeroTvaAttribue={false} onClose={() => {}} onUpdated={() => {}}
      />,
    )
    await screen.findByText(/Transmissions/)
    expect(screen.queryByText(MENTION)).toBeNull()
  })

  it('lit la colonne de l’auteur dans la liste de la fenêtre', async () => {
    monter({ acces: LUS, transmissions: [transmission({ etat: 'echec', flux_id: null, cree_par: 'u-client' })] })
    await deposer()
    expect(screen.getAllByText(MENTION)).toHaveLength(1)
  })
})

// TRANSM-Q1 (A) : au client, la colonne « Détail » dit une phrase à ses mots, le texte enregistré au dépôt (qui peut porter le
// message brut d'une plateforme, vouvoyé) en infobulle ; au cabinet, le texte tel quel.
describe('TransmissionFactureModal — le « Détail » d’une transmission, au client', () => {
  const DETAIL = 'Issue inconnue : vérifiez sur Super PDP avant toute nouvelle tentative.'

  it('au client : la phrase dans la colonne, le texte en infobulle, aucun mot du cabinet', async () => {
    faux.lignes = [ligne()]
    faux.origine = null
    faux.transmissions = [transmission({ etat: 'echec', flux_id: null, detail: DETAIL })]
    faux.connexion = CONNEXION
    faux.statuts = []
    render(
      <TransmissionFactureModal espace="client"
        dossierId="d1" facture={FACTURE} statutTva="redevable" articleExoneration={null}
        numeroTvaAttribue={false} onClose={() => {}} onUpdated={() => {}}
      />,
    )
    const cellule = await screen.findByText(DETAIL_DE_LA_TRANSMISSION_AU_CLIENT)
    expect(cellule.getAttribute('title')).toBe(DETAIL)
    expect(screen.queryByText(DETAIL)).toBeNull()
    expect(motsDuCabinet(cellule.textContent ?? '')).toEqual([])
  })

  it('au cabinet : le texte tel quel, sans infobulle', async () => {
    monter({ transmissions: [transmission({ etat: 'echec', flux_id: null, detail: DETAIL })] })
    await deposer()
    const cellule = screen.getByText(DETAIL)
    expect(cellule.getAttribute('title')).toBeNull()
    expect(screen.queryByText(DETAIL_DE_LA_TRANSMISSION_AU_CLIENT)).toBeNull()
  })
})

// LE TEXTE D'UN REJET RENDU PAR SUPER PDP, À L'ÉCRAN (relecture adverse des Edge Functions du 25/12/2026 ; VALIDATEUR-Q1 ouverte,
// le comportement inchangé). Établi par lecture : `status_text` d'un événement passe par `evenementsLus` de superpdp-emit
// (caractères de contrôle remplacés, espaces réduites, 300 unités UTF-16 au plus) puis s'écrit dans `facture_superpdp_events`
// (une colonne `text` sans borne en base, écrite aussi par tout compte du cabinet du dossier — `admin_du_dossier`, FOR ALL — et
// lue par le client « Ventes ») ; le rejet se reporte sur la transmission (`suiteDeLHistorique` : « Super PDP : <code> — <texte> »,
// sous la contrainte de 2 000 caractères de `transmissions_factures.detail`). L'écran ne borne rien lui-même, et rend l'un et
// l'autre en TEXTE (un nœud React, et pour le client une infobulle `title`), jamais en HTML : ce test le garde.
describe('TransmissionFactureModal — le texte d’un rejet de Super PDP s’affiche en texte, jamais en HTML', () => {
  const BALISE = '<img src="x" onerror="window.__rejet = 1"><b>gras</b>'

  it('l’historique et le détail de la transmission rendent la balise telle quelle, sans élément ni script', async () => {
    monter({
      facture: { ...FACTURE, superpdp_invoice_id: 42 }, superpdp: true,
      transmissions: [transmission({ canal: 'superpdp', hote: 'api.superpdp.tech', etat: 'rejete', flux_id: '42', detail: `Super PDP : fr:213 — ${BALISE}.` })],
    })
    faux.evenements = [{ id: 'e1', facture_id: 'f1', superpdp_event_id: 2, status_code: 'fr:213', status_text: BALISE, occurred_at: '2026-10-08T09:00:00+00:00' }]
    await act(async () => { screen.getByRole('button', { name: 'Actualiser le statut Super PDP' }).click() })
    await act(async () => { faux.resoudre?.({ data: { ok: true }, error: null }) })
    expect(await screen.findByText(BALISE)).toBeTruthy()
    expect(screen.getByText(`Super PDP : fr:213 — ${BALISE}.`)).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
    expect(document.querySelector('td b')).toBeNull()
    expect((window as { __rejet?: number }).__rejet).toBeUndefined()
  })

  it('l’écran ne borne pas : un texte plus long que la borne de la fonction s’affiche entier (la borne vit dans superpdp-emit)', async () => {
    const long = 'x'.repeat(5000)
    monter({ facture: { ...FACTURE, superpdp_invoice_id: 42 }, superpdp: true })
    faux.evenements = [{ id: 'e1', facture_id: 'f1', superpdp_event_id: 2, status_code: 'fr:213', status_text: long, occurred_at: '2026-10-08T09:00:00+00:00' }]
    await act(async () => { (await screen.findByRole('button', { name: 'Actualiser le statut Super PDP' })).click() })
    await act(async () => { faux.resoudre?.({ data: { ok: true }, error: null }) })
    expect((await screen.findByText(long)).textContent).toHaveLength(5000)
  })
})
