import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import StatutTvaCard, { FacturationElectroniqueCard, type ModificationStatutTva } from './StatutTvaCard'
import type { ArticleExoneration, StatutTva } from '../../lib/types'
import { REFUS_STATUT_SOUS_LA_CASE_CAISSE, avisDuStatutSousLaCase } from '../../lib/droitsAcces'
import { SIRET_VENDEUR, TVA_VENDEUR } from '../../test/facturesCii'

// LE STATUT DE TVA DU DOSSIER SE RÈGLE ICI (ligne 28.5, étape a) : trois statuts, l'article d'une exonération,
// puis « Enregistrer ». Ce que ce test garde, et qu'aucun test de src/lib ne peut voir : que rien ne s'écrive avant
// le clic, que la franchise parte sans article, que la page reçoive ce que la BASE a écrit — le booléen qu'elle en
// déduit compris —, qu'un refus se dise, et qu'un double clic n'écrive qu'une fois.

const faux = vi.hoisted(() => ({
  ecritures: [] as { table: string; valeurs: Record<string, unknown>; id: string }[],
  refus: null as string | null,
  // Non nul : la base retient sa réponse jusqu'à ce que le test la libère.
  retenue: null as null | Promise<void>,
  // VERS-Q1 : la version du dossier en base, que la base change à chaque mise à jour ; et les relectures demandées (VERS-Q2).
  version: '2026-11-29T08:00:00Z',
  versions: 0,
  relectures: 0,
  // Non nul : la relecture du dossier que la page fait ne revient qu'une fois libérée.
  retenueRelecture: null as null | Promise<void>,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (valeurs: Record<string, unknown>) => {
        const filtres: [string, unknown][] = []
        const chaine = {
          eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
          is: (colonne: string, valeur: null) => { filtres.push([colonne, valeur]); return chaine },
          select: (colonnes: string) => ({
            maybeSingle: () => {
              faux.ecritures.push({ table, valeurs, id: filtres.find(([c]) => c === 'id')?.[1] as string })
              return (faux.retenue ?? Promise.resolve()).then(() => {
                if (faux.refus) return { data: null, error: { message: faux.refus } }
                // La version retenue (VERS-Q2) : une autre version en base, aucune ligne rendue, sans erreur.
                if (!filtres.every(([c, v]) => c === 'id' || (c === 'updated_at' && v === faux.version))) return { data: null, error: null }
                faux.versions += 1
                faux.version = `2026-11-30T10:00:${String(faux.versions).padStart(2, '0')}Z`
                // Le déclencheur `dossiers_deduire_assujetti_tva` : le booléen suit le statut. Et la base ne rend que
                // les colonnes demandées : une colonne oubliée dans le `select` arriverait absente à la page.
                const ligne: Record<string, unknown> = { ...valeurs, assujetti_tva: valeurs.statut_tva === 'redevable', updated_at: faux.version }
                return { data: Object.fromEntries(colonnes.split(',').map((c) => c.trim()).map((c) => [c, ligne[c]])), error: null }
              })
            },
          }),
        }
        return chaine
      },
    }),
  },
}))

// Les accès du dossier, tels que la carte les lit (C11-Q1) : la réponse que le cas règle, ce qu'on a lu, une porte pour la
// retenir. Par défaut, lus en entier, aucun ne porte la case : la carte d'hier.
const accesFaux = vi.hoisted(() => ({
  reponse: { etat: 'lus', avecLaCase: 0 } as { etat: 'lus'; avecLaCase: number } | { etat: 'illisibles'; motif: string },
  lectures: [] as string[],
  porte: null as Promise<void> | null,
}))
vi.mock('../../lib/accesCaisseDuDossierLecture', () => ({
  lireLesAccesCaisseDuDossier: async (dossierId: string) => {
    accesFaux.lectures.push(dossierId)
    const reponse = accesFaux.reponse
    if (accesFaux.porte) await accesFaux.porte
    return { dossierId, ...reponse }
  },
}))

function retenue(): { promesse: Promise<void>; relacher: () => void } {
  let relacher: () => void = () => {}
  const promesse = new Promise<void>((resolve) => { relacher = resolve })
  return { promesse, relacher }
}

interface Depart { statut: StatutTva | null; article: ArticleExoneration | null; numero: boolean; siret: string | null }

// Comme la page du dossier : ce que la base a écrit devient le statut que la carte reçoit.
function Hote({ depart, rendus }: { depart: Depart; rendus: ModificationStatutTva[] }) {
  const [tva, setTva] = useState(depart)
  // La version du dossier, comme la page la tient : celle que chaque écriture rend, relue sur demande (VERS-Q2).
  const [version, setVersion] = useState(faux.version)
  return (
    <StatutTvaCard
      dossierId="d1"
      statut={tva.statut}
      article={tva.article}
      numeroTvaAttribue={tva.numero}
      siret={tva.siret}
      onStatutUpdated={({ updated_at: rendue, ...m }) => {
        rendus.push(m)
        setTva({ ...tva, statut: m.statut_tva, article: m.article_exoneration, numero: m.numero_tva_attribue })
        if (rendue) setVersion(rendue)
      }}
      versionDuDossier={version}
      onDossierARelire={async () => { faux.relectures += 1; if (faux.retenueRelecture) await faux.retenueRelecture; setVersion(faux.version) }}
    />
  )
}

function monter(statut: StatutTva | null, article: ArticleExoneration | null = null, o: Partial<Pick<Depart, 'numero' | 'siret'>> = {}) {
  faux.ecritures = []
  faux.refus = null
  faux.retenue = null
  faux.version = '2026-11-29T08:00:00Z'
  faux.versions = 0
  faux.relectures = 0
  faux.retenueRelecture = null
  accesFaux.reponse = { etat: 'lus', avecLaCase: 0 }
  accesFaux.lectures = []
  accesFaux.porte = null
  const rendus: ModificationStatutTva[] = []
  render(<Hote depart={{ statut, article, numero: false, siret: SIRET_VENDEUR, ...o }} rendus={rendus} />)
  return rendus
}

const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const enregistrer = () => bouton('Enregistrer')

describe('StatutTvaCard — choisir le statut de TVA du dossier', () => {
  it('un statut à préciser s’ouvre en édition, le dit, et n’enregistre rien sans choix', () => {
    monter(null)
    expect(screen.getByText(/Le statut de TVA de ce dossier est à préciser/)).toBeTruthy()
    expect(enregistrer()).toHaveProperty('disabled', true)
    // Pas d'« Annuler » : il n'y a pas de statut auquel revenir.
    expect(screen.queryAllByRole('button', { name: 'Annuler' })).toHaveLength(0)
  })

  it('exonéré avec son article : la mention se lit avant le clic, et la page reçoit ce que la base a écrit', async () => {
    const rendus = monter(null)
    fireEvent.click(bouton('Exonéré (art. 261 à 261 E du CGI)'))
    expect(bouton('Exonéré (art. 261 à 261 E du CGI)').getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(screen.getByLabelText('Article de l’exonération'), { target: { value: 'cgi_261_4_1' } })
    // Une liste qui change n'écrit rien : seul le clic sur « Enregistrer » le fait.
    expect(faux.ecritures).toHaveLength(0)
    expect(screen.getByText('Mention proposée sur ses factures : « Exonération de TVA, art. 261, 4, 1° du CGI. »')).toBeTruthy()

    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toEqual([{
      table: 'dossiers', id: 'd1', valeurs: { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false },
    }])
    expect(rendus).toEqual([{ statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', assujetti_tva: false, numero_tva_attribue: false }])
    // De retour en lecture : le statut et son article.
    expect(screen.getByText('Exonéré (art. 261 à 261 E du CGI)')).toBeTruthy()
    expect(screen.getByText(/soins dispensés par les professions médicales et paramédicales \(art\. 261, 4, 1° du CGI\)/)).toBeTruthy()
    expect(bouton('Changer le statut')).toBeTruthy()
  })

  it('passer en franchise retire l’article dans la même écriture — la base refuserait l’article', async () => {
    const rendus = monter('exonere', 'cgi_261_4_1')
    fireEvent.click(bouton('Changer le statut'))
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    // La franchise n'a pas d'article : la liste disparaît.
    expect(screen.queryAllByLabelText(/Article de l’exonération|Une partie de son activité/)).toHaveLength(0)
    expect(screen.getByText('Mention proposée sur ses factures : « TVA non applicable, art. 293 B du CGI. »')).toBeTruthy()
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures[0].valeurs).toEqual({ statut_tva: 'franchise', article_exoneration: null, numero_tva_attribue: false })
    expect(rendus).toEqual([{ statut_tva: 'franchise', article_exoneration: null, assujetti_tva: false, numero_tva_attribue: false }])
  })

  it('un redevable peut porter l’article d’une activité en partie exonérée', async () => {
    const rendus = monter('redevable')
    fireEvent.click(bouton('Changer le statut'))
    fireEvent.change(screen.getByLabelText('Une partie de son activité est-elle exonérée ?'), { target: { value: 'cgi_261_c_2' } })
    await act(async () => { enregistrer().click() })
    expect(rendus).toEqual([{ statut_tva: 'redevable', article_exoneration: 'cgi_261_c_2', assujetti_tva: true, numero_tva_attribue: false }])
    expect(screen.getByText(/en partie exonéré : assurance et réassurance/)).toBeTruthy()
  })

  it('dit ce que le changement fait aux montants, dans les deux sens', () => {
    monter('exonere', 'cgi_261_4_1')
    fireEvent.click(bouton('Changer le statut'))
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.getByText(/ses pièces seront retenues hors taxes/)).toBeTruthy()
    cleanup()

    monter('redevable')
    fireEvent.click(bouton('Changer le statut'))
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    expect(screen.getByText(/ses pièces seront retenues TVA comprise/)).toBeTruthy()
    // TVA-CONFIRM-Q1 (A) : l'historique des déclarations, que l'onglet ne montre plus, se dit sous le même avis.
    expect(screen.getByText(/L’historique des déclarations déjà enregistrées ne s’affichera plus dans cet onglet/)).toBeTruthy()
    // Garde symétrique : rester du même côté ne prévient de rien.
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.queryAllByText(/seront retenues/)).toHaveLength(0)
    expect(screen.queryByText(/L’historique des déclarations/)).toBeNull()
  })

  it('« Enregistrer » reste grisé tant que rien ne change, et « Annuler » rend le statut enregistré', () => {
    monter('redevable')
    fireEvent.click(bouton('Changer le statut'))
    expect(enregistrer()).toHaveProperty('disabled', true)
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    expect(enregistrer()).toHaveProperty('disabled', false)
    fireEvent.click(bouton('Annuler'))
    expect(screen.getByText('Redevable de la TVA')).toBeTruthy()
    expect(faux.ecritures).toHaveLength(0)
  })

  // UN STATUT RELU REPART DE LUI (relecture adverse du 12/12/2026) : le choix de la carte s'initialisait une fois, au montage. Le
  // dossier relu entre-temps (un régime refusé « relu : recommencez », le statut changé ailleurs), « Changer le statut » rouvrait
  // sur l'ANCIEN statut, déjà marqué « modifié » : un clic sur « Enregistrer », sans rien choisir, le rétablissait. Rouge sur le
  // code d'avant.
  it('« Changer le statut » repart du statut reçu, même relu après le montage : rien de choisi, rien à enregistrer', () => {
    // `monter` remet les faux à zéro (les accès lus d'un dossier exonéré compris) ; la carte se rend ensuite seule, pour changer
    // ses propriétés comme la page le fait à la relecture.
    monter('franchise')
    const propsDuDossierRelu = {
      dossierId: 'd1', statut: 'exonere' as const, article: 'cgi_261_4_1' as const, numeroTvaAttribue: false, siret: SIRET_VENDEUR,
      onStatutUpdated: () => {}, versionDuDossier: '2026-11-30T08:00:00Z', onDossierARelire: () => {},
    }
    cleanup()
    const { rerender } = render(<StatutTvaCard {...propsDuDossierRelu} statut="franchise" article={null} />)
    rerender(<StatutTvaCard {...propsDuDossierRelu} />)
    fireEvent.click(bouton('Changer le statut'))
    expect(bouton('Exonéré (art. 261 à 261 E du CGI)').getAttribute('aria-pressed')).toBe('true')
    expect(enregistrer()).toHaveProperty('disabled', true)
    expect((screen.getByLabelText('Article de l’exonération') as HTMLSelectElement).value).toBe('cgi_261_4_1')
  })

  it('un refus de la base se dit, l’édition reste ouverte, et un nouvel essai part', async () => {
    const rendus = monter(null)
    faux.refus = 'new row violates row-level security policy'
    fireEvent.click(bouton('Redevable de la TVA'))
    await act(async () => { enregistrer().click() })
    expect(screen.getByText('new row violates row-level security policy')).toBeTruthy()
    expect(rendus).toHaveLength(0)

    faux.refus = null
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures).toHaveLength(2)
    expect(rendus).toEqual([{ statut_tva: 'redevable', article_exoneration: null, assujetti_tva: true, numero_tva_attribue: false }])
  })

  // Relecture adverse de l'onglet TVA (12/12/2026) : la réponse perdue n'est pas un échec. Le statut a pu s'écrire ; la page ne le
  // tient pas, et la carte disait le message anglais du navigateur sans faire relire le dossier.
  it('un statut parti sans réponse ne se dit pas « pas enregistré » : l’issue est inconnue, et le dossier se relit', async () => {
    const rendus = monter(null)
    faux.refus = 'TypeError: Load failed'
    fireEvent.click(bouton('Redevable de la TVA'))
    await act(async () => { enregistrer().click() })
    expect(screen.getByText(/le statut de TVA est peut-être enregistré/)).toBeTruthy()
    expect(screen.queryByText(/Load failed|n’a pas pu être enregistré/)).toBeNull()
    expect(faux.relectures).toBe(1)
    expect(rendus).toHaveLength(0)
  })

  // Relecture adverse du 13/12/2026 : « Enregistrer » restait offert pendant la relecture qui suit la coupure — un second envoi partait de
  // la version d'avant, que la base refuse si le premier a écrit. Il se retient jusqu'au retour de la relecture.
  it('après une coupure, « Enregistrer » est retenu jusqu’au retour de la relecture du dossier', async () => {
    monter(null)
    faux.refus = 'TypeError: Load failed'
    const { promesse, relacher } = retenue()
    faux.retenueRelecture = promesse
    fireEvent.click(bouton('Redevable de la TVA'))
    await act(async () => { enregistrer().click() })
    expect(faux.relectures).toBe(1)
    // La relecture n'est pas revenue : aucun envoi ne part, un clic de plus n'écrit rien.
    const retenu = screen.getByRole('button', { name: /Relecture du dossier/ })
    expect(retenu).toHaveProperty('disabled', true)
    await act(async () => { retenu.click() })
    expect(faux.ecritures).toHaveLength(1)
    await act(async () => { relacher() })
    expect(enregistrer()).toHaveProperty('disabled', false)
    expect(screen.getByText(/le statut de TVA est peut-être enregistré/)).toBeTruthy()
  })

  // VERS-Q2, 30/11/2026 : la version du dossier (`updated_at`, tenue par la base) se retient, et celle que l'écriture rend se garde.
  it('deux enregistrements de suite passent : le second part de la version que le premier a rendue', async () => {
    const rendus = monter('redevable')
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    await act(async () => { enregistrer().click() })
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Redevable de la TVA'))
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.statut_tva)).toEqual(['franchise', 'redevable'])
    expect(faux.version).toBe('2026-11-30T10:00:02Z')
    expect(faux.relectures).toBe(0)
  })

  it('un dossier changé entre-temps se refuse par sa version, se dit, et se relit ; l’essai suivant passe', async () => {
    const rendus = monter('redevable')
    // Une autre session a écrit le dossier (son régime, par exemple) : la version lue n'est plus la sienne.
    faux.version = '2026-11-29T09:00:00Z'
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    await act(async () => { enregistrer().click() })
    expect(rendus).toEqual([])
    expect(screen.getByText(/Le statut de TVA n’a pas été enregistré : le dossier a changé depuis sa lecture.*Il est relu/)).toBeTruthy()
    expect(faux.relectures).toBe(1)
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.statut_tva)).toEqual(['franchise'])
  })

  // LA CASE DU NUMÉRO DE TVA (décision du cabinet du 08/10/2026) : elle ne se pose qu'en franchise ou exonéré, dit le
  // numéro qu'elle annonce avant le clic, et part dans la même écriture que le statut.
  it('un dossier en franchise coche son numéro de TVA : le numéro se lit avant le clic, puis la case s’enregistre', async () => {
    const rendus = monter('franchise')
    // En lecture : sans numéro, ce que cela coûte.
    expect(screen.getByText(/ses factures sans TVA restent imprimables et envoyables par e-mail, mais ne partent pas par une plateforme agréée \(règle G1\.47 de la DGFiP\)/)).toBeTruthy()
    fireEvent.click(bouton('Changer le statut'))
    const caseNumero = screen.getByLabelText('Le dossier a un numéro de TVA intracommunautaire, attribué par son service des impôts') as HTMLInputElement
    expect(caseNumero.checked).toBe(false)
    // La case seule est un changement : « Enregistrer » s'ouvre.
    expect(enregistrer()).toHaveProperty('disabled', true)
    fireEvent.click(caseNumero)
    expect(screen.getByText(`Son numéro, calculé de son SIREN : ${TVA_VENDEUR}.`)).toBeTruthy()
    expect(enregistrer()).toHaveProperty('disabled', false)
    expect(faux.ecritures).toHaveLength(0)

    await act(async () => { enregistrer().click() })
    expect(faux.ecritures[0].valeurs).toEqual({ statut_tva: 'franchise', article_exoneration: null, numero_tva_attribue: true })
    expect(rendus).toEqual([{ statut_tva: 'franchise', article_exoneration: null, assujetti_tva: false, numero_tva_attribue: true }])
    expect(screen.getByText(`Le dossier a un numéro de TVA intracommunautaire. Son numéro, calculé de son SIREN : ${TVA_VENDEUR}.`)).toBeTruthy()
  })

  it('devenu redevable, le dossier perd la case dans la même écriture — la base la refuserait', async () => {
    const rendus = monter('exonere', 'cgi_261_4_1', { numero: true })
    fireEvent.click(bouton('Changer le statut'))
    expect((screen.getByLabelText(/Le dossier a un numéro de TVA intracommunautaire/) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.queryAllByLabelText(/Le dossier a un numéro de TVA intracommunautaire/)).toHaveLength(0)
    await act(async () => { enregistrer().click() })
    expect(faux.ecritures[0].valeurs).toEqual({ statut_tva: 'redevable', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false })
    expect(rendus[0].numero_tva_attribue).toBe(false)
    // Un redevable n'a pas la case : la lecture n'en parle pas.
    expect(screen.queryAllByText(/numéro de TVA intracommunautaire/)).toHaveLength(0)
  })

  it('un SIRET qui ne donne pas un SIREN valide : la case le dit, sans inventer de numéro', () => {
    monter('franchise', null, { numero: true, siret: '12345678900010' })
    expect(screen.getByText(/Le dossier a un numéro de TVA intracommunautaire\. Son SIRET, dans « Informations du dossier », ne donne pas un SIREN valide/)).toBeTruthy()
    expect(screen.queryAllByText(/calculé de son SIREN/)).toHaveLength(0)
  })

  it('la lecture dit la case d’un dossier exonéré, avec ou sans numéro', () => {
    monter('exonere', 'cgi_261_4_1', { numero: true })
    expect(screen.getByText(`Le dossier a un numéro de TVA intracommunautaire. Son numéro, calculé de son SIREN : ${TVA_VENDEUR}.`)).toBeTruthy()
    cleanup()
    monter('exonere', 'cgi_261_4_1')
    expect(screen.getByText(/ses factures sans TVA restent imprimables et envoyables par e-mail/)).toBeTruthy()
  })

  it('« Annuler » rend aussi la case enregistrée', () => {
    monter('franchise', null, { numero: true })
    fireEvent.click(bouton('Changer le statut'))
    fireEvent.click(screen.getByLabelText(/Le dossier a un numéro de TVA intracommunautaire/))
    expect(enregistrer()).toHaveProperty('disabled', false)
    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Changer le statut'))
    expect((screen.getByLabelText(/Le dossier a un numéro de TVA intracommunautaire/) as HTMLInputElement).checked).toBe(true)
    expect(enregistrer()).toHaveProperty('disabled', true)
    expect(faux.ecritures).toHaveLength(0)
  })

  // TROIS CLICS DANS LE MÊME `act` : c'est ce qui distingue un verrou posé avant le `try` d'un verrou posé dedans.
  it('trois clics rapprochés n’écrivent qu’une fois', async () => {
    monter(null)
    fireEvent.click(bouton('Redevable de la TVA'))
    const reponse = retenue()
    faux.retenue = reponse.promesse
    const b = enregistrer()
    await act(async () => { b.click(); b.click(); b.click() })
    expect(faux.ecritures).toHaveLength(1)
    await act(async () => { reponse.relacher() })
  })
})

// C11-Q1 (le 04/11/2026, « Oui, avec C12 ») : tant qu'un accès porte la case « Caisse », la base refuse que le statut quitte
// l'exonération et la franchise (`garder_statut_tva_de_la_caisse`). La carte lit les accès EN ENTIER à chaque ouverture et le
// dit avant le clic, aux mots de la base ; lus en partie, refusés ou pas encore revenus, elle ne promet rien, et la base juge.
describe('StatutTvaCard — la case « Caisse » d’un accès retient le statut (C11-Q1)', () => {
  it('un accès porte la case : passer à « redevable » se refuse avant le clic, aux mots de la base, et rien ne part', async () => {
    monter('exonere', 'cgi_261_4_1')
    // En lecture, rien n'est lu : la carte ne lit les accès qu'à l'ouverture du formulaire.
    expect(accesFaux.lectures).toEqual([])
    accesFaux.reponse = { etat: 'lus', avecLaCase: 1 }
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    expect(accesFaux.lectures).toEqual(['d1'])
    // Rester exonéré, ou passer en franchise : rien à dire.
    expect(screen.queryByText(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)).toBeNull()
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    expect(screen.queryByText(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)).toBeNull()
    expect(enregistrer()).toHaveProperty('disabled', false)
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.getByRole('alert').textContent).toBe(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)
    expect(enregistrer()).toHaveProperty('disabled', true)
    await act(async () => { fireEvent.click(enregistrer()); fireEvent.click(enregistrer()) })
    expect(faux.ecritures).toEqual([])
  })

  it('aucun accès ne porte la case : passer à « redevable » part, sans un mot de la case', async () => {
    const rendus = monter('franchise')
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.queryByText(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)).toBeNull()
    expect(screen.queryByText(/Les accès du dossier/)).toBeNull()
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.statut_tva)).toEqual(['redevable'])
  })

  it('les accès lus en partie : la carte le dit sans rien promettre, « Enregistrer » reste offert, et la base juge — deux clics, une écriture', async () => {
    const rendus = monter('exonere')
    accesFaux.reponse = { etat: 'illisibles', motif: 'délai dépassé' }
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.getByText(avisDuStatutSousLaCase('exonere', 'redevable', { etat: 'illisibles', motif: 'délai dépassé' })!.message)).toBeTruthy()
    expect(screen.queryByText(/passera/)).toBeNull()
    expect(enregistrer()).toHaveProperty('disabled', false)
    // La base refuse : ses mots, après le clic, comme avant C11-Q1.
    faux.refus = REFUS_STATUT_SOUS_LA_CASE_CAISSE.message
    const reponse = retenue()
    faux.retenue = reponse.promesse
    await act(async () => { fireEvent.click(enregistrer()); fireEvent.click(enregistrer()) })
    expect(faux.ecritures).toHaveLength(1)
    await act(async () => { reponse.relacher() })
    expect(screen.getAllByText(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message).length).toBeGreaterThan(0)
    expect(rendus).toEqual([])
  })

  it('les accès pas encore revenus : la carte le dit, sans rien promettre ; revenus, l’avis devient le refus', async () => {
    monter('exonere')
    let ouvrir = () => {}
    accesFaux.porte = new Promise<void>((resolve) => { ouvrir = resolve })
    accesFaux.reponse = { etat: 'lus', avecLaCase: 2 }
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.getByText(/^Les accès du dossier ne sont pas encore lus : si l’un d’eux porte la case « Caisse »/)).toBeTruthy()
    expect(enregistrer()).toHaveProperty('disabled', false)
    await act(async () => { ouvrir() })
    expect(screen.getByRole('alert').textContent).toBe(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)
    expect(enregistrer()).toHaveProperty('disabled', true)
  })

  it('chaque ouverture relit les accès : une case décochée entre-temps ne retient plus le statut', async () => {
    const rendus = monter('exonere')
    accesFaux.reponse = { etat: 'lus', avecLaCase: 1 }
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(enregistrer()).toHaveProperty('disabled', true)
    fireEvent.click(bouton('Annuler'))
    // Décochée dans l'onglet Accès.
    accesFaux.reponse = { etat: 'lus', avecLaCase: 0 }
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    expect(accesFaux.lectures).toEqual(['d1', 'd1'])
    fireEvent.click(bouton('Redevable de la TVA'))
    expect(screen.queryByText(REFUS_STATUT_SOUS_LA_CASE_CAISSE.message)).toBeNull()
    await act(async () => { enregistrer().click() })
    expect(rendus.map((r) => r.statut_tva)).toEqual(['redevable'])
  })

  it('un dossier redevable ou à préciser ne lit pas les accès : la garde n’a rien à retenir', async () => {
    monter('redevable')
    await act(async () => { fireEvent.click(bouton('Changer le statut')) })
    fireEvent.click(bouton('Franchise en base (art. 293 B du CGI)'))
    expect(accesFaux.lectures).toEqual([])
    cleanup()
    monter(null)
    fireEvent.click(bouton('Exonéré (art. 261 à 261 E du CGI)'))
    expect(accesFaux.lectures).toEqual([])
  })
})

describe('FacturationElectroniqueCard — ce que le statut fait devoir au dossier', () => {
  const etats = () => [...document.querySelectorAll('.obligations-fe .badge')].map((b) => b.textContent)

  // LE TEXTE FAUX NE REVIENT PAS (ligne 28.5, étape e1) : la carte disait d'un dossier exonéré « Réception des factures
  // électroniques seulement » et, sur trois lignes, « Il n'y est pas tenu » — faux pour ses achats à un fournisseur établi
  // hors de France (BOI-TVA-DECLA-20-30-50-10, §60), et pour ses opérations taxables s'il en a.
  it('un dossier exonéré : la réception, ses achats à l’étranger, et le reste le cas échéant', () => {
    render(<FacturationElectroniqueCard statut="exonere" article="cgi_261_4_1" periodicite="trimestrielle" surDebits={false} />)
    expect(etats()).toEqual(['Due', 'Le cas échéant', 'Le cas échéant', 'Due', 'Le cas échéant'])
    // « Le cas échéant » ne s'affiche pas comme une alerte : rien n'y est en défaut.
    expect(document.querySelectorAll('.obligations-fe .badge')[1].className).toContain('badge-neutral')
    expect(screen.getByText(/^Réception des factures électroniques depuis le 1er septembre 2026 ; au 1er septembre 2027, e-reporting de ses achats à l’étranger/)).toBeTruthy()
    expect(screen.getByText('Transmettre ses achats à l’étranger (e-reporting)')).toBeTruthy()
    expect(screen.getByText(/^Même exonéré, il y est tenu : ses achats à un fournisseur établi hors de France/)).toBeTruthy()
    expect(screen.getByText(/la redevance que lui verse un collaborateur, par exemple/)).toBeTruthy()
    expect(screen.getAllByText(/Ses opérations exonérées \(art\. 261, 4, 1° du CGI\) en sortent\./)).toHaveLength(3)
    expect(screen.queryAllByText(/n’y est pas tenu|électroniques seulement|^Non due$/)).toHaveLength(0)
  })

  it('un franchisé doit tout, tous les deux mois, et ses achats à l’étranger lui demandent un numéro de TVA', () => {
    render(<FacturationElectroniqueCard statut="franchise" article={null} periodicite="trimestrielle" surDebits={false} />)
    expect(etats()).toEqual(['Due', 'Due', 'Due', 'Due', 'Due'])
    expect(screen.getByText(/^Ses ventes à des particuliers et à des clients établis hors de France, tous les deux mois\./)).toBeTruthy()
    expect(screen.getByText(/tous les deux mois\. Il lui faut alors un numéro de TVA intracommunautaire\./)).toBeTruthy()
  })

  it('un statut à préciser promet la réception et les achats à l’étranger', () => {
    render(<FacturationElectroniqueCard statut={null} article={null} periodicite="trimestrielle" surDebits={false} />)
    expect(etats()).toEqual(['Due', 'À préciser', 'À préciser', 'Due', 'À préciser'])
    expect(screen.getByText(/quel que soit son statut de TVA ; leur fréquence en dépend/)).toBeTruthy()
  })

  it('un redevable en partie exonéré, sur option pour les débits', () => {
    render(<FacturationElectroniqueCard statut="redevable" article="cgi_261_4_1" periodicite="mensuelle" surDebits />)
    expect(etats()).toEqual(['Due', 'Due en partie', 'Due en partie', 'Due', 'Non due'])
    // Ses ventes et ses achats, par décade.
    expect(screen.getAllByText(/par décade/)).toHaveLength(2)
  })
})
