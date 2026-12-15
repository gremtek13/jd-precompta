import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'
import { sansCommentaires } from '../test/blocsSql'
import {
  ACCES_RETIRES_A_L_ENTREE_PREVU, CE_QUI_EST_RETIRE_AU_CLIENT, NOM_DE_LA_MIGRATION_DES_ACCES_RETIRES, phraseDeLEntreeAConfirmer,
  retireLesAccesClient,
} from './accesRetiresALEntreeDansLEquipe'
import { CE_QUE_PERD_LE_CLIENT, CE_QUI_RESTE_AU_CLIENT, confirmationDeLEntree } from './creationDesComptes'

// L'ENTRÉE DANS L'ÉQUIPE RETIRE LES ACCÈS CLIENT DU COMPTE (ACCEQ-Q1 (A), la migration n° 48, collée par le cabinet le 15/12/2026,
// en production depuis, 324) : la règle du module, puis la migration, son retour, son essai et `create-team-member` confrontés à
// elle, et la confirmation de l'entrée dans ses deux états — celui d'avant reste éprouvé tant que son code existe. La base
// elle-même se juge par supabase/essais/accesClientRetiresALEntreeDansLEquipe.sql, sur une réplique (ses mutations y mordent).
// Données FICTIVES.

const NOM = NOM_DE_LA_MIGRATION_DES_ACCES_RETIRES
const racine = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(racine + chemin, 'utf8')
const EXPORTEE = `supabase/schema/20261214160000_${NOM}.sql`
// Le texte de la migration, où qu'il soit : rangée dans l'export depuis le 15/12/2026, préparée avant.
const MIGRATION = [...fichiersDuSchema(), ...fichiersPrepares()].find((f) => new RegExp(`/\\d{14}_${NOM}\\.sql$`).test(f.chemin))
const FONCTION = lire('supabase/functions/create-team-member/index.ts')

describe('la règle du déclencheur', () => {
  it('une ligne d’équipe insérée, ou portée sur un autre compte, retire les accès client de ce compte ; un rôle changé, non', () => {
    expect(retireLesAccesClient({ operation: 'insertion', changeDeCompte: false })).toBe(true)
    expect(retireLesAccesClient({ operation: 'mise_a_jour', changeDeCompte: true })).toBe(true)
    expect(retireLesAccesClient({ operation: 'mise_a_jour', changeDeCompte: false })).toBe(false)
  })
})

describe('la migration n° 48, son retour, son essai et create-team-member disent la même chose', () => {
  it('rangée dans l’export (324), plus préparée, le drapeau levé avec elle ; son retour et son essai restent', () => {
    expect(fichiersPrepares().filter((f) => f.chemin.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(fichiersDuSchema().filter((f) => f.chemin.endsWith(`_${NOM}.sql`)).map((f) => f.chemin)).toEqual([EXPORTEE])
    expect(MIGRATION?.chemin).toBe(EXPORTEE)
    expect(ACCES_RETIRES_A_L_ENTREE_PREVU).toBe(migrationRangee(NOM))
    expect(ACCES_RETIRES_A_L_ENTREE_PREVU).toBe(true)
    expect(existsSync(`${racine}supabase/preparees/retour/20261214160100_retour_${NOM}.sql`)).toBe(true)
  })

  it('le déclencheur de la migration est la règle du module : AFTER ROW, à l’insertion et au changement de compte', () => {
    const texte = sansCommentaires(MIGRATION!.texte).replace(/\s+/g, ' ')
    expect(texte).toContain('create trigger cabinet_admins_acces_client_retires after insert or update of user_id on public.cabinet_admins '
      + 'for each row execute function public.retirer_les_acces_client_de_l_equipe();')
    expect(texte).toContain("if tg_op = 'UPDATE' and new.user_id = old.user_id then return null; end if;")
    expect(texte).toContain('lock table public.memberships in share row exclusive mode;')
    expect(texte).toContain('delete from public.memberships m where m.user_id = new.user_id;')
    expect(texte).toContain('revoke execute on function public.retirer_les_acces_client_de_l_equipe() from public, anon, authenticated;')
    // Elle suppose la n° 46, au corps de production, et ne la remplace pas.
    expect(texte).toContain("'8bd056b426699faa593e2334061b29f2'")
    expect(texte).not.toMatch(/create\s+or\s+replace\s+function\s+public\.garder_acces_hors_de_l_equipe/i)
  })

  it('son retour retire le déclencheur et la fonction, au corps que la migration pose ; son essai la juge', () => {
    const retour = lire(`supabase/preparees/retour/20261214160100_retour_${NOM}.sql`)
    expect(sansCommentaires(retour)).toMatch(/drop trigger cabinet_admins_acces_client_retires on public\.cabinet_admins;/i)
    expect(sansCommentaires(retour)).toMatch(/drop function public\.retirer_les_acces_client_de_l_equipe\(\);/i)
    expect(existsSync(racine + 'supabase/essais/accesClientRetiresALEntreeDansLEquipe.sql')).toBe(true)
    expect(lire('supabase/essais/accesClientRetiresALEntreeDansLEquipe.sql')).toContain("t.tgname = 'cabinet_admins_acces_client_retires'")
    // L'essai de la n° 46 connaît l'état d'après la n° 48.
    expect(lire('supabase/essais/accesClientHorsDeLEquipe.sql')).toContain("t.tgname = 'cabinet_admins_acces_client_retires'")
  })

  it('create-team-member : sa constante suit le drapeau, et sa phrase est celle du module dans les deux états', () => {
    const constante = /const ACCES_RETIRES_A_L_ENTREE_EN_BASE = (true|false)\n/.exec(FONCTION)
    expect(constante, 'la constante').not.toBeNull()
    expect(constante![1] === 'true').toBe(ACCES_RETIRES_A_L_ENTREE_PREVU)
    expect(constante![1]).toBe('true')
    const base = "Cette adresse est celle d'un client d'un dossier de ce cabinet : il n'entre dans l'équipe qu'après votre confirmation"
    expect(FONCTION).toContain(`"${base}"\n  + (ACCES_RETIRES_A_L_ENTREE_EN_BASE ? ", qui lui retirera ses accès client ; rien n'a été changé." : ", et rien n'a été changé.")`)
    expect(phraseDeLEntreeAConfirmer(false)).toBe(`${base}, et rien n'a été changé.`)
    expect(phraseDeLEntreeAConfirmer(true)).toBe(`${base}, qui lui retirera ses accès client ; rien n'a été changé.`)
    expect(FONCTION).toMatch(/error: ENTREE_A_CONFIRMER,\n\s+entreeAConfirmer: true,/)
  })
})

describe('la confirmation de l’entrée dans l’équipe, dans ses deux états', () => {
  it('la base qui retire : elle dit le retrait, et plus « ses accès restent »', () => {
    const c = confirmationDeLEntree('client@example.test', 'comptable', true)
    expect(c.paragraphes[0]).toBe(CE_QUE_PERD_LE_CLIENT)
    expect(c.paragraphes[1]).toBe(CE_QUI_EST_RETIRE_AU_CLIENT)
    expect(c.paragraphes.join(' ')).not.toContain('restent')
    expect(CE_QUI_EST_RETIRE_AU_CLIENT).toContain('retirés dans le même geste')
    expect(CE_QUI_EST_RETIRE_AU_CLIENT).toContain('ne les lui rend pas')
  })

  it('la base d’avant la n° 48 : la phrase de 23Q2Q2-Q1 ; par défaut, le drapeau, levé', () => {
    expect(confirmationDeLEntree('client@example.test', 'comptable', false).paragraphes[1]).toBe(CE_QUI_RESTE_AU_CLIENT)
    expect(confirmationDeLEntree('client@example.test', 'comptable').paragraphes[1])
      .toBe(ACCES_RETIRES_A_L_ENTREE_PREVU ? CE_QUI_EST_RETIRE_AU_CLIENT : CE_QUI_RESTE_AU_CLIENT)
    expect(confirmationDeLEntree('client@example.test', 'comptable').paragraphes[1]).toBe(CE_QUI_EST_RETIRE_AU_CLIENT)
  })
})
