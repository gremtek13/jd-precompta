import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AccesTab from './AccesTab'
import { ADRESSES_RECEPTION_EXPORTEES } from '../../lib/adressesReception'
import { ARTICLES_EXPORTES } from '../../lib/articles'
import { CHANGEMENT_DE_RIB_EXPORTE } from '../../lib/changementDeRib'
import { CONTACTS_EXPORTES } from '../../lib/contacts'
import { IMPORT_CONTACTS_EXPORTE } from '../../lib/contactsImport'
import { DEVIS_EXPORTES } from '../../lib/devis'
import { CE_QUE_DONNE_UN_ACCES, ceQueDisentLesCases, ceQueDisentLesCasesDuDossier, ceQueDonneUnAccesSousLesModules, type ReglageDuDossier } from '../../lib/droitsAcces'
import { ModulesFournis } from '../../context/ModulesOuverts'
import { TOUS_LES_MODULES, type ModuleOptionnel } from '../../lib/modulesDuCabinet'
import { LOGO_DES_FACTURES_EXPORTE } from '../../lib/logoDesFactures'
import { PARAMETRES_FACTURATION_EXPORTES } from '../../lib/parametresFacturation'
import { SIMULATION_VENTES_FACTUREES_EXPORTEE } from '../../lib/simulationVentesFacturees'
import { typo } from '../../lib/typographie'

// L'ONGLET ACCÈS, LES DEUX ÉTAPES DE L'ESPACE CLIENT EN BASE (P7, la banque, et P2, les ventes : drapeaux levés). La
// phrase sous « Accès actuels » dit ce que la base ouvre à la SESSION du client, écran ou non (lib/droitsAcces.ts,
// `ceQueDisentLesCases`). AccesTab.test.tsx garde la phrase de l'état réel ; ici, que l'onglet suit les DEUX drapeaux —
// le contrôle croisé de P2 et P7 (10/10/2026) avait trouvé une phrase qui n'en lisait qu'un, et qui aurait dit « cocher
// une case ne change pas ce que le client voit ou fait » le jour où ses ventes lui sont ouvertes. Les deux drapeaux sont
// levés pour de bon depuis le 10/10/2026 (les migrations des ventes appliquées, l'export les porte) : forcés ici, ils
// valent l'état réel, et le fichier garde son sens si l'un d'eux redescendait.
vi.mock('../../lib/couvertureReleve', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/couvertureReleve')>(),
  COUVERTURE_EXPORTEE: true,
}))
vi.mock('../../lib/encaissementsFactures', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/encaissementsFactures')>(),
  VENTES_DU_CLIENT_EXPORTEES: true,
}))

// Le réglage du dossier (étape VF8d), doublé : basculé, la case « Ventes » s'offre comme hier. AccesTab.test.tsx joue ses
// trois états ; la lecture elle-même a son test (reglageDuDossierLecture.test.ts).
const BASCULE: ReglageDuDossier = { etat: 'bascule' }
vi.mock('../../lib/reglageDuDossierLecture', () => ({
  lireLeReglageDuDossier: async (dossierId: string) => ({
    dossierId, reglage: { etat: 'bascule' }, caisse: { etat: 'exclu', statut: 'exonere' }, nature: { etat: 'lue', categorieId: null },
  }),
}))
// Les catégories de la nature des recettes du client (étape C11) : AccesTab.caisse.test.tsx les joue.
vi.mock('../../lib/natureDesRecettesLecture', () => ({
  lireLesCategoriesDeLaNature: async (dossierId: string) => ({ dossierId, etat: 'lues', categories: [] }),
  fixerLaNatureDesRecettes: async () => { throw new Error('non jouée ici') },
}))

type LigneAcces = {
  id: string; user_id: string; email: string | null; dossier_id: string; created_at: string
  droit_ventes: boolean; droit_banque: boolean; droit_caisse: boolean
}

const faux = vi.hoisted(() => ({ lignes: [] as LigneAcces[] }))

// La lecture des accès, seule faite au montage : le faux client APPLIQUE ses filtres d'égalité et sa tranche.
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
  return {
    supabase: {
      from: () => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const chaine: Record<string, unknown> = {}
        Object.assign(chaine, {
          select: () => chaine,
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
            const lignes = filtrer(faux.lignes, predicats)
            return Promise.resolve({ data: lignes.slice(debut, fin + 1).map((l) => ({ ...l })), error: null, count: lignes.length })
              .then(suite)
          },
        })
        return chaine
      },
    },
  }
})

// La modale de relance fait ses propres appels et n'a rien à voir avec ce qu'on garde ici.
vi.mock('../../components/EnvoyerEmailModal', () => ({ default: () => null }))

const acces = (o: Partial<LigneAcces> & { id: string; dossier_id: string }): LigneAcces => ({
  user_id: `u-${o.id}`, email: null, created_at: '2026-10-01T08:00:00Z', droit_ventes: false, droit_banque: false, droit_caisse: false, ...o,
})

describe('AccesTab — la phrase des cases, les deux étapes en base', () => {
  it('dit ce que « Ventes » et « Banque » ouvrent par la base, notes et motifs compris, et plus qu’une case ne change rien', async () => {
    faux.lignes = [
      acces({ id: 'm1', dossier_id: 'd1', email: 'client@exemple.fr', droit_ventes: true }),
      acces({ id: 'm2', dossier_id: 'd2', email: 'autre@exemple.fr' }),
    ]
    render(<AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />)
    // La lecture revenue : l'accès du dossier, et lui seul.
    await screen.findByText('client@exemple.fr')
    expect(screen.queryByText('autre@exemple.fr')).toBeNull()
    // Les drapeaux des articles (étape A1), des adresses de réception (étape A6a), des contacts (étape A4a), de leur import
    // (étape A4b3a), des paramètres de facturation (étape A5a), du dernier changement du RIB (étape A5b3a), du logo des
    // factures (étape A5c1) et des ventes facturées de la simulation (étape VF8e) sont pris tels qu'ils sont : la phrase
    // suit les dix (droitsAcces.test.ts, leurs états).
    expect(ceQueDisentLesCasesDuDossier(BASCULE))
      .toBe(ceQueDisentLesCases(true, true, ARTICLES_EXPORTES, ADRESSES_RECEPTION_EXPORTEES, CONTACTS_EXPORTES, IMPORT_CONTACTS_EXPORTE, PARAMETRES_FACTURATION_EXPORTES, CHANGEMENT_DE_RIB_EXPORTE, LOGO_DES_FACTURES_EXPORTE, BASCULE, SIMULATION_VENTES_FACTUREES_EXPORTEE, DEVIS_EXPORTES))
    const phrase = screen.getByText(ceQueDisentLesCases(true, true, ARTICLES_EXPORTES, ADRESSES_RECEPTION_EXPORTEES, CONTACTS_EXPORTES, IMPORT_CONTACTS_EXPORTE, PARAMETRES_FACTURATION_EXPORTES, CHANGEMENT_DE_RIB_EXPORTE, LOGO_DES_FACTURES_EXPORTE, BASCULE, SIMULATION_VENTES_FACTUREES_EXPORTEE, DEVIS_EXPORTES))
    expect(phrase.textContent).toContain(typo('« Ventes » ouvre au client « Mes ventes », où il lit ses ventes'))
    expect(phrase.textContent).toContain('avec ce que le cabinet y a écrit (notes et motifs)')
    expect(phrase.textContent).toContain(typo('et, avec « Ventes », désigner celui qui prouve un encaissement.'))
    // Depuis l'étape P9, la banque a son écran : « Ma banque ».
    expect(phrase.textContent).toContain(typo('« Banque » ouvre au client « Ma banque »'))
    expect(screen.queryByText(/cocher une case ne change pas|Cocher « Ventes » ne change pas/)).toBeNull()
  })
})

// LE PREMIER JOUR D'UN CABINET NEUF (parcoursDuCabinetNeuf.mjs, 19/12/2026) : au socle seul, « Donner un accès client » ne promet ni la case
// « Banque » (module « Espace client de gestion ») ni la simulation (« Tenue et déclarations »), qu'aucun écran ne lui offre ; tout ouvert,
// la phrase d'hier.
describe('AccesTab — ce que donne un accès, sous les modules du cabinet', () => {
  const monter = (ouverts: readonly ModuleOptionnel[]) => render(
    <ModulesFournis etat={{ etat: 'lus', ouverts }}>
      <AccesTab dossierId="d1" dossierNom="Cabinet Martin" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} />
    </ModulesFournis>,
  )
  it('au socle seul, ni « Banque » ni la simulation', async () => {
    faux.lignes = []
    monter([])
    const phrase = await screen.findByText(/^Avec son accès/)
    expect(phrase.textContent).toBe(typo(ceQueDonneUnAccesSousLesModules(true, false, false)))
    expect(phrase.textContent).not.toMatch(/Banque|simulation/)
    expect(phrase.textContent).toContain('dépose ses pièces et ses documents')
  })
  it('tout ouvert, la phrase d’hier', async () => {
    faux.lignes = []
    monter(TOUS_LES_MODULES)
    expect((await screen.findByText(/^Avec son accès/)).textContent).toBe(typo(CE_QUE_DONNE_UN_ACCES))
  })
})
