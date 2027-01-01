import { describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type Scenario } from '../test/contratsFonctions'
import { ID, decrire, depensesDe, requeteDe, type Monde } from '../test/fonctionsEdge'

// « ACTUALISER » UNE FACTURE QUE SUPER PDP N'A JAMAIS REÇUE SE REFUSE AVANT TOUT APPEL (superpdp-emit, relecture des Edge
// Functions du 01/01/2027, constat edge-superpdp-emit-1151#1).
//
// Le numéro de la facture chez Super PDP (`superpdp_invoice_id`, sinon le `flux_id` de sa dernière transmission) est lu
// avant l'échange : sans lui, il n'y a rien à relever, et le refus se juge sans le prestataire. La fonction demandait
// pourtant un jeton d'abord (POST /oauth2/token, le secret du dossier dans le corps) : un appel sortant avant un refus
// (le contrat « aucune dépense avant un refus » du harnais), et, des identifiants révoqués, un 502 « vérifiez le client_id »
// au lieu de dire que la facture n'a jamais été transmise. Joué par le harnais HTTP sur la vraie source.

const contexte: Contexte = { entetesDuNavigateur: [] }
const SUPERPDP_EMIT = CONTRATS.find((c) => c.slug === 'superpdp-emit')
if (!SUPERPDP_EMIT) throw new Error('aucun contrat pour superpdp-emit')
const CONTRAT = SUPERPDP_EMIT

const FACTURE = 'fa000000-0000-4000-8000-0000000000b1'
const SECRET = 'secret-superpdp-jamais-transmise'

/** Des identifiants Super PDP au dossier, une facture validée qui n'a jamais été transmise, et un Super PDP qui répond. */
function factureJamaisTransmise(m: Monde, superPdp: 'qui-accepte' | 'qui-refuse-le-jeton') {
  m.secrets.push(SECRET)
  m.base.superpdp_credentials = [{ dossier_id: ID.dossier, client_id: 'client-jamais-transmise', client_secret: SECRET, updated_at: '2026-10-01T08:00:00Z' }]
  m.base.factures_emises = [{
    id: FACTURE, dossier_id: ID.dossier, numero: 'F-2026-9', statut: 'validee', type: 'facture', tiers_nom: 'Client fictif',
    superpdp_invoice_id: null,
  }]
  // Une transmission par un autre canal, et une transmission Super PDP réservée sans numéro : ni l'une ni l'autre ne
  // donne le numéro que relève « Actualiser ».
  m.base.transmissions_factures = [
    { id: 'a1000000-0000-4000-8000-0000000000b1', dossier_id: ID.dossier, facture_id: FACTURE, canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: '77', etat: 'depose', cree_le: '2026-10-02T08:00:00Z' },
    { id: 'a1000000-0000-4000-8000-0000000000b2', dossier_id: ID.dossier, facture_id: FACTURE, canal: 'superpdp', hote: 'api.superpdp.tech', flux_id: null, etat: 'abandonne', cree_le: '2026-10-03T08:00:00Z' },
  ]
  m.hotes['api.superpdp.tech'] = async (requete) => (new URL(requete.url).pathname === '/oauth2/token' && superPdp === 'qui-accepte'
    ? Response.json({ access_token: 'jeton-jamais-transmise' })
    : Response.json({ error: 'invalid_client' }, { status: 401 }))
}

const scenario = (superPdp: 'qui-accepte' | 'qui-refuse-le-jeton'): Scenario => ({
  nom: `actualiser une facture jamais transmise, Super PDP ${superPdp} : 400 dit par la fonction, aucun appel`,
  preparer: (m) => factureJamaisTransmise(m, superPdp),
  requete: (s) => requeteDe(s, { personne: 'chef', corps: { dossierId: ID.dossier, factureId: FACTURE, action: 'actualiser' } }),
  attendu: {
    statut: 400, refusEnFrancais: true, aucuneDepense: true,
    verifier: (r) => (/Cette facture n'a jamais été transmise via Super PDP\./.test(r.texte) ? [] : [`refus inattendu : ${r.texte.slice(0, 200)}`]),
  },
})

describe('superpdp-emit — « Actualiser » une facture jamais transmise', () => {
  it.each(['qui-accepte', 'qui-refuse-le-jeton'] as const)('Super PDP %s : le refus vient avant la demande du jeton', async (superPdp) => {
    expect(await jugerScenario(CONTRAT, scenario(superPdp), contexte)).toEqual([])
  })

  it('une facture qui porte son numéro chez Super PDP demande toujours son jeton, puis son historique', async () => {
    const { r, monde } = await jouerScenario(CONTRAT, {
      ...scenario('qui-accepte'),
      preparer: (m) => {
        factureJamaisTransmise(m, 'qui-accepte')
        m.base.factures_emises = m.base.factures_emises.map((f) => ({ ...f, superpdp_invoice_id: 42 }))
      },
    }, contexte)
    // L'historique n'est pas servi ici (401) : ce qui compte est que la fonction l'a demandé, jeton en main.
    expect(r.statut).not.toBe(400)
    const appels = depensesDe(monde.journal).map(decrire)
    expect(appels[0]).toBe('réseau POST api.superpdp.tech/oauth2/token')
    expect(appels).toContain('réseau GET api.superpdp.tech/v1.beta/invoices/42')
  })
})
