import { readFileSync } from 'node:fs'
import { banquesDuDossier } from './banqueDuMouvement'
import ts from 'typescript'
import * as lib_cotisationRapprochee from './cotisationRapprochee'
import { beforeAll, describe, expect, it } from 'vitest'
import { COMPTE_BANQUE, COMPTE_COTISATIONS_EXPLOITANT, COMPTE_EXPLOITANT } from './comptes'
import {
  csgDeLEcriture, ecritureDeLaCotisation, montantDeLEcheance, 
  REFUS_COTISATION_CLASSEE, 
} from './cotisationRapprochee'
import { REFUS_REGLE_EN_GROUPE } from './reglementGroupe'
import type { CotisationDeclaree, EcritureBrouillon, LigneBancaire, ModeComptable } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { PLANS_DES_GARDES, avecLePlanEtLaBanqueDuRole, blocDesBanques, entreesSous, traduire } from '../test/copieAuPlan'
import type { PlanComptable } from './planComptable'

// L'ASSISTANT RECOPIE CE QUE LA CHECKLIST DIT DES ÉCHÉANCES DE COTISATION RAPPROCHÉES (01/10/2026, ligne 26.6,
// étape b).
//
// Deux points de la Checklist en dépendent : l'échéance payée dont l'écriture manque ou n'est plus à jour —
// absente du FEC —, et le rapprochement qui ne peut pas s'écrire. `agent-comptable` est auto-portée : elle
// recopie le montant d'une échéance, sa CSG-CRDS, les refus et l'écriture attendue entre les bornes
// `── DÉBUT/FIN COTISATION`, et ce test les compare à `src/lib` sur une batterie commune — la forme de garde
// des blocs AFFECTATION, EMPRUNT et VENTILATION : extraire, transpiler, exécuter, comparer à une référence
// EXTÉRIEURE à la copie, et planter des dérives dans la vraie source pour prouver qu'il sait encore échouer.
//
// CE QU'UNE DÉRIVE COÛTERAIT : l'assistant répondrait « rien à signaler » sur un dossier dont le FEC n'a
// aucune cotisation, en français, à un comptable qui n'ira pas vérifier — ou compterait comme à écrire un
// rapprochement que la base refuserait d'écrire.

function sourceDeployee(): string {
  return readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
}

type Ecriture = { compte: string; sens: string; montant: number }
type Rapprochement = { ligne: { id: string }; cotisation: { id: string } }
interface Copie {
  // La jumelle de `COTISATIONS_A_LA_VALIDATION_PREVUES` (src/lib/cotisationRapprochee.ts), telle que la copie la déclare.
  COTISATIONS_A_LA_VALIDATION_PREVUES: boolean
  montantDeLEcheance: typeof montantDeLEcheance
  csgDeLEcriture: typeof csgDeLEcriture
  refusRapprochementCotisation: (l: LigneBancaire, c: CotisationDeclaree, mode: ModeComptable) => string | null
  ecritureDeLaCotisation: (l: { montant: number }, c: CotisationDeclaree, mode: ModeComptable) => Ecriture[]
  cotisationsAEcrire: (e: EcritureBrouillon[], l: LigneBancaire[], c: CotisationDeclaree[], mode: ModeComptable, frontiere: string | null) => Rapprochement[]
  rapprochementsCotisationRefuses: (l: LigneBancaire[], c: CotisationDeclaree[], mode: ModeComptable, frontiere: string | null) => (Rapprochement & { raison: string })[]
}

// Le bloc COTISATION lit `ecrituresSansPieceParMouvement`, `ecritureConforme` et `COMPTE_EXPLOITANT` du bloc
// AFFECTATION, `estFigee` du bloc VALIDATION, et `COMPTE_BANQUE` déclaré plus haut : tous repris de la MÊME
// source, pour qu'une dérive de l'un d'eux morde ici aussi.
function extraire(source: string, plan: PlanComptable): Copie {
  const bornes = (nom: string) => {
    const debut = source.indexOf(`// ── DÉBUT ${nom}`)
    const fin = source.indexOf(`// ── FIN ${nom}`)
    expect(debut, `bornes du bloc ${nom} introuvables — garde-fou à remettre à jour`).toBeGreaterThan(-1)
    expect(fin).toBeGreaterThan(debut)
    return source.slice(debut, fin)
  }
  const bloc = `${bornes('VALIDATION')}\n${blocDesBanques(source)}\n${bornes('AFFECTATION')}\n${bornes('COTISATION')}`
  const js = ts.transpileModule(bloc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return avecLePlanEtLaBanqueDuRole(new Function(`${js}\nreturn { COTISATIONS_A_LA_VALIDATION_PREVUES, montantDeLEcheance, csgDeLEcriture, refusRapprochementCotisation, ecritureDeLaCotisation, cotisationsAEcrire, rapprochementsCotisationRefuses }`)(), plan) as Copie
}


const MODES: ModeComptable[] = ['tresorerie', 'engagement']
const FRONTIERES = [null, '2026-03-04', '2026-03-05', '2026-12-31'] as const

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: 'd', compte_bancaire_id: 'cb-essai', date: '2026-03-05', libelle: 'PRLV URSSAF', montant: -500, statut: 'rapprochee',
  piece_id: null, cotisation_id: 'c', categorie_id: null, taux_tva: null, prelevement_personnel: false,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  id_externe: null, source_fichier: null, libelle_brut: null, created_at: '2026-03-06T09:00:00Z', encaissements_de_factures: false, ...o,
})

const cotisation = (o: Partial<CotisationDeclaree>): CotisationDeclaree => ({
  id: 'c', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 500, montant_verse: null, montant_csg_crds: null,
  previsionnel: false, created_at: '2026-01-02T09:00:00Z', paiement_personnel_le: null, ...o,
})

const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id: 'e', dossier_id: 'd', piece_id: null, ligne_bancaire_id: 'l', date: '2026-03-05', compte: COMPTE_BANQUE,
  libelle: 'PRLV URSSAF', sens: 'credit', montant: 500, statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-06T09:00:00Z', encaissement_id: null, facture_id: null, ...o,
})
// L'écriture juste d'un rapprochement, telle que src/lib la compose.
const conforme = (l: LigneBancaire, c: CotisationDeclaree, mode: ModeComptable, date = l.date): EcritureBrouillon[] =>
  ecritureDeLaCotisation(l, c, mode, PLAN_PAR_DEFAUT)
    .map((e, i) => ecriture({ id: `${l.id}-${i}`, ligne_bancaire_id: l.id, date, compte: e.compte, sens: e.sens, montant: e.montant }))

const sansLibelle = (e: { compte: string; sens: string; montant: number }[]) => e.map(({ compte, sens, montant }) => ({ compte, sens, montant }))
const paires = (a: Rapprochement[]) => a.map((r) => `${r.ligne.id}→${r.cotisation.id}`)

// Le code de chaque refus de la copie, face à la phrase que src/lib rend pour lui : c'est ce qui rend
// l'ORDRE des refus vérifiable, et non seulement leur existence.
const PHRASE_DU_CODE: Record<string, string | RegExp> = {
  regle_en_groupe: REFUS_REGLE_EN_GROUPE,
  ecrit_sur_un_compte_de_bilan: /^Ce mouvement est écrit sur le compte \d{6,10}( \(.+\))? : annulez d’abord ce classement\.$/,
  paie_une_declaration_de_tva: /^Ce mouvement (paie une déclaration de TVA|est le remboursement d’un crédit de TVA) : annulez d’abord ce rapprochement\.$/,
  deja_classe: REFUS_COTISATION_CLASSEE,
  mouvement_a_zero: 'Un mouvement de zéro euro n’a rien à écrire.',
  echeance_a_zero: 'Une échéance de zéro euro ne se rapproche pas.',
  encaissement_sur_un_appel: /^Ce mouvement est un encaissement : il ne paie pas un appel de cotisation\./,
  prelevement_sur_un_remboursement: /^Cette échéance est négative — un remboursement : un prélèvement ne la paie pas\./,
  csg_pas_au_centime: 'La CSG-CRDS de cette échéance n’est pas au centime.',
  csg_au_dela_du_mouvement: /^La CSG-CRDS de cette échéance \(.+\) dépasse le mouvement \(.+\)\.$/,
  payee_depuis_le_compte_personnel: /^Cette échéance est payée depuis le compte personnel, le \d\d\/\d\d\/\d{4} : un mouvement ne la paie pas aussi\.$/,
}

// Des mouvements qui portent chacun ce qui décide d'un refus — et plusieurs à la fois, pour l'ORDRE.
const MOUVEMENTS: LigneBancaire[] = [
  ligne({}),
  ligne({ id: 'encaissement', montant: 500 }),
  ligne({ id: 'zero', montant: 0 }),
  ligne({ id: 'petit', montant: -20 }),
  ligne({ id: 'groupe', reglement_groupe: true, piece_id: 'p1' }),
  // Un mouvement écrit sur un compte de bilan (ligne 26.7) — seul, après un règlement groupé, et avant une pièce : la
  // base rend ces mélanges impossibles, l'ORDRE des refus reste celui de src/lib.
  ligne({ id: 'bilan', compte_bilan: '580000' }),
  ligne({ id: 'groupe-bilan', reglement_groupe: true, compte_bilan: '275000' }),
  ligne({ id: 'bilan-piece', compte_bilan: '274100', piece_id: 'p1' }),
  // Un mouvement qui paie une déclaration de TVA (ligne 26.8) — seul, après un compte de bilan, avant une pièce, et le
  // remboursement d'un crédit : la base rend ces mélanges impossibles, l'ORDRE des refus reste celui de src/lib.
  ligne({ id: 'tva', declaration_tva_id: 'dt1' }),
  ligne({ id: 'bilan-tva', compte_bilan: '580000', declaration_tva_id: 'dt1' }),
  ligne({ id: 'tva-piece', declaration_tva_id: 'dt1', piece_id: 'p1' }),
  ligne({ id: 'remboursement-tva', declaration_tva_id: 'dt1', montant: 500 }),
  ligne({ id: 'piece', piece_id: 'p1' }),
  ligne({ id: 'affecte', categorie_id: 'cat' }),
  ligne({ id: 'emprunt', emprunt_id: 'e1' }),
  ligne({ id: 'ventile', ventilee: true, montant: 0 }),
  ligne({ id: 'personnel', prelevement_personnel: true }),
]
// Des échéances : un appel, un versement saisi (qui prime), un remboursement, une échéance à zéro, et des
// CSG-CRDS saisies — nulle, au centime, hors centime, au-delà d'un petit mouvement, négative.
const ECHEANCES: CotisationDeclaree[] = [
  cotisation({}),
  cotisation({ id: 'verse', montant_verse: 480 }),
  cotisation({ id: 'verse-zero', montant_appele: 500, montant_verse: 0 }),
  cotisation({ id: 'remboursement', montant_appele: -120 }),
  cotisation({ id: 'zero', montant_appele: 0 }),
  cotisation({ id: 'csg', montant_csg_crds: 48.5 }),
  cotisation({ id: 'csg-negative', montant_csg_crds: -48.5 }),
  cotisation({ id: 'csg-zero', montant_csg_crds: 0 }),
  cotisation({ id: 'csg-millieme', montant_csg_crds: 48.505 }),
  cotisation({ id: 'csg-tout', montant_csg_crds: 500 }),
  cotisation({ id: 'csg-au-dela', montant_csg_crds: 25 }),
  // Payée depuis le compte personnel (ligne 26.6) : refusée en dernier, après les refus du mouvement et des montants —
  // la base la refuse quand le mouvement la désignerait. Avec une CSG-CRDS au-delà d'un petit mouvement, c'est la CSG-CRDS
  // qui se dit d'abord.
  cotisation({ id: 'payee-perso', paiement_personnel_le: '2026-03-10' }),
  cotisation({ id: 'payee-perso-csg', montant_csg_crds: 25, paiement_personnel_le: '2026-03-10' }),
]

describe.each(PLANS_DES_GARDES)('agent-comptable / bloc COTISATION (copie déployée), sous le %s', (_plan, plan) => {
  // Sous chaque plan : la copie extraite sous lui, et ses entrées comme celles de src/lib portées sous lui (`entreesSous`).
  const deployee = entreesSous(extraire(sourceDeployee(), plan), plan)
  const { cotisationsAEcrire, cotisationsAEcrireSelon, csgDeLEcriture, ecritureDeLaCotisation, montantDeLEcheance, rapprochementsCotisationRefuses, refusRapprochementCotisation } = entreesSous(lib_cotisationRapprochee, plan)
  it('n’est pas la fonction de src/lib elle-même', () => {
    expect(deployee.refusRapprochementCotisation).not.toBe(refusRapprochementCotisation)
    expect(deployee.cotisationsAEcrire).not.toBe(cotisationsAEcrire)
  })

  it('rend le même montant d’échéance et la même CSG-CRDS écrite, dans les deux modèles', () => {
    for (const c of ECHEANCES) {
      expect(deployee.montantDeLEcheance(c), c.id).toBe(montantDeLEcheance(c))
      for (const mode of MODES) expect(deployee.csgDeLEcriture(c, mode), `${c.id} / ${mode}`).toBe(csgDeLEcriture(c, mode))
    }
  })

  it('refuse ce que src/lib refuse, pour la même raison, dans le même ordre', () => {
    let refus = 0
    for (const l of MOUVEMENTS) {
      for (const c of ECHEANCES) {
        for (const mode of MODES) {
          const attendu = refusRapprochementCotisation(l, c, mode)
          const code = deployee.refusRapprochementCotisation(l, c, mode)
          const cas = `${l.id} / ${c.id} / ${mode}`
          if (attendu === null) {
            expect(code, cas).toBeNull()
            continue
          }
          refus++
          expect(code, cas).not.toBeNull()
          const phrase = PHRASE_DU_CODE[code!]
          expect(phrase, `code inconnu : ${code}`).toBeDefined()
          if (typeof phrase === 'string') expect(attendu, cas).toBe(phrase)
          else expect(attendu, cas).toMatch(phrase)
        }
      }
    }
    // La batterie exerce bien chaque refus, et laisse passer des rapprochements justes.
    const codes = new Set(MOUVEMENTS.flatMap((l) => ECHEANCES.flatMap((c) => MODES.map((m) => deployee.refusRapprochementCotisation(l, c, m)))))
    for (const code of Object.keys(PHRASE_DU_CODE)) expect(codes, code).toContain(code)
    expect(codes).toContain(null)
    expect(refus).toBeGreaterThan(0)
  })

  it('compose la même écriture, ligne à ligne, dans les deux sens et les deux modèles', () => {
    const cas: [number, CotisationDeclaree][] = [
      [-500, cotisation({})], [-500, cotisation({ montant_csg_crds: 48.5 })], [-500, cotisation({ montant_csg_crds: -48.5 })],
      [-500, cotisation({ montant_csg_crds: 500 })], [-0.3, cotisation({ montant_csg_crds: 0.1 })],
      [-1234.57, cotisation({ montant_csg_crds: 0.07 })], [120, cotisation({ montant_appele: -120, montant_csg_crds: 11.6 })],
      [0.3, cotisation({ montant_appele: -0.3 })],
    ]
    for (const [montant, c] of cas) {
      for (const mode of MODES) {
        expect(deployee.ecritureDeLaCotisation({ montant }, c, mode), `${montant} / ${c.montant_csg_crds} / ${mode}`)
          .toEqual(sansLibelle(ecritureDeLaCotisation(ligne({ montant }), c, mode, plan)))
      }
    }
    // Les comptes sont bien ceux de src/lib.
    expect(sansLibelle(ecritureDeLaCotisation(ligne({}), cotisation({ montant_csg_crds: 48.5 }), 'tresorerie', plan)).map((e) => e.compte))
      .toEqual(traduire([COMPTE_BANQUE, COMPTE_COTISATIONS_EXPLOITANT, COMPTE_EXPLOITANT], plan))
  })

  it('rend les mêmes échéances à écrire et les mêmes rapprochements refusés, dans les deux modèles', () => {
    const cotisations = [
      cotisation({ id: 'juste' }),
      cotisation({ id: 'absente' }),
      cotisation({ id: 'perimee', montant_csg_crds: 48.5 }),
      cotisation({ id: 'autre-date' }),
      cotisation({ id: 'autre-montant' }),
      cotisation({ id: 'refusee' }),
      cotisation({ id: 'non-rapprochee' }),
      cotisation({ id: 'remboursement', montant_appele: -120 }),
    ]
    const lignes = [
      ligne({ id: 'l-juste', cotisation_id: 'juste' }),
      ligne({ id: 'l-absente', cotisation_id: 'absente' }),
      ligne({ id: 'l-perimee', cotisation_id: 'perimee' }),
      ligne({ id: 'l-autre-date', cotisation_id: 'autre-date' }),
      ligne({ id: 'l-autre-montant', cotisation_id: 'autre-montant' }),
      // Un encaissement rapproché d'un appel : il ne s'écrit pas.
      ligne({ id: 'l-refusee', cotisation_id: 'refusee', montant: 500 }),
      // Un mouvement qui n'est plus rapproché, et une échéance qu'aucune lecture n'a rendue.
      ligne({ id: 'l-non-rapprochee', cotisation_id: 'non-rapprochee', statut: 'non_rapprochee' }),
      ligne({ id: 'l-inconnue', cotisation_id: 'pas-lue' }),
      ligne({ id: 'l-remboursement', cotisation_id: 'remboursement', montant: 120 }),
    ]
    for (const mode of MODES) {
      const ecritures = [
        ...conforme(lignes[0], cotisations[0], mode),
        // Écrite avant la saisie de sa CSG-CRDS : tout au 646000.
        ...conforme(lignes[2], cotisation({ id: 'perimee' }), mode),
        ...conforme(lignes[3], cotisations[3], mode, '2026-03-09'),
        ...conforme(lignes[4], cotisations[4], mode).map((e) => (e.compte === COMPTE_BANQUE ? e : { ...e, montant: 450 })),
        ...conforme(lignes[8], cotisations[7], mode),
        // Les écritures d'une PIÈCE qui désignent le même mouvement n'en sont pas.
        ecriture({ id: 'piece', piece_id: 'p1', ligne_bancaire_id: 'l-absente', compte: '606100', sens: 'debit', montant: 500 }),
      ]
      // Sous chaque frontière de validation : aucune, la veille des prélèvements, leur jour même — qui les fige —,
      // et la fin de leur exercice.
      for (const f of FRONTIERES) {
        expect(paires(deployee.cotisationsAEcrire(ecritures, lignes, cotisations, mode, f)), `${mode}, frontière ${f}`)
          .toEqual(paires(cotisationsAEcrireSelon(deployee.COTISATIONS_A_LA_VALIDATION_PREVUES, ecritures, lignes, cotisations, mode, f, plan, banquesDuDossier({ etat: 'sans_objet' }, plan))))
        expect(paires(deployee.rapprochementsCotisationRefuses(lignes, cotisations, mode, f)), `${mode}, frontière ${f}`)
          .toEqual(paires(rapprochementsCotisationRefuses(lignes, cotisations, mode, f)))
      }
    }
    // La batterie exerce bien ce qui décide : en trésorerie, la CSG-CRDS saisie depuis rend l'écriture
    // périmée ; en engagement, elle n'y change rien.
    const ecrituresTresorerie = [
      ...conforme(lignes[0], cotisations[0], 'tresorerie'),
      ...conforme(lignes[2], cotisation({ id: 'perimee' }), 'tresorerie'),
      ...conforme(lignes[3], cotisations[3], 'tresorerie', '2026-03-09'),
      ...conforme(lignes[4], cotisations[4], 'tresorerie').map((e) => (e.compte === COMPTE_BANQUE ? e : { ...e, montant: 450 })),
      ...conforme(lignes[8], cotisations[7], 'tresorerie'),
    ]
    expect(paires(cotisationsAEcrire(ecrituresTresorerie, lignes, cotisations, 'tresorerie', null, plan, banquesDuDossier({ etat: 'sans_objet' }, plan))))
      .toEqual(['l-absente→absente', 'l-perimee→perimee', 'l-autre-date→autre-date', 'l-autre-montant→autre-montant'])
    expect(paires(cotisationsAEcrire(ecrituresTresorerie, lignes, cotisations, 'engagement', null, plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))).not.toContain('l-perimee→perimee')
    expect(paires(rapprochementsCotisationRefuses(lignes, cotisations, 'tresorerie', null))).toEqual(['l-refusee→refusee'])
    // Et la frontière décide : un paiement d'un exercice validé ne se réclame plus, ni son écriture ni son refus — le
    // prélèvement du 9 mars reste ouvert sous une frontière au 5.
    expect(paires(cotisationsAEcrire(ecrituresTresorerie, lignes, cotisations, 'tresorerie', '2026-03-05', plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))).toEqual([])
    expect(paires(cotisationsAEcrire(ecrituresTresorerie, lignes, cotisations, 'tresorerie', '2026-03-04', plan, banquesDuDossier({ etat: 'sans_objet' }, plan))))
      .toEqual(['l-absente→absente', 'l-perimee→perimee', 'l-autre-date→autre-date', 'l-autre-montant→autre-montant'])
    expect(paires(rapprochementsCotisationRefuses(lignes, cotisations, 'tresorerie', '2026-03-05'))).toEqual([])
  })
})

// LE JUGEMENT DE LA BASE À LA VALIDATION (VALID-COTIS-Q1, la migration n° 59 `cotisations_a_la_validation`, en production depuis
// le 19/12/2026, 329). `garder_cotisations_a_la_validation` juge l'écriture d'une échéance rapprochée sur les seules lignes PROPRES
// au mouvement (ni pièce, ni facture, ni encaissement), au centime EXACT ; le jugement d'hier, à deux centimes près, comptait
// toute ligne sans pièce. Les cas fixes plus haut ne touchent pas l'écart — une copie restée au jugement d'hier y passait, et
// l'assistant disait « à jour » une échéance que la base refuse à un centime près (19/12/2026). La batterie ci-dessous est tirée
// pour mordre sur lui : un centime, deux, trois, un millième, la ligne d'une facture ou d'un encaissement ajoutée ou mise à la
// place d'une ligne propre, celle d'une pièce, une date, une ligne ôtée. La copie déployée se confronte à `cotisationsAEcrireSelon`
// sous l'état de sa jumelle, levée (la production), et l'état d'avant, la jumelle baissée, reste éprouvé tant que son code existe.
const JUMELLE = 'const COTISATIONS_A_LA_VALIDATION_PREVUES = true\n'
const ALTERATIONS = [
  'juste', 'centime-plus', 'centime-moins', 'deux-centimes', 'trois-centimes', 'millieme', 'facture-ajoutee', 'encaissement-ajoute',
  'piece-ajoutee', 'encaissement-a-la-place', 'facture-a-la-place', 'autre-date', 'ligne-otee', 'absente',
] as const
interface CasTire { nom: string; ecritures: EcritureBrouillon[]; lignes: LigneBancaire[]; cotisations: CotisationDeclaree[]; mode: ModeComptable }

// Une graine fixe : la batterie est la même à chaque passage (src/test/tirage.test.ts).
function batterieTiree(graine: number, n: number): CasTire[] {
  const suivant = tirage(graine)
  const entier = (k: number) => entierTire(suivant, k)
  const cas: CasTire[] = []
  for (let k = 0; k < n; k++) {
    const alteration = ALTERATIONS[k % ALTERATIONS.length]
    const mode = MODES[entier(MODES.length)]
    const remboursement = entier(5) === 0
    const centimesDuMouvement = 100 + entier(300_000)
    const montant = (remboursement ? centimesDuMouvement : -centimesDuMouvement) / 100
    const csg = entier(3) === 0 ? null : entier(Math.floor(centimesDuMouvement / 2)) / 100
    const l = ligne({ id: `l${k}`, cotisation_id: `c${k}`, montant, date: `2026-0${1 + entier(9)}-1${entier(9)}` })
    const c = cotisation({ id: `c${k}`, montant_appele: -montant, montant_csg_crds: csg })
    const justes = conforme(l, c, mode)
    const i = entier(justes.length)
    const decaler = (delta: number) => justes.map((e, j) => (j === i ? { ...e, montant: e.montant + delta } : e))
    const etrangere = (o: Partial<EcritureBrouillon>) => ecriture({ id: `${l.id}-x`, ligne_bancaire_id: l.id, date: l.date, compte: '411000', sens: 'debit', montant: 10 + entier(1000) / 100, ...o })
    const ecritures: EcritureBrouillon[] = {
      'juste': justes,
      'centime-plus': decaler(0.01),
      'centime-moins': decaler(-0.01),
      'deux-centimes': decaler(entier(2) === 0 ? 0.02 : -0.02),
      'trois-centimes': decaler(0.03),
      'millieme': decaler(0.004),
      'facture-ajoutee': [...justes, etrangere({ facture_id: 'f1' })],
      'encaissement-ajoute': [...justes, etrangere({ encaissement_id: 'enc1' })],
      'piece-ajoutee': [...justes, etrangere({ piece_id: 'p1' })],
      'encaissement-a-la-place': justes.map((e, j) => (j === i ? { ...e, encaissement_id: 'enc1' } : e)),
      'facture-a-la-place': justes.map((e, j) => (j === i ? { ...e, facture_id: 'f1' } : e)),
      'autre-date': justes.map((e, j) => (j === i ? { ...e, date: '2026-12-31' } : e)),
      'ligne-otee': justes.filter((_, j) => j !== i),
      'absente': [],
    }[alteration]
    cas.push({ nom: `${k} ${alteration} / ${mode} / ${montant} / csg ${csg}`, ecritures, lignes: [l], cotisations: [c], mode })
  }
  return cas
}
const BATTERIE = batterieTiree(20261219, 700)

describe.each(PLANS_DES_GARDES)('agent-comptable / bloc COTISATION juge comme la base à la validation (n° 59), sous le %s', (_plan, plan) => {
  const { cotisationsAEcrireSelon } = entreesSous(lib_cotisationRapprochee, plan)
  const banques = banquesDuDossier({ etat: 'sans_objet' }, plan)
  const selon = (etat: boolean, c: CasTire) => paires(cotisationsAEcrireSelon(etat, c.ecritures, c.lignes, c.cotisations, c.mode, null, plan, banques))
  let deployee: Copie
  let baissee: Copie
  // Les deux extractions (une transpilation chacune) se paient une fois.
  beforeAll(() => {
    const source = sourceDeployee()
    expect(source.split(JUMELLE).length - 1, 'la jumelle du bloc COTISATION introuvable — garde-fou à remettre à jour').toBe(1)
    deployee = entreesSous(extraire(source, plan), plan)
    baissee = entreesSous(extraire(source.replace(JUMELLE, 'const COTISATIONS_A_LA_VALIDATION_PREVUES = false\n'), plan), plan)
  })

  it('a sa jumelle levée : la migration n° 59 est en production, et src/lib ne juge jamais plus strictement qu’elle', () => {
    expect(deployee.COTISATIONS_A_LA_VALIDATION_PREVUES).toBe(true)
    if (lib_cotisationRapprochee.COTISATIONS_A_LA_VALIDATION_PREVUES) expect(deployee.COTISATIONS_A_LA_VALIDATION_PREVUES).toBe(true)
    expect(baissee.COTISATIONS_A_LA_VALIDATION_PREVUES).toBe(false)
  })

  it('rend, levée, les échéances que la base retient à la validation — au centime, sur les seules lignes propres', () => {
    for (const c of BATTERIE) expect(paires(deployee.cotisationsAEcrire(c.ecritures, c.lignes, c.cotisations, c.mode, null)), c.nom).toEqual(selon(true, c))
  })

  it('rend, baissée, le jugement d’hier, à l’échéance près', () => {
    for (const c of BATTERIE) expect(paires(baissee.cotisationsAEcrire(c.ecritures, c.lignes, c.cotisations, c.mode, null)), c.nom).toEqual(selon(false, c))
  })

  it('la batterie mord sur l’écart, dans les deux sens', () => {
    // « À jour » hier, retenue par la base (un centime, un millième, une ligne propre devenue celle d'un encaissement)…
    const retenuesSeulementParLaBase = BATTERIE.filter((c) => selon(true, c).length > selon(false, c).length)
    // … et « à écrire » hier, que la base accepte (la ligne d'une facture ou d'un encaissement ajoutée au mouvement).
    const reclameesSeulementHier = BATTERIE.filter((c) => selon(true, c).length < selon(false, c).length)
    expect(retenuesSeulementParLaBase.length).toBeGreaterThan(50)
    expect(reclameesSeulementHier.length).toBeGreaterThan(50)
    // Et chaque altération qui sépare les deux jugements s'y trouve.
    const noms = (l: CasTire[]) => new Set(l.map((c) => c.nom.split(' ')[1]))
    for (const a of ['centime-plus', 'centime-moins', 'deux-centimes', 'millieme', 'encaissement-a-la-place', 'facture-a-la-place']) expect(noms(retenuesSeulementParLaBase), a).toContain(a)
    for (const a of ['facture-ajoutee', 'encaissement-ajoute']) expect(noms(reclameesSeulementHier), a).toContain(a)
    // Ce qui ne les sépare pas reste jugé pareil : juste, trois centimes, une pièce, une date, une ligne ôtée, l'écriture absente.
    for (const c of BATTERIE.filter((x) => /^\d+ (juste|trois-centimes|piece-ajoutee|autre-date|ligne-otee|absente) /.test(x.nom))) {
      expect(selon(true, c), c.nom).toEqual(selon(false, c))
    }
  })

  // Les dérives plantées dans la vraie source : chacune doit faire échouer une assertion de la batterie.
  const planter = (avant: string, apres: string) => {
    const source = sourceDeployee()
    expect(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
    return entreesSous(extraire(source.replace(avant, apres), plan), plan)
  }
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
  }
  const commeLaBase = (copie: Copie) => () => {
    for (const c of BATTERIE) expect(paires(copie.cotisationsAEcrire(c.ecritures, c.lignes, c.cotisations, c.mode, null)), c.nom).toEqual(selon(true, c))
  }

  it('attrape une jumelle baissée — le jugement d’hier, que la base ne tient plus', () => {
    const derivee = planter(JUMELLE, 'const COTISATIONS_A_LA_VALIDATION_PREVUES = false\n')
    echoue(commeLaBase(derivee))
  })

  it('attrape un jugement au centime qui tolère de nouveau deux centimes', () => {
    const derivee = planter('&& auCentimeCotisation(e.montant) && centimesCotisation(e.montant) === centimesCotisation(a.montant))',
      '&& Math.abs(e.montant - a.montant) <= 0.02)')
    echoue(commeLaBase(derivee))
  })

  it('attrape les lignes d’un encaissement comptées parmi les lignes propres', () => {
    const derivee = planter('e.piece_id || e.facture_id || e.encaissement_id) continue', 'e.piece_id || e.facture_id) continue')
    echoue(commeLaBase(derivee))
  })

  it('attrape les lignes d’une facture comptées parmi les lignes propres', () => {
    const derivee = planter('e.piece_id || e.facture_id || e.encaissement_id) continue', 'e.piece_id || e.encaissement_id) continue')
    echoue(commeLaBase(derivee))
  })
})

describe('agent-comptable / points_a_traiter lit les échéances de cotisation', () => {
  const source = sourceDeployee()
  const corps = source.slice(source.indexOf('if (nom === "points_a_traiter")'), source.indexOf('return { erreur: `Outil inconnu'))

  it('lit les échéances et ce qui les paie, sous le même refus de lecture partielle', () => {
    // Et le jour d'un paiement depuis le compte personnel (ligne 26.6), qui fait refuser un rapprochement.
    // Et la part « autres impôts » (EXP58-Q6), la constante levée seulement : sa colonne n'existe qu'avec sa migration.
    expect(corps).toMatch(/from\("cotisations_declarees"\)\.select\(AUTRES_IMPOTS_DES_COTISATIONS_PREVUS\s*\?\s*"id, echeance, montant_appele, montant_verse, montant_csg_crds, montant_autres_impots, paiement_personnel_le"\s*:\s*"id, echeance, montant_appele, montant_verse, montant_csg_crds, paiement_personnel_le"[^)]*\)\.eq\("dossier_id", dossierId\)\.order\("id"\)/)
    // Le relevé entier porte ce qui décide d'un refus : le lien, et tout autre classement du mouvement.
    expect(corps).toMatch(/from\("lignes_bancaires"\)\.select\("id, date, montant, statut, piece_id, reglement_groupe, cotisation_id, categorie_id, compte_bilan, prelevement_personnel, emprunt_id, [^"]*ventilee\b[^"]*"[^)]*\)\.eq\("dossier_id", dossierId\)\.order\("id"\)/)
    expect(corps).toMatch(/rReleve, rParts, rReglements, rCotisations[^\]]*\]\s*\.filter\(\(r\) => !r\.complete\)/)
  })

  it('lit la facture et l’encaissement de chaque écriture : leurs lignes ne sont pas propres au mouvement', () => {
    // Sans eux, la ligne d'un encaissement passerait pour propre au mouvement (son `encaissement_id` absent), et l'assistant,
    // la jumelle levée, jugerait autrement que la base.
    expect(corps).toMatch(/from\("ecritures_brouillon"\)\.select\("date, compte, libelle, sens, montant, piece_id, ligne_bancaire_id, [^"]*\bfacture_id, encaissement_id\b[^"]*"/)
  })

  it('rend les deux points de la Checklist, selon le modèle du dossier', () => {
    expect(corps).toContain('const cotisationsSansEcriture = cotisationsAEcrire(ecrituresTyped, rReleve.lignes, rCotisations.lignes, modele.mode, frontiere, plan, banques)')
    expect(corps).toContain('const cotisationsRefusees = rapprochementsCotisationRefuses(rReleve.lignes, rCotisations.lignes, modele.mode, frontiere)')
    expect(corps).toMatch(/echeances_de_cotisation_payees_dont_l_ecriture_manque_ou_n_est_plus_a_jour: cotisationsSansEcriture\.length/)
    expect(corps).toMatch(/rapprochements_d_une_echeance_de_cotisation_qui_ne_peuvent_pas_s_ecrire: cotisationsRefusees\.length/)
  })

  it('dit au modèle qu’une échéance rapprochée s’écrit sans pièce, au 646000 et au 108000 en trésorerie', () => {
    expect(source).toMatch(/Une ÉCHÉANCE DE COTISATION rapprochée d'un mouvement s'écrit face au \$\{plan\.banque\}, sans pièce : la cotisation au \$\{plan\.cotisations_exploitant\}[^\n]*mode_comptable === "engagement" \? "" : ` et sa CSG-CRDS, quand elle est saisie, au \$\{plan\.exploitant\} Compte de l'exploitant ; elle compte dans la 2035 à la date et au montant du prélèvement[^`]*`\}(\$\{AUTRES_IMPOTS_DES_COTISATIONS_PREVUS \? `[^`]*` : ""\})?\. Ce n'est pas une anomalie\./)
    // Et la description de l'outil les annonce, pour que le modèle sache les demander.
    expect(source).toMatch(/échéances de cotisation payées dont l'écriture manque ou n'est plus à jour, rapprochements d'une échéance de cotisation qui ne peuvent pas s'écrire/)
  })

  it('dit au modèle qu’une échéance payée depuis le compte personnel s’écrit face au compte du dirigeant, sans pièce ni mouvement', () => {
    expect(source).toMatch(/Une ÉCHÉANCE DE COTISATION PAYÉE DEPUIS LE COMPTE PERSONNEL de l'exploitant \(un apport\) s'écrit au jour de ce paiement, sans pièce ni mouvement, au journal des opérations diverses : la cotisation au \$\{plan\.cotisations_exploitant\} face au compte du dirigeant — \$\{dossierRow\.mode_comptable === "engagement" \? dossierRow\.compte_notes_de_frais \+ ", toute l'échéance" : `\$\{plan\.exploitant\} Compte de l'exploitant, pour l'échéance hors CSG-CRDS[^`]*`\}[^\n]*Une échéance ne se paie que d'une façon : par un mouvement rapproché ou par le compte personnel\. Ce n'est pas une anomalie\./)
  })
})

describe.each(PLANS_DES_GARDES)('le garde-fou du bloc COTISATION sait encore échouer, sous le %s', (_plan, plan) => {
  // Sous chaque plan : la copie extraite sous lui, et ses entrées comme celles de src/lib portées sous lui (`entreesSous`).
  const { cotisationsAEcrire, ecritureDeLaCotisation, montantDeLEcheance, rapprochementsCotisationRefuses, refusRapprochementCotisation } = entreesSous(lib_cotisationRapprochee, plan)
  const planter = (...remplacements: [string, string][]) => {
    let source = sourceDeployee()
    for (const [avant, apres] of remplacements) {
      expect(source.split(avant).length - 1, `motif à planter introuvable ou ambigu : ${avant}`).toBe(1)
      source = source.replace(avant, apres)
    }
    return entreesSous(extraire(source, plan), plan)
  }
  // Une dérive doit faire échouer une ASSERTION, pas lever pour une autre raison (voir le bloc EMPRUNT).
  const echoue = (f: () => void) => {
    let erreur: unknown = null
    try { f() } catch (e) { erreur = e }
    expect((erreur as Error | null)?.name, `la dérive n'a pas fait échouer une assertion : ${String(erreur)}`).toBe('AssertionError')
    expect(String(erreur), 'un motif introuvable n’est pas une dérive attrapée').not.toMatch(/motif à planter introuvable|introuvable ou ambigu/)
  }
  const memesRefus = (copie: Copie) => {
    for (const l of MOUVEMENTS) {
      for (const c of ECHEANCES) {
        for (const mode of MODES) {
          expect(copie.refusRapprochementCotisation(l, c, mode) === null, `${l.id} / ${c.id} / ${mode}`)
            .toBe(refusRapprochementCotisation(l, c, mode) === null)
        }
      }
    }
  }

  it('attrape un versement saisi qui ne primerait plus sur l’appel', () => {
    const derivee = planter(['  return c.montant_verse ?? c.montant_appele\n}\n\n// La CSG-CRDS que l\'écriture porte au 108000', '  return c.montant_appele\n}\n\n// La CSG-CRDS que l\'écriture porte au 108000'])
    echoue(() => { for (const c of ECHEANCES) expect(derivee.montantDeLEcheance(c)).toBe(montantDeLEcheance(c)) })
  })

  it('attrape une CSG-CRDS portée au 108000 en engagement', () => {
    const derivee = planter(['  return mode === "tresorerie" && c.montant_csg_crds != null ? Math.abs(c.montant_csg_crds) : 0\n}\n\n// Pourquoi ce rapprochement', '  return c.montant_csg_crds != null ? Math.abs(c.montant_csg_crds) : 0\n}\n\n// Pourquoi ce rapprochement'])
    echoue(() => expect(derivee.ecritureDeLaCotisation({ montant: -500 }, cotisation({ montant_csg_crds: 48.5 }), 'engagement'))
      .toEqual(sansLibelle(ecritureDeLaCotisation(ligne({}), cotisation({ montant_csg_crds: 48.5 }), 'engagement', plan))))
  })

  it('attrape un encaissement qui paierait un appel', () => {
    const derivee = planter(['  if (montant > 0 && ligne.montant > 0) return "encaissement_sur_un_appel"\n', ''])
    echoue(() => memesRefus(derivee))
  })

  it('attrape un mouvement écrit sur un compte de bilan qui s’écrirait quand même', () => {
    const derivee = planter(['  if (ligne.compte_bilan) return "ecrit_sur_un_compte_de_bilan"\n', ''])
    echoue(() => memesRefus(derivee))
  })

  it('attrape un compte de bilan refusé après les autres classements', () => {
    const derivee = planter(
      ['  if (ligne.compte_bilan) return "ecrit_sur_un_compte_de_bilan"\n', ''],
      ['ligne.ventilee || ligne.prelevement_personnel) return "deja_classe"\n', 'ligne.ventilee || ligne.prelevement_personnel) return "deja_classe"\n  if (ligne.compte_bilan) return "ecrit_sur_un_compte_de_bilan"\n'],
    )
    // L'ordre se lit au CODE rendu, pas à la seule présence d'un refus.
    echoue(() => {
      const l = MOUVEMENTS.find((m) => m.id === 'bilan-piece')!
      const code = derivee.refusRapprochementCotisation(l, cotisation({}), 'tresorerie')
      expect(refusRapprochementCotisation(l, cotisation({}), 'tresorerie')).toMatch(PHRASE_DU_CODE[code!])
    })
  })

  it('attrape un mouvement qui paie une déclaration de TVA et s’écrirait quand même', () => {
    const derivee = planter(['  if (ligne.declaration_tva_id) return "paie_une_declaration_de_tva"\n', ''])
    echoue(() => memesRefus(derivee))
  })

  it('attrape une déclaration de TVA refusée après les autres classements', () => {
    const derivee = planter(
      ['  if (ligne.declaration_tva_id) return "paie_une_declaration_de_tva"\n', ''],
      ['ligne.ventilee || ligne.prelevement_personnel) return "deja_classe"\n', 'ligne.ventilee || ligne.prelevement_personnel) return "deja_classe"\n  if (ligne.declaration_tva_id) return "paie_une_declaration_de_tva"\n'],
    )
    // L'ordre se lit au CODE rendu, pas à la seule présence d'un refus.
    echoue(() => {
      const l = MOUVEMENTS.find((m) => m.id === 'tva-piece')!
      const code = derivee.refusRapprochementCotisation(l, cotisation({}), 'tresorerie')
      expect(refusRapprochementCotisation(l, cotisation({}), 'tresorerie')).toMatch(PHRASE_DU_CODE[code!])
    })
  })

  it('attrape un mouvement déjà classé ailleurs qui s’écrirait quand même', () => {
    const derivee = planter(['ligne.emprunt_id || ligne.ventilee || ligne.prelevement_personnel) return "deja_classe"', 'ligne.emprunt_id) return "deja_classe"'])
    echoue(() => memesRefus(derivee))
  })

  it('attrape une CSG-CRDS au-delà du mouvement qui ne serait plus refusée', () => {
    const derivee = planter(['  if (centimesCotisation(csg) > centimesCotisation(Math.abs(ligne.montant))) return "csg_au_dela_du_mouvement"\n', ''])
    echoue(() => memesRefus(derivee))
  })

  it('attrape une écriture qui garde ses lignes à zéro', () => {
    const derivee = planter(['  ].filter((l) => l.montant > 0)\n}\n\n// Les mouvements rapprochés d\'une échéance LUE', '  ]\n}\n\n// Les mouvements rapprochés d\'une échéance LUE'])
    echoue(() => expect(derivee.ecritureDeLaCotisation({ montant: -500 }, cotisation({}), 'tresorerie'))
      .toEqual(sansLibelle(ecritureDeLaCotisation(ligne({}), cotisation({}), 'tresorerie', plan))))
  })

  it('attrape un remboursement écrit dans le sens d’un prélèvement', () => {
    const derivee = planter(['  const sensCompte = sortie ? "debit" : "credit"\n  return [\n    { compte: plan.banque, sens: sortie ? "credit" : "debit", montant: total / 100 },\n    { compte: plan.cotisations_exploitant', '  const sensCompte = "debit"\n  return [\n    { compte: plan.banque, sens: "credit", montant: total / 100 },\n    { compte: plan.cotisations_exploitant'])
    echoue(() => expect(derivee.ecritureDeLaCotisation({ montant: 120 }, cotisation({ montant_appele: -120 }), 'tresorerie'))
      .toEqual(sansLibelle(ecritureDeLaCotisation(ligne({ montant: 120 }), cotisation({ montant_appele: -120 }), 'tresorerie', plan))))
  })

  it('attrape un rapprochement refusé compté parmi les échéances à écrire', () => {
    const derivee = planter(['    && !refusRapprochementCotisation(ligne, cotisation, mode)\n    && nonConforme(', '    && nonConforme('])
    const lignes = [ligne({ id: 'l-refusee', cotisation_id: 'refusee', montant: 500 })]
    const cotisations = [cotisation({ id: 'refusee' })]
    echoue(() => expect(paires(derivee.cotisationsAEcrire([], lignes, cotisations, 'tresorerie', null)))
      .toEqual(paires(cotisationsAEcrire([], lignes, cotisations, 'tresorerie', null, plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))))
  })

  it('attrape une écriture jugée à la date de l’échéance plutôt qu’à celle du mouvement', () => {
    const derivee = planter(['ecritureDeLaCotisation(ligne, cotisation, mode, duMouvement), ligne.date)', 'ecritureDeLaCotisation(ligne, cotisation, mode, duMouvement), cotisation.echeance)'])
    // Prélevée le 9 mars pour une échéance du 5 : l'écriture juste porte le 9.
    const lignes = [ligne({ id: 'l-tard', date: '2026-03-09' })]
    const cotisations = [cotisation({})]
    const ecritures = conforme(lignes[0], cotisations[0], 'tresorerie')
    echoue(() => expect(paires(derivee.cotisationsAEcrire(ecritures, lignes, cotisations, 'tresorerie', null)))
      .toEqual(paires(cotisationsAEcrire(ecritures, lignes, cotisations, 'tresorerie', null, plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))))
  })

  // LA FRONTIÈRE DE VALIDATION : un paiement d'un exercice validé ne se réclame plus, ni son écriture ni son refus.
  it('attrape une copie qui réclame l’écriture d’un paiement figé', () => {
    const derivee = planter(['    !estFigee(ligne.date, frontiere)\n    && !refusRapprochementCotisation(', '    !refusRapprochementCotisation('])
    const lignes = [ligne({ id: 'l-figee' })]
    const cotisations = [cotisation({})]
    echoue(() => expect(paires(derivee.cotisationsAEcrire([], lignes, cotisations, 'tresorerie', '2026-03-05')))
      .toEqual(paires(cotisationsAEcrire([], lignes, cotisations, 'tresorerie', '2026-03-05', plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))))
  })

  it('attrape une copie qui dit le refus d’un rapprochement figé', () => {
    const derivee = planter(['    if (estFigee(ligne.date, frontiere)) return []\n', ''])
    const lignes = [ligne({ id: 'l-refusee', montant: 500 })]
    const cotisations = [cotisation({})]
    echoue(() => expect(paires(derivee.rapprochementsCotisationRefuses(lignes, cotisations, 'tresorerie', '2026-03-05')))
      .toEqual(paires(rapprochementsCotisationRefuses(lignes, cotisations, 'tresorerie', '2026-03-05'))))
  })

  it('attrape un mouvement non rapproché qui paierait encore', () => {
    const derivee = planter(['    if (ligne.statut !== "rapprochee" || !ligne.cotisation_id) continue\n    const cotisation = parId.get', '    if (!ligne.cotisation_id) continue\n    const cotisation = parId.get'])
    const lignes = [ligne({ id: 'l-non-rapprochee', statut: 'non_rapprochee' })]
    const cotisations = [cotisation({})]
    echoue(() => expect(paires(derivee.cotisationsAEcrire([], lignes, cotisations, 'tresorerie', null)))
      .toEqual(paires(cotisationsAEcrire([], lignes, cotisations, 'tresorerie', null, plan, banquesDuDossier({ etat: 'sans_objet' }, plan)))))
  })
})
