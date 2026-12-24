import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import {
  CONTRATS, SCENARIOS_DES_ECRITURES_LIBRES, ceQueLeModeleARecuDesEcrituresLibres, jouerScenario, reponseModele, type Contexte,
} from '../test/contratsFonctions'
import { ID, muter, type Monde } from '../test/fonctionsEdge'

// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ DANS L'ASSISTANT (BANQUE-NEUF-Q1 (A), conception 72 ; la préparée n° 69, pas
// appliquée). `agent-comptable` est auto-portée : `SOLDE_D_OUVERTURE_PREVU` y redit le drapeau de src/lib/soldeDOuvertureDrapeau.ts.
// Baissé, `lister_ecritures` ne demande pas la colonne `compte_bancaire_ajoute_id` (elle n'existe pas en production : la demander
// ferait échouer chaque lecture), et la description de l'outil comme la consigne restent celles d'hier. Levé, la colonne lue, le bloc
// PIÈCES DE VENTE nomme la ligne par son genre, sa date et son montant (agentComptablePiecesDeVente.test.ts juge le bloc seul, et la
// sélection sous ses deux drapeaux), et aucun contrôle de `points_a_traiter` ne la compte. Ce garde :
//   1. tient la constante jumelle égale au drapeau de l'application ;
//   2. joue CHAQUE scénario du contrat HTTP de l'assistant sur un monde qui porte deux lignes d'un solde d'ouverture, sous la vraie
//      source (baissée) et sous la source D'HIER (la même, ses ajouts de BANQUE-NEUF retirés) : la réponse et tout ce que le modèle
//      reçoit — consigne, description des outils, résultats — sont les mêmes, au caractère près ;
//   3. lève la constante, sur le monde des écritures libres où le modèle appelle lister_ecritures, points_a_traiter et lister_comptes :
//      les deux lignes nommées, sous leur genre, leur date et leur montant, jamais leur libellé ; points_a_traiter et lister_comptes
//      inchangés ; la consigne et la description disent ce qu'elles sont.
// Toutes les données sont FICTIVES.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = CONTRATS.find((c) => c.slug === 'agent-comptable')!

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

const LIGNE_DE_LA_CONSTANTE = /^const SOLDE_D_OUVERTURE_PREVU = (true|false)$/gm

/** La source d'hier : la servie, ses ajouts de BANQUE-NEUF retirés — la sélection, la phrase de la description, le paragraphe de
 *  la consigne, la branche du bloc. Une ancre introuvable fait échouer : le retrait est à réécrire, pas à oublier. */
function sourceDHier(servie: string): string {
  const debut = servie.indexOf('select(SOLDE_D_OUVERTURE_PREVU ? "') + 'select('.length
  const fin = servie.indexOf('COMPTES_BANCAIRES_PREVUS ? "date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, facture_id', debut)
  expect(debut).toBeGreaterThan('select('.length)
  expect(fin).toBeGreaterThan(debut)
  let s = servie.slice(0, debut) + servie.slice(fin)
  const description = /\n {6}\/\/ BANQUE-NEUF : la ligne du solde d'ouverture[^\n]*\n {6}\+ \(SOLDE_D_OUVERTURE_PREVU \? "[^"]*" : ""\)/
  expect(s.match(description)?.length, 'la phrase de la description').toBe(1)
  s = s.replace(description, '')
  const consigne = /\$\{SOLDE_D_OUVERTURE_PREVU \? `[^`]*` : ""\}/
  expect(s.match(consigne)?.length, 'le paragraphe de la consigne').toBe(1)
  s = s.replace(consigne, '')
  return muter(s, [['  if (ligne[RATTACHEMENT_DU_SOLDE_D_OUVERTURE] != null) return { libelle: nomDuSoldeDOuverture(ligne.date, ligne.montant), source: "solde_d_ouverture" }\n', '']])
}

const sourceLevee = (servie: string) => muter(servie, [['const SOLDE_D_OUVERTURE_PREVU = false', 'const SOLDE_D_OUVERTURE_PREVU = true']])

/** Le libellé qu'une ligne restaurée pourrait porter : il nomme le compte, un texte libre que le client « Banque » lit. */
const MARQUEUR = 'Livret de Patient fictif Quénéhervé'
const AJOUTE = 'cb690000-0000-4000-8000-000000000002'

/** Les deux lignes du solde d'ouverture d'un compte ajouté au 15/03/2026 : la banque au 512 du rôle, l'exploitant au 108. */
function soldeDOuverture(m: Monde) {
  const ligne = (compte: string, sens: string) => ({
    id: `cb690000-0000-4000-8000-00000000001${compte === '512000' ? 1 : 2}`, dossier_id: ID.dossier, date: '2026-03-15', compte, sens,
    montant: 1250, statut: 'brouillon', libelle: `Solde d'ouverture du ${MARQUEUR}`, compte_bancaire_ajoute_id: AJOUTE,
    ouverture_compte_bancaire_id: null, piece_id: null, ligne_bancaire_id: null, facture_id: null, encaissement_id: null,
    immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, operation_caisse_id: null, ecriture_libre_id: null,
  })
  ;(m.base.ecritures_brouillon ??= []).push(ligne('512000', 'debit'), ligne('108000', 'credit'))
}

/** Ce qu'un scénario rend de comparable : le statut, le texte de la réponse, et tout ce que le modèle a reçu. */
async function rendu(nom: string, source: string) {
  const scenario = contrat.scenarios.find((s) => s.nom === nom)!
  const { monde, r } = await jouerScenario(contrat, scenario, contexte, { source, apres: soldeDOuverture })
  const demandes = JSON.stringify(monde.notes.demandesAuModele ?? [])
  return { statut: r.statut, texte: r.texte, demandes, outils: demandes.includes('tool_use_id') }
}

const OUTILS = [
  { id: 'ecritures', name: 'lister_ecritures', input: { annee: 2026 } },
  { id: 'points', name: 'points_a_traiter', input: {} },
  { id: 'comptes', name: 'lister_comptes', input: { annee: 2026 } },
]

/** Le monde des écritures libres (trésorerie), deux lignes de solde d'ouverture de plus, le modèle appelant les trois outils. */
async function recuSous(source: string) {
  const { monde } = await jouerScenario(contrat, SCENARIOS_DES_ECRITURES_LIBRES[0], contexte, {
    source,
    apres: (m) => {
      soldeDOuverture(m)
      let tour = 0
      m.modele = (demande) => {
        ;(m.notes.demandesAuModele ??= []).push(demande)
        tour += 1
        if (tour > 1) return reponseModele('Voici.')
        return { content: OUTILS.map((o) => ({ type: 'tool_use', id: o.id, name: o.name, input: o.input })), stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 } }
      }
    },
  })
  return ceQueLeModeleARecuDesEcrituresLibres(monde)
}

type Vue = { date: unknown; compte: unknown; libelle: unknown; sens: unknown; montant: unknown }
const duSolde = (e: Vue) => e.date === '2026-03-15' && (e.compte === '512000' || e.compte === '108000') && e.montant === 1250
const NOM = 'Solde d\'ouverture d\'un compte bancaire ajouté du 15/03/2026, 1250,00 €'
const PARAGRAPHE = 'Le SOLDE D\'OUVERTURE D\'UN COMPTE BANCAIRE AJOUTÉ'
const PHRASE = 'Celui d\'une ligne du solde d\'ouverture d\'un compte bancaire ajouté'

describe('agent-comptable : le solde d’ouverture d’un compte bancaire ajouté (BANQUE-NEUF-Q1 (A))', () => {
  it('la constante de l’assistant : une ligne, dans l’état du drapeau de l’application', () => {
    const trouvees = [...sourceDeployee().matchAll(LIGNE_DE_LA_CONSTANTE)]
    expect(trouvees.length, 'la constante `SOLDE_D_OUVERTURE_PREVU` de l’assistant est introuvable, ambiguë ou d’une autre forme').toBe(1)
    expect(trouvees[0][1] === 'true',
      'la constante de l’assistant et src/lib/soldeDOuvertureDrapeau.ts ne sont pas dans le même état : les lever ensemble, la préparée 69 rangée, puis redéployer l’assistant')
      .toBe(SOLDE_D_OUVERTURE_PREVU)
  })

  // Tant que le drapeau est baissé : la source servie est celle d'hier, à l'octet de ce que le modèle reçoit, sur chaque scénario.
  describe.runIf(!SOLDE_D_OUVERTURE_PREVU)('baissée : chaque scénario du contrat rend ce que rendait la source d’hier', () => {
    const NOMS = contrat.scenarios.map((s) => s.nom)
    const servis: Record<string, Awaited<ReturnType<typeof rendu>>> = {}
    const dHier: Record<string, Awaited<ReturnType<typeof rendu>>> = {}
    beforeAll(async () => {
      const servie = sourceDeployee()
      const hier = sourceDHier(servie)
      expect(hier).not.toBe(servie)
      for (const nom of NOMS) {
        servis[nom] = await rendu(nom, servie)
        dHier[nom] = await rendu(nom, hier)
      }
    }, 900_000)

    it('la preuve n’est pas vide : des dizaines de scénarios, dont des dizaines où les outils répondent', () => {
      expect(NOMS.length).toBeGreaterThanOrEqual(50)
      expect(NOMS.filter((nom) => servis[nom].outils).length).toBeGreaterThanOrEqual(25)
    })

    it('la réponse et tout ce que le modèle reçoit, au caractère près ; ni le libellé des lignes ni la phrase neuve', () => {
      expect(NOMS.filter((nom) => JSON.stringify(servis[nom]) !== JSON.stringify(dHier[nom]))).toEqual([])
      for (const nom of NOMS) {
        expect(servis[nom].demandes, nom).not.toContain(MARQUEUR)
        expect(servis[nom].demandes, nom).not.toContain(PARAGRAPHE)
      }
    })
  })

  describe('levée : la ligne nommée, rien d’autre de changé', () => {
    let baissee: Awaited<ReturnType<typeof recuSous>>
    let levee: Awaited<ReturnType<typeof recuSous>>
    beforeAll(async () => {
      const servie = sourceDeployee()
      const [b, l] = SOLDE_D_OUVERTURE_PREVU ? [sourceDHier(servie), servie] : [servie, sourceLevee(servie)]
      baissee = await recuSous(b)
      levee = await recuSous(l)
    }, 120_000)

    it('lister_ecritures : les deux lignes sous leur genre, leur date et leur montant, jamais leur libellé ; les autres inchangées', () => {
      const vues = (r: typeof levee) => (r.resultats.ecritures.ecritures ?? []) as Vue[]
      expect(vues(levee).filter(duSolde).map((e) => `${String(e.compte)} ${String(e.sens)} ${String(e.libelle)}`).sort())
        .toEqual([`108000 credit ${NOM}`, `512000 debit ${NOM}`])
      // Baissée : rattachées à rien, sans libellé — comme hier.
      expect(vues(baissee).filter(duSolde).map((e) => e.libelle)).toEqual([null, null])
      expect(JSON.stringify(vues(levee).filter((e) => !duSolde(e)))).toBe(JSON.stringify(vues(baissee).filter((e) => !duSolde(e))))
      expect(levee.demandes).not.toContain(MARQUEUR)
      expect(baissee.demandes).not.toContain(MARQUEUR)
    })

    it('points_a_traiter et lister_comptes : les mêmes — ni rupture, ni sans contrepartie, ni déséquilibre', () => {
      expect(levee.resultats.points).toBeDefined()
      expect(JSON.stringify(levee.resultats.points)).toBe(JSON.stringify(baissee.resultats.points))
      expect(JSON.stringify(levee.resultats.comptes)).toBe(JSON.stringify(baissee.resultats.comptes))
      // Le témoin : les comptes lisent bien les deux lignes.
      expect(JSON.stringify(levee.resultats.comptes)).toContain('108000')
    })

    it('la consigne et la description de lister_ecritures le disent, levée seulement', () => {
      expect(levee.demandes).toContain(PARAGRAPHE)
      expect(levee.demandes).toContain(PHRASE)
      expect(baissee.demandes).not.toContain(PARAGRAPHE)
      expect(baissee.demandes).not.toContain(PHRASE)
    })
  })
})
