import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { poids, TAILLE_MAX_PIECE } from './bornesStockage'
import type { ReponseDeLaBase } from './couvertureReleve'
import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from './numerosDeSecuriteSocialeDrapeau'
import { motsDuCabinet } from './espaceVentes'
import * as cabinet from './piecesJointesEcartees'
import {
  ACCUEIL_VERIFICATION_IMPOSSIBLE, CE_QUE_DIT_LA_COLLECTE, ceQueDitLaCollecte, ceQueTuPeuxFaire, dOuEllesViennent, ECARTEES_DU_CLIENT_EXPORTEES,
  ECARTEES_EN_LECTURE, JOURS_DE_LA_LECTURE_DU_CLIENT, lectureDesEcarteesDuClient, lignesDuClient, lireLesEcarteesDuClient,
  ouRenvoyer, PHOTO_HEIC_AU_CLIENT, phraseDeLaRaison, quandPourLeClient, SI_LA_LECTURE_MANQUE, titreDuSignalement, VOIR_DANS_MES_PIECES,
} from './piecesJointesEcarteesClient'
import type { PieceJointeEcarteeDuClient } from './types'
import { derniereDefinitionSql, fichiersDuSchema } from '../test/schema'

// CE QUE « MES PIÈCES » DIT AU CLIENT D'UNE PIÈCE JOINTE ÉCARTÉE (ligne 22.9). Ce qui se garde ici : une réponse de la
// base qu'on ne sait pas lire ne passe jamais pour « rien d'écarté » ; les phrases sont celles du client (tutoiement,
// aucun onglet, jamais « le client » pour lui) et chaque raison garde sa consigne ; le combien et le pourquoi sont ceux de
// l'onglet Justificatifs, partagés et non recopiés ; la phrase de l'onglet Accès dit ce que la base ouvre, aux deux états
// du drapeau ; et le drapeau dit ce que porte l'export — le jour où la migration y entre, ce fichier vire au rouge tant
// qu'il reste faux. Données FICTIVES.

const ligne = (o: Partial<PieceJointeEcarteeDuClient> = {}): PieceJointeEcarteeDuClient => ({
  jour: '2026-10-12', raison: 'format', octets: 4120, ...o,
})
const OU = 'dans « Déposer des fichiers », ci-dessus, ou par e-mail, à la même adresse'
const BORNE = poids(TAILLE_MAX_PIECE)
// Sans adresse lue (l'état d'avant la ligne 22.93, et celui d'une lecture ratée ou pas revenue) : « la même adresse ».
const peutFaire = (lignes: readonly Pick<PieceJointeEcarteeDuClient, 'raison'>[]) => ceQueTuPeuxFaire(lignes, null, true)
// Une adresse fictive, de la forme que compose `adresseDeCollecte`.
const ADRESSE = 'dossier-fictif-3f9a2c@precompta.jdarnis.fr'

// Une requête comme PostgREST en construit une : un `then` qui ne rend rien (le patron de couvertureReleve.test.ts).
function requete(reponse: () => ReponseDeLaBase): PromiseLike<ReponseDeLaBase> {
  const objet = {
    then(suite: (r: ReponseDeLaBase) => unknown, echec?: (e: unknown) => unknown) {
      Promise.resolve().then(reponse).then(suite, echec)
      return undefined
    },
  }
  return objet as unknown as PromiseLike<ReponseDeLaBase>
}

describe('la réponse de la base : un tableau de { jour, raison, octets }, et rien d’autre', () => {
  it('rend chaque élément, dans l’ordre de la base, et seulement ses trois champs', () => {
    expect(lignesDuClient([
      { jour: '2026-10-12', raison: 'format', octets: 4120 },
      { jour: '2026-10-11', raison: 'depot', octets: null },
      { jour: '2026-07-15', raison: 'vide', octets: 0 },
      // Un champ de plus, s'il en venait un, n'est jamais repris.
      { jour: '2026-07-14', raison: 'taille', octets: 26_214_400, vue_par: 'u-cabinet' },
    ])).toEqual([
      { jour: '2026-10-12', raison: 'format', octets: 4120 },
      { jour: '2026-10-11', raison: 'depot', octets: null },
      { jour: '2026-07-15', raison: 'vide', octets: 0 },
      { jour: '2026-07-14', raison: 'taille', octets: 26_214_400 },
    ])
    expect(lignesDuClient([])).toEqual([])
  })

  it('toute autre forme est illisible — ni une liste vide, ni une liste plus courte', () => {
    for (const rendu of [
      null, undefined, {}, '[]', 3,
      [null], [[]], ['2026-10-12'],
      [{ raison: 'format', octets: 1 }],
      [{ jour: '12/10/2026', raison: 'format', octets: 1 }],
      [{ jour: '2026-02-30', raison: 'format', octets: 1 }],
      [{ jour: '2026-13-01', raison: 'format', octets: 1 }],
      [{ jour: '2026-10-12T00:00:00Z', raison: 'format', octets: 1 }],
      [{ jour: '2026-10-12', raison: 'autre', octets: 1 }],
      [{ jour: '2026-10-12', octets: 1 }],
      [{ jour: '2026-10-12', raison: 'format', octets: -1 }],
      [{ jour: '2026-10-12', raison: 'format', octets: 1.5 }],
      [{ jour: '2026-10-12', raison: 'format', octets: '4120' }],
      [{ jour: '2026-10-12', raison: 'format' }],
      [{ jour: '2026-10-12', raison: 'format', octets: 1 }, 'de trop'],
    ]) {
      expect(lignesDuClient(rendu), JSON.stringify(rendu) ?? String(rendu)).toBeNull()
    }
  })

  it('un refus, une réponse illisible ou une requête qui lève se SIGNALENT, sans ligne', async () => {
    expect(lectureDesEcarteesDuClient({ data: [ligne()], error: null })).toEqual({ lignes: [ligne()], complete: true, motif: null })
    expect(lectureDesEcarteesDuClient({ data: [], error: null })).toEqual({ lignes: [], complete: true, motif: null })
    expect(lectureDesEcarteesDuClient({ data: null, error: { message: 'Accès refusé à ce dossier.' } }))
      .toEqual({ lignes: [], complete: false, motif: 'lecture refusée : Accès refusé à ce dossier.' })
    expect(lectureDesEcarteesDuClient({ data: { jour: '2026-10-12' }, error: null }))
      .toEqual({ lignes: [], complete: false, motif: 'réponse illisible' })
    // Une donnée lisible accompagnée d'une erreur est un refus : l'erreur l'emporte.
    expect(lectureDesEcarteesDuClient({ data: [ligne()], error: { message: 'refus' } }).complete).toBe(false)

    // La requête est ATTENDUE : un constructeur de requête n'est pas une promesse — son `then` ne rend rien, comme celui
    // de la doublure qui retient les réponses (src/test/clientRetenu.ts) ; seul `await` en reçoit la réponse.
    expect(await lireLesEcarteesDuClient(requete(() => ({ data: [ligne()], error: null }))))
      .toEqual({ lignes: [ligne()], complete: true, motif: null })
    expect(await lireLesEcarteesDuClient(requete(() => { throw new Error('réseau coupé') })))
      .toEqual({ lignes: [], complete: false, motif: 'lecture impossible : réseau coupé' })
  })
})

describe('quand, pourquoi, combien — les mots de l’onglet Justificatifs, partagés et non recopiés', () => {
  it('le combien et le pourquoi SONT ceux du module du cabinet', () => {
    expect(phraseDeLaRaison).toBe(cabinet.phraseDeLaRaison)
    expect(titreDuSignalement).toBe(cabinet.titreDuSignalement)
    expect(titreDuSignalement(1)).toBe('1 pièce jointe reçue par e-mail n’a pas été déposée')
    expect(phraseDeLaRaison(ligne({ raison: 'depot', octets: null }))).toBe('le dépôt a échoué avant toute lecture de la pièce jointe (poids inconnu)')
    expect(phraseDeLaRaison(ligne({ raison: 'vide', octets: 0 }))).toBe('arrivée vide (0 octet)')
  })

  // Une date civile n'a pas de fuseau : le jour que la base a calculé à Paris se dit tel quel, où que soit le téléphone.
  const fuseau = process.env.TZ
  afterEach(() => { process.env.TZ = fuseau })
  it.each(['Europe/Paris', 'UTC', 'America/New_York', 'Pacific/Auckland'])('le jour se dit tel que la base le rend (%s)', (tz) => {
    process.env.TZ = tz
    expect(quandPourLeClient('2026-10-12')).toBe('le 12/10/2026')
    expect(quandPourLeClient('2026-01-01')).toBe('le 01/01/2026')
  })

  it('d’où elles viennent, sur quelle durée, que le cabinet les voit, et pourquoi aucun nom — au singulier et au pluriel', () => {
    expect(dOuEllesViennent(1)).toBe('Reçue à l’adresse de collecte de ton dossier ces 90 derniers jours ; ton cabinet la voit aussi. '
      + 'Son nom n’est pas gardé : le jour et le poids t’aident à retrouver l’e-mail.')
    expect(dOuEllesViennent(3)).toBe('Reçues à l’adresse de collecte de ton dossier ces 90 derniers jours ; ton cabinet les voit aussi. '
      + 'Leur nom n’est pas gardé : le jour et le poids t’aident à retrouver l’e-mail.')
    expect(JOURS_DE_LA_LECTURE_DU_CLIENT).toBe(90)
  })
})

describe('ce que le client peut faire : chaque raison garde sa consigne', () => {
  const reste1 = 'Cette liste ne sait pas si tu l’as renvoyée depuis : si c’est fait, tu n’as rien à faire.'
  const resteN = 'Cette liste ne sait pas si tu les as renvoyées depuis : si c’est fait, tu n’as rien à faire.'
  const pasUnePiece = 'Une pièce jointe qui n’était pas une pièce — une signature électronique, une invitation… — n’a pas à être renvoyée.'

  it('refusées à leur format ou à leur poids : autrement, en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous la borne', () => {
    expect(peutFaire([ligne({ raison: 'taille' })])).toEqual([
      `Pour qu’elle arrive, renvoie-la en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${BORNE} — ${OU}.`, reste1,
    ])
    // Un format refusé peut n'avoir jamais été une pièce : il n'a rien à faire.
    expect(peutFaire([ligne(), ligne({ raison: 'taille' })])).toEqual([
      `Pour qu’elles arrivent, renvoie-les en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${BORNE} chacune — ${OU}.`, PHOTO_HEIC_AU_CLIENT, pasUnePiece, resteN,
    ])
    expect(BORNE).toBe('20 Mo')
  })

  it('le dépôt a échoué : ce n’est pas de son fait, TELLE QUELLE', () => {
    expect(peutFaire([ligne({ raison: 'depot', octets: null })])).toEqual([
      `Ce n’est pas de ton fait : renvoie-la telle quelle — ${OU}.`, reste1,
    ])
    expect(peutFaire([ligne({ raison: 'depot' }), ligne({ raison: 'depot', octets: null })])).toEqual([
      `Ce n’est pas de ton fait : renvoie-les telles quelles — ${OU}.`, resteN,
    ])
  })

  it('arrivée vide : vérifier son fichier d’abord — jamais « telle quelle », qui la ferait arriver vide de nouveau', () => {
    expect(peutFaire([ligne({ raison: 'vide', octets: 0 })])).toEqual([
      `Vérifie ton fichier (qu’il s’ouvre et ne soit pas vide), puis renvoie-le — ${OU}.`, reste1,
    ])
    expect(peutFaire([ligne({ raison: 'vide', octets: 0 }), ligne({ raison: 'vide', octets: 0 })])).toEqual([
      `Vérifie tes fichiers (qu’ils s’ouvrent et ne soient pas vides), puis renvoie-les — ${OU}.`, resteN,
    ])
    expect(peutFaire([ligne({ raison: 'vide', octets: 0 })]).join(' ')).not.toMatch(/telle quelle/)
  })

  it('mêlées : chacune sa consigne, puis où les renvoyer', () => {
    expect(peutFaire([ligne(), ligne({ raison: 'depot', octets: null }), ligne({ raison: 'vide', octets: 0 })])).toEqual([
      `Celle refusée à son format ou à son poids : renvoie-la en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${BORNE}.`,
      'Celle dont le dépôt a échoué : ce n’est pas de ton fait, renvoie-la telle quelle.',
      'Celle arrivée vide : vérifie ton fichier (qu’il s’ouvre et ne soit pas vide) avant de le renvoyer.',
      `Renvoie-les ${OU}.`,
      PHOTO_HEIC_AU_CLIENT,
      pasUnePiece,
      resteN,
    ])
    expect(peutFaire([
      ligne({ raison: 'taille' }), ligne({ raison: 'taille' }), ligne({ raison: 'depot' }), ligne({ raison: 'depot' }),
      ligne({ raison: 'vide', octets: 0 }), ligne({ raison: 'vide', octets: 0 }),
    ])).toEqual([
      `Celles refusées à leur format ou à leur poids : renvoie-les en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${BORNE} chacune.`,
      'Celles dont le dépôt a échoué : ce n’est pas de ton fait, renvoie-les telles quelles.',
      'Celles arrivées vides : vérifie tes fichiers (qu’ils s’ouvrent et ne soient pas vides) avant de les renvoyer.',
      `Renvoie-les ${OU}.`,
      resteN,
    ])
    // Deux raisons seulement : le groupe absent ne se dit pas.
    expect(peutFaire([ligne({ raison: 'depot' }), ligne({ raison: 'vide', octets: 0 })])).toEqual([
      'Celle dont le dépôt a échoué : ce n’est pas de ton fait, renvoie-la telle quelle.',
      'Celle arrivée vide : vérifie ton fichier (qu’il s’ouvre et ne soit pas vide) avant de le renvoyer.',
      `Renvoie-les ${OU}.`,
      resteN,
    ])
    expect(peutFaire([])).toEqual([])
  })

  // PATIENT-DOC-Q1 (A) : une pièce jointe dont la lecture porte un numéro de sécurité sociale ne se renvoie pas ; lue d'avance, la
  // raison ne fait pas rejeter la lecture, et sa phrase vient après celle du bordereau.
  it('un numéro de sécurité sociale lu : ne pas la renvoyer, et ce qui reste à faire d’un document à son nom', () => {
    // PATIENT-DOC-Q2 (D), 25/12/2026 : un document à son nom se renvoie une fois son numéro masqué.
    const fin = 'Une feuille de soins, une ordonnance ou un décompte de tes patients ne s’envoie jamais ici ; s’il est à ton nom '
      + '(un avis de cotisations, une attestation), masque ton numéro avant de le renvoyer.'
    expect(peutFaire([ligne({ raison: 'numero_de_securite_sociale' })])).toEqual([
      `Elle porte un numéro de sécurité sociale : ne la renvoie pas, elle peut porter des données de santé. ${fin}`,
    ])
    expect(peutFaire([ligne({ raison: 'numero_de_securite_sociale' }), ligne({ raison: 'numero_de_securite_sociale' })])).toEqual([
      `Elles portent un numéro de sécurité sociale : ne les renvoie pas, elles peuvent porter des données de santé. ${fin}`,
    ])
    const avecUnBordereau = peutFaire([ligne({ raison: 'bordereau' }), ligne({ raison: 'numero_de_securite_sociale' })])
    expect(avecUnBordereau).toHaveLength(2)
    expect(avecUnBordereau[0]).toMatch(/^Celle qui a la forme d’un bordereau/)
    expect(avecUnBordereau[1]).toBe(`Celle qui porte un numéro de sécurité sociale : ne la renvoie pas, elle peut porter des données de santé. ${fin}`)
    // Avec une pièce jointe à renvoyer : sa consigne d'abord, sans compter celle qui porte le numéro.
    const avecUneAutre = peutFaire([ligne({ raison: 'depot' }), ligne({ raison: 'numero_de_securite_sociale' })])
    expect(avecUneAutre[0]).toBe(`Ce n’est pas de ton fait : renvoie-la telle quelle — ${OU}.`)
    expect(avecUneAutre[1]).toMatch(/^Celle qui porte un numéro de sécurité sociale/)
    expect(avecUneAutre.at(-1)).toBe(reste1)
    expect(lignesDuClient([{ jour: '2026-12-24', raison: 'numero_de_securite_sociale', octets: 4120 }]))
      .toEqual([{ jour: '2026-12-24', raison: 'numero_de_securite_sociale', octets: 4120 }])
  })

  it('l’adresse lue est NOMMÉE à la place de « la même adresse », dans chaque phrase qui dit où renvoyer — et nulle part ailleurs', () => {
    const ou = `dans « Déposer des fichiers », ci-dessus, ou par e-mail, à ${ADRESSE}`
    expect(ouRenvoyer(ADRESSE)).toBe(ou)
    expect(ouRenvoyer(null)).toBe(OU)
    expect(ceQueTuPeuxFaire([ligne({ raison: 'taille' })], ADRESSE, true)).toEqual([
      `Pour qu’elle arrive, renvoie-la en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous ${BORNE} — ${ou}.`, reste1,
    ])
    expect(ceQueTuPeuxFaire([ligne({ raison: 'depot', octets: null }), ligne({ raison: 'depot' })], ADRESSE, true)).toEqual([
      `Ce n’est pas de ton fait : renvoie-les telles quelles — ${ou}.`, resteN,
    ])
    expect(ceQueTuPeuxFaire([ligne({ raison: 'vide', octets: 0 })], ADRESSE, true)).toEqual([
      `Vérifie ton fichier (qu’il s’ouvre et ne soit pas vide), puis renvoie-le — ${ou}.`, reste1,
    ])
    // Mêlées : la phrase commune, et elle seule, dit où.
    const melees = ceQueTuPeuxFaire([ligne(), ligne({ raison: 'depot', octets: null })], ADRESSE, true)
    expect(melees).toContain(`Renvoie-les ${ou}.`)
    for (const cas of [[ligne()], [ligne(), ligne({ raison: 'depot' }), ligne({ raison: 'vide', octets: 0 })]]) {
      const phrases = ceQueTuPeuxFaire(cas, ADRESSE, true)
      expect(phrases.join(' ').split(ADRESSE)).toHaveLength(2)
      expect(phrases.join(' ')).not.toContain('la même adresse')
    }
    // Sans adresse, rien n'est inventé : les phrases d'avant, au caractère près.
    expect(ceQueTuPeuxFaire([ligne()], null, true).join(' ')).not.toMatch(/@/)
  })

  it('aucun texte montré au client ne parle comme le cabinet : ni onglet, ni « le client », ni vouvoiement', () => {
    const raisons: PieceJointeEcarteeDuClient['raison'][] = ['format', 'taille', 'depot', 'vide', 'bordereau', 'numero_de_securite_sociale']
    const textes = [ECARTEES_EN_LECTURE, SI_LA_LECTURE_MANQUE, dOuEllesViennent(1), dOuEllesViennent(2), quandPourLeClient('2026-10-12'),
      titreDuSignalement(1), titreDuSignalement(2),
      ...raisons.flatMap((r) => [phraseDeLaRaison({ raison: r, octets: r === 'vide' ? 0 : 4120 }), phraseDeLaRaison({ raison: r, octets: null })])]
    // Toutes les combinaisons de zéro, une ou deux lignes de chaque raison.
    for (const n of [0, 1, 2]) for (const t of [0, 1, 2]) for (const d of [0, 1, 2]) for (const v of [0, 1, 2]) for (const b of [0, 1, 2]) for (const s of [0, 1, 2]) {
      const lignes = [
        ...Array.from({ length: b }, () => ligne({ raison: 'bordereau' })),
        ...Array.from({ length: s }, () => ligne({ raison: 'numero_de_securite_sociale' })),
        ...Array.from({ length: n }, () => ligne()), ...Array.from({ length: t }, () => ligne({ raison: 'taille' })),
        ...Array.from({ length: d }, () => ligne({ raison: 'depot', octets: null })),
        ...Array.from({ length: v }, () => ligne({ raison: 'vide', octets: 0 })),
      ]
      textes.push(...peutFaire(lignes), ...ceQueTuPeuxFaire(lignes, ADRESSE, true))
    }
    for (const texte of textes) expect(motsDuCabinet(texte), texte).toEqual([])
    // Le garde des ventes laisse passer « le client », qu'il réserve à l'ACHETEUR : ici, il n'y a pas d'acheteur, et le mot
    // ne désignerait que le titulaire — aucun texte ne le porte.
    for (const texte of textes) expect(texte, texte).not.toMatch(/\bclients?\b/i)
    // Et les deux règles voient ce qu'elles gardent : la phrase de l'onglet Accès nomme un onglet, celle de l'onglet
    // Justificatifs nomme « le client ».
    expect(motsDuCabinet(ceQueDitLaCollecte(false, false)).length).toBeGreaterThan(0)
    expect(cabinet.ceQueLeCabinetPeutFaire([{ raison: 'format' }])).toMatch(/\bclients?\b/i)
  })
})

describe('l’accueil du client (ligne 22.94) : une ligne qui signale et renvoie à « Mes pièces »', () => {
  it('les phrases neuves sont celles du client, et renvoient à « Mes pièces » sans rien dire de la carte', () => {
    for (const texte of [VOIR_DANS_MES_PIECES, ACCUEIL_VERIFICATION_IMPOSSIBLE]) {
      expect(motsDuCabinet(texte), texte).toEqual([])
      expect(texte, texte).toContain('« Mes pièces »')
      expect(texte, texte).not.toMatch(/\bclients?\b/i)
    }
    // Ni raison, ni jour, ni poids, ni adresse : la carte de « Mes pièces » les dit.
    expect(ACCUEIL_VERIFICATION_IMPOSSIBLE).not.toMatch(/\d|@|format|taille|vide/)
    // La vérification manquée ne se confond ni avec le signalement ni avec un vide : elle dit qu'elle n'a pas pu se faire.
    expect(ACCUEIL_VERIFICATION_IMPOSSIBLE).toMatch(/n’ont pas pu être vérifiées/)
    expect(ACCUEIL_VERIFICATION_IMPOSSIBLE).not.toBe(titreDuSignalement(1))
  })

  it('la lecture s’écrit UNE fois : un seul `.rpc(` de la fonction dans la source, et il est dans le crochet partagé', () => {
    const racine = new URL('../', import.meta.url)
    const trouves: string[] = []
    const parcourir = (dossier: URL, prefixe: string) => {
      for (const entree of readdirSync(dossier, { withFileTypes: true })) {
        if (entree.name === 'test') continue
        const suivant = new URL(`${entree.name}${entree.isDirectory() ? '/' : ''}`, dossier)
        if (entree.isDirectory()) { parcourir(suivant, `${prefixe}${entree.name}/`); continue }
        if (!/\.tsx?$/.test(entree.name) || /\.test\.tsx?$/.test(entree.name)) continue
        // Les commentaires citent l'appel (« lireLesEcarteesDuClient(supabase.rpc('…') ») : seules les lignes de code comptent.
        const code = readFileSync(suivant, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
        if (/rpc\(\s*'pieces_jointes_ecartees_du_client'/.test(code)) trouves.push(`${prefixe}${entree.name}`)
      }
    }
    parcourir(racine, '')
    expect(trouves).toEqual(['lib/piecesJointesEcarteesClientLecture.ts'])
    // Et les deux écrans du client l'appellent par ce crochet — sur le dossier affiché quand l'accès lit le dossier entier, sans
    // appel sinon (B6b, seconde partie : sous B6c, la fonction passe à « Dossier »).
    for (const ecran of ['../pages/ClientHome.tsx', '../pages/ClientUpload.tsx']) {
      expect(readFileSync(new URL(ecran, import.meta.url), 'utf8'), ecran).toMatch(/useEcarteesDuClient\(dossierEntier \? dossierId : null\)/)
    }
  })
})

describe('la phrase de l’onglet Accès sur la collecte (S229-Q5) : ce que la base ouvre, aux deux états du drapeau', () => {
  const arrivent = `Les pièces jointes reçues — en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, de ${BORNE} au plus chacune — arrivent directement en pièces à valider.`
  const ecartees = 'Celle qui n’est pas déposée — d’un autre format, plus lourde, arrivée vide, dont le dépôt a échoué, ou qui a la forme d’un bordereau de télétransmission, qui porte des noms de patients — se dit dans l’onglet Justificatifs, sans son nom'

  it('drapeau baissé : les cinq raisons et l’onglet Justificatifs, et rien du client', () => {
    expect(ceQueDitLaCollecte(false, false)).toBe(`${arrivent} ${ecartees}.`)
    expect(ceQueDitLaCollecte(false, false)).not.toMatch(/Mes pièces/)
  })

  it('drapeau levé : et ce que l’accès « Dossier » lit dans « Mes pièces », sur quelle durée, sans nom (B6c, 297)', () => {
    expect(ceQueDitLaCollecte(true, false)).toBe(`${arrivent} ${ecartees} ; tout accès client qui porte « Dossier » la voit aussi dans `
      + '« Mes pièces » pendant 90 jours : le jour, la raison et le poids, jamais le nom.')
  })

  // PATIENT-DOC-Q1 (A) : le drapeau du refus d'un numéro de sécurité sociale lu, levé, nomme la sixième raison ; baissé, la phrase
  // d'hier, au caractère près (les deux tests ci-dessus).
  it('le refus d’un numéro de sécurité sociale levé : la sixième raison nommée, dans les deux états de la lecture du client', () => {
    const avecLeNumero = ecartees.replace(' — se dit dans', ', ou dont la lecture porte un numéro de sécurité sociale — se dit dans')
    expect(avecLeNumero).not.toBe(ecartees)
    expect(ceQueDitLaCollecte(false, true)).toBe(`${arrivent} ${avecLeNumero}.`)
    expect(ceQueDitLaCollecte(true, true)).toBe(`${arrivent} ${avecLeNumero} ; tout accès client qui porte « Dossier » la voit aussi dans `
      + '« Mes pièces » pendant 90 jours : le jour, la raison et le poids, jamais le nom.')
  })

  it('la phrase de l’onglet est celle de l’état d’aujourd’hui', () => {
    expect(CE_QUE_DIT_LA_COLLECTE).toBe(ceQueDitLaCollecte(ECARTEES_DU_CLIENT_EXPORTEES, REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE))
    // Baissé, la phrase d'hier : le drapeau ne change rien tant qu'il l'est.
    expect(REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE).toBe(false)
    expect(CE_QUE_DIT_LA_COLLECTE).toBe(ceQueDitLaCollecte(ECARTEES_DU_CLIENT_EXPORTEES, false))
  })
})

describe('le drapeau dit ce que porte l’export', () => {
  it('ECARTEES_DU_CLIENT_EXPORTEES si et seulement si l’export porte la fonction — et alors, sa forme est celle qu’on lit', () => {
    const exportee = fichiersDuSchema().some((f) => /create\s+(or\s+replace\s+)?function\s+public\.pieces_jointes_ecartees_du_client\(/i.test(f.texte))
    expect(exportee, 'ECARTEES_DU_CLIENT_EXPORTEES ne dit plus ce que porte l’export').toBe(ECARTEES_DU_CLIENT_EXPORTEES)
    if (!exportee) return
    const sql = derniereDefinitionSql('pieces_jointes_ecartees_du_client')
    // Le paramètre que l'écran envoie, une seule valeur en retour.
    expect(sql).toMatch(/pieces_jointes_ecartees_du_client\(p_dossier_id uuid\) returns jsonb/)
    // L'accès qui porte « Dossier » (B6c, 297) — et le cabinet.
    expect(sql).toContain("public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')")
    // La fenêtre que l'écran dit.
    expect(sql).toContain(`e.recue_le >= now() - interval '${JOURS_DE_LA_LECTURE_DU_CLIENT} days'`)
    // Les trois champs que `lignesDuClient` lit, et eux seuls ; le jour à Paris.
    expect([...sql.matchAll(/'(\w+)', \(?e\./g)].map((m) => m[1])).toEqual(['jour', 'raison', 'octets'])
    expect(sql).toContain("'jour', (e.recue_le at time zone 'Europe/Paris')::date")
    expect(sql).toContain('order by e.recue_le desc, e.id')
    expect(sql).toContain("'[]'::jsonb")
    const SCHEMA = new URL('../../supabase/schema/', import.meta.url)
    const noms = readdirSync(SCHEMA).filter((nom) => /^\d{14}_pieces_jointes_ecartees_au_client\.sql$/.test(nom))
    expect(noms, 'la migration pieces_jointes_ecartees_au_client doit être UNE dans l’export').toHaveLength(1)
    const migration = readFileSync(new URL(noms[0], SCHEMA), 'utf8')
    expect(migration).toContain('revoke execute on function public.pieces_jointes_ecartees_du_client(uuid) from public, anon;')
    expect(migration).toContain('grant execute on function public.pieces_jointes_ecartees_du_client(uuid) to authenticated;')
    // La table reste fermée au client : la migration ne pose aucune policy.
    expect(migration).not.toMatch(/create policy/i)
  })
})

describe('le bordereau de télétransmission (BOR6) : lu, dit, et jamais à renvoyer par e-mail', () => {
  const BORDEREAU = () => ligne({ raison: 'bordereau' })
  const PHRASE_UNE = 'Elle a la forme d’un bordereau de télétransmission : ne la renvoie pas par e-mail, elle porte des noms de patients. '
    + 'Pour en importer les totaux, ouvre « Ma banque », section « Facturé à l’assurance maladie » : le fichier y est lu sur ton appareil '
    + 'sans être envoyé ; ou remets-le à ton cabinet de la main à la main. '
    + 'Un bordereau ne se photographie pas : enregistre-le en PDF depuis ton logiciel de télétransmission.'

  it('une ligne de cette raison se lit — elle faisait rejeter toute la lecture avant BOR6', () => {
    expect(lignesDuClient([{ jour: '2026-11-20', raison: 'bordereau', octets: 4120 }, { jour: '2026-11-19', raison: 'format', octets: 1 }]))
      .toEqual([{ jour: '2026-11-20', raison: 'bordereau', octets: 4120 }, { jour: '2026-11-19', raison: 'format', octets: 1 }])
    expect(lectureDesEcarteesDuClient({ data: [{ jour: '2026-11-20', raison: 'bordereau', octets: 4120 }], error: null }).complete).toBe(true)
  })

  it('seul : ni « renvoie », ni la liste qui ne sait pas — l’import dans « Ma banque », ou remis de la main à la main', () => {
    expect(peutFaire([BORDEREAU()])).toEqual([PHRASE_UNE])
    expect(peutFaire([BORDEREAU(), BORDEREAU()])[0]).toMatch(/^Elles ont la forme .* ne les renvoie pas par e-mail, elles portent/)
    expect(ceQueTuPeuxFaire([BORDEREAU()], ADRESSE, true).join(' ')).not.toContain(ADRESSE)
  })

  // MES-PIECES-LISTE#1 (relecture adverse du 26/12/2026) : sans le renvoi (`renvoiAMaBanque` faux), ni la section ni « ouvre ».
  it('sans le renvoi à « Ma banque » : remis de la main à la main, ou « Ma banque » à demander, comme la consigne sous le dépôt', () => {
    expect(ceQueTuPeuxFaire([BORDEREAU()], null, false)).toEqual([
      'Elle a la forme d’un bordereau de télétransmission : ne la renvoie pas par e-mail, elle porte des noms de patients. '
      + 'Pour en importer les totaux, remets-le à ton cabinet de la main à la main, ou demande-lui d’ouvrir « Ma banque ». '
      + 'Un bordereau ne se photographie pas : enregistre-le en PDF depuis ton logiciel de télétransmission.',
    ])
    // Les autres raisons ne nomment jamais « Ma banque » : le renvoi ne les change pas.
    const autres = [ligne({ raison: 'depot', octets: null }), ligne({ raison: 'taille' })]
    expect(ceQueTuPeuxFaire(autres, ADRESSE, false)).toEqual(ceQueTuPeuxFaire(autres, ADRESSE, true))
    expect(motsDuCabinet(ceQueTuPeuxFaire([BORDEREAU(), BORDEREAU()], null, false).join(' '))).toEqual([])
  })

  it('mêlé aux autres : leurs consignes d’abord, sans le compter, puis la sienne', () => {
    const autres = [ligne({ raison: 'depot', octets: null })]
    const phrases = peutFaire([BORDEREAU(), ...autres])
    const attendues = peutFaire(autres)
    expect(phrases.slice(0, attendues.length - 1)).toEqual(attendues.slice(0, -1))
    expect(phrases.at(-2)).toMatch(/^Celle qui a la forme d’un bordereau de télétransmission : ne la renvoie pas par e-mail/)
    expect(phrases.at(-1)).toBe(attendues.at(-1))
  })
})
