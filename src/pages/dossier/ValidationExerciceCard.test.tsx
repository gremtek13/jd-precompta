import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ValidationExerciceCard from './ValidationExerciceCard'
import type { EtatDeValidation } from '../../lib/prealablesValidation'
import type { DemandeDeValidation } from '../../lib/validationExercice'
import type { ReportDesSoldes } from '../../lib/reportDesSoldes'
import { exerciceValide } from '../../test/exerciceValide'
import { formatMoney } from '../../lib/format'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'

// LA CARTE SEULE, sur ce que Clôture ne peut pas montrer : son verrou tenu jusqu'à la fin de la relecture, et les
// renvois de ses préalables. Le câblage dans Clôture — ce qui part à la base, l'exercice validé relu — est gardé
// par ClotureTab.test.tsx.
const faux = vi.hoisted(() => ({ appels: [] as string[], refus: null as { message: string } | null }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string) => {
      faux.appels.push(nom)
      return Promise.resolve({ data: { annee: 2025, ecritures: 1, lignes: 2 }, error: faux.refus })
    },
  },
}))

const DEMANDE: DemandeDeValidation = {
  p_lignes: [
    { id: 'e1', journal: 'AC', numero: 1, piece_ref: 'facture.pdf', piece_date: '2025-03-10', compte_lib: 'Achats', comp_aux_num: null, comp_aux_lib: null },
    { id: 'e2', journal: 'AC', numero: 1, piece_ref: 'facture.pdf', piece_date: '2025-03-10', compte_lib: 'Banque', comp_aux_num: null, comp_aux_lib: null },
  ],
  p_a_nouveaux: [],
  p_declaration: null,
}
const VALIDABLE: EtatDeValidation = { prealables: [], numerotation: null, report: null, validable: true, fecSansChampsBnc: false }

describe('ValidationExerciceCard', () => {
  // Relâché avant la relecture, le verrou rendrait le bouton pendant que l'écran relit encore l'exercice : la carte
  // proposerait de valider un exercice qui vient de l'être, et la base refuserait le second clic.
  it('tient son verrou jusqu’à la fin de la relecture', async () => {
    faux.appels = []
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let relacher!: () => void
    const relecture = new Promise<void>((r) => { relacher = r })
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={DEMANDE} reportesEcrits={null} estChef
        onValide={() => relecture} onRefus={async () => {}}
      />,
    )
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(faux.appels).toEqual(['valider_exercice'])
    const pendant = screen.getByRole('button', { name: 'Validation…' }) as HTMLButtonElement
    expect(pendant.disabled).toBe(true)
    await act(async () => { fireEvent.click(pendant) })
    expect(faux.appels).toEqual(['valider_exercice'])
    await act(async () => { relacher() })
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Un refus de la base prouve que les préalables affichés sont périmés : l'écran se relit, et le message reste dit.
  it('relit l’écran après un refus de la base, garde le message et rend le bouton', async () => {
    faux.appels = []
    faux.refus = { message: 'Un mouvement du relevé attend encore son classement.' }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRefus = vi.fn(async (_message: string) => {})
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={DEMANDE} reportesEcrits={null} estChef
        onValide={async () => {}} onRefus={onRefus}
      />,
    )
    const bouton = screen.getByRole('button', { name: 'Valider l’exercice 2025' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.appels).toEqual(['valider_exercice'])
    expect(onRefus).toHaveBeenCalledTimes(1)
    expect(onRefus).toHaveBeenCalledWith('Un mouvement du relevé attend encore son classement.')
    expect(screen.getByText('Un mouvement du relevé attend encore son classement.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
    faux.refus = null
  })

  // Une relecture qui lève après un succès ne laisse jamais croire que la validation a échoué.
  // UNE CONNEXION COUPÉE pendant la validation (relecture adverse du 12/12/2026) : la base a pu valider sans que la réponse
  // revienne. La carte ne dit ni l'anglais du navigateur ni « n'a pas pu être validé », et l'écran se relit — il montrera
  // l'exercice validé s'il l'est.
  it('une réponse perdue : la coupure dite en français, l’issue inconnue, l’écran relu', async () => {
    faux.appels = []
    faux.refus = { message: 'TypeError: Load failed' }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRefus = vi.fn(async (_message: string) => {})
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={DEMANDE} reportesEcrits={null} estChef
        onValide={async () => {}} onRefus={onRefus}
      />,
    )
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(onRefus).toHaveBeenCalledWith(COUPURE_AVANT_LA_REPONSE)
    expect(screen.getByText(COUPURE_AVANT_LA_REPONSE)).toBeTruthy()
    expect(screen.queryByText(/Load failed|n'a pas pu être validé/)).toBeNull()
    faux.refus = null
  })

  it('dit l’exercice validé quand la relecture qui suit sa validation lève', async () => {
    faux.appels = []
    faux.refus = null
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={DEMANDE} reportesEcrits={null} estChef
        onValide={() => Promise.reject(new Error('réseau coupé'))} onRefus={async () => {}}
      />,
    )
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(screen.getByText("L'exercice est validé, mais l'écran n'a pas pu se relire : rechargez la page.")).toBeTruthy()
    expect(screen.queryByText(/n'a pas pu être validé/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Un préalable d'ordre mène à l'exercice qui se valide d'abord ; un préalable qui se lève dans un autre onglet y
  // mène ; un préalable qui se lit ici ne mène nulle part.
  it('mène à l’exercice qu’un préalable réclame, et à l’onglet où lever les autres', () => {
    const onChoisirExercice = vi.fn()
    const onNavigate = vi.fn()
    const etat: EtatDeValidation = {
      validable: false, numerotation: null, report: null, fecSansChampsBnc: false,
      prealables: [
        { id: 'ordre', nb: null, cible: 'cloture', bloquant: true, exercice: 2024, message: "L'exercice 2024 n'est pas validé." },
        { id: 'mouvements-a-traiter', nb: null, cible: 'banque', bloquant: true, message: 'Des mouvements restent à traiter.' },
        { id: 'exercice-en-cours', nb: null, cible: 'cloture', bloquant: true, message: "L'exercice n'est pas terminé." },
      ],
    }
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={etat} demande={null} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
        onNavigate={onNavigate} onChoisirExercice={onChoisirExercice}
      />,
    )
    const boutons = (texte: RegExp) => within(screen.getByText(texte).closest('li') as HTMLElement).queryAllByRole('button').map((b) => b.textContent)
    expect(boutons(/n'est pas validé/)).toEqual(['Exercice 2024'])
    expect(boutons(/restent à traiter/)).toEqual(['Banque'])
    expect(boutons(/n'est pas terminé/)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Exercice 2024' }))
    expect(onChoisirExercice).toHaveBeenCalledWith(2024)
    fireEvent.click(screen.getByRole('button', { name: 'Banque' }))
    expect(onNavigate).toHaveBeenCalledWith('banque')
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // Sur un téléphone, le « : » d'un préalable passait seul en tête de ligne (parcours du cabinet sur le banc, 19/12/2026) :
  // le message et son détail passent par typo(), qui lie la ponctuation au mot qui la précède par une espace insécable.
  it('lie la ponctuation d’un préalable au mot qui la précède', () => {
    const etat: EtatDeValidation = {
      validable: false, numerotation: null, report: null, fecSansChampsBnc: false,
      prealables: [{ id: 'dossier-conserve', nb: null, cible: 'informations', bloquant: true, message: 'Ce dossier est conservé : aucun exercice ne s’y valide plus.', detail: 'Le détail : dans l’onglet Informations.' }],
    }
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={etat} demande={null} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
        onNavigate={() => {}} onChoisirExercice={() => {}}
      />,
    )
    const ligne = screen.getByText(/Ce dossier est conservé/).closest('li') as HTMLElement
    expect(ligne.textContent).toContain('conservé\u00a0: aucun')
    expect(ligne.textContent).toContain('détail\u00a0: dans')
    expect(ligne.textContent).not.toMatch(/ [:;?!]/)
  })

  // Banque et Justificatifs filtrent sur l'exercice de l'en-tête : un préalable dont les éléments sont d'un autre exercice
  // (un mouvement d'avant l'ouverture, une pièce sans date) y règle l'en-tête AVANT d'y mener, sinon l'onglet ne les montre
  // pas (relecture adverse du 12/12/2026).
  it('règle l’exercice de l’en-tête où les éléments d’un préalable se voient, puis mène à l’onglet', () => {
    const appels: string[] = []
    const etat: EtatDeValidation = {
      validable: false, numerotation: null, report: null, fecSansChampsBnc: false,
      prealables: [
        { id: 'mouvements-a-traiter', nb: null, cible: 'banque', bloquant: true, exerciceDeLaCible: 2024, message: 'Des mouvements antérieurs restent à traiter.' },
        { id: 'pieces-sans-date', nb: 1, cible: 'pieces', bloquant: true, exerciceDeLaCible: 'toutes', message: 'pièce sans date.' },
      ],
    }
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={etat} demande={null} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
        onNavigate={(t) => appels.push(`onglet ${t}`)} onChoisirExercice={(a) => appels.push(`exercice ${a}`)}
      />,
    )
    fireEvent.click(within(screen.getByText(/antérieurs restent/).closest('li') as HTMLElement).getByRole('button', { name: 'Banque' }))
    fireEvent.click(within(screen.getByText(/sans date/).closest('li') as HTMLElement).getByRole('button', { name: 'Justificatifs' }))
    expect(appels).toEqual(['exercice 2024', 'onglet banque', 'exercice toutes', 'onglet pieces'])
  })

  // LA CONFIRMATION NOMME CE QUI SE FIGE (relecture adverse du 12/12/2026) : la frontière de la validation fige aussi, par les
  // gardes de leurs tables, les opérations de la caisse, les déclarations de TVA, les encaissements des factures, les écritures
  // libres, les sorties du registre, les véhicules aux frais réels, les saisies de la 2035 et de la 2035-E, les déductions du
  // médecin et les paramètres des cotisations — la confirmation et la carte de l'exercice validé n'en disaient rien.
  const FIGES = [
    /les opérations de la caisse/, /les déclarations de TVA/, /les encaissements des factures/, /les écritures libres/,
    /les sorties du registre/, /les véhicules aux frais réels/, /les saisies de la 2035 et de la 2035-E/, /les déductions du médecin/,
    /les paramètres des cotisations/,
  ]
  it('nomme dans la confirmation tout ce que la validation fige', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={DEMANDE} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    for (const fige of FIGES) expect(confirmer.mock.calls[0][0]).toMatch(fige)
    confirmer.mockRestore()
  })

  // Un exercice validable sans écriture (tous ses mouvements ignorés) : la confirmation ne compte pas « Ses 0 écriture ».
  it('la confirmation d’un exercice sans écriture ne dit pas « Ses 0 écriture »', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={VALIDABLE} demande={{ p_lignes: [], p_a_nouveaux: [], p_declaration: null }}
        reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const texte = confirmer.mock.calls[0][0] as string
    expect(texte).toContain('\n\n1. L\'exercice ne porte aucune écriture : la validation le fige tel qu\'il est, et aucune écriture ne pourra plus être passée jusqu\'au 31/12/2025.\n')
    expect(texte).toContain('\n\n2. Ce qu\'il porte est figé avec lui : les pièces, les mouvements bancaires,')
    expect(texte).not.toMatch(/0 écriture|intangible|les a produites|qu'elles comptabilisent/)
    confirmer.mockRestore()
  })

  it('le redit sur la carte d’un exercice validé', () => {
    const { container } = render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={exerciceValide(2025)} etat={null} demande={null} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    for (const fige of FIGES) expect(container.textContent).toMatch(fige)
  })
})

// LE REPORT DES SOLDES (ligne 34) : la validation écrit l'ouverture de l'exercice suivant dans le même clic. La carte la
// montre avant — c'est ce qui se figera —, la confirmation la nomme, et un exercice validé dit celle qu'il a écrite. Le
// calcul est dans lib/reportDesSoldes.ts ; ce qui se joue ici est ce que la carte en dit.
describe('ValidationExerciceCard — l’ouverture de l’exercice suivant', () => {
  function report(o: Partial<ReportDesSoldes> = {}): ReportDesSoldes {
    return {
      exercice: 2025, date: '2026-01-01', source: 'Exercice 2025 validé', individuel: true, resultat: 2760,
      soldes: [
        { compte: '101000', libelle: 'Capital individuel', sens: 'credit', montant: 3360 },
        { compte: '218300', libelle: 'Matériel de bureau et informatique', sens: 'debit', montant: 1200 },
        { compte: '281830', libelle: 'Amortissements du matériel de bureau', sens: 'credit', montant: 640 },
        { compte: '512000', libelle: 'Banque', sens: 'debit', montant: 2800 },
      ],
      horsClasses: [], ecartCentimes: 0, totalDebit: 4000, totalCredit: 4000, ...o,
    }
  }
  function monter(r: ReportDesSoldes | null, validable = true) {
    const etat: EtatDeValidation = { prealables: [], numerotation: null, report: r, validable, fecSansChampsBnc: false }
    return render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={etat} demande={validable ? DEMANDE : null} reportesEcrits={null} estChef
        onValide={async () => {}} onRefus={async () => {}}
      />,
    )
  }

  it('montre ce que la validation écrira, et ce que deviennent le compte de l’exploitant et le résultat', () => {
    monter(report())

    expect(screen.getByText('L’ouverture de l’exercice 2026')).toBeTruthy()
    // La bibliothèque compare au texte normalisé (blancs réduits à une espace) : l'attendu l'est aussi.
    expect(screen.getByText((
      `La validation l’écrit dans le même geste : 4 soldes reportés au 01/01/2026, ${formatMoney(4000)} au débit comme au crédit. `
        + `Entreprise individuelle : le compte de l’exploitant (108) et le bénéfice de l’exercice (${formatMoney(2760)}) passent au `
        + 'capital individuel (101000), comme le prévoit le plan comptable (art. 1211-10) : l’exercice 2026 repart d’un compte '
        + 'de l’exploitant vide.').replace(/\s+/g, ' '),
    )).toBeTruthy()
    const lignes = [...document.querySelectorAll('.apercu-report tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent))
    expect(lignes).toEqual([
      ['101000', 'Capital individuel', '—', formatMoney(3360)],
      ['218300', 'Matériel de bureau et informatique', formatMoney(1200), '—'],
      ['281830', 'Amortissements du matériel de bureau', '—', formatMoney(640)],
      ['512000', 'Banque', formatMoney(2800), '—'],
    ])
  })

  it('dit la perte d’une entreprise individuelle, au capital individuel aussi', () => {
    monter(report({ resultat: -500 }))
    expect(screen.getByText(/le compte de l’exploitant \(108\) et la perte de l’exercice \(500,00\s€\) passent au capital individuel/)).toBeTruthy()
  })

  it('n’invente pas de résultat quand il est nul', () => {
    monter(report({ resultat: 0 }))
    expect(screen.getByText(/Entreprise individuelle : le compte de l’exploitant \(108\) passe au capital individuel/)).toBeTruthy()
    expect(screen.queryAllByText(/bénéfice|perte/)).toHaveLength(0)
  })

  it('laisse le résultat d’une société en attente d’affectation, en 120000 ou en 129000', () => {
    const { unmount } = monter(report({ individuel: false, resultat: 2760 }))
    expect(screen.getByText(/Le bénéfice de l’exercice \(2\s760,00\s€\) est reporté en 120000, en attente d’affectation : l’affecter reste un geste du cabinet\./)).toBeTruthy()
    expect(screen.queryAllByText(/capital individuel \(101000\), comme/)).toHaveLength(0)
    unmount()
    monter(report({ individuel: false, resultat: -800 }))
    expect(screen.getByText(/La perte de l’exercice \(800,00\s€\) est reportée en 129000/)).toBeTruthy()
  })

  it('dit qu’un exercice dont tous les comptes sont soldés n’écrira pas d’ouverture', () => {
    monter(report({ soldes: [], resultat: 0, totalDebit: 0, totalCredit: 0 }))
    expect(screen.getByText('Tous les comptes de bilan sont soldés au 31/12/2025 : l’exercice 2026 s’ouvrira sans soldes reportés.')).toBeTruthy()
    expect(screen.queryAllByText('Voir les soldes reportés')).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE : tant qu'un préalable bloque, rien ne s'écrira — l'aperçu d'une ouverture qui ne viendra pas ferait
  // croire le contraire.
  it('ne montre rien tant qu’un préalable empêche de valider', () => {
    monter(report(), false)
    expect(screen.queryAllByText('L’ouverture de l’exercice 2026')).toHaveLength(0)
  })

  it('nomme l’ouverture dans la confirmation', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter(report())
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(confirmer.mock.calls[0][0]).toContain(
      "3. L'ouverture de l'exercice 2026 s'écrit dans le même geste, et ne se modifiera pas : 4 soldes reportés au 01/01/2026, "
        + "le compte de l'exploitant et le résultat passant au capital individuel (101000).",
    )
    confirmer.mockRestore()
  })

  it('nomme dans la confirmation le résultat d’une société, et l’ouverture vide', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { unmount } = monter(report({ individuel: false, resultat: -800 }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(confirmer.mock.calls[0][0]).toContain("au 01/01/2026, le résultat en attente d'affectation en 129000.")
    unmount()
    monter(report({ soldes: [], resultat: 0, totalDebit: 0, totalCredit: 0 }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(confirmer.mock.calls[1][0]).toContain("3. Tous les comptes de bilan étant soldés, l'exercice 2026 s'ouvrira sans soldes reportés.")
    confirmer.mockRestore()
  })

  // MVPD7-Q3 : un BNC en trésorerie, le drapeau des quatre champs baissé — l'exercice se fige sans eux, et son FEC garde dix-huit
  // colonnes. La carte le dit avant le clic, la confirmation le redit en dernier point ; un autre dossier n'en dit rien.
  it('dit, avant le clic et dans la confirmation, l’exercice figé sans les quatre champs d’un BNC', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const PHRASE = "L'exercice 2025 se fige sans les quatre champs du FEC d'un BNC en trésorerie — la date et le mode de règlement, la "
      + "nature de l'opération, l'identification du client (LPF, art. A47 A-1, VIII, 7°) — : aucune validation ne pourra plus les lui "
      + 'donner, et son FEC restera à dix-huit colonnes.'
    const { unmount } = render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={{ ...VALIDABLE, report: report(), fecSansChampsBnc: true }} demande={DEMANDE}
        reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    expect(screen.getByText(PHRASE)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(confirmer.mock.calls[0][0]).toContain(`\n\n4. ${PHRASE}\n\n`)
    unmount()
    // Un dossier en engagement, ou le drapeau levé : rien.
    monter(report())
    expect(screen.queryAllByText(/dix-huit colonnes/)).toHaveLength(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(confirmer.mock.calls[1][0]).not.toContain('dix-huit colonnes')
    confirmer.mockRestore()
  })

  // Tant qu'un préalable bloque, la carte ne le dit pas : rien ne se figera.
  it('ne dit pas le FEC sans les quatre champs tant qu’un préalable empêche de valider', () => {
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={null} etat={{ ...VALIDABLE, validable: false, fecSansChampsBnc: true }} demande={null}
        reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    expect(screen.queryAllByText(/dix-huit colonnes/)).toHaveLength(0)
  })

  it('dit, sur un exercice validé, l’ouverture que sa validation a écrite', () => {
    const { unmount } = render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={exerciceValide(2025)} etat={null} demande={null} reportesEcrits={4} estChef
        onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    expect(screen.getByText('Sa validation a écrit l’ouverture de l’exercice 2026 : 4 soldes reportés au 01/01/2026, qui ouvrent son FEC (journal AN) et sa balance.')).toBeTruthy()
    unmount()
    const { unmount: demonter } = render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={exerciceValide(2025)} etat={null} demande={null} reportesEcrits={0} estChef
        onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    expect(screen.getByText('Tous ses comptes de bilan étaient soldés au 31/12/2025 : l’exercice 2026 s’ouvre sans soldes reportés.')).toBeTruthy()
    demonter()
    // Lus en partie, les soldes reportés ne se comptent pas : la carte se tait plutôt que de dire un compte faux.
    render(
      <ValidationExerciceCard plan={PLAN_PAR_DEFAUT}
        dossierId="d1" annee={2025} valide={exerciceValide(2025)} etat={null} demande={null} reportesEcrits={null} estChef
        onValide={async () => {}} onRefus={async () => {}}
      />,
    )
    expect(screen.getByText(/Validé le/)).toBeTruthy()
    expect(screen.queryAllByText(/soldes reportés|ouverture de l’exercice 2026/)).toHaveLength(0)
  })
})
