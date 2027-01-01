import { describe, expect, it } from 'vitest'
import {
  CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU, controleDeLOfx, jourDeLaJonction, ofxAuJourDeLImport, ouvertureDeLOfx, ouvertureDeLOfxAuJourDeLImport,
  phraseDeLOuverture, phraseDesOperationsDeLaJonction, phraseDuSoldeDeLOfxAuJourDeLImport,
  phraseDuSoldeSaisi, REFUS_OUVERTURE_ILLISIBLE, REFUS_SANS_OUVERTURE, refusDeLOuverture, sansLesOperationsDeLaJonction, type ControleVoisin,
  type OfxAControler,
} from './controleDeLOfxParLEnchainement'

// OFX-COUV-Q1 (A), tranchée le 20/12/2026 (avec OFXV-Q1 (A) et OFXV-Q3 (B)) : le solde d'ouverture d'un OFX tiré du relevé précédent du compte, sinon demandé. Données
// FICTIVES : un relevé de décembre 2026 (deux opérations, -45,20 € et +250,00 €), son solde comptable au 31/12 de 1 204,80 €, et le
// relevé de novembre déjà importé, clos le 30/11 sur 1 000,00 €.
const DECEMBRE: OfxAControler = {
  debut: '2026-12-01',
  fin: '2026-12-31',
  solde: { date: '2026-12-31', montant: 1204.8 },
  // Téléchargé le 5 janvier : la banque avait clos le 31 décembre (le jour non clos se joue à part, plus bas).
  serveur: '2027-01-05',
  operations: [{ date: '2026-12-03', montant: -45.2 }, { date: '2026-12-05', montant: 250 }],
}
// Les espaces des montants (`formatMoney`) : insécables, fines ou non — ramenées à une espace simple pour comparer les phrases.
const lisible = (t: string | null) => t?.replace(/[\u00a0\u202f]/g, ' ') ?? null

const NOVEMBRE: ControleVoisin = {
  source_fichier: 'releve-novembre.csv', coherent: true, periode_debut: '2026-11-01', periode_fin: '2026-11-30', solde_final: 1000,
}

describe('ouvertureDeLOfx — le solde d’ouverture tiré du relevé précédent du compte', () => {
  it('le drapeau est levé : OFX-COUV-Q1 (A), tranchée le 20/12/2026 (l’état d’avant, l’import d’hier, se joue par un accesseur dans BanqueTab.test.tsx)', () => {
    expect(CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU).toBe(true)
  })

  it('clos la veille du premier jour : le matin, toutes les opérations comptées, le relevé boucle', () => {
    const o = ouvertureDeLOfx(DECEMBRE, [NOVEMBRE], 'releve-decembre.ofx')
    expect(o).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', precedent: { fichier: 'releve-novembre.csv', jour: '2026-11-30', solde: 1000 } })
    if (o.etat !== 'par_l_enchainement') throw new Error('attendu')
    expect(o.controle).toEqual({ soldeInitial: 1000, soldeFinal: 1204.8, dateInitiale: '2026-12-01', dateFinale: '2026-12-31',
      sommeMouvements: 204.8, attendu: 1204.8, ecart: 0, coherent: true })
    expect(lisible(phraseDeLOuverture(o))).toBe('Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte (« releve-novembre.csv »), '
      + 'clos le 30/11/2026 sur 1 000,00 €. Avec les opérations du fichier, il retrouve le solde comptable du 31/12/2026 : le relevé '
      + 'boucle, et ses jours compteront comme couverts.')
  })

  it('un enchaînement qui ne boucle pas donne un contrôle incohérent, dit avant le clic avec son écart', () => {
    const o = ouvertureDeLOfx({ ...DECEMBRE, solde: { date: '2026-12-31', montant: 1300 } }, [NOVEMBRE], 'releve-decembre.ofx')
    if (o.etat !== 'par_l_enchainement') throw new Error('attendu')
    expect(o.controle).toMatchObject({ coherent: false, ecart: -95.2, attendu: 1204.8 })
    expect(lisible(phraseDeLOuverture(o))).toMatch(/il donne 1 204,80 €, alors que le solde comptable du 31\/12\/2026 indique 1 300,00 € : écart de 95,20 €\. Le relevé s’importera comme un relevé qui ne boucle pas, et retiendra la validation de l’exercice\.$/)
  })

  it('clos le premier jour même : la veille au soir, les opérations de ce jour-là ne se comptent pas une seconde fois', () => {
    const fichier: OfxAControler = { ...DECEMBRE, operations: [{ date: '2026-12-01', montant: -10 }, ...DECEMBRE.operations] }
    const jusquAuPremier: ControleVoisin = { ...NOVEMBRE, source_fichier: 'releve-au-01.csv', periode_fin: '2026-12-01', solde_final: 990 }
    const o = ouvertureDeLOfx({ ...fichier, solde: { date: '2026-12-31', montant: 1194.8 } }, [NOVEMBRE, jusquAuPremier], 'releve-decembre.ofx')
    expect(o).toMatchObject({ etat: 'par_l_enchainement', convention: 'veille_au_soir', precedent: { jour: '2026-12-01', solde: 990 } })
    if (o.etat !== 'par_l_enchainement') throw new Error('attendu')
    expect(o.controle).toMatchObject({ sommeMouvements: 204.8, coherent: true, dateInitiale: '2026-12-01' })
    expect(phraseDeLOuverture(o)).toMatch(/les opérations du fichier datées du 01\/12\/2026 y sont déjà comptées : elles ne se comptent pas une seconde fois, et ne s’importent pas/)
    // OFXV-Q1 (A), tranchée le 20/12/2026 : elles ne s'importent pas, et l'aperçu le dit avant le clic.
    expect(jourDeLaJonction(o)).toBe('2026-12-01')
    expect(sansLesOperationsDeLaJonction(fichier.operations, o)).toEqual(DECEMBRE.operations)
    expect(phraseDesOperationsDeLaJonction(fichier.operations, o)).toBe('1 opération du fichier datée du 01/12/2026 ne s’importe pas : '
      + 'le relevé précédent « releve-au-01.csv », clos le soir de ce jour, la compte déjà (sous un autre libellé, le dédoublonnage ne '
      + 'la reconnaîtrait pas, et ce relevé ne tiendrait plus).')
    const deux = [{ date: '2026-12-01', montant: -4 }, ...fichier.operations]
    expect(phraseDesOperationsDeLaJonction(deux, o)).toMatch(/^2 opérations du fichier datées du 01\/12\/2026 ne s’importent pas : .*les compte déjà .*ne les reconnaîtrait pas/)
  })

  it('enchaîné au matin, sur un solde saisi ou sans rien à contrôler : tout s’importe, comme hier (OFXV-Q1)', () => {
    const fichier: OfxAControler = { ...DECEMBRE, operations: [{ date: '2026-12-01', montant: -10 }, ...DECEMBRE.operations] }
    for (const o of [ouvertureDeLOfx(fichier, [NOVEMBRE], 'x.ofx'), ouvertureDeLOfx(fichier, [], 'x.ofx'),
      ouvertureDeLOfx({ ...fichier, debut: null }, [NOVEMBRE], 'x.ofx'), null]) {
      expect(jourDeLaJonction(o)).toBeNull()
      expect(sansLesOperationsDeLaJonction(fichier.operations, o)).toEqual(fichier.operations)
      expect(phraseDesOperationsDeLaJonction(fichier.operations, o)).toBeNull()
    }
  })

  it('le soir du jour même ne s’enchaîne pas avec un fichier qui ne va pas au-delà de ce jour', () => {
    const unJour: OfxAControler = { debut: '2026-12-01', fin: '2026-12-01', solde: { date: '2026-12-01', montant: 990 }, serveur: '2026-12-05', operations: [{ date: '2026-12-01', montant: -10 }] }
    const jusquAuPremier: ControleVoisin = { ...NOVEMBRE, periode_fin: '2026-12-01', solde_final: 990 }
    expect(ouvertureDeLOfx(unJour, [jusquAuPremier], 'x.ofx')).toMatchObject({ etat: 'a_demander', jour: '2026-12-01' })
    // Clos la veille, il s'enchaîne au matin.
    expect(ouvertureDeLOfx(unJour, [NOVEMBRE], 'x.ofx')).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin',
      controle: { coherent: true } })
  })

  it('ne s’enchaîne qu’avec un relevé contrôlé, daté, d’un autre fichier, qui se termine la veille ou le jour même', () => {
    for (const voisin of [
      { ...NOVEMBRE, coherent: false },
      { ...NOVEMBRE, periode_debut: null },
      { ...NOVEMBRE, periode_fin: null },
      { ...NOVEMBRE, source_fichier: 'releve-decembre.ofx' },
      { ...NOVEMBRE, periode_fin: '2026-11-29' },
      { ...NOVEMBRE, periode_fin: '2026-12-02' },
    ]) {
      expect(ouvertureDeLOfx(DECEMBRE, [voisin], 'releve-decembre.ofx')).toMatchObject({ etat: 'a_demander', jour: '2026-12-01',
        raison: 'Aucun relevé contrôlé de ce compte ne se termine le 30/11/2026 : le solde d’ouverture ne se tire d’aucun relevé précédent.' })
    }
    // Un fichier sans nom ne s'écarte pas lui-même : rien à comparer.
    expect(ouvertureDeLOfx(DECEMBRE, [NOVEMBRE], null).etat).toBe('par_l_enchainement')
  })

  it('deux relevés clos le même jour sur deux soldes : aucun ne se retient, la question se pose ; sur le même solde, il s’enchaîne', () => {
    const autre: ControleVoisin = { ...NOVEMBRE, source_fichier: 'autre.csv', solde_final: 1000.01 }
    expect(ouvertureDeLOfx(DECEMBRE, [NOVEMBRE, autre], 'releve-decembre.ofx')).toMatchObject({ etat: 'a_demander',
      raison: 'Plusieurs relevés contrôlés de ce compte se terminent le 30/11/2026 sur des soldes différents : aucun ne se retient.' })
    expect(ouvertureDeLOfx(DECEMBRE, [NOVEMBRE, { ...autre, solde_final: 1000 }], 'releve-decembre.ofx').etat).toBe('par_l_enchainement')
  })

  it('des contrôles illisibles : rien ne s’enchaîne, la question se pose', () => {
    expect(ouvertureDeLOfx(DECEMBRE, null, 'releve-decembre.ofx')).toEqual({ etat: 'a_demander', jour: '2026-12-01', jourNonClos: null,
      raison: 'Les relevés déjà importés de ce compte n’ont pas pu être lus en entier : l’enchaînement avec le relevé précédent ne se juge pas.' })
  })

  // import-releve-ofx#1 (relecture adverse du 26/12/2026) : DTEND est EXCLUSIF (OFX 2.2, § 3.2.7). Téléchargé le 31 au soir,
  // une liste « jusqu'au 1er janvier » et un solde comptable du 31 : le 31 n'est pas clos pour autant.
  it('un DTEND au lendemain du solde (fin exclusive) ne clôt pas le jour du solde : le contrôle s’arrête à la veille', () => {
    const leTrenteEtUn: OfxAControler = { ...DECEMBRE, fin: '2027-01-01', serveur: '2026-12-31',
      operations: [...DECEMBRE.operations, { date: '2026-12-31', montant: -20 }], solde: { date: '2026-12-31', montant: 1184.8 } }
    const o = ouvertureDeLOfx(leTrenteEtUn, [NOVEMBRE], 'releve-decembre.ofx')
    // 1 184,80 € au 31, moins les −20,00 € de ce jour : 1 204,80 € au soir du 30, que 1 000 − 45,20 + 250 retrouve.
    expect(o).toMatchObject({ etat: 'par_l_enchainement', jourNonClos: '2026-12-31',
      controle: { dateInitiale: '2026-12-01', dateFinale: '2026-12-30', soldeFinal: 1204.8, coherent: true } })
    // Sans DTSERVER : le doute, la veille aussi.
    expect(ouvertureDeLOfx({ ...leTrenteEtUn, serveur: null }, [NOVEMBRE], 'releve-decembre.ofx')).toMatchObject({ jourNonClos: '2026-12-31' })
    // La banque a répondu le 2 janvier : le 31 est clos, le contrôle va jusqu'à lui.
    expect(ouvertureDeLOfx({ ...leTrenteEtUn, serveur: '2027-01-02' }, [NOVEMBRE], 'releve-decembre.ofx'))
      .toMatchObject({ jourNonClos: null, controle: { dateFinale: '2026-12-31', soldeFinal: 1184.8, coherent: true } })
  })

  it('le passage d’année se compte sur le calendrier civil', () => {
    const janvier: OfxAControler = { debut: '2027-01-01', fin: '2027-01-31', solde: { date: '2027-01-31', montant: 1000 }, serveur: '2027-02-03', operations: [] }
    const decembre: ControleVoisin = { ...NOVEMBRE, periode_debut: '2026-12-01', periode_fin: '2026-12-31' }
    expect(ouvertureDeLOfx(janvier, [decembre], 'j.ofx')).toMatchObject({ etat: 'par_l_enchainement', precedent: { jour: '2026-12-31' } })
    const mars: OfxAControler = { debut: '2028-03-01', fin: '2028-03-31', solde: { date: '2028-03-31', montant: 1000 }, serveur: '2028-04-02', operations: [] }
    expect(ouvertureDeLOfx(mars, [{ ...NOVEMBRE, periode_fin: '2028-02-29' }], 'm.ofx').etat).toBe('par_l_enchainement')
  })
})

describe('ouvertureDeLOfx — ce que le fichier ne permet pas de contrôler', () => {
  const sansObjet = (o: OfxAControler) => {
    const r = ouvertureDeLOfx(o, [NOVEMBRE], 'releve-decembre.ofx')
    if (r.etat !== 'sans_objet') throw new Error(`attendu sans objet, rendu ${r.etat}`)
    expect(r.raison).toMatch(/Le relevé s’importe sans contrôle de son arithmétique, et aucun de ses jours ne compte comme couvert\.$/)
    expect(phraseDeLOuverture(r)).toBe(r.raison)
    return r.raison
  }
  it('sans solde comptable, sans DTSTART ou sans DTEND : rien ne se suppose', () => {
    expect(sansObjet({ ...DECEMBRE, solde: null })).toMatch(/^Le fichier ne donne pas de solde comptable lisible \(LEDGERBAL\)\./)
    expect(sansObjet({ ...DECEMBRE, debut: null })).toMatch(/^Le fichier ne dit pas la période de sa liste d’opérations \(DTSTART et DTEND\)\./)
    expect(sansObjet({ ...DECEMBRE, fin: null })).toMatch(/DTSTART et DTEND/)
  })
  it('un solde daté après la fin de la liste compte des opérations que le fichier ne porte pas (un relevé exporté plus tard)', () => {
    // an-jour-j#2 (relecture adverse du 01/01/2027) : douze OFX mensuels de 2026 téléchargés le 15/01/2027 portent chacun le solde du
    // jour ; aucun ne se contrôle, et la raison disait pourquoi sans dire quoi demander. Elle dit le remède, la règle inchangée.
    const r = ouvertureDeLOfx({ ...DECEMBRE, solde: { date: '2027-01-15', montant: 1500 } }, [NOVEMBRE], 'releve-decembre.ofx')
    if (r.etat !== 'sans_objet') throw new Error(`attendu sans objet, rendu ${r.etat}`)
    expect(r.raison).toMatch(/^Le solde comptable du fichier est daté du 15\/01\/2027, après la fin de sa liste d’opérations \(le 31\/12\/2026\)/)
    expect(r.raison).toContain('Le relevé s’importe sans contrôle de son arithmétique, et aucun de ses jours ne compte comme couvert.')
    expect(r.raison).toMatch(/demandez à la banque le CSV qui porte les soldes, ou le PDF de chaque relevé, ou un seul OFX qui va jusqu’au jour même/)
    // jourb-3#1 : l'OFX conseillé s'enchaîne d'abord au relevé précédent ; le solde ne se saisit qu'à défaut.
    expect(r.raison).toMatch(/jusqu’à la veille, enchaîné au relevé précédent ou par le solde d’ouverture saisi\./)
    expect(phraseDeLOuverture(r)).toBe(r.raison)
    // Même un mois de janvier 2026, sans aucun relevé contrôlé avant lui : la même branche, le même remède.
    const janvier = ouvertureDeLOfx({ ...DECEMBRE, debut: '2026-01-01', fin: '2026-01-31', operations: [], solde: { date: '2027-01-15', montant: 1500 } }, [], 'janvier.ofx')
    expect(janvier.etat).toBe('sans_objet')
    expect(janvier.etat === 'sans_objet' && janvier.raison).toMatch(/un seul OFX qui va jusqu’au jour même/)
    // Les autres refus ne portent pas ce remède : ils ne tiennent pas au jour du téléchargement.
    expect(sansObjet({ ...DECEMBRE, solde: { date: '2026-11-30', montant: 1000 } })).not.toMatch(/jusqu’au jour même/)
    // Une fin exclusive (la spécification) au lendemain du dernier jour : le solde du 31/12 se contrôle.
    expect(ouvertureDeLOfx({ ...DECEMBRE, fin: '2027-01-01' }, [NOVEMBRE], 'x.ofx').etat).toBe('par_l_enchainement')
  })
  it('un solde daté avant le début, une opération avant le début ou après le solde', () => {
    expect(sansObjet({ ...DECEMBRE, solde: { date: '2026-11-30', montant: 1000 } })).toMatch(/avant le début de sa liste d’opérations/)
    expect(sansObjet({ ...DECEMBRE, operations: [{ date: '2026-11-30', montant: -1 }] })).toMatch(/opérations datées avant le début qu’il annonce \(le 01\/12\/2026\)/)
    expect(sansObjet({ ...DECEMBRE, solde: { date: '2026-12-04', montant: 954.8 } })).toMatch(/opérations datées après son solde comptable \(le 04\/12\/2026\)/)
  })
})

describe('la question du solde d’ouverture : sa réponse, ses refus avant le clic, et le contrôle gardé', () => {
  const question = ouvertureDeLOfx(DECEMBRE, [], 'releve-decembre.ofx')
  it('sans réponse, ou un montant illisible : l’import l’attend', () => {
    expect(question.etat).toBe('a_demander')
    expect(phraseDeLOuverture(question)).toBeNull()
    expect(refusDeLOuverture(question, DECEMBRE, null)).toBe(REFUS_SANS_OUVERTURE)
    for (const texte of ['', '  ', 'mille', '12,34,56']) {
      expect(refusDeLOuverture(question, DECEMBRE, { choix: 'saisi', texte })).toBe(REFUS_OUVERTURE_ILLISIBLE)
      expect(controleDeLOfx(question, DECEMBRE, { choix: 'saisi', texte })).toBeNull()
    }
  })
  it('un solde saisi donne le contrôle du matin du premier jour', () => {
    expect(refusDeLOuverture(question, DECEMBRE, { choix: 'saisi', texte: '1 000,00' })).toBeNull()
    // OFXV-Q3 (B), tranchée le 20/12/2026 : un solde saisi qui ne fait pas boucler le relevé retient l'import, l'écart dit.
    expect(lisible(refusDeLOuverture(question, DECEMBRE, { choix: 'saisi', texte: '900' }))).toBe('Avec le solde d’ouverture saisi, le '
      + 'relevé ne boucle pas (écart de 100,00 €) : l’import l’attend. Vérifiez le solde saisi sur le relevé de la banque, ou répondez '
      + '« Je n’ai pas ce solde » pour importer le relevé sans contrôle.')
    expect(controleDeLOfx(question, DECEMBRE, { choix: 'saisi', texte: ' 1 000,00 ' })).toEqual({ convention: 'matin', controle: {
      soldeInitial: 1000, soldeFinal: 1204.8, dateInitiale: '2026-12-01', dateFinale: '2026-12-31', sommeMouvements: 204.8, attendu: 1204.8,
      ecart: 0, coherent: true } })
    expect(controleDeLOfx(question, DECEMBRE, { choix: 'saisi', texte: '900' })).toMatchObject({ controle: { coherent: false, ecart: -100 } })
  })
  it('le solde saisi se lit en centimes, signé, sous ses espaces insécables ou fines, son signe moins typographique compris', () => {
    for (const [texte, solde] of [['1\u00a0000,00', 1000], ['1\u202f000,00 €', 1000], ['-12,30', -12.3], ['\u221212,30', -12.3], ['0', 0]] as const) {
      expect(controleDeLOfx(question, DECEMBRE, { choix: 'saisi', texte })?.controle.soldeInitial).toBe(solde)
    }
    // Trois décimales : un montant que la règle commune refuse, jamais arrondi en silence.
    expect(refusDeLOuverture(question, DECEMBRE, { choix: 'saisi', texte: '1000,005' })).toBe(REFUS_OUVERTURE_ILLISIBLE)
    // Au centime : 0,10 + 0,20 − 0,30 ne laisse aucun écart de flottant.
    const centimes: OfxAControler = { ...DECEMBRE, solde: { date: '2026-12-31', montant: 0 }, operations: [
      { date: '2026-12-02', montant: 0.1 }, { date: '2026-12-03', montant: 0.2 }] }
    expect(controleDeLOfx(question, centimes, { choix: 'saisi', texte: '-0,30' })?.controle).toMatchObject({ coherent: true, ecart: 0 })
  })

  // Relecture adverse du 18/12/2026 : le solde saisi ne se disait pas avant le clic ; une faute de frappe partait en relevé qui ne
  // boucle pas, gardé en base, sans remède depuis l'import.
  it('ce que donne le solde saisi se dit avant le clic : l’écart et son remède, ou le relevé qui boucle', () => {
    expect(phraseDuSoldeSaisi(question, DECEMBRE, null)).toBeNull()
    expect(phraseDuSoldeSaisi(question, DECEMBRE, { choix: 'sans_controle' })).toBeNull()
    expect(phraseDuSoldeSaisi(question, DECEMBRE, { choix: 'saisi', texte: 'mille' })).toBeNull()
    expect(lisible(phraseDuSoldeSaisi(question, DECEMBRE, { choix: 'saisi', texte: '1 000' }))).toBe('Avec le solde saisi et les opérations '
      + 'du fichier, le relevé retrouve le solde comptable du 31/12/2026 : il boucle, et ses jours compteront comme couverts.')
    expect(lisible(phraseDuSoldeSaisi(question, DECEMBRE, { choix: 'saisi', texte: '100' }))).toBe('Avec le solde saisi (100,00 €) et les '
      + 'opérations du fichier, le relevé donne 304,80 €, alors que le solde comptable du 31/12/2026 indique 1 204,80 € : écart de 900,00 €. '
      + 'Vérifiez le solde saisi : tant que le relevé ne boucle pas, l’import est retenu (un relevé importé ainsi retiendrait la '
      + 'validation de l’exercice, et son contrôle ne se corrigerait plus ensuite depuis l’import).')
    // Hors de la question (l'enchaînement, sans objet, rien), rien ne se dit ici : `phraseDeLOuverture` le dit.
    expect(phraseDuSoldeSaisi(ouvertureDeLOfx(DECEMBRE, [NOVEMBRE], 'x.ofx'), DECEMBRE, { choix: 'saisi', texte: '1' })).toBeNull()
    expect(phraseDuSoldeSaisi(null, DECEMBRE, { choix: 'saisi', texte: '1' })).toBeNull()
  })

  it('« je n’ai pas ce solde » : aucun refus, aucun contrôle — l’import d’hier', () => {
    expect(refusDeLOuverture(question, DECEMBRE, { choix: 'sans_controle' })).toBeNull()
    expect(controleDeLOfx(question, DECEMBRE, { choix: 'sans_controle' })).toBeNull()
  })
  it('hors de la question, aucune réponse n’est attendue ni lue', () => {
    const chaine = ouvertureDeLOfx(DECEMBRE, [NOVEMBRE], 'releve-decembre.ofx')
    expect(refusDeLOuverture(chaine, DECEMBRE, null)).toBeNull()
    expect(refusDeLOuverture(null, DECEMBRE, null)).toBeNull()
    expect(controleDeLOfx(chaine, DECEMBRE, { choix: 'saisi', texte: '1' })).toMatchObject({ controle: { soldeInitial: 1000 }, convention: 'matin' })
    const sans = ouvertureDeLOfx({ ...DECEMBRE, debut: null }, [NOVEMBRE], 'x.ofx')
    expect(refusDeLOuverture(sans, DECEMBRE, null)).toBeNull()
    expect(controleDeLOfx(sans, DECEMBRE, { choix: 'saisi', texte: '1' })).toBeNull()
    expect(controleDeLOfx(null, DECEMBRE, null)).toBeNull()
  })
})

// IMPORT-FUTUR-Q3 (A), tranchée par le cabinet le 28/12/2026 : la règle d'IMPORT-FUTUR-Q2 (A) pour un OFX. Un export du 20/12 dont le
// solde comptable est daté du 31/12 (fictif : aucun cas constaté) se contrôlait jusqu'au 30 — dix jours à venir tenus pour couverts.
// Le jour est toujours donné, jamais lu à l'horloge de la machine.
describe('ofxAuJourDeLImport — le solde comptable daté après le jour de l’import', () => {
  const LE_20 = '2026-12-20'
  // 1 000 − 45,20 + 250 − 20 = 1 184,80 € : le solde du jour de l'export, imprimé au 31/12.
  const EXPORT_DU_20: OfxAControler = { ...DECEMBRE, serveur: LE_20, solde: { date: '2026-12-31', montant: 1184.8 },
    operations: [...DECEMBRE.operations, { date: LE_20, montant: -20 }] }

  it('le défaut, sans le ramènement : le contrôle allait jusqu’au 30/12, après aujourd’hui', () => {
    expect(ouvertureDeLOfx(EXPORT_DU_20, [NOVEMBRE], 'export.ofx')).toMatchObject({ controle: { dateFinale: '2026-12-30' }, jourNonClos: '2026-12-31' })
  })

  it('ramené au jour de l’import, son montant gardé : le contrôle s’arrête à la veille, aujourd’hui n’étant pas clos', () => {
    const r = ofxAuJourDeLImport(EXPORT_DU_20, LE_20)
    expect(r.ramene).toEqual({ imprime: '2026-12-31', jour: LE_20 })
    expect(r.sansControle).toBeNull()
    expect(r.ofx).toEqual({ ...EXPORT_DU_20, solde: { date: LE_20, montant: 1184.8 } })
    // 1 184,80 € au 20, moins les −20,00 € de ce jour : 1 204,80 € au soir du 19, que 1 000 − 45,20 + 250 retrouve.
    const o = ouvertureDeLOfxAuJourDeLImport(r, [NOVEMBRE], 'export.ofx')
    expect(o).toMatchObject({ etat: 'par_l_enchainement', jourNonClos: LE_20,
      controle: { dateInitiale: '2026-12-01', dateFinale: '2026-12-19', soldeFinal: 1204.8, coherent: true } })
    expect(lisible(phraseDeLOuverture(o))).toContain('Le solde comptable est celui du 20/12/2026 : rien ne dit que la banque avait clos ce jour')
    expect(phraseDuSoldeDeLOfxAuJourDeLImport(r)).toBe('Le solde comptable du fichier est daté du 31/12/2026, après aujourd’hui (20/12/2026) : '
      + 'il est tenu pour celui d’aujourd’hui, et le contrôle s’arrête à aujourd’hui au plus tard. Les jours qui suivent attendent le relevé suivant.')
  })

  it('une réponse de la banque datée après aujourd’hui ne clôt pas le jour de l’import', () => {
    const r = ofxAuJourDeLImport({ ...EXPORT_DU_20, serveur: '2026-12-21' }, LE_20)
    expect(r.ofx.serveur).toBe(LE_20)
    expect(ouvertureDeLOfxAuJourDeLImport(r, [NOVEMBRE], 'export.ofx')).toMatchObject({ jourNonClos: LE_20, controle: { dateFinale: '2026-12-19' } })
    // Sans DTSERVER, le doute de toujours : nul, il reste nul.
    expect(ofxAuJourDeLImport({ ...EXPORT_DU_20, serveur: null }, LE_20).ofx.serveur).toBeNull()
  })

  it('le solde saisi à la question se contrôle aussi jusqu’à la veille du jour de l’import', () => {
    const r = ofxAuJourDeLImport(EXPORT_DU_20, LE_20)
    const o = ouvertureDeLOfxAuJourDeLImport(r, [], 'export.ofx')
    expect(o).toMatchObject({ etat: 'a_demander', jour: '2026-12-01', jourNonClos: LE_20 })
    expect(controleDeLOfx(o, r.ofx, { choix: 'saisi', texte: '1 000,00' })?.controle)
      .toMatchObject({ dateFinale: '2026-12-19', soldeFinal: 1204.8, coherent: true })
  })

  it('rien ne change d’un solde daté d’aujourd’hui ou d’avant, ni sans solde comptable', () => {
    for (const date of [LE_20, '2026-12-19']) {
      const fichier = { ...EXPORT_DU_20, solde: { date, montant: 1184.8 }, serveur: '2026-12-21' }
      expect(ofxAuJourDeLImport(fichier, LE_20)).toEqual({ ofx: fichier, ramene: null, sansControle: null })
    }
    const sansSolde = { ...EXPORT_DU_20, solde: null }
    expect(ofxAuJourDeLImport(sansSolde, LE_20)).toEqual({ ofx: sansSolde, ramene: null, sansControle: null })
    expect(phraseDuSoldeDeLOfxAuJourDeLImport({ ramene: null })).toBeNull()
  })

  it('la liste commence après aujourd’hui : aucune période n’est passée, rien ne se contrôle, et la raison le dit', () => {
    const avance: OfxAControler = { debut: '2026-12-21', fin: '2026-12-31', serveur: LE_20, solde: { date: '2026-12-31', montant: 1000 }, operations: [] }
    const r = ofxAuJourDeLImport(avance, LE_20)
    expect(r.ofx.solde).toBeNull()
    expect(r.ramene).toBeNull()
    const o = ouvertureDeLOfxAuJourDeLImport(r, [NOVEMBRE], 'avance.ofx')
    expect(o).toEqual({ etat: 'sans_objet', raison: 'La liste d’opérations du fichier commence le 21/12/2026 et son solde comptable est daté du '
      + '31/12/2026, après aujourd’hui (20/12/2026) : aucune période de ce relevé n’est encore passée. Le relevé s’importe sans contrôle de '
      + 'son arithmétique, et aucun de ses jours ne compte comme couvert.' })
    expect(controleDeLOfx(o, r.ofx, { choix: 'saisi', texte: '1000' })).toBeNull()
  })
})

// Filet du 01/01/2027 : le jour que la banque n'a pas clos, là où aucun test ne le faisait passer.
describe('Filet du 01/01/2027 — ouvertureDeLOfx et le jour non clos', () => {
  // filet-ofx-enchainement#1 : un OFX d'un seul jour, téléchargé ce jour-là. L'arrêt tombe la veille (1 050,00 − 50,00 = 1 000,00 €
  // au 30/12), avant le début de la liste : rien ne se contrôle, et le 31/12, que la banque n'a pas clos, ne compte pas couvert.
  const leTrenteEtUn: OfxAControler = {
    debut: '2026-12-31', fin: '2026-12-31', solde: { date: '2026-12-31', montant: 1050 }, serveur: '2026-12-31',
    operations: [{ date: '2026-12-31', montant: 50 }],
  }
  const closLeTrente: ControleVoisin = {
    source_fichier: 'releve-12.csv', coherent: true, periode_debut: '2026-12-01', periode_fin: '2026-12-30', solde_final: 1000,
  }
  it('un OFX d’un seul jour, non clos à la banque, ne se contrôle pas, enchaînable ou non', () => {
    for (const controles of [[closLeTrente], []]) {
      const o = ouvertureDeLOfx(leTrenteEtUn, controles, 'j.ofx')
      expect(o.etat).toBe('sans_objet')
      if (o.etat !== 'sans_objet') throw new Error('attendu')
      expect(o.raison).toMatch(/premier et dernier jour de sa liste d’opérations/)
    }
  })
  it('le même jour clos à la banque (réponse du 02/01/2027) se contrôle sur lui seul : 1 000,00 + 50,00 = 1 050,00 €', () => {
    const o = ouvertureDeLOfx({ ...leTrenteEtUn, serveur: '2027-01-02' }, [closLeTrente], 'j.ofx')
    expect(o).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', jourNonClos: null,
      controle: { dateInitiale: '2026-12-31', dateFinale: '2026-12-31', soldeInitial: 1000, soldeFinal: 1050, coherent: true } })
  })

  // filet-ofx-enchainement#2 : enchaîné « veille au soir » (le relevé précédent clos le soir du 01/12 sur 990,00 €) et le 31/12 non
  // clos. L'arrêt : 1 174,80 + 20,00 = 1 194,80 € au 30/12 ; les mouvements, ceux du 03 et du 05 seuls (−45,20 + 250,00 = 204,80 €) —
  // ni le 01 (dans le solde du précédent), ni le 31 (hors de l'arrêt) ; 990,00 + 204,80 = 1 194,80 €, écart nul.
  it('enchaîné la veille au soir, le jour non clos reste hors des mouvements du contrôle', () => {
    const o = ouvertureDeLOfx({
      debut: '2026-12-01', fin: '2026-12-31', solde: { date: '2026-12-31', montant: 1174.8 }, serveur: '2026-12-31',
      operations: [{ date: '2026-12-01', montant: -10 }, { date: '2026-12-03', montant: -45.2 }, { date: '2026-12-05', montant: 250 },
        { date: '2026-12-31', montant: -20 }],
    }, [{ source_fichier: 'releve-au-01.csv', coherent: true, periode_debut: '2026-11-01', periode_fin: '2026-12-01', solde_final: 990 }], 'dec.ofx')
    expect(o).toEqual({
      etat: 'par_l_enchainement', convention: 'veille_au_soir', jourNonClos: '2026-12-31',
      precedent: { fichier: 'releve-au-01.csv', jour: '2026-12-01', solde: 990 },
      controle: { dateInitiale: '2026-12-01', dateFinale: '2026-12-30', soldeInitial: 990, soldeFinal: 1194.8, sommeMouvements: 204.8,
        attendu: 1194.8, ecart: 0, coherent: true },
    })
  })
})
