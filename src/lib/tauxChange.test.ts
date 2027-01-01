import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Le client Supabase est simulé : ce module lit le cache des taux et appelle une Edge Function. La
// règle de CALCUL, elle, vit dans lib/devises.ts et se teste sans rien simuler — ici on vérifie
// l'aiguillage : cache d'abord, BCE ensuite, et ce qu'on écrit sur la pièce dans chaque cas.
const etat = {
  cache: [] as { date: string; taux: number }[],
  cacheErreur: null as { message: string } | null,
  reponseFonction: null as Record<string, unknown> | null,
  erreurFonction: null as { message: string } | null,
}
const appels = { cache: 0, fonction: 0 }
// La date réellement demandée à la BCE. Sans elle, le faux client répond la même chose quelle que
// soit la date, et le repli « aujourd'hui » de montantsPourPiece n'est vérifiable par rien.
const datesDemandees: string[] = []

vi.mock('./supabase', () => ({
  supabase: {
    from: () => {
      const chaine = {
        select: () => chaine,
        eq: () => chaine,
        gte: () => chaine,
        lte: () => {
          appels.cache++
          return Promise.resolve({ data: etat.cache, error: etat.cacheErreur })
        },
      }
      return chaine
    },
    functions: {
      invoke: (_nom: string, options?: { body?: { date?: string } }) => {
        appels.fonction++
        if (options?.body?.date) datesDemandees.push(options.body.date)
        return Promise.resolve({ data: etat.reponseFonction, error: etat.erreurFonction })
      },
    },
  },
}))

const { montantsPourPiece, tauxBce } = await import('./tauxChange')

// Facture OpenAI de juillet 2025, telle qu'elle arrive : montants en dollars, texte lu du document.
const TEXTE_USD = 'Invoice OpenAI, LLC $24.00 USD due July 9, 2025 Total excluding tax $20.00 $4.00 Total $24.00'
const MONTANTS_USD = { montant_ht: 20, montant_tva: 4, montant_ttc: 24, texte_ocr: TEXTE_USD }

beforeEach(() => {
  etat.cache = []
  etat.cacheErreur = null
  etat.reponseFonction = { taux: 1.1698, date_du_taux: '2025-07-09' }
  etat.erreurFonction = null
  appels.cache = 0
  appels.fonction = 0
  datesDemandees.length = 0
})

describe('tauxBce', () => {
  it('sert le cache sans appeler la BCE', async () => {
    // Un taux déjà publié ne change jamais : le redemander à chaque pièce d'un lot de factures du
    // même mois serait autant d'appels réseau pour la même réponse.
    etat.cache = [{ date: '2025-07-09', taux: 1.1698 }]
    expect(await tauxBce('USD', '2025-07-09')).toEqual({ taux: 1.1698, date: '2025-07-09' })
    expect(appels.fonction).toBe(0)
  })

  it('appelle la BCE quand le cache ne couvre pas la date', async () => {
    expect(await tauxBce('USD', '2025-07-09')).toEqual({ taux: 1.1698, date: '2025-07-09' })
    expect(appels.fonction).toBe(1)
  })

  // petites-fonctions#1 (01/01/2027). La fonction enregistre toute la fenêtre de dix jours qu'elle lit : une pièce datée quelques jours
  // plus tard trouvait en cache la dernière cotation de l'appel d'avant, et la BCE n'était plus redemandée — la pièce du lundi
  // 08/03/2027 convertie au cours du lundi 01/03, et « Reconvertir » rendait le même. L'absence d'un jour en cache ne prouve pas
  // qu'il n'a pas été coté.
  it('appelle la BCE quand le cache ne porte qu’une cotation antérieure à une date ouvrée', async () => {
    etat.cache = [{ date: '2027-02-26', taux: 1.08 }, { date: '2027-03-01', taux: 1.0812 }]
    etat.reponseFonction = { taux: 1.0907, date_du_taux: '2027-03-08' }
    expect(await tauxBce('USD', '2027-03-08')).toEqual({ taux: 1.0907, date: '2027-03-08' })
    expect(appels.fonction).toBe(1)
    expect(datesDemandees).toEqual(['2027-03-08'])
  })

  it('appelle la BCE pour la veille quand le cours du jour n’était pas encore publié au premier dépôt', async () => {
    // La pièce du matin a mis en cache la cotation de la veille : celle de l'après-midi, même datée, la redemande.
    etat.cache = [{ date: '2027-03-09', taux: 1.09 }]
    etat.reponseFonction = { taux: 1.0931, date_du_taux: '2027-03-10' }
    expect(await tauxBce('USD', '2027-03-10')).toEqual({ taux: 1.0931, date: '2027-03-10' })
    expect(appels.fonction).toBe(1)
  })

  it('sert sans appel la cotation d’un vendredi pour le samedi ou le dimanche qui le suivent', async () => {
    // La BCE ne cote pas le week-end : aucune cotation ne peut manquer entre le vendredi et le dimanche.
    etat.cache = [{ date: '2027-03-05', taux: 1.0855 }]
    expect(await tauxBce('USD', '2027-03-06')).toEqual({ taux: 1.0855, date: '2027-03-05' })
    expect(await tauxBce('USD', '2027-03-07')).toEqual({ taux: 1.0855, date: '2027-03-05' })
    expect(appels.fonction).toBe(0)
    // Un jeudi pour le samedi (le vendredi férié, ou pas encore en cache) ne suffit pas, ni le vendredi pour le lundi.
    etat.cache = [{ date: '2027-03-04', taux: 1.0801 }]
    etat.reponseFonction = { taux: 1.0855, date_du_taux: '2027-03-05' }
    expect(await tauxBce('USD', '2027-03-06')).toEqual({ taux: 1.0855, date: '2027-03-05' })
    etat.cache = [{ date: '2027-03-05', taux: 1.0855 }]
    etat.reponseFonction = { taux: 1.0907, date_du_taux: '2027-03-08' }
    expect(await tauxBce('USD', '2027-03-08')).toEqual({ taux: 1.0907, date: '2027-03-08' })
    expect(appels.fonction).toBe(2)
  })

  it('une BCE injoignable, un cache qui ne porte qu’une cotation antérieure : aucun taux, jamais le cours périmé', async () => {
    etat.cache = [{ date: '2027-03-01', taux: 1.0812 }]
    etat.reponseFonction = null
    etat.erreurFonction = { message: 'indisponible' }
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await tauxBce('USD', '2027-03-08')).toBeNull()
    erreur.mockRestore()
  })

  it('ne cherche aucun taux pour l’euro', async () => {
    expect(await tauxBce('EUR', '2025-07-09')).toBeNull()
    expect(appels.cache + appels.fonction).toBe(0)
  })

  it('lève quand le cache est illisible, au lieu de le prendre pour vide', async () => {
    // Un cache vide déclenche un appel à la BCE ; un cache illisible est une panne. Confondre les
    // deux ferait interroger la BCE à chaque pièce, en silence.
    etat.cacheErreur = { message: 'permission denied' }
    await expect(tauxBce('USD', '2025-07-09')).rejects.toThrow('Taux de change illisibles')
  })

  it('rend null quand la BCE ne répond pas, sans lever', async () => {
    // L'appelant doit pouvoir enregistrer la pièce sans conversion : une pièce non convertie se
    // corrige, une pièce refusée est perdue.
    etat.erreurFonction = { message: 'timeout' }
    etat.reponseFonction = null
    expect(await tauxBce('USD', '2025-07-09')).toBeNull()
  })
})

describe('montantsPourPiece', () => {
  it('convertit une facture en dollars et garde de quoi la justifier', async () => {
    expect(await montantsPourPiece(MONTANTS_USD, '2025-07-09')).toEqual({
      montant_ht: 17.10, montant_tva: 3.42, montant_ttc: 20.52,
      devise: 'USD', montant_devise: 24, taux_change: 1.1698, conversion_source: 'bce',
    })
  })

  it('laisse une facture en euros exactement telle quelle', async () => {
    expect(await montantsPourPiece(
      { montant_ht: 21.08, montant_tva: 4.22, montant_ttc: 25.30, texte_ocr: 'NET A PAYER TTC 25,30 €' },
      '2025-10-01',
    )).toEqual({
      montant_ht: 21.08, montant_tva: 4.22, montant_ttc: 25.30,
      devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null,
    })
    expect(appels.cache + appels.fonction).toBe(0)
  })

  it('n’écrit AUCUN montant en euros quand le taux est introuvable', async () => {
    // Le point qui compte : écrire 24,00 sans taux ferait passer 24 dollars pour 24 euros, et
    // personne ne verrait l'écart de 15 %. Nuls, les montants rendent la pièce visiblement
    // incomplète — invalidable, et signalée par piecesDeviseNonConvertie.
    etat.erreurFonction = { message: 'BCE injoignable' }
    etat.reponseFonction = null
    expect(await montantsPourPiece(MONTANTS_USD, '2025-07-09')).toEqual({
      montant_ht: null, montant_tva: null, montant_ttc: null,
      devise: 'USD', montant_devise: 24, taux_change: null, conversion_source: null,
    })
  })

  it('une devise ÉCRITE par une facture électronique l’emporte sur le texte', async () => {
    // Une facture structurée nomme sa devise (BT-5) : le texte n'est alors qu'un indice, et il peut mentir — le résumé
    // d'une facture en dollars peut citer des euros, et l'inverse.
    expect(await montantsPourPiece({ montant_ht: 20, montant_tva: 4, montant_ttc: 24, devise: 'USD', texte_ocr: 'Total 24,00 €' }, '2025-07-09'))
      .toMatchObject({ devise: 'USD', montant_devise: 24, taux_change: 1.1698, conversion_source: 'bce' })
    expect(await montantsPourPiece({ montant_ttc: 24, devise: 'EUR', texte_ocr: TEXTE_USD }, '2025-07-09'))
      .toEqual({ montant_ht: null, montant_tva: null, montant_ttc: 24, devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null })
    expect(appels.fonction).toBe(1)
  })

  it('traite un texte absent comme une pièce en euros', async () => {
    // Une extraction ratée, ou une pièce saisie à la main : l'euro est le cas de l'écrasante
    // majorité, et supposer autre chose convertirait des montants déjà bons.
    expect(await montantsPourPiece({ montant_ttc: 120 }, '2026-03-10')).toEqual({
      montant_ht: null, montant_tva: null, montant_ttc: 120,
      devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null,
    })
  })
})

// LE REPLI « AUJOURD'HUI » N'ÉTAIT EXERCÉ PAR AUCUN TEST, et c'est là que vivait le défaut du
// 21/09/2026 : `new Date().toISOString().slice(0, 10)`, donc la date UTC. Les quatre cas ci-dessus
// passent tous une date explicite — l'angle mort que CLAUDE.md nomme sous « un paramètre par défaut
// est un angle mort des tests », ici sous la forme d'une valeur implicite plutôt que d'un défaut de
// signature.
//
// CE QU'IL EN COÛTE : une pièce en devise dont l'OCR n'a pas lu la date est convertie au taux de la
// VEILLE. À Paris, entre minuit et 2 h du matin ; à l'est de Greenwich, pendant toute la matinée.
// Le montant en euros part alors en comptabilité sans que rien ne le distingue d'une conversion
// juste — le taux enregistré est un vrai taux BCE, simplement pas celui du bon jour.
describe('la date de repli est le jour de Paris, jamais celui d’UTC ni de l’appareil', () => {
  const TZ_ORIGINE = process.env.TZ
  afterEach(() => { vi.useRealTimers(); process.env.TZ = TZ_ORIGINE })

  // LE TEST CHOISIT SES FUSEAUX AU LIEU DE SUBIR CELUI DU RUNNER, et c'est ce qui décide de ce
  // qu'il garde. Sous TZ=UTC — le fuseau du runner GitHub — les deux implémentations sont
  // INDISCERNABLES : un test qui se contente du fuseau ambiant est donc vert avec le défaut entier,
  // et la garantie repose alors sur quelqu'un pensant à lancer `npm run test:fuseaux`. Node relit
  // `process.env.TZ` à chaque opération de date, donc le fuseau se choisit ici même et la garantie
  // tient dans n'importe quel runner.
  const FUSEAUX = ['Europe/Paris', 'UTC', 'America/Martinique', 'Pacific/Auckland']

  // Vingt-quatre instants d'une même journée. Un seul ne suffirait pas : quel que soit l'instant
  // choisi, il existe un fuseau où la date UTC et la date locale coïncident encore (à Paris l'écart
  // ne dure que de minuit à 2 h). Balayer les vingt-quatre heures garantit qu'au moins un instant
  // les sépare dans TOUT fuseau dont le décalage n'est pas nul.
  const INSTANTS = Array.from({ length: 24 }, (_, h) => `2026-09-21T${String(h).padStart(2, '0')}:30:00Z`)

  function dateCivileLocale(): string {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  // LE JOUR DE PARIS (12/12/2026), calculé ici par un autre chemin que `dateAParis` : le test doit distinguer les
  // implémentations, pas répéter celle qu'il vérifie. Le jour de la BCE est celui de Paris ; celui de l'appareil ferait
  // demander, à Auckland le matin, le taux d'un jour que la BCE n'a pas encore publié.
  function jourDeParis(): string {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  }

  it('demande le taux du jour de Paris pour une pièce sans date lue, quel que soit le fuseau', async () => {
    vi.useFakeTimers()
    for (const tz of FUSEAUX) {
      process.env.TZ = tz
      for (const instant of INSTANTS) {
        vi.setSystemTime(new Date(instant))
        datesDemandees.length = 0
        await montantsPourPiece(MONTANTS_USD, null)
        expect(datesDemandees, `${tz}, instant ${instant}`).toEqual([jourDeParis()])
      }
    }
  })

  it('sépare bien le jour de Paris de l’UTC et de l’appareil, quel que soit le fuseau du runner', () => {
    // La borne qui empêche le test précédent d'être vert pour une raison fausse : si le jour de Paris coïncidait
    // partout avec la date UTC ou avec celle de l'appareil, le balayage ne démontrerait rien. Sous Europe/Paris,
    // l'appareil et Paris coïncident — c'est pourquoi il ne peut pas être le seul fuseau exercé.
    vi.useFakeTimers()
    const horsUtc = new Map<string, number>()
    const horsAppareil = new Map<string, number>()
    for (const tz of FUSEAUX) {
      process.env.TZ = tz
      const compte = (ecart: (instant: string) => boolean) => INSTANTS.filter((instant) => {
        vi.setSystemTime(new Date(instant))
        return ecart(instant)
      }).length
      horsUtc.set(tz, compte((instant) => jourDeParis() !== instant.slice(0, 10)))
      horsAppareil.set(tz, compte(() => jourDeParis() !== dateCivileLocale()))
    }
    const ailleurs = FUSEAUX.filter((f) => f !== 'Europe/Paris')
    expect(ailleurs.length, 'FUSEAUX doit exercer au moins un fuseau hors de Paris').toBeGreaterThan(0)
    expect(horsAppareil.get('Europe/Paris'), 'Paris doit rester exercé, pour la borne à zéro').toBe(0)
    for (const tz of FUSEAUX) expect(horsUtc.get(tz), tz).toBeGreaterThan(0)
    for (const tz of ailleurs) expect(horsAppareil.get(tz), tz).toBeGreaterThan(0)
  })

  it('garde la date lue sur le document quand il y en a une', async () => {
    // Garde SYMÉTRIQUE : sans lui, « demande toujours la date du jour » satisferait le premier test
    // tout en jetant la date de la pièce — une facture de juillet convertie au taux d'aujourd'hui.
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-21T22:30:00Z'))
    await montantsPourPiece(MONTANTS_USD, '2025-07-09')
    expect(datesDemandees).toEqual(['2025-07-09'])
  })
})
