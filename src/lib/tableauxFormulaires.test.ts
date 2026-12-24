import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// UN TABLEAU QUI SE REPLIE VIT DANS SON ENVELOPPE ADAPTABLE (04/10/2026).
//
// Une ligne d'un `table-empilable` se replie, dans une carte étroite, en fiche empilée — chaque cellule précédée
// de son libellé — au lieu de se comprimer jusqu'à l'illisible : les champs d'un tableau qu'on REMPLIT
// (`table-formulaire`), ou les phrases d'un tableau qu'on lit (les écarts de la concordance de la 2035). Ce repli
// suit la largeur de l'enveloppe `.tableau-adaptable` — une requête de CONTENEUR (index.css), et non la largeur
// de la fenêtre : la carte Véhicules écrasait ses champs à 1 024 pixels, et volet ouvert à 1 280, alors que le
// repli n'existait que sur téléphone.
//
// LES PIÈGES QUE CE TEST FERME : une requête de conteneur ne s'applique qu'aux descendants d'un conteneur. Un
// `table-empilable` posé hors de l'enveloppe ne se replierait plus NULLE PART, téléphone compris — et rien ne
// le dirait, le tableau restant juste écrasé. Et un `table-formulaire` sans `table-empilable` garderait ses
// règles de champs sans jamais se replier. Il exige donc que chaque tableau qui se replie soit dans une
// enveloppe, que tout tableau-formulaire se replie, et que la feuille de style déclare le conteneur que la
// requête nomme.

const RACINE = new URL('../', import.meta.url).pathname

function sources(dossier: string): { chemin: string; texte: string }[] {
  const resultat: { chemin: string; texte: string }[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) resultat.push(...sources(chemin))
    else if (entree.name.endsWith('.tsx') && !entree.name.endsWith('.test.tsx')) {
      resultat.push({ chemin: chemin.slice(RACINE.length), texte: readFileSync(chemin, 'utf8') })
    }
  }
  return resultat
}

// Chaque `table-empilable` et la `div` qui l'enveloppe au plus près : la dernière ouverte avant lui.
function tableauxHorsEnveloppe(texte: string): number[] {
  const fautes: number[] = []
  for (const m of texte.matchAll(/<table className="([^"]*\btable-empilable\b[^"]*)"/g)) {
    const avant = texte.slice(0, m.index)
    const divs = [...avant.matchAll(/<div className="([^"]*)"/g)]
    const enveloppe = divs.at(-1)?.[1] ?? ''
    if (!enveloppe.split(/\s+/).includes('tableau-adaptable')) fautes.push(avant.split('\n').length)
  }
  return fautes
}

// Chaque `table-formulaire` qui ne se replie pas : ses champs garderaient leurs règles sans jamais s'empiler.
function formulairesQuiNeSeReplientPas(texte: string): number[] {
  const fautes: number[] = []
  for (const m of texte.matchAll(/<table className="([^"]*\btable-formulaire\b[^"]*)"/g)) {
    if (!m[1].split(/\s+/).includes('table-empilable')) fautes.push(texte.slice(0, m.index).split('\n').length)
  }
  return fautes
}

describe('les tableaux qui se replient en fiches', () => {
  const tous = sources(RACINE)

  it('vivent chacun dans une enveloppe `tableau-adaptable`', () => {
    const fautes = tous.flatMap(({ chemin, texte }) => tableauxHorsEnveloppe(texte).map((ligne) => `${chemin}:${ligne}`))
    expect(fautes).toEqual([])
    // Le plancher : sans lui, un balayage devenu aveugle passerait la règle à vide. Deux tableaux-formulaires
    // (Véhicules, candidates à l'immobilisation), et les totaux et les écarts de la concordance de la 2035.
    const nombre = tous.reduce((n, { texte }) => n + [...texte.matchAll(/className="[^"]*\btable-empilable\b/g)].length, 0)
    expect(nombre).toBeGreaterThanOrEqual(4)
  })

  it('comptent tous les tableaux-formulaires', () => {
    const fautes = tous.flatMap(({ chemin, texte }) => formulairesQuiNeSeReplientPas(texte).map((ligne) => `${chemin}:${ligne}`))
    expect(fautes).toEqual([])
    const nombre = tous.reduce((n, { texte }) => n + [...texte.matchAll(/className="[^"]*\btable-formulaire\b/g)].length, 0)
    expect(nombre).toBeGreaterThanOrEqual(2)
  })

  it('se replient sur la largeur du conteneur que la feuille de style déclare', () => {
    const css = readFileSync(join(RACINE, 'index.css'), 'utf8')
    expect(css).toMatch(/\.tableau-adaptable \{ container-type: inline-size; container-name: tableau; \}/)
    const bloc = /@container tableau \(max-width: \d+px\) \{([\s\S]*?)\n\}/.exec(css)
    expect(bloc, 'requête de conteneur `tableau` introuvable').not.toBeNull()
    expect(bloc![1]).toContain('.table-empilable thead { display: none; }')
    expect(bloc![1]).toMatch(/\.table-empilable td::before \{\s*content: attr\(data-libelle\);/)
  })

  // LA BALANCE DES COMPTES NE SE REPLIE QUE SUR TÉLÉPHONE (07/10/2026) : ses colonnes se lisent dès 560 pixels, où une
  // fiche par compte allongerait de plusieurs écrans une balance de quarante comptes. Son tableau porte donc
  // `table-empilable-etroite`, qui a SON bloc, plus bas que l'autre. Sans ce bloc, la classe ne replierait rien, et le
  // tableau coupait ses mots en leur milieu sur téléphone — sans que rien le dise.
  it('le tableau qui ne se replie que sur téléphone a sa requête, plus basse que la largeur où il se lit', () => {
    const css = readFileSync(join(RACINE, 'index.css'), 'utf8')
    const bloc = /@container tableau \(max-width: (\d+)px\) \{\n {2}\.table-empilable-etroite thead \{ display: none; \}([\s\S]*?)\n\}/.exec(css)
    expect(bloc, 'requête du repli étroit introuvable').not.toBeNull()
    expect(Number(bloc![1])).toBeLessThan(560)
    // La ligne et ses cellules s'y EMPILENT : sans `display: block`, la ligne garde ses colonnes, et le libellé de chaque
    // cellule s'ajoute devant un mot déjà coupé.
    expect(bloc![2]).toMatch(/\.table-empilable-etroite tr,\s*\.table-empilable-etroite td \{ display: block; width: 100%; \}/)
    expect(bloc![2]).toMatch(/\.table-empilable-etroite td::before \{\s*content: attr\(data-libelle\);/)
    expect(bloc![2]).toContain('.table-empilable-etroite tfoot td[colspan] { display: none; }')
    // Et la balance s'en sert : le plancher, sans lequel cette règle pourrait garder une classe que plus rien ne porte.
    const balance = tous.find(({ chemin }) => chemin.endsWith('StatistiquesTab.tsx'))
    expect(balance?.texte).toContain('<table className="table-empilable-etroite">')
  })

  // VEH-TABLE-Q1 (A), 18/12/2026 : le barème kilométrique (onze colonnes, six champs) se replie dès 1 000 pixels de son
  // enveloppe — à 896 pixels, « Retirer » sortait de vue. Son bloc vient APRÈS celui à 860 (le premier bloc reste celui de
  // `table-empilable`, que le test plus haut lit), au-dessus de la largeur où l'autre se replie, et la carte s'en sert.
  it('le barème kilométrique a sa requête, au-dessus de celle des autres tableaux', () => {
    const css = readFileSync(join(RACINE, 'index.css'), 'utf8')
    const commun = /@container tableau \(max-width: (\d+)px\) \{\n {2}\.tri-replie/.exec(css)
    const bloc = /@container tableau \(max-width: (\d+)px\) \{\n {2}\.table-empilable-large thead \{ display: none; \}([\s\S]*?)\n\}/.exec(css)
    expect(commun, 'requête des tableaux empilables introuvable').not.toBeNull()
    expect(bloc, 'requête du repli large introuvable').not.toBeNull()
    expect(Number(bloc![1])).toBeGreaterThan(Number(commun![1]))
    expect(bloc!.index).toBeGreaterThan(commun!.index)
    expect(bloc![2]).toMatch(/\.table-empilable-large tr,\s*\.table-empilable-large td \{ display: block; width: 100%; \}/)
    expect(bloc![2]).toMatch(/\.table-empilable-large td::before \{\s*content: attr\(data-libelle\);/)
    expect(bloc![2]).toContain('.table-empilable-large tfoot td[colspan] { display: none; }')
    expect(bloc![2]).toContain('.table-empilable-large td.td-action { padding-top: 10px; flex-direction: column; align-items: stretch; }')
    const vehicules = tous.find(({ chemin }) => chemin.endsWith('VehiculesCard.tsx'))
    expect(vehicules?.texte).toContain('<table className="table-formulaire table-empilable table-empilable-large">')
  })

  // CLÔTURE SUR TÉLÉPHONE (24/12/2026) : le parcours du cabinet (outils/captures/parcoursDuCabinet.mjs) relevait quatre tableaux
  // de l'onglet qui défilaient de côté au lieu de se replier. Ils se replient, avec leurs semblables de l'onglet ; un seul reste
  // défilant : le récapitulatif d'une 2035 validée (cinq ou six colonnes de nombres, sous un `<details>` fermé), qui se lit mieux
  // en colonnes alignées qu'en fiches. Le décompte se tient au nombre près : un tableau neuf de l'onglet se replie, ou se compte ici.
  it('l’onglet Clôture et ses cartes ne gardent qu’un tableau défilant', () => {
    const defilants = (fin: string) => {
      const texte = tous.find(({ chemin }) => chemin.endsWith(fin))?.texte ?? ''
      return [...texte.matchAll(/<table(?:\s[^>]*)?>/g)].filter((m) => !/\btable-empilable/.test(m[0])).length
    }
    expect(defilants('pages/dossier/ClotureTab.tsx')).toBe(1)
    expect(defilants('pages/dossier/Annexe2035ECard.tsx')).toBe(0)
    // Les trois autres tableaux de la carte du volet social n'ont ni en-tête ni plus de deux colonnes (un libellé, un montant) :
    // ils tiennent dans la largeur d'un téléphone sans défiler.
    expect(defilants('pages/dossier/VoletSocialCard.tsx')).toBe(3)
  })

  it('attrapent un tableau posé hors de l’enveloppe, et pas celui qui y est', () => {
    const fautif = '<div className="card">\n  <div className="table-scroll">\n    <table className="table-empilable">'
    const juste = '<div className="card">\n  <div className="table-scroll tableau-adaptable">\n    {/* un commentaire */}\n    <table className="table-formulaire table-empilable">'
    expect(tableauxHorsEnveloppe(fautif)).toEqual([3])
    expect(tableauxHorsEnveloppe(juste)).toEqual([])
  })

  it('attrapent un tableau-formulaire qui ne se replie pas, et pas celui qui se replie', () => {
    expect(formulairesQuiNeSeReplientPas('<div>\n<table className="table-formulaire">')).toEqual([2])
    expect(formulairesQuiNeSeReplientPas('<table className="table-formulaire table-empilable">')).toEqual([])
    expect(formulairesQuiNeSeReplientPas('<table className="table-empilable">')).toEqual([])
  })
})
