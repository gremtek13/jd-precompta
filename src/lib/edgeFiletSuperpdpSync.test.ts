import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, muter, prechauffer, requeteDe, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — SUPERPDP-SYNC (lot edge-E05). Le relevé adverse du 01/01/2027 a nommé quatre chemins de la relève des
// factures que le contrat ne traversait pas : ses mondes ne posaient des identifiants et des pièces que pour le dossier appelé,
// rendaient toujours la liste en 200, et ne relevaient que des factures reçues (« in »). Chaque cas part du scénario du contrat où
// la facture 7 est reçue, et change UNE chose du monde ; chacun est éprouvé par le défaut planté qui le fait tomber (plus bas).
//  - sync#1 : les identifiants se lisent sous le filtre de LEUR dossier (clé du service, hors de la RLS) : ceux d'un dossier d'un
//    autre cabinet ne servent jamais, et c'est l'application OAuth du dossier qui part au jeton.
//  - sync#2 : une page de la liste rendue hors de 2xx arrête la relève (502), jamais une page vide et un succès.
//  - sync#3 : le dédoublonnage lit les seules pièces du dossier : une facture qu'un autre dossier a déjà importée entre ici.
//  - sync#4 : une facture émise (« out ») entre en vente, au tiers de son client ; une reçue, en achat, au tiers de son fournisseur.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'superpdp-sync')
  if (!c) throw new Error('aucun contrat pour superpdp-sync')
  return c
})()
/** Les identifiants du dossier, et Super PDP qui rend la facture reçue 7 : le monde du contrat. */
const FACTURE_RECUE = (() => {
  const s = contrat.scenarios.find((x) => x.nom === 'une facture reçue : un résumé déposé et une pièce « à valider »')
  if (!s?.preparer) throw new Error('le scénario de la facture reçue manque au contrat de superpdp-sync')
  return s
})()
const servie = () => sourceDe('superpdp-sync')
const D = ID.dossier

const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
const table = (m: Monde, nom: string) => m.base[nom] ?? []
const piecesDe = (m: Monde, dossierId: string) => table(m, 'pieces').filter((p) => p.dossier_id === dossierId)
const requeteDuChef = (s: string) => requeteDe(s, { personne: 'chef', corps: { dossierId: D } })
const JETON = 'réseau POST api.superpdp.tech/oauth2/token'
const LISTE = 'réseau GET api.superpdp.tech/v1.beta/invoices'
const DEPENSES_DE_LA_FACTURE_7 = [JETON, LISTE, 'réseau GET api.superpdp.tech/v1.beta/invoices/7', 'stockage upload pieces', 'écriture insert pieces']

/**
 * Le monde de la facture reçue ; `amender` le change ensuite ; `remplacer` rend la réponse de Super PDP à donner, ou `null` pour
 * laisser répondre celui du contrat. Chaque `client_id` présenté au jeton se note dans `m.notes.clientsAuJeton`.
 */
function mondeDeLaFactureRecue(
  amender: (m: Monde) => void, remplacer: (requete: Request, url: URL) => Response | null = () => null,
): Scenario['preparer'] {
  return (m, voisine) => {
    FACTURE_RECUE.preparer?.(m, voisine)
    amender(m)
    const suite = m.hotes['api.superpdp.tech']
    m.hotes['api.superpdp.tech'] = async (requete) => {
      const url = new URL(requete.url)
      if (url.pathname === '/oauth2/token') (m.notes.clientsAuJeton ??= []).push(new URLSearchParams(await requete.clone().text()).get('client_id'))
      return remplacer(requete, url) ?? suite(requete)
    }
  }
}

// sync#1 : l'application OAuth d'un dossier d'un autre cabinet.
const CLIENT_D_AILLEURS = 'client-superpdp-d-un-autre-cabinet'
const SECRET_D_AILLEURS = 'secret-superpdp-d-un-autre-cabinet'
const identifiantsDAilleurs = (m: Monde) => {
  m.secrets.push(SECRET_D_AILLEURS)
  return { dossier_id: ID.dossierAutreCabinet, client_id: CLIENT_D_AILLEURS, client_secret: SECRET_D_AILLEURS, updated_at: '2026-10-01T08:00:00Z' }
}
const SEULS_IDENTIFIANTS_D_AILLEURS: Scenario = {
  nom: 'sync#1 — seul un dossier d’un autre cabinet a ses identifiants : 400 « non configurés », rien d’appelé ni d’importé',
  preparer: mondeDeLaFactureRecue((m) => { m.base.superpdp_credentials = [identifiantsDAilleurs(m)] }),
  requete: requeteDuChef,
  attendu: {
    statut: 400, refusEnFrancais: true, aucuneDepense: true,
    verifier: (r, m) => [
      ...(String(corpsDe(r).error) === 'Identifiants Super PDP non configurés pour ce dossier.' ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(table(m, 'pieces').length === 0 ? [] : ['des pièces importées']),
    ],
  },
}
const DEUX_APPLICATIONS: Scenario = {
  nom: 'sync#1 — deux dossiers de deux cabinets, chacun son application : le jeton se demande sous celle du dossier, et elle seule',
  preparer: mondeDeLaFactureRecue((m) => { m.base.superpdp_credentials = [identifiantsDAilleurs(m), ...table(m, 'superpdp_credentials')] }),
  requete: requeteDuChef,
  attendu: {
    statut: 200, depenses: DEPENSES_DE_LA_FACTURE_7,
    verifier: (r, m) => {
      const dossier = table(m, 'superpdp_credentials').find((c) => c.dossier_id === D)
      return [
        ...(JSON.stringify(m.notes.clientsAuJeton) === JSON.stringify([dossier?.client_id]) ? [] : [`au jeton : ${JSON.stringify(m.notes.clientsAuJeton)}`]),
        ...(corpsDe(r).importees === 1 && piecesDe(m, D).length === 1 ? [] : [r.texte.slice(0, 200)]),
      ]
    },
  },
}

// sync#2 : une page de la liste en erreur HTTP. La liste rend 60 factures, trente par page (sous le plafond de cent factures
// nouvelles par synchronisation : la seconde page se demande), des plus récentes aux plus anciennes.
const detailDe = (id: number, direction = 'in') => ({
  id, direction,
  en_invoice: {
    number: `F-${id}`, issue_date: '2026-09-30', type_code: 380, seller: { name: 'Fournisseur fictif' }, buyer: { name: 'Client fictif' },
    totals: { total_without_vat: '10.00', total_vat_amount: { value: '2.00', currency_code: 'EUR' }, total_with_vat: '12.00' },
  },
})
function listeEnPanne(page: 'premiere' | 'seconde', statut: number) {
  return (requete: Request, url: URL): Response | null => {
    if (requete.method !== 'GET') return null
    if (url.pathname === '/v1.beta/invoices') {
      const avant = url.searchParams.get('ending_before_id')
      if ((avant === null) === (page === 'premiere')) return Response.json({ error: 'internal' }, { status: statut })
      const ids = Array.from({ length: 60 }, (_, i) => 60 - i).filter((id) => avant === null || id < Number(avant)).slice(0, 30)
      return Response.json({ data: ids.map((id) => ({ id, direction: 'in' })), has_before: Math.min(...ids) > 1 })
    }
    const id = /^\/v1\.beta\/invoices\/(\d+)$/.exec(url.pathname)?.[1]
    return id === undefined ? null : Response.json(detailDe(Number(id)))
  }
}
const PAGES_EN_PANNE: readonly Scenario[] = ([['seconde', 500], ['premiere', 503], ['premiere', 401]] as const).map(([page, statut]): Scenario => ({
  nom: `sync#2 — la ${page === 'premiere' ? 'première' : 'seconde'} page de la liste rendue en ${statut} : 502 « rien n’a été importé », aucun détail demandé`,
  preparer: mondeDeLaFactureRecue(() => {}, listeEnPanne(page, statut)),
  requete: requeteDuChef,
  attendu: {
    statut: 502, refusEnFrancais: true, depenses: page === 'premiere' ? [JETON, LISTE] : [JETON, LISTE, LISTE],
    verifier: (r, m) => [
      ...(String(corpsDe(r).error) === `Super PDP a répondu ${statut} (liste des factures). Rien n'a été importé.` ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(table(m, 'pieces').length === 0 ? [] : [`${table(m, 'pieces').length} pièce(s) importée(s)`]),
    ],
  },
}))

// sync#3 : la facture 7 déjà importée par le dossier voisin (une copie restaurée, un dossier d'essai sur la même entreprise).
const PIECE_DU_VOISIN = '7e000000-0000-4000-8000-000000000007'
const DEJA_CHEZ_LE_VOISIN: Scenario = {
  nom: 'sync#3 — la facture 7 déjà importée par un autre dossier : elle entre ici, « 1 importée, 0 déjà connue »',
  preparer: mondeDeLaFactureRecue((m) => {
    m.base.pieces = [{ id: PIECE_DU_VOISIN, dossier_id: ID.dossierVoisin, source: 'superpdp', superpdp_invoice_id: 7, storage_path: `${ID.dossierVoisin}/resume.txt` }]
  }),
  requete: requeteDuChef,
  attendu: {
    statut: 200, depenses: DEPENSES_DE_LA_FACTURE_7,
    verifier: (r, m) => {
      const ici = piecesDe(m, D)
      const voisin = piecesDe(m, ID.dossierVoisin)
      return [
        ...(corpsDe(r).importees === 1 && corpsDe(r).deja_connues === 0 ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
        ...(ici.length === 1 && ici[0].superpdp_invoice_id === 7 ? [] : [`pièces du dossier : ${JSON.stringify(ici.map((p) => p.superpdp_invoice_id))}`]),
        ...(voisin.length === 1 && voisin[0].id === PIECE_DU_VOISIN ? [] : ['la pièce du voisin changée']),
      ]
    },
  },
}

// sync#4 : le sens de la facture relevée.
const FACTURE_EMISE: Scenario = {
  nom: 'sync#4 — une facture émise (« out ») : une pièce de vente, au tiers de son client, à ses montants',
  preparer: mondeDeLaFactureRecue(() => {}, (requete, url) => {
    if (requete.method !== 'GET') return null
    if (url.pathname === '/v1.beta/invoices') return Response.json({ data: [{ id: 9, direction: 'out' }], has_before: false })
    if (url.pathname === '/v1.beta/invoices/9') return Response.json({ ...detailDe(9, 'out'), en_invoice: { ...detailDe(9).en_invoice, seller: { name: 'Dossier fictif' } } })
    return null
  }),
  requete: requeteDuChef,
  attendu: {
    statut: 200,
    verifier: (r, m) => {
      const p = piecesDe(m, D)
      return corpsDe(r).importees === 1 && p.length === 1 && p[0].superpdp_invoice_id === 9 && p[0].type_piece === 'vente'
        && p[0].tiers === 'Client fictif' && p[0].montant_ttc === 12
        ? [] : [`pièces : ${JSON.stringify(p.map((x) => [x.type_piece, x.tiers, x.montant_ttc]))} ; ${r.texte.slice(0, 160)}`]
    },
  },
}
const FACTURE_RECUE_EN_ACHAT: Scenario = {
  nom: 'sync#4 — une facture reçue (« in ») : une pièce d’achat, au tiers de son fournisseur',
  preparer: mondeDeLaFactureRecue(() => {}),
  requete: requeteDuChef,
  attendu: {
    statut: 200, depenses: DEPENSES_DE_LA_FACTURE_7,
    verifier: (_r, m) => {
      const p = piecesDe(m, D)
      return p.length === 1 && p[0].type_piece === 'achat' && p[0].tiers === 'Fournisseur fictif' && p[0].montant_ttc === 12
        ? [] : [`pièces : ${JSON.stringify(p.map((x) => [x.type_piece, x.tiers, x.montant_ttc]))}`]
    },
  },
}

const SCENARIOS: readonly Scenario[] = [SEULS_IDENTIFIANTS_D_AILLEURS, DEUX_APPLICATIONS, ...PAGES_EN_PANNE, DEJA_CHEZ_LE_VOISIN, FACTURE_EMISE, FACTURE_RECUE_EN_ACHAT]
const juger = (s: Scenario, source?: string) => jugerScenario(contrat, s, contexte, source)

// Les défauts PLANTÉS du relevé, transpilés une fois, d'avance.
const FILTRE_DES_IDENTIFIANTS = '    .select("client_id, client_secret")\n    .eq("dossier_id", dossierId)\n'
const FILTRE_DES_CONNUES = '        .select("superpdp_invoice_id", { count: "exact" })\n        .eq("dossier_id", dossierId)\n'
const MUTEES = {
  identifiantsSansDossier: () => muter(servie(), [[FILTRE_DES_IDENTIFIANTS, '    .select("client_id, client_secret")\n']]),
  listeSansStatut: () => muter(servie(), [['      if (!("corps" in r) || r.statut < 200 || r.statut >= 300) {\n        const refus = refusDeSuperPdp("liste des factures", r)',
    '      if (!("corps" in r)) {\n        const refus = refusDeSuperPdp("liste des factures", r)']]),
  connuesDeToutLaBase: () => muter(servie(), [[FILTRE_DES_CONNUES, '        .select("superpdp_invoice_id", { count: "exact" })\n']]),
  toutEnAchat: () => muter(servie(), [['type_piece: estAchat ? "achat" : "vente",', 'type_piece: "achat",']]),
  toutEstAchat: () => muter(servie(), [['const estAchat = item.direction === "in"', 'const estAchat = true']]),
  toutEnVente: () => muter(servie(), [['type_piece: estAchat ? "achat" : "vente",', 'type_piece: "vente",']]),
} as const
beforeAll(() => { prechauffer(servie()); for (const mutee of Object.values(MUTEES)) prechauffer(mutee()) })

describe('Filet du 01/01/2027 — superpdp-sync : la source servie', () => {
  it.each(SCENARIOS.map((s) => [s.nom, s] as const))('%s', async (_nom, s) => {
    expect(await juger(s)).toEqual([])
  })
})

describe('Filet du 01/01/2027 — superpdp-sync : les défauts plantés tombent', () => {
  it('sync#1 : les identifiants lus sans le filtre de leur dossier — l’application d’un autre cabinet sert, ou la lecture casse', async () => {
    const mutee = MUTEES.identifiantsSansDossier()
    expect(await juger(SEULS_IDENTIFIANTS_D_AILLEURS, mutee)).not.toEqual([])
    expect(await juger(DEUX_APPLICATIONS, mutee)).not.toEqual([])
  })

  it('sync#2 : le statut de la liste ignoré — une page en erreur lue comme une page vide', async () => {
    const mutee = MUTEES.listeSansStatut()
    for (const s of PAGES_EN_PANNE) expect(await juger(s, mutee), s.nom).not.toEqual([])
  })

  it('sync#3 : les factures connues lues sur toute la base — celle du voisin comptée « déjà connue »', async () => {
    expect(await juger(DEJA_CHEZ_LE_VOISIN, MUTEES.connuesDeToutLaBase())).not.toEqual([])
  })

  it('sync#4 : le sens ignoré — une facture émise importée en achat, ou une reçue en vente', async () => {
    expect(await juger(FACTURE_EMISE, MUTEES.toutEnAchat())).not.toEqual([])
    expect(await juger(FACTURE_EMISE, MUTEES.toutEstAchat())).not.toEqual([])
    expect(await juger(FACTURE_RECUE_EN_ACHAT, MUTEES.toutEnVente())).not.toEqual([])
  })
})
