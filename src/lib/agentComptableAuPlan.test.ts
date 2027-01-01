import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONTRATS, jouerScenario, type Contexte } from '../test/contratsFonctions'
import { ID, type Monde } from '../test/fonctionsEdge'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, PREFIXES_DECALES, ROLES_COMPTABLES } from './planComptable'

// L'ASSISTANT LIT LE PLAN DU DOSSIER (ligne 43, étape PC3b). L'étape est NEUTRE : aucun plan ne se règle avant PC4, et
// sous le plan par défaut ce que l'assistant compose et envoie au modèle — la consigne, la description des outils, chaque
// résultat d'outil — et ce qu'il répond doivent rester identiques au caractère près. La preuve, sur le modèle de
// fecAuPlan.test.ts : chaque scénario du contrat HTTP de l'assistant (src/test/contratsFonctions.ts), joué pour deux
// dossiers fictifs — un BNC en trésorerie, une société en engagement —, sous une horloge figée, et l'empreinte SHA-256 de
// tout ce qu'il a rendu, relevée sur dd14890, AVANT toute modification de l'assistant. Puis le plan décalé : la consigne
// nomme les comptes du dossier, et aucun de ceux du catalogue qu'il a déplacés ; et un plan illisible ferme l'assistant.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = CONTRATS.find((c) => c.slug === 'agent-comptable')!
// Les scénarios de l'inventaire (INV7) posent leur propre mode, que `bnc` et `societe` écraseraient : le contrat et
// agentComptableInventaire.test.ts les jugent. Les autres rendent, le drapeau de l'inventaire baissé, ce qu'ils rendaient.
// Ni ceux de l'inventaire (INV7), ni ceux des écritures libres (EL6), qui rejouent leur monde à eux, ni ceux du plafond qui ne
// valent que dans un état de `CONSOMMATION_TENUE_PAR_LA_FONCTION` (ASSIST-Q1 : le compteur que le navigateur tient, défaut
// connu la constante baissée ; la lecture des dossiers du cabinet ; le journal que la fonction tient), jugés par le contrat et
// par agentComptableConsommation.test.ts.
const SCENARIOS = contrat.scenarios.map((s) => s.nom)
  // Les deux scénarios du mur de 120 s (ASSIST1Q1-Q3, 29/11/2026) jouent l'horloge, pas le plan : hors de la preuve, dont les
  // empreintes restent celles d'avant.
  .filter((nom) => !nom.endsWith('(INV7)') && !nom.endsWith('(EL6)') && !nom.endsWith('(ASSIST-Q1)') && !nom.endsWith('(ASSIST1Q1-Q3)'))

/** Le BNC en trésorerie : le dirigeant au compte de l'exploitant, exonéré. */
function bnc(m: Monde) {
  const d = m.base.dossiers!.find((x) => x.id === ID.dossier)!
  Object.assign(d, { mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', assujetti_tva: false, statut_tva: 'exonere' })
}

/** La société en engagement : le dirigeant en compte courant d'associé, redevable de la TVA. */
function societe(m: Monde) {
  const d = m.base.dossiers!.find((x) => x.id === ID.dossier)!
  Object.assign(d, { mode_comptable: 'engagement', compte_notes_de_frais: '455000', assujetti_tva: true, statut_tva: 'redevable' })
}

/** Le plan décalé, réglé sur le dossier : chaque rôle sur un autre sous-compte, les préfixes des tiers aussi ; le compte du
 *  dirigeant suit son rôle (PC3-Q1 : la fonction qui réglera le plan le déplacera dans la même transaction). */
function decale(m: Monde) {
  const d = m.base.dossiers!.find((x) => x.id === ID.dossier)!
  d.compte_notes_de_frais = d.mode_comptable === 'engagement' ? PLAN_DECALE.associe : PLAN_DECALE.exploitant
  m.base.plan_comptable_dossier = ROLES_COMPTABLES.map((r) => ({
    dossier_id: ID.dossier, role: r.role, compte: PLAN_DECALE[r.role], libelle: null,
    prefixe_auxiliaire: (PREFIXES_DECALES as Record<string, string>)[r.role] ?? null, origine: 'cabinet',
  }))
}

async function rendu(nom: string, apres: (m: Monde) => void) {
  const scenario = contrat.scenarios.find((s) => s.nom === nom)!
  const { monde, r } = await jouerScenario(contrat, scenario, contexte, { apres })
  return { statut: r.statut, texte: r.texte, demandes: JSON.stringify(monde.notes.demandesAuModele ?? []) }
}

type Rendu = Awaited<ReturnType<typeof rendu>>
const sha = (texte: string) => createHash('sha256').update(texte).digest('hex')
const empreinte = (rendus: Record<string, Rendu>) => sha(JSON.stringify(SCENARIOS.map((nom) => [nom, rendus[nom]])))
const consigneDe = (x: Rendu) => {
  const demandes = JSON.parse(x.demandes) as { system?: unknown }[]
  return demandes.length > 0 ? String(demandes[0].system ?? '') : null
}

// Relevées sur dd14890 (l'assistant d'avant PC3b), sous l'horloge figée ci-dessous. Les deux premières relevées de nouveau
// le 11/11/2026 (A8C5B) : chaque scénario rejoué avant et après, et la seule différence est voulue — la description de
// resume_dossier, la phrase des factures reprises dans la consigne d'un dossier basculé, trois clés de resume_dossier à zéro
// sur un dossier basculé sans reprise, et trois scénarios neufs ; les deux consignes du plan par défaut sont inchangées.
// Les quatre relevées de nouveau le 19/11/2026 (EXP58-Q5, `CUMUL_REPRIS_PREVU` levé avec la migration collée) : la différence
// voulue est la lecture du registre (deux colonnes de plus, `cumul_repris` et `cumul_repris_au`) et la phrase de la consigne sur
// le plan continué ; les deux états de la constante se jouent dans agentComptableAmortissement.test.ts.
// Les quatre relevées de nouveau le même jour (EXP58-Q6, `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS` levé avec la migration collée,
// 243) : chaque scénario rejoué sur deux copies hors du dépôt, la constante de l'assistant à `false` puis à `true`, le faux
// `plan_du_dossier` rendant déjà le rôle `autres_impots` (src/test/rolesDeLaBase.ts). À `false`, les quatre empreintes d'avant
// (d0f11fae…, f43b6f30…, 987deaac…, 3a1cf12f…), à l'identique : le rôle de plus dans la réponse ne change rien. À `true`, une
// seule différence, voulue, dans la consigne des 73 demandes au modèle de chaque dossier (40 des 63 scénarios), et nulle part
// ailleurs (aucun statut, aucun résultat d'outil, aucune réponse) : la phrase de l'échéance de cotisation s'allonge de « ; sa part « autres impôts » — la contribution à la formation
// professionnelle et la CURPS que l'Urssaf appelle avec elle —, quand elle est saisie, va au 637800 (autres impôts), en BS sur
// la 2035 et non en BK, en trésorerie comme en engagement, et de même quand l'échéance est payée depuis le compte personnel ».
// La lecture du plan (le rôle exigé) et la colonne `montant_autres_impots` lue ne changent aucun rendu : aucune échéance du
// monde fictif ne porte de part. Les deux états de la constante se jouent dans agentComptableAutresImpots.test.ts.
// Les quatre relevées de nouveau le 24/11/2026 (EL6, les écritures libres de l'expert-comptable) : la source rejouée hors du
// dépôt sans ses trois différences voulues — l'outil `lister_ecritures_libres` offert, la phrase de la consigne sur l'écriture
// libre, celle de la description de `lister_ecritures` — rendait les quatre empreintes d'avant (eec4bec7…, 0d1cecda…, ac601d1b…,
// 07f8093d…), à l'identique : la clé et l'écriture embarquées que `lister_ecritures` lit de plus, et le bloc PIÈCES DE VENTE qui
// les juge, ne changent aucun rendu d'un monde sans écriture libre. Les deux états se jouent dans agentComptableEcrituresLibres.test.ts.
// Les deux premières relevées de nouveau le 27/11/2026 (MCB5g en production, 258 et 259 : `COMPTES_BANCAIRES_PREVUS` levé dans
// l'assistant) : chaque scénario rejoué, la constante de l'assistant à `false` puis à `true`, le faux PostgREST tenant la lecture
// de `comptes_bancaires` au jeton de l'appelant. À `false`, les quatre empreintes d'avant (f5ca6b6b…, fa609955…, 5fb275bc…,
// eb07415b…), à l'identique. À `true`, une seule différence, voulue : la phrase de la description de `lister_ecritures` sur la
// ligne qui éclate l'ouverture de la banque (« Celui d'une ligne qui éclate au 1er janvier l'ouverture … n'est pas transmis. »),
// 146 descriptions dans 80 des 126 rendus ; aucun statut, aucune réponse, aucun résultat d'outil, aucune consigne : le monde
// fictif ne porte aucun compte bancaire, et la sélection qui lit la source de l'ouverture n'y change rien. La copie du drapeau
// se garde dans agentComptableBanques.test.ts.
// Les deux premières relevées de nouveau le 27/11/2026 (ASSIST-Q1, le journal de consommation de l'assistant, derrière
// `CONSOMMATION_TENUE_PAR_LA_FONCTION` baissée) : le scénario « les dossiers du cabinet lus en partie », qui ne vaut que la
// constante baissée, porte désormais la marque « (ASSIST-Q1) » et sort de la liste — d'où le seul changement (761a6d44… et
// 7463002b… avant). La liste neuve rejouée sur la source d'avant le journal, extraite hors du dépôt, rend ces deux empreintes à
// l'identique : la constante baissée ne change rien de ce que l'assistant rend ni envoie. Levée, chaque scénario commun aux
// deux états rend la même chose (agentComptableConsommation.test.ts) : l'empreinte ne change pas à la levée.
// Les deux premières relevées de nouveau le 02/12/2026 (SECU5-Q1 (B), la recherche par tiers de `lister_pieces`) : la source
// rejouée avec la seule description d'avant du paramètre `tiers` rendait les quatre empreintes d'avant (dc4f72c4…, cfb70aa9…,
// 5fb275bc…, eb07415b…), à l'identique ; la seule différence, voulue, est donc cette description. Le motif échappé, le filtre
// par type d'un dossier de santé et la phrase `recherche_par_tiers` ne changent aucun rendu d'un monde fictif qui n'est pas de
// santé et dont aucun tiers cherché ne porte « % », « _ » ni une barre oblique inverse : agentComptableRechercheParTiers.test.ts
// les juge.
// Les deux premières relevées le 04/12/2026 (le motif d'une lecture partielle s'accorde : « 1 ligne lue sur 3 annoncées ») : la seule
// différence est cet accord, lu par l'assistant dans le texte d'une lecture partielle.
// Les quatre relevées de nouveau le 07/12/2026 (PARTND en production : `PART_NON_DEDUCTIBLE_PREVUE` levé dans l'assistant). La source
// d'avant la levée (les contrôles de PARTNDIA-Q3 compris, derrière la constante baissée) rendait les quatre empreintes d'avant
// (78e68ab0…, 257baf87…, 5fb275bc…, eb07415b…), à l'identique. Levée, 80 des 124 rendus changent, et de trois choses seules, voulues :
// la phrase de la consigne sur la part personnelle d'une pièce (146 fois), `part_personnelle: null` sur chaque pièce que
// `lister_pieces` rend (456 fois ; PARTNDIA-Q2 (A)), et `pieces_retenues_par_leur_part` à zéro dans `points_a_traiter` (72 fois ;
// PARTNDIA-Q3 (A)) — le monde fictif ne porte aucune part. Les deux états se jouent dans agentComptablePartsPersonnelles.test.ts.
// Les quatre relevées de nouveau le 07/12/2026 (la sortie d'un bien, ses quatre migrations en production : `ECRITURES_DES_SORTIES_PREVUES`
// levé dans l'assistant). La source à la constante baissée rendait les quatre empreintes d'avant (f3557425…, 9c6589f0…, 7718795b…,
// 0d1b0542…), à l'identique : les trois rôles de la sortie que le faux `plan_du_dossier` rend de plus ne changent rien. Levée, 80 des
// 124 rendus changent, et d'une chose seule, voulue : la phrase de la consigne sur la dotation d'un bien sorti du registre (146 fois) ;
// aucun statut, aucune réponse, aucun résultat d'outil — le monde fictif ne porte aucune sortie, et la lecture des sorties au jeton de
// l'appelant (bloc AMORTISSEMENT) n'y change rien. Les deux états de la lecture se jouent dans agentComptableAmortissement.test.ts.
// Les deux premières relevées de nouveau le 12/12/2026 (les refus de la fonction dits sans détail interne) : les rendus de la source
// d'avant et de la neuve, mis côte à côte, ne diffèrent que de deux textes de refus, voulus, deux fois chacun (un par monde) : le
// 500 des identifiants AWS absents, qui ne nomme plus les secrets, et le 402 du plafond atteint, son montant à la française
// (« 1,20 $ ») sans renvoi à « Comptes master » ; les consignes, inchangées (10cf91b7… et d538ee38… avant).
// Les deux premières relevées de nouveau le 12/12/2026 (relecture adverse de l'assistant) : deux scénarios communs changent, et eux
// seuls — le refus du modèle, renommé, qui porte désormais une catégorie et une explication du service, que le 502 tait, et la phrase
// du plafond qu'il ajoute ; le fil forgé, qui porte un tour de blancs de plus, et dont le tour « assistant » de tête ne part plus au
// modèle (l'API le refuse). Les consignes, inchangées ; f8da8e8d… et 9ea672dc… avant.
// Les deux premières relevées de nouveau le 14/12/2026 (ASSIST3-Q1 (A)) : les rendus de la source d'avant et de la neuve, mis
// côte à côte, ne diffèrent que de la description du filtre par tiers de `lister_pieces`, qui dit désormais qu'en santé la
// recherche écarte une pièce qu'un crédit paie, dans chaque demande au modèle ; rien d'autre hors santé. a9c6f1e4… et 0ff011ed… avant.
// Les deux premières relevées de nouveau le 25/12/2026 (la règle du lot 4 : le message d'une erreur reçue ne sort plus de la
// fonction, le code seul) : les rendus de la source d'avant et de la neuve, mis côte à côte, ne diffèrent que dans 26 scénarios,
// et seulement du texte d'une panne de la base (« délai dépassé », « panne fictive… ») devenu « code 57014 », la panne du monde
// portant désormais ce code ; ramenés l'un à l'autre, tous les rendus sont identiques. 6f631d9e… et af680f08… avant.
// Les deux premières relevées de nouveau le 28/12/2026 (ASSIST-TARIF-Q1 (A), les tarifs du profil européen, 3,30 $ et 16,50 $ par
// million) : les rendus de la source d'avant et de la neuve, mis côte à côte, ne diffèrent que dans deux scénarios, le plafond de
// blocage atteint (« 1,20 $ » devenu « 1,32 $ ») et le plafond d'alerte franchi (`cout_mois_usd` 1.2 devenu 1.32), le même
// décompte au tarif neuf ; les consignes, inchangées. bf5ee241… et eb745d84… avant.
// Les quatre relevées de nouveau le 29/12/2026 (`SOLDE_D_OUVERTURE_PREVU` levé, la n° 69 en production) : la consigne et la description
// de `lister_ecritures` disent désormais la ligne du solde d'ouverture d'un compte ajouté, et la lecture demande sa colonne ; le drapeau
// de l'assistant rebaissé, les quatre empreintes d'avant reviennent à l'identique (8c04dab8…, 8b7cd3bf…, 99923fc7…, ae09141c…).
// Les deux premières relevées de nouveau le 01/01/2027 (edge-agent-comptable-5001#1) : la description de `lister_ecritures` dit
// désormais que la ligne de l'écriture de la sortie d'un bien part sans libellé, et n'est pas une ligne restée d'une pièce
// supprimée ; cette seule ligne de la source retirée, les deux empreintes d'avant reviennent (117d20cd…, 4b46495c…). Les consignes,
// inchangées ; la phrase et ses deux états se jouent dans agentComptableSortiesDecrites.test.ts.
// Les quatre relevées de nouveau le 01/01/2027 (an-assistant#2) : la phrase du forfait kilométrique de la consigne dit que le barème
// des revenus 2026 est repris de 2025, pas encore publié ; la liste des millésimes repris vidée dans la source, les quatre empreintes
// d'avant reviennent à l'identique (f9fd94e8…, a0cde197…, 422a2caa…, 9423dd6f…). agentComptableBaremesAConfirmer.test.ts le joue.
const EMPREINTES = {
  bnc: '7d659079f2666080aad09fd1f1f6e21b3ee16471ab348481c51c6f7b0f991934',
  societe: '0db87042167714fcabb5af56767d94a8f865b6ddb5282a15d6d687e0ff371b1d',
  consigneBnc: '3257991f3f6d0d5325e4a176e82768196890114c45ff7e8fdd2eade39d260345',
  consigneSociete: '18a16734898c9e816ae2601a4f70990d31b8218f5c40764d843e91e9021b685b',
}

describe('agent-comptable ferme le dossier dont le plan ne se lit pas, avant toute dépense', () => {
  const nom = SCENARIOS.find((n) => n === 'chef : admis — une réponse du modèle')!
  const ferme = async (apres: (m: Monde) => void) => {
    const scenario = contrat.scenarios.find((s) => s.nom === nom)!
    const { monde, r } = await jouerScenario(contrat, scenario, contexte, { apres })
    return { r, modele: monde.journal.filter((e) => e.genre === 'modele' || e.genre === 'client-aws').length }
  }

  it('un plan incomplet : 503 qui le dit en français, et pas un client Bedrock', async () => {
    const { r, modele } = await ferme((m) => {
      bnc(m)
      m.base.plan_comptable_dossier = [{ dossier_id: ID.dossier, role: 'banque', compte: '445660', libelle: null, prefixe_auxiliaire: null, origine: 'cabinet' }]
    })
    expect(r.statut).toBe(503)
    expect(r.texte).toContain('Le plan comptable de ce dossier n’a pas pu être lu (plan comptable illisible : « 445660 » n’est pas un compte du rôle « banque »)')
    expect(modele).toBe(0)
  })

  it('le compte du dirigeant hors des trois rôles de son plan : 503, le refus de la page', async () => {
    const { r, modele } = await ferme((m) => { bnc(m); m.base.dossiers!.find((x) => x.id === ID.dossier)!.compte_notes_de_frais = '455100' })
    expect(r.statut).toBe(503)
    expect(r.texte).toContain('Le compte du dirigeant de ce dossier (455100) n’est le compte d’aucun des trois rôles que son plan comptable lui ouvre (455000, 108000, 467000).')
    expect(modele).toBe(0)
  })

  it('le plan refusé par la base : 503, sous son code, jamais le message de la base', async () => {
    const { r, modele } = await ferme((m) => { bnc(m); m.pannes.push({ rpc: 'plan_du_dossier', erreur: { message: 'délai dépassé', code: '57014' } }) })
    expect(r.statut).toBe(503)
    expect(r.texte).toContain('plan comptable refusé : code 57014')
    expect(r.texte).not.toContain('délai dépassé')
    expect(modele).toBe(0)
  })
})

describe('agent-comptable lit le plan du dossier (PC3b) : neutre sous le plan par défaut', () => {
  const rendus: Record<'bnc' | 'societe' | 'bncDecale' | 'societeDecale', Record<string, Rendu>> = {
    bnc: {}, societe: {}, bncDecale: {}, societeDecale: {},
  }
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-07T10:00:00Z'))
    for (const nom of SCENARIOS) {
      rendus.bnc[nom] = await rendu(nom, bnc)
      rendus.societe[nom] = await rendu(nom, societe)
      rendus.bncDecale[nom] = await rendu(nom, (m) => { bnc(m); decale(m) })
      rendus.societeDecale[nom] = await rendu(nom, (m) => { societe(m); decale(m) })
    }
  }, 900_000)
  afterAll(() => { vi.useRealTimers() })

  const consigneDu = (cle: keyof typeof rendus) => {
    const nom = SCENARIOS.find((n) => rendus[cle][n].statut === 200 && consigneDe(rendus[cle][n]))
    expect(nom, 'aucun scénario n’atteint le modèle : la preuve serait vide').toBeDefined()
    return consigneDe(rendus[cle][nom!])!
  }

  it('la preuve n’est pas vide : des dizaines de scénarios, dont des dizaines où le modèle reçoit des résultats d’outils', () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(50)
    for (const cle of ['bnc', 'societe'] as const) {
      expect(SCENARIOS.filter((n) => rendus[cle][n].demandes.includes('tool_use_id')).length).toBeGreaterThanOrEqual(25)
    }
    expect(consigneDu('bnc')).toContain('trésorerie (BNC, 2035)')
    expect(consigneDu('societe')).toContain('engagement (BIC, IS)')
  })

  it('sous le plan par défaut, tout ce que l’assistant rend et envoie au modèle est celui d’avant, au caractère près', () => {
    expect({
      bnc: empreinte(rendus.bnc), societe: empreinte(rendus.societe),
      consigneBnc: sha(consigneDu('bnc')), consigneSociete: sha(consigneDu('societe')),
    }).toEqual(EMPREINTES)
  })

  it('sous le plan décalé, la consigne nomme les comptes du dossier, et aucun compte du catalogue qu’il a déplacés', () => {
    for (const cle of ['bncDecale', 'societeDecale'] as const) {
      const texte = consigneDu(cle)
      for (const compte of ['512100', '445711', '445661', '445621', '164100', '661110', '616810', '646100', '681110', '625111', '580100', '275100']) {
        expect(texte, `${cle} : ${compte}`).toContain(compte)
      }
      const defauts = new Set(Object.values(PLAN_PAR_DEFAUT))
      expect([...texte.matchAll(/(?<!\d)\d{6}(?!\d)/g)].map((m) => m[0]).filter((n) => defauts.has(n))).toEqual([])
    }
    expect(consigneDu('bncDecale')).toContain('108100')
    expect(consigneDu('societeDecale')).toContain('401100')
  })

  it('sous le plan décalé, les résultats d’outils changent : le plan se lit jusque dans les contrôles', () => {
    expect(SCENARIOS.filter((n) => rendus.bncDecale[n].demandes !== rendus.bnc[n].demandes).length).toBeGreaterThan(0)
  })
})
