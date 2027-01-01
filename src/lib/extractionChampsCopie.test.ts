import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHAMPS_CITES, PROMPT_EXTRACTION, verifierCitations, type CitationsChamps } from './extractionChamps'

// DEUX Edge Functions auto-portées (aucun import de `src/`) redéclarent `verifierCitations`, et ce
// garde-fou EXÉCUTE chaque copie contre l'originale plutôt que de comparer deux textes : une dérive
// de COMPORTEMENT est ce qui coûte, un reformatage ne coûte rien.
//
// CE QU'UNE DÉRIVE COÛTERAIT, ET CE N'EST PAS LE MÊME PRIX DES DEUX CÔTÉS :
//
//   - `evaluer-extraction` décide de ce qui est MESURÉ. Une copie qui diverge, et l'essai qui a
//     autorisé la bascule n'aura pas mesuré ce que la bascule fait — un feu vert donné sur autre
//     chose que la chose.
//   - `extract-piece` décide de ce qui est RETENU EN PRODUCTION. Une copie plus permissive laisserait
//     passer une valeur que le module source aurait rejetée : elle serait écrite sur la pièce, donc
//     comptée en 2035 et exportée en FEC. C'est la seule vérification qui empêche une valeur composée
//     par un modèle d'entrer dans une comptabilité.
//
// LE PROMPT EST GARDÉ AUSSI, au caractère près. Il fait partie du contrat autant que la vérification :
// deux prompts divergents demandent deux choses différentes, et la mesure ne vaut plus pour ce que la
// production exécute.

const FONCTIONS_AUTOPORTEES = ['evaluer-extraction', 'extract-piece'] as const

function sourceDe(fonction: string): string {
  return readFileSync(
    new URL(`../../supabase/functions/${fonction}/index.ts`, import.meta.url), 'utf8')
}

function copieDeployee(fonction: string) {
  const source = sourceDe(fonction)

  const debut = source.indexOf('// ── DÉBUT COPIE extractionChamps')
  const fin = source.indexOf('// ── FIN COPIE extractionChamps')
  expect(debut, `bornes de la copie introuvables dans ${fonction} — garde-fou à remettre à jour`)
    .toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)

  const bloc = source.slice(debut, fin)
  // Un renommage doit casser bruyamment : le bloc peut se reformater, il ne peut pas perdre son nom.
  expect(bloc, `\`verifierCitations\` absente de ${fonction}`).toContain('function verifierCitations(')

  return new Function(`${bloc}; return verifierCitations`)() as typeof verifierCitations
}


const TEXTE = [
  'CABINET VERDIER & ASSOCIÉS',
  'Facture du 3 mars 2025',
  'Échéance : 2 avril 2025',
  'Total HT 3 400,00 €',
  'TVA 20 % 680,00 €',
  'Net à payer 4 080,00 €',
].join('\n')

for (const fonction of FONCTIONS_AUTOPORTEES) describe(`${fonction} / verifierCitations (copie déployée)`, () => {
  const deployee = copieDeployee(fonction)

  // La batterie porte sur les FRONTIÈRES du module — là où deux implémentations « qui font la même
  // chose » divergent : les blancs insécables, l'asymétrie montant/tiers, les accents, et la
  // distinction entre « null » et « chaîne vide ».
  const CAS: CitationsChamps[] = [
    { tiers: 'CABINET VERDIER & ASSOCIÉS', date: '3 mars 2025', totalTtc: '4 080,00 €' },
    { tiers: 'Cabinet Verdier & Associés' },                       // casse
    { tiers: 'CABINET VERDIER & ASSOCIES' },                       // accent retiré → rejet
    { tiers: 'CABINETVERDIER' },                                   // soudure → rejet
    { totalTtc: '4080,00 €' },                                     // milliers retirés → retenu
    { totalHt: '3 400,00 €' },                                     // espace ordinaire vs insécable
    { totalTva: '700,00 €' },                                      // composé → rejet
    { date: '2 avril 2025' },                                      // échéance : présente, donc retenue
    { tiers: null, date: null },                                   // réponse, pas rejet
    { tiers: '' },                                                 // chaîne vide
    { tiers: '   ' },
    {},
    // Une citation tronquée (02/12/2026) : un nombre ne se coupe pas, ni avant ni après.
    { totalTtc: '080,00 €' }, { totalHt: '400,00' }, { totalTtc: '4 080,0' }, { totalTva: '80,00 €' }, { date: '3 mars 202' },
    { totalTtc: '4080,00' }, { date: '3 mars 2025', totalHt: '3400,00 €' },
    { totalTtc: '4 080,00 €', totalHt: '3 400,00 €', totalTva: '680,00 €' },
  ]

  it('porte la MÊME liste de champs — une batterie tenue à la main ne l’aurait pas vu', () => {
    // CE CONTRÔLE EST NÉ D'UN ÉCHEC DU GARDE LUI-MÊME. `devise` a été ajoutée à `src/lib` sans
    // l'être à la copie déployée, et la batterie ci-dessous est restée VERTE : aucun de ses cas ne
    // portait cette clé, donc les deux implémentations « étaient d'accord » sur des questions qu'on
    // ne leur posait pas. C'est la panne que ce dépôt connaît déjà sous un autre nom — une liste
    // d'inclusion tenue à la main ne contient que ce à quoi quelqu'un a pensé.
    const declaree = sourceDe(fonction).match(/const CHAMPS_CITES = \[([^\]]+)\]/)?.[1]
    expect(declaree, '`CHAMPS_CITES` introuvable dans la copie déployée').toBeTruthy()
    const champs = [...declaree!.matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1])
    expect(champs).toEqual([...CHAMPS_CITES])
  })

  it('exerce CHAQUE champ déclaré, y compris ceux ajoutés après ce test', () => {
    // La batterie ci-dessous est écrite à la main pour viser les frontières ; celle-ci est DÉRIVÉE
    // de `CHAMPS_CITES`, donc un champ ajouté demain est exercé sans que personne y pense.
    for (const champ of CHAMPS_CITES) {
      for (const citation of ['CABINET VERDIER & ASSOCIÉS', '4\u00a0080,00 €', 'introuvable ici', '', null]) {
        const cas = { [champ]: citation } as CitationsChamps
        expect(deployee(cas, TEXTE), `divergence sur ${champ} = ${JSON.stringify(citation)}`)
          .toEqual(verifierCitations(cas, TEXTE))
      }
    }
  })

  it('rend exactement le même résultat que src/lib sur toute la batterie', () => {
    for (const cas of CAS) {
      expect(deployee(cas, TEXTE), `divergence sur ${JSON.stringify(cas)}`)
        .toEqual(verifierCitations(cas, TEXTE))
    }
  })

  it('porte le MÊME prompt que src/lib, au caractère près', () => {
    // Un prompt n'est pas un commentaire : c'est lui qui décide de ce que le modèle cite. Deux
    // versions divergentes, et la mesure faite sur l'une ne dit plus rien de ce que l'autre produit —
    // sans qu'aucun test de comportement ne puisse le voir, puisque `verifierCitations` vérifie des
    // citations et non la question qui les a produites.
    const litteral = sourceDe(fonction).match(/const PROMPT\w* = `([\s\S]*?)`/)?.[1]
    expect(litteral, `prompt introuvable dans ${fonction} — garde-fou à remettre à jour`).toBeTruthy()
    expect(litteral).toBe(PROMPT_EXTRACTION)
  })

  it('et la batterie DISTINGUE bien les deux issues — sinon elle ne prouverait rien', () => {
    // Un jeu de cas qui ne produirait que des retenues (ou que des rejets) passerait au vert avec
    // une copie qui retient tout. Même exigence que pour les tests de montants de superpdp-emit.
    const resultats = CAS.map((cas) => verifierCitations(cas, TEXTE))
    expect(resultats.some((r) => Object.keys(r.retenues).length > 0)).toBe(true)
    expect(resultats.some((r) => r.rejetees.length > 0)).toBe(true)
  })
})

describe('le harnais de mesure et la production nomment le MÊME modèle', () => {
  it('fait porter au défaut d’`evaluer-extraction` le modèle que `extract-piece` exécute', () => {
    // LA TROISIÈME CHOSE QUI DÉCIDE DE CE QUI EST MESURÉ, et la seule qui n'était pas gardée. Le
    // prompt l'est au caractère près, `verifierCitations` par exécution — restait le MODÈLE, qui
    // décide autant que les deux autres de ce que la mesure observe. Le harnais accepte bien un
    // `modele` en paramètre, et c'est sa raison d'être : comparer deux modèles. Mais ce qu'il fait
    // SANS argument doit rester « mesurer la production », sinon un essai lancé par réflexe rend un
    // feu vert sur un modèle que personne n'exécute.
    //
    // Même famille que la région (`edgeFunctionsRegions.test.ts`) : un harnais qui dérive de la
    // production cesse de la mesurer, et rien dans son résultat ne le dit — il répond toujours, avec
    // des chiffres plausibles.
    const modeleDe = (fonction: string, constante: string) =>
      sourceDe(fonction).match(new RegExp(`const ${constante} = "([^"]+)"`))?.[1]

    const production = modeleDe('extract-piece', 'MODELE_CITATION')
    const mesure = modeleDe('evaluer-extraction', 'MODELE_PAR_DEFAUT')
    expect(production, 'MODELE_CITATION introuvable — garde-fou à remettre à jour').toBeTruthy()
    expect(mesure, 'MODELE_PAR_DEFAUT introuvable — garde-fou à remettre à jour').toBeTruthy()
    expect(mesure).toBe(production)
  })
})

// Filet du 01/01/2027 (filet-extraction#1) : les bornes « séparateur » de `citationEntiere`. Le TEXTE
// ci-dessus ne porte aucun nombre à séparateur de milliers point ou virgule, et aucun de ses cas ne
// coupe une citation juste avant ou juste après un séparateur : une copie déployée qui perdrait
// `(?<!\d[.,])` ou `(?![.,]\d)` retiendrait « 239,12 € » lu dans « 1.239,12 € » — un TTC faux de
// 1 000,00 € écrit sur la pièce — ou « 4 » lu dans « 4,56 », et la batterie resterait verte. Chaque
// issue est donc affirmée ici en clair, pour chaque copie, et confrontée à src/lib.
const TEXTE_SEPARATEURS = ['Net à payer 1.239,12 €', 'TVA 4,56 €', 'Total HT 1 234,56 €'].join('\n')

for (const fonction of FONCTIONS_AUTOPORTEES) describe(`Filet du 01/01/2027 — ${fonction} / les bornes « séparateur » de la copie`, () => {
  const deployee = copieDeployee(fonction)

  const REJETEES: CitationsChamps[] = [
    { totalTtc: '239,12 €' }, // commence juste après « 1. » (trois chiffres) : le TTC amputé de 1 000 €
    { totalTva: '56 €' },     // commence juste après « 4, » (moins de trois chiffres)
    { totalTtc: '1.239' },    // s'arrête juste avant « ,12 »
    { totalTva: '4' },        // s'arrête juste avant « ,56 »
    { totalHt: '1 234' },     // s'arrête juste avant « ,56 » : 0,56 € perdus
  ]
  const RETENUES: CitationsChamps[] = [{ totalTtc: '1.239,12 €' }, { totalTva: '4,56' }, { totalHt: '1 234,56 €' }]

  it('rejette une citation qui commence ou s’arrête sur un séparateur, comme src/lib', () => {
    for (const cas of REJETEES) {
      const r = deployee(cas, TEXTE_SEPARATEURS)
      expect(r.retenues, `retenue à tort : ${JSON.stringify(cas)}`).toEqual({})
      expect(r).toEqual(verifierCitations(cas, TEXTE_SEPARATEURS))
    }
  })

  it('retient la même valeur citée entière, comme src/lib', () => {
    for (const cas of RETENUES) {
      const r = deployee(cas, TEXTE_SEPARATEURS)
      expect(r.retenues, `rejetée à tort : ${JSON.stringify(cas)}`).toEqual(cas)
      expect(r).toEqual(verifierCitations(cas, TEXTE_SEPARATEURS))
    }
  })
})
