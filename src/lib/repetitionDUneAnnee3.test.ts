// LA RÉPÉTITION D'UNE ANNÉE, TROISIÈME PASSE (MVP-D6) — l'année 2025 d'un praticien de santé BNC en trésorerie, exonéré, TIRÉE
// d'une graine fixe (src/test/repetitionTiree.ts), rejouée par les vrais moteurs dans l'ordre du cabinet. Aucun chiffre attendu
// écrit à la main : des INVARIANTS qui croisent deux modules sur la même année — l'import et le contrôle des soldes, le relevé
// et le 512, la 2035 et ses sources, la 2035 et les écritures, le FEC et le relevé, la Vue d'ensemble et ce qui reste à faire,
// l'ordre des entrées et le fuseau de la machine. Les deux premières passes (repetitionDUneAnnee.test.ts, …2.test.ts) gardent
// leurs attendus tirés à la main ; celle-ci joue ce qu'elles n'ont pas (note de frais de l'exploitant, cotisation payée du
// compte personnel, CARPIMKO et régularisation, bien repris, emprunt, paiements de l'assurance maladie associés, mois importé
// deux fois, OFX parmi des CSV). Le calcul se paie une fois, dans le `beforeAll`.

import { beforeAll, describe, expect, it } from 'vitest'
import { tirage } from '../test/encaissementsBatterie'
import { arrondirPourFormulaire } from './cases2035'
import { casesQuiDifferent, demandeDeValidation, instantane2035, lireInstantane2035, postesDeLInstantane } from './validationExercice'
import {
  ANNEE, LOYER, PLAN, RECETTES, c, composer, tirerLAnnee, type AnneeTiree, type Composition, type Perturbation,
} from '../test/repetitionTiree'

const GRAINES = [20251231, 7]

interface Passe { annee: AnneeTiree; base: Composition; melangee: Composition; auckland: Composition; newYork: Composition }
const passes = new Map<number, Passe>()
const perturbees = new Map<Perturbation, Composition>()
const PERTURBATIONS: Perturbation[] = [
  'mouvement-libre', 'piece-a-valider', 'credit-am-non-associe', 'doublon-valide', 'aout-non-importe', 'cotisation-non-rapprochee',
  'dotation-non-ecrite', 'note-de-frais-rapprochee',
]

function melangeur(graine: number) {
  const suivant = tirage(graine)
  return <T,>(liste: readonly T[]): T[] => {
    const copie = [...liste]
    for (let i = copie.length - 1; i > 0; i--) {
      const j = Math.floor(suivant() * (i + 1))
      ;[copie[i], copie[j]] = [copie[j], copie[i]]
    }
    return copie
  }
}

function sousLeFuseau<R>(fuseau: 'Pacific/Auckland' | 'America/New_York', f: () => R): R {
  const avant = process.env.TZ
  process.env.TZ = fuseau
  try {
    // Le fuseau a bien changé pour ce processus (un fil de Vitest peut garder le sien) : sinon l'invariant serait vide.
    const decalage = new Date(Date.UTC(ANNEE, 5, 1, 12)).getTimezoneOffset()
    const attendu = { 'Pacific/Auckland': -720, 'America/New_York': 240 }[fuseau]
    if (decalage !== attendu) throw new Error(`Le fuseau ${fuseau} n'a pas pris : décalage ${decalage}, attendu ${attendu}.`)
    return f()
  } finally {
    process.env.TZ = avant
  }
}

beforeAll(() => {
  for (const graine of GRAINES) {
    const annee = tirerLAnnee(graine)
    passes.set(graine, {
      annee, base: composer(annee), melangee: composer(annee, { melanger: melangeur(graine + 1) }),
      auckland: sousLeFuseau('Pacific/Auckland', () => composer(annee)), newYork: sousLeFuseau('America/New_York', () => composer(annee)),
    })
  }
  const annee = passes.get(GRAINES[0])!.annee
  for (const p of PERTURBATIONS) perturbees.set(p, composer(annee, { perturbation: p }))
}, 120_000)

const lignesDuFec = (fec: string) => fec.split('\r\n').filter((l) => l !== '').slice(1).map((l) => l.split('\t'))
const montantFec = (x: string) => c(Number(x.replace(',', '.')))
const signales = (k: Composition) => k.checklist.filter((x) => x.nb > 0).map((x) => `${x.severite} ${x.id} (${x.nb})`)
const sommeDes = (contributions: Composition['declaration']['contributions']) => contributions.reduce((s, x) => s + x.centimes, 0)

describe.each(GRAINES)('la répétition tirée de 2025 (graine %i)', (graine) => {
  const p = () => passes.get(graine)!

  it('l’import : douze relevés (onze CSV, un OFX) entrent en entier, le mois importé deux fois n’ajoute rien, chaque contrôle boucle', () => {
    const { annee, base } = p()
    expect(base.releve.lignes).toHaveLength(annee.mouvements.length)
    expect([...base.releve.controles.values()].filter((k) => !k.coherent)).toEqual([])
    // Le second import de mars n'a rien inséré : son contrôle, recalculé sur ses propres opérations, boucle aussi.
    expect(base.releve.controles.get(`releve-${ANNEE}-03-bis.csv`)?.coherent).toBe(true)
  })

  it('chaque mouvement du relevé a exactement une issue', () => {
    const issues = (l: Composition['lignes'][number]) => [
      l.piece_id !== null, l.cotisation_id !== null, l.categorie_id !== null, l.prelevement_personnel, l.emprunt_id !== null,
      l.compte_bilan !== null, l.encaissements_de_factures,
    ].filter(Boolean).length
    expect(p().base.lignes.filter((l) => issues(l) !== 1).map((l) => `${l.date} ${l.libelle} ${l.montant}`)).toEqual([])
  })

  it('le 512 au 31/12 est le solde du relevé, et celui que le dernier contrôle imprime', () => {
    const { annee, base } = p()
    const solde512 = c(base.balance.find((b) => b.compte === PLAN.banque)?.solde ?? NaN)
    const releve = c(annee.soldeOuverture) + base.lignes.reduce((s, l) => s + c(l.montant), 0)
    expect(solde512).toBe(releve)
    expect(c(base.releve.controles.get(`releve-${ANNEE}-12.csv`)!.soldeFinal)).toBe(releve)
  })

  it('les recettes de la 2035 sont les crédits classés en recettes, les encaissements de l’année et la caisse', () => {
    const { annee, base } = p()
    const credits = annee.mouvements.filter((x) => x.classement.type === 'categorie' && x.classement.categorie === RECETTES).reduce((s, x) => s + c(x.montant), 0)
    const encaisses = annee.factures.filter((f) => f.paiement !== null).reduce((s, f) => s + c(f.facture.montant_ttc), 0)
    const caisse = annee.operationsDeCaisse.filter((o) => o.genre === 'recette').reduce((s, o) => s + c(o.montant), 0)
    expect(c(base.declaration.totalRecettes)).toBe(credits + encaisses + caisse)
    expect(sommeDes(base.declaration.contributions.filter((x) => x.nature === 'recette'))).toBe(c(base.declaration.totalRecettes))
    expect(c(base.cases.get('AA') ?? NaN)).toBe(c(base.declaration.totalRecettes))
  })

  it('aucune pièce comptée deux fois : chaque pièce de dépense compte une fois son montant, la note de frais à sa date', () => {
    const { annee, base } = p()
    const parPiece = new Map<string, number>()
    for (const x of base.declaration.contributions) if (x.source.type === 'piece') parPiece.set(x.source.id, (parPiece.get(x.source.id) ?? 0) + x.centimes)
    const immobilisees = new Set(annee.immobilisations.map((i) => i.piece_id))
    const attendues = annee.pieces.filter((x) => !immobilisees.has(x.id))
    expect([...parPiece.keys()].sort()).toEqual(attendues.map((x) => x.id).sort())
    expect(attendues.filter((x) => parPiece.get(x.id) !== c(x.montant_ttc!)).map((x) => x.id)).toEqual([])
    expect(base.declaration.sansPaiementConnu).toEqual([])
  })

  it('le loyer, l’emprunt et les cotisations : chaque mouvement classé compte une fois, sous sa source', () => {
    const { annee, base } = p()
    const loyer = annee.mouvements.filter((x) => x.classement.type === 'categorie' && x.classement.categorie === LOYER).reduce((s, x) => s - c(x.montant), 0)
    expect(sommeDes(base.declaration.contributions.filter((x) => x.source.type === 'mouvement' && x.source.ligne.categorie_id === LOYER.id))).toBe(loyer)
    const cotisees = new Set(base.declaration.contributions.filter((x) => x.source.type === 'cotisation').map((x) => x.source.type === 'cotisation' ? x.source.id : ''))
    expect([...cotisees].sort()).toEqual(annee.cotisations.map((k) => k.id).sort())
  })

  it('la 2035 concorde avec les écritures, et l’année se valide sans réserve', () => {
    const { base } = p()
    expect(base.concordance.ecarts).toEqual([])
    expect(base.concordance.concorde).toBe(true)
    expect(base.validation.prealables.map((x) => `${x.bloquant ? 'bloquant' : 'avertissement'} ${x.id}`)).toEqual([])
    expect(base.validation.validable).toBe(true)
  })

  // Hors du montant inhabituel (OEC9Q2-Q1 (A), 08/12/2026), une attention qui ne réclame aucun geste : l'année tirée porte des
  // montants qui passent dix fois la médiane de leur sens (un débit de la graine 20251231 ; dix-huit crédits de la graine 7), la règle
  // telle que le cabinet l'a fixée, à revoir sur la répétition.
  it('la Vue d’ensemble de l’année faite ne réclame rien', () => {
    expect(signales(p().base).filter((s) => !s.startsWith('attention montants-inhabituels ('))).toEqual([])
  })

  it('l’instantané que la validation fige se relit, redonne la 2035 recalculée case par case, et ses postes en sont la somme', () => {
    const { base } = p()
    const ecrit = instantane2035(base.declaration, base.cases, arrondirPourFormulaire(new Map(base.cases), ANNEE), { nom: null, activite: null, siret: null })
    // La 2035 a lu la caisse : la version 3, que la base garde en jsonb et que l'écran d'un exercice validé relit.
    expect(ecrit.version).toBe(3)
    const relu = lireInstantane2035(JSON.parse(JSON.stringify(ecrit)))
    if (relu === null) throw new Error('L’instantané écrit ne se relit pas.')
    expect(casesQuiDifferent(relu, base.cases)).toEqual([])
    const postes = postesDeLInstantane(relu)
    const somme = (nature: 'recette' | 'depense') => postes.filter((x) => x.nature === nature).reduce((s, x) => s + c(x.montant), 0)
    expect([somme('recette'), somme('depense')]).toEqual([c(base.declaration.totalRecettes), c(base.declaration.totalDepenses)])
  })

  it('la demande de validation porte chaque ligne du brouillon et chaque à-nouveau, une fois', () => {
    const { annee, base } = p()
    const demande = demandeDeValidation(base.numerotation, null)
    expect(new Set(demande.p_lignes.map((l) => l.id)).size).toBe(base.brouillon.length)
    expect(demande.p_lignes).toHaveLength(base.brouillon.length)
    expect(demande.p_a_nouveaux.map((a) => a.id).sort()).toEqual(annee.aNouveaux.map((a) => a.id).sort())
  })

  it('le FEC : chaque écriture et chaque journal s’équilibrent, et son 512 est le relevé', () => {
    const { annee, base } = p()
    const lignes = lignesDuFec(base.fec)
    const solde = (cle: (l: string[]) => string) => {
      const m = new Map<string, number>()
      for (const l of lignes) m.set(cle(l), (m.get(cle(l)) ?? 0) + montantFec(l[11]) - montantFec(l[12]))
      return [...m].filter(([, s]) => s !== 0)
    }
    expect(solde((l) => `${l[0]}|${l[2]}`)).toEqual([])
    expect(solde((l) => l[0])).toEqual([])
    const banque = lignes.filter((l) => l[4] === PLAN.banque).reduce((s, l) => s + montantFec(l[11]) - montantFec(l[12]), 0)
    expect(banque).toBe(c(annee.soldeOuverture) + base.lignes.reduce((s, l) => s + c(l.montant), 0))
    expect(lignes).toHaveLength(base.brouillon.length + annee.aNouveaux.length)
  })

  it('la piste d’audit suit chaque écriture jusqu’à sa preuve', () => {
    const { annee, base } = p()
    expect(base.piste.filter((l) => l.ecritureId !== null)).toHaveLength(base.brouillon.length + annee.aNouveaux.length)
    expect(base.piste.filter((l) => l.manque.length > 0).map((l) => `${l.date} ${l.compte} ${l.libelle} : ${l.manque.join(' ; ')}`)).toEqual([])
  })

  it('les entrées dans un autre ordre rendent la même 2035, la même Vue d’ensemble, les mêmes préalables', () => {
    const { base, melangee } = p()
    expect(melangee.cases).toEqual(base.cases)
    expect(c(melangee.declaration.resultat)).toBe(c(base.declaration.resultat))
    expect(signales(melangee)).toEqual(signales(base))
    expect(melangee.validation.prealables.map((x) => x.id)).toEqual(base.validation.prealables.map((x) => x.id))
    expect(melangee.concordance.concorde).toBe(base.concordance.concorde)
  })

  it.each([['Pacific/Auckland', 'auckland'], ['America/New_York', 'newYork']] as const)('sous %s, rien ne change', (_, cle) => {
    const { base } = p()
    const ailleurs = p()[cle]
    expect(ailleurs.cases).toEqual(base.cases)
    expect(ailleurs.fec).toBe(base.fec)
    expect(signales(ailleurs)).toEqual(signales(base))
    expect(ailleurs.validation.prealables.map((x) => x.id)).toEqual(base.validation.prealables.map((x) => x.id))
  })
})

describe('la répétition tirée de 2025 : ce qui reste à faire se dit, et seulement alors', () => {
  // L'année faite ne réclame rien (ci-dessus) : chaque geste retiré doit faire paraître SON signe, dans la Vue d'ensemble ou
  // dans les préalables de la validation — au 31/12 de l'année en cours, une dotation et une pièce à valider ne se disent
  // qu'aux préalables (la Vue d'ensemble n'attend la dotation qu'à l'année close, et compte les pièces à valider ailleurs).
  const SIGNES: Record<Perturbation, { vue: string[]; validation: string[] }> = {
    'mouvement-libre': { vue: ['lignes-non-rapprochees'], validation: ['mouvements-a-traiter'] },
    'piece-a-valider': { vue: [], validation: ['pieces-a-valider'] },
    'credit-am-non-associe': { vue: ['assurance-maladie-exercices-en-ecart'], validation: [] },
    'doublon-valide': { vue: ['doublons-probables'], validation: ['doublons-probables'] },
    'aout-non-importe': { vue: ['releves-en-rupture'], validation: ['banque-au-releve-retenue'] }, // retenu depuis VALID-BANQUE-Q1 (19/12/2026)
    'cotisation-non-rapprochee': { vue: ['lignes-non-rapprochees'], validation: ['mouvements-a-traiter', 'concordance'] },
    'dotation-non-ecrite': { vue: [], validation: ['dotations-a-ecrire', 'concordance'] },
    'note-de-frais-rapprochee': { vue: ['notes-de-frais-rapprochees'], validation: [] },
  }
  it.each(PERTURBATIONS)('« %s » : son signe paraît', (perturbation) => {
    const k = perturbees.get(perturbation)!
    const attendu = SIGNES[perturbation]
    expect(k.checklist.filter((x) => x.nb > 0).map((x) => x.id)).toEqual(expect.arrayContaining(attendu.vue))
    expect(k.validation.prealables.map((x) => x.id)).toEqual(expect.arrayContaining(attendu.validation))
    expect(attendu.vue.length + attendu.validation.length).toBeGreaterThan(0)
  })
})
