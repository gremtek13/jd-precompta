import { describe, expect, it } from 'vitest'
import { correspondALaRecherche, normaliserPourRecherche } from './recherche'
import { formatMoney } from './format'

describe('normaliserPourRecherche', () => {
  it('retire les accents et la casse', () => {
    expect(normaliserPourRecherche('Relevé Bancaire ÉCHÉANCE')).toBe('releve bancaire echeance')
    expect(normaliserPourRecherche('Août')).toBe('aout')
  })

  it('ramène la virgule décimale au point', () => {
    // Repris de la recherche de BanqueTab : on tape un montant à la française.
    expect(normaliserPourRecherche('192,00')).toBe('192.00')
  })
})

describe('correspondALaRecherche', () => {
  it('trouve un mot accentué en le tapant sans accent', () => {
    // Le défaut des deux recherches artisanales qu'elle remplace : « releve » ne trouvait pas
    // « Relevé », donc l'écran répondait « rien » sur une liste qui contenait la ligne cherchée.
    expect(correspondALaRecherche(['Relevé janvier.pdf'], 'releve')).toBe(true)
    expect(correspondALaRecherche(['Relevé janvier.pdf'], 'RELEVE')).toBe(true)
    // Et l'inverse : taper l'accent doit trouver un contenu sans accent.
    expect(correspondALaRecherche(['Releve janvier.pdf'], 'relevé')).toBe(true)
  })

  it('exige tous les mots, dans n’importe quel ordre et n’importe quel champ', () => {
    const ligne = ['Facture EDF.pdf', 'EDF', 'janvier 2023']
    expect(correspondALaRecherche(ligne, 'edf janvier')).toBe(true)
    expect(correspondALaRecherche(ligne, 'janvier edf')).toBe(true)
    expect(correspondALaRecherche(ligne, 'edf orange')).toBe(false)
  })

  it('trouve un montant tapé avec ou sans décimales, virgule ou point', () => {
    expect(correspondALaRecherche(['Transmedical', 192], '192')).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '192,00')).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '192.00')).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '193')).toBe(false)
  })

  // recherche-tri#1 : le montant collé tel que l'écran l'affiche (formatMoney : une espace insécable étroite, puis « € »).
  it('trouve un montant collé avec son symbole, tel que l’écran l’affiche', () => {
    expect(correspondALaRecherche(['Transmedical', -192], formatMoney(192))).toBe(true)
    expect(correspondALaRecherche(['Transmedical', -192], formatMoney(-192))).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '192,00 €')).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '192,00€')).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 1234.5], formatMoney(1234.5))).toBe(true)
    expect(correspondALaRecherche(['Transmedical', 192], '193,00 €')).toBe(false)
    // Le symbole seul ne filtre rien, comme une saisie vide.
    expect(correspondALaRecherche(['Transmedical', 192], '€')).toBe(true)
  })

  it('laisse tout passer quand la recherche est vide', () => {
    // Sinon un champ vide masquerait la liste entière — le contraire de ce qu'on attend.
    expect(correspondALaRecherche(['quoi que ce soit'], '')).toBe(true)
    expect(correspondALaRecherche(['quoi que ce soit'], '   ')).toBe(true)
  })

  it('ignore les champs absents plutôt que de les rendre cherchables', () => {
    // Sans ce filtrage, taper « null » remonterait toutes les lignes dont un champ est vide.
    expect(correspondALaRecherche(['EDF', null, undefined, ''], 'null')).toBe(false)
    expect(correspondALaRecherche(['EDF', null], 'undefined')).toBe(false)
    expect(correspondALaRecherche(['EDF', null], 'edf')).toBe(true)
  })

  it('ne fait pas correspondre un terme à cheval sur deux champs', () => {
    // « Aucune » ligne ne doit ressortir parce que la fin d'un champ et le début du suivant, collés,
    // forment le mot cherché.
    expect(correspondALaRecherche(['abc', 'def'], 'abcdef')).toBe(false)
    expect(correspondALaRecherche(['abcdef'], 'abcdef')).toBe(true)
  })

  it('trouve une date au format affiché comme au format ISO', () => {
    expect(correspondALaRecherche(['2023-06-30', '30/06/2023'], '30/06')).toBe(true)
    expect(correspondALaRecherche(['2023-06-30', '30/06/2023'], '2023-06')).toBe(true)
  })

  it('traite zéro comme une valeur cherchable, pas comme un champ vide', () => {
    // Piège classique du filtrage par falsy : un montant à 0 disparaîtrait de la recherche.
    expect(correspondALaRecherche(['Avoir', 0], '0.00')).toBe(true)
  })

  // L'APOSTROPHE ET LES LIGATURES (la relecture du tableau de bord, 12/12/2026) : le téléphone tape l'apostrophe typographique
  // (’) que le clavier d'un ordinateur tape droite ('), et un nom saisi sur l'un se cherche sur l'autre ; « œ » et « æ » ne se
  // décomposent pas en NFD, et « oeil » ne trouvait pas « Œil ».
  it('l’apostrophe droite et l’apostrophe typographique se valent, des deux côtés', () => {
    expect(correspondALaRecherche(['Cabinet de l’Étoile'], "l'etoile")).toBe(true)
    expect(correspondALaRecherche(["Cabinet de l'Étoile"], 'l’étoile')).toBe(true)
    expect(correspondALaRecherche(['Cabinet de l‘Étoile'], "l'etoile")).toBe(true)
  })

  it('« oe » et « ae » trouvent « œ » et « æ », dans les deux casses', () => {
    expect(correspondALaRecherche(['Centre de l’Œil'], 'oeil')).toBe(true)
    expect(correspondALaRecherche(['Cœur et santé'], 'COEUR')).toBe(true)
    expect(correspondALaRecherche(['Lætitia'], 'laetitia')).toBe(true)
    expect(correspondALaRecherche(['Coeur'], 'cœur')).toBe(true)
  })

  it('les caractères des expressions régulières se cherchent tels quels', () => {
    expect(correspondALaRecherche(['SCM (Lyon) [3] + fils.*'], '(lyon)')).toBe(true)
    expect(correspondALaRecherche(['SCM (Lyon) [3] + fils.*'], '[3]')).toBe(true)
    expect(correspondALaRecherche(['SCM (Lyon) [3] + fils.*'], '.*')).toBe(true)
    expect(correspondALaRecherche(['SCM Lyon'], '.*')).toBe(false)
  })
})
