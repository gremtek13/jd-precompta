import { afterEach, describe, expect, it, vi } from 'vitest'
import { dernierJourDuMois, type ControleAnalyse, type MouvementAnalyse } from './analyseDeMaBanque'
import { motsDuCabinet } from './espaceVentes'
import { comptesCouverts, moisDeLaPeriode, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import type { CompteDuReleve } from './importParCompte'
import {
  attenteDeLaProjection, attenteNommeeParCompte, comptesDeLaProjection, moisNonRecusDeLAnnee, phraseDeLAttenteNommeeAuCabinet,
  phraseDesComptesSansReleveAuCabinet, phraseDesMoisNonRecusDuRepere,
  type AttenteParCompte, type CompteDeLaProjection,
} from './projectionAttendLeReleve'
import { phraseDeLAttenteNommeeAuClient, phraseDesComptesSansReleveAuClient } from './projectionDeLaSimulation'

// SIM-COUV-Q2 (préparée le 25/12/2026, tranchée (A) le 27/12/2026, le drapeau levé) : la projection de « Ma simulation » et de l'onglet Estimation n'attendait un
// mois qu'à partir du premier relevé contrôlé du DOSSIER ; un second compte qui a des mouvements mais aucun relevé contrôlé la
// faisait taire toute l'année. Les deux états de `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` par un accesseur : baissé, la règle
// d'hier ; levé, la règle (A), chaque compte attendu depuis SON premier relevé contrôlé. Les relevés sont FIDÈLES (leur somme est
// celle de leurs mouvements), pour que la relecture des contrôles (`COUVERTURE_RELUE_PREVUE`, levé en production) les tienne.
// Données FICTIVES.
const faux = vi.hoisted(() => ({ parCompte: false }))
vi.mock('./projectionAttendLeReleveDrapeau', () => ({
  PROJECTION_ATTEND_LE_RELEVE_PREVUE: true,
  get PROJECTION_ATTEND_PAR_COMPTE_PREVUE() { return faux.parCompte },
}))
afterEach(() => { faux.parCompte = false })

type Periode = readonly [string, string]
const mensuelles = (premier: string, dernier: string): Periode[] =>
  moisDeLaPeriode(`${premier}-01`, `${dernier}-01`).map((m) => [`${m}-01`, dernierJourDuMois(m)] as const)
const mvt = (compte: string, date: string, montant = 100): MouvementAnalyse => ({ id: `${compte}-${date}-${montant}`, date, montant, compte_bancaire_id: compte })
const mensuels = (compte: string, premier: string, dernier: string, jour = '10') =>
  moisDeLaPeriode(`${premier}-01`, `${dernier}-01`).map((m) => mvt(compte, `${m}-${jour}`))

/** Des relevés fidèles d'un compte, chaînés au matin. */
function releves(compte: string, periodes: readonly Periode[], mouvements: readonly MouvementAnalyse[], coherent = true): ControleAnalyse[] {
  let solde = 100_000
  return periodes.map(([debut, fin], i) => {
    const somme = mouvements.filter((m) => m.compte_bancaire_id === compte && m.date >= debut && m.date <= fin)
      .reduce((s, m) => s + Math.round(m.montant * 100), 0)
    const k: ControleAnalyse = {
      id: `${compte}-${i}`, coherent, periode_debut: debut, periode_fin: fin, solde_initial: solde / 100,
      solde_final: (solde + somme) / 100, somme_mouvements: somme / 100, convention_du_solde: 'matin', compte_bancaire_id: compte,
    }
    solde += somme
    return k
  })
}

const compte = (o: Partial<CompteDuReleve> & Pick<CompteDuReleve, 'id' | 'libelle'>): CompteDuReleve => ({
  principal: false, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null, ...o,
})
const PRINCIPAL = compte({ id: 'cb-1', libelle: 'Courant', principal: true })
const LIVRET = compte({ id: 'cb-2', libelle: 'Livret' })

/** Ce que `lireLesMoisRecusDuReleve` rend, sans la base : la même composition (exportParPeriodeLecture.ts). */
function lecture(comptes: readonly CompteDuReleve[], lignes: readonly MouvementAnalyse[], controles: readonly ControleAnalyse[]) {
  const c = comptesCouverts({ etat: 'lus', comptes }, lignes, controles)
  if (!c.ok) throw new Error(c.motif)
  const debuts = controles.filter((k) => k.coherent && k.periode_debut != null && k.periode_fin !== null).map((k) => k.periode_debut as string).sort()
  const noms = comptes.length > 1 ? comptes.map((k) => k.libelle) : []
  const parCompte: CompteDeLaProjection[] = comptesDeLaProjection(c.comptes.map((k, i) => ({ ...k, nom: noms[i] ?? null })))
  return { recu: moisRecusDuReleve(c.comptes), premierJourControle: debuts[0] ?? null, parCompte }
}

/** Le dossier du constat : le principal contrôlé de janvier à juin 2027 (sauf les mois retirés), le second tel que décrit. */
function dossier(second: { compte?: CompteDuReleve; lignes?: readonly MouvementAnalyse[]; periodes?: readonly Periode[]; coherent?: boolean }, sansMois: readonly string[] = []) {
  const lignes = [...mensuels('cb-1', '2027-01', '2027-07'), ...(second.lignes ?? mensuels('cb-2', '2027-01', '2027-07', '12'))]
  const controles = [
    ...releves('cb-1', mensuelles('2027-01', '2027-06').filter(([d]) => !sansMois.includes(d.slice(0, 7))), lignes),
    ...releves('cb-2', second.periodes ?? [], lignes, second.coherent ?? true),
  ]
  return lecture([PRINCIPAL, second.compte ?? LIVRET], lignes, controles)
}

const LE_15_JUILLET = '2027-07-15'
/** Les deux états du drapeau, au même jour, en trésorerie. */
function lesDeux(l: ReturnType<typeof lecture>, jour = LE_15_JUILLET): { baisse: AttenteParCompte; leve: AttenteParCompte } {
  faux.parCompte = false
  const baisse = attenteDeLaProjection(jour, 'tresorerie', l)
  faux.parCompte = true
  const leve = attenteDeLaProjection(jour, 'tresorerie', l)
  faux.parCompte = false
  return { baisse, leve }
}

describe('SIM-COUV-Q2 : le défaut établi', () => {
  it('hier (drapeau baissé) : un second compte sans relevé contrôlé fait attendre janvier, « aucun mois couvert », toute l’année', () => {
    const l = dossier({})
    expect(lesDeux(l).baisse).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: null, comptesSansReleve: [] })
    // Et jusqu'en décembre : aucun relevé de ce compte ne viendra si ses relevés ne se contrôlent pas.
    expect(lesDeux(l, '2027-12-20').baisse).toMatchObject({ etat: 'attend', mois: '2027-01', dernierCouvert: null })
  })

  // Le défaut affirmé tel qu'il est, jamais en `it.fails` (relecture adverse du 25/12/2026) : un `it.fails` passe aussi quand le
  // cas lève pour une autre raison (un jeu d'essai cassé, une lecture qui ne compose plus), et ne verdirait jamais — la branche
  // baissée garde la règle d'hier tant qu'elle existe. Ce qui est juste pour le principal, contrôlé de janvier à juin, se lit côté
  // levé : la projection se calcule.
  it('DÉFAUT SIM-COUV-Q2, drapeau baissé : la projection se tait pour le principal couvert jusqu’à juin ; levée, elle se calcule', () => {
    const { baisse, leve } = lesDeux(dossier({}))
    expect(baisse.etat).toBe('attend')
    expect(leve.etat).toBe('libre')
  })

  it('levé (A) : la projection se calcule, et nomme le compte qu’elle n’attend pas', () => {
    expect(lesDeux(dossier({})).leve).toEqual({ etat: 'libre', comptesSansReleve: ['Livret'] })
  })

  it('levé (A) : un mois du principal manquant s’attend encore, le dernier couvert est le sien', () => {
    expect(lesDeux(dossier({}, ['2027-06'])).leve).toEqual({ etat: 'attend', mois: '2027-06', dernierCouvert: '2027-05', comptesSansReleve: ['Livret'] })
  })
})

describe('SIM-COUV-Q2 : les voisins, dans les deux états', () => {
  it('un compte clos en cours d’année, contrôlé jusqu’à sa clôture : rien n’attend, des deux côtés', () => {
    const clos = compte({ id: 'cb-2', libelle: 'Livret', clos_le: '2027-03-15' })
    const lignes = [mvt('cb-2', '2027-01-12'), mvt('cb-2', '2027-02-12'), mvt('cb-2', '2027-03-12')]
    const l = dossier({ compte: clos, lignes, periodes: [...mensuelles('2027-01', '2027-02'), ['2027-03-01', '2027-03-15']] })
    expect(lesDeux(l)).toEqual({ baisse: { etat: 'libre', comptesSansReleve: [] }, leve: { etat: 'libre', comptesSansReleve: [] } })
  })

  it('un compte clos en cours d’année, son dernier relevé manquant : mars s’attend, des deux côtés (juste)', () => {
    const clos = compte({ id: 'cb-2', libelle: 'Livret', clos_le: '2027-03-15' })
    const lignes = [mvt('cb-2', '2027-01-12'), mvt('cb-2', '2027-02-12'), mvt('cb-2', '2027-03-12')]
    const l = dossier({ compte: clos, lignes, periodes: mensuelles('2027-01', '2027-02') })
    const attendu = { etat: 'attend', mois: '2027-03', dernierCouvert: '2027-06', comptesSansReleve: [] }
    // Après la clôture, seul le principal attend : avril à juin sont couverts.
    expect(lesDeux(l)).toEqual({ baisse: attendu, leve: attendu })
  })

  it('un compte clos jamais contrôlé : hier muet toute l’année ; (A) se calcule et le nomme', () => {
    const clos = compte({ id: 'cb-2', libelle: 'Livret', clos_le: '2027-03-15' })
    const l = dossier({ compte: clos, lignes: [mvt('cb-2', '2027-01-12'), mvt('cb-2', '2027-03-12')] })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-01', dernierCouvert: '2027-06', comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: ['Livret'] },
    })
  })

  it('un compte ouvert en cours d’année sans relevé contrôlé : hier attend son mois d’ouverture ; (A) se calcule et le nomme', () => {
    const ouvert = compte({ id: 'cb-2', libelle: 'Livret', ouvert_le: '2027-04-10' })
    const l = dossier({ compte: ouvert, lignes: mensuels('cb-2', '2027-04', '2027-07', '12') })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-04', dernierCouvert: '2027-03', comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: ['Livret'] },
    })
  })

  it('un compte ouvert en cours d’année, contrôlé dès son ouverture : rien n’attend, des deux côtés', () => {
    const ouvert = compte({ id: 'cb-2', libelle: 'Livret', ouvert_le: '2027-04-10' })
    const l = dossier({ compte: ouvert, lignes: mensuels('cb-2', '2027-04', '2027-07', '12'), periodes: [['2027-04-10', '2027-04-30'], ...mensuelles('2027-05', '2027-06')] })
    expect(lesDeux(l)).toEqual({ baisse: { etat: 'libre', comptesSansReleve: [] }, leve: { etat: 'libre', comptesSansReleve: [] } })
  })

  it('un compte ajouté, contrôlé à partir de juin seulement : hier attend avril ; (A) n’attend qu’à partir de juin (le prix de la règle)', () => {
    const ouvert = compte({ id: 'cb-2', libelle: 'Livret', ouvert_le: '2027-04-10' })
    const l = dossier({ compte: ouvert, lignes: mensuels('cb-2', '2027-04', '2027-07', '12'), periodes: mensuelles('2027-06', '2027-06') })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-04', dernierCouvert: '2027-06', comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: [] },
    })
  })

  it('un compte sans mouvement ni relevé, sans ouverture saisie : il n’attend rien, des deux côtés, et ne se nomme pas', () => {
    const l = dossier({ lignes: [] })
    expect(lesDeux(l)).toEqual({ baisse: { etat: 'libre', comptesSansReleve: [] }, leve: { etat: 'libre', comptesSansReleve: [] } })
  })

  it('un compte sans mouvement ni relevé, son ouverture saisie au 1er janvier : hier muet ; (A) se calcule et le nomme', () => {
    const l = dossier({ compte: compte({ id: 'cb-2', libelle: 'Livret', ouvert_le: '2027-01-01' }), lignes: [] })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-01', dernierCouvert: null, comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: ['Livret'] },
    })
  })

  it('le seul relevé contrôlé du second compte est incohérent : il ne compte pas, comme s’il n’y en avait aucun', () => {
    const l = dossier({ periodes: mensuelles('2027-01', '2027-06'), coherent: false })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-01', dernierCouvert: null, comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: ['Livret'] },
    })
  })

  it('le relevé contrôlé du second compte ne tient plus (relu) : il reste attendu des deux côtés ; (A) dit le dernier mois couvert juste', () => {
    const l0 = dossier({ periodes: mensuelles('2027-02', '2027-02') })
    // Le contrôle de février dit une somme que ses mouvements ne font plus (un mouvement retiré après l'import).
    const lignes = [...mensuels('cb-1', '2027-01', '2027-07'), ...mensuels('cb-2', '2027-01', '2027-07', '12').filter((m) => m.date !== '2027-02-12')]
    const controles = [...releves('cb-1', mensuelles('2027-01', '2027-06'), lignes), ...releves('cb-2', mensuelles('2027-02', '2027-02'), mensuels('cb-2', '2027-02', '2027-02', '12'))]
    const l = lecture([PRINCIPAL, LIVRET], lignes, controles)
    // Fidèle, février seul contrôlé : (A) l'attend depuis février, et mars manque.
    expect(lesDeux(l0).leve).toEqual({ etat: 'attend', mois: '2027-03', dernierCouvert: '2027-02', comptesSansReleve: [] })
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-01', dernierCouvert: null, comptesSansReleve: [] },
      leve: { etat: 'attend', mois: '2027-02', dernierCouvert: '2027-01', comptesSansReleve: [] },
    })
  })

  it('deux comptes au 512 partagé ou au 512 propre : la règle ne lit ni l’un ni l’autre, le même résultat', () => {
    const propre = compte({ id: 'cb-2', libelle: 'Livret', compte: '512100', compte_propre_depuis: '2027-01-01' })
    expect(lesDeux(dossier({ compte: propre }))).toEqual(lesDeux(dossier({})))
  })

  it('le miroir : le principal sans relevé contrôlé, le second contrôlé : hier muet ; (A) se calcule et nomme le principal', () => {
    const lignes = [...mensuels('cb-1', '2027-01', '2027-07'), ...mensuels('cb-2', '2027-01', '2027-07', '12')]
    const l = lecture([PRINCIPAL, LIVRET], lignes, releves('cb-2', mensuelles('2027-01', '2027-06'), lignes))
    expect(lesDeux(l)).toEqual({
      baisse: { etat: 'attend', mois: '2027-01', dernierCouvert: null, comptesSansReleve: [] },
      leve: { etat: 'libre', comptesSansReleve: ['Courant'] },
    })
  })

  it('aucun relevé contrôlé sur aucun compte : `sans_releve`, des deux côtés ; en janvier et en engagement, rien n’attend', () => {
    const l = dossier({}, mensuelles('2027-01', '2027-06').map(([d]) => d.slice(0, 7)))
    expect(lesDeux(l)).toEqual({ baisse: { etat: 'sans_releve', comptesSansReleve: [] }, leve: { etat: 'sans_releve', comptesSansReleve: [] } })
    expect(lesDeux(dossier({}), '2027-01-20').leve).toEqual({ etat: 'libre', comptesSansReleve: [] })
    faux.parCompte = true
    expect(attenteDeLaProjection(LE_15_JUILLET, 'engagement', dossier({}))).toEqual({ etat: 'libre', comptesSansReleve: [] })
  })

  it('un dossier à un seul compte : (A) rend ce que rend la règle d’hier, jour après jour, trous compris', () => {
    const lignes = mensuels('cb-1', '2026-01', '2027-07')
    for (const sansMois of [[], ['2027-03'], ['2027-01', '2027-05'], ['2027-06']]) {
      const periodes = [...mensuelles('2026-03', '2026-12'), ...mensuelles('2027-01', '2027-06')].filter(([d]) => !sansMois.includes(d.slice(0, 7)))
      const l = lecture([PRINCIPAL], lignes, releves('cb-1', periodes, lignes))
      for (const jour of ['2027-01-15', '2027-02-01', '2027-04-30', '2027-07-15', '2027-12-31']) {
        const { baisse, leve } = lesDeux(l, jour)
        expect(leve, `${jour} sans ${sansMois.join(', ')}`).toEqual(baisse)
      }
    }
  })
})

describe('SIM-COUV-Q2 : les phrases', () => {
  it('(A) au cabinet : le compte nommé, accordé au pluriel, sans tutoiement', () => {
    expect(phraseDesComptesSansReleveAuCabinet(['Livret'])).toBe('La projection se calcule sans attendre le compte « Livret », qui n’a '
      + 'encore aucun relevé contrôlé : ses recettes à ce jour sont celles des mouvements déjà importés, et seraient comptées trop bas s’il '
      + 'en manquait. Un premier relevé contrôlé de ce compte, importé avec son solde dans l’onglet Banque, le fera attendre comme les autres.')
    const deux = phraseDesComptesSansReleveAuCabinet(['Livret', 'Pro'])
    expect(deux).toMatch(/^La projection se calcule sans attendre les comptes « Livret » et « Pro », qui n’ont encore aucun relevé contrôlé : leurs recettes/)
    expect(deux).toMatch(/de chacun, importé avec son solde dans l’onglet Banque, les fera attendre/)
    for (const p of [phraseDesComptesSansReleveAuCabinet(['Livret']), deux]) expect(p).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })

  it('(A) au client : le tutoiement, aucun mot du cabinet', () => {
    const un = phraseDesComptesSansReleveAuClient(['Livret'])
    expect(un).toBe('Ta simulation se calcule sans attendre le compte « Livret », qui n’a encore aucun relevé contrôlé : ses recettes '
      + 'sont celles des mouvements déjà importés, et seraient comptées trop bas s’il en manquait.')
    expect(motsDuCabinet(un)).toEqual([])
    expect(motsDuCabinet(phraseDesComptesSansReleveAuClient(['Livret', 'Pro']))).toEqual([])
  })

  it('(B), sans appelant : la règle d’hier qui se tait, le compte nommé, le dernier mois des autres comptes', () => {
    const l = dossier({})
    const b = attenteNommeeParCompte(LE_15_JUILLET, 'tresorerie', l.recu, l.premierJourControle, l.parCompte)
    expect(b).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: '2027-06', comptesSansReleve: ['Livret'] })
    if (b.etat !== 'attend') throw new Error('attendu')
    expect(phraseDeLAttenteNommeeAuCabinet(b)).toBe('La projection attend le relevé de janvier 2027 du compte « Livret », qui n’a encore '
      + 'aucun relevé contrôlé : tant que ce mois n’est pas couvert, les recettes à ce jour seraient comptées trop bas, et la projection '
      + 'avec elles. Les autres comptes sont couverts jusqu’à juin 2027. Importez un relevé de ce compte avec son solde dans l’onglet Banque.')
    const auClient = phraseDeLAttenteNommeeAuClient(b)
    expect(auClient).toMatch(/^Ta simulation attend le relevé de janvier du compte « Livret », qui n’a encore aucun relevé contrôlé : .* Dernier mois couvert : juin 2027\.$/)
    expect(motsDuCabinet(auClient)).toEqual([])
    // Un mois manquant du principal seul : (B) rend la règle d'hier, rien de nommé.
    const p = dossier({ periodes: mensuelles('2027-01', '2027-06') }, ['2027-04'])
    expect(attenteNommeeParCompte(LE_15_JUILLET, 'tresorerie', p.recu, p.premierJourControle, p.parCompte))
      .toEqual({ etat: 'attend', mois: '2027-04', dernierCouvert: '2027-06', comptesSansReleve: [] })
  })
})

// estimation-tab#2 (relecture adverse du 26/12/2026) : « Calculer CA + cotisations » gravait le chiffre d'affaires d'une année dont un
// mois n'est pas couvert, sans un mot. Les mois finis de l'année que la règle de la projection attend sans les recevoir se nomment
// avant le clic, un avertissement.
describe('les mois de l’année à calculer que le relevé ne couvre pas (estimation-tab#2)', () => {
  // Le principal contrôlé de janvier à juin 2027, avril manquant ; le livret contrôlé de mars à juin.
  const l = () => dossier({ periodes: mensuelles('2027-03', '2027-06') }, ['2027-04'])

  it('levé : chaque compte depuis son premier relevé contrôlé ; les mois finis seuls, au jour donné', () => {
    faux.parCompte = true
    // Au 15 août 2027 : juillet est fini, sans relevé sur aucun des deux comptes ; avril manque au principal.
    expect(moisNonRecusDeLAnnee(2027, '2027-08-15', 'tresorerie', l())).toEqual(['2027-04', '2027-07'])
    // Au 15 juillet, juillet n'est pas fini : il ne se nomme pas.
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', l())).toEqual(['2027-04'])
    // L'année d'avant le premier relevé contrôlé : rien ne s'attend ; une année à venir : rien n'est fini.
    expect(moisNonRecusDeLAnnee(2026, LE_15_JUILLET, 'tresorerie', l())).toEqual([])
    expect(moisNonRecusDeLAnnee(2028, LE_15_JUILLET, 'tresorerie', l())).toEqual([])
    // En engagement, la facture fait le chiffre d'affaires : rien ne se nomme.
    expect(moisNonRecusDeLAnnee(2027, '2027-08-15', 'engagement', l())).toEqual([])
  })

  it('levé : le livret, contrôlé à partir de mars, n’est pas attendu en janvier ni en février', () => {
    faux.parCompte = true
    const tout = dossier({ periodes: mensuelles('2027-03', '2027-06') })
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', tout)).toEqual([])
  })

  it('baissé : la règle du dossier, depuis son premier relevé contrôlé', () => {
    faux.parCompte = false
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', l())).toEqual(['2027-01', '2027-02', '2027-04'])
  })

  it('levé : un compte sans aucun relevé contrôlé n’est pas attendu ; seuls les manques des comptes contrôlés se nomment', () => {
    faux.parCompte = true
    const lignes = [...mensuels('cb-1', '2027-01', '2027-07'), ...mensuels('cb-2', '2027-01', '2027-07', '12')]
    const l2 = lecture([PRINCIPAL, LIVRET], lignes, releves('cb-1', mensuelles('2027-01', '2027-06'), lignes))
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', l2)).toEqual([])
  })

  it('baissé : un premier relevé contrôlé du 15 mars n’attend qu’avril et la suite', () => {
    faux.parCompte = false
    const lignes = mensuels('cb-1', '2027-01', '2027-07')
    const periodes: Periode[] = [['2027-03-15', '2027-03-31'], ...mensuelles('2027-04', '2027-05')]
    const l2 = lecture([PRINCIPAL], lignes, releves('cb-1', periodes, lignes))
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', l2)).toEqual(['2027-06'])
  })

  it('sans aucun relevé contrôlé : rien ne s’attend, rien ne se nomme', () => {
    faux.parCompte = true
    const sans = lecture([PRINCIPAL], mensuels('cb-1', '2027-01', '2027-07'), [])
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', sans)).toEqual([])
    faux.parCompte = false
    expect(moisNonRecusDeLAnnee(2027, LE_15_JUILLET, 'tresorerie', sans)).toEqual([])
  })

  it('la phrase : rien quand tout est couvert ; sinon les mois en mots, au singulier comme au pluriel, sans tutoiement', () => {
    expect(phraseDesMoisNonRecusDuRepere(2027, [])).toBeNull()
    expect(phraseDesMoisNonRecusDuRepere(2027, ['2027-04'])).toBe('Un mois de 2027 n’est pas couvert par un relevé contrôlé (avril 2027) : '
      + 'ses recettes ne se comptent pas, et un repère calculé maintenant serait enregistré trop bas. Importez ce relevé dans l’onglet '
      + 'Banque avant de calculer, ou saisissez à la main les chiffres de la 2035 déposée.')
    const p = phraseDesMoisNonRecusDuRepere(2027, ['2027-01', '2027-02', '2027-04']) as string
    expect(p).toMatch(/^Des mois de 2027 ne sont pas couverts par un relevé contrôlé \(janvier 2027 à février 2027, avril 2027\) : leurs recettes/)
    expect(p).toMatch(/Importez ces relevés/)
    expect(p).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })
})

// Filet du 01/01/2027 (filet-projection#1 et #3), la règle (A) levée. La base rend les contrôles triés par `id`, un UUID, sans
// rapport avec la chronologie : le premier jour contrôlé d'un compte se TRIE, sinon février manquant cesse d'être attendu et la
// projection annualise 30 000 € sur quatre mois (90 000 €) au lieu de se taire. Et un mois qu'aucun compte n'attend n'est jamais
// « couvert » (`[].every` vaut vrai) : la phrase dirait « mars 2027 » couvert quand le relevé ne part que du 15.
describe('Filet du 01/01/2027 — projectionAttendLeReleve : le premier jour contrôlé trié, le mois sans attendant', () => {
  it('des relevés arrivés à rebours : le premier jour est le plus ancien, et février manquant retient la projection', () => {
    const lignes = ['2027-01', '2027-03', '2027-04', '2027-05'].map((m) => mvt('cb-1', `${m}-10`, 10_000))
    const ctl = releves('cb-1', [mensuelles('2027-01', '2027-01')[0], ...mensuelles('2027-03', '2027-04')], lignes).reverse()
    expect(ctl.map((k) => k.periode_debut)).toEqual(['2027-04-01', '2027-03-01', '2027-01-01'])
    const l = lecture([PRINCIPAL], lignes, ctl)
    expect(l.parCompte[0].premierJourControle).toBe('2027-01-01')
    faux.parCompte = true
    expect(attenteDeLaProjection('2027-05-10', 'tresorerie', l))
      .toEqual({ etat: 'attend', mois: '2027-02', dernierCouvert: '2027-04', comptesSansReleve: [] })
  })

  it('un premier relevé contrôlé du 15 au 31 mars, avril manquant : aucun mois n’est encore couvert, pas même mars', () => {
    const lignes = mensuels('cb-1', '2027-03', '2027-05')
    const l = lecture([PRINCIPAL], lignes, releves('cb-1', [['2027-03-15', '2027-03-31']], lignes))
    faux.parCompte = true
    expect(attenteDeLaProjection('2027-05-02', 'tresorerie', l))
      .toEqual({ etat: 'attend', mois: '2027-04', dernierCouvert: null, comptesSansReleve: [] })
  })
})
