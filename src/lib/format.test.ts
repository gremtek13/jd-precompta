import { afterEach, describe, expect, it, vi } from 'vitest'
import { ajouterJours, ajouterMois, anneeDe, anneeEtMoisEcoules, anneeLocaleDe, aujourdHuiAParis, cleFournisseur, dateAParis, dateRelative, comptesParMois, dateLocaleDe, dernierJourDuMois, formatDate, formatMoney, formaterPrixUnitaire, formaterQuantite, jourDe, jourEnLettresAParis, motsDIdentite, moisDe, nomDeFichierLisible, nomUnique, premierJourDuMoisCourant } from './format'

// Ces primitives existent pour une raison précise : trois calculs de dates de l'application
// passaient par `new Date(...)` puis `toISOString()`, ce qui rendait la veille du bon jour dès que
// le fuseau local est à l'est de Greenwich (minuit à Paris = 22 h UTC la veille en été). Les cas
// ci-dessous sont ceux qui échouaient réellement avant le correctif — d'où leur précision.
describe('ajouterMois', () => {
  it("ramène un quantième absent au dernier jour du mois d'arrivée", () => {
    // Convention des échéanciers de prêt. `setMonth()` rendait le 3 mars.
    expect(ajouterMois('2026-01-31', 1)).toBe('2026-02-28')
    expect(ajouterMois('2026-03-31', 1)).toBe('2026-04-30')
  })

  it('tient compte des années bissextiles', () => {
    expect(ajouterMois('2024-01-31', 1)).toBe('2024-02-29')
  })

  it("garde le même quantième à travers le passage à l'heure d'été", () => {
    // Paris passe de UTC+1 à UTC+2 fin mars : l'ancien calcul rendait le 14 juillet.
    expect(ajouterMois('2026-01-15', 6)).toBe('2026-07-15')
  })

  it('franchit les fins d’année dans les deux sens', () => {
    expect(ajouterMois('2026-11-15', 3)).toBe('2027-02-15')
    expect(ajouterMois('2026-01-15', -1)).toBe('2025-12-15')
    expect(ajouterMois('2026-02-10', -6)).toBe('2025-08-10')
  })

  it('accepte un décalage nul et un recul de douze mois', () => {
    expect(ajouterMois('2026-07-04', 0)).toBe('2026-07-04')
    expect(ajouterMois('2026-05-31', -12)).toBe('2025-05-31')
  })

  it('ignore une éventuelle partie horaire', () => {
    expect(ajouterMois('2026-01-15T23:30:00Z', 1)).toBe('2026-02-15')
  })
})

describe('anneeDe, moisDe, jourDe', () => {
  it('lit le 1er janvier dans la bonne année', () => {
    // Le cas qui décide : `new Date('2026-01-01').getFullYear()` rend 2025 à New York, parce que
    // minuit UTC y est encore le 31 décembre. C'est l'année qui choisit la suite de numérotation
    // d'une facture — une suite annuelle légalement sans trou.
    expect(anneeDe('2026-01-01')).toBe(2026)
    expect(anneeDe('2026-12-31')).toBe(2026)
  })

  it('lit le mois en 1-12 et le jour sans décalage', () => {
    expect(moisDe('2026-01-01')).toBe(1)
    expect(moisDe('2026-12-31')).toBe(12)
    expect(jourDe('2026-03-10')).toBe(10)
    expect(jourDe('2026-03-01')).toBe(1)
  })

  it('accepte aussi un horodatage complet', () => {
    expect(anneeDe('2026-07-04T22:30:00Z')).toBe(2026)
    expect(moisDe('2026-07-04T22:30:00Z')).toBe(7)
    expect(jourDe('2026-07-04T22:30:00Z')).toBe(4)
  })
})

describe('anneeLocaleDe', () => {
  it('classe un horodatage dans l’année que voit l’utilisateur', () => {
    // La propriété, énoncée sans dépendre du fuseau du runner : un dépôt que l'utilisateur vit
    // comme le 1er janvier à 00 h 30 doit compter dans la nouvelle année, quel que soit le libellé
    // UTC de l'horodatage. À Paris ce moment s'écrit 2025-12-31T23:30:00Z — lire son libellé le
    // rangerait en 2025, alors que l'utilisateur vient de le déposer en 2026.
    const reveillonLocal = new Date(2026, 0, 1, 0, 30)
    const horodatage = reveillonLocal.toISOString()

    expect(anneeLocaleDe(horodatage)).toBe(2026)

    // Et là où le fuseau est à l'est de Greenwich, le libellé diverge bien — c'est toute la raison
    // d'être des deux fonctions. Ailleurs, les deux coïncident et il n'y a rien à démontrer.
    if (horodatage.startsWith('2025')) {
      expect(anneeDe(horodatage)).toBe(2025)
    }
  })

  it('coïncide avec le libellé en dehors de la bascule', () => {
    expect(anneeLocaleDe('2026-06-15T10:00:00Z')).toBe(2026)
    expect(anneeLocaleDe('2026-01-02T12:00:00Z')).toBe(2026)
  })
})

describe('dateLocaleDe', () => {
  it('rend la date civile que vit l’utilisateur', () => {
    // Sert de date de repli à une écriture ou à une date d'acquisition d'immobilisation quand la
    // pièce ne porte pas de date : prendre le libellé UTC daterait de la veille tout ce qui est
    // déposé entre minuit et 1 ou 2 h du matin, et rangerait un dépôt du Nouvel An dans
    // l'exercice précédent.
    const minuitPasse = new Date(2026, 0, 1, 0, 30)
    expect(dateLocaleDe(minuitPasse.toISOString())).toBe('2026-01-01')

    const unJourQuelconque = new Date(2026, 6, 4, 15, 0)
    expect(dateLocaleDe(unJourQuelconque.toISOString())).toBe('2026-07-04')
  })

  it('produit toujours une date SQL bien formée', () => {
    expect(dateLocaleDe(new Date(2026, 8, 5, 9, 0).toISOString())).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

// UNE DATE CIVILE N'A PAS DE FUSEAU, ET `formatDate` LUI EN DONNAIT UN.
//
// La fonction qui affiche chaque date de l'application — cinquante appels, dont quarante-cinq sur
// une colonne `date` de Postgres — passait par `new Date(value).toLocaleDateString('fr-FR')`. Or
// `new Date('2026-01-01')` est minuit UTC : replacée dans le fuseau de qui regarde, elle recule
// d'un jour dès que le décalage est négatif.
//
// CE N'EST PAS UNE HYPOTHÈSE LOINTAINE. La Guadeloupe, la Martinique, la Guyane,
// Saint-Pierre-et-Miquelon et la Polynésie sont la France, et une profession de santé y est
// exactement la clientèle de cette application. Le 1er janvier s'y affichait au 31 décembre —
// l'EXERCICE PRÉCÉDENT — pendant que tous les totaux comptaient la pièce dans le bon.
//
// CES TESTS CHOISISSENT LEUR FUSEAU au lieu d'attendre celui du runner. `npm test` tourne sous
// Europe/Paris, où le défaut est rigoureusement invisible : un test écrit « normalement » serait
// resté vert avec le défaut entier, et la garantie aurait reposé sur quelqu'un pensant à lancer
// `npm run test:fuseaux`. Node relit `process.env.TZ` à chaque opération de date, donc le test
// porte sa garantie lui-même, dans n'importe quel runner.
describe('formatDate — une date civile n’a pas de fuseau', () => {
  const TZ_ORIGINE = process.env.TZ
  const sousFuseau = (tz: string, f: () => void) => {
    process.env.TZ = tz
    try { f() } finally { process.env.TZ = TZ_ORIGINE }
  }

  // LA BORNE DU HARNAIS, avant toute autre assertion : si changer `process.env.TZ` ne prenait pas,
  // tous les cas ci-dessous passeraient sans rien démontrer — la panne qui ressemble exactement au
  // succès, et que `fuseau.test.ts` existe déjà pour empêcher ailleurs.
  it('le harnais change bien de fuseau', () => {
    sousFuseau('America/Martinique', () => {
      expect(new Date('2026-01-01').toLocaleDateString('fr-FR')).toBe('31/12/2025')
    })
    sousFuseau('Europe/Paris', () => {
      expect(new Date('2026-01-01').toLocaleDateString('fr-FR')).toBe('01/01/2026')
    })
  })

  // Les cinq fuseaux français à l'ouest de Greenwich, plus deux à l'est en garde symétrique : sans
  // eux, « la date ne bouge pas » serait satisfait par une fonction qui rend n'importe quoi de
  // constant.
  const FUSEAUX_FRANCE = [
    'Europe/Paris', 'Indian/Reunion', 'Pacific/Noumea',
    'America/Guadeloupe', 'America/Martinique', 'America/Cayenne', 'America/Miquelon', 'Pacific/Tahiti',
  ]

  it('rend le même jour dans tous les fuseaux de la France', () => {
    // La liste est gardée avant d'être parcourue : réduite aux fuseaux de l'EST, elle ne
    // démontrerait plus rien tout en restant verte. Vérifié par mutation — sans cette ligne, elle
    // SURVIVAIT, la garantie retombant sur le seul cas Martinique écrit en dur plus bas.
    // Le critère EST la condition du défaut : minuit UTC — ce que vaut `new Date('2026-09-21')` —
    // y tombe-t-il la VEILLE ? Cinq des fuseaux listés doivent répondre oui.
    const ouGoutteLeDefaut = FUSEAUX_FRANCE.filter((tz) =>
      new Date('2026-09-21T00:00:00Z').toLocaleDateString('fr-CA', { timeZone: tz }) !== '2026-09-21')
    expect(ouGoutteLeDefaut.length, 'FUSEAUX_FRANCE doit exercer les DOM-TOM de l’ouest')
      .toBeGreaterThanOrEqual(5)

    for (const tz of FUSEAUX_FRANCE) {
      sousFuseau(tz, () => {
        expect(formatDate('2026-09-21'), tz).toBe('21/09/2026')
        expect(formatDate('2026-02-29' /* 2026 n'est pas bissextile : le libellé se lit tel quel */), tz)
          .toBe('29/02/2026')
      })
    }
  })

  // LE CAS QUI COÛTE : le 1er janvier franchit la frontière d'exercice. Une pièce datée de ce
  // jour-là s'affichait au 31 décembre de l'année précédente, donc dans un exercice où Clôture,
  // la 2035 et le FEC ne la comptent pas — et rien ne le disait.
  it('garde le 1er janvier dans son exercice, même aux Antilles', () => {
    sousFuseau('America/Martinique', () => {
      expect(formatDate('2026-01-01')).toBe('01/01/2026')
      expect(formatDate('2025-12-31')).toBe('31/12/2025')
    })
  })

  // GARDE SYMÉTRIQUE, et c'est elle qui empêche la correction facile — ignorer les fuseaux
  // partout. Un `created_at` est un INSTANT : son jour dépend LÉGITIMEMENT de qui le regarde, et
  // c'est la distinction qu'`anneeDe` / `anneeLocaleDe` portent déjà. Sans ce cas, « une date ne
  // bouge pas » serait satisfait par une fonction qui lirait le libellé UTC d'un horodatage.
  it('fait bien suivre le fuseau à un horodatage', () => {
    // Un dépôt vécu comme le 1er janvier à 00 h 30 à Fort-de-France s'écrit 04 h 30 UTC : son
    // libellé et sa lecture locale coïncident. À l'inverse, un dépôt du 31 décembre à 22 h là-bas
    // s'écrit déjà le 1er janvier en UTC — et c'est le 31 qu'il faut afficher.
    sousFuseau('America/Martinique', () => {
      expect(formatDate('2026-01-01T02:00:00Z')).toBe('31/12/2025')
      expect(formatDate('2026-01-01T16:00:00Z')).toBe('01/01/2026')
    })
    sousFuseau('Europe/Paris', () => {
      expect(formatDate('2025-12-31T23:30:00Z')).toBe('01/01/2026')
    })
  })

  it('rend une valeur illisible telle quelle, plutôt qu’une date plausible', () => {
    // `+012345-01` a réellement été écrit dans `pieces.date_piece` par une extraction qui lisait un
    // numéro de facture comme une année (voir CLAUDE.md, `dateFuture` compare des CHAÎNES). Le
    // remplacer par une date inventée le rendrait indétectable ; ici l'opérateur voit ce qui est
    // stocké.
    expect(formatDate('pas une date')).toBe('pas une date')
    expect(formatDate(null)).toBe('—')
    expect(formatDate('')).toBe('—')
  })

  it('n’a rien changé à ce que la France métropolitaine avait sous les yeux', () => {
    // Le correctif ne doit se voir NULLE PART à l'est de Greenwich : même jour, même séparateur,
    // mêmes zéros de tête qu'avec `toLocaleDateString`.
    sousFuseau('Europe/Paris', () => {
      for (const iso of ['2026-01-01', '2026-09-21', '2025-12-31', '2024-02-29']) {
        expect(formatDate(iso)).toBe(new Date(iso).toLocaleDateString('fr-FR'))
      }
    })
  })
})

describe('comptesParMois', () => {
  it('range un dépôt du 1er à minuit passé dans le bon mois', () => {
    // Les clés énumèrent des mois locaux : ranger les dépôts par leur libellé UTC attribuerait au
    // mois précédent tout ce qui est déposé le 1er entre minuit et 1 ou 2 h.
    const maintenant = new Date()
    const premierDuMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1, 0, 30)
    const compteurs = comptesParMois([premierDuMois.toISOString()], 3)
    expect(compteurs[compteurs.length - 1]).toBe(1) // le mois en cours, dernier de la série
  })

  it('ignore ce qui tombe hors de la fenêtre', () => {
    expect(comptesParMois(['2019-01-01T12:00:00Z'], 3)).toEqual([0, 0, 0])
  })
})

describe('dernierJourDuMois', () => {
  it('rend le dernier jour, février et bissextile compris', () => {
    expect(dernierJourDuMois('2026-02-01')).toBe('2026-02-28')
    expect(dernierJourDuMois('2024-02-15')).toBe('2024-02-29')
    expect(dernierJourDuMois('2026-12-03')).toBe('2026-12-31')
    expect(dernierJourDuMois('2026-04-10')).toBe('2026-04-30')
  })
})

// Ces deux-là dépendent de l'instant d'exécution. L'attendu est donc calculé avant ET après
// l'appel, et on accepte l'un ou l'autre : sans cela, un test lancé à la seconde où l'on change de
// jour échouerait sans qu'aucun code ne soit en cause — et cette suite garde le déploiement.
// LE MOIS EN COURS SE LIT À PARIS (12/12/2026), comme l'exercice en cours : deux instants autour de minuit du
// 31 décembre à Paris, dont le premier est déjà le 1er janvier à Auckland et le second encore le 31 décembre à New York.
// Sous Europe/Paris, une mise en œuvre qui lirait l'appareil passerait : `npm run test:fuseaux` les rejoue ailleurs.
describe('dates du jour, lues à Paris', () => {
  afterEach(() => { vi.useRealTimers() })

  it('nomme le mois en cours de Paris, pas celui de l’appareil', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    expect(premierJourDuMoisCourant()).toBe('2026-12-01')
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    expect(premierJourDuMoisCourant()).toBe('2027-01-01')
  })
})

describe('nomUnique', () => {
  it('laisse le nom intact tant qu’il est libre', () => {
    const utilises = new Set<string>()
    expect(nomUnique('2026-03-10_EDF_120.00€', '.pdf', utilises)).toBe('2026-03-10_EDF_120.00€.pdf')
    expect(nomUnique('2026-03-11_EDF_120.00€', '.pdf', utilises)).toBe('2026-03-11_EDF_120.00€.pdf')
  })

  it('numérote les suivants en cas de collision, sans toucher au premier', () => {
    const utilises = new Set<string>()
    const noms = [1, 2, 3].map(() => nomUnique('sans_date_Transmedical_38.40€', '.pdf', utilises))
    expect(noms).toEqual([
      'sans_date_Transmedical_38.40€.pdf',
      'sans_date_Transmedical_38.40€_2.pdf',
      'sans_date_Transmedical_38.40€_3.pdf',
    ])
  })

  it('garde le suffixe avant l’extension', () => {
    // Un nom contient déjà des points (le montant), et c'est l'extension qui doit rester en dernier :
    // un fichier « ….pdf_2 » ne s'ouvrirait plus.
    const utilises = new Set(['2026-03-10_EDF_120.00€.pdf'])
    expect(nomUnique('2026-03-10_EDF_120.00€', '.pdf', utilises)).toBe('2026-03-10_EDF_120.00€_2.pdf')
  })

  it('tient pour pris un nom qui ne diffère que par la casse ou la forme Unicode (Windows, macOS)', () => {
    const utilises = new Set<string>()
    expect(nomUnique('EDF', '.pdf', utilises)).toBe('EDF.pdf')
    expect(nomUnique('edf', '.pdf', utilises)).toBe('edf_2.pdf')
    expect(nomUnique('Caf\u00e9', '', utilises)).toBe('Caf\u00e9')
    expect(nomUnique('Cafe\u0301', '', utilises)).toBe('Cafe\u0301_2')
  })

  it('ne coupe pas un nom sans extension au premier point venu', () => {
    // Cas d'un nom de dossier : « S.A.R.L_Martin » ne doit pas devenir « S.A.R_2.L_Martin ».
    const utilises = new Set(['S.A.R.L_Martin'])
    expect(nomUnique('S.A.R.L_Martin', '', utilises)).toBe('S.A.R.L_Martin_2')
  })

  it('n’attribue jamais deux fois le même nom, suffixes compris', () => {
    // Le piège : « x_2 » peut exister par lui-même avant que « x » n'ait besoin d'un suffixe.
    const utilises = new Set<string>()
    expect(nomUnique('x_2', '', utilises)).toBe('x_2')
    expect(nomUnique('x', '', utilises)).toBe('x')
    expect(nomUnique('x', '', utilises)).toBe('x_3')
  })
})

describe('cleFournisseur — sigles pointés', () => {
  it('recolle un sigle écrit avec des points', () => {
    // Le cas qui a motivé la règle : l'OCR rend « C.P.A.M. Marseille » sur certains bordereaux et
    // « CPAM Marseille » sur d'autres. Les deux graphies doivent donner la même identité, sinon le
    // cabinet arbitre deux fois le même organisme.
    expect(cleFournisseur('C.P.A.M. Marseille')).toBe('cpam')
    expect(cleFournisseur('CPAM Marseille')).toBe('cpam')
  })

  it('accepte le dernier point manquant', () => {
    // L'OCR perd fréquemment le point final du sigle.
    expect(cleFournisseur('C.P.A.M Marseille')).toBe('cpam')
  })

  it('ne rend plus le nom de la VILLE comme identité', () => {
    // Le vrai défaut, et il était pire qu'une absence de clé. Points aplatis en espaces, le sigle
    // explosait en lettres isolées ; le seuil de quatre caractères les éliminait toutes et la
    // fonction retenait le mot suivant. « C.P.A.M. Marseille » rendait « marseille » — l'identité
    // d'une ville, sous laquelle deux organismes différents de la même ville se confondraient.
    expect(cleFournisseur('C.P.A.M. Marseille')).not.toBe('marseille')
  })

  it('laisse la forme juridique pointée se faire écarter comme la forme collée', () => {
    // Recoller « S.A.R.L. » en « sarl » le fait retomber dans MOTS_SANS_IDENTITE, donc la clé est le
    // vrai nom. Avant, « sarl » explosé en lettres était écarté par accident, pour la mauvaise raison.
    expect(cleFournisseur('S.A.R.L. Martin')).toBe('martin')
  })

  it('ne touche pas à ce qui n’est pas un sigle', () => {
    // Un point doit suivre une lettre SEULE et être suivi immédiatement d'une lettre. Ces trois cas
    // ne remplissent pas la condition et doivent rendre exactement ce qu'ils rendaient avant.
    expect(cleFournisseur('www.edf.fr')).toBeNull()          // trois lettres avant le point
    expect(cleFournisseur('Cabinet X. Y. Martin')).toBe('martin') // une espace après le point
    expect(cleFournisseur('Orange SA')).toBe('orange')
    expect(cleFournisseur('Boulanger Marseille')).toBe('boulanger')
    expect(cleFournisseur('Transmedical / et soigner redevient')).toBe('transmedical')
    expect(cleFournisseur('CARTE BANCAIRE')).toBeNull()
  })

  it('reste soumis au seuil de quatre caractères', () => {
    // Limite connue et inchangée : « E.D.F. » devient « edf », trois caractères, donc rejeté comme
    // l'était « EDF » collé. Ce seuil est une décision à part (voir cleFournisseur), pas un effet de
    // cette règle — documenté ici pour que le jour où on l'abaisse, le cas soit déjà écrit.
    expect(cleFournisseur('E.D.F.')).toBeNull()
    expect(cleFournisseur('EDF')).toBeNull()
  })
})

describe('cleFournisseur — clés fausses', () => {
  // Une clé FAUSSE est le pire cas de cette fonction : deux tiers sans rapport deviennent le même
  // fournisseur et héritent de la même catégorie. Les trois cas ci-dessous ont été trouvés en
  // exécutant la vraie fonction sur les seize tiers réels du dossier `test` — pas imaginés.

  it("ne retient pas « villa », qui ne désigne personne", () => {
    // Rendait « villa » : deux villas différentes se seraient confondues.
    expect(cleFournisseur('VILLA ESTELLO')).toBe('estello')
  })

  it("rend null sur un nom dont AUCUN mot ne désigne quelqu'un", () => {
    // Rendait « institut », clé sous laquelle tout autre institut se serait rangé. Ici aucun mot
    // n'identifie l'organisme en particulier : null est la bonne réponse, et la pièce est traitée
    // isolément. Un faux négatif coûte un clic, une clé fausse inscrit une catégorie fausse.
    expect(cleFournisseur('Siège Institut national de la propriété industrielle')).toBeNull()
    // La virgule finale de l'OCR ne change rien — les deux graphies restent équivalentes.
    expect(cleFournisseur('Siège Institut national de la propriété industrielle,')).toBeNull()
  })

  it("rend null sur un intitulé de GARANTIE, qui n'est pas un fournisseur", () => {
    // Rendait « responsabilite ». Tout contrat RC Pro porte cet intitulé, quel que soit l'assureur :
    // la clé aurait regroupé des compagnies différentes sous un nom de produit.
    expect(cleFournisseur('RESPONSABILITÉ CIVILE PROFESSIONNELLE/PROTECTION / JURIDIQUE')).toBeNull()
  })

  it('ne mange pas les identités réelles qui suivent ces mots', () => {
    // Le risque symétrique : à force d'élargir la liste, perdre de vrais fournisseurs. Ces mots
    // sont écartés en tant que MOT, pas en tant que nom — ce qui les suit reste la clé.
    expect(cleFournisseur('Institut Pasteur')).toBe('pasteur')
    expect(cleFournisseur('Villa Schweppes')).toBe('schweppes')
    expect(cleFournisseur('Propriété Dupont')).toBe('dupont')
    expect(cleFournisseur('Société Nationale Martin')).toBe('martin')
  })

  it('laisse intacts les treize autres tiers réels du dossier', () => {
    // Non-régression mesurée : seules trois clés sur seize devaient changer.
    expect(cleFournisseur('Apple Marseille')).toBe('apple')
    expect(cleFournisseur('Restaurant DALLOYAU')).toBe('dalloyau')
    expect(cleFournisseur('Les 3 Brasseurs')).toBe('brasseurs')
    expect(cleFournisseur('OpenAI, LLC')).toBe('openai')
    expect(cleFournisseur('MACSF')).toBe('macsf')
    expect(cleFournisseur('ulys')).toBe('ulys')
    expect(cleFournisseur('Transmedical\net soigner redevient')).toBe('transmedical')
  })
})

describe('ajouterJours', () => {
  it('franchit une fin de mois et une fin d’année', () => {
    expect(ajouterJours('2026-01-31', 1)).toBe('2026-02-01')
    expect(ajouterJours('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('recule aussi bien qu’il avance', () => {
    expect(ajouterJours('2026-03-01', -1)).toBe('2026-02-28')
    expect(ajouterJours('2026-01-01', -1)).toBe('2025-12-31')
  })

  it('connaît le 29 février', () => {
    expect(ajouterJours('2028-02-28', 1)).toBe('2028-02-29')
    expect(ajouterJours('2026-02-28', 1)).toBe('2026-03-01')
  })

  it('ne décale pas d’un jour au passage à l’heure d’été', () => {
    // Le piège que ce dépôt a déjà payé trois fois : `new Date('2026-03-28')` + 1 jour converti par
    // `toISOString()` rend le 28 en Europe/Paris, la nuit du changement d'heure ne faisant que
    // 23 heures. L'arithmétique en UTC y est insensible, et la suite tourne sous quatre fuseaux.
    expect(ajouterJours('2026-03-28', 1)).toBe('2026-03-29')
    expect(ajouterJours('2026-10-24', 1)).toBe('2026-10-25')
  })

  it('rend la date inchangée pour zéro jour', () => {
    expect(ajouterJours('2026-07-14', 0)).toBe('2026-07-14')
  })
})

// LE PIÈGE EST DANS L'APPARIEMENT, PAS DANS CHAQUE VALEUR. « 8 mois écoulés » ne désigne des mois que
// rapporté à SON année : lues depuis deux instants, les deux se contredisent au passage d'une année.
describe('anneeEtMoisEcoules', () => {
  afterEach(() => { vi.useRealTimers() })

  it('LIT L’HORLOGE À CHAQUE APPEL, jamais une fois pour toutes', () => {
    // La mutation qui compte : une valeur calculée au chargement du module. Elle est indiscernable
    // d'un calcul correct tant qu'on ne bouge pas l'horloge ENTRE deux appels — et dans une SPA à
    // `HashRouter`, qui ne recharge jamais, c'est la session entière qui la garde figée.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T17:00:00Z'))
    expect(anneeEtMoisEcoules()).toEqual({ annee: 2026, moisEcoules: 11 })
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    expect(anneeEtMoisEcoules()).toEqual({ annee: 2027, moisEcoules: 0 })
  })

  it('lit l’année et les mois à Paris, quel que soit le fuseau de l’appareil (12/12/2026)', () => {
    // Le 31 décembre à 13 h à Paris : déjà le 1er janvier à Auckland, où l'appareil dirait 2027 et zéro mois.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    expect(anneeEtMoisEcoules()).toEqual({ annee: 2026, moisEcoules: 11 })
    // Le 1er janvier à 0 h 30 à Paris : encore le 31 décembre à New York, où l'appareil dirait 2026.
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    expect(anneeEtMoisEcoules()).toEqual({ annee: 2027, moisEcoules: 0 })
  })

  it('compte les mois RÉVOLUS, pas les mois entamés', () => {
    // Le premier jour d'un mois, ce mois n'est pas dû : réclamer son relevé au client serait réclamer
    // un document qui n'existe pas encore. Le 1er septembre à 0 h 30 et le 30 septembre à 23 h 30, à Paris.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-31T22:30:00Z'))
    expect(anneeEtMoisEcoules().moisEcoules).toBe(8)
    vi.setSystemTime(new Date('2026-09-30T21:30:00Z'))
    expect(anneeEtMoisEcoules().moisEcoules).toBe(8)
  })

  // CE QU'AUCUN TEST NE PEUT PROUVER ICI, écrit plutôt que maquillé en assertion de complaisance :
  // lire le jour deux fois (une pour l'année, une pour le mois) SURVIVRAIT à toutes ces mutations — les
  // deux lectures ne divergent qu'en straddlant un réveillon à quelques microsecondes près. La forme à
  // une seule lecture (`aujourdHuiAParis()` une fois) est gardée parce qu'elle tient par CONSTRUCTION.
  it('rend zéro mois en janvier, et l’année de janvier', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T12:00:00Z'))
    expect(anneeEtMoisEcoules()).toEqual({ annee: 2027, moisEcoules: 0 })
  })
})

// LA DATE À PARIS, QUEL QUE SOIT LE FUSEAU DE QUI REGARDE (lib/format.ts, `dateAParis`). La base lit l'année en
// cours à Paris pour borner la validation d'un exercice, et un FEC validé porte en ValidDate le jour de sa
// validation à Paris : deux exports doivent rendre le même fichier où que soit le poste. Le test choisit donc
// lui-même des fuseaux où le jour de Paris n'est PAS celui du poste — sous Europe/Paris, une mise en œuvre qui
// lirait le fuseau local passerait.
describe('dateAParis', () => {
  const fuseauDOrigine = process.env.TZ
  afterEach(() => {
    process.env.TZ = fuseauDOrigine
    vi.useRealTimers()
  })

  for (const fuseau of ['America/Los_Angeles', 'Pacific/Auckland', 'UTC', 'Europe/Paris']) {
    it(`date à Paris un instant vu de ${fuseau}`, () => {
      process.env.TZ = fuseau
      // 23 h 30 UTC un soir d'hiver : déjà le lendemain à Paris (UTC+1).
      expect(dateAParis('2027-01-14T23:30:00Z')).toBe('2027-01-15')
      // 22 h 30 UTC un soir d'été : déjà le lendemain à Paris (UTC+2), la veille encore à Los Angeles.
      expect(dateAParis('2026-07-03T22:30:00Z')).toBe('2026-07-04')
      // 21 h 30 UTC le soir d'été : encore le même jour à Paris, déjà le lendemain à Auckland.
      expect(dateAParis(new Date('2026-07-03T21:30:00Z'))).toBe('2026-07-03')
      // La nuit du Nouvel An : l'année change à Paris avant de changer en UTC.
      expect(dateAParis('2026-12-31T23:15:00Z')).toBe('2027-01-01')
    })
  }

  // Le paramètre par défaut est un angle mort des tests (CLAUDE.md) : `aujourdHuiAParis` lit l'horloge à
  // chaque appel, et un poste à Los Angeles voit encore la veille quand Paris a changé de jour.
  it('lit aujourd’hui à Paris à chaque appel', () => {
    process.env.TZ = 'America/Los_Angeles'
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T22:00:00Z'))
    expect(aujourdHuiAParis()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    expect(aujourdHuiAParis()).toBe('2027-01-01')
  })
})

// Le prix unitaire d'une ligne de facture et d'un article (étape A2b) : jamais arrondi en silence, et au centime IDENTIQUE à
// `formatMoney` — l'aperçu d'une facture d'avant ne doit pas bouger d'un caractère.
const lisible = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

describe('formaterPrixUnitaire — un prix ne s’arrondit jamais à l’affichage', () => {
  it.each([
    [12.5, '12,50 €'], [60, '60,00 €'], [0, '0,00 €'], [0.1, '0,10 €'], [1.2345, '1,2345 €'], [0.123456, '0,123456 €'],
    [1234.5, '1 234,50 €'], [999999.999999, '999 999,999999 €'], [-50, '-50,00 €'],
  ])('%s s’affiche « %s »', (prix, attendu) => {
    expect(lisible(formaterPrixUnitaire(prix))).toBe(attendu)
  })

  it('l’espace avant « € » est insécable : un montant ne se coupe pas en fin de ligne', () => {
    expect(formaterPrixUnitaire(12.5)).toMatch(/\u00a0€$/)
  })

  it('un prix au centime s’écrit EXACTEMENT comme `formatMoney` : même texte, au caractère près', () => {
    for (const prix of [0, 0.01, 0.1, 1, 12.5, 59.99, 60, 349.9, 1234.5, 12345678.9, -50, -0.5]) {
      expect(formaterPrixUnitaire(prix)).toBe(formatMoney(prix))
    }
  })

  it('un prix à plus de deux décimales n’est pas celui de `formatMoney` : celui-ci l’arrondirait', () => {
    expect(formatMoney(0.123456)).not.toBe(formaterPrixUnitaire(0.123456))
  })
})

describe('motsDIdentite — les mots qui pourraient désigner un tiers (état de la DAS2)', () => {
  // Le premier mot EST la clé de `cleFournisseur`, tiers par tiers : même normalisation, même liste, aucune seconde règle.
  const TIERS = [
    'MARTIN Claire', 'Dr Claire Martin', 'C.P.A.M. Marseille', 'S.A.R.L. Dupont', 'Siège Institut national de la propriété industrielle',
    'Villa Estello', 'Transmedical / et redevient', 'Élodie Béranger', 'ulys', 'Cabinet Dupuis ; associés', '', 'm sa', 'SELARL Lefèvre Lefèvre',
  ]
  it('le premier est la clé de cleFournisseur, pour chaque tiers', () => {
    for (const t of TIERS) expect(motsDIdentite(t)[0] ?? null, t).toBe(cleFournisseur(t))
    expect(motsDIdentite(null)).toEqual([])
  })
  it('rend tous les mots, distincts, dans leur ordre, sans les formes ni les lieux', () => {
    expect(motsDIdentite('MARTIN Claire')).toEqual(['martin', 'claire'])
    expect(motsDIdentite('Dr Claire Martin')).toEqual(['claire', 'martin'])
    expect(motsDIdentite('SELARL Lefèvre Lefèvre Paris')).toEqual(['lefevre'])
  })
})

describe('formaterQuantite — une quantité s’imprime à la française, sans arrondi', () => {
  it.each([
    [1, '1'], [1.5, '1,5'], [0.333333, '0,333333'], [1234.5, '1 234,5'], [2, '2'], [-1, '-1'], [0.0000001, '0'],
  ])('%s s’imprime « %s »', (q, attendu) => {
    expect(lisible(formaterQuantite(q))).toBe(attendu)
  })

  it('le séparateur de milliers est insécable : une quantité ne se coupe pas en fin de ligne', () => {
    expect(formaterQuantite(1234.5)).toMatch(/^1[\u00a0\u202f]234,5$/)
  })

  it('une valeur non finie ne s’imprime pas comme un nombre', () => {
    expect(formaterQuantite(Number.NaN)).toBe('—')
    expect(formaterQuantite(Infinity)).toBe('—')
  })
})

// LE NOM D'UN FICHIER TÉLÉCHARGÉ (relecture adverse de Clôture, 12/12/2026) : `replace(/[^\w-]+/g, '-')` coupait les lettres
// accentuées (« Médecin » devenait « M-decin »). La lettre perd son accent, la ligature s'écrit en deux lettres.
describe('nomDeFichierLisible', () => {
  it('translittère avant de remplacer ce qui n’est ni lettre, ni chiffre, ni tiret', () => {
    expect(nomDeFichierLisible('Médecin')).toBe('Medecin')
    expect(nomDeFichierLisible('Œuvre & Cœur')).toBe('OEuvre-Coeur')
    expect(nomDeFichierLisible('Lætitia Ægé')).toBe('Laetitia-AEge')
    expect(nomDeFichierLisible('Cabinet d’Hélène — Saint-Étienne')).toBe('Cabinet-d-Helene-Saint-Etienne')
  })

  it('garde le chiffre, le tiret et le souligné, comme hier', () => {
    expect(nomDeFichierLisible('SCM_2025-bis')).toBe('SCM_2025-bis')
  })
})

describe('jourEnLettresAParis', () => {
  it('écrit le premier du mois « 1er », jamais « 1 » (parcours du 01/01/2027)', () => {
    expect(jourEnLettresAParis(new Date('2027-01-01T10:00:00+01:00'))).toBe('vendredi 1er janvier')
    expect(jourEnLettresAParis(new Date('2027-02-01T10:00:00+01:00'))).toBe('lundi 1er février')
  })
  it('garde les autres jours tels quels, sans toucher au 11, au 21 ni au 31', () => {
    expect(jourEnLettresAParis(new Date('2027-01-15T10:00:00+01:00'))).toBe('vendredi 15 janvier')
    expect(jourEnLettresAParis(new Date('2027-01-11T10:00:00+01:00'))).toBe('lundi 11 janvier')
    expect(jourEnLettresAParis(new Date('2027-01-21T10:00:00+01:00'))).toBe('jeudi 21 janvier')
    expect(jourEnLettresAParis(new Date('2026-12-31T10:00:00+01:00'))).toBe('jeudi 31 décembre')
  })
  it('lit le jour à Paris : 23 h 30 UTC le 31 décembre est déjà le 1er janvier', () => {
    expect(jourEnLettresAParis(new Date('2026-12-31T23:30:00Z'))).toBe('vendredi 1er janvier')
  })
})

// commentaires-notes#1 : « hier » se jugeait sur des tranches de 24 h (47 h depuis le 30/12 10 h disaient « hier » le 01/01 à 9 h),
// et au-delà de sept jours la date sortait sans son année — une précision de décembre ne se datait plus en mai.
describe('dateRelative — des jours civils de Paris, et l’année quand elle n’est pas celle du jour', () => {
  afterEach(() => { vi.useRealTimers() })
  const le = (instant: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(instant)) }

  it('« hier » est la veille civile à Paris, jamais deux jours avant', () => {
    le('2027-01-01T09:00:00+01:00')
    expect(dateRelative('2026-12-30T10:00:00+01:00')).toBe('il y a 2 j')
    expect(dateRelative('2026-12-31T08:00:00+01:00')).toBe('hier')
    expect(dateRelative('2026-12-31T10:00:00+01:00')).toBe('il y a 23 h')
    expect(dateRelative('2027-01-01T08:30:00+01:00')).toBe("à l'instant")
    // 23 h 30 UTC le 29 est le 30 à Paris : deux jours civils, pas trois.
    expect(dateRelative('2026-12-29T23:30:00Z')).toBe('il y a 2 j')
  })

  // jour-19#1 : le jour du retour à l'heure d'hiver dure 25 h à Paris ; au-delà de 24 h, le même jour civil rendait « hier ».
  it('compte les jours civils de Paris aux changements d’heure et à minuit juste', () => {
    le('2026-10-25T22:50:00Z') // 23 h 50 CET le dimanche 25 octobre
    expect(dateRelative('2026-10-24T22:10:00Z')).toBe('il y a 24 h') // 00 h 10 CEST le même 25
    expect(dateRelative('2026-10-24T21:50:00Z')).toBe('hier') // 23 h 50 CEST le 24
    le('2026-03-29T21:50:00Z') // 23 h 50 CEST le dimanche 29 mars, un jour de 23 h
    expect(dateRelative('2026-03-28T23:10:00Z')).toBe('il y a 22 h') // 00 h 10 CET le même 29
    expect(dateRelative('2026-03-28T22:50:00Z')).toBe('il y a 23 h') // 23 h 50 CET le 28, moins de 24 h
    expect(dateRelative('2026-03-28T21:00:00Z')).toBe('hier') // 22 h CET le 28 : 24 h 50, la veille
    le('2027-01-01T00:00:00+01:00') // minuit juste
    expect(dateRelative('2026-12-31T00:00:00+01:00')).toBe('hier')
    expect(dateRelative('2026-12-30T23:59:00+01:00')).toBe('il y a 2 j')
  })

  it('au-delà de sept jours, la date ; son année quand elle n’est pas celle du jour', () => {
    le('2027-01-01T09:00:00+01:00')
    expect(dateRelative('2026-12-15T10:00:00+01:00')).toBe('15 déc. 2026')
    le('2027-03-20T09:00:00+01:00')
    expect(dateRelative('2027-03-01T10:00:00+01:00')).toBe('1 mars')
  })
})
