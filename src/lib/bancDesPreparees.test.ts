// Le banc des migrations préparées (outils/preparees/banc.py, REPET5-Q1 (A)) lit son tableau dans outils/preparees/tableau.json,
// sa seule source : l'ordre de la chaîne, les dépendances, les essais et le statut de chaque préparée. Ce test garde le tableau
// contre le dépôt — chaque fichier de supabase/preparees (hors de retour/) y est nommé une fois, avec son retour, et rien d'autre
// —, et le banc contre toute donnée : ni adresse, ni identifiant (docs/conceptions/60-migrations-preparees-etat-au-27-11.md).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')

interface Preparee {
  no: string
  nom: string
  fichier: string
  retour: string
  apres: string[]
  essais: string[]
  statut: 'a_repeter' | 'refusee'
  refus_attendu?: string
  talon?: boolean
  retour_en_deux_temps?: boolean
  ecarts_voulus?: string[]
  drapeaux_au_rangement?: string[]
  suppose_en_production?: { migration: string; retour: string }[]
}
interface Tableau {
  communs: string[]
  en_une_transaction: string[]
  semis?: Record<string, string | { demonstration?: boolean; puis: string; avant_la_chaine?: boolean }>
  communs_de_la_chaine?: string[]
  tous: Record<'avant' | 'apres', Record<string, { verdict: 'en faute' | 'impossible'; raison: string }>>
  ordre_de_la_chaine: string[]
  preparees: Preparee[]
}

const tableau = JSON.parse(lire('outils/preparees/tableau.json')) as Tableau
const dossierPreparees = new URL('supabase/preparees/', RACINE)
const fichiersPrepares = readdirSync(dossierPreparees)
  .filter((f) => f.endsWith('.sql') && statSync(new URL(f, dossierPreparees)).isFile())
  .sort()
const parNo = new Map(tableau.preparees.map((p) => [p.no, p]))

describe('le tableau du banc des migrations préparées', () => {
  it('nomme chaque fichier de supabase/preparees une fois, et rien d’autre', () => {
    // un plancher : un dossier illisible ne passe pas pour un tableau complet. Douze le 03/12/2026 : B1, B2, B4, B7 et LM6
    // rangées dans l'export (285 à 289, par l'outil) ; restent les onze de la chaîne et e7a. Onze le 04/12/2026 : B3b rangée
    // dans l'export (290, collée) ; restent les dix de la chaîne et e7a. Dix le même jour : INAL5 rangée (291, collée) ;
    // restent les neuf de la chaîne et e7a. Puis douze : CODEMAIL et ACCES1 préparées ; onze : CODEMAIL rangée (292, par
    // l'outil) ; restent les dix de la chaîne et e7a. Dix : ACCES1 rangée (293, par l'outil) ; restent les neuf de la chaîne
    // et e7a. Puis douze : NDFREF et B6a préparées ; onze : PC6 rangée (294, collée, 04/12/2026) ; restent les dix de la
    // chaîne et e7a. Puis NDFREF rangée (295, par l'outil, 04/12/2026), retirée du tableau (23). Puis B6a rangée (296, collée
    // par le cabinet sous 20261205180000), retirée du tableau (24) et de la chaîne ; B6c (25) ne suppose plus rien d'autre.
    // Puis B6c rangée (297, par l'outil, 06/12/2026), retirée du tableau (25) et de la chaîne : restent les dix-sept de la chaîne
    // et e7a. Puis le journal des exports rangé (298, par l'outil, 07/12/2026), retiré du tableau (32) et de la chaîne : restent
    // les seize de la chaîne et e7a. Puis PARTND (27, 299) et les déductions du médecin (31, 300, par l'outil, 07/12/2026)
    // rangées, retirées du tableau et de la chaîne : restent les quatorze de la chaîne et e7a. Puis 35 à 39 préparées ; 36, 37
    // et 38 rangées (302 à 304, par l'outil, 08/12/2026), retirées du tableau et de la chaîne : restent les seize de la chaîne
    // (26 comprise, en production depuis 301, son fichier gardé ici jusqu'à la levée des sorties) et e7a. Puis 40 préparée
    // (PARTNDR-Q1, `registre_sans_part_personnelle`, 08/12/2026), entrée dans la chaîne avant C7 : dix-sept et e7a. Puis 41 et 42
    // préparées ; 40 et 41 rangées (308, 309, par l'outil, 09/12/2026), retirées du tableau et de la chaîne : restent les
    // quatorze de la chaîne (26 comprise) et e7a. Puis 43 préparée ; 42 et 43 rangées (310, 311, collées par le cabinet,
    // 10/12/2026), retirées du tableau et de la chaîne : restent les treize de la chaîne (26 comprise) et e7a.
    // Puis les quatre des sorties d'un bien (26, 30, 33, 34) rangées avec leur application : restent les neuf de la chaîne et
    // e7a. Puis 44, 45 et 46 préparées ; 46 rangée (315, par l'outil, 14/12/2026), retirée du tableau et de la chaîne :
    // restent les onze de la chaîne et e7a. Puis 47 à 53 préparées ; 45 et 44 rangées (316, 317, collées par le cabinet,
    // 14/12/2026), retirées du tableau et de la chaîne : restent les seize de la chaîne et e7a. Puis 49 et 50 rangées (318, 319,
    // par l'outil, le même jour), retirées du tableau et de la chaîne : restent les quatorze de la chaîne et e7a. Puis 47 rangée
    // (320, par l'outil, le même jour), retirée du tableau et de la chaîne : restent les treize de la chaîne et e7a. Puis 51 et 53
    // rangées (321, 322, par l'outil, le même jour), retirées du tableau et de la chaîne : restent les onze de la chaîne et e7a.
    // Puis 52 rangée (323, par l'outil, le même jour), retirée du tableau et de la chaîne : restent les dix de la chaîne et e7a.
    // Puis 48 rangée (324, collée par le cabinet le 15/12/2026), retirée du tableau et de la chaîne : restent les neuf de la
    // chaîne et e7a. Puis 54 préparée (PIECETYPEQ1-Q1, `type_d_une_piece_reglee`, 17/12/2026), entrée dans la chaîne avant C7 :
    // dix et e7a. Puis 54 rangée (325, par l'outil, le même jour), retirée du tableau et de la chaîne : restent les neuf de la
    // chaîne et e7a.
    // Puis 55 préparée (REL-BQ1-Q2, `convention_du_solde_et_couverture_relue`, le même jour), entrée dans la chaîne avant C7 :
    // dix et e7a. Puis 55 rangée (326, par l'outil, 18/12/2026), retirée du tableau et de la chaîne : restent les neuf de la
    // chaîne et e7a.
    // Puis 56 préparée (REL-BQ1-Q9, `convention_du_solde_aux_seuls_voisins`, le même jour), entrée dans la chaîne avant C7 :
    // dix et e7a. Puis 57 préparée (la course du type d'une pièce réglée, `verrou_de_la_piece_reglee`, le même jour), entrée
    // dans la chaîne avant C7 : onze et e7a. Puis 56 rangée (327, par l'outil, le même jour), retirée du tableau et de la
    // chaîne : restent les dix de la chaîne et e7a. Puis 58 préparée (POLPUB-Q1, `policies_anciennes_aux_seuls_connectes`,
    // 19/12/2026), entrée dans la chaîne avant C7 : onze et e7a. Puis 59 préparée (VALID-COTIS-Q1, `cotisations_a_la_validation`,
    // le même jour), entrée dans la chaîne avant C7 : douze et e7a. Puis 58 rangée (328, par l'outil, le même jour), retirée du
    // tableau et de la chaîne : restent les onze de la chaîne et e7a. Puis 60 (KM2027-Q1, `bareme_du_dernier_millesime_publie`)
    // et 61 (MOUV-DATE-Q1, `mouvement_ecrit_garde_sa_date`) préparées le même jour, avant C7 : treize et e7a. Puis 59 rangée (329,
    // par l'outil, le même jour), retirée du tableau et de la chaîne : restent les douze de la chaîne et e7a.
    // Puis 62 (MOUV-SUPPR-Q1, `mouvement_lie_ne_se_supprime_pas`) préparée le même jour, après la 61 et avant C7 : treize et e7a.
    // Puis 63 (P3-INTEG, option A1, `piece_citee_par_une_ecriture_libre_figee`) préparée le même jour, avant C7 : quatorze et e7a.
    // Puis 64 (P4-DATE, `date_de_depot_tenue_par_la_base`) préparée le même jour, avant C7 : quinze et e7a.
    // Puis 65 (MIXTE-Q1, `part_professionnelle_des_biens`) préparée le 20/12/2026, avant C7 : seize et e7a. Puis 61, 60 et 62
    // collées par le cabinet le même jour (330 à 332), retirées du tableau et de la chaîne : restent les treize de la chaîne et e7a.
    // Puis 66, 67, 68 (20/12/2026) et 69 (22/12/2026) préparées, avant C7 : dix-sept et e7a. Puis 57 collée par le cabinet le
    // 24/12/2026 (333, sous 20261220120000), retirée du tableau et de la chaîne : restent les seize de la chaîne et e7a. Puis 64
    // collée par le cabinet le même jour (334, sous 20261220143000), retirée de même : restent les quinze de la chaîne et e7a.
    // Puis 71 (PATIENT-DOC-Q1 (A), `pieces_jointes_ecartees_numero_de_securite_sociale`) préparée le même jour, avant C7 : seize et e7a.
    // Puis 72 (COURSES-BASE-Q1 (A), `empreinte_unique_au_dossier`) préparée le même jour, avant C7 : dix-sept et e7a.
    // Puis 73 (MIXTE5-Q1 (A), `acquisition_avant_les_parts_des_biens`) préparée le même jour, juste après la 65, qu'elle suppose
    // (« Après », la seule ; seule, sa garde de tête se refuse), avant C7 : dix-huit et e7a — dix-neuf en comptant la 70
    // (`verrou_de_l_ouverture_eclatee`, préparée le 24/12/2026, que ces lignes taisaient). Puis 74, 76, 75 et 101 préparées le
    // 25/12/2026, avant C7 : vingt-trois et e7a. Puis 63 collée par le cabinet (335, sous 20261220140000), 76 et 75 par l'outil le
    // même jour (336 et 337, sous 20261225111243 et 20261225111411), retirées du tableau et de la chaîne : restent les vingt de la
    // chaîne et e7a. Puis 119, 122, 128, 131, 140 et 141 préparées les 25 et 26/12/2026, avant C7 : vingt-six et e7a. Puis 74
    // appliquée par l'outil le 27/12/2026 (338, sous 20261227085430), retirée du tableau et de la chaîne : restent les vingt-cinq
    // de la chaîne et e7a. Puis 191 (BANQUENEUF4-Q1 (A), `empreinte_du_fichier_d_un_releve`) préparée le 28/12/2026, avant C7 :
    // vingt-six et e7a. Puis 192 (COURSES3-Q1 (A), `reunion_des_echeances_de_cotisation`) préparée le même jour, avant C7 :
    // vingt-sept et e7a. Puis 142, 204, 205, 215 et 216 préparées le même jour, avant C7 : trente et e7a. Puis 191 et 204
    // appliquées par l'outil le même jour (341 et 342, sous 20261228190650 et 20261228190834), retirées du tableau et de la chaîne :
    // restent les vingt-huit de la chaîne et e7a. Puis 140 et 131 collées par le cabinet le 29/12/2026 (343 et 344, sous
    // 20261226140000 et 20261226131000), 141 et 205 par l'outil le même jour (345 et 346, sous 20261229133746 et
    // 20261229133925), retirées du tableau et de la chaîne : restent les vingt-quatre de la chaîne et e7a.
    // Puis 142, 128, 69 (sous 20261224200000), 192 et 216 collées le même jour (347 à 351), retirées du tableau et de la chaîne :
    // restent les dix-neuf de la chaîne et e7a. Puis 215 collée le même jour (352), retirée du tableau et de la chaîne :
    // restent les dix-huit de la chaîne et e7a.
    expect(fichiersPrepares.length).toBeGreaterThanOrEqual(11)
    const nommes = tableau.preparees.map((p) => p.fichier).sort()
    expect(nommes).toEqual(fichiersPrepares)
    expect(new Set(tableau.preparees.map((p) => p.no)).size).toBe(tableau.preparees.length)
  })

  it('donne à chacune son retour, sous la version qui suit la sienne de cent', () => {
    for (const p of tableau.preparees) {
      const [version, ...reste] = p.fichier.split('_')
      expect(p.retour, p.fichier).toBe(`${BigInt(version) + 100n}_retour_${reste.join('_')}`)
      expect(existsSync(new URL(`supabase/preparees/retour/${p.retour}`, RACINE)), p.retour).toBe(true)
    }
  })

  it('range e7a parmi les refusées, sous des mots que sa garde dit, et plus aucune du 02/12/2026, toutes en production', () => {
    const e7a = tableau.preparees.find((p) => p.fichier === '20261107120000_facture_internationale.sql')
    expect(e7a?.statut).toBe('refusee')
    expect(e7a?.refus_attendu && lire(`supabase/preparees/${e7a.fichier}`).replace(/''/g, "'")).toContain(e7a?.refus_attendu)
    // Les six du 02/12/2026 sont en production depuis le 03/12/2026 (278 à 283) et ont quitté le tableau.
    for (const nom of ['montants_et_taux_a_la_validation', 'logos_des_cabinets_sans_listage']) {
      expect(tableau.preparees.some((x) => x.fichier.endsWith(`_${nom}.sql`)), nom).toBe(false)
    }
    for (const p of tableau.preparees) {
      expect(['a_repeter', 'refusee']).toContain(p.statut)
      if (p.statut === 'refusee') expect(p.refus_attendu, p.fichier).toBeTruthy()
    }
  })

  it('ordonne la chaîne sur toutes celles à répéter, chacune après ses dépendances, C7 en dernier', () => {
    const aRepeter = tableau.preparees.filter((p) => p.statut === 'a_repeter').map((p) => p.no)
    expect([...tableau.ordre_de_la_chaine].sort()).toEqual([...aRepeter].sort())
    tableau.ordre_de_la_chaine.forEach((no, i) => {
      for (const d of parNo.get(no)!.apres) {
        expect(parNo.has(d), `${no} après ${d}`).toBe(true)
        expect(tableau.ordre_de_la_chaine.indexOf(d), `${no} après ${d}`).toBeLessThan(i)
      }
    })
    expect(parNo.get(tableau.ordre_de_la_chaine.at(-1)!)?.fichier).toBe('20261107160000_deux_facteurs_exiges.sql')
  })

  it('donne à chacune une version plus grande que celles qu’elle suppose', () => {
    // Une préparée à coller porte dans sa ligne d'historique la version de son nom de fichier (versionsDesPreparees.test.ts) ;
    // l'historique, l'export et son rejeu (supabase/schema/reprise/rejouer.py) les jouent par version. Une préparée nommée
    // avant celle qu'elle suppose y passerait la première, et sa garde de tête l'y refuserait : la 44 (`facture_deja_payee`,
    // 20261210180000), reprise le 12/12/2026 sur le corps que pose la 45 (20261212090000), a reçu le 14/12/2026 la version
    // 20261212090200. Trois dépendances le 14/12/2026 (16 et 17 après 13, 44 après 45) ; deux depuis que la 45 et la 44 sont
    // rangées dans l'export (316, 317, collées dans cet ordre le même jour), leur ordre tenu par leurs versions dans l'export.
    const version = (p: Preparee) => p.fichier.slice(0, 14)
    const couples = tableau.preparees.flatMap((p) => p.apres.map((d) => [parNo.get(d)!, p] as const))
    expect(couples.length).toBeGreaterThanOrEqual(2)
    for (const [d, p] of couples) expect(version(d) < version(p), `${p.fichier} après ${d.fichier}`).toBe(true)
  })

  it('ne nomme que des essais qui existent', () => {
    const essais = [
      ...tableau.communs,
      ...tableau.en_une_transaction,
      ...(tableau.communs_de_la_chaine ?? []),
      ...tableau.preparees.flatMap((p) => p.essais),
    ]
    for (const e of essais) expect(existsSync(new URL(`supabase/essais/${e}.sql`, RACINE)), e).toBe(true)
  })

  it('ne sème, pour un essai, qu’un fichier qui existe, et seulement pour un essai du tableau', () => {
    // Le second accès du client d'essai (14/12/2026), puis le jeu de départ (19/12/2026) : un essai qui suppose ce que la
    // production porte et la réplique non se joue sur une copie de la base munie du semis de sa famille du banc du leurre. Le
    // semis quittait le tableau avec la dernière préparée qui nommait l'essai. Le 25/12/2026, les douze essais de ces familles
    // entrent dans « communs_de_la_chaine », joués après toute la chaîne (une préparée qui les casse, comme la 69 deux essais
    // du brouillon, se voit au banc) : le semis de chacun est celui que regles.json lui donne, ni plus, ni moins.
    const semis = tableau.semis ?? {}
    const regles = JSON.parse(lire('outils/leurre/regles.json')) as { particuliers: Record<string, { famille?: string }> }
    const familles = ['jeu_de_depart', 'second_acces', 'notes']
    const attendus = Object.fromEntries(
      Object.entries(regles.particuliers)
        .filter(([, c]) => familles.includes(c.famille ?? ''))
        .map(([e, c]) => [e, `outils/leurre/semis/${c.famille}.sql`]),
    )
    expect(Object.keys(attendus).length).toBe(12)
    // Le 25/12/2026, un semis de plus, propre au banc (aucune famille du banc du leurre : restauration.sql ne se joue qu'en
    // réplique) : « Démonstration » collée, basculée, puis son complément, pour que chaque contrôle de l'essai ait de quoi
    // prouver ; collée sur la base d'avant les préparées, comme la production la porte (collée après la chaîne, elle se
    // refuse : ses lignes du brouillon ne se reconnaissent plus sous les colonnes que 13, 14, 15 et 69 leur ajoutent).
    const { restauration, ...desFamilles } = semis
    expect(desFamilles).toEqual(attendus)
    expect(restauration).toEqual({ demonstration: true, puis: 'outils/leurre/semis/restauration/complement.sql', avant_la_chaine: true })
    expect(lire('supabase/essais/restauration.sql')).toContain("current_setting('essai.restauration_dossier', true)")
    expect(lire('outils/leurre/semis/restauration/complement.sql')).toContain('alter database %I set essai.restauration_dossier')
    const sept = ['affectation', 'compteBilan', 'cotisationRapprochee', 'echeanceEmprunt', 'reglementGroupe', 'ventilation',
      'virementPersonnel']
    for (const e of [...sept, 'dotations', 'reglesAffectation', 'connexionBancaire']) {
      expect(tableau.en_une_transaction, e).toContain(e)
    }
    const nommes = new Set([
      ...tableau.communs,
      ...(tableau.communs_de_la_chaine ?? []),
      ...tableau.preparees.flatMap((p) => p.essais),
    ])
    for (const [essai, s] of Object.entries(semis)) {
      // Un semis des familles, pour un essai que le tableau nomme ; celui de restauration, que seule la passe « tous » joue.
      if (typeof s === 'string') expect(nommes.has(essai), essai).toBe(true)
      expect(existsSync(new URL(`supabase/essais/${essai}.sql`, RACINE)), essai).toBe(true)
      const fichier = typeof s === 'string' ? s : s.puis
      expect(existsSync(new URL(fichier, RACINE)), fichier).toBe(true)
    }
    expect(lire('outils/preparees/banc.py')).toContain("TABLEAU.get('semis', {})")
  })

  it('joue les communs de la chaîne dans la passe « chaine », une fois, hors des communs de chaque préparée', () => {
    const chaine = tableau.communs_de_la_chaine ?? []
    expect(chaine.length).toBeGreaterThanOrEqual(15)
    expect(new Set(chaine).size).toBe(chaine.length)
    for (const e of chaine) expect(tableau.communs, e).not.toContain(e)
    expect(lire('outils/preparees/banc.py')).toContain("TABLEAU.get('communs_de_la_chaine', [])")
  })

  it('ferme la liste des essais qui ne sont pas justes dans la passe « tous », chacun sous sa raison', () => {
    // La passe « tous » (25/12/2026) joue chaque essai de supabase/essais sur une base neuve, avant la chaîne (la base telle
    // que la réplique porte la production) et après elle. Un essai qui n'y est pas juste se nomme ici, sous le verdict qu'il
    // doit rendre et sa raison, ou la passe est en faute ; une exception qui ne tombe plus la met en faute aussi (banc.py).
    // Avant : les essais des préparées qui n'y sont pas encore ; après : ceux d'une préparée refusée seulement.
    const essais = new Set(readdirSync(new URL('supabase/essais/', RACINE)).filter((f) => f.endsWith('.sql')).map((f) => f.slice(0, -4)))
    expect(essais.size).toBeGreaterThanOrEqual(240)
    const deLaChaine = new Set(tableau.preparees.flatMap((p) => p.essais))
    const desRefusees = new Set(tableau.preparees.filter((p) => p.statut === 'refusee').flatMap((p) => p.essais))
    expect(Object.keys(tableau.tous).sort()).toEqual(['apres', 'avant'])
    for (const [phase, liste] of Object.entries(tableau.tous)) {
      for (const [essai, x] of Object.entries(liste)) {
        expect(essais.has(essai), `${phase} ${essai}`).toBe(true)
        expect(['en faute', 'impossible'], `${phase} ${essai}`).toContain(x.verdict)
        expect(x.raison.trim().length, `${phase} ${essai}`).toBeGreaterThan(20)
        expect(phase === 'avant' ? deLaChaine.has(essai) : desRefusees.has(essai), `${phase} ${essai}`).toBe(true)
      }
    }
    // Au nombre près : six avant (13, 14, 15, 16, C7, e7a), une après (e7a, refusée).
    expect(Object.keys(tableau.tous.avant).length).toBe(6)
    expect(Object.keys(tableau.tous.apres)).toEqual(['factureInternationale'])
    const banc = lire('outils/preparees/banc.py')
    expect(banc).toContain("TABLEAU['tous']")
    expect(banc).toContain("'tous'")
  })

  it('lie chaque drapeau levé au rangement d’une préparée à ce rangement, par un test (prep-101#1)', () => {
    // « drapeaux_au_rangement » : le drapeau se lève dans le commit même où le fichier de la préparée entre dans supabase/schema/.
    // Chacun est déclaré une fois dans src/, et un test l'égale à `migrationRangee` du nom de sa préparée : rangée sans lui, la
    // suite tombe. Un plancher : la 101, dont la confirmation de « Supprimer ce cabinet » disait faux, drapeau baissé sur la base
    // qui la porte.
    const sources = (readdirSync(new URL('src/', RACINE), { recursive: true }) as string[])
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .map((f) => ({ f, texte: lire(`src/${f}`) }))
    const avec = tableau.preparees.filter((p) => p.drapeaux_au_rangement)
    expect(avec.map((p) => p.no)).toContain('101')
    for (const p of avec) {
      const nom = p.fichier.replace(/^\d{14}_/, '').replace(/\.sql$/, '')
      expect(p.drapeaux_au_rangement?.length, p.no).toBeGreaterThan(0)
      for (const d of p.drapeaux_au_rangement ?? []) {
        const declarations = sources.filter((s) => !/\.test\.tsx?$/.test(s.f) && new RegExp(`export const ${d} = (true|false)\\b`).test(s.texte))
        expect(declarations.map((s) => s.f), d).toHaveLength(1)
        const liens = sources.filter((s) => /\.test\.tsx?$/.test(s.f) && s.texte.includes(`expect(${d}).toBe(migrationRangee('${nom}'))`))
        expect(liens.length, `${p.no} ${d}`).toBeGreaterThan(0)
      }
    }
  })

  it('fait voir au banc un paramètre sans cible de l’essai des objets d’ailleurs (prep-12#1)', () => {
    // objetsDAilleurs.sql est un commun de chaque préparée : un paramètre uuid qu'il ne vise pas ne se disait que par une ligne
    // que `ligne_en_faute` ne lisait pas. La ligne porte la marque « *** EN FAUTE *** », hors de la liste fermée des sans cible
    // connus ; et une exception posée sous condition de sa fonction nomme une signature qu'une préparée pose, sinon elle ne
    // s'appliquerait jamais et le banc serait en faute au collage.
    expect(tableau.communs).toContain('objetsDAilleurs')
    const oda = lire('supabase/essais/objetsDAilleurs.sql')
    expect(oda).toMatch(/'SANS CIBLE NI EXCEPTION : ' \|\| c\.fonction \|\| '\(' \|\| c\.param \|\| '\) \*\*\* EN FAUTE \*\*\*'/)
    expect(oda).toMatch(/'CONNU SANS CIBLE, QUI NE L''EST PLUS : ' [^\n]*\*\*\* EN FAUTE \*\*\*'/)
    expect(lire('outils/preparees/banc.py')).toMatch(/\\\*\\\*\\\* EN FAUTE \\\*\\\*\\\*/)
    const preparees = fichiersPrepares.map((f) => lire(`supabase/preparees/${f}`)).join('\n')
    const signatures = [...oda.matchAll(/to_regprocedure\('public\.([a-z_0-9]+\([^)]*\))'\) is not null/g)].map((m) => m[1])
    expect(signatures).toEqual(['declarer_ereporting_hors_application(uuid, text, date, date, uuid, uuid, text, jsonb, text, uuid)'])
    for (const s of signatures) expect(preparees, s).toContain(`function public.${s}`)
    const deLaVingt = oda.match(/from unnest\(array\[([^\]]*)\]\) f\s+where to_regprocedure\('public\.' \|\| f \|\| '\(uuid\)'\) is not null/)
    expect(deLaVingt?.[1]).toBe("'exiger_deux_facteurs', 'lever_deux_facteurs', 'retirer_second_facteur'")
    for (const f of ['exiger_deux_facteurs', 'lever_deux_facteurs', 'retirer_second_facteur']) {
      expect(preparees, f).toContain(`create function public.${f}(p_compte uuid)`)
    }
  })

  it('déclare les migrations de l’export qu’une préparée suppose, chacune avec son retour resté sous retour/, que « rebours » joue', () => {
    // 01/01/2027 : 322 sous la 67 (prep-67#1 : une colonne et une fonction sur son compteur), 249 sous la 71 (prep-71#1 : la liste
    // des raisons qu'elle remplace). Une préparée rangée dans l'export quitte le tableau avec sa déclaration.
    const attendues: Record<string, string> = { '67': '20261214161447', '71': '20261121195200' }
    for (const [no, version] of Object.entries(attendues)) {
      if (parNo.has(no)) expect(parNo.get(no)!.suppose_en_production?.map((m) => m.migration.slice(0, 14)), no).toEqual([version])
    }
    for (const p of tableau.preparees) {
      for (const m of p.suppose_en_production ?? []) {
        expect(p.statut, p.fichier).toBe('a_repeter')
        expect(existsSync(new URL(`supabase/schema/${m.migration}`, RACINE)), m.migration).toBe(true)
        expect(existsSync(new URL(`supabase/preparees/retour/${m.retour}`, RACINE)), m.retour).toBe(true)
        expect(m.retour.slice(15), m.retour).toBe(`retour_${m.migration.slice(15)}`)
        expect(m.migration.slice(0, 14) < p.fichier.slice(0, 14), `${p.fichier} après ${m.migration}`).toBe(true)
        expect(fichiersPrepares, m.migration).not.toContain(m.migration)
      }
    }
    const banc = lire('outils/preparees/banc.py')
    expect(banc).toContain("p.get('suppose_en_production', [])")
    expect(banc).toContain("banc.a_rebours_en_production(mig, sup)")
    expect(lire('outils/preparees/README.md')).toContain('« suppose_en_production »')
  })

  it('coupe un retour en deux temps là où il le dit, et pose le talon pour C7 seule', () => {
    for (const p of tableau.preparees) {
      if (p.retour_en_deux_temps) {
        expect(lire(`supabase/preparees/retour/${p.retour}`)).toContain('-- ══ SECOND TEMPS')
      }
    }
    expect(tableau.preparees.filter((p) => p.talon).map((p) => p.nom)).toEqual(['C7'])
  })
})

describe('le banc des migrations préparées', () => {
  const fichiers = readdirSync(new URL('outils/preparees/', RACINE)).filter((f) =>
    statSync(new URL(`outils/preparees/${f}`, RACINE)).isFile(),
  )

  it('lit son tableau et porte son mode d’emploi', () => {
    expect(fichiers).toEqual(
      expect.arrayContaining(['README.md', 'banc.py', 'tableau.json', 'signature_etendue.sql', 'talon_auth_mfa.sql']),
    )
    expect(lire('outils/preparees/banc.py')).toContain("'tableau.json'")
  })

  it('ne porte ni adresse électronique ni identifiant', () => {
    for (const f of fichiers) {
      const texte = lire(`outils/preparees/${f}`)
      expect(texte, f).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
      expect(texte, f).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
    }
  })
})
