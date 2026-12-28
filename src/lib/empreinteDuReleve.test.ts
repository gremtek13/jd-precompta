import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  COLONNE_DE_L_EMPREINTE_DU_RELEVE, CONTRAINTE_DE_L_EMPREINTE_DU_RELEVE, EMPREINTE_DU_RELEVE_PREVUE, FORME_DE_L_EMPREINTE_DU_RELEVE,
  empreinteDuFichierDuReleve, estUneEmpreinteDeReleve,
} from './empreinteDuReleve'

// L'EMPREINTE DU FICHIER D'UN RELEVÉ (BANQUENEUF4-Q1 (A), la préparée n° 191) : le module confronté au texte de la préparée, de son
// retour et de son essai — la forme que la base garde est celle que ce module juge, et chaque forme que l'essai fait refuser à la base
// est refusée ici. Données FICTIVES.
const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(RACINE + chemin, 'utf8')
// La n° 191, en production depuis le 28/12/2026 (341, par l'outil) : rangée dans l'export sous la version de sa ligne d'historique.
const PREPAREE = lire('supabase/schema/20261228190650_empreinte_du_fichier_d_un_releve.sql')
const RETOUR = lire('supabase/preparees/retour/20261228191100_retour_empreinte_du_fichier_d_un_releve.sql')
const ESSAI = lire('supabase/essais/empreinteDuFichierDUnReleve.sql')
// Le SHA-256 de « abc » (FIPS 180-2, annexe B.1).
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

describe('le drapeau et la préparée', () => {
  it('levé avec la migration rangée dans l’export : elle est dans supabase/schema, plus dans supabase/preparees', () => {
    expect(EMPREINTE_DU_RELEVE_PREVUE).toBe(true)
    expect(readdirSync(RACINE + 'supabase/schema').filter((n) => n.endsWith('_empreinte_du_fichier_d_un_releve.sql')))
      .toEqual(['20261228190650_empreinte_du_fichier_d_un_releve.sql'])
    expect(readdirSync(RACINE + 'supabase/preparees').filter((n) => n.endsWith('_empreinte_du_fichier_d_un_releve.sql'))).toEqual([])
  })

  it('la colonne, sa contrainte et sa forme sont celles de la préparée, au caractère près', () => {
    const m = PREPAREE.match(/alter table public\.controles_releves_bancaires add column (\w+) text\s+constraint (\w+) check \((\w+) ~ '([^']+)'\);/i)
    expect(m).not.toBeNull()
    const [, colonne, contrainte, colonneJugee, motif] = m!
    expect(colonne).toBe(COLONNE_DE_L_EMPREINTE_DU_RELEVE)
    expect(colonneJugee).toBe(COLONNE_DE_L_EMPREINTE_DU_RELEVE)
    expect(contrainte).toBe(CONTRAINTE_DE_L_EMPREINTE_DU_RELEVE)
    expect(motif).toBe(FORME_DE_L_EMPREINTE_DU_RELEVE.source)
    expect(FORME_DE_L_EMPREINTE_DU_RELEVE.flags).toBe('')
    // La garde de fin de la préparée, la garde de tête de son retour et l'essai relisent la contrainte telle que la base la rend.
    const rendue = `CHECK ((${colonne} ~ ''${motif}''::text))`
    expect(PREPAREE).toContain(rendue)
    expect(RETOUR).toContain(rendue)
    expect(ESSAI).toContain(rendue)
  })

  it('rien de rétroactif ni de destructif : aucune ligne écrite, aucun mot de suppression (elle passe par l’outil)', () => {
    const sansCommentaires = PREPAREE.replace(/--[^\n]*/g, '')
    expect(sansCommentaires).not.toMatch(/\b(update|insert|delete|drop|truncate)\b/i)
    // Une colonne nullable, sans défaut : les contrôles d'avant restent sans empreinte, « non gardée » dans la piste.
    const ajout = sansCommentaires.match(/alter table public\.controles_releves_bancaires add column[^;]*;/gi)
    expect(ajout).toHaveLength(1)
    expect(ajout![0]).not.toMatch(/\b(default|not null|generated)\b/i)
  })

  it('le retour ne retire que la colonne, après avoir vérifié que la base porte celle de la migration', () => {
    const sansCommentaires = RETOUR.replace(/--[^\n]*/g, '')
    expect(sansCommentaires.match(/\bdrop\b/gi)).toHaveLength(1)
    expect(sansCommentaires).toMatch(/alter table public\.controles_releves_bancaires drop column empreinte_du_fichier;\s*$/i)
    expect(sansCommentaires).not.toMatch(/\bcascade\b/i)
  })
})

describe('la forme que la base garde', () => {
  const h = ABC
  // Les formes que l'essai fait refuser à la base (ses étapes 5 à 9), chacune sous l'expression SQL qui la bâtit.
  const REFUSEES: [string, string][] = [
    ['upper(h1)', h.toUpperCase()],
    ['left(h1, 63)', h.slice(0, 63)],
    ["h1 || '0'", `${h}0`],
    ["'g' || right(h1, 63)", `g${h.slice(1)}`],
    ["quote_literal('')", ''],
  ]

  it('soixante-quatre chiffres hexadécimaux minuscules, et rien d’autre', () => {
    expect(estUneEmpreinteDeReleve(h)).toBe(true)
    for (const [expression, valeur] of REFUSEES) {
      expect(ESSAI).toContain(expression)
      expect(estUneEmpreinteDeReleve(valeur)).toBe(false)
    }
    for (const autre of [null, undefined, 0, { h }, [h], ` ${h}`, `${h}\n`]) expect(estUneEmpreinteDeReleve(autre)).toBe(false)
  })
})

describe('le calcul', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('le SHA-256 des octets lus, en hexadécimal minuscule — celui de « abc », et celui d’octets qui ne sont pas de l’UTF-8', async () => {
    expect(await empreinteDuFichierDuReleve(new TextEncoder().encode('abc'))).toBe(ABC)
    // Un export windows-1252 : le « € » est l'octet 0x80, que l'empreinte prend tel quel, avant tout décodage.
    const octets = new Uint8Array([0x44, 0x61, 0x74, 0x65, 0x3b, 0x80, 0x0a])
    expect(await empreinteDuFichierDuReleve(octets)).toBe(createHash('sha256').update(octets).digest('hex'))
  })

  it('sans `crypto.subtle`, ou sur un calcul qui échoue, nulle — jamais devinée, et sans lever', async () => {
    vi.stubGlobal('crypto', {})
    expect(await empreinteDuFichierDuReleve(new TextEncoder().encode('abc'))).toBeNull()
    vi.stubGlobal('crypto', { subtle: { digest: () => Promise.reject(new Error('refus du navigateur')) } })
    expect(await empreinteDuFichierDuReleve(new TextEncoder().encode('abc'))).toBeNull()
    // Un condensat d'une autre longueur que celle du SHA-256 ne passe pas pour une empreinte.
    vi.stubGlobal('crypto', { subtle: { digest: () => Promise.resolve(new Uint8Array(16).buffer) } })
    expect(await empreinteDuFichierDuReleve(new TextEncoder().encode('abc'))).toBeNull()
  })
})
