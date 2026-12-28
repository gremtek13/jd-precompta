import { createHash } from 'node:crypto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FacturesTab from './FacturesTab'
import { facture as factureCii, SIRET_VENDEUR } from '../../test/facturesCii'
import { NON_BASCULE } from '../../test/factures'
import { motsDuCabinet } from '../../lib/espaceVentes'
import { DRAPEAU_DES_REPRISES_AU_CLIENT } from '../../lib/reprisesAuClient'
import { DOSSIER_DU_CABINET_PREVU } from '../../lib/dossierDuCabinet'
import {
  REFUS_FINALE_ACOMPTE_EN_BROUILLON, refusAcompteRepris, refusCumulDesAcomptes,
} from '../../lib/acomptesDesFactures'
import { gesteDeLigne, gesteDeLigneOuNull } from '../../test/menuDeLigne'
import { espionnerLesOnglets } from '../../test/ongletsOuverts'

// La section « Factures de l'ancien logiciel » (A8d2b) se monte dans l'onglet du cabinet depuis que
// `IMPORT_DES_FACTURES_OFFERT` est levé (11/11/2026) ; elle lit l'import et demande la session. Ces cas jugent le reste de
// l'onglet, celui d'avant : la section ne rend rien ici, éprouvée seule par ImportDesFactures.test.tsx, et son câblage par
// FacturesTab.test.tsx.
vi.mock('./ImportDesFactures', () => ({ default: () => null }))
// Les lettres de mission que l'onglet lit à l'ouverture du formulaire (lib/mandatDeFacturation.ts, OEC-033) : hors de ce
// test, un cabinet sans dossier du cabinet désigné, l'avis se tait. Leurs cas : mandatDeFacturation.test.ts et
// FactureFormModal.test.tsx.
vi.mock('../../lib/lettresDeMissionLecture', async (original) => ({
  ...(await original<typeof import('../../lib/lettresDeMissionLecture')>()),
  lireLesMissionsDuClient: (dossierClientId: string) => Promise.resolve({ etat: 'sansDossierDuCabinet', dossierClientId }),
}))
// Les cartes des honoraires du dossier du cabinet (ligne 47, LM7 et LM8, en production depuis le 12/11/2026) lisent sa
// désignation : ce dossier n'est pas celui du cabinet, et elles ne rendent rien. Leur lecture et leurs cartes ont leurs tests
// (dossierDuCabinetLecture.test.ts, HonorairesAFacturerCard.test.tsx, DepotDesHonorairesCard.test.tsx).
vi.mock('../../lib/dossierDuCabinetLecture', async (original) => ({
  ...(await original<typeof import('../../lib/dossierDuCabinetLecture')>()),
  useDesignationDuDossier: (dossierId: string) => ({ etat: 'lue', dossierId, dossierActuel: null }),
}))

// LA FACTURE D'ACOMPTE ET LA FINALE DANS L'ONGLET DES FACTURES (étape P5b5b), avec le VRAI onglet, son formulaire et sa
// fenêtre d'avoir, et un faux client qui APPLIQUE les filtres, projette les colonnes demandées et annonce un compte. Ce que
// ces cas gardent, dans les deux espaces : le drapeau baissé, l'onglet d'hier au caractère près et aucune colonne neuve
// nommée ; levé, la marque « Acompte » ou « Finale » et la recherche qui la trouve ; le brouillon d'un acompte sans retouche
// de ses lignes, qui repartent telles quelles ; la validation refusée avant le clic ; la confirmation d'une finale et sa
// reprise envoyée, deux clics du même `act` n'écrivant qu'une fois ; l'avoir d'un acompte refusé tant que la finale le
// reprend, permis une fois celle-ci créditée en entier ; une lecture refusée qui n'offre rien. Données FICTIVES.

const faux = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  lectures: [] as { table: string; colonnes: string }[],
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  // Une table dont toute lecture est refusée.
  refusee: null as string | null,
  acomptes: false,
  // Le drapeau des relances (C5, levé le 08/11/2026), baissé ICI : les empreintes d'hier ont été relevées avant la relance,
  // et ce fichier ne juge pas la relance (FacturesTab.relances.test.tsx la joue dans ses deux états).
  relances: false,
  // Ce que `reprise_de_la_facture` rend (A8C6-Q1) : une valeur, ou un refus.
  reprise: null as { data: unknown; error: { message: string } | null } | null,
  // Les liens signés demandés au stockage (FACT-REPRISE-Q1 : l'original d'une facture reprise).
  signes: [] as { seau: string; chemin: string }[],
}))

vi.mock('../../lib/relances', async (original) => ({
  ...(await original<typeof import('../../lib/relances')>()),
  get RELANCES_EXPORTEES() { return faux.relances },
}))

vi.mock('../../lib/devis', async (original) => ({
  ...(await original<typeof import('../../lib/devis')>()),
  get ACOMPTES_PREVUS() { return faux.acomptes },
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatOr } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  return {
    supabase: {
      rpc: async (nom: string, args: Record<string, unknown>) => {
        faux.appels.push({ nom, args })
        await Promise.resolve()
        if (nom === 'reprise_de_la_facture' && faux.reprise) return faux.reprise
        if (nom === 'enregistrer_facture') return { data: [{ facture_id: args.p_facture_id ?? 'f-neuve', numero: args.p_valider ? 'F2026-0099' : null }], error: null }
        return { data: null, error: { message: `Appel non attendu : ${nom}` } }
      },
      storage: {
        from: (seau: string) => ({
          createSignedUrl: async (chemin: string) => {
            faux.signes.push({ seau, chemin })
            return { data: { signedUrl: `https://stockage.invalid/${chemin}` }, error: null }
          },
        }),
      },
      functions: {
        invoke: async (nom: string, options: { body: Record<string, unknown> }) => {
          if (nom === 'plateforme-agreee' && options.body.action === 'statut') return { data: { connexion: null }, error: null }
          if (nom === 'superpdp-credentials' && options.body.action === 'status') return { data: { configured: false }, error: null }
          throw new Error(`Appel non attendu : ${nom}`)
        },
      },
      from: (table: string) => {
        if (!(table in faux.tables)) throw new Error(`Table non attendue dans ce test : ${table}`)
        const predicats: Predicat[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        let liste = '*'
        const partir = () => {
          faux.lectures.push({ table, colonnes: liste })
          if (faux.refusee === table) return { data: null, error: { message: 'permission denied' }, count: null }
          const colonnes = liste === '*' ? null : liste.split(',').map((x) => x.trim()).filter((x) => !x.includes('('))
          const toutes = filtrer(faux.tables[table], predicats)
          const rendu = toutes.slice(debut, fin + 1).map((l) => (colonnes ? Object.fromEntries(colonnes.map((k) => [k, l[k]])) : l))
          return { data: rendu, error: null, count: toutes.length }
        }
        const c: Record<string, unknown> = {}
        Object.assign(c, {
          select: (l?: string) => { liste = l ?? '*'; return c },
          eq: (colonne: string, valeur: unknown) => {
            predicats.push(colonne === 'factures_emises.dossier_id'
              ? (l) => faux.tables.factures_emises.some((f) => f.id === l.facture_id && f.dossier_id === valeur)
              : predicatEq(colonne, valeur))
            return c
          },
          in: (colonne: string, valeurs: unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return c },
          or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          maybeSingle: () => Promise.resolve().then(partir).then((r) => ({ data: r.data?.[0] ?? null, error: r.error })),
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve().then(partir).then(suite, echec),
        })
        return c
      },
    },
  }
})

// Un devis de 1 000 € HT à 20 % ; son acompte validé de 300 € HT (F2026-0010), et sa finale en brouillon qui le reprend. Un
// second devis et son acompte en brouillon de 200 € HT. Une facture ordinaire validée.
const DEVIS = [
  { id: 'dv1', dossier_id: 'd1', numero: 'D2026-0001', lignes: [{ designation: 'Mission fictive', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }] },
  { id: 'dv2', dossier_id: 'd1', numero: 'D2026-0002', lignes: [{ designation: 'Audit fictif', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }] },
]
const ligne = (id: string, factureId: string, ordre: number, designation: string, quantite: number, prix: number, reprise: string | null = null) => ({
  id, facture_id: factureId, ordre, designation, quantite, prix_unitaire_ht: prix, taux_tva: 20, remise_centimes: null, unite: 'C62', reference: null,
  article_id: null, nature: null, reprise_facture_id: reprise,
})
const base = (id: string, lignes: { quantite: number; prix_unitaire_ht: number }[], p: Record<string, unknown>) => ({
  ...factureCii(lignes.map((l, i) => ({ ordre: i, designation: 'x', taux_tva: 20, ...l })), {
    id, date_emission: '2026-10-10', emetteur_nom: 'Atelier fictif', emetteur_adresse: '1 rue Fictive', tiers_nom: 'Client Fictif SAS',
  }),
  acompte: false, date_versement_acompte: null, contact_id: null, ...p,
})
const ACOMPTE = () => base('fa1', [{ quantite: 1, prix_unitaire_ht: 300 }], { numero: 'F2026-0010', acompte: true, date_versement_acompte: '2026-10-05' })
const FINALE = (p: Record<string, unknown> = {}) =>
  base('ff1', [{ quantite: 1, prix_unitaire_ht: 1000 }, { quantite: -1, prix_unitaire_ht: 300 }], { numero: null, statut: 'brouillon', date_emission: '2026-10-20', validated_at: null, ...p })
const BROUILLON_D_ACOMPTE = (prix = 200) => base('fb2', [{ quantite: 1, prix_unitaire_ht: prix }], { numero: null, statut: 'brouillon', acompte: true, validated_at: null })
const ORDINAIRE = () => base('f1', [{ quantite: 1, prix_unitaire_ht: 500 }], { numero: 'F2026-0001', date_emission: '2026-10-01', tiers_nom: 'Client Ordinaire SARL' })
const lienDe = (id: string, devis: string, factureId: string, role: string, cree_le = '2026-10-10T08:00:00Z') =>
  ({ id, dossier_id: 'd1', devis_id: devis, facture_id: factureId, cree_le, role })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // 10 h UTC : le 4 novembre dans les quatre fuseaux de `test:fuseaux` (23 h à Auckland, 5 h à New York). À 11 h UTC, il
  // était déjà minuit le 5 à Auckland, et la fenêtre d'avoir, qui affiche la date du jour, changeait d'empreinte.
  vi.setSystemTime(new Date('2026-11-04T10:00:00Z'))
  faux.acomptes = false
  faux.relances = false
  faux.lectures = []
  faux.appels = []
  faux.refusee = null
  faux.reprise = null
  faux.tables = {
    dossiers: [{
      id: 'd1', cabinet_id: 'c1', nom: 'Atelier fictif', siret: SIRET_VENDEUR, adresse: '1 rue Fictive', statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false,
      denomination_imprimee: 'Atelier fictif SAS', forme_juridique: '5710', capital: null, rcs_ville: null, mentions_identite: null,
      mode_comptable: 'tresorerie',
    }],
    // Le nom du cabinet, que la validation du cabinet fige comme mandataire (P4) : lu avec le dossier ; et, depuis LM1 (en
    // production le 12/11/2026), le dossier qu'il désigne comme le sien — aucun ici.
    cabinets: [{ id: 'c1', nom: 'Cabinet Fictif', dossier_du_cabinet: null }],
    factures_emises: [ORDINAIRE(), ACOMPTE(), FINALE(), BROUILLON_D_ACOMPTE()],
    facture_lignes: [
      ligne('lo', 'f1', 0, 'Conseil fictif', 1, 500),
      ligne('la1', 'fa1', 0, 'Acompte de 30 % sur le devis D2026-0001', 1, 300),
      ligne('lf1', 'ff1', 0, 'Mission fictive', 1, 1000),
      ligne('lf2', 'ff1', 1, 'Reprise de l’acompte F2026-0010 du 10/10/2026', -1, 300, 'fa1'),
      ligne('lb1', 'fb2', 0, 'Acompte de 20 % sur le devis D2026-0002', 1, 200),
    ],
    devis: DEVIS.map((d) => ({ ...d })),
    devis_factures: [lienDe('l1', 'dv1', 'fa1', 'acompte'), lienDe('l2', 'dv1', 'ff1', 'finale', '2026-10-20T08:00:00Z'), lienDe('l3', 'dv2', 'fb2', 'acompte')],
    transmissions_factures: [],
    facture_superpdp_events: [],
    encaissements_factures: [],
    encaissements_factures_taux: [],
    transmissions_encaissements: [],
    statuts_factures_recus: [],
    lignes_bancaires: [],
    reglements_groupes: [],
    pieces: [],
    memberships: [],
    articles: [],
    contacts: [],
    parametres_facturation: [],
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function monter(espace: 'cabinet' | 'client') {
  const commun = {
    dossierId: 'd1', dossierNom: 'Atelier fictif', dossierSiret: SIRET_VENDEUR, dossierAdresse: '1 rue Fictive',
    statutTva: 'redevable' as const, articleExoneration: null, numeroTvaAttribue: false, tvaSurDebits: false,
  }
  const rendu = render(espace === 'client'
    ? <FacturesTab reglageDesVentes={NON_BASCULE} espace="client" banque={false} {...commun} />
    : <FacturesTab reglageDesVentes={NON_BASCULE} espace="cabinet" compteCaisse="530000" onAdresseUpdated={() => {}} {...commun} />)
  await screen.findByText('F2026-0001')
  return rendu
}

const ligneDe = (texte: string) => screen.getAllByRole('row').find((r) => r.textContent?.includes(texte)) as HTMLElement
const lignesBrouillon = () => screen.getAllByRole('row').filter((r) => r.textContent?.includes('Brouillon'))
// LE TRI PAR UN CLIC SUR L'EN-TÊTE (16/11/2026) est venu après ces empreintes, et pour toutes les factures : il est retiré
// du rendu avant l'empreinte — l'en-tête rendu à son texte, le sélecteur « Trier par » ôté —, et ce qui reste se compare
// au rendu d'hier au caractère près. Une retouche du tri qui laisserait une trace ailleurs changerait encore l'empreinte.
const sansLeTri = (html: string) => html
  .replace(/<th aria-sort="none"><button type="button" class="tri-en-tete">(.*?)<\/button><\/th>/g, '<th>$1</th>')
  .replace(/<label class="tri-replie"><span>Trier par<\/span><select>.*?<\/select><\/label>/g, '')
// LES FENÊTRES DE LA VENTE EN DIALOGUES (02/12/2026, lib/focusApresGeste.ts) sont venues après elles aussi : leur rôle, `aria-modal`,
// le lien vers leur titre, l'identifiant et le `tabindex` du titre qui prend le focus sont retirés avant l'empreinte — rien d'autre.
const sansLeDialogue = (html: string) => html
  .replace(/ role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-[a-z]+"/g, '')
  .replace(/<h2 id="fenetre-vente-[a-z]+"( style="[^"]*")?( tabindex="-1")?>/g, '<h2$1>')
// LE CABINET SE VOUVOIE (02/12/2026, relevé en jouant la démonstration à l'écran) : les deux phrases de l'onglet qui le tutoyaient
// (« corrige une erreur », « si tu préfères l'envoyer toi-même ») sont rendues à leurs mots d'hier avant l'empreinte — rien d'autre ;
// le client, lui, les lit inchangées.
const sansLeVouvoiement = (html: string) => html
  .replace('corrigez une erreur par une facture', 'corrige une erreur par une facture')
  .replace('si vous préférez l\'envoyer vous-même', 'si tu préfères l\'envoyer toi-même')
// LE NUMÉRO QUI NE SE COUPE PAS AU TIRET (03/12/2026, relevé en jouant la démonstration à l'écran : « M2026- » puis « 0040 » sur deux lignes) :
// son texte est enveloppé d'un `span` en `white-space: nowrap` ; il est ôté avant l'empreinte — rien d'autre.
const sansLeNumeroInsecable = (html: string) => html
  .replace(/(<td data-libelle="Numéro"><div>)<span style="white-space: nowrap;">([^<]*)<\/span>/g, '$1$2')
// LA RELECTURE DE L'ESPACE CLIENT À 390 PX (04/12/2026) : l'aide du champ de recherche raccourcie (elle se coupait), et « Super PDP »
// nommé « ta plateforme partenaire » au client ; rendus à leurs mots d'hier avant l'empreinte — rien d'autre.
const sansLaRelectureA390 = (html: string) => html
  .replaceAll('Numéro, client ou montant…', 'Rechercher un numéro, un client, un montant…')
  .replace('ou ta plateforme partenaire (Super PDP) —', 'ou Super PDP —')
  .replace('Ta plateforme partenaire (Super PDP) : reliée à ton activité.', 'Super PDP : relié à ton activité.')
  .replace('Ta plateforme partenaire (Super PDP) : pas reliée à ton activité. Relie-la si', 'Super PDP : pas relié à ton activité. Relie-le si')
  .replace('Ta plateforme partenaire (Super PDP) : ', 'Super PDP : ')
// LIB-Q1 (04/12/2026) : « ta société » est devenu « ton activité » dans l'espace client ; rendu à ses mots d'hier avant l'empreinte.
const sansLeMotActivite = (html: string) => html
  .replaceAll('Ton activité', 'Ta société')
  .replaceAll('ton activité', 'ta société')
const empreinte = (html: string) => createHash('sha256').update(sansLeMotActivite(sansLaRelectureA390(sansLeVouvoiement(sansLeDialogue(sansLeNumeroInsecable(sansLeTri(html))))))).digest('hex')
const texte = (el: Element) => (el.textContent ?? '').replace(/\s/g, ' ')
const sansMotsDuCabinet = (espace: 'cabinet' | 'client', t: string) => {
  if (espace === 'client') expect(motsDuCabinet(t)).toEqual([])
}
// Le formulaire ouvert sur un brouillon, ses lectures revenues (le bouton de validation n'attend plus).
async function ouvrirLeBrouillon(montant: string) {
  fireEvent.click(lignesBrouillon().find((r) => texte(r).includes(montant)) as HTMLElement)
  await screen.findByRole('button', { name: /Valider la facture/ })
  await vi.waitFor(() => expect(screen.queryByText(/Chargement…/)).toBeNull())
}

// Les empreintes du rendu, drapeau baissé, relevées sur le code d'AVANT l'étape P5b5b (commit 76a3631) : la liste, le
// formulaire ouvert sur le brouillon d'acompte, et la fenêtre d'avoir de l'acompte validé : ceux d'hier, au caractère près.
// Le formulaire relevé de nouveau le 06/11/2026 (A7B-Q3) : la facture à une entreprise offre le numéro du bon de commande,
// et les deux rendus d'avant et d'après ne diffèrent que de ce champ (son libellé et sa saisie), comparés balise par balise.
// Relevées de nouveau le 03/12/2026 : l'ordre d'origine de la liste devenu total (lib/ordreDesFactures.ts, la date puis le
// numéro décroissants) ne change que l'ordre des lignes — sans lui, les six empreintes d'avant se retrouvaient à l'identique.
// Les trois du client relevées de nouveau le 03/12/2026 : les boutons « Réessayer » de ses connexions portent chacun leur aria-label.
// Les six relevées de nouveau le 04/12/2026 : les gestes secondaires d'une ligne rangés sous son menu « … » (`MenuDeLigne`), la liste change, et avec elle les deux autres rendus ;
// puis de nouveau le même jour, après d5b48259 (les gestes dans une rangée interne `.gestes-ligne`, la cellule `td-boutons`) :
// le balisage seul — le menu « … » fermé ne rend que son bouton, inchangé.
// Les quatre du formulaire et de l'avoir relevées de nouveau le 18/12/2026 (relecture du commit des saisies numériques), comparées
// balise par balise au rendu d'avant : chaque `ChampNombre` porte son repère `data-champ-nombre`, et le taux de TVA d'une ligne
// (TAUX_DE_TVA, positif) reçoit le clavier décimal ; rien d'autre ne change.
// Les six relevées de nouveau le 28/12/2026, comparées balise par balise au rendu de 8b18c9db0 : « En savoir plus » dit le geste
// « Avoir » du menu « … » et la série des avoirs de qui valide (MA<année>- au cabinet, A<année>- au client ; mes-ventes#1), la
// fenêtre de l'avoir nomme la même série, et le formulaire, son brouillon daté vingt-cinq jours avant « aujourd'hui », porte l'avis
// de la date d'émission passée (FACT-ANTIDATE-Q1 (B)) ; rien d'autre ne change.
const RENDU_D_HIER: Record<'cabinet' | 'client', { liste: string; formulaire: string; avoir: string }> = {
  cabinet: {
    liste: '8b26f012463bc72f8d39e397c8a003da43e81264b51e1e7f4818d081fbb1b612',
    // Relevée le 10/12/2026 : la 42 en production (311), `REMISES_DES_LIGNES_PREVUES` levé, le formulaire porte la remise de chaque
    // ligne (RL2) ; le drapeau des remises baissé, l'empreinte d'avant (27b13874…) revient.
    // Relevées le 18/12/2026 : quantité, prix, taux et remise d'une ligne sont des `ChampNombre` (textes que lib/saisieDecimale.ts
    // lit), plus des `type="number"` que le navigateur lisait dans sa langue — le formulaire et l'avoir changent de balises, rien d'autre.
    formulaire: 'ec412324e00e83e0cab97a4866ab3e98403ff7a9a9f354061d227958ae2c68a9',
    // Relevée le 12/12/2026 : l'avoir du cabinet vouvoie (« réduisez une quantité ou retirez une ligne », NEUF4-Q1 (A)) ; celui du client
    // reste tutoyé, son empreinte inchangée.
    avoir: 'aa086eca1710d9ae308bbbf4f0c12480da91fe29fddf05de3fbf4138c4665941',
  },
  client: {
    liste: 'e9cd7e4c834a5d2497b012c3be3937b74f5e8f77fe3702139988cf90b988c179',
    // Relevée le 05/12/2026 (VOC-Q1, suite) : le formulaire du client dit « non soumis à la TVA » là où il disait « non-assujetti », et son champ d'adresse électronique nomme « l'adresse que ton client t'a donnée ».
    // Relevée le 10/12/2026, de même (la remise de chaque ligne, RL2) ; le drapeau des remises baissé, c481f8b3… revient.
    // Relevées le 18/12/2026 : quantité, prix, taux et remise d'une ligne sont des `ChampNombre` (textes que lib/saisieDecimale.ts
    // lit), plus des `type="number"` que le navigateur lisait dans sa langue — le formulaire et l'avoir changent de balises, rien d'autre.
    formulaire: 'dcb37f906e9dada5a5b5b4100fc5fee3bacb994aff39dd890fe530e74d0d8504',
    avoir: 'c3e1c11954d7e9914d8014e5e9559c1eacdf65632a45d57f3db1e97594dcce5d',
  },
}

describe.each(['cabinet', 'client'] as const)('Acompte et finale dans l’onglet des factures — %s', (espace) => {
  it('le drapeau baissé : l’onglet, le formulaire et l’avoir d’hier au caractère près, aucune colonne neuve nommée', async () => {
    const { container } = await monter(espace)
    const liste = empreinte(container.innerHTML)
    await ouvrirLeBrouillon('240,00')
    const formulaire = empreinte(document.body.innerHTML)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(gesteDeLigne(ligneDe('F2026-0010'), 'Avoir'))
    await screen.findByRole('button', { name: 'Valider l\'avoir' })
    await vi.waitFor(() => expect(screen.queryByText(/Chargement…/)).toBeNull())
    const avoir = empreinte(document.body.innerHTML)
    expect({ liste, formulaire, avoir }).toEqual(RENDU_D_HIER[espace])
    expect(faux.lectures.map((l) => l.table)).not.toContain('devis')
    expect(faux.lectures.map((l) => l.table)).not.toContain('devis_factures')
    expect(faux.lectures.filter((l) => /\b(role|acompte|date_versement_acompte|reprise_facture_id|mode_comptable)\b/.test(l.colonnes))).toEqual([])
  })
})

describe.each(['cabinet', 'client'] as const)('Acompte et finale, drapeau levé — %s', (espace) => {
  beforeEach(() => { faux.acomptes = true })

  it('la marque « Acompte » ou « Finale » sur la ligne, et la recherche qui la trouve', async () => {
    await monter(espace)
    await vi.waitFor(() => expect(within(ligneDe('F2026-0010')).queryByText('Acompte')).not.toBeNull())
    expect(within(ligneDe('F2026-0001')).queryByText('Acompte')).toBeNull()
    expect(lignesBrouillon().filter((r) => within(r).queryByText('Finale'))).toHaveLength(1)
    fireEvent.change(screen.getByPlaceholderText('Numéro, client ou montant…'), { target: { value: 'facture finale' } })
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(1)
    fireEvent.change(screen.getByPlaceholderText('Numéro, client ou montant…'), { target: { value: 'acompte' } })
    expect(screen.getAllByRole('row').slice(1).map(texte).every((t) => t.includes('Acompte'))).toBe(true)
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(2)
  })

  it('le brouillon d’un acompte : ses lignes ne se retouchent pas, la date du versement se lit, il repart tel quel', async () => {
    faux.tables.factures_emises.find((f) => f.id === 'fb2')!.date_versement_acompte = '2026-10-03'
    await monter(espace)
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Acompte'))).toBe(true))
    await ouvrirLeBrouillon('240,00')
    const designation = screen.getByDisplayValue('Acompte de 20 % sur le devis D2026-0002') as HTMLInputElement
    expect(designation.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: '+ Ligne' })).toBeNull()
    expect(screen.queryByRole('button', { name: '✕' })).toBeNull()
    const note = screen.getByText(/Les lignes et les montants d’une facture d’acompte se calculent du devis/)
    sansMotsDuCabinet(espace, texte(note))
    expect(screen.getByText(/acompte versé le 03\/10\/2026/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' })) })
    const appel = faux.appels.find((a) => a.nom === 'enregistrer_facture')!
    expect(appel.args.p_lignes).toEqual([{
      designation: 'Acompte de 20 % sur le devis D2026-0002', quantite: 1, prix_unitaire_ht: 200, taux_tva: 20, unite: 'C62', reference: null,
      article_id: null, nature: null,
    }])
    expect((appel.args.p_facture as Record<string, unknown>).montant_ttc).toBe(240)
  })

  it('la validation d’un acompte qui dépasse le devis se refuse avant le clic, aux mots de la base', async () => {
    faux.tables.factures_emises = faux.tables.factures_emises.map((f) => (f.id === 'fb2' ? BROUILLON_D_ACOMPTE(1100) : f))
    faux.tables.facture_lignes = faux.tables.facture_lignes.map((l) => (l.id === 'lb1' ? { ...l, prix_unitaire_ht: 1100 } : l))
    await monter(espace)
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Acompte'))).toBe(true))
    await ouvrirLeBrouillon('1 320,00')
    const refus = refusCumulDesAcomptes('D2026-0002', 20)
    expect(screen.getByText(refus)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('la finale : sa reprise montrée et figée, la confirmation qui nomme l’acompte repris et le net, un seul envoi pour deux clics', async () => {
    await monter(espace)
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Finale'))).toBe(true))
    await ouvrirLeBrouillon('840,00')
    const reprise = screen.getByDisplayValue('Reprise de l’acompte F2026-0010 du 10/10/2026') as HTMLInputElement
    expect(reprise.disabled).toBe(true)
    expect((screen.getByDisplayValue('Mission fictive') as HTMLInputElement).disabled).toBe(false)
    // Une ligne retirable (celle du devis, grisée car seule) et aucune croix sur la reprise.
    expect(screen.getAllByRole('button', { name: '✕' })).toHaveLength(1)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const valider = screen.getByRole('button', { name: 'Valider la facture' })
    await act(async () => {
      fireEvent.click(valider)
      fireEvent.click(valider)
    })
    const question = confirmer.mock.calls[0][0] as string
    expect(question.replace(/\s/g, ' ')).toContain('C’est la FACTURE FINALE du devis D2026-0001. Elle reprend en déduction l’acompte '
      + 'F2026-0010 du 10/10/2026 (360,00 € TTC) : net à payer 840,00 € TTC.')
    sansMotsDuCabinet(espace, question)
    const appels = faux.appels.filter((a) => a.nom === 'enregistrer_facture')
    expect(appels).toHaveLength(1)
    expect(appels[0].args.p_valider).toBe(true)
    expect((appels[0].args.p_lignes as Record<string, unknown>[])[1]).toMatchObject({ quantite: -1, prix_unitaire_ht: 300, reprise_facture_id: 'fa1' })
  })

  it('la finale d’un devis dont un acompte est en brouillon se refuse avant le clic', async () => {
    faux.tables.devis_factures.push(lienDe('l4', 'dv1', 'fb2', 'acompte'))
    faux.tables.devis_factures = faux.tables.devis_factures.filter((l) => l.id !== 'l3')
    await monter(espace)
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Finale'))).toBe(true))
    await ouvrirLeBrouillon('840,00')
    expect(screen.getByText(REFUS_FINALE_ACOMPTE_EN_BROUILLON)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('l’avoir d’un acompte : refusé tant que la finale validée le reprend, permis une fois la finale créditée en entier', async () => {
    faux.tables.factures_emises = faux.tables.factures_emises.map((f) => (f.id === 'ff1'
      ? FINALE({ numero: 'F2026-0020', statut: 'validee', validated_at: '2026-10-20T09:00:00Z' }) : f))
    await monter(espace)
    await vi.waitFor(() => expect(within(ligneDe('F2026-0010')).queryByText('Acompte')).not.toBeNull())
    fireEvent.click(gesteDeLigne(ligneDe('F2026-0010'), 'Avoir'))
    const valider = await screen.findByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement
    await vi.waitFor(() => expect(screen.getByText(refusAcompteRepris('F2026-0010', 'F2026-0020'))).toBeTruthy())
    expect(valider.disabled).toBe(true)
    expect((screen.getByDisplayValue('Acompte de 30 % sur le devis D2026-0001') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
  })

  it('l’avoir d’un acompte dont la finale est créditée en entier : permis, un seul envoi pour deux clics', async () => {
    faux.tables.factures_emises = faux.tables.factures_emises.map((f) => (f.id === 'ff1'
      ? FINALE({ numero: 'F2026-0020', statut: 'validee', validated_at: '2026-10-20T09:00:00Z' }) : f))
    faux.tables.factures_emises.push(base('av1', [{ quantite: 1, prix_unitaire_ht: 1000 }, { quantite: -1, prix_unitaire_ht: 300 }], {
      numero: 'A2026-0001', type: 'avoir', facture_origine_id: 'ff1', date_emission: '2026-10-25', montant_ht: -700, montant_tva: -140, montant_ttc: -840,
    }))
    await monter(espace)
    await vi.waitFor(() => expect(within(ligneDe('F2026-0010')).queryByText('Acompte')).not.toBeNull())
    fireEvent.click(gesteDeLigne(ligneDe('F2026-0010'), 'Avoir'))
    const valider = await screen.findByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement
    await vi.waitFor(() => expect(valider.disabled).toBe(false))
    sansMotsDuCabinet(espace, texte(screen.getByText(/L’avoir d’une facture d’acompte la crédite en entier/)))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => {
      fireEvent.click(valider)
      fireEvent.click(valider)
    })
    const appels = faux.appels.filter((a) => a.nom === 'enregistrer_facture')
    expect(appels).toHaveLength(1)
    expect((appels[0].args.p_lignes as Record<string, unknown>[])).toMatchObject([{ quantite: -1, prix_unitaire_ht: 300 }])
  })

  it('une lecture des acomptes refusée : le bandeau le dit, aucun avoir ni aucun formulaire ne s’offre', async () => {
    faux.refusee = 'devis'
    await monter(espace)
    // Au client, le bandeau dit « affichés » et garde le motif en infobulle (PRAT-Q1 (A), 02/12/2026).
    await screen.findByText(/Les acomptes des devis n'ont pas pu être (lus|affichés) en entier/)
    // Refusé, le geste reste atteignable au clavier, sa raison écrite sous lui (`aria-disabled`, MenuDeLigne).
    const avoir = gesteDeLigne(ligneDe('F2026-0010'), 'Avoir')
    expect(avoir.getAttribute('aria-disabled')).toBe('true')
    expect(gesteDeLigne(ligneDe('F2026-0001'), 'Avoir').getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(lignesBrouillon()[0])
    expect(await screen.findByText(/Les acomptes des devis n’ont pas pu être lus/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Valider la facture' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer le brouillon' })).toBeNull()
    expect(faux.appels).toEqual([])
  })
})

// LE MANDAT DE FACTURATION DANS L'ONGLET (étape P4) : le cabinet lit UNE fois le nom du cabinet du dossier (`cabinets.nom` du
// `cabinet_id` du dossier, comme la base le lit en validant) et le passe aux fenêtres, dont la confirmation NOMME la mention que la
// facture imprimera ; refusée, la lecture retient la validation. Le client « Ventes » n'en lit rien. Même monde que ci-dessus.
describe('le mandat de facturation dans l’onglet (P4)', () => {
  beforeEach(() => { faux.acomptes = true })
  const ouvrirLaFinale = async () => {
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Finale'))).toBe(true))
    await ouvrirLeBrouillon('840,00')
  }

  it('le cabinet : le nom du cabinet DU dossier est lu, et la confirmation de validation nomme la mention', async () => {
    faux.tables.cabinets.push({ id: 'c2', nom: 'Autre Cabinet', dossier_du_cabinet: null })
    await monter('cabinet')
    await ouvrirLaFinale()
    expect(faux.lectures.filter((l) => l.table === 'cabinets'))
      .toEqual([{ table: 'cabinets', colonnes: DOSSIER_DU_CABINET_PREVU ? 'nom, dossier_du_cabinet' : 'nom' }])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider la facture' })) })
    expect(confirmer.mock.calls[0][0]).toContain('– la mention « Facture établie par Cabinet Fictif au nom et pour le compte de Atelier fictif SAS »')
    expect(confirmer.mock.calls[0][0]).not.toContain('Autre Cabinet')
    expect(faux.appels).toEqual([])
  })

  it('la lecture du cabinet refusée : la validation n’est pas offerte, l’écran le dit, le brouillon s’enregistre', async () => {
    faux.refusee = 'cabinets'
    await monter('cabinet')
    await vi.waitFor(() => expect(lignesBrouillon().some((r) => within(r).queryByText('Finale'))).toBe(true))
    fireEvent.click(lignesBrouillon().find((r) => texte(r).includes('840,00')) as HTMLElement)
    await screen.findByRole('button', { name: /Valider la facture/ })
    expect(await screen.findByText(/Le nom du cabinet, que la facture imprimera comme celui qui l’établit, n’a pas pu être lu/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('le client « Ventes » : ni le cabinet ni le dossier ne sont lus pour le mandat, et la confirmation n’en dit rien', async () => {
    await monter('client')
    await ouvrirLaFinale()
    expect(faux.lectures.map((l) => l.table)).not.toContain('cabinets')
    expect(faux.lectures.filter((l) => l.colonnes === 'cabinet_id')).toEqual([])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider la facture' })) })
    expect(confirmer.mock.calls[0][0]).not.toContain('Facture établie par')
  })
})

// L'AVOIR D'UNE FACTURE REPRISE (étape A8c6) : la liste offre « Avoir » sur une facture de l'ancien logiciel, et la fenêtre dit,
// avant le clic, un document de l'application, sa série et ce qu'il fige ; une date d'avant la reprise des factures se refuse
// aux mots de la base, le bouton grisé.
describe.each(['cabinet', 'client'] as const)('L’avoir d’une facture reprise, dans l’onglet — %s', (espace) => {
  beforeEach(() => {
    faux.tables.dossiers[0].reprise_des_factures_le = '2026-11-01'
    faux.tables.factures_importees = []
    faux.tables.factures_emises.push(base('r1', [{ quantite: 1, prix_unitaire_ht: 100 }], {
      numero: 'ANC-0042', statut: 'importee', date_emission: '2026-06-15', validated_at: null, emetteur_nom: null,
      emetteur_siret: null, emetteur_adresse: null, tiers_nom: 'Client Repris SARL',
    }))
    faux.tables.facture_lignes.push(ligne('lr', 'r1', 0, 'Conseil repris', 1, 100))
  })

  // Relecture adverse du 12/12/2026 : la ligne d'une facture reprise (statut « importee ») se disait « Brouillon », et un clic
  // sur elle ouvrait le FORMULAIRE d'un brouillon — « Valider la facture » offert sur une facture de l'ancien logiciel. Elle
  // n'est pas un brouillon : la ligne dit « Reprise », et le clic n’ouvre rien : ses gestes restent sous « … ».
  it('la ligne d’une reprise se dit « Reprise », jamais « Brouillon », et son clic n’ouvre pas le formulaire d’un brouillon', async () => {
    await monter(espace)
    const ligne = ligneDe('ANC-0042')
    expect(ligne.textContent).not.toMatch(/Brouillon/)
    expect(ligne.textContent).toMatch(/Reprise/)
    await act(async () => { fireEvent.click(ligne) })
    expect(screen.queryByRole('button', { name: 'Valider la facture' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Enregistrer le brouillon/ })).toBeNull()
  })

  // FACT-REPRISE-Q1 (A) : au cabinet, le clic sur la ligne d'une reprise ouvre l'ORIGINAL de l'ancien logiciel, conservé dans le
  // seau des ventes, par lib/apercu.ts — le chemin jugé contre son dossier ; un original absent se dit ; le client n'ouvre rien.
  it('le clic sur la ligne d’une reprise ouvre son original au cabinet, par le seau des ventes ; rien chez le client', async () => {
    faux.signes = []
    faux.tables.factures_importees = [{ facture_id: 'r1', dossier_id: 'd1', import_id: 'i1', rang: 1, fichier_chemin: 'd1/imports/i1/abc.pdf' }]
    // Le nombre de lectures de l'original À L'INSTANT où l'onglet s'ouvre : il doit précéder la lecture de ce clic.
    const lecturesDeLOriginal = () => faux.lectures.filter((l) => l.table === 'factures_importees' && /fichier_chemin/.test(l.colonnes)).length
    const onglets = espionnerLesOnglets(lecturesDeLOriginal)
    await monter(espace)
    const ligne = ligneDe('ANC-0042')
    const avantLeClic = lecturesDeLOriginal()
    await act(async () => { fireEvent.click(ligne) })
    if (espace === 'client') {
      expect(faux.signes).toEqual([])
      expect(onglets.appels).toEqual([])
      expect(ligne.className).not.toMatch(/clickable/)
      return
    }
    await vi.waitFor(() => expect(onglets.adresses()).toHaveLength(1))
    expect(faux.signes).toEqual([{ seau: 'ventes', chemin: 'd1/imports/i1/abc.pdf' }])
    // L'onglet s'ouvre vide dans le clic, AVANT la lecture de l'original (Safari iOS refuserait après), puis reçoit l'adresse.
    expect(onglets.appels).toEqual([{ url: '', cible: '_blank', contexte: avantLeClic }])
    expect(lecturesDeLOriginal()).toBe(avantLeClic + 1)
    expect(onglets.adresses()).toEqual(['https://stockage.invalid/d1/imports/i1/abc.pdf'])
    // Un chemin hors du dossier ne part pas au stockage.
    faux.tables.factures_importees = [{ facture_id: 'r1', dossier_id: 'd1', import_id: 'i1', rang: 1, fichier_chemin: 'd2/imports/i1/abc.pdf' }]
    await act(async () => { fireEvent.click(ligne) })
    expect(await screen.findByText(/n’est pas dans ce dossier/)).toBeTruthy()
    expect(faux.signes).toHaveLength(1)
    // L'onglet réservé dans le clic s'est refermé, sans adresse.
    await vi.waitFor(() => expect(onglets.refermes()).toBe(1))
    // Un import qui n'a pas gardé l'original : la phrase, rien d'ouvert.
    faux.tables.factures_importees = [{ facture_id: 'r1', dossier_id: 'd1', import_id: 'i1', rang: 1, fichier_chemin: null }]
    await act(async () => { fireEvent.click(ligne) })
    expect(await screen.findByText(/n’a pas d’original conservé/)).toBeTruthy()
    await vi.waitFor(() => expect(onglets.refermes()).toBe(2))
    expect(onglets.adresses()).toHaveLength(1)
  })

  it('« Avoir » sur la reprise ; la fenêtre dit sa série et ce qu’il fige ; une date d’avant la reprise se refuse', async () => {
    await monter(espace)
    const bouton = gesteDeLigne(ligneDe('ANC-0042'), 'Avoir')
    expect(bouton.getAttribute('title')).toMatch(/reprise de l’ancien logiciel/)
    fireEvent.click(bouton)
    await screen.findByRole('button', { name: 'Valider l\'avoir' })
    const avis = await screen.findByText(/ANC-0042 est reprise de l’ancien logiciel : cet avoir est un document de l’application/)
    await vi.waitFor(() => expect(texte(avis)).toMatch(/reprise des factures \(le 01\/11\/2026\)/))
    expect(texte(avis)).toMatch(espace === 'cabinet' ? /série des avoirs du cabinet/ : /ta série d’avoirs/)
    sansMotsDuCabinet(espace, texte(avis))
    await vi.waitFor(() => expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.change(screen.getByLabelText('Date d\'émission'), { target: { value: '2026-10-31' } })
    expect(screen.getByText(/son avoir se date du jour de la reprise des factures, le 01\/11\/2026, ou d'après/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(true)
  })
  // A8C6-Q1 (« L'offrir au client aussi ») : le drapeau de la migration `reprises_au_client` levé, le client lit ce que les
  // avoirs repris ont crédité par `reprise_de_la_facture` — le plafond se dit avant le clic, comme au cabinet par le registre.
  // Baissé, le client ne lit que la date, et la fenêtre dit que la base jugera le plafond.
  it('le plafond net des avoirs repris, dit avant le clic : au client par la fonction le drapeau levé', async () => {
    faux.tables.dossiers[0].reprise_des_factures_le = '2026-11-01'
    // 30 € déjà crédités par un avoir repris de l'ancien logiciel, sur une facture de 120 € TTC.
    faux.tables.factures_importees = [{ facture_id: 'ar1', dossier_id: 'd1', origine_id: 'r1' }]
    faux.tables.factures_emises.push(base('ar1', [{ quantite: -1, prix_unitaire_ht: 25 }], {
      numero: 'ANC-A-0007', type: 'avoir', statut: 'importee', date_emission: '2026-07-01', validated_at: null, montant_ttc: -30,
      // Un avoir repris cite sa facture par le registre (`factures_importees.origine_id`), jamais par `facture_origine_id`.
      facture_origine_id: null,
    }))
    // Les sept clés que la fonction rend depuis `recu_par_la_piece_citee` (A8Q5Q3-Q2, en production le 15/11/2026).
    faux.reprise = {
      data: {
        reprise_le: '2026-11-01', nature_operation: 'services', encaisse_avant_reprise_centimes: 0, encaisse_par_taux: [],
        credite_par_les_repris_centimes: 3000, credite_par_les_repris_par_taux: [{ taux: 20, ttc_centimes: 3000 }],
        recu_par_sa_piece_centimes: 0,
      },
      error: null,
    }
    for (const leve of [false, true]) {
      DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = leve
      faux.appels = []
      try {
        const { unmount } = await monter(espace)
        fireEvent.click(gesteDeLigne(ligneDe('ANC-0042'), 'Avoir'))
        await screen.findByRole('button', { name: 'Valider l\'avoir' })
        fireEvent.change(screen.getByLabelText('Date d\'émission'), { target: { value: '2026-11-02' } })
        const appelee = faux.appels.some((a) => a.nom === 'reprise_de_la_facture')
        if (espace === 'cabinet' || leve) {
          const dit = await screen.findByText(/D'autres avoirs ont déjà crédité/)
          expect(texte(dit)).toMatch(/crédité 30,00 € de cette facture : il en reste 90,00 € à créditer/)
          // L'avoir total (120 €) dépasse ce qui reste : refusé avant le clic, aux mots de la base.
          expect(screen.getByText(/Cet avoir créditerait 120,00 € : la facture ANC-0042 n'a plus que 90,00 € à créditer/)).toBeTruthy()
          expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(true)
          fireEvent.change(screen.getByDisplayValue('100'), { target: { value: '75' } })
          await vi.waitFor(() => expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(false))
          expect(appelee).toBe(espace === 'client')
        } else {
          // Le drapeau baissé, au client : la date seule, et la base jugera du plafond — ce que la fenêtre dit.
          const dit = await screen.findByText(/ne se lit pas ici : l’application refusera un avoir/)
          sansMotsDuCabinet(espace, texte(dit))
          expect(screen.queryByText(/D'autres avoirs ont déjà crédité/)).toBeNull()
          expect(appelee).toBe(false)
        }
        unmount()
      } finally {
        DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = false
      }
    }
  })

  it('la reprise refusée par la fonction (drapeau levé) : rien n’est offert, et la fenêtre le dit', async () => {
    faux.reprise = { data: null, error: { message: 'Accès refusé à ce dossier.' } }
    DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = true
    try {
      await monter(espace)
      fireEvent.click(gesteDeLigne(ligneDe('ANC-0042'), 'Avoir'))
      await screen.findByRole('button', { name: 'Valider l\'avoir' })
      if (espace === 'client') {
        // PRAT-Q1 (A) : au client, le motif de la base sort de la phrase pour l'infobulle.
        const dit = await screen.findByText(/ce que son avoir demande n’a pas pu être lu : l’avoir/)
        expect(texte(dit)).not.toMatch(/Accès refusé/)
        expect(dit.getAttribute('title')).toBe('Accès refusé à ce dossier.')
        sansMotsDuCabinet(espace, texte(dit))
        expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(true)
        fireEvent.click(screen.getByRole('button', { name: 'Valider l\'avoir' }))
        expect(faux.appels.some((a) => a.nom === 'enregistrer_facture')).toBe(false)
      } else {
        // Le cabinet lit le registre, jamais la fonction : rien de retenu.
        await vi.waitFor(() => expect((screen.getByRole('button', { name: 'Valider l\'avoir' }) as HTMLButtonElement).disabled).toBe(false))
        expect(faux.appels.some((a) => a.nom === 'reprise_de_la_facture')).toBe(false)
      }
    } finally {
      DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = false
    }
  })
  // L'ENCAISSEMENT D'UNE FACTURE REPRISE (A8C-Q1 ; migration `reprises_au_client`) : « Encaissements » ne s'offre sur une reprise
  // que le drapeau levé — la fenêtre lit alors ce que sa reprise porte, au cabinet comme au client « Ventes ».
  it('« Encaissements » sur la reprise : absent le drapeau baissé, offert levé', async () => {
    DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = false
    const { unmount } = await monter(espace)
    expect(gesteDeLigneOuNull(ligneDe('ANC-0042'), 'Encaissements')).toBeNull()
    unmount()
    DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = true
    try {
      await monter(espace)
      expect(gesteDeLigne(ligneDe('ANC-0042'), 'Encaissements')).toBeTruthy()
    } finally {
      DRAPEAU_DES_REPRISES_AU_CLIENT.REPRISES_AU_CLIENT_PREVUES = false
    }
  })
})
