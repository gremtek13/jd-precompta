import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REFUS_DE_LA_GARDE_DES_TRANSMISSIONS, refusDeLaReservation } from './refusDeLaReservation'

// LES RAISONS DE LA GARDE DES TRANSMISSIONS, CONFRONTÉES À L'EXPORT (25/12/2026). Le module reconnaît un refus de la réservation à
// son code ET à sa raison au mot près : ces raisons doivent être celles que lève le DERNIER corps exporté de
// `garder_transmission_facture`, dans sa branche d'insertion, toutes en 23514 — ni une de plus, ni une de moins, ni une virgule.

const SCHEMA = new URL('../../supabase/schema/', import.meta.url)
const PREPAREES = new URL('../../supabase/preparees/', import.meta.url)
const ENTETE = 'create or replace function public.garder_transmission_facture()'

function dernierCorps(): { fichier: string; corps: string } {
  const fichiers = readdirSync(SCHEMA).filter((f) => f.endsWith('.sql')).sort()
  const porteurs = fichiers.filter((f) => readFileSync(new URL(f, SCHEMA), 'utf8').includes(ENTETE))
  expect(porteurs.length, 'aucun corps exporté de la garde').toBeGreaterThan(0)
  const fichier = porteurs[porteurs.length - 1]
  const texte = readFileSync(new URL(fichier, SCHEMA), 'utf8')
  const debut = texte.lastIndexOf(ENTETE)
  return { fichier, corps: texte.slice(debut, texte.indexOf('\n$$;', debut)) }
}

/** Les raisons levées par la branche d'insertion, le `''` du SQL rendu à `'`, chacune avec son code. */
function raisonsALInsertion(corps: string): { raison: string; code: string }[] {
  const d = corps.indexOf("if tg_op = 'INSERT' then")
  const branche = corps.slice(d, corps.indexOf('return new;', d))
  expect(d, 'la branche d’insertion introuvable').toBeGreaterThan(-1)
  return [...branche.matchAll(/raise exception '((?:[^']|'')*)'\s*using errcode = '([0-9A-Z]{5})'/g)]
    .map((m) => ({ raison: m[1].replaceAll("''", "'"), code: m[2] }))
}

describe('les raisons de la garde des transmissions', () => {
  it('sont, au mot près et dans l’ordre, celles que lève l’insertion du dernier corps exporté, toutes en 23514', () => {
    const { fichier, corps } = dernierCorps()
    expect(fichier).toBe('20261010123950_ventes_du_client.sql')
    const levees = raisonsALInsertion(corps)
    expect(levees.length, 'le relevé est aveugle').toBe(4)
    expect(levees.every((l) => l.code === '23514')).toBe(true)
    expect(levees.map((l) => l.raison)).toEqual(REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.map((r) => r.raison))
  })

  it('aucune migration préparée ne remplace la garde sans que ce garde le voie', () => {
    const preparees = existsSync(PREPAREES) ? readdirSync(PREPAREES).filter((f) => f.endsWith('.sql')) : []
    expect(preparees.filter((f) => readFileSync(new URL(f, PREPAREES), 'utf8').includes('garder_transmission_facture'))).toEqual([])
  })

  it('un refus connu de la garde : 409, sa phrase, jamais le texte de la base', () => {
    for (const { raison, phrase } of REFUS_DE_LA_GARDE_DES_TRANSMISSIONS) {
      const r = refusDeLaReservation({ code: '23514', message: raison, details: null, hint: null })
      expect(r).toEqual({ statut: 409, error: phrase })
      expect(r.error).not.toContain(raison)
      expect(r.error).toMatch(/[Rr]ien n'a été envoyé\.$/)
    }
    // Le remède d'une facture rejetée ou refusée : l'avoir interne, puis une nouvelle facture.
    expect(REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.slice(1, 3).every((r) => /avoir interne.*puis par une nouvelle facture/.test(r.phrase))).toBe(true)
  })

  it('tout autre refus, une panne, une ligne absente : 500 sous le code seul, jamais le message', () => {
    const secret = 'new row for relation "transmissions_factures" violates check constraint "transmissions_factures_hote" SECRET'
    const cas: [unknown, string][] = [
      [{ code: '23514', message: secret }, 'code 23514'],
      [{ code: '23514', message: `${REFUS_DE_LA_GARDE_DES_TRANSMISSIONS[0].raison} ` }, 'code 23514'],
      [{ code: 'P0001', message: REFUS_DE_LA_GARDE_DES_TRANSMISSIONS[1].raison }, 'code P0001'],
      [{ code: '23503', message: secret }, 'code 23503'],
      [{ code: 23514, message: REFUS_DE_LA_GARDE_DES_TRANSMISSIONS[0].raison }, 'erreur sans code'],
      [{ code: '<script>', message: secret }, 'erreur sans code'],
      [{ message: secret }, 'erreur sans code'],
      ['texte', 'erreur sans code'],
      [null, 'aucune ligne rendue'],
      [undefined, 'aucune ligne rendue'],
    ]
    for (const [erreur, cite] of cas) {
      const r = refusDeLaReservation(erreur)
      expect(r, JSON.stringify(erreur)).toEqual({ statut: 500, error: `La transmission n'a pas pu être réservée (${cite}) : rien n'a été envoyé.` })
      expect(r.error).not.toContain('SECRET')
    }
  })
})
