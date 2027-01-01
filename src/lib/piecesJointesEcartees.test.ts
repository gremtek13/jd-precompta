import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { poids, TAILLE_MAX_PIECE } from './bornesStockage'
import {
  CE_QUE_FAIT_LA_MARQUE, ceQueLeCabinetPeutFaire, libelleDuGeste, PHOTO_HEIC_AU_CABINET, phraseDeLaLigneVue, phraseDeLaRaison, quandRecue,
  rangerLesEcarts, REFUS_DE_MARQUER, refusDeMarquerVues, SANS_LISTE_EN_COURS, SANS_LISTE_PARTIELLE, titreDuSignalement,
} from './piecesJointesEcartees'
import type { PieceJointeEcartee } from './types'
import { indiceSql } from '../test/schema'

// CE QUE L'ONGLET JUSTIFICATIFS DIT D'UNE PIÈCE JOINTE ÉCARTÉE (ligne 22.7) : combien, quand, pourquoi, ce que le cabinet
// peut faire — jamais un nom —, et les refus de `marquer_pieces_jointes_vues` redits avant le clic, sous les mots de la
// migration. Le module est confronté au TEXTE de la migration et à celui de receive-email, qui écrit la table : la clé
// d'idempotence, les raisons, les messages. Données FICTIVES.

// La migration se cherche dans l'export par son NOM, jamais par sa version : préparée, elle porte une version
// provisoire, que l'application lui remplace (comme `bornes_du_stockage`, src/test/bornesStockage.ts).
const SCHEMA = new URL('../../supabase/schema/', import.meta.url)
const NOMS_DE_LA_MIGRATION = readdirSync(SCHEMA).filter((nom) => /^\d{14}_pieces_jointes_ecartees\.sql$/.test(nom))
if (NOMS_DE_LA_MIGRATION.length !== 1) {
  throw new Error(`la migration pieces_jointes_ecartees doit être UNE dans l'export : ${NOMS_DE_LA_MIGRATION.length} trouvée(s)`)
}
const MIGRATION = readFileSync(new URL(NOMS_DE_LA_MIGRATION[0], SCHEMA), 'utf8')
// La troisième raison et le poids inconnu (ligne 22.8), de même par son nom.
const NOMS_DU_DEPOT = readdirSync(SCHEMA).filter((nom) => /^\d{14}_pieces_jointes_ecartees_depot\.sql$/.test(nom))
if (NOMS_DU_DEPOT.length !== 1) {
  throw new Error(`la migration pieces_jointes_ecartees_depot doit être UNE dans l'export : ${NOMS_DU_DEPOT.length} trouvée(s)`)
}
const MIGRATION_DEPOT = readFileSync(new URL(NOMS_DU_DEPOT[0], SCHEMA), 'utf8')
// La quatrième raison et le poids de zéro (ligne 22.91), de même par son nom.
const NOMS_DU_VIDE = readdirSync(SCHEMA).filter((nom) => /^\d{14}_pieces_jointes_ecartees_vide\.sql$/.test(nom))
if (NOMS_DU_VIDE.length !== 1) {
  throw new Error(`la migration pieces_jointes_ecartees_vide doit être UNE dans l'export : ${NOMS_DU_VIDE.length} trouvée(s)`)
}
const MIGRATION_VIDE = readFileSync(new URL(NOMS_DU_VIDE[0], SCHEMA), 'utf8')
const MIGRATION_BORDEREAU = readFileSync(new URL('../../supabase/schema/20261121195200_pieces_jointes_ecartees_bordereau.sql', import.meta.url), 'utf8')
// La sixième raison (PATIENT-DOC-Q1 (A)), préparée, pas appliquée : la préparée 71.
const MIGRATION_NUMEROS = readFileSync(new URL('../../supabase/preparees/20261224120000_pieces_jointes_ecartees_numero_de_securite_sociale.sql', import.meta.url), 'utf8')
const RECEIVE_EMAIL = readFileSync(new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')
// Les retours de 249 (BOR6) et de la 71, qui se jouent à rebours (prep-71#1, 01/01/2027).
const RETOUR_BORDEREAU = readFileSync(new URL('../../supabase/preparees/retour/20261121120100_retour_pieces_jointes_ecartees_bordereau.sql', import.meta.url), 'utf8')
const RETOUR_NUMEROS = readFileSync(new URL('../../supabase/preparees/retour/20261224120100_retour_pieces_jointes_ecartees_numero_de_securite_sociale.sql', import.meta.url), 'utf8')

const D = 'd1'
const ecart = (o: Partial<PieceJointeEcartee> = {}): PieceJointeEcartee => ({
  id: 'x1', dossier_id: D, recue_le: '2026-10-12T12:03:00+00:00', raison: 'format', octets: 4120, empreinte: 'a'.repeat(64),
  vue_le: null, vue_par: null, ...o,
})
const lue = (lignes: PieceJointeEcartee[], complete = true) => ({ lignes, complete, motif: complete ? null : '1 ligne lue sur 2 annoncées' })

// Un test de date choisit son fuseau (CLAUDE.md) : l'heure d'un instant est celle de qui regarde.
let fuseau: string | undefined
beforeEach(() => { fuseau = process.env.TZ; process.env.TZ = 'Europe/Paris' })
afterEach(() => { process.env.TZ = fuseau })

describe('pourquoi, quand, combien — sans nom', () => {
  it('le format, avec son poids ; la taille face à la borne de 20 Mo, à l’octet quand une décimale les confondrait', () => {
    expect(phraseDeLaRaison({ raison: 'format', octets: 4120 })).toBe('format non pris en charge (4\u00a0Ko)')
    expect(phraseDeLaRaison({ raison: 'format', octets: 830 })).toBe('format non pris en charge (830\u00a0octets)')
    expect(phraseDeLaRaison({ raison: 'taille', octets: 26_214_400 })).toBe('au-delà des 20\u00a0Mo qu’une pièce peut peser (25\u00a0Mo)')
    expect(phraseDeLaRaison({ raison: 'taille', octets: 27_000_000 })).toBe('au-delà des 20\u00a0Mo qu’une pièce peut peser (25,7\u00a0Mo)')
    // 20 Mio et un octet se liraient « 20 Mo » : tout se dit alors à l'octet (espace fine insécable entre les milliers).
    // Le poids et son unité se tiennent par une espace insécable (bornesStockage.ts : une coupure n'y passe pas).
    expect(phraseDeLaRaison({ raison: 'taille', octets: TAILLE_MAX_PIECE + 2 }))
      .toBe('au-delà des 20\u202f971\u202f520\u00a0octets qu’une pièce peut peser (20\u202f971\u202f522\u00a0octets)')
    // La borne et un octet : le « au moins » de la réception, qui arrête sa lecture à la borne sans connaître le poids
    // (relecture de sécurité du 19/12/2026) — dit sans chiffre, jamais un poids inventé.
    expect(phraseDeLaRaison({ raison: 'taille', octets: TAILLE_MAX_PIECE + 1 })).toBe('au-delà des 20\u00a0Mo qu’une pièce peut peser')
    expect(poids(TAILLE_MAX_PIECE)).toBe('20\u00a0Mo')
  })

  it('quand : le jour et l’heure de qui regarde ; une valeur illisible se rend telle quelle', () => {
    expect(quandRecue('2026-10-12T12:03:00+00:00')).toBe('le 12/10/2026 à 14 h 03')
    expect(quandRecue('2026-12-31T23:30:00+00:00')).toBe('le 01/01/2027 à 0 h 30')
    process.env.TZ = 'America/New_York'
    expect(quandRecue('2026-10-12T12:03:00+00:00')).toBe('le 12/10/2026 à 8 h 03')
    expect(quandRecue('pas une date')).toBe('pas une date')
  })

  it('combien, et ce que le cabinet peut faire : les formats, la borne, l’adresse de collecte ou « Mes pièces »', () => {
    expect(titreDuSignalement(1)).toBe('1 pièce jointe reçue par e-mail n’a pas été déposée')
    expect(titreDuSignalement(3)).toBe('3 pièces jointes reçues par e-mail n’ont pas été déposées')
    expect(ceQueLeCabinetPeutFaire([ecart()])).toBe('Le client croit l’avoir envoyée : demandez-lui de la renvoyer en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20\u00a0Mo — à l’adresse de collecte du dossier ou dans « Mes pièces ». ' + PHOTO_HEIC_AU_CABINET)
    expect(ceQueLeCabinetPeutFaire([ecart(), ecart({ raison: 'taille', octets: TAILLE_MAX_PIECE + 1 })]))
      .toMatch(/^Le client croit les avoir envoyées : demandez-lui de les renvoyer en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20\u00a0Mo chacune/)
    expect(libelleDuGeste(1)).toBe('Marquer comme vue')
    expect(libelleDuGeste(2)).toBe('Marquer comme vues')
    expect(CE_QUE_FAIT_LA_MARQUE).toMatch(/pour personne du cabinet/)
    expect(phraseDeLaLigneVue(ecart({ vue_le: '2026-10-13T07:00:00+00:00', vue_par: 'u1' })))
      .toBe('le 12/10/2026 à 14 h 03 — format non pris en charge (4\u00a0Ko) ; vue le 13/10/2026')
  })

  it('range : celles du dossier, non vues d’abord, chacune des plus récentes aux plus anciennes, l’identifiant départageant', () => {
    const lignes = [
      ecart({ id: 'b', recue_le: '2026-10-12T12:03:00+00:00' }),
      ecart({ id: 'a', recue_le: '2026-10-12T12:03:00+00:00' }),
      ecart({ id: 'recente', recue_le: '2026-10-13T06:00:00+00:00' }),
      ecart({ id: 'vue-ancienne', recue_le: '2026-09-01T08:00:00+00:00', vue_le: '2026-09-02T08:00:00+00:00', vue_par: 'u1' }),
      ecart({ id: 'vue-recente', recue_le: '2026-10-01T08:00:00+00:00', vue_le: '2026-10-02T08:00:00+00:00', vue_par: 'u1' }),
      ecart({ id: 'autre-dossier', dossier_id: 'd2', recue_le: '2026-10-13T09:00:00+00:00' }),
    ]
    const { aSignaler, dejaVues } = rangerLesEcarts(D, lignes)
    expect(aSignaler.map((e) => e.id)).toEqual(['recente', 'a', 'b'])
    expect(dejaVues.map((e) => e.id)).toEqual(['vue-recente', 'vue-ancienne'])
    // L'heure d'un instant compte, pas son libellé : la même minute écrite en deux fuseaux est une seule.
    const memes = rangerLesEcarts(D, [ecart({ id: 'z', recue_le: '2026-10-12T14:03:00+02:00' }), ecart({ id: 'y', recue_le: '2026-10-12T12:04:00+00:00' })])
    expect(memes.aSignaler.map((e) => e.id)).toEqual(['y', 'z'])
  })
})

describe('le dépôt qui a échoué (ligne 22.8) : pas du fait du client, son poids quand il est connu, rien d’inventé sinon', () => {
  const NBSP = '\u00a0'

  it('lue : son format et son poids allaient, et son poids se dit ; pas lue : le poids inconnu, ni poids ni format', () => {
    expect(phraseDeLaRaison({ raison: 'depot', octets: 4120 })).toBe(`le dépôt a échoué, alors que son format et son poids allaient (4${NBSP}Ko)`)
    expect(phraseDeLaRaison({ raison: 'depot', octets: 830 })).toBe(`le dépôt a échoué, alors que son format et son poids allaient (830${NBSP}octets)`)
    expect(phraseDeLaRaison({ raison: 'depot', octets: 2_621_440 })).toBe(`le dépôt a échoué, alors que son format et son poids allaient (2,5${NBSP}Mo)`)
    const inconnu = phraseDeLaRaison({ raison: 'depot', octets: null })
    expect(inconnu).toBe('le dépôt a échoué avant toute lecture de la pièce jointe (poids inconnu)')
    // Rien d'inventé : aucun chiffre, aucune unité, aucun format prétendu bon.
    expect(inconnu).not.toMatch(/\d|octet|Ko|Mo|format/)
  })

  it('les deux autres raisons inchangées ; et sans poids — que la base refuse —, rien ne s’invente non plus', () => {
    expect(phraseDeLaRaison({ raison: 'format', octets: 4120 })).toBe(`format non pris en charge (4${NBSP}Ko)`)
    expect(phraseDeLaRaison({ raison: 'taille', octets: 27_000_000 })).toBe(`au-delà des 20${NBSP}Mo qu’une pièce peut peser (25,7${NBSP}Mo)`)
    expect(phraseDeLaRaison({ raison: 'format', octets: null })).toBe('format non pris en charge')
    expect(phraseDeLaRaison({ raison: 'taille', octets: null })).toBe(`au-delà des 20${NBSP}Mo qu’une pièce peut peser`)
  })

  it('ce que le cabinet peut faire : la renvoyer TELLE QUELLE, ce n’est pas de son fait ; mêlée aux autres, chacune sa consigne', () => {
    const ou = 'à l’adresse de collecte du dossier ou dans « Mes pièces »'
    const depot = (o: Partial<PieceJointeEcartee> = {}) => ecart({ raison: 'depot', octets: null, ...o })
    expect(ceQueLeCabinetPeutFaire([depot()])).toBe(
      `Le client croit l’avoir envoyée, et ce n’est pas de son fait si elle n’est pas arrivée : demandez-lui de la renvoyer telle quelle — ${ou}.`)
    expect(ceQueLeCabinetPeutFaire([depot(), depot({ octets: 4120 })])).toBe(
      `Le client croit les avoir envoyées, et ce n’est pas de son fait si elles ne sont pas arrivées : demandez-lui de les renvoyer telles quelles — ${ou}.`)
    expect(ceQueLeCabinetPeutFaire([ecart(), depot()])).toBe(
      `Le client croit les avoir envoyées : demandez-lui de renvoyer celle refusée à son format ou à son poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20${NBSP}Mo, `
      + `et telle quelle celle dont le dépôt a échoué (ce n’est pas de son fait) — ${ou}. ${PHOTO_HEIC_AU_CABINET}`)
    expect(ceQueLeCabinetPeutFaire([ecart(), ecart({ raison: 'taille', octets: TAILLE_MAX_PIECE + 1 }), depot(), depot({ octets: 12 })])).toBe(
      `Le client croit les avoir envoyées : demandez-lui de renvoyer celles refusées à leur format ou à leur poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20${NBSP}Mo chacune, `
      + `et telles quelles celles dont le dépôt a échoué (ce n’est pas de son fait) — ${ou}. ${PHOTO_HEIC_AU_CABINET}`)
  })

  it('l’historique d’une ligne vue, et le rangement : un dépôt échoué se range et se dit comme les autres', () => {
    expect(phraseDeLaLigneVue(ecart({ raison: 'depot', octets: null, vue_le: '2026-10-13T07:00:00+00:00', vue_par: 'u1' })))
      .toBe('le 12/10/2026 à 14 h 03 — le dépôt a échoué avant toute lecture de la pièce jointe (poids inconnu) ; vue le 13/10/2026')
    const { aSignaler } = rangerLesEcarts(D, [ecart({ id: 'f' }), ecart({ id: 'p', raison: 'depot', octets: null, recue_le: '2026-10-13T06:00:00+00:00' })])
    expect(aSignaler.map((e) => e.id)).toEqual(['p', 'f'])
  })
})

describe('la pièce jointe arrivée vide (ligne 22.91) : son poids de zéro, et la consigne de vérifier son fichier', () => {
  const NBSP = ' '
  const ou = 'à l’adresse de collecte du dossier ou dans « Mes pièces »'
  const vide = (o: Partial<PieceJointeEcartee> = {}) => ecart({ raison: 'vide', octets: 0, ...o })
  const depot = (o: Partial<PieceJointeEcartee> = {}) => ecart({ raison: 'depot', octets: null, ...o })

  it('« arrivée vide (0 octet) » ; un autre poids, que la base refuse, ne se dit pas, et zéro ne s’invente pas', () => {
    expect(phraseDeLaRaison({ raison: 'vide', octets: 0 })).toBe(`arrivée vide (0${NBSP}octet)`)
    expect(phraseDeLaRaison({ raison: 'vide', octets: null })).toBe('arrivée vide')
    expect(phraseDeLaRaison({ raison: 'vide', octets: 4120 })).toBe('arrivée vide')
    // Les trois autres raisons, inchangées.
    expect(phraseDeLaRaison({ raison: 'format', octets: 4120 })).toBe(`format non pris en charge (4${NBSP}Ko)`)
    expect(phraseDeLaRaison({ raison: 'taille', octets: 27_000_000 })).toBe(`au-delà des 20${NBSP}Mo qu’une pièce peut peser (25,7${NBSP}Mo)`)
    expect(phraseDeLaRaison({ raison: 'depot', octets: null })).toBe('le dépôt a échoué avant toute lecture de la pièce jointe (poids inconnu)')
  })

  it('seule : vérifier son fichier, puis la renvoyer — jamais « telle quelle », ni les formats ni la borne', () => {
    const une = ceQueLeCabinetPeutFaire([vide()])
    expect(une).toBe(`Le client croit l’avoir envoyée, mais elle est arrivée vide : demandez-lui de vérifier son fichier (qu’il s’ouvre et ne soit pas vide), puis de la renvoyer — ${ou}.`)
    const deux = ceQueLeCabinetPeutFaire([vide(), vide({ id: 'x2' })])
    expect(deux).toBe(`Le client croit les avoir envoyées, mais elles sont arrivées vides : demandez-lui de vérifier ses fichiers (qu’ils s’ouvrent et ne soient pas vides), puis de les renvoyer — ${ou}.`)
    for (const c of [une, deux]) expect(c).not.toMatch(/telles? quelles?|PDF|Mo|de son fait/)
  })

  it('mêlée aux autres raisons : chacune sa consigne, celles à renvoyer d’abord, puis celles à vérifier', () => {
    expect(ceQueLeCabinetPeutFaire([ecart(), vide()])).toBe(
      `Le client croit les avoir envoyées : demandez-lui de renvoyer celle refusée à son format ou à son poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20${NBSP}Mo, `
      + `et de vérifier le fichier de celle arrivée vide (qu’il s’ouvre et ne soit pas vide) avant de la renvoyer — ${ou}. ${PHOTO_HEIC_AU_CABINET}`)
    expect(ceQueLeCabinetPeutFaire([depot(), vide(), vide({ id: 'x2' })])).toBe(
      'Le client croit les avoir envoyées : demandez-lui de renvoyer telle quelle celle dont le dépôt a échoué (ce n’est pas de son fait), '
      + `et de vérifier les fichiers de celles arrivées vides (qu’ils s’ouvrent et ne soient pas vides) avant de les renvoyer — ${ou}.`)
    expect(ceQueLeCabinetPeutFaire([ecart(), ecart({ raison: 'taille', octets: TAILLE_MAX_PIECE + 1 }), depot(), vide()])).toBe(
      `Le client croit les avoir envoyées : demandez-lui de renvoyer celles refusées à leur format ou à leur poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20${NBSP}Mo chacune, `
      + 'et telle quelle celle dont le dépôt a échoué (ce n’est pas de son fait), '
      + `et de vérifier le fichier de celle arrivée vide (qu’il s’ouvre et ne soit pas vide) avant de la renvoyer — ${ou}. ${PHOTO_HEIC_AU_CABINET}`)
    // Sans pièce jointe vide, la phrase d'avant, au caractère près.
    expect(ceQueLeCabinetPeutFaire([ecart(), depot()])).toBe(
      `Le client croit les avoir envoyées : demandez-lui de renvoyer celle refusée à son format ou à son poids en PDF, JPEG, PNG ou CSV, un relevé bancaire aussi en OFX ou en QIF, et sous 20${NBSP}Mo, `
      + `et telle quelle celle dont le dépôt a échoué (ce n’est pas de son fait) — ${ou}. ${PHOTO_HEIC_AU_CABINET}`)
  })

  it('comptée dans le titre, rangée et dite dans l’historique comme les autres', () => {
    expect(titreDuSignalement([vide(), ecart({ id: 'x2' })].length)).toBe('2 pièces jointes reçues par e-mail n’ont pas été déposées')
    expect(phraseDeLaLigneVue(vide({ vue_le: '2026-10-13T07:00:00+00:00', vue_par: 'u1' })))
      .toBe(`le 12/10/2026 à 14 h 03 — arrivée vide (0${NBSP}octet) ; vue le 13/10/2026`)
    const { aSignaler, dejaVues } = rangerLesEcarts(D, [
      ecart({ id: 'f' }), vide({ id: 'v', recue_le: '2026-10-13T06:00:00+00:00' }),
      vide({ id: 'v-vue', vue_le: '2026-10-13T07:00:00+00:00', vue_par: 'u1' }),
    ])
    expect(aSignaler.map((e) => e.id)).toEqual(['v', 'f'])
    expect(dejaVues.map((e) => e.id)).toEqual(['v-vue'])
  })
})

describe('les refus de « Marquer comme vue », dits avant le clic', () => {
  it('rien ne se marque avant la lecture, ni sur une lecture partielle', () => {
    expect(refusDeMarquerVues({ dossierId: D, lecture: null, ids: ['x1'] })).toBe(SANS_LISTE_EN_COURS)
    expect(refusDeMarquerVues({ dossierId: D, lecture: lue([ecart()], false), ids: ['x1'] })).toBe(SANS_LISTE_PARTIELLE)
  })

  it('rang 2, aucune désignée ; rang 3, une pièce jointe d’un autre dossier ou inconnue ; sinon rien', () => {
    const lecture = lue([ecart(), ecart({ id: 'x2' }), ecart({ id: 'ailleurs', dossier_id: 'd2' })])
    expect(refusDeMarquerVues({ dossierId: D, lecture, ids: [] })).toBe(REFUS_DE_MARQUER.aucune)
    expect(refusDeMarquerVues({ dossierId: D, lecture, ids: ['x1', 'ailleurs'] })).toBe(REFUS_DE_MARQUER.autreDossier)
    expect(refusDeMarquerVues({ dossierId: D, lecture, ids: ['x1', 'inconnue'] })).toBe(REFUS_DE_MARQUER.autreDossier)
    expect(refusDeMarquerVues({ dossierId: D, lecture, ids: ['x1', 'x2'] })).toBeNull()
  })

  it('les mots sont ceux de la fonction de la migration, dans son ordre', () => {
    const corps = MIGRATION.slice(indiceSql(MIGRATION, 'create function public.marquer_pieces_jointes_vues'))
    const enSql = (t: string) => `'${t.replace(/'/g, "''")}'`
    const positions = [REFUS_DE_MARQUER.acces, REFUS_DE_MARQUER.aucune, REFUS_DE_MARQUER.autreDossier].map((t) => corps.indexOf(enSql(t)))
    expect(positions[0]).toBeGreaterThan(0)
    expect(positions[1]).toBeGreaterThan(positions[0])
    expect(positions[2]).toBeGreaterThan(positions[1])
  })
})

describe('la table, la fonction qui l’écrit et l’écran disent la même chose', () => {
  it('la clé d’idempotence de la migration est celle que vise l’écriture de receive-email', () => {
    expect(MIGRATION).toMatch(/constraint pieces_jointes_ecartees_une_fois unique \(dossier_id, empreinte\)/)
    expect(RECEIVE_EMAIL).toContain('{ onConflict: "dossier_id,empreinte", ignoreDuplicates: true }')
    expect(RECEIVE_EMAIL).toContain('.from("pieces_jointes_ecartees")')
  })

  it('les cinq raisons, et rien d’autre, des deux côtés : celle de 22.7 remplacée par celle de 22.8, puis de 22.91, puis de BOR6', () => {
    expect(MIGRATION).toMatch(/constraint pieces_jointes_ecartees_raison check \(raison in \('format', 'taille'\)\)/)
    expect(MIGRATION_DEPOT).toMatch(/drop constraint pieces_jointes_ecartees_raison;/i)
    expect(MIGRATION_DEPOT).toMatch(/add constraint pieces_jointes_ecartees_raison check \(raison in \('format', 'taille', 'depot'\)\)/)
    expect(MIGRATION_VIDE).toMatch(/drop constraint pieces_jointes_ecartees_raison;/i)
    expect(MIGRATION_VIDE).toMatch(/add constraint pieces_jointes_ecartees_raison check \(raison in \('format', 'taille', 'depot', 'vide'\)\)/)
    // En vigueur : la contrainte de `pieces_jointes_ecartees_bordereau` (BOR6), en production depuis le 21/11/2026.
    expect(MIGRATION_BORDEREAU).toMatch(/drop constraint pieces_jointes_ecartees_raison;/i)
    const enVigueur = /add constraint pieces_jointes_ecartees_raison check \(raison in \(([^)]*)\)\)/.exec(MIGRATION_BORDEREAU)
    const raisonsDeLaBase = [...(enVigueur?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1])
    expect(raisonsDeLaBase).toEqual(['format', 'taille', 'depot', 'vide', 'bordereau'])
    // La sixième (PATIENT-DOC-Q1 (A)), préparée : la préparée 71 remplace la contrainte par les cinq et elle, et rien d'autre.
    expect(MIGRATION_NUMEROS).toMatch(/drop constraint pieces_jointes_ecartees_raison;/i)
    const preparee = /add constraint pieces_jointes_ecartees_raison check \(raison in \(([^)]*)\)\)/.exec(MIGRATION_NUMEROS)
    const raisonsPreparees = [...(preparee?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1])
    expect(raisonsPreparees).toEqual([...raisonsDeLaBase, 'numero_de_securite_sociale'])
    expect(MIGRATION_NUMEROS).not.toMatch(/(drop|add) constraint pieces_jointes_ecartees_(octets|poids_connu)\b/i)
    const appels = [...RECEIVE_EMAIL.matchAll(/noterLaPieceJointeEcartee\(supabase, dossier\.id, email_id, fichier\.id, "(\w+)", ([\w.]+)\)/g)]
    // La fonction en écrit exactement autant, `bordereau` sous sa constante, levée le 22/11/2026 (BOR6R-Q1), et la sixième sous la
    // sienne, BAISSÉE tant que la préparée 71 n'est pas en base : écrite plus tôt, la base la refuserait (23514) et la pièce jointe
    // passerait pour un dépôt échoué.
    expect([...new Set(appels.map((m) => m[1]))].sort()).toEqual([...raisonsPreparees].sort())
    expect(RECEIVE_EMAIL).toContain('const BORDEREAUX_ECARTES_A_LA_RECEPTION = true')
    expect(RECEIVE_EMAIL.split('const NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION = false').length).toBe(2)
    const sixieme = appels.filter((m) => m[1] === 'numero_de_securite_sociale')
    expect(sixieme).toHaveLength(1)
    const sousLaConstante = RECEIVE_EMAIL.indexOf('        if (NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION) {\n')
    expect(sousLaConstante).toBeGreaterThan(0)
    expect(sixieme[0].index).toBeGreaterThan(sousLaConstante)
    expect(sixieme[0].index).toBeLessThan(RECEIVE_EMAIL.indexOf('        } else {\n          nbNumerosEcartesSansTrace++\n', sousLaConstante))
    // Chaque raison a sa phrase, et une consigne à elle (format et taille partagent la leur, le format y ajoutant la photo
    // d'iPhone en HEIC, 19/12/2026).
    for (const r of raisonsPreparees) {
      expect(phraseDeLaRaison({ raison: r as PieceJointeEcartee['raison'], octets: r === 'vide' ? 0 : TAILLE_MAX_PIECE + 1024 })).not.toBe('')
    }
    const consignes = raisonsPreparees.map((r) => ceQueLeCabinetPeutFaire([{ raison: r as PieceJointeEcartee['raison'] }]))
    expect(consignes[0]).toBe(`${consignes[1]} ${PHOTO_HEIC_AU_CABINET}`)
    expect(new Set(consignes.slice(1)).size).toBe(5)
  })

  it('les retours de 249 et de la 71 se jouent à rebours : chacun exige d’abord la liste exacte que pose sa migration (prep-71#1)', () => {
    // La 71 remplace la liste des cinq raisons de 249 par six : le retour de 249 joué sous elle effacerait la sixième sans un mot (et
    // receive-email ne consignerait plus la pièce jointe qui la porte), celui de la 71 joué après lui reposerait `bordereau`. Chaque
    // garde de tête lit donc la liste du jour et la veut exactement celle de sa migration, avant de compter les lignes de sa raison
    // et avant tout retrait ; le banc rejoue l'ordre (« suppose_en_production » de la 71, passe « rebours »).
    const exigee = (raisons: string[]) => `  if liste is distinct from 'CHECK ((raison = ANY (ARRAY[${raisons.map((r) => `''${r}''::text`).join(', ')}])))' then\n`
      + '    raise exception '
    const lecture = "  select pg_get_constraintdef(k.oid) into liste from pg_constraint k\n"
      + "   where k.conrelid = 'public.pieces_jointes_ecartees'::regclass and k.conname = 'pieces_jointes_ecartees_raison';\n"
    const cinq = ['format', 'taille', 'depot', 'vide', 'bordereau']
    for (const [retour, raisons, compte] of [
      [RETOUR_BORDEREAU, cinq, "where raison = 'bordereau';"],
      [RETOUR_NUMEROS, [...cinq, 'numero_de_securite_sociale'], "where raison = 'numero_de_securite_sociale';"],
    ] as const) {
      const garde = retour.slice(retour.indexOf('do $garde$'), retour.indexOf('$garde$;'))
      expect(retour.indexOf('do $garde$')).toBeGreaterThan(0)
      expect(retour.indexOf('do $garde$')).toBeLessThan(retour.indexOf('\nalter table'))
      expect(garde.indexOf(lecture + exigee([...raisons]))).toBeGreaterThan(0)
      expect(garde.indexOf(exigee([...raisons]))).toBeLessThan(garde.indexOf(compte))
    }
    // Les listes exigées sont celles que posent 249 et la 71, au texte près de leur migration.
    expect(MIGRATION_BORDEREAU).toContain(`check (raison in (${cinq.map((r) => `'${r}'`).join(', ')}));`)
    expect(MIGRATION_NUMEROS).toContain(`check (raison in (${[...cinq, 'numero_de_securite_sociale'].map((r) => `'${r}'`).join(', ')}));`)
    // L'ordre se dit là où le cabinet le lit : l'en-tête de la 71, son retour, et receive-email.
    expect(MIGRATION_NUMEROS).toContain('AVANT le retour de 249 (BOR6), qui se refuse tant qu\'elle est en base')
    expect(RETOUR_NUMEROS).toContain('Il se colle AVANT le retour de 249 (BOR6)')
    expect(RECEIVE_EMAIL).toContain('la préparée 71\n// en base, ce retour vient après le sien')
  })

  it('le poids : lu pour le format et la taille ; pour un dépôt échoué, inconnu AVANT la lecture, le poids lu après ; zéro pour la vide', () => {
    // La base : le poids admis inconnu pour la raison `depot` seule, zéro refusé partout (la contrainte de 22.7 tient).
    expect(MIGRATION_DEPOT).toMatch(/alter column octets drop not null;/i)
    expect(MIGRATION_DEPOT).toMatch(/add constraint pieces_jointes_ecartees_poids_connu check \(octets is not null or raison = 'depot'\);/)
    expect(MIGRATION_DEPOT).not.toMatch(/(drop|add) constraint pieces_jointes_ecartees_octets\b/i)
    expect(MIGRATION).toMatch(/constraint pieces_jointes_ecartees_octets check \(octets > 0\)/)
    // Puis (ligne 22.91) la règle du poids, raison par raison, sous le même nom : zéro pour la vide et pour elle seule ; la
    // contrainte du poids connu n'est pas touchée — le null reste réservé au dépôt échoué.
    expect(MIGRATION_VIDE).toMatch(/drop constraint pieces_jointes_ecartees_octets;/i)
    expect(MIGRATION_VIDE).toMatch(
      /add constraint pieces_jointes_ecartees_octets check \(case when raison = 'vide' then octets = 0 else octets > 0 end\);/)
    expect(MIGRATION_VIDE).not.toMatch(/(drop|add) constraint pieces_jointes_ecartees_poids_connu\b/i)
    // La fonction : chaque appel, dans l'ordre du fichier — deux pertes avant toute lecture, au poids inconnu ; la vide, au
    // poids zéro, sitôt téléchargée ; le format et la taille, au poids téléchargé ; quatre pertes après la lecture, au
    // poids lu (l'exception aussi : inconnu si elle est venue avant). Le bordereau deux fois, au poids téléchargé : sa couche de
    // texte (un PDF), puis, après le doublon, la lecture d'extract-piece (une photo, un PDF numérisé : BOR6, troisième partie),
    // avant le stockage. Le numéro de sécurité sociale (PATIENT-DOC-Q1 (A)), juste après, au poids téléchargé, sous sa constante.
    // Depuis le 19/12/2026, un échec PASSAGER (`echecPassager`) ne se consigne qu'à la dernière tentative de Resend, sous le
    // poids qu'il reçoit : il compte ici sous `passager`, à la même règle du poids qu'un dépôt échoué. Depuis RECEP-PASSAGER-Q1 (A)
    // (27/12/2026), deux de plus après le doublon, au poids lu : le compte des lectures du jour illisible, puis la lecture
    // qu'extract-piece dit passagère — rien ne se dépose, Resend rejoue. Depuis RECEP-BUDGET-Q1 (A) (28/12/2026), une de plus entre
    // elles, au poids lu : trop peu de temps pour lancer la lecture, le même chemin (la lecture abandonnée rejoint celui de la panne).
    const appels = [...RECEIVE_EMAIL.matchAll(
      /(?:noterLaPieceJointeEcartee\(supabase, dossier\.id, email_id, fichier\.id, "(\w+)"|echecPassager\(fichier\.id()), ([\w.]+)\)/g)]
      .map((m) => Object.assign(m, { 1: m[1] ?? 'passager' }))
    // Depuis EDGE-Q2 (02/12/2026), une perte de plus en tête, au poids inconnu : la réservation de la pièce jointe qui ne
    // répond pas, sous la constante `RECEPTIONS_RESERVEES_EN_BASE` — un échec passager depuis le 19/12/2026.
    expect(appels.map((m) => `${m[1]}:${m[3]}`)).toEqual([
      'passager:null', 'depot:null', 'passager:null', 'passager:null', 'depot:null',
      'taille:octets', 'vide:0', 'format:bytes.byteLength', 'bordereau:bytes.byteLength',
      'passager:octets', 'passager:octets', 'passager:octets', 'passager:octets',
      'bordereau:bytes.byteLength', 'numero_de_securite_sociale:bytes.byteLength', 'passager:octets',
      'depot:octets', 'passager:octets', 'depot:octets', 'passager:octets',
    ])
    expect(RECEIVE_EMAIL).toContain('await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, pieceJointeId, "depot", poids)')
    const lu = RECEIVE_EMAIL.indexOf('      octets = bytes.byteLength\n')
    expect(lu).toBeGreaterThan(0)
    // La taille (relecture de sécurité du 19/12/2026) se juge PENDANT le téléchargement, jamais lu en entier au-delà de la
    // borne : au poids qu'annonce l'en-tête, sinon à la borne et un octet — posé juste avant sa trace, jamais inconnu.
    const auDela = RECEIVE_EMAIL.indexOf('        octets = telecharge.auDela ?? TAILLE_MAX_PIECE + 1\n')
    expect(auDela).toBeGreaterThan(0)
    for (const m of appels) {
      if (m[1] === 'taille') expect(m.index).toBeGreaterThan(auDela)
      if (m[1] === 'taille') expect(m.index).toBeLessThan(lu)
      else if (m[3] === 'null') expect(m.index).toBeLessThan(auDela)
      else expect(m.index).toBeGreaterThan(lu)
    }
    expect(RECEIVE_EMAIL).toContain('    let octets: number | null = null\n    try {\n')
  })

  it('aucune colonne pour un nom, une extension, un expéditeur ou un objet', () => {
    const table = MIGRATION.slice(indiceSql(MIGRATION, 'create table public.pieces_jointes_ecartees'), MIGRATION.indexOf('-- ══ La garde'))
    expect(table).not.toMatch(/\b(nom|fichier|filename|extension|expediteur|objet|subject|sujet)\b/)
    const colonnes = [...table.matchAll(/^ {2}([a-z_]+) (?:uuid|timestamptz|text|bigint)/gm)].map((m) => m[1])
    expect(colonnes).toEqual(['id', 'dossier_id', 'recue_le', 'raison', 'octets', 'empreinte', 'vue_le', 'vue_par'])
  })
})

describe('le bordereau de télétransmission (BOR6) : dit sans nom, et la consigne de l’importer sur place, jamais par e-mail', () => {
  const BORDEREAU = () => ecart({ id: 'x7', raison: 'bordereau', octets: 4120 })

  it('sa phrase : la forme du bordereau, les noms de patients, son poids — et sans poids, que la base refuse, rien d’inventé', () => {
    expect(phraseDeLaRaison(BORDEREAU())).toBe(
      `a la forme d’un bordereau de télétransmission, qui porte des noms de patients : il ne se dépose pas (${poids(4120)})`)
    expect(phraseDeLaRaison({ raison: 'bordereau', octets: null })).not.toMatch(/\d|octet|Ko|Mo/)
    expect(phraseDeLaLigneVue({ ...BORDEREAU(), vue_le: '2026-10-13T09:00:00+00:00' })).toContain('bordereau de télétransmission')
  })

  it('seul : ne pas demander de la renvoyer, l’importer dans la section de l’onglet Banque, sur place, jamais par e-mail', () => {
    const une = ceQueLeCabinetPeutFaire([BORDEREAU()])
    expect(une).toBe('Elle a la forme d’un bordereau de télétransmission : ne demandez pas au client de la renvoyer, elle porte des '
      + 'noms de patients. Ses totaux s’importent dans la section « Facturé à l’assurance maladie » de l’onglet Banque, où le fichier '
      + 'est lu sur place sans être envoyé — remis de la main à la main, jamais par e-mail.')
    expect(une).not.toMatch(/PDF, JPEG|telle quelle|adresse de collecte|Mes pièces/)
    expect(ceQueLeCabinetPeutFaire([BORDEREAU(), BORDEREAU()])).toMatch(/^Elles ont la forme .* de les renvoyer, elles portent .* Leurs totaux/)
  })

  it('mêlé aux autres : leur consigne d’abord, inchangée, puis celle du bordereau', () => {
    const autres = [ecart(), ecart({ raison: 'vide', octets: 0 })]
    const melee = ceQueLeCabinetPeutFaire([BORDEREAU(), ...autres])
    expect(melee.startsWith(`${ceQueLeCabinetPeutFaire(autres)} Celle qui a la forme d’un bordereau de télétransmission`)).toBe(true)
    expect(ceQueLeCabinetPeutFaire([...autres, BORDEREAU(), BORDEREAU()])).toContain('Celles qui ont la forme')
  })

  it('compté dans le titre et rangé comme les autres ; la marque le prend', () => {
    const { aSignaler } = rangerLesEcarts(D, [BORDEREAU(), ecart({ id: 'x8', recue_le: '2026-10-11T08:00:00+00:00' })])
    expect(aSignaler.map((l) => l.id)).toEqual(['x7', 'x8'])
    expect(refusDeMarquerVues({ dossierId: D, lecture: lue([BORDEREAU()]), ids: ['x7'] })).toBeNull()
  })
})

describe('le numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) : dit sans le numéro, et rien à renvoyer', () => {
  const NUMERO = () => ecart({ id: 'x9', raison: 'numero_de_securite_sociale', octets: 4120 })
  const BORDEREAU = () => ecart({ id: 'x7', raison: 'bordereau', octets: 4120 })

  it('sa phrase : reconnu à sa lecture, les données de santé, son poids — sans poids, que la base refuse, rien d’inventé', () => {
    expect(phraseDeLaRaison(NUMERO())).toBe(
      `porte un numéro de sécurité sociale, reconnu à sa lecture : un document qui peut porter des données de santé ne se dépose pas (${poids(4120)})`)
    expect(phraseDeLaRaison({ raison: 'numero_de_securite_sociale', octets: null })).not.toMatch(/\d|octet|Ko|Mo/)
    expect(phraseDeLaLigneVue({ ...NUMERO(), vue_le: '2026-10-13T09:00:00+00:00' })).toContain('numéro de sécurité sociale')
  })

  // PATIENT-DOC-Q2 (D), 25/12/2026 : tout se refuse ; le document du praticien se redépose son numéro masqué, l'échéancier à la main.
  it('seule : ne pas demander de la renvoyer, ce qui reste chez le praticien, le numéro masqué et l’échéancier à la main', () => {
    const une = ceQueLeCabinetPeutFaire([NUMERO()])
    expect(une).toBe('Elle porte un numéro de sécurité sociale, reconnu à sa lecture : ne demandez pas au client de la renvoyer, elle '
      + 'peut porter des données de santé. Une feuille de soins, une ordonnance ou un décompte d’un patient reste chez le praticien ; '
      + 'un document à son nom (un avis de cotisations, une attestation) se dépose de nouveau une fois son numéro masqué, et '
      + 'l’échéancier d’un avis refusé se saisit à la main dans l’onglet Cotisations.')
    expect(une).not.toMatch(/PDF, JPEG|telle quelle|adresse de collecte|Mes pièces|onglet Banque/)
    expect(ceQueLeCabinetPeutFaire([NUMERO(), NUMERO()])).toMatch(/^Elles portent .* de les renvoyer, elles peuvent porter /)
  })

  it('avec un bordereau et d’autres : leur consigne d’abord, inchangée, puis celle du bordereau, puis la sienne', () => {
    const autres = [ecart(), ecart({ raison: 'vide', octets: 0 })]
    const melee = ceQueLeCabinetPeutFaire([NUMERO(), BORDEREAU(), ...autres])
    const debut = `${ceQueLeCabinetPeutFaire(autres)} Celle qui a la forme d’un bordereau de télétransmission`
    expect(melee.startsWith(debut)).toBe(true)
    expect(melee.indexOf('Celle qui porte un numéro de sécurité sociale')).toBeGreaterThan(debut.length)
    // Le bordereau seul reste à l'octet près celui d'hier, même mêlé au numéro : « Celle qui » dès qu'une autre l'accompagne.
    expect(ceQueLeCabinetPeutFaire([BORDEREAU(), NUMERO()]))
      .toMatch(/^Celle qui a la forme d’un bordereau .* Celle qui porte un numéro de sécurité sociale/)
  })

  it('comptée dans le titre et rangée comme les autres ; la marque la prend', () => {
    const { aSignaler } = rangerLesEcarts(D, [NUMERO(), ecart({ id: 'x8', recue_le: '2026-10-11T08:00:00+00:00' })])
    expect(aSignaler.map((l) => l.id)).toEqual(['x9', 'x8'])
    expect(refusDeMarquerVues({ dossierId: D, lecture: lue([NUMERO()]), ids: ['x9'] })).toBeNull()
  })
})
