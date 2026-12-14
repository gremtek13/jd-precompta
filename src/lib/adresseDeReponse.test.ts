import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ADRESSE_DE_REPONSE_MAX, ADRESSE_DE_REPONSE_PREVUE, CHAMP_DE_L_ADRESSE_DE_REPONSE, FORME_DE_L_ADRESSE_DE_REPONSE,
  REFUS_DE_L_ADRESSE_DE_REPONSE, TYPES_A_L_ADRESSE_DU_DOSSIER, adresseDeLaVersion, adresseEnvoyee, adresseQuiPart,
  champDeLAdresseOffert, refusDeLAdresseDeReponse,
} from './adresseDeReponse'

// LE MODULE DE MAIL-REPONSE-Q1, CONFRONTÉ À SA MIGRATION (la 52, en production depuis le 14/12/2026, 323, rangée dans l'export),
// À SON RETOUR, À SON ESSAI ET À LA COPIE DE SEND-EMAIL. L'essai de la base (adresseDeReponse.sql) juge la saisie, l'ordre des refus
// et la lecture sur une base ; le HTTP de la fonction, edgeAdresseDeReponse.test.ts.

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
const NOM = '_adresse_de_reponse.sql'
const dans = (dossier: string) => readdirSync(new URL(`../../${dossier}`, import.meta.url)).filter((f) => f.endsWith(NOM))
const rangee = dans('supabase/schema').length === 1
const MIGRATION = rangee ? lire(`supabase/schema/${dans('supabase/schema')[0]}`) : lire(`supabase/preparees/${dans('supabase/preparees')[0]}`)
const RETOUR = lire('supabase/preparees/retour/20261214163300_retour_adresse_de_reponse.sql')
const ESSAI = lire('supabase/essais/adresseDeReponse.sql')
const SEND_EMAIL = lire('supabase/functions/send-email/index.ts')
const sansCommentaires = (t: string) => t.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
const md5 = (t: string) => createHash('md5').update(t, 'utf8').digest('hex')
/** Le corps d'`enregistrer_parametres_facturation` qu'un texte pose (entre ses délimiteurs `$function$`). */
const corpsPose = (texte: string) => /create or replace function public\.enregistrer_parametres_facturation\([\s\S]*?as \$function\$([\s\S]*?)\$function\$;/i.exec(texte)?.[1] ?? ''
/** La dernière définition de la fonction dans l'export : le corps en production — avant le fichier `avant`, s'il est nommé. */
function corpsDeProduction(avant?: string): string {
  const fichiers = readdirSync(new URL('../../supabase/schema', import.meta.url))
    .filter((f) => /^\d{14}_.*\.sql$/.test(f) && (avant === undefined || f < avant)).sort()
  let dernier = ''
  for (const f of fichiers) {
    const texte = lire(`supabase/schema/${f}`)
    const m = /create or replace function public\.enregistrer_parametres_facturation\(p_dossier_id uuid, p_remplace_id uuid, p_parametres jsonb\)[\s\S]*?as \$(\w*)\$([\s\S]*?)\$\1\$/i.exec(texte)
    if (m) dernier = m[2].replace(/\r\n/g, '\n')
  }
  return dernier
}

describe('le module redit la migration', () => {
  it('une seule migration, dans l’export ou parmi les préparées : la colonne, sa contrainte, la clé admise, la lecture', () => {
    expect(dans('supabase/schema').length + dans('supabase/preparees').length).toBe(1)
    expect(MIGRATION).toContain(`alter table public.parametres_facturation add column ${CHAMP_DE_L_ADRESSE_DE_REPONSE} text;`)
    expect(MIGRATION).toContain(`'logo_chemin', 'logo_sha256', '${CHAMP_DE_L_ADRESSE_DE_REPONSE}')`)
    expect(MIGRATION).toContain('create function public.adresse_de_reponse_du_dossier(p_dossier uuid) returns text')
    expect(MIGRATION).toContain('grant execute on function public.adresse_de_reponse_du_dossier(uuid) to service_role;')
    expect(MIGRATION).toContain('revoke execute on function public.adresse_de_reponse_du_dossier(uuid) from public, anon, authenticated;')
  })

  it('la forme, la longueur et le refus : ceux de la contrainte et du dixième rang, mot pour mot', () => {
    const forme = FORME_DE_L_ADRESSE_DE_REPONSE.source
    // Deux fois la forme (la contrainte et le dixième rang), deux fois la longueur.
    expect(MIGRATION.split(`adresse_de_reponse ~ '${forme}'`)).toHaveLength(2)
    expect(MIGRATION.split(`p_parametres->>'adresse_de_reponse' !~ '${forme}'`)).toHaveLength(2)
    expect(MIGRATION).toContain(`check (char_length(adresse_de_reponse) <= ${ADRESSE_DE_REPONSE_MAX}`)
    expect(MIGRATION).toContain(`char_length(p_parametres->>'adresse_de_reponse') > ${ADRESSE_DE_REPONSE_MAX}`)
    expect(MIGRATION).toContain(`raise exception '${REFUS_DE_L_ADRESSE_DE_REPONSE.replace(/'/g, '\'\'')}'`)
    expect(ESSAI).toContain(`'22023', '${REFUS_DE_L_ADRESSE_DE_REPONSE.replace(/'/g, '\'\'')}'`)
  })

  it('une absente passe de la version remplacée à la suivante ; une nulle retire ; la lecture suit la version courante', () => {
    expect(MIGRATION).toContain("  if not (p_parametres ? 'adresse_de_reponse') then\n    v_adresse := v_courante.adresse_de_reponse;\n")
    expect(MIGRATION).toContain("  elsif jsonb_typeof(p_parametres->'adresse_de_reponse') <> 'null' then\n")
    expect(MIGRATION).toContain('and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id)')
  })
})

describe('la migration remplace le corps en production, et son retour le rend', () => {
  const posee = corpsPose(MIGRATION)
  const rendu = corpsPose(RETOUR)

  it('la garde de tête nomme le corps que la migration remplace ; le retour le rend à la lettre', () => {
    // Préparée, le corps en production ; rangée, la dernière définition de l'export avant elle.
    const production = rangee ? corpsDeProduction(dans('supabase/schema')[0]) : corpsDeProduction()
    expect(production.length).toBeGreaterThan(5000)
    expect(rendu).toBe(production)
    expect(md5(production)).toBe('e645b47c0c83de02f854f2a5880ab5e2')
    expect(MIGRATION).toContain(`<> '${md5(production)}' then`)
    expect(RETOUR).toContain(`<> '${md5(production)}'`)
  })

  it('rangée : le corps qu’elle pose est la dernière définition de l’export, celui relevé en production (323)', () => {
    if (!rangee) return
    expect(corpsDeProduction()).toBe(posee)
    expect(md5(posee)).toBe('9c951ff27a44459edf65fdfb43a71d98')
    expect(dans('supabase/schema')).toEqual(['20261214173518_adresse_de_reponse.sql'])
  })

  it('le corps posé : celui de production, plus la clé, le dixième rang et la colonne écrite — rien d’autre', () => {
    const attendu = rendu
      .replace('  v_libelle text;\n', '  v_libelle text;\n  v_adresse text;\n')
      .replace("'logo_chemin', 'logo_sha256')\n", "'logo_chemin', 'logo_sha256', 'adresse_de_reponse')\n")
      .replace(/\n {2}-- L'état du RIB \(MEG1-Q12, hypothèse\)/, (m) => `\n${/\n( {2}-- 10\. L'adresse de réponse[\s\S]*?\n {2}end if;\n\n)/.exec(posee)?.[1] ?? '?'}${m.slice(1)}`)
      .replace('remplace_id, auteur, logo_chemin, logo_sha256)\n', 'remplace_id, auteur, logo_chemin, logo_sha256,\n                                             adresse_de_reponse)\n')
      .replace('auth.uid(), v_logo_chemin, v_logo_sha256)\n', 'auth.uid(), v_logo_chemin, v_logo_sha256, v_adresse)\n')
    expect(posee).toBe(attendu)
    expect(MIGRATION).toContain(`<> '${md5(posee)}'`)
    expect(RETOUR).toContain(`is distinct from '${md5(posee)}' then`)
  })

  it('la préparée ne retire rien (elle passe par l’outil) ; son retour retire la fonction, la contrainte et la colonne', () => {
    expect(sansCommentaires(MIGRATION)).not.toMatch(/\b(drop|truncate)\b|delete\s+from/i)
    expect(RETOUR).toContain('drop function public.adresse_de_reponse_du_dossier(uuid);')
    expect(RETOUR).toContain('alter table public.parametres_facturation drop column adresse_de_reponse;')
    expect(RETOUR).toMatch(/CE QU'IL DÉTRUIT : l'adresse de réponse saisie/)
  })
})

describe('la règle de l’écran', () => {
  it('une seule adresse, sans espace ni signe qui en ferait deux, 254 caractères au plus ; nulle, rien à refuser', () => {
    const admises = ['praticien@example.test', 'Cabinet.Essai+factures@example.test', 'a_b-c%d@sous-domaine.example.fr', `${'a'.repeat(241)}@example.test`]
    const refusees = [
      'a@example.test, b@example.test', 'a@example.test;b@example.test', 'Nom <a@example.test>', '"a"@example.test', 'a @example.test',
      'a@example', 'a@example.t', 'a@exa_mple.test', 'é@example.test', 'a@example.test\r\nBcc: b@example.test', '', ' ',
      `${'a'.repeat(242)}@example.test`,
    ]
    for (const a of admises) expect(refusDeLAdresseDeReponse(a), a).toBeNull()
    for (const a of refusees) expect(refusDeLAdresseDeReponse(a), a).toBe(REFUS_DE_L_ADRESSE_DE_REPONSE)
    expect(refusDeLAdresseDeReponse(null)).toBeNull()
    expect(`${'a'.repeat(241)}@example.test`).toHaveLength(ADRESSE_DE_REPONSE_MAX)
  })
})

describe('la copie de send-email et le drapeau', () => {
  it('la constante de send-email redit le drapeau ; la forme et les types sont les mêmes', () => {
    expect(SEND_EMAIL).toContain(`\nconst ADRESSE_DE_REPONSE_EN_BASE = ${ADRESSE_DE_REPONSE_PREVUE}\n`)
    expect(SEND_EMAIL).toContain(`\nconst FORME_DE_L_ADRESSE_DE_REPONSE = /${FORME_DE_L_ADRESSE_DE_REPONSE.source}/\n`)
    expect(SEND_EMAIL).toContain(`\nconst TYPES_A_L_ADRESSE_DU_DOSSIER: readonly string[] = [${TYPES_A_L_ADRESSE_DU_DOSSIER.map((t) => `"${t}"`).join(', ')}]\n`)
    expect(SEND_EMAIL).toContain(`data.length > ${ADRESSE_DE_REPONSE_MAX}`)
  })

  it('le drapeau ne se lève qu’avec la migration rangée dans l’export', () => {
    expect(ADRESSE_DE_REPONSE_PREVUE).toBe(rangee)
  })
})

// Le champ du formulaire des paramètres (MAIL-REPONSE-Q1 (A)) : le drapeau en paramètre, joué dans ses deux états ; l'écran,
// ParametresVueAdresseDeReponse.test.tsx.
describe('le champ du formulaire', () => {
  it('une colonne absente de la lecture n’est pas une adresse nulle', () => {
    expect(adresseDeLaVersion({})).toBe('non lue')
    expect(adresseDeLaVersion({ adresse_de_reponse: null })).toBeNull()
    expect(adresseDeLaVersion({ adresse_de_reponse: 'praticien@example.test' })).toBe('praticien@example.test')
  })

  it('offert le drapeau levé seulement, et sur une version remplacée dont la colonne est lue', () => {
    for (const remplacee of [null, {}, { adresse_de_reponse: null }, { adresse_de_reponse: 'a@example.test' }]) {
      expect(champDeLAdresseOffert(remplacee, false)).toBe(false)
    }
    expect(champDeLAdresseOffert(null, true)).toBe(true)
    expect(champDeLAdresseOffert({ adresse_de_reponse: null }, true)).toBe(true)
    expect(champDeLAdresseOffert({ adresse_de_reponse: 'a@example.test' }, true)).toBe(true)
    expect(champDeLAdresseOffert({}, true)).toBe(false)
  })

  it('ce qui part : la clé, bords retirés, vide nulle ; rien le drapeau baissé, la colonne non lue ou le champ absent', () => {
    expect(adresseQuiPart('  a@example.test ')).toBe('a@example.test')
    expect(adresseQuiPart('   ')).toBeNull()
    expect(adresseEnvoyee(null, ' a@example.test ', true)).toEqual({ adresse_de_reponse: 'a@example.test' })
    expect(adresseEnvoyee({ adresse_de_reponse: 'b@example.test' }, '', true)).toEqual({ adresse_de_reponse: null })
    expect(adresseEnvoyee(null, 'a@example.test', false)).toEqual({})
    expect(adresseEnvoyee({}, 'a@example.test', true)).toEqual({})
    expect(adresseEnvoyee(null, undefined, true)).toEqual({})
  })
})
