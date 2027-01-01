import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  corpsPoses,
  type Dependance,
  dependances,
  empreintesDeLaGardeDeTete,
  FormeIllisible,
  identiteCanonique,
  lireLaGarde,
  lireLeTableau,
  type PrepareeLue,
  prepareesDuTableau,
  textePrepare,
  typesDEntree,
} from '../test/retoursDesPreparees'

// LES RETOURS DES PRÉPARÉES SE JOUENT À REBOURS, RELEVÉS DU TEXTE (06/12/2026). Le corps d'une fonction ne laisse aucune
// dépendance au catalogue : le retour d'une préparée A qu'une préparée B suivante lit — une table, une colonne, une fonction de A
// nommée dans le corps d'une fonction de B, dans l'expression d'une de ses policies, ou une pose de B sur ce que A crée — passerait
// sans un mot, et B lèverait à son premier appel. Le relevé part de TOUTES les préparées du tableau du banc
// (outils/preparees/tableau.json, sa seule source ; src/test/retoursDesPreparees.ts) : pour chaque dépendance, la garde de tête du
// retour de A — sa première instruction — se refuse tant que B est en base, en testant la présence de chaque fonction que B crée
// (`to_regprocedure(…) is not null`, une à une ou par une liste de marqueurs), ou en cherchant au catalogue les noms que B cite
// (`strpos(p.prosrc, …)`, les policies) ; et « Après » au tableau dit exactement ces dépendances. Le comportement se rejoue sur une
// réplique : A, B, le retour de A refusé ; le retour de B puis celui de A, la signature d'avant rendue (conception 60).
// Depuis le 28/12/2026 (la 205, PATIENTSQL-Q3, sur les corps de la 141) : une préparée B qui remplace une fonction sur le corps
// qu'une préparée A pose — sa garde de tête en exige l'empreinte — dépend de A sans rien citer de ce qu'elle crée ; la garde du
// retour de A la tient en exigeant ce corps (la forme `empreintes`).

const TABLEAU = lireLeTableau()
const PREPAREES = prepareesDuTableau(TABLEAU)
const RELEVE = dependances(PREPAREES)
const cle = (d: Pick<Dependance, 'a' | 'b'>) => `${d.a}←${d.b}`

// LES MIGRATIONS DE LA SORTIE D'UN BIEN, RANGÉES DANS L'EXPORT AVEC LEUR APPLICATION : les quatre du 07/12/2026 (26, 30, 33, 34,
// en production le 10/12/2026), puis la 50 (SORTIE-MSG, appliquée par l'outil le 14/12/2026, 319), qui remplace le corps du filet de
// la 33. Sorties du tableau du banc, leurs retours restent sous supabase/preparees/retour/ — le chemin d'un retour arrière, à rebours
// (50, 34, 33, 30, 26). Leur chaîne se relève donc encore, sur leurs textes de l'export (cherchés par leur nom : la version provisoire
// se renomme à celle de la ligne d'historique) et leurs retours, avec les préparées qui restent : chaque retour se refuse tant
// qu'une migration qui dépend de la sienne est en base.
const LES_SORTIES = [
  { no: '26', nom: 'sorties_d_immobilisations', retour: '20261204220100_retour_sorties_d_immobilisations.sql', apres: [] },
  { no: '30', nom: 'ecritures_des_sorties', retour: '20261205000100_retour_ecritures_des_sorties.sql', apres: ['26'] },
  { no: '33', nom: 'sorties_a_la_validation', retour: '20261205020100_retour_sorties_a_la_validation.sql', apres: ['26', '30'] },
  { no: '34', nom: 'biens_sortis_figes', retour: '20261205030100_retour_biens_sortis_figes.sql', apres: ['26'] },
  { no: '50', nom: 'remede_de_la_sortie_reportee', retour: '20261214160500_retour_remede_de_la_sortie_reportee.sql', apres: ['26', '30', '33'] },
] as const
const EXPORT = new URL('../../supabase/schema/', import.meta.url).pathname
const RANGEES = LES_SORTIES.map((s) => ({
  no: s.no, apres: [...s.apres] as string[], retour: textePrepare(`retour/${s.retour}`),
  fichiers: readdirSync(EXPORT).filter((n) => new RegExp(`^\\d{14}_${s.nom}\\.sql$`).test(n)),
}))
const SORTIES_RANGEES: PrepareeLue[] = RANGEES.map((r) => ({ no: r.no, apres: r.apres, retour: r.retour, texte: readFileSync(EXPORT + r.fichiers[0], 'utf8') }))
// La 69 (le solde d'ouverture d'un compte ajouté) et la 142 (le bien repris après la validation), qui dépendent de la chaîne des sorties
// (30←69, 50←142), collées le 29/12/2026 (349, 347) et sorties du tableau : elles se relèvent avec elle, sur leurs textes de l'export.
const QUI_SUIVENT_LES_SORTIES = [
  { no: '69', nom: 'solde_d_ouverture_d_un_compte_ajoute', retour: '20261222100100_retour_solde_d_ouverture_d_un_compte_ajoute.sql' },
  { no: '142', nom: 'bien_repris_apres_la_validation', retour: '20261228100100_retour_bien_repris_apres_la_validation.sql' },
] as const
const SUIVANTES_RANGEES: PrepareeLue[] = QUI_SUIVENT_LES_SORTIES.map((s) => {
  const fichiers = readdirSync(EXPORT).filter((n) => new RegExp(`^\\d{14}_${s.nom}\\.sql$`).test(n))
  expect(fichiers, s.nom).toHaveLength(1)
  return { no: s.no, apres: [], retour: textePrepare(`retour/${s.retour}`), texte: readFileSync(EXPORT + fichiers[0], 'utf8') }
})
const AVEC_LES_SORTIES = [...PREPAREES, ...SORTIES_RANGEES, ...SUIVANTES_RANGEES]
const DES_SORTIES = (d: Pick<Dependance, 'a' | 'b'>) => LES_SORTIES.some((s) => s.no === d.a || s.no === d.b)
const RELEVE_DES_SORTIES = dependances(AVEC_LES_SORTIES).filter(DES_SORTIES)

// LA 141 ET LA 205, RANGÉES DANS L'EXPORT LE 29/12/2026 (345 et 346, par l'outil) : la 205 remplace trois fonctions sur les corps
// que pose la 141 (sa garde de tête en exige les empreintes), et le retour de la 141 se refuse tant que la 205 est en base. Sorties du
// tableau, leurs retours restent sous supabase/preparees/retour/ (à rebours : 205, puis 141) ; la paire se relève donc sur leurs
// textes de l'export et leurs retours, comme celle des sorties.
const LES_REFUS = [
  { no: '141', nom: 'refus_sans_nom_de_fichier', retour: '20261226141100_retour_refus_sans_nom_de_fichier.sql', apres: [] },
  { no: '205', nom: 'refus_sans_numero_de_reprise', retour: '20261228205100_retour_refus_sans_numero_de_reprise.sql', apres: ['141'] },
] as const
const REFUS_RANGES: PrepareeLue[] = LES_REFUS.map((s) => {
  const fichiers = readdirSync(EXPORT).filter((n) => new RegExp(`^\\d{14}_${s.nom}\\.sql$`).test(n))
  expect(fichiers, s.nom).toHaveLength(1)
  return { no: s.no, apres: [...s.apres] as string[], retour: textePrepare(`retour/${s.retour}`), texte: readFileSync(EXPORT + fichiers[0], 'utf8') }
})
const AVEC_LES_REFUS = [...PREPAREES, ...REFUS_RANGES]
const RELEVE_DES_REFUS = dependances(AVEC_LES_REFUS).filter((d) => LES_REFUS.some((s) => s.no === d.a || s.no === d.b))

// LA 322 (`pages_lues_a_la_reception`, EXTRACT-PAGES-Q1, appliquée par l'outil le 14/12/2026) : la préparée 67 pose sur son compteur une
// colonne et `rendre_des_pages`, dont le corps le nomme. Son retour, resté sous supabase/preparees/retour/, se refuse tant que la 67 est
// en base (prep-67#1, 01/01/2027) : la paire se relève sur le texte de l'export, comme celles des sorties et des refus, et le tableau la
// déclare à la 67 (« suppose_en_production »), que la passe « rebours » du banc joue.
const FICHIERS_DE_LA_322 = readdirSync(EXPORT).filter((n) => /^\d{14}_pages_lues_a_la_reception\.sql$/.test(n))
const LA_322: PrepareeLue = {
  no: '322', apres: [], retour: textePrepare('retour/20261214163500_retour_pages_lues_a_la_reception.sql'),
  texte: FICHIERS_DE_LA_322.length === 1 ? readFileSync(EXPORT + FICHIERS_DE_LA_322[0], 'utf8') : '',
}
const AVEC_LA_322 = [...PREPAREES, LA_322]
const DE_LA_322 = (d: Pick<Dependance, 'a' | 'b'>) => d.a === '322' || d.b === '322'

/** Les dépendances que la garde du retour de A ne juge pas, chacune sa raison ; leur nombre est épinglé plus bas. */
const EXCEPTIONS: Record<string, string> = {
  '16←17': 'INV3 ne lit INV4 — `provisions`, `provision_id`, `provision_cible_precedente` — que sous '
    + '`to_regclass(\'public.provisions\')` ou sur une évaluation de provision, qui n’existe qu’avec INV4 : sans elle, INV3 se tait, '
    + 'et le retour d’INV4, qui se refuse tant qu’une provision existe, la laisse juste (rejoué le 06/12/2026 : 13, 16 et 17 en base, '
    + 'le retour de 16 passe, puis `validationDeLInventaire` 0 en faute sur 71, 25 mutations sur 25, ses 2 blocs d’INV4 EN ATTENTE, '
    + '`operationsDInventaire` 0 sur 92, `validationExercice` 250/250) ; INV3 ne la suppose pas (« Après » : 13)',
  '33←50': 'la 50 (SORTIE-MSG) ne crée rien : elle remplace le corps de `garder_sorties_a_la_validation`, la fonction que crée la 33, '
    + 'qu’aucune autre ne cite. Le retour de la 33 retire cette fonction et son déclencheur : la 50 part avec elle, rien d’elle ne reste '
    + '(aucune table, aucune autre fonction), et son propre retour se refuse ensuite (« rien à défaire »). Les retours de 26 et de 30, '
    + 'eux, se refusent tant que la fonction est là, quel que soit son corps (`26←50`, `30←50`, des marqueurs). Rejoué le 14/12/2026 sur '
    + 'une copie de la réplique : la 50 en base, les retours de 26 et 30 refusés, celui de la 33 passé, la fonction et le filet absents. '
    + 'La 50 rangée dans l’export le même jour (319), la dépendance se relève dans la chaîne des sorties rangées',
}

/** Les dépendances que la garde ne juge pas, hors des exceptions : `A←B` → les marqueurs de B qu'elle ne teste pas. */
function fautes(releve: Dependance[]): Record<string, string[]> {
  return Object.fromEntries(releve.filter((d) => d.forme === null && !(cle(d) in EXCEPTIONS)).map((d) => [cle(d), d.manquants]))
}

/** Le relevé, une préparée du tableau (ou des sorties rangées) remplacée par un autre texte (un défaut planté). */
function releveAvec(no: string, change: Partial<Pick<PrepareeLue, 'texte' | 'retour'>>, base: PrepareeLue[] = PREPAREES): Dependance[] {
  const avant = base.find((p) => p.no === no)
  if (!avant) throw new Error(`La préparée ${no} n’est pas au tableau.`)
  const apres = { ...avant, ...change }
  expect(apres.texte + apres.retour, 'le défaut est planté').not.toBe(avant.texte + avant.retour)
  return dependances(base.map((p) => (p.no === no ? apres : p)))
}

const R13 = PREPAREES.find((p) => p.no === '13')!.retour
const R26 = SORTIES_RANGEES.find((p) => p.no === '26')!.retour
const R30 = SORTIES_RANGEES.find((p) => p.no === '30')!.retour
const LIA2 = PREPAREES.find((p) => p.no === '14')!.texte
const FONCTIONS_D_INV3 = ['public.garder_inventaires_declares()', 'public.declarer_inventaire(uuid,integer)',
  'public.retirer_declaration_inventaire(uuid)', 'public.inventaire_a_jour(uuid)', 'public.inventaire_extourne_entiere(uuid)',
  'public.regularisations_scellees(uuid,integer)', 'public.pieces_scellees_par_l_inventaire(uuid,integer)',
  'public.exercice_scellant_la_piece_citee(uuid)', 'public.garder_fichier_scelle_par_l_inventaire()']
const FONCTIONS_D_INV4 = ['public.provision_cible_precedente(uuid,integer)', 'public.garder_provisions()',
  'public.garder_evaluations_de_provision()', 'public.enregistrer_provision(uuid,jsonb,integer)',
  'public.retirer_provision(uuid,uuid,integer)', 'public.enregistrer_evaluation_provision(uuid,jsonb,jsonb,integer)']

describe('les retours des préparées se jouent à rebours : chaque dépendance relevée du texte, chaque retour gardé (06/12/2026)', () => {
  it('lit chaque préparée du tableau, et relève les dépendances connues — un plancher', () => {
    expect(PREPAREES.length).toBe(TABLEAU.preparees.length)
    // Dix-huit le 06/12/2026 ; seize depuis que le journal des exports (32, 298) et PARTND (27, 299) sont rangés dans l'export (07/12/2026) ;
    // quinze depuis les déductions du médecin (31, 300), le même jour ; vingt avec 35 à 39, préparées ; dix-sept depuis que 36,
    // 37 et 38 sont rangées (302 à 304, 08/12/2026) ; quinze depuis que 40 et 41 le sont (308, 309, 09/12/2026) ;
    // quatorze depuis que 42 et 43 le sont (310, 311, collées, 10/12/2026) ; dix depuis les quatre des sorties (26, 30, 33, 34),
    // rangées avec leur application, dont la chaîne se relève à part (plus bas).
    expect(PREPAREES.length).toBeGreaterThanOrEqual(10)
    const trouvees = RELEVE.map(cle)
    // Les dépendances que la relecture a établies : un relevé qui en perdrait une serait aveugle, non juste.
    for (const c of ['13←16', '13←17', '16←17']) expect(trouvees, c).toContain(c)
    if (TABLEAU.preparees.some((p) => p.no === '24') && TABLEAU.preparees.some((p) => p.no === '25')) expect(trouvees).toContain('24←25')
    expect(trouvees.length).toBeGreaterThanOrEqual(3)
    // Chaque dépendance dit ce qu'elle cite, définition par définition.
    for (const d of RELEVE) expect(d.citations.length, cle(d)).toBeGreaterThan(0)
  })

  it('chaque retour se refuse, par sa garde de tête, tant qu’une préparée qui dépend de la sienne est en base — deux exceptions, comptées', () => {
    expect(Object.keys(EXCEPTIONS)).toHaveLength(2)
    expect(fautes(RELEVE)).toEqual({})
    for (const [c, raison] of Object.entries(EXCEPTIONS)) {
      // Une exception se relève parmi les préparées, ou dans la chaîne des sorties rangées (33←50).
      const d = [...RELEVE, ...RELEVE_DES_SORTIES].find((x) => cle(x) === c)
      // Une exception qui ne couvre plus rien se retire de la liste.
      expect(d, `${c} n’est plus relevée : ${raison}`).toBeDefined()
      expect(d?.forme ?? null, `${c} : la garde la juge désormais, l’exception se retire`).toBeNull()
    }
    // Les formes lues aujourd'hui : la liste de marqueurs (13, 26), la présence une à une (30), le catalogue (24).
    expect(new Set(RELEVE.filter((d) => d.forme !== null).map((d) => d.forme))).toContain('marqueurs')
  })

  it('« Après » au tableau dit exactement les dépendances relevées, et la chaîne les joue dans leur ordre', () => {
    for (const p of TABLEAU.preparees) {
      const relevees = RELEVE.filter((d) => d.b === p.no && !(cle(d) in EXCEPTIONS)).map((d) => d.a).sort()
      expect([...p.apres].sort(), `« Après » de ${p.no}`).toEqual(relevees)
    }
    const rang = (no: string) => TABLEAU.ordre_de_la_chaine.indexOf(no)
    for (const d of RELEVE) {
      if (rang(d.a) >= 0 && rang(d.b) >= 0) expect(rang(d.a), `${cle(d)} : A se joue avant B, et son retour après`).toBeLessThan(rang(d.b))
    }
  })

  it('le retour de 13 nomme les quinze fonctions d’INV4 et d’INV3 — un nom retiré se voit, sous la préparée qui le crée', () => {
    const marqueurs = lireLaGarde(R13).marqueurs
    for (const f of [...FONCTIONS_D_INV4, ...FONCTIONS_D_INV3]) expect(marqueurs, f).toContain(f)
    const sans = R13.replace("      ('validation_de_l_inventaire', 'public.inventaire_a_jour(uuid)'),\n", '')
    expect(fautes(releveAvec('13', { retour: sans }))).toEqual({ '13←17': ['public.inventaire_a_jour(uuid)'] })
  })

  it('une signature fausse ne marque rien, un alias du même type si', () => {
    const fausse = R13.replace("'public.retirer_provision(uuid, uuid, integer)'", "'public.retirer_provision(uuid, integer)'")
    expect(fautes(releveAvec('13', { retour: fausse }))).toEqual({ '13←16': ['public.retirer_provision(uuid,uuid,integer)'] })
    const alias = R13.replace("'public.retirer_provision(uuid, uuid, integer)'", "'public.retirer_provision(uuid, uuid, int4)'")
    expect(fautes(releveAvec('13', { retour: alias }))).toEqual({})
  })

  it('une liste de marqueurs de sens contraire, ou dont le refus ne suit pas, ne marque rien', () => {
    const tout = { '13←16': FONCTIONS_D_INV4, '13←17': FONCTIONS_D_INV3 }
    const inverse = R13.replace('where to_regprocedure(x.fonction) is not null;', 'where to_regprocedure(x.fonction) is null;')
    expect(fautes(releveAvec('13', { retour: inverse }))).toEqual(tout)
    const refusInverse = R13.replace('if v_reste is not null then', 'if v_reste is null then')
    expect(fautes(releveAvec('13', { retour: refusInverse }))).toEqual(tout)
    const avertit = R13.replace(/(if v_reste is not null then\s+)raise exception/, '$1raise notice')
    expect(fautes(releveAvec('13', { retour: avertit }))).toEqual(tout)
  })

  it('une garde qui n’est pas la première instruction ne garde rien : un retrait l’aurait déjà précédée', () => {
    const apres = R13.replace('do $garde$', 'drop function public.inventaire_rogne(text);\n\ndo $garde$')
    const pasEnTete = ['(la garde n’est pas la première instruction du retour)']
    expect(fautes(releveAvec('13', { retour: apres }))).toEqual({ '13←16': pasEnTete, '13←17': pasEnTete })
  })

  it('les sorties rangées : chacune une fois dans l’export, hors du tableau ; leur chaîne relevée, chaque retour gardé', () => {
    for (const r of RANGEES) expect(r.fichiers, r.no).toHaveLength(1)
    for (const s of LES_SORTIES) expect(TABLEAU.preparees.some((p) => p.no === s.no || p.fichier.endsWith(`_${s.nom}.sql`)), s.no).toBe(false)
    const trouvees = RELEVE_DES_SORTIES.map(cle)
    // Et 30←69 (22/12/2026) : la préparée 69 (le solde d'ouverture d'un compte ajouté) pose en clair sa paire avec `sortie_id`, et
    // le retour de la 30 se refuse tant qu'une de ses trois fonctions est en base. Et 50←142 (28/12/2026) : la 142 (le bien repris
    // après la validation) remplace `garder_sorties_a_la_validation` sur le corps que la 50 pose (sa garde de tête en nomme
    // l'empreinte) ; le retour de la 50, qui exige ce corps, se refuse sous elle (la forme `empreintes`).
    for (const c of ['26←30', '26←33', '26←34', '30←33', '26←50', '30←50', '33←50', '30←69', '50←142']) expect(trouvees, c).toContain(c)
    expect(RELEVE_DES_SORTIES.find((d) => cle(d) === '50←142')?.forme).toBe('empreintes')
    expect(fautes(RELEVE_DES_SORTIES)).toEqual({})
    // « Après » de chacune dit exactement les dépendances relevées entre elles : l'ordre de leur application, et de leurs retours à rebours.
    for (const s of SORTIES_RANGEES) {
      const relevees = RELEVE_DES_SORTIES.filter((d) => d.b === s.no && LES_SORTIES.some((x) => x.no === d.a)).map((d) => d.a).sort()
      expect([...s.apres].sort(), `« Après » de ${s.no}`).toEqual(relevees)
    }
  })

  it('la chaîne des sorties : une présence retirée de la liste de 26, ou testée à l’envers dans 30, se voit', () => {
    const sansLaGardeB = R26.replace("      ('biens_sortis_figes', 'public.garder_bien_sorti()'),\n", '')
    expect(fautes(releveAvec('26', { retour: sansLaGardeB }, AVEC_LES_SORTIES).filter(DES_SORTIES))).toEqual({ '26←34': ['public.garder_bien_sorti()'] })
    const presence = "to_regprocedure('public.garder_sorties_a_la_validation()') is not null"
    // La même présence garde la 50 (SORTIE-MSG, rangée, 319), qui ne fait que remplacer le corps de cette fonction : elle tombe avec elle.
    for (const faux of ['false', presence.replace('is not null', 'is null'), `${presence} and false`]) {
      expect(fautes(releveAvec('30', { retour: R30.replace(presence, faux) }, AVEC_LES_SORTIES).filter(DES_SORTIES)), faux).toEqual({
        '30←33': ['public.garder_sorties_a_la_validation()'],
        '30←50': ['public.garder_sorties_a_la_validation()'],
      })
    }
  })

  it('une citation plantée dans une préparée se relève : le corps, le nom qualifié d’un littéral, une pose — pas un commentaire ni un message', () => {
    const fonction = (corps: string) => `\ncreate function public.sonde_du_releve() returns void language plpgsql as $$\nbegin\n${corps}\nend\n$$;\n`
    const releve13 = (texte: string) => releveAvec('14', { texte }).find((d) => cle(d) === '13←14')
    expect(releve13(LIA2 + fonction("  perform public.inventaire_entier('{}'::jsonb);"))?.citations)
      .toEqual(['fonction sonde_du_releve → fonction public.inventaire_entier(jsonb)'])
    expect(releve13(LIA2 + fonction("  if to_regclass('public.operations_inventaire') is null then return; end if;"))?.citations)
      .toEqual(['fonction sonde_du_releve → table public.operations_inventaire'])
    expect(releve13(LIA2 + '\ncreate index sonde_du_releve on public.ecritures_brouillon (operation_inventaire_id);\n')?.citations)
      .toEqual(['create index sonde_du_releve on → colonne public.ecritures_brouillon.operation_inventaire_id'])
    expect(releve13(LIA2 + '\ncreate trigger sonde_du_releve before insert on public.operations_inventaire for each row execute function public.sonde();\n')?.citations)
      .toEqual(['create trigger sonde_du_releve before → table public.operations_inventaire'])
    // Ce qui ne cite rien : un commentaire, un message, une colonne du même nom sur une autre table, une instruction sans trace.
    expect(releve13(LIA2 + fonction("  -- operations_inventaire\n  raise exception 'operations_inventaire absente';"))).toBeUndefined()
    expect(releve13(LIA2 + '\ncreate index sonde_du_releve on public.stocks_de_cloture (operation_inventaire_id);\n')).toBeUndefined()
    expect(releve13(LIA2 + '\nselect count(*) from public.operations_inventaire;\n')).toBeUndefined()
    // Et la dépendance plantée met en faute la garde du retour de 13 comme « Après » de 14, qui ne la nomme pas.
    const plantee = releveAvec('14', { texte: LIA2 + fonction("  perform public.inventaire_entier('{}'::jsonb);") })
    expect(Object.keys(fautes(plantee))).toEqual(['13←14'])
  })

  it('la garde qui lit le catalogue : chaque nom cité par B cherché dans les corps, et dans les policies pour une expression', () => {
    const garde = (corps: string, policies = '') => `do $garde$\nbegin\n  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace\n`
      + `              and p.proname <> 'fa' and (${corps}))${policies} then\n    raise exception 'Une étape d''après lit ce que ce retour retire.';\n  end if;\nend\n$garde$;\n`
    const a = (retour: string): PrepareeLue => ({ no: 'A', retour: retour + 'alter table public.documents_divers drop column mot;\n', apres: [],
      texte: 'alter table public.documents_divers add column mot text;\ncreate function public.fa() returns void language sql as $$ select 1 $$;\n' })
    const b = (texte: string): PrepareeLue => ({ no: 'B', texte, retour: 'drop function public.fb();\n', apres: ['A'] })
    const corpsB = b("create function public.fb() returns text language plpgsql as $$\nbegin\n  return (select d.mot from public.documents_divers d limit 1);\nend\n$$;\n")
    const juge = (x: PrepareeLue, y: PrepareeLue) => dependances([x, y]).map((d) => [cle(d), d.forme, d.manquants])
    expect(juge(a(garde("strpos(p.prosrc, 'mot') > 0")), corpsB)).toEqual([['A←B', 'catalogue', []]])
    expect(juge(a(garde("strpos(p.prosrc, 'autre') > 0")), corpsB)).toEqual([['A←B', null, ['public.fb()']]])
    const policyB = b(corpsB.texte + 'create policy lecture on public.pieces for select to authenticated using '
      + '(exists (select 1 from public.documents_divers d where d.mot is not null));\n')
    const policies = "\n     or exists (select 1 from pg_policies p where coalesce(p.qual, '') ~ '(mot|''dossier'')')"
    expect(juge(a(garde("strpos(p.prosrc, 'mot') > 0", policies)), policyB)).toEqual([['A←B', 'catalogue', []]])
    expect(juge(a(garde("strpos(p.prosrc, 'mot') > 0")), policyB)).toEqual([['A←B', null, ['public.fb()']]])
    // Une pose sur ce que A crée ne se lit pas au catalogue.
    const poseB = b(corpsB.texte + 'create index sonde on public.documents_divers (mot);\n')
    expect(juge(a(garde("strpos(p.prosrc, 'mot') > 0", policies)), poseB)).toEqual([['A←B', null, ['public.fb()']]])
  })

  it('un corps remplacé sur celui d’une autre préparée : 141←205 relevée, gardée par les empreintes ; chaque défaut planté se voit', () => {
    // Rangées dans l'export le 29/12/2026, la 141 et la 205 se relèvent avec les préparées qui restent (LES_REFUS, plus haut).
    expect(PREPAREES.some((p) => p.no === '141' || p.no === '205')).toBe(false)
    expect(RELEVE_DES_REFUS.map(cle)).toEqual(['141←205'])
    expect(fautes(RELEVE_DES_REFUS)).toEqual({})
    const d = RELEVE_DES_REFUS.find((x) => cle(x) === '141←205')
    expect(d?.forme).toBe('empreintes')
    expect(d?.citations).toEqual([
      'garde de tête → le corps de fonction public.citer_piece_de_facture_reprise(uuid,uuid,uuid) que pose 141 (7cc303cf…)',
      'garde de tête → le corps de fonction public.garder_reglement_d_une_piece_reprise() que pose 141 (e7f1a5a6…)',
      'garde de tête → le corps de fonction public.garder_piece_d_une_facture_reprise() que pose 141 (95c91bf6…)',
    ])
    // Les empreintes se lisent comme les gardes les calculent : le corps entre ses dollars, celui de la base.
    const P141 = REFUS_RANGES.find((p) => p.no === '141')!
    const P205 = REFUS_RANGES.find((p) => p.no === '205')!
    expect(corpsPoses(P141.texte).get('public.citer_piece_de_facture_reprise(uuid,uuid,uuid)')).toBe('7cc303cf321e972a978e1c12caa6db17')
    expect(empreintesDeLaGardeDeTete(P205.texte)).toContain('7cc303cf321e972a978e1c12caa6db17')
    expect(lireLaGarde(P141.retour).empreintes.get('public.garder_piece_d_une_facture_reprise()')).toEqual(new Set(['95c91bf6e7d79ba795b9d3cb6790ad8a']))
    // La garde du retour de la 141 qui n'exige plus le corps posé d'une des trois (une empreinte changée, la condition retournée,
    // le refus qui ne suit pas) : la dépendance n'est plus gardée.
    const faute = (retour: string) => Object.keys(fautes(releveAvec('141', { retour }, AVEC_LES_REFUS)))
    const SA_LIGNE = "    ('garder_piece_d_une_facture_reprise()', '95c91bf6e7d79ba795b9d3cb6790ad8a')\n  ) as c(f, empreinte)\n  where"
    expect(P141.retour.split(SA_LIGNE)).toHaveLength(2)
    expect(faute(P141.retour.replace(SA_LIGNE, SA_LIGNE.replace('95c91bf6e7d79ba795b9d3cb6790ad8a', '00000000000000000000000000000000'))))
      .toEqual(['141←205'])
    expect(faute(P141.retour.replace('is distinct from c.empreinte;\n  if v_f is not null then', '= c.empreinte;\n  if v_f is not null then')))
      .toEqual(['141←205'])
    expect(faute(P141.retour.replace('is distinct from c.empreinte;\n  if v_f is not null then', 'is distinct from c.empreinte;\n  if v_f is null then')))
      .toEqual(['141←205'])
    // La garde de tête de la 205 qui ne nomme plus les corps de la 141 : rien ne s'y relève (et « Après » de la 205 serait en faute).
    const sans141 = P205.texte.split('7cc303cf321e972a978e1c12caa6db17').join('ffffffffffffffffffffffffffffffff')
      .split('e7f1a5a6c3743839e0922ab9d46245ac').join('ffffffffffffffffffffffffffffffff').split('95c91bf6e7d79ba795b9d3cb6790ad8a').join('ffffffffffffffffffffffffffffffff')
    expect(releveAvec('205', { texte: sans141 }, AVEC_LES_REFUS).find((x) => cle(x) === '141←205')).toBeUndefined()
    // Le retour de la 50 (rangée) exige le seul corps qu'elle pose : l'empreinte changée, ou la condition retournée, ne garde plus 50←142.
    const R50 = SORTIES_RANGEES.find((p) => p.no === '50')!.retour
    const SON_CORPS = "is distinct from '803c3449ba540641d3160d898b5c782e' then"
    expect(R50.split(SON_CORPS)).toHaveLength(2)
    for (const faux of [SON_CORPS.replace('803c3449', '00000000'), SON_CORPS.replace('is distinct from', '=')]) {
      expect(Object.keys(fautes(releveAvec('50', { retour: R50.replace(SON_CORPS, faux) }, AVEC_LES_SORTIES).filter(DES_SORTIES))), faux).toEqual(['50←142'])
    }
    // La paire 65←73, déjà relevée par ce que la 73 cite de la 65, garde sa forme : la présence de ce que la 73 crée.
    const d73 = RELEVE.find((x) => cle(x) === '65←73')
    expect(d73?.forme).toBe('marqueurs')
    expect(d73?.citations.some((c) => c.startsWith('garde de tête → le corps de fonction public.garder_parts_professionnelles_des_biens()'))).toBe(true)
  })

  it('une migration de l’export que suppose une préparée : 322←67 relevée, gardée par la présence de ce que la 67 crée, déclarée au tableau', () => {
    expect(FICHIERS_DE_LA_322).toHaveLength(1)
    const releve = dependances(AVEC_LA_322).filter(DE_LA_322)
    if (!TABLEAU.preparees.some((p) => p.no === '67')) {
      // La 67 rangée dans l'export, la paire ne se relève plus ici : ce bloc se retire avec elle.
      expect(releve).toEqual([])
      return
    }
    expect(releve.map(cle)).toEqual(['322←67'])
    expect(releve[0].forme).toBe('marqueurs')
    expect(fautes(releve)).toEqual({})
    // La présence de `rendre_des_pages` retirée de la garde, ou testée à l'envers : la dépendance n'est plus gardée.
    const presence = "to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is not null"
    expect(LA_322.retour.split(presence)).toHaveLength(2)
    for (const faux of ['false', presence.replace('is not null', 'is null')]) {
      expect(fautes(releveAvec('322', { retour: LA_322.retour.replace(presence, faux) }, AVEC_LA_322).filter(DE_LA_322)), faux)
        .toEqual({ '322←67': ['public.rendre_des_pages(uuid,date,integer,integer)'] })
    }
    // Le tableau déclare la paire à la 67, la migration de l'export et son retour nommés.
    expect(TABLEAU.preparees.find((p) => p.no === '67')?.suppose_en_production).toEqual([
      { migration: FICHIERS_DE_LA_322[0], retour: '20261214163500_retour_pages_lues_a_la_reception.sql' },
    ])
  })

  it('une signature se lit sous sa forme canonique, et ce qui ne se lit pas est une faute, jamais un silence', () => {
    expect(identiteCanonique('public.f(int4, timestamptz, character varying(10), numeric(12, 2), text [], bool)'))
      .toBe('public.f(integer,timestamp with time zone,character varying,numeric,text[],boolean)')
    expect(identiteCanonique('f()')).toBe('public.f()')
    expect(typesDEntree('p_id uuid, p_n integer default 0, out x text, inout y bool, variadic z text[], p_t timestamp with time zone = now()'))
      .toBe('uuid,integer,boolean,text[],timestamp with time zone')
    expect(() => typesDEntree('p_x public.pieces.montant%type')).toThrow(FormeIllisible)
    expect(() => identiteCanonique('public.f')).toThrow(FormeIllisible)
    // Les retours du tableau se lisent tous, chacun sa garde.
    for (const p of TABLEAU.preparees) expect(() => lireLaGarde(textePrepare(`retour/${p.retour}`)), p.no).not.toThrow()
  })
})
