import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codesSql, messagesSql } from '../test/raiseSql'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { SANS_ACOMPTE, refusDeLAvoir } from './acomptesDesFactures'
import type { LectureDeLaRepriseDeLOrigine } from './avoirDUneFactureReprise'
import { laFactureDuPlafondDUnAvoir } from './factureRepriseSansSonNumero'
import { refusAvoir } from './factures'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'

// LE REFUS DU PLAFOND D'UN AVOIR SANS LE NUMÉRO D'UNE FACTURE REPRISE (PATIENTSQL-Q7 (A), la préparée n° 218
// `refus_sans_numero_au_plafond_d_un_avoir`, PAS APPLIQUÉE, écrite sur le corps que pose la n° 217, collée avant elle). Ce que la
// base fait, l'essai le joue sur une réplique (supabase/essais/refusSansNumeroAuPlafondDUnAvoir.sql) ; ici, le texte : le corps posé
// est celui de la n° 217 à une valeur près (la facture reprise nommée par sa date d'émission et son montant TTC, une facture de
// l'application par son numéro, un commentaire), aucun mot de refus ne change, les empreintes se tiennent entre la migration, son
// retour et les essais, la garde exige la n° 217 et refuse la production, le retour rend le corps de la n° 217, les deux se
// collent ; et la fenêtre d'un avoir, qui redit ce refus avant le clic, sous `REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE` (joué
// dans ses deux états par un accesseur), confrontée mot pour mot à l'essai, ses montants au format de l'application.
const drapeau = vi.hoisted(() => ({ sansNumero: false }))
vi.mock('./factureRepriseSansSonNumero', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./factureRepriseSansSonNumero')>()
  return { ...reel, get REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE() { return drapeau.sansNumero } }
})
vi.mock('./supabase', () => ({ supabase: {} }))

const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_numero_au_plafond_d_un_avoir'
const NOM_217 = 'refus_sans_numero_des_avoirs_de_reprise'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const lire = (chemin: string) => readFileSync(resolve(RACINE, chemin), 'utf8')
const LA_MIGRATION = trouver(NOM)
const LA_217 = trouver(NOM_217)
const MIGRATION = lire(LA_MIGRATION[0])
const RETOUR = lire(`supabase/preparees/retour/20261229218100_retour_${NOM}.sql`)
const ESSAI = lire('supabase/essais/refusSansNumeroAuPlafondDUnAvoir.sql')
/** Les essais qui suivent les mots que la base porte : ils reconnaissent la n° 218 à son nom dans le corps. */
const ESSAIS_QUI_LA_RECONNAISSENT = ['encaissementsDesReprises', 'refusSansNumeroDesAvoirsDeReprise']
  .map((n) => ({ nom: n, texte: lire(`supabase/essais/${n}.sql`) }))
const TABLEAU = JSON.parse(lire('outils/preparees/tableau.json')) as {
  preparees: { no: string; fichier: string; apres: string[] }[]
  ordre_de_la_chaine: string[]
}
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const rangee = migrationRangee(NOM)
const rangee217 = migrationRangee(NOM_217)
/** Le corps qu'elle remplace : celui que pose la n° 217 — dans l'export qui précède la n° 218 une fois la 217 rangée, dans sa
 *  préparée sinon. */
const AVANT = [
  ...fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0]),
  ...(rangee217 ? [] : LA_217.map((chemin) => ({ chemin, texte: lire(chemin) }))),
]
const SIGNATURE = 'uuid, uuid, jsonb, jsonb, boolean'
const ENTETE = '(p_dossier_id uuid, p_facture_id uuid, p_facture jsonb, p_lignes jsonb,\n  p_valider boolean default false)\n'
  + 'returns table(facture_id uuid, numero text)\nlanguage plpgsql\nsecurity definer\nset search_path = public\nas $$'
const NEUVES = definitionsSql('enregistrer_facture', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const RENDUES = definitionsSql('enregistrer_facture', [{ chemin: 'retour', texte: RETOUR }])
const CORPS_217 = prosrc(definitionsSql('enregistrer_facture', AVANT).at(-1)!.definition)
/** Le corps de la production d'avant la 217 (celui de la n° 44), que la garde de tête refuse : « la 217 d'abord ». */
const PRODUCTION = prosrc(definitionsSql('enregistrer_facture', fichiersDuSchema().filter((f) => !rangee217 || f.chemin < LA_217[0]))
  .at(-1)!.definition)
const NEUF = prosrc(NEUVES[0]?.definition ?? '')

/** L'expression des n° 205, 216 et 217 qui nomme une facture par sa date d'émission et son montant TTC, les blancs réduits. */
const expression = (x: string) => `case when ${x}.date_emission is null then 'sans date' else 'du ' || to_char(${x}.date_emission, 'DD/MM/YYYY') end`
  + ` || case when coalesce(${x}.montant_ttc, 0) = 0 then '' else ' (' || case when ${x}.montant_ttc < 0 then '−' else '' end`
  + ` || replace(to_char(abs(${x}.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end`
/** Ce que la n° 218 met à la place de `v_origine.numero` dans le refus du plafond, les blancs réduits : la reprise par l'expression,
 *  toute autre facture par son numéro. */
const LE_NOM = `case when v_origine.statut = 'importee' then ${expression('v_origine')} else v_origine.numero end`
/** Le commentaire que la n° 218 pose devant le refus (quatre lignes). */
const COMMENTAIRE = /\n +-- La facture que l'avoir crédite se nomme dans ce refus par sa date d'émission et son montant TTC quand elle est reprise de\n +-- l'ancien logiciel, par son numéro sinon \(refus_sans_numero_au_plafond_d_un_avoir, la préparée n° 218, PATIENTSQL-Q7\) : le\n +-- numéro d'une reprise est un texte libre, qui peut porter le nom d'un patient ; celui d'une facture de l'application, la\n +-- série du dossier, que la base pose\.\n/g
/** Les blancs réduits : une expression sur plusieurs lignes se compare à la colonne qu'elle remplace, sur une seule. */
const blancs = (sql: string) => sql.replace(/\s+/g, ' ').trim()
/** Le corps de la n° 218 ramené à celui de la n° 217, les blancs réduits : le commentaire retiré, le nom rendu au numéro. */
const ramene = (neuf: string) => blancs(neuf.replace(COMMENTAIRE, '\n')).split(LE_NOM).join('v_origine.numero')
/** Une liste séparée aux virgules de premier niveau, hors chaînes, les blancs réduits. */
const elements = (liste: string) => {
  const valeurs: string[] = []
  let profondeur = 0
  let chaine = false
  let courant = ''
  for (const car of blancs(liste)) {
    if (car === "'") chaine = !chaine
    if (!chaine && car === '(') profondeur++
    if (!chaine && car === ')') profondeur--
    if (!chaine && profondeur === 0 && car === ',') { valeurs.push(courant.trim()); courant = '' } else courant += car
  }
  if (courant.trim()) valeurs.push(courant.trim())
  return valeurs
}
/** Chaque refus d'un corps, ses mots et ses valeurs telles que le corps les écrit. */
const refusDe = (corps: string) => [...sansCommentaires(corps).matchAll(/raise exception '((?:[^']|'')*)'([\s\S]*?)using errcode/g)]
  .map((m) => ({ modele: m[1].replace(/''/g, "'"), valeurs: elements(m[2].replace(/^\s*,/, '')) }))

const PLAFOND = "Cet avoir créditerait % € : la facture % n'a plus que % € à créditer."

describe('le refus du plafond d’un avoir sans le numéro d’une facture reprise, en base (la préparée n° 218)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261229218000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LA_217).toHaveLength(1)
    expect(NEUVES).toHaveLength(1)
    expect(RENDUES).toHaveLength(1)
    expect(NEUVES[0].definition).toContain(`create or replace function public.enregistrer_facture${ENTETE}`)
    expect(RENDUES[0].definition).toContain(`create or replace function public.enregistrer_facture${ENTETE}`)
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNumeroAuPlafondDUnAvoir.sql'))).toBe(true)
  })

  it('le corps est celui de la n° 217 à une valeur près : la reprise nommée par sa date et son montant, aucun mot changé', () => {
    expect(md5(CORPS_217)).toBe('fb9190b91b6c8f798b161d30644aa464')
    expect(CORPS_217.length).toBeGreaterThan(50_000)
    // Ramené (le commentaire retiré, le nom rendu au numéro), le corps neuf est celui de la n° 217, les blancs réduits.
    expect(ramene(NEUF)).toBe(blancs(CORPS_217))
    expect(NEUF.match(COMMENTAIRE)).toHaveLength(1)
    expect(blancs(sansCommentaires(NEUF)).split(LE_NOM)).toHaveLength(2)
    // Les mêmes mots, les mêmes codes, dans le même ordre : seule la valeur change.
    expect(messagesSql(NEUF)).toEqual(messagesSql(CORPS_217))
    expect(codesSql(NEUF)).toEqual(codesSql(CORPS_217))
    // Le nom de la migration dans le corps (les essais la reconnaissent ainsi) ; celui de la n° 217 y reste (ses essais aussi).
    expect(NEUF).toContain(NOM)
    expect(NEUF).toContain(NOM_217)
    expect(CORPS_217).not.toContain(NOM)
  })

  it('un seul refus change, celui du plafond, à la valeur qui nomme la facture (rang 1) ; aucun autre ne nomme une reprise par son numéro', () => {
    const hier = refusDe(CORPS_217)
    const neufs = refusDe(NEUF)
    expect(neufs.length).toBe(hier.length)
    const changes = neufs.flatMap((r, i) => r.valeurs.flatMap((v, j) => v === hier[i].valeurs[j] ? []
      : [{ modele: r.modele, rang: j, avant: hier[i].valeurs[j], apres: v }]))
    expect(changes).toEqual([{ modele: PLAFOND, rang: 1, avant: 'v_origine.numero', apres: LE_NOM }])
    // Ce que la 218 laisse : `v_origine.numero` dans le refus du plafond, pour une facture de l'application, et dans les refus de
    // l'avoir d'un acompte et d'une finale, qui naissent de leur devis, jamais d'une reprise.
    const restants = neufs.flatMap((r) => r.valeurs.filter((v) => /\bv_origine\.numero\b/.test(v)).map((v) => `${r.modele} ← ${v}`))
    expect(restants.filter((r) => r.startsWith(PLAFOND))).toEqual([`${PLAFOND} ← ${LE_NOM}`])
    expect(restants.length).toBeGreaterThan(1)
    expect(restants.some((r) => /est reprise de l'ancien logiciel/.test(r))).toBe(false)
  })

  it('sa garde de tête exige le corps de la n° 217, refuse celui de la production (« la 217 d’abord ») et dit le sien « déjà en base »', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const fin = /\bdo\s+\$fin\$([\s\S]*?)\$fin\$/.exec(sansCommentaires(MIGRATION))![1]
    expect(md5(PRODUCTION)).toBe('ff8f1dd6c498b3c88c4b7163af77bda8')
    expect(tete).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(NEUF)}')`)
    expect(tete).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(PRODUCTION)}')`)
    expect(tete).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(CORPS_217)}')`)
    expect(tete).toContain('est déjà en base : elle ne s\'\'applique pas deux fois.')
    expect(tete).toContain('Coller la 217 d\'\'abord.')
    expect(tete).toContain("n''est plus ce que cette migration remplace (le corps que pose la n° 217)")
    // L'ordre des trois : déjà en base, puis la 217 d'abord, puis le corps de la 217 exigé.
    expect(tete.indexOf(md5(NEUF))).toBeLessThan(tete.indexOf(md5(PRODUCTION)))
    expect(tete.indexOf(md5(PRODUCTION))).toBeLessThan(tete.indexOf(md5(CORPS_217)))
    // La garde de fin relit le corps posé et les droits d'hier : authenticated l'exécute, anon non.
    expect(fin).toContain(`('enregistrer_facture(${SIGNATURE})', '${md5(NEUF)}', true, false)`)
    // Au banc : après la n° 217, qu'elle suppose, et avant la double authentification.
    const ligne = TABLEAU.preparees.find((p) => p.fichier === LA_MIGRATION[0].split('/').pop())
    if (!rangee) {
      expect(ligne?.apres).toEqual(rangee217 ? [] : ['217'])
      expect(TABLEAU.ordre_de_la_chaine).toContain(ligne!.no)
      if (!rangee217) {
        expect(TABLEAU.ordre_de_la_chaine.indexOf('217')).toBeLessThan(TABLEAU.ordre_de_la_chaine.indexOf(ligne!.no))
      }
      expect(TABLEAU.ordre_de_la_chaine.indexOf(ligne!.no)).toBeLessThan(TABLEAU.ordre_de_la_chaine.indexOf('20'))
    }
  })

  it('l’empreinte du corps posé est celle que ses gardes, son retour et les essais attendent', () => {
    const pose = md5(NEUF)
    // Deux fois dans la migration : « déjà en base » en tête, la garde de fin ; une fois dans le retour (sa garde de tête).
    expect(sansCommentaires(MIGRATION).split(`'${pose}'`)).toHaveLength(3)
    expect(sansCommentaires(MIGRATION).split(`'${md5(CORPS_217)}'`)).toHaveLength(2)
    expect(sansCommentaires(MIGRATION).split(`'${md5(PRODUCTION)}'`)).toHaveLength(2)
    expect(sansCommentaires(RETOUR).split(`'${pose}'`)).toHaveLength(2)
    // L'essai de la 218, et celui de la 217, dont le catalogue suit le corps que porte la base.
    for (const e of [{ nom: 'refusSansNumeroAuPlafondDUnAvoir', texte: ESSAI }, ESSAIS_QUI_LA_RECONNAISSENT[1]]) {
      expect(e.texte, e.nom).toContain(`enregistrer_facture:true:search_path=public:${pose}:true:false`)
    }
    // Les essais la reconnaissent au nom qu'elle porte dans le corps, jamais à une empreinte seule.
    for (const e of [{ nom: 'refusSansNumeroAuPlafondDUnAvoir', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`and position\\('${NOM}' in \\w+\\.prosrc\\) > 0`))
    }
  })

  it('le retour rend le corps de la n° 217 ; les deux se collent, le mot de la suppression dans le seul corps', () => {
    expect(prosrc(RENDUES[0].definition)).toBe(CORPS_217)
    // Son empreinte en tête (« rien à défaire ») et dans la garde de fin ; celle de la production en tête (« rien à défaire non plus »).
    expect(sansCommentaires(RETOUR).split(`'${md5(CORPS_217)}'`)).toHaveLength(3)
    expect(sansCommentaires(RETOUR).split(`'${md5(PRODUCTION)}'`)).toHaveLength(2)
    const suppressions = (texte: string) => sansCommentaires(texte).match(/\bdelete\b/gi)?.length ?? 0
    expect(suppressions(CORPS_217)).toBeGreaterThan(0)
    for (const [texte, corps] of [[MIGRATION, NEUF], [RETOUR, CORPS_217]] as const) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b/i)
      // Le mot de la suppression : celui du corps seul (les lignes du brouillon qu'il réécrit) ; il retient l'outil, d'où le collage.
      expect(suppressions(corps)).toBe(suppressions(CORPS_217))
      expect(suppressions(texte)).toBe(suppressions(CORPS_217))
      expect(texte).toContain('À COLLER')
      expect(texte).not.toContain("PAR L'OUTIL")
      expect(texte).not.toContain('\\')
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend et le défaut se reproduit', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 218')
    expect(ESSAI).toContain("issue = '22023 Cet avoir créditerait 120,00 € : la facture JETON218 DUPONT Jean 1 n''a plus que 108,00 € à créditer.'")
  })
})

// ── L'essai, refus par refus : ce que la base dit, la fenêtre d'un avoir le dit avant le clic, ses montants au format de l'écran ──

/** L'essai, l'année du jour (celle de la série du mandataire) rendue à celle des factures de ce test. */
const ESSAI_EN_2026 = ESSAI.replace(/'\s*\|\|\s*annee\s*\|\|\s*'/g, '2026')
// La facture reprise de l'essai et son avoir repris (12 €) ; la facture de l'application, validée par le cabinet.
const R1 = { id: 'r1', type: 'facture' as const, statut: 'importee' as never, numero: 'JETON218 DUPONT Jean 1', date_emission: '2026-02-01',
  montant_ttc: 120, nature_operation: 'services' as const }
const F = { ...R1, id: 'f', statut: 'validee' as const, numero: 'M2026-0001', date_emission: '2026-12-29' }
const LUE: LectureDeLaRepriseDeLOrigine = { etat: 'lue', factureId: 'r1', repriseLe: '2026-12-01', crediteParLesRepris: 12 }
const LIGNES_120 = [{ designation: 'Retour', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]
const LIGNES_130 = [{ designation: 'Retour', quantite: 1, prix_unitaire_ht: 108.33, taux_tva: 20 }]
const ECRAN = {
  'RP-B1': () => refusAvoir(R1, '2026-12-29', LIGNES_120, 0, LUE),
  'RP-B2': () => refusAvoir(F, '2026-12-29', LIGNES_130, 0, null),
} as const
/** Le refus que l'essai attend sous la ligne d'un contrôle (ses quatre lignes), tel que la base l'écrit. */
const refusDeLEssai = (controle: string) => {
  const ligne = ESSAI_EN_2026.split('\n').findIndex((l) => l.includes(`'${controle}. `))
  expect(ligne, controle).toBeGreaterThan(0)
  const bloc = ESSAI_EN_2026.split('\n').slice(ligne, ligne + 4).join('\n')
  return /= '22023 ((?:[^']|'')*)'/.exec(bloc)?.[1].replace(/''/g, "'") ?? ''
}

beforeEach(() => {
  drapeau.sansNumero = false
})

describe('chaque refus que l’essai provoque, la base le dit sans le numéro d’une reprise, et la fenêtre d’un avoir le redit', () => {
  it('levé : la fenêtre dit les deux refus comme la base les rend, ses montants au format de l’application', () => {
    drapeau.sansNumero = true
    expect(ECRAN['RP-B1']()).toBe(montantsAuFormatDeLApplication(
      "Cet avoir créditerait 120,00 € : la facture du 01/02/2026 (120,00 €) n'a plus que 108,00 € à créditer."))
    expect(ECRAN['RP-B2']()).toBe(montantsAuFormatDeLApplication(
      "Cet avoir créditerait 130,00 € : la facture M2026-0001 n'a plus que 120,00 € à créditer."))
    for (const [essai, juge] of Object.entries(ECRAN)) {
      const message = juge()!
      expect(message, essai).not.toMatch(/JETON218|DUPONT|Jean/)
      // L'essai écrit les mots de la base (« 120,00 € », une espace ordinaire) : remis au format de l'écran, ceux de la fenêtre.
      const deLaBase = refusDeLEssai(essai)
      expect(deLaBase, essai).toMatch(/^Cet avoir créditerait \d+,\d{2} € : la facture (du \d{2}\/\d{2}\/2026 \(\d+,\d{2} €\)|M2026-0001) n'a plus que/)
      expect(montantsAuFormatDeLApplication(deLaBase), essai).toBe(message)
    }
    // La copie de `refusAvoir` (lib/acomptesDesFactures.ts) rend les mêmes.
    expect(refusDeLAvoir(R1, SANS_ACOMPTE, '2026-12-29', LIGNES_120, 0, LUE)).toBe(ECRAN['RP-B1']())
    expect(refusDeLAvoir(F, SANS_ACOMPTE, '2026-12-29', LIGNES_130, 0, null)).toBe(ECRAN['RP-B2']())
  })

  it('baissé : le numéro de la facture reprise, comme hier — les mots que l’essai attend de la base sans elle', () => {
    const sansElle = /issue = '22023 ((?:[^']|'')*)'/.exec(ESSAI.slice(ESSAI.indexOf("'0b. ")))![1].replace(/''/g, "'")
    expect(ECRAN['RP-B1']()).toBe(montantsAuFormatDeLApplication(sansElle))
    expect(ECRAN['RP-B1']()).toMatch(/^Cet avoir créditerait 120,00\s€ : la facture JETON218 DUPONT Jean 1 n'a plus que 108,00\s€ à créditer\.$/)
    // Une facture de l'application, son numéro dans les deux états.
    expect(ECRAN['RP-B2']()).toBe(montantsAuFormatDeLApplication(refusDeLEssai('RP-B2')))
    expect(refusDeLAvoir(R1, SANS_ACOMPTE, '2026-12-29', LIGNES_120, 0, LUE)).toBe(ECRAN['RP-B1']())
    expect(refusDeLAvoir(F, SANS_ACOMPTE, '2026-12-29', LIGNES_130, 0, null)).toBe(ECRAN['RP-B2']())
  })
})

describe('la facture nommée dans le refus du plafond (laFactureDuPlafondDUnAvoir)', () => {
  it('selon l’état, sans valeur par défaut : une reprise par sa date et son montant au format de l’écran, toute autre par son numéro', () => {
    const reprise = { statut: 'importee', numero: 'DUPONT Jean 1', date_emission: '2026-02-01', montant_ttc: 1200 }
    expect(laFactureDuPlafondDUnAvoir(reprise, true)).toBe('du 01/02/2026 (1\u202f200,00\u00a0€)')
    expect(laFactureDuPlafondDUnAvoir(reprise, false)).toBe('DUPONT Jean 1')
    expect(laFactureDuPlafondDUnAvoir({ ...reprise, montant_ttc: 0 }, true)).toBe('du 01/02/2026')
    expect(laFactureDuPlafondDUnAvoir({ ...reprise, numero: null }, false)).toBe('')
    const deLApplication = { ...reprise, statut: 'validee', numero: 'F2026-0001' }
    expect(laFactureDuPlafondDUnAvoir(deLApplication, true)).toBe('F2026-0001')
    expect(laFactureDuPlafondDUnAvoir(deLApplication, false)).toBe('F2026-0001')
    expect(laFactureDuPlafondDUnAvoir({ ...deLApplication, numero: null }, true)).toBe('')
  })
})

describe('le drapeau REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre', async () => {
    const reel = await vi.importActual<typeof import('./factureRepriseSansSonNumero')>('./factureRepriseSansSonNumero')
    expect(reel.REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE).toBe(migrationRangee(NOM))
  })
})
