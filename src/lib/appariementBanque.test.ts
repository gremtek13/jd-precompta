import { describe, expect, it } from 'vitest'
import {
  JOURS_TOLERANCE,
  analyserAppariements,
  candidatsCotisations,
  candidatsPieces,
  ecartEnJours,
  echeancesEnFace,
  libelleExploitable,
  motsDuLibelle,
  motsIdentifiants,
  motsSeConfirment,
  piecesDuMemeMontant,
  piecesEnDeviseEnFace,
  piecesMontantIntrouvableEnBanque,
  planRapprochementAutomatique,
  sensCotisationCoherent,
  sousLesEcheancesEnFace,
  tiersConfirmeParBanque,
} from './appariementBanque'
import { AUCUN_HORS_DES_LOTS } from './mouvementsDesVentes'
import { AUCUNE_FACTURE_SOURCE } from './facturesSources'
import type { CotisationRapprochable } from './appariementBanque'
import type { LigneBancaire, Piece } from './types'

const piece = (o: Partial<Piece>): Piece =>
  ({
    id: 'p1', type_piece: 'achat', statut: 'a_valider', tiers: 'Transmedical',
    date_piece: '2025-06-01', montant_ttc: 38.4, montant_ht: 32, montant_tva: 6.4,
    ...o,
  }) as Piece

const ligne = (o: Partial<LigneBancaire>): LigneBancaire =>
  ({
    id: 'l1', statut: 'non_rapprochee', date: '2025-06-05', montant: -38.4,
    libelle: 'PRLV SEPA TRANSMEDICAL', libelle_brut: null,
    ...o,
  }) as LigneBancaire

describe('libelleExploitable', () => {
  it('retombe sur la ligne brute quand le libellé est le générique de l’import', () => {
    // Sur le premier relevé réel, 250 lignes sur 385 avaient ce générique parce que la colonne
    // « Libellé » choisie au mapping était vide — le vrai texte de la banque était dans la ligne
    // brute. Sans ce repli, les deux tiers du relevé ne peuvent confirmer aucun fournisseur.
    expect(libelleExploitable({
      libelle: 'Mouvement bancaire',
      libelle_brut: '05/06/2025 | -38,4 | Virement |  | PRLV SEPA TRANSMEDICAL |  |  | ',
    })).toContain('TRANSMEDICAL')
  })

  it('préfère le libellé quand il dit quelque chose', () => {
    expect(libelleExploitable({ libelle: 'PRLV SEPA MACSF', libelle_brut: 'autre chose' })).toBe('PRLV SEPA MACSF')
  })

  it('rend une chaîne vide quand rien n’est exploitable', () => {
    expect(libelleExploitable({ libelle: 'Mouvement bancaire', libelle_brut: null })).toBe('')
  })
})

describe('motsIdentifiants', () => {
  it('écarte les mots trop courts pour identifier quoi que ce soit', () => {
    expect(motsIdentifiants('SA BIO SAS')).toEqual([])
  })

  it('écarte les mots que tout le monde partage', () => {
    // « Cabinet Martin » et « Cabinet Dupont » se confirmeraient l'un l'autre sur « cabinet ».
    expect(motsIdentifiants('Cabinet Martin')).toEqual(['martin'])
    expect(motsIdentifiants('Societe Generale France')).toEqual(['generale'])
  })

  it('ignore accents, casse et ponctuation', () => {
    expect(motsIdentifiants('PRÉVOYANCE Santé-du-Sud')).toEqual(['prevoyance', 'sante'])
  })
})

describe('tiersConfirmeParBanque', () => {
  it('confirme malgré le bruit que l’OCR colle autour du nom', () => {
    // Cas réel : un bout du slogan de la facture recopié dans le champ fournisseur.
    expect(tiersConfirmeParBanque('Transmedical\net soigner redevient', 'PRLV SEPA TRANSMEDICAL')).toBe(true)
  })

  it('refuse le cas qui a motivé ce critère', () => {
    // Pièce réelle à 198 € : bon montant, bonne date, un seul candidat — et un fournisseur lu
    // « DARNIS JEREMY », le nom du client lui-même, alors que la banque dit Transmedical. Les deux
    // premiers critères la validaient avec un fournisseur faux.
    expect(tiersConfirmeParBanque('DARNIS JEREMY', 'PRLV SEPA TRANSMEDICAL')).toBe(false)
  })

  it('ne confirme rien sans fournisseur lu sur la pièce', () => {
    expect(tiersConfirmeParBanque(null, 'PRLV SEPA TRANSMEDICAL')).toBe(false)
    expect(tiersConfirmeParBanque('  ', 'PRLV SEPA TRANSMEDICAL')).toBe(false)
  })

  it('ne confirme rien sans libellé bancaire', () => {
    expect(tiersConfirmeParBanque('Transmedical', '')).toBe(false)
  })

  it('confirme malgré un libellé bancaire tronqué', () => {
    expect(tiersConfirmeParBanque('MACSF Assurances', 'PRLV SEPA MACSF-ASSU-')).toBe(true)
    // Troncature en plein milieu d'un mot : les relevés coupent à longueur fixe. Exiger l'égalité
    // stricte ferait passer ce fournisseur, pourtant sans ambiguïté, à l'arbitrage manuel.
    expect(tiersConfirmeParBanque('SwissLife Prévoyance', 'PRLV SEPA SWISSLIFE PREVOYAN')).toBe(true)
    // Et dans l'autre sens : la pièce porte le nom court, la banque le nom complet.
    expect(tiersConfirmeParBanque('Swissl', 'PRLV SEPA SWISSLIFE')).toBe(true)
  })

  it('refuse un fournisseur dont le nom contient celui de la banque, sans être le même', () => {
    // Le sens de la recherche décide ici, et lui seul. On cherche le mot de la PIÈCE dans le libellé
    // de la BANQUE : « transmedical » n'est pas dans « medical service », donc refus.
    // Chercher dans l'autre sens trouverait « medical » À L'INTÉRIEUR de « transmedical » et
    // validerait un prélèvement d'un tout autre fournisseur, au centime et au jour près.
    expect(tiersConfirmeParBanque('Transmedical', 'PRLV SEPA MEDICAL SERVICE')).toBe(false)
    expect(tiersConfirmeParBanque('Medical Service', 'PRLV SEPA TRANSMEDICAL')).toBe(false)
  })

  it('ne se laisse pas confirmer par un mot générique commun aux deux', () => {
    expect(tiersConfirmeParBanque('Cabinet Dupont', 'PRLV SEPA CABINET MARTIN')).toBe(false)
  })
})

// Les deux moitiés de `tiersConfirmeParBanque`, que les candidats du relevé (lib/mouvementsDesVentes.ts) appellent pour ne
// normaliser chaque texte qu'une fois : le libellé de la banque d'un côté, le tiers de l'autre.
describe('motsDuLibelle et motsSeConfirment', () => {
  it('les mots du libellé : normalisés, de cinq caractères au moins, le préfixe d’un terminal carte détaché', () => {
    expect(motsDuLibelle('CB30CONVERGENCE Pâtisserie du Coin')).toEqual(['cb30convergence', 'convergence', 'patisserie'])
    expect(motsDuLibelle('VIR SEPA')).toEqual([])
  })

  it('un mot du tiers retrouvé au début d’un mot du libellé, dans un sens ou dans l’autre ; aucun mot, rien', () => {
    expect(motsSeConfirment(motsIdentifiants('Swisslife Prévoyance'), motsDuLibelle('PRLV SWISSLIFE PREVOYAN'))).toBe(true)
    expect(motsSeConfirment(motsIdentifiants('Transmedical'), motsDuLibelle('PRLV SEPA MEDICAL SERVICE'))).toBe(false)
    expect(motsSeConfirment([], motsDuLibelle('PRLV SWISSLIFE'))).toBe(false)
    expect(motsSeConfirment(motsIdentifiants('Swisslife'), [])).toBe(false)
  })
})

describe('analyserAppariements — ce qui est certain', () => {
  it('retient une pièce dont montant, date et fournisseur concordent', () => {
    const { certains, aArbitrer } = analyserAppariements([piece({})], [ligne({})], AUCUNE_FACTURE_SOURCE)
    expect(certains).toHaveLength(1)
    expect(certains[0].ecartJours).toBe(4)
    expect(aArbitrer).toEqual([])
  })

  it('n’apparie rien hors de la tolérance de date', () => {
    const { certains, aArbitrer } = analyserAppariements([piece({})], [ligne({ date: '2025-06-20' })], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })

  it('n’apparie rien sur un montant différent d’un centime', () => {
    const { certains, aArbitrer } = analyserAppariements([piece({})], [ligne({ montant: -38.42 })], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })

  it('ignore un mouvement déjà rapproché', () => {
    const { certains } = analyserAppariements([piece({})], [ligne({ statut: 'rapprochee' })], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
  })

  it('ignore une pièce sans montant ou sans date', () => {
    expect(analyserAppariements([piece({ montant_ttc: null })], [ligne({})], AUCUNE_FACTURE_SOURCE).certains).toEqual([])
    expect(analyserAppariements([piece({ date_piece: null })], [ligne({})], AUCUNE_FACTURE_SOURCE).certains).toEqual([])
  })
})

describe('analyserAppariements — ce qui part à l’arbitrage', () => {
  it('refuse quand deux mouvements peuvent convenir à la même pièce', () => {
    const a = analyserAppariements([piece({})], [ligne({ id: 'a' }), ligne({ id: 'b', date: '2025-06-03' })], AUCUNE_FACTURE_SOURCE)
    expect(a.certains).toEqual([])
    expect(a.aArbitrer.map((p) => p.motif)).toEqual(['plusieurs mouvements possibles', 'plusieurs mouvements possibles'])
  })

  it('refuse quand deux pièces se disputent le même mouvement', () => {
    // Cas réel : la même facture déposée deux fois, même date et même montant.
    const a = analyserAppariements([piece({ id: 'p1' }), piece({ id: 'p2' })], [ligne({})], AUCUNE_FACTURE_SOURCE)
    expect(a.certains).toEqual([])
    expect(a.aArbitrer.every((p) => p.motif === 'plusieurs pièces possibles')).toBe(true)
  })

  it('refuse un fournisseur que la banque ne confirme pas', () => {
    const a = analyserAppariements([piece({ tiers: 'DARNIS JEREMY' })], [ligne({})], AUCUNE_FACTURE_SOURCE)
    expect(a.certains).toEqual([])
    expect(a.aArbitrer[0].motif).toBe('fournisseur non confirmé par le libellé bancaire')
  })

  it('refuse une pièce sans fournisseur lu', () => {
    const a = analyserAppariements([piece({ tiers: null })], [ligne({})], AUCUNE_FACTURE_SOURCE)
    expect(a.aArbitrer[0].motif).toBe('aucun fournisseur lu sur la pièce')
  })

  it('refuse un achat rapproché d’un encaissement', () => {
    // Même montant, même date, bon fournisseur — mais l'argent est entré alors que la pièce est un
    // achat. C'est un remboursement, pas le paiement de cette facture.
    const a = analyserAppariements([piece({})], [ligne({ montant: 38.4 })], AUCUNE_FACTURE_SOURCE)
    expect(a.certains).toEqual([])
    expect(a.aArbitrer[0].motif).toBe('sens contraire au type de pièce')
  })

  it('attend un encaissement pour une vente', () => {
    const vente = piece({ type_piece: 'vente', tiers: 'Transmedical' })
    expect(analyserAppariements([vente], [ligne({ montant: 38.4 })], AUCUNE_FACTURE_SOURCE).certains).toHaveLength(1)
    expect(analyserAppariements([vente], [ligne({ montant: -38.4 })], AUCUNE_FACTURE_SOURCE).aArbitrer[0].motif)
      .toBe('sens contraire au type de pièce')
  })

  it('attend un encaissement pour un avoir sur achat', () => {
    // Un avoir fournisseur est une pièce d'achat à montant négatif : l'argent revient sur le compte.
    const avoir = piece({ montant_ttc: -38.4 })
    expect(analyserAppariements([avoir], [ligne({ montant: 38.4 })], AUCUNE_FACTURE_SOURCE).certains).toHaveLength(1)
  })
})

describe('analyserAppariements — ordre de présentation', () => {
  it('met le plus sûr en premier, puis le plus gros montant', () => {
    const a = analyserAppariements(
      [
        piece({ id: 'loin', date_piece: '2025-06-01', montant_ttc: 38.4 }),
        piece({ id: 'pres', date_piece: '2025-06-04', montant_ttc: 100 }),
        piece({ id: 'gros', date_piece: '2025-06-04', montant_ttc: 900 }),
      ],
      [
        ligne({ id: 'a', montant: -38.4 }),
        ligne({ id: 'b', montant: -100 }),
        ligne({ id: 'c', montant: -900 }),
      ], AUCUNE_FACTURE_SOURCE,
    )
    expect(a.certains.map((p) => p.piece.id)).toEqual(['gros', 'pres', 'loin'])
  })
})

describe('le scénario réel qui a servi de référence', () => {
  it('sépare 10 certains, 1 fournisseur faux et 2 doublons', () => {
    // Reconstitution du premier jeu réel : des mensualités Transmedical, une pièce dont l'OCR a lu le
    // nom du client en fournisseur, et une facture déposée deux fois.
    const mois = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']
    const pieces = mois.map((m) => piece({
      id: `ok-${m}`, date_piece: `2025-${m}-01`, montant_ttc: 38.4, tiers: 'Transmedical',
    }))
    const lignes = mois.map((m) => ligne({
      id: `l-${m}`, date: `2025-${m}-05`, montant: -38.4, libelle: 'PRLV SEPA TRANSMEDICAL',
    }))

    pieces.push(piece({ id: 'faux-tiers', date_piece: '2025-11-30', montant_ttc: 198, tiers: 'DARNIS JEREMY' }))
    lignes.push(ligne({ id: 'l-198', date: '2025-12-05', montant: -198, libelle: 'PRLV SEPA TRANSMEDICAL' }))

    pieces.push(piece({ id: 'doublon-a', date_piece: '2025-12-01', montant_ttc: 55, tiers: 'Transmedical' }))
    pieces.push(piece({ id: 'doublon-b', date_piece: '2025-12-01', montant_ttc: 55, tiers: 'Transmedical' }))
    lignes.push(ligne({ id: 'l-55', date: '2025-12-05', montant: -55, libelle: 'PRLV SEPA TRANSMEDICAL' }))

    const { certains, aArbitrer } = analyserAppariements(pieces, lignes, AUCUNE_FACTURE_SOURCE)
    expect(certains).toHaveLength(10)
    expect(certains.map((c) => c.piece.id).sort()).toEqual(mois.map((m) => `ok-${m}`).sort())

    const motifs = aArbitrer.map((p) => p.motif).sort()
    expect(motifs).toEqual([
      'fournisseur non confirmé par le libellé bancaire',
      'plusieurs pièces possibles',
      'plusieurs pièces possibles',
    ])
  })
})

describe('appariement d’une pièce en devise étrangère', () => {
  // Facture OpenAI d'août 2025 : 24,00 USD, convertie provisoirement 20,60 € au taux BCE. Le débit
  // réel n'est jamais égal à ce montant — la banque applique son propre cours et ses frais.
  const enUsd = (o: Partial<Piece> = {}) => piece({
    id: 'openai', tiers: 'OpenAI, LLC', date_piece: '2025-08-09',
    montant_ttc: 20.60, montant_ht: 17.17, montant_tva: 3.43,
    devise: 'USD', montant_devise: 24, taux_change: 1.1648, ...o,
  })

  it('apparie un débit proche, que l’égalité au centime rejetterait', () => {
    const debit = ligne({ date: '2025-08-12', montant: -20.68, libelle: 'CB59OPENAI          09/08/25' })
    const { certains } = analyserAppariements([enUsd()], [debit], AUCUNE_FACTURE_SOURCE)
    expect(certains).toHaveLength(1)
    expect(certains[0].ligne.montant).toBe(-20.68)
  })

  it('n’apparie pas un mouvement hors de la borne de vraisemblance', () => {
    // Même fournisseur, même semaine, mais 34 € pour une facture de 24 USD : ce n'est pas un écart
    // de change, c'est un autre mouvement.
    const debit = ligne({ date: '2025-08-12', montant: -34.00, libelle: 'CB59OPENAI          09/08/25' })
    const { certains, aArbitrer } = analyserAppariements([enUsd()], [debit], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })

  it('écarte le prélèvement MACSF réel, que le montant et la date laissaient passer', () => {
    // Le cas qui justifie de garder TROIS signaux. Relevé réel du dossier : un prélèvement
    // d'assurance de 19,72 € le 14/08, soit 4,3 % sous la conversion provisoire — dans la borne — et
    // cinq jours après la facture — dans la tolérance. Seul le libellé l'écarte. Sans lui, une
    // prime d'assurance devenait le montant d'une facture OpenAI.
    const macsf = ligne({ date: '2025-08-14', montant: -19.72, libelle: 'PRLV SEPA MACSF-ASSU-' })
    const { certains, aArbitrer } = analyserAppariements([enUsd()], [macsf], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toHaveLength(1)
    expect(aArbitrer[0].motif).toBe('fournisseur non confirmé par le libellé bancaire')
  })

  it('ne forme aucune paire pour une pièce en devise non convertie', () => {
    // Sans conversion provisoire, il n'y a pas d'ancre : aucun montant ne peut être jugé plausible.
    // La pièce se rapproche à la main, ce qui est le bon niveau d'attention pour une pièce dont on
    // ignore encore ce qu'elle vaut.
    const sansAncre = enUsd({ montant_ttc: null, montant_ht: null, montant_tva: null, taux_change: null })
    const debit = ligne({ date: '2025-08-12', montant: -20.68, libelle: 'CB59OPENAI          09/08/25' })
    const { certains, aArbitrer } = analyserAppariements([sansAncre], [debit], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })

  it('garde la règle stricte pour une pièce dont la devise n’est pas renseignée', () => {
    // Le défaut trouvé par les tests existants : `devise` absente valait « étrangère », et toutes
    // les pièces gagnaient cinq pour cent de tolérance sans que personne l'ait demandé.
    const sansDevise = piece({ montant_ttc: 38.4 })
    delete (sansDevise as { devise?: string }).devise
    const { certains, aArbitrer } = analyserAppariements([sansDevise], [ligne({ montant: -38.42 })], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })
})

describe('préfixe de terminal carte collé au commerçant', () => {
  // Formats réels des trois dossiers : la banque colle « CB » + deux chiffres au nom, sans séparateur.
  it('retrouve le commerçant sous le préfixe', () => {
    expect(tiersConfirmeParBanque('Anthropic', 'CB30ANTHROPIC* C     15/06/26')).toBe(true)
    expect(tiersConfirmeParBanque('CONVERGENCE', 'CB30CONVERGENCE      08/02/26')).toBe(true)
    expect(tiersConfirmeParBanque('Flamaco', 'CB59FLAMACO          20/02/25')).toBe(true)
    expect(tiersConfirmeParBanque('OpenAI, LLC', 'CB59OPENAI          09/08/25')).toBe(true)
  })

  it('n’abaisse pas le plancher de cinq caractères en nettoyant', () => {
    // « CB30cote de boeu » ne doit pas faire de « cote » un mot identifiant : c'est trop court pour
    // distinguer qui que ce soit, préfixe retiré ou non.
    expect(tiersConfirmeParBanque('Cote', 'CB30cote de boeu     03/02/26')).toBe(false)
  })

  it('ne confond toujours pas deux fournisseurs dont l’un contient l’autre', () => {
    // La garantie que le nettoyage ne rouvre pas la porte que ce module a fermée : le préfixe est
    // retiré mot à mot, on ne cherche jamais une sous-chaîne dans le libellé entier.
    expect(tiersConfirmeParBanque('Transmedical', 'CB30MEDICAL SERVICE  01/03/26')).toBe(false)
    expect(tiersConfirmeParBanque('Medical', 'CB30TRANSMEDICAL     01/03/26')).toBe(false)
  })

  it('laisse intact un libellé sans préfixe', () => {
    expect(tiersConfirmeParBanque('Transmedical', 'PRLV SEPA TRANSMEDICAL')).toBe(true)
    expect(tiersConfirmeParBanque('OpenAI, LLC', 'PRLV SEPA MACSF-ASSU-')).toBe(false)
  })
})

describe('tolérance de date', () => {
  it('couvre le décalage d’un prélèvement mensuel', () => {
    // Le cas le plus courant d'un dossier : facture au 1er ou au dernier jour du mois, prélèvement
    // le 5, 6 ou 7. À cinq jours, aucun abonnement ne s'appariait — 0 paire certaine sur le relevé
    // réel du dossier pilote, contre 6 à sept jours.
    expect(JOURS_TOLERANCE).toBeGreaterThanOrEqual(7)
    const facture = piece({ date_piece: '2025-04-01' })
    const preleve = ligne({ date: '2025-04-07', montant: -38.4 })
    const { certains } = analyserAppariements([piece({ ...facture, montant_ttc: 38.4 })], [preleve], AUCUNE_FACTURE_SOURCE)
    expect(certains).toHaveLength(1)
    expect(certains[0].ecartJours).toBe(6)
  })

  it('ne va pas jusqu’à confondre deux mensualités voisines', () => {
    // La borne haute compte autant que la basse : à trente jours, deux prélèvements successifs du
    // même montant deviennent interchangeables et le nombre de paires SÛRES recule. Une facture ne
    // doit jamais pouvoir s'apparier au prélèvement du mois suivant.
    expect(JOURS_TOLERANCE).toBeLessThan(28)
    const facture = piece({ date_piece: '2025-04-01', montant_ttc: 38.4 })
    const moisSuivant = ligne({ date: '2025-05-05', montant: -38.4 })
    const { certains, aArbitrer } = analyserAppariements([facture], [moisSuivant], AUCUNE_FACTURE_SOURCE)
    expect(certains).toEqual([])
    expect(aArbitrer).toEqual([])
  })
})

describe('piecesMontantIntrouvableEnBanque', () => {
  it('signale une pièce dont le montant n’apparaît à aucune date du relevé', () => {
    // Le cas réel qui motive ce contrôle : un montant qui ne figure nulle part, à aucune date, dans
    // le relevé importé — signe soit d'un relevé incomplet, soit d'un mauvais total lu par l'OCR.
    const suspecte = piece({ id: 'suspecte', montant_ttc: 250 })
    const lignes = [ligne({ date: '2025-01-01', montant: -38.4 }), ligne({ date: '2025-12-31', montant: 900 })]
    expect(piecesMontantIntrouvableEnBanque([suspecte], lignes)).toEqual([suspecte])
  })

  it('ne signale rien quand le montant existe, même très loin dans le temps', () => {
    // Volontairement SANS tolérance de date : la question posée est « ce montant existe-t-il
    // quelque part dans ce qui a été importé », pas « à cette date précise » — c'est le rôle
    // d'analyserAppariements. Une date éloignée ne doit donc rien changer.
    const piece38 = piece({ montant_ttc: 38.4, date_piece: '2025-06-01' })
    const ligneLointaine = ligne({ date: '2020-01-01', montant: -38.4 })
    expect(piecesMontantIntrouvableEnBanque([piece38], [ligneLointaine])).toEqual([])
  })

  it('ignore le signe du montant, une facture pouvant être un achat ou un avoir', () => {
    const avoir = piece({ montant_ttc: -38.4 })
    expect(piecesMontantIntrouvableEnBanque([avoir], [ligne({ montant: 38.4 })])).toEqual([])
  })

  it('ignore une pièce sans montant', () => {
    expect(piecesMontantIntrouvableEnBanque([piece({ montant_ttc: null })], [ligne({})])).toEqual([])
  })

  it('ignore une pièce en devise étrangère — sa conversion en euros n’a pas à figurer sur le relevé', () => {
    // Le montant en euros d'une pièce en devise est une conversion provisoire au taux du jour du
    // dépôt (voir lib/tauxChange.ts) : le débit réel diffère toujours, au cours et aux frais de la
    // banque près. L'absence d'égalité au centime n'y signale donc jamais un montant faux.
    const enUsd = piece({ montant_ttc: 20.60, devise: 'USD', montant_devise: 24, taux_change: 1.1648 })
    expect(piecesMontantIntrouvableEnBanque([enUsd], [ligne({ montant: -38.4 })])).toEqual([])
  })

  it('tient compte des centimes, pas d’un arrondi à l’euro', () => {
    const piece38 = piece({ montant_ttc: 38.4 })
    expect(piecesMontantIntrouvableEnBanque([piece38], [ligne({ montant: -38.42 })])).toEqual([piece38])
  })
})

// « TOUT RAPPROCHER AUTOMATIQUEMENT » TRANCHAIT À PILE OU FACE, EN MASSE ET SANS LE DIRE.
//
// L'écran Banque faisait `piecesValidees.find(...)` sur montant + date, puis « consommait » la pièce
// avant de passer à la ligne suivante. Deux conséquences que rien ne signalait : quand deux pièces
// convenaient aussi bien l'une que l'autre, la PREMIÈRE DE LA LISTE gagnait ; et quand une pièce
// convenait à deux mouvements, le PREMIER MOUVEMENT RENCONTRÉ l'emportait. Ni l'un ni l'autre n'est
// un choix — c'est un effet de l'ordre de tri, appliqué à N lignes sur un seul clic.
//
// `motifDeDoute` nomme pourtant ce cas depuis toujours, une trentaine de lignes plus haut dans le
// même fichier : « deux factures mensuelles identiques, ou une pièce déposée deux fois ». Le module
// refusait de trancher pendant que l'écran tranchait — encore deux réponses pour la même question.
//
// LE CAS EST CELUI DU DOSSIER RÉEL, pas une hypothèse : deux dépôts du même document Transmedical à
// 38,40 €, portant la même date, face au prélèvement du 5 juin.
describe('planRapprochementAutomatique', () => {
  const deuxPiecesIdentiques = [
    piece({ id: 'mai', statut: 'validee', date_piece: '2025-06-01' }),
    piece({ id: 'juin', statut: 'validee', date_piece: '2025-06-01' }),
  ]
  const vide = { pieces: new Set<string>(), cotisations: new Set<string>() }

  it('rapproche la ligne quand une seule pièce convient', () => {
    const plan = planRapprochementAutomatique(
      [ligne({ id: 'l1' })], [piece({ id: 'juin', statut: 'validee' })], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([{ ligneId: 'l1', pieceId: 'juin' }])
    expect(plan.ecartesPourAmbiguite).toBe(0)
  })

  // RAPP2-Q2 (A) : un second dépôt resté « à valider », ou une pièce dont le paiement a été rejeté et pas repris, du même
  // montant, rend le mouvement ambigu : il sort du lot ; ces pièces ne sont jamais retenues.
  describe('les concurrentes jamais retenues (RAPP2-Q2)', () => {
    const validee = piece({ id: 'juin', statut: 'validee' })
    const secondDepot = piece({ id: 'juin-bis', statut: 'a_valider' })
    it('un second dépôt à valider du même montant sort le mouvement du lot, compté ambigu', () => {
      const plan = planRapprochementAutomatique([ligne({ id: 'l1' })], [validee], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [secondDepot])
      expect(plan).toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
    })
    it('une pièce au paiement rejeté, déjà « payée », concourt quand même, et une échéance seule aussi sort du lot', () => {
      const rejetee = piece({ id: 'rejetee', statut: 'validee', tiers: 'URSSAF' })
      const dejaPayees = { pieces: new Set(['rejetee']), cotisations: new Set<string>() }
      const plan = planRapprochementAutomatique([ligne({ id: 'l1' })], [validee, rejetee], [], dejaPayees, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [rejetee])
      expect(plan).toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
      const cot: CotisationRapprochable = { id: 'c1', echeance: '2025-06-05', montant_appele: 38.4, montant_verse: null, paiement_personnel_le: null }
      expect(planRapprochementAutomatique([ligne({ id: 'l1' })], [], [cot], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [secondDepot]))
        .toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
    })
    it('jamais retenue : un mouvement qui n’a qu’elle pour candidate ne s’écrit pas et ne se compte pas', () => {
      expect(planRapprochementAutomatique([ligne({ id: 'l1' })], [], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [secondDepot]))
        .toEqual({ retenus: [], ecartesPourAmbiguite: 0, ecartesParLesVentes: [] })
    })
    it('par le même prédicat : hors de la fenêtre, d’un autre montant ou de l’autre sens, elle ne concourt pas', () => {
      for (const loin of [
        piece({ id: 'x', statut: 'a_valider', date_piece: '2025-05-01' }),
        piece({ id: 'x', statut: 'a_valider', montant_ttc: 38.45 }),
        piece({ id: 'x', statut: 'a_valider', type_piece: 'vente' }),
      ]) {
        expect(planRapprochementAutomatique([ligne({ id: 'l1' })], [validee], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [loin]).retenus)
          .toEqual([{ ligneId: 'l1', pieceId: 'juin' }])
      }
    })
  })

  it('refuse de choisir entre deux pièces qui conviennent aussi bien', () => {
    const plan = planRapprochementAutomatique([ligne({ id: 'l1' })], deuxPiecesIdentiques, [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([])
    expect(plan.ecartesPourAmbiguite).toBe(1)
  })

  it('refuse aussi dans l’autre sens : une pièce que deux mouvements se disputent', () => {
    // C'est le sens que la version « consommante » masquait le mieux : elle rapprochait bel et bien
    // le premier mouvement, sans que rien ne dise que le second convenait tout autant.
    const plan = planRapprochementAutomatique(
      [ligne({ id: 'l1', date: '2025-06-05' }), ligne({ id: 'l2', date: '2025-06-06' })],
      [piece({ id: 'juin', statut: 'validee' })], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([])
    expect(plan.ecartesPourAmbiguite).toBe(2)
  })

  // GARDE SYMÉTRIQUE, et elle est indispensable : sans elle, « refuse l'ambiguïté » serait satisfait
  // par une fonction qui ne retient JAMAIS rien, et le bouton disparaîtrait de l'écran sans que
  // personne comprenne pourquoi.
  it('ne se met pas à tout refuser', () => {
    const plan = planRapprochementAutomatique(
      [ligne({ id: 'l1', montant: -38.4 }), ligne({ id: 'l2', montant: -120, date: '2025-06-10' })],
      [
        piece({ id: 'a', statut: 'validee', montant_ttc: 38.4 }),
        piece({ id: 'b', statut: 'validee', montant_ttc: 120, date_piece: '2025-06-09' }),
      ], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([
      { ligneId: 'l1', pieceId: 'a' },
      { ligneId: 'l2', pieceId: 'b' },
    ])
    expect(plan.ecartesPourAmbiguite).toBe(0)
  })

  it('ne compte pas comme ambiguë une ligne qui n’a aucune candidate', () => {
    // Sinon le message « N mouvements ont plusieurs pièces possibles » compterait tout le relevé, et
    // un avertissement qui se trompe toujours finit par ne plus être lu.
    const plan = planRapprochementAutomatique(
      [ligne({ id: 'l1', montant: -999 })], [piece({ id: 'juin', statut: 'validee' })], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([])
    expect(plan.ecartesPourAmbiguite).toBe(0)
  })

  it('écarte une pièce déjà rapprochée ailleurs, ce qui lève l’ambiguïté', () => {
    const plan = planRapprochementAutomatique(
      [ligne({ id: 'l1' })], deuxPiecesIdentiques, [],
      { pieces: new Set(['mai']), cotisations: new Set<string>() }, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([{ ligneId: 'l1', pieceId: 'juin' }])
    expect(plan.ecartesPourAmbiguite).toBe(0)
  })

  it('tient la tolérance de cinq jours, des deux côtés de la borne', () => {
    const avec = (date: string) => planRapprochementAutomatique(
      [ligne({ id: 'l1', date: '2025-06-05' })],
      [piece({ id: 'p', statut: 'validee', date_piece: date })], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus.length
    expect(avec('2025-05-31'), '5 jours avant — dans la tolérance').toBe(1)
    expect(avec('2025-06-10'), '5 jours après — dans la tolérance').toBe(1)
    expect(avec('2025-05-30'), '6 jours avant — hors tolérance').toBe(0)
    expect(avec('2025-06-11'), '6 jours après — hors tolérance').toBe(0)
  })

  it('compte les jours à l’identique dans tous les fuseaux', () => {
    // CE TEST NE DISTINGUE PAS LES DEUX IMPLÉMENTATIONS, et le dire vaut mieux que de le laisser
    // croire : la mutation « `jourDe` remplacé par `new Date(iso).getTime()` », celle que l'écran
    // faisait, SURVIT — et à juste titre. Sur deux dates civiles les deux formes sont rigoureusement
    // équivalentes, l'une comme l'autre passant par minuit UTC. Ce que `jourDe` apporte est de la
    // FORME, pas du comportement : il lit le libellé, donc il ne PEUT pas se mettre à dépendre d'un
    // fuseau le jour où on lui passe autre chose qu'une colonne `date`. C'est la même règle que
    // `formatDate`, et le module la portait déjà quand l'écran la recopiait.
    // Ce que le test garde vraiment : le résultat ne bouge pas d'un fuseau à l'autre.
    const TZ_ORIGINE = process.env.TZ
    try {
      for (const tz of ['Europe/Paris', 'UTC', 'America/Martinique', 'Pacific/Tahiti']) {
        process.env.TZ = tz
        const plan = planRapprochementAutomatique(
          [ligne({ id: 'l1', date: '2025-06-05' })],
          [piece({ id: 'p', statut: 'validee', date_piece: '2025-05-31' })], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
        expect(plan.retenus.length, tz).toBe(1)
      }
    } finally { process.env.TZ = TZ_ORIGINE }
  })

  describe('cotisations', () => {
    const cot = (o: Partial<CotisationRapprochable>): CotisationRapprochable =>
      ({ id: 'c1', echeance: '2025-06-05', montant_appele: 38.4, montant_verse: null, paiement_personnel_le: null, ...o })

    it('rapproche une échéance quand aucune pièce ne convient', () => {
      const plan = planRapprochementAutomatique([ligne({ id: 'l1' })], [], [cot({})], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([{ ligneId: 'l1', cotisationId: 'c1' }])
    })

    // RAPP-Q1 (A) : la précédence pièce > cotisation rapprochait la pièce d'office, et l'échéance restait sans paiement.
    it('laisse hors du lot un mouvement qu’une pièce et une échéance attendent toutes deux (RAPP-Q1)', () => {
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [piece({ id: 'juin', statut: 'validee' })], [cot({})], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([])
      expect(plan.ecartesPourAmbiguite).toBe(1)
    })

    it('compare au montant VERSÉ quand il est connu', () => {
      // Un appel n'est pas toujours prélevé pour son montant appelé exact (régularisation, paiement
      // partiel) : c'est le montant réellement versé qui doit retrouver le mouvement.
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1', montant: -40 })], [], [cot({ montant_appele: 38.4, montant_verse: 40 })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([{ ligneId: 'l1', cotisationId: 'c1' }])
    })

    it('refuse de choisir entre deux échéances identiques', () => {
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [], [cot({ id: 'c1' }), cot({ id: 'c2' })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([])
      expect(plan.ecartesPourAmbiguite).toBe(1)
    })

    it('dans le sens que l’échéance attend : un appel se paie par un prélèvement, un remboursement arrive par un encaissement', () => {
      // Sans ce contrôle, un encaissement du montant d'un appel lui était proposé, et « Tout rapprocher »
      // l'aurait rapproché : un remboursement compté en charge. Depuis que le rapprochement s'écrit
      // (lib/cotisationRapprochee.ts), la base le refuse — ici, on ne le propose plus.
      const encaissement = ligne({ id: 'l1', montant: 38.4 })
      expect(planRapprochementAutomatique([encaissement], [], [cot({})], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus).toEqual([])
      expect(planRapprochementAutomatique([encaissement], [], [cot({ montant_appele: -38.4 })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus)
        .toEqual([{ ligneId: 'l1', cotisationId: 'c1' }])
      expect(planRapprochementAutomatique([ligne({ id: 'l1' })], [], [cot({ montant_appele: -38.4 })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus).toEqual([])
      // Le versement saisi fait foi sur l'appel, pour le sens comme pour le montant.
      expect(candidatsCotisations(encaissement, [cot({ montant_verse: -38.4 })], new Set()).map((c) => c.id)).toEqual(['c1'])
    })

    // Payée depuis le compte personnel (lib/cotisationPersonnelle.ts), une échéance n'attend plus aucun mouvement : la
    // base refuserait de la rapprocher, et la proposer ferait passer le mouvement pour justifié.
    it('une échéance payée depuis le compte personnel n’est plus proposée', () => {
      const payee = cot({ paiement_personnel_le: '2025-06-10' })
      expect(candidatsCotisations(ligne({ id: 'l1' }), [payee], new Set())).toEqual([])
      expect(planRapprochementAutomatique([ligne({ id: 'l1' })], [], [payee], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus).toEqual([])
      expect(candidatsCotisations(ligne({ id: 'l1' }), [cot({ paiement_personnel_le: null })], new Set()).map((c) => c.id)).toEqual(['c1'])
    })

    it('une échéance de zéro euro n’attend aucun mouvement', () => {
      expect(sensCotisationCoherent({ montant_appele: 0, montant_verse: null }, { montant: -1 })).toBe(false)
      expect(sensCotisationCoherent({ montant_appele: 0, montant_verse: null }, { montant: 1 })).toBe(false)
      expect(sensCotisationCoherent({ montant_appele: 100, montant_verse: null }, { montant: 0 })).toBe(false)
    })

    it('rapproche encore la pièce seule quand l’échéance attend un autre mouvement (RAPP-Q1)', () => {
      // La précédence d'hier tombe sur le seul cas où les deux attendent le même mouvement ; ailleurs, rien ne change.
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [piece({ id: 'p', statut: 'validee' })], [cot({ montant_appele: 99 })], vide, AUCUN_HORS_DES_LOTS,
        AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([{ ligneId: 'l1', pieceId: 'p' }])
    })

    // RAPP3-Q1 (A), réponse du cabinet du 14/12/2026 : « Tout rapprocher » voit l'échéance concurrente dans la fenêtre de
    // l'appariement (sept jours), comme « Valider et rapprocher » et la fiche d'un mouvement. L'exemple du cabinet : une pièce à
    // deux jours du mouvement et une échéance à six — hier, à cinq jours, la pièce partait seule et l'échéance restait impayée.
    it('une pièce à deux jours et une échéance à six : le mouvement reste hors du lot (RAPP3-Q1)', () => {
      const aDeuxJours = piece({ id: 'p', statut: 'validee', date_piece: '2025-06-03' })
      const aSixJours = cot({ echeance: '2025-06-11' })
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [aDeuxJours], [aSixJours], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan.retenus).toEqual([])
      expect(plan.ecartesPourAmbiguite).toBe(1)
      // La même question que les deux autres chemins, par la même fonction.
      expect(echeancesEnFace(ligne({ id: 'l1' }), [aSixJours], new Set()).map((c) => c.id)).toEqual(['c1'])
    })

    it('à sept jours encore, en amont comme en aval ; à huit, la pièce part seule (RAPP3-Q1)', () => {
      const p = piece({ id: 'p', statut: 'validee', date_piece: '2025-06-03' })
      const plan = (echeance: string) => planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [p], [cot({ echeance })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus
      expect(plan('2025-06-12')).toEqual([])
      expect(plan('2025-05-29')).toEqual([])
      expect(plan('2025-06-13')).toEqual([{ ligneId: 'l1', pieceId: 'p' }])
      expect(plan('2025-05-28')).toEqual([{ ligneId: 'l1', pieceId: 'p' }])
    })

    it('une échéance à six jours seule ne se rapproche pas : elle ne fait que retenir la pièce (RAPP3-Q1)', () => {
      // La fenêtre qui RETIENT reste celle du lot (cinq jours) : élargie à la seule question « une échéance l'attend-elle aussi ? ».
      const plan = planRapprochementAutomatique(
        [ligne({ id: 'l1' })], [], [cot({ echeance: '2025-06-11' })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(plan).toEqual({ retenus: [], ecartesPourAmbiguite: 0, ecartesParLesVentes: [] })
    })

    it('une échéance à six jours déjà rapprochée ou payée depuis le compte personnel ne retient rien (RAPP3-Q1)', () => {
      const p = piece({ id: 'p', statut: 'validee', date_piece: '2025-06-03' })
      const rapprochee = planRapprochementAutomatique([ligne({ id: 'l1' })], [p], [cot({ echeance: '2025-06-11' })],
        { pieces: new Set<string>(), cotisations: new Set(['c1']) }, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(rapprochee.retenus).toEqual([{ ligneId: 'l1', pieceId: 'p' }])
      const personnelle = planRapprochementAutomatique([ligne({ id: 'l1' })], [p],
        [cot({ echeance: '2025-06-11', paiement_personnel_le: '2025-06-10' })], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
      expect(personnelle.retenus).toEqual([{ ligneId: 'l1', pieceId: 'p' }])
    })
  })

  // RAPP4-Q1 (A), réponse du cabinet du 27/12/2026 : les concurrents se cherchent à sept jours, l'association reste à cinq.
  // L'exemple du cabinet : un abonnement de 129,00 € facturé le 01/03 et prélevé le 07/03 ; le 03/03, un autre débit de
  // 129,00 € dont la pièce n'est pas encore déposée. Hier, la facture partait sur le débit du 03/03.
  describe('les concurrents à sept jours (RAPP4-Q1)', () => {
    const facture = piece({ id: 'abonnement', statut: 'validee', date_piece: '2026-03-01', montant_ttc: 129, tiers: 'Logiciel' })
    const debit = (id: string, date: string) => ligne({ id, date, montant: -129, libelle: 'PRLV SEPA' })
    const plan = (lignes: LigneBancaire[], pieces: Piece[], cotisations: CotisationRapprochable[] = []) =>
      planRapprochementAutomatique(lignes, pieces, cotisations, vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])

    it('le cas du cabinet : un second débit à six jours de la pièce retient la paire à deux jours', () => {
      expect(plan([debit('l03', '2026-03-03'), debit('l07', '2026-03-07')], [facture]))
        .toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
    })

    it('à sept jours encore, en amont comme en aval ; à huit, la paire part', () => {
      const avec = (date: string) => plan([debit('l03', '2026-03-03'), debit('autre', date)], [facture]).retenus
      expect(avec('2026-03-08')).toEqual([])
      expect(avec('2026-02-22')).toEqual([])
      expect(avec('2026-03-09')).toEqual([{ ligneId: 'l03', pieceId: 'abonnement' }])
      expect(avec('2026-02-21')).toEqual([{ ligneId: 'l03', pieceId: 'abonnement' }])
    })

    it('une seconde pièce à six jours du mouvement le retient aussi', () => {
      const autre = piece({ id: 'autre', statut: 'validee', date_piece: '2026-03-09', montant_ttc: 129 })
      expect(plan([debit('l03', '2026-03-03')], [facture, autre])).toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
    })

    it('une pièce à six jours d’un mouvement qui n’a qu’une échéance à deux jours le retient', () => {
      const cotisation: CotisationRapprochable = { id: 'c', echeance: '2026-03-05', montant_appele: 129, montant_verse: null, paiement_personnel_le: null }
      const loin = piece({ id: 'loin', statut: 'validee', date_piece: '2026-03-09', montant_ttc: 129 })
      expect(plan([debit('l03', '2026-03-03')], [loin], [cotisation]).retenus).toEqual([])
      expect(plan([debit('l03', '2026-03-03')], [], [cotisation]).retenus).toEqual([{ ligneId: 'l03', cotisationId: 'c' }])
    })

    it('l’association reste à cinq jours : une paire seule à six jours ne part pas, et ne se compte pas', () => {
      expect(plan([debit('l07', '2026-03-07')], [facture])).toEqual({ retenus: [], ecartesPourAmbiguite: 0, ecartesParLesVentes: [] })
      expect(plan([debit('l06', '2026-03-06')], [facture]).retenus).toEqual([{ ligneId: 'l06', pieceId: 'abonnement' }])
    })
  })
})

// L'écart que le panneau d'un mouvement ANNONCE (« 3 jours d'écart avec la pièce ») doit être celui
// que le rapprochement MESURE : en jours civils, sans heure ni fuseau. Le passage à l'heure d'été
// (30/03/2025 à Paris) est le piège d'un calcul en millisecondes locales — 23 heures ne font pas un
// jour de moins.
describe('ecartEnJours', () => {
  it('compte des jours civils, dans les deux sens', () => {
    expect(ecartEnJours('2025-03-29', '2025-03-31')).toBe(2)
    expect(ecartEnJours('2025-03-31', '2025-03-29')).toBe(2)
    expect(ecartEnJours('2025-06-02', '2025-06-02')).toBe(0)
  })

  it('traverse un changement de mois et d’année', () => {
    expect(ecartEnJours('2024-12-30', '2025-01-02')).toBe(3)
    expect(ecartEnJours('2024-02-28', '2024-03-01')).toBe(2)
  })
})

// LE SENS DU MOUVEMENT (relecture du 31/10/2026). « Tout rapprocher » et la fiche d'un mouvement comparaient les montants en
// valeur absolue : un achat validé de 38,40 € se rapprochait du virement de 38,40 € d'un patient, et la recette sortait de
// la 2035 — la base ne juge aucun sens sur `piece_id`.
describe('candidatsPieces et planRapprochementAutomatique exigent le sens', () => {
  const vide = { pieces: new Set<string>(), cotisations: new Set<string>() }
  const achat = piece({ id: 'achat', statut: 'validee', date_piece: '2025-06-03' })
  const vente = piece({ id: 'vente', type_piece: 'vente', statut: 'validee', date_piece: '2025-06-03', tiers: null })
  const avoirAchat = piece({ id: 'avoir', statut: 'validee', date_piece: '2025-06-03', montant_ttc: -38.4 })
  const credit = ligne({ id: 'credit', montant: 38.4, libelle: 'VIR M DUPONT' })
  const debit = ligne({ id: 'debit' })

  it('un achat n’est la candidate que d’un débit ; une vente, d’un crédit ; un avoir d’achat, d’un crédit', () => {
    expect(candidatsPieces(credit, [achat], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
    expect(candidatsPieces(debit, [achat], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([achat])
    expect(candidatsPieces(debit, [vente], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
    expect(candidatsPieces(credit, [vente], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([vente])
    expect(candidatsPieces(credit, [avoirAchat], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([avoirAchat])
    expect(candidatsPieces(debit, [avoirAchat], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
  })

  it('le lot ne rapproche pas l’achat de la recette ; il rapproche la vente', () => {
    expect(planRapprochementAutomatique([credit], [achat], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []))
      .toEqual({ retenus: [], ecartesPourAmbiguite: 0, ecartesParLesVentes: [] })
    expect(planRapprochementAutomatique([credit], [achat, vente], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, []).retenus)
      .toEqual([{ ligneId: 'credit', pieceId: 'vente' }])
  })

  // Une pièce de sens contraire n'est pas non plus une CONCURRENTE : elle ne paie pas ce mouvement, et ne rend pas ambigu
  // celui que l'autre pièce paie — ni ne fait passer l'achat pour disputé par le crédit.
  it('une pièce de sens contraire ne rend rien ambigu', () => {
    const plan = planRapprochementAutomatique([credit, debit], [achat], [], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])
    expect(plan.retenus).toEqual([{ ligneId: 'debit', pieceId: 'achat' }])
    expect(plan.ecartesPourAmbiguite).toBe(0)
  })
})

// LA QUESTION INVERSE, « ce mouvement a-t-il peut-être son justificatif ? » : à la fenêtre de l'APPARIEMENT, dans les deux
// sens. Une pièce de sens contraire n'est jamais proposée, mais elle retient le lot des règles.
describe('piecesDuMemeMontant', () => {
  const achat = (date: string) => piece({ id: date, statut: 'validee', date_piece: date })
  it('cherche à JOURS_TOLERANCE jours, pas à la fenêtre du rapprochement assisté', () => {
    const l = ligne({ date: '2025-05-07' })
    expect(piecesDuMemeMontant(l, [achat('2025-04-30')], new Set(), AUCUNE_FACTURE_SOURCE).map((p) => p.id)).toEqual(['2025-04-30'])
    expect(candidatsPieces(l, [achat('2025-04-30')], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
    expect(piecesDuMemeMontant(l, [achat('2025-04-29')], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
    expect(JOURS_TOLERANCE).toBe(7)
  })
  it('dans les deux sens, jamais une pièce déjà rapprochée', () => {
    const credit = ligne({ montant: 38.4 })
    expect(piecesDuMemeMontant(credit, [achat('2025-06-03')], new Set(), AUCUNE_FACTURE_SOURCE)).toHaveLength(1)
    expect(piecesDuMemeMontant(credit, [achat('2025-06-03')], new Set(['2025-06-03']), AUCUNE_FACTURE_SOURCE)).toEqual([])
  })
})

// UN CENTIME D'ÉCART, LE MÊME POUR TOUS LES MONTANTS (relecture adverse de l'entrée des données, 02/12/2026). Les montants
// se comparaient en virgule flottante, `|(|a| − |b|)| ≤ 0,01` : selon les deux montants, un centime d'écart passait ou non
// — 12,34 contre 12,35 oui, 0,09 contre 0,10 ou 100,00 contre 100,01 non (un écart de 0,010000000000005 > 0,01). Sur les
// 200 000 premiers montants, une paire à un centime sur neuf était écartée, sans autre raison que sa représentation.
describe('le centime d’écart toléré ne dépend pas du montant', () => {
  const paires: [number, number][] = [[12.34, 12.35], [0.09, 0.1], [100, 100.01], [1234.56, 1234.57], [0.03, 0.04]]
  it.each(paires)('une pièce de %s se propose au débit de %s, et la pièce se retrouve au relevé', (a, b) => {
    const p = piece({ id: 'p', statut: 'validee', montant_ttc: a, date_piece: '2025-06-03' })
    expect(candidatsPieces(ligne({ montant: -b }), [p], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([p])
    expect(piecesMontantIntrouvableEnBanque([p], [ligne({ montant: -b })])).toEqual([])
  })
  it('deux centimes d’écart ne se proposent jamais', () => {
    for (const [a, b] of [[0.08, 0.1], [100, 100.02], [12.33, 12.35]]) {
      const p = piece({ id: 'p', statut: 'validee', montant_ttc: a, date_piece: '2025-06-03' })
      expect(candidatsPieces(ligne({ montant: -b }), [p], new Set(), AUCUNE_FACTURE_SOURCE)).toEqual([])
    }
  })
})

// « VALIDER ET RAPPROCHER » DEVANT UNE ÉCHÉANCE DE COTISATION (relecture adverse du 12/12/2026). La règle de RAPP-Q1 — une pièce
// et une échéance candidates du même mouvement ne se départagent pas — ne tenait que pour « Tout rapprocher » : l'avis d'appel de
// l'Urssaf déposé en pièce (« URSSAF » au libellé du prélèvement) passait pour certain, le lot le validait et le rapprochait,
// et l'échéance de l'onglet Cotisations restait sans paiement. La paire part « à trancher », sous sa raison.
describe('sousLesEcheancesEnFace', () => {
  const cot = (o: Partial<CotisationRapprochable>): CotisationRapprochable =>
    ({ id: 'c1', echeance: '2025-06-05', montant_appele: 38.4, montant_verse: null, paiement_personnel_le: null, ...o })
  const urssaf = () => analyserAppariements(
    [piece({ id: 'avis', tiers: 'URSSAF Île-de-France' })],
    [ligne({ id: 'l1', libelle: 'PRLV SEPA URSSAF IDF' })],
    AUCUNE_FACTURE_SOURCE,
  )

  it('la paire certaine dont le mouvement attend aussi une échéance part à trancher, sous sa raison', () => {
    expect(urssaf().certains.map((a) => a.piece.id)).toEqual(['avis'])
    const analyse = sousLesEcheancesEnFace(urssaf(), [cot({})], new Set())
    expect(analyse.certains).toEqual([])
    expect(analyse.aArbitrer.map((a) => [a.piece.id, a.ligne.id, a.motif])).toEqual([
      ['avis', 'l1', 'une échéance de cotisation attend aussi ce mouvement'],
    ])
  })

  it('dans la fenêtre de l’appariement (sept jours), pas dans celle de « Tout rapprocher »', () => {
    expect(sousLesEcheancesEnFace(urssaf(), [cot({ echeance: '2025-06-12' })], new Set()).certains).toEqual([])
    expect(sousLesEcheancesEnFace(urssaf(), [cot({ echeance: '2025-06-13' })], new Set()).certains.map((a) => a.piece.id)).toEqual(['avis'])
  })

  it('rien ne change sans échéance candidate : rapprochée ailleurs, payée depuis le compte personnel, d’un autre montant ou de l’autre sens', () => {
    for (const [cotisations, rapprochees] of [
      [[cot({})], new Set(['c1'])],
      [[cot({ paiement_personnel_le: '2025-06-01' })], new Set<string>()],
      [[cot({ montant_appele: 38.42 })], new Set<string>()],
      [[cot({ montant_appele: -38.4 })], new Set<string>()],
      [[], new Set<string>()],
    ] as const) {
      expect(sousLesEcheancesEnFace(urssaf(), cotisations, rapprochees)).toEqual(urssaf())
    }
  })

  it('les paires déjà à trancher restent, et l’ordre du plus sûr se garde', () => {
    const analyse = analyserAppariements(
      [piece({ id: 'loin', tiers: 'URSSAF', date_piece: '2025-06-01' }), piece({ id: 'pres', tiers: 'Inconnu Fournisseur', montant_ttc: 50, date_piece: '2025-06-05' })],
      [ligne({ id: 'l1', libelle: 'PRLV SEPA URSSAF' }), ligne({ id: 'l2', montant: -50, libelle: 'PRLV AUTRE' })],
      AUCUNE_FACTURE_SOURCE,
    )
    const apres = sousLesEcheancesEnFace(analyse, [cot({})], new Set())
    expect(apres.aArbitrer.map((a) => a.piece.id)).toEqual(['pres', 'loin'])
  })
})

// RAPP2-Q1 (A) : la fiche d'un mouvement montre une pièce et une échéance « aussi bien » par le MÊME calcul que « Valider et
// rapprocher » — `echeancesEnFace`, dans la fenêtre de l'appariement. « Tout rapprocher » la pose aussi, par cette fonction,
// depuis RAPP3-Q1 (A) ; il ne RETIENT une échéance que dans sa fenêtre à lui (cinq jours), `candidatsCotisations` par défaut.
describe('echeancesEnFace', () => {
  const cot = (o: Partial<CotisationRapprochable>): CotisationRapprochable =>
    ({ id: 'c1', echeance: '2025-06-05', montant_appele: 38.4, montant_verse: null, paiement_personnel_le: null, ...o })
  const l = ligne({ id: 'l1', libelle: 'PRLV SEPA URSSAF IDF' })

  it('celles que `candidatsCotisations` offrirait, dans la fenêtre de l’appariement (sept jours)', () => {
    const cotisations = [cot({ id: 'j0' }), cot({ id: 'j6', echeance: '2025-06-11' }), cot({ id: 'j7', echeance: '2025-06-12' }), cot({ id: 'j8', echeance: '2025-06-13' })]
    expect(echeancesEnFace(l, cotisations, new Set()).map((c) => c.id)).toEqual(['j0', 'j6', 'j7'])
    expect(echeancesEnFace(l, cotisations, new Set())).toEqual(candidatsCotisations(l, cotisations, new Set(), JOURS_TOLERANCE))
    // La fenêtre qui retient, celle de « Tout rapprocher », n'en garde qu'une partie.
    expect(candidatsCotisations(l, cotisations, new Set()).map((c) => c.id)).toEqual(['j0'])
  })

  it('jamais rapprochée ailleurs, payée depuis le compte personnel, d’un autre montant ni de l’autre sens', () => {
    expect(echeancesEnFace(l, [cot({})], new Set(['c1']))).toEqual([])
    expect(echeancesEnFace(l, [cot({ paiement_personnel_le: '2025-06-01' })], new Set())).toEqual([])
    expect(echeancesEnFace(l, [cot({ montant_appele: 38.42 })], new Set())).toEqual([])
    expect(echeancesEnFace(l, [cot({ montant_appele: -38.4 })], new Set())).toEqual([])
  })

  it('le lot « Valider et rapprocher » laisse à trancher exactement ce que `echeancesEnFace` voit', () => {
    const analyse = analyserAppariements([piece({ id: 'avis', tiers: 'URSSAF Île-de-France' })], [l], AUCUNE_FACTURE_SOURCE)
    for (const echeance of ['2025-06-05', '2025-06-12', '2025-06-13', '2025-05-29', '2025-05-28']) {
      const cotisations = [cot({ echeance })]
      const aTrancher = sousLesEcheancesEnFace(analyse, cotisations, new Set()).certains.length === 0
      expect(aTrancher).toBe(echeancesEnFace(l, cotisations, new Set()).length > 0)
    }
  })
})

// RAPP2-Q3 (A) : une pièce en devise dont le taux manque n'a pas de montant en euros. Le signal d'un justificatif possible la
// tient du côté prudent, quel que soit son montant ; la fourchette de change ne la voit pas.
describe('piecesEnDeviseEnFace', () => {
  const enDevise = (o: Partial<Piece> = {}) => piece({
    id: 'usd', devise: 'USD', montant_devise: 24, montant_ttc: null, montant_ht: null, montant_tva: null, taux_change: null, date_piece: '2025-06-03', ...o,
  })
  const debit = ligne({ montant: -20.68, libelle: 'CB CHATGPT SUBSCR' })
  const sansTaux = (l: LigneBancaire, pieces: Piece[], payees: ReadonlySet<string> = new Set()) =>
    piecesEnDeviseEnFace(l, pieces, payees, AUCUNE_FACTURE_SOURCE).sansTaux
  const auChangePres = (l: LigneBancaire, pieces: Piece[]) => piecesEnDeviseEnFace(l, pieces, new Set(), AUCUNE_FACTURE_SOURCE).auChangePres

  it('une pièce en devise étrangère sans conversion, datée dans la fenêtre de l’appariement, quel que soit le montant', () => {
    expect(sansTaux(debit, [enDevise()], new Set()).map((p) => p.id)).toEqual(['usd'])
    expect(sansTaux(ligne({ montant: -999 }), [enDevise()], new Set())).toHaveLength(1)
    expect(sansTaux(debit, [enDevise({ date_piece: '2025-05-29' })], new Set())).toHaveLength(1)
    expect(sansTaux(debit, [enDevise({ date_piece: '2025-05-28' })], new Set())).toEqual([])
    expect(auChangePres(debit, [enDevise()])).toEqual([])
  })

  it('jamais une pièce convertie, en euros, sans devise, sans date ni déjà payée', () => {
    const variantes: Partial<Piece>[] = [{ montant_ttc: 20.6 }, { taux_change: 1.165 }, { devise: 'EUR' }, { devise: '' }, { date_piece: null }]
    for (const o of variantes) {
      expect(sansTaux(debit, [enDevise(o)], new Set())).toEqual([])
    }
    expect(sansTaux(debit, [enDevise()], new Set(['usd']))).toEqual([])
  })

  it('une conversion absente mais un taux retenu : le montant d’origine au taux de la BCE entre dans la fourchette', () => {
    // 24 USD à 1,165 USD pour 1 € = 20,60 € ; 20,68 € débités, 0,39 % d'écart.
    expect(auChangePres(debit, [enDevise({ taux_change: 1.165 })]).map((p) => p.id)).toEqual(['usd'])
    expect(auChangePres(ligne({ montant: -21.64 }), [enDevise({ taux_change: 1.165 })])).toEqual([])
  })
})

// Filet du 01/01/2027 — l'unicité d'une échéance dans « Tout rapprocher » (filet-appariement#1). Une échéance que deux
// mouvements du même montant attendent n'est pas certaine : le lot n'en retient aucun, dans la fenêtre des concurrents (sept
// jours) et non dans celle de l'association (cinq).
describe('Filet du 01/01/2027 — planRapprochementAutomatique : une échéance que deux mouvements attendent', () => {
  const vide = { pieces: new Set<string>(), cotisations: new Set<string>() }
  const cot: CotisationRapprochable = { id: 'c1', echeance: '2025-06-05', montant_appele: 38.4, montant_verse: null, paiement_personnel_le: null }
  const plan = (date: string) => planRapprochementAutomatique(
    [ligne({ id: 'l1', date: '2025-06-05' }), ligne({ id: 'l2', date })], [], [cot], vide, AUCUN_HORS_DES_LOTS, AUCUNE_FACTURE_SOURCE, [])

  it('deux débits à trois jours l’un de l’autre, tous deux à cinq jours de l’échéance : aucun ne part, deux ambigus', () => {
    expect(plan('2025-06-08')).toEqual({ retenus: [], ecartesPourAmbiguite: 2, ecartesParLesVentes: [] })
  })

  it('le second débit à six jours (hors de l’association, dans la fenêtre des concurrents) retient encore le premier', () => {
    expect(plan('2025-06-11')).toEqual({ retenus: [], ecartesPourAmbiguite: 1, ecartesParLesVentes: [] })
  })

  it('le second débit à huit jours ne retient plus rien : le premier part sur l’échéance', () => {
    expect(plan('2025-06-13')).toEqual({ retenus: [{ ligneId: 'l1', cotisationId: 'c1' }], ecartesPourAmbiguite: 0, ecartesParLesVentes: [] })
  })
})
