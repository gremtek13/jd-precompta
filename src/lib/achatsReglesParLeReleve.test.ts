import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ACHATS_REGLES_ILLISIBLES, ACHATS_REGLES_PAR_LE_RELEVE_PREVUS, CE_QUE_LA_CASE_ACHATS_OUVRE_DU_RELEVE, FONCTION_DES_ACHATS_REGLES,
  REFUS_DES_ACHATS_REGLES, REGLEE_PAR_LE_RELEVE, achatsReglesDeLaReponse, regleeParLeReleve,
} from './achatsReglesParLeReleve'
import { SEUIL_ALIGNEMENT_PLAFOND_EUR, SEUIL_ALIGNEMENT_RELATIF } from './alignementBanque'
import { partsDesPaiements } from './rattachement'

// LES FACTURES D'ACHAT RÉGLÉES PAR LE RELEVÉ, DITES AU CLIENT « ACHATS » (ACHREG-Q2 (B) ; la préparée 38, 303) : le drapeau, la
// pureté du module, la fonction de la migration confrontée à ce que le module redit (son nom, son refus, ses droits, ce
// qu'elle rend) et à la règle de l'application (`partsDesPaiements`, l'écart d'alignement), rejouée en centimes sur une
// batterie. Ce que la base en fait, l'essai le joue : supabase/essais/achatsReglesParLeReleve.sql.
const RACINE = process.cwd()
const NOM = 'achats_regles_par_le_releve'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261207220100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/achatsReglesParLeReleve.sql'), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/achatsReglesParLeReleve.ts'), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const enSql = (texte: string) => texte.replace(/'/g, "''")
const CODE = sansCommentaires(MIGRATION)
const DEBUT = CODE.search(new RegExp(`create function public\\.${NOM}\\(`, 'i'))
const CORPS = CODE.slice(DEBUT, CODE.indexOf('$$;', DEBUT))

describe('les achats réglés par le relevé : le drapeau et les fichiers', () => {
  it('se lève avec la migration dans l’export (303, 08/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(ACHATS_REGLES_PAR_LE_RELEVE_PREVUS).toBe(exportee)
    expect(ACHATS_REGLES_PAR_LE_RELEVE_PREVUS).toBe(true)
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261208052854_${NOM}.sql`])
    expect(existsSync(resolve(RACINE, 'supabase/essais/achatsReglesParLeReleve.sql'))).toBe(true)
    expect(FONCTION_DES_ACHATS_REGLES).toBe(NOM)
  })

  it('le module n’importe rien, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/^import\b/m)
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })

  it('le retour ne retire que la fonction ; la migration ne contient aucun mot qui retienne l’outil', () => {
    const retour = sansCommentaires(RETOUR)
    expect(retour.match(/\bdrop\b/g)).toHaveLength(1)
    expect(retour).toContain(`drop function public.${NOM}(uuid);`)
    expect(CODE).not.toMatch(/\b(drop|delete|truncate)\b/i)
  })
})

describe('les achats réglés par le relevé : la fonction de la migration', () => {
  it('une fonction security definer, stable, au chemin fixé, qui rend un tableau d’identifiants — et rien d’autre', () => {
    expect(CODE.match(/create function/gi)).toHaveLength(1)
    expect(CORPS).toContain(`create function public.${NOM}(p_dossier_id uuid) returns uuid[]`)
    const entete = CORPS.slice(0, CORPS.indexOf('as $$'))
    for (const mot of ['language plpgsql', 'stable', 'security definer', 'set search_path = public']) expect(entete, mot).toContain(mot)
    expect(CODE).toContain(`revoke execute on function public.${NOM}(uuid) from public, anon;`)
    expect(CODE).toContain(`grant execute on function public.${NOM}(uuid) to authenticated;`)
    // Ce qui sort : l'identifiant de la pièce, agrégé et trié ; aucune autre colonne n'est rendue.
    expect(CORPS).toContain('select array_agg(p.id order by p.id)')
    expect(CORPS.match(/array_agg\(/g)).toHaveLength(1)
  })

  it('juge l’accès — « Achats » ET « Dossier » — avant toute autre lecture, sous les mots que le module redit', () => {
    const premiereLecture = CORPS.search(/\bfrom public\./)
    const acces = CORPS.slice(0, premiereLecture)
    expect(premiereLecture).toBeGreaterThan(0)
    expect(acces).toContain("public.client_du_dossier(p_dossier_id, 'achats')")
    expect(acces).toContain("public.client_du_dossier(p_dossier_id, 'dossier')")
    expect(acces).toContain(`raise exception '${enSql(REFUS_DES_ACHATS_REGLES)}' using errcode = '42501';`)
    expect(CORPS.match(/raise exception/g)).toHaveLength(1)
    expect(ESSAI).toContain(`'${enSql(REFUS_DES_ACHATS_REGLES)}'`)
  })

  it('la règle de l’application : le relevé rapproché, les parts des virements groupés, l’écart d’alignement', () => {
    expect(CORPS.match(/l\.statut = 'rapprochee'/g)).toHaveLength(2)
    expect(CORPS).toContain('l.reglement_groupe and g.piece_id is not null')
    expect(CORPS).toContain("p.type_piece = 'achat' and p.montant_ttc > 0")
    expect(CORPS).toContain('round(n.net, 2) <> 0')
    expect(CORPS).toContain(
      `round(p.montant_ttc - abs(n.net), 2) <= least(p.montant_ttc * ${SEUIL_ALIGNEMENT_RELATIF}, ${SEUIL_ALIGNEMENT_PLAFOND_EUR})`)
    // Ni la caisse, ni les encaissements des ventes : le relevé du cabinet seul.
    expect(CORPS).not.toMatch(/caisse|encaissement/)
  })

  it('la garde de tête suppose `client_du_dossier` telle que l’export la porte, à l’empreinte de son corps', () => {
    const fichiers = readdirSync(resolve(RACINE, 'supabase/schema')).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort()
    let corps: string | null = null
    for (const f of fichiers) {
      const texte = readFileSync(resolve(RACINE, 'supabase/schema', f), 'utf8')
      const debut = texte.lastIndexOf('function public.client_du_dossier(p_dossier_id uuid, p_droit text)')
      if (debut < 0) continue
      const ouverture = texte.indexOf('as $$', debut) + 'as $$'.length
      corps = texte.slice(ouverture, texte.indexOf('$$;', ouverture)).replace(/\r\n/g, '\n')
    }
    expect(corps).not.toBeNull()
    const empreinte = createHash('md5').update(corps ?? '').digest('hex')
    expect(CODE).toContain(`('client_du_dossier(uuid,text)', '${empreinte}')`)
  })
})

describe('les achats réglés par le relevé : la règle de la base contre celle de l’application', () => {
  // La règle de la fonction, rejouée en centimes entiers (la base calcule en décimal exact) : un TTC positif, une somme signée
  // non nulle, `round(ttc - |net|, 2) <= least(ttc * 0.02, 5)`.
  const regleeSelonLaBase = (ttc: number | null, paiements: readonly number[]) => {
    if (ttc === null || ttc <= 0) return false
    const ttcC = Math.round(ttc * 100)
    const netC = paiements.reduce((s, m) => s + Math.round(m * 100), 0)
    if (netC === 0) return false
    const resteC = ttcC - Math.abs(netC)
    return resteC * 100 <= ttcC * 2 && resteC <= 500
  }
  const regleeSelonLApplication = (ttc: number, paiements: readonly number[]) =>
    partsDesPaiements({ montant_ttc: ttc }, paiements.map((montant) => ({ date: '2026-03-10', montant }))).reste === 0

  it('sur une batterie aux bords de l’écart d’alignement, les deux disent la même chose', () => {
    const ecarts: string[] = []
    let essais = 0
    for (let ttcC = 1; ttcC <= 120000; ttcC += 13) {
      const ttc = ttcC / 100
      const seuilC = Math.min(Math.floor((ttcC * 2) / 100), 500)
      for (const resteC of [seuilC - 1, seuilC, seuilC + 1, -300, 0]) {
        if (ttcC - resteC <= 0) continue
        // Un débit qui laisse ce reste ; puis le même en deux paiements, puis un prélèvement rejeté qui le défait.
        const paye = (ttcC - resteC) / 100
        const moitie = Math.floor((ttcC - resteC) / 2) / 100
        const jeux = [[-paye], [-moitie, -(Math.round(paye * 100) - Math.round(moitie * 100)) / 100], [-paye, paye]]
        for (const jeu of jeux) {
          essais += 1
          if (regleeSelonLaBase(ttc, jeu) !== regleeSelonLApplication(ttc, jeu)) ecarts.push(`${ttc} ${JSON.stringify(jeu)}`)
        }
      }
    }
    expect(essais).toBeGreaterThan(40000)
    expect(ecarts).toEqual([])
  })

  it('un avoir, un TTC non lu ou aucun paiement ne sont jamais réglés', () => {
    expect(regleeSelonLaBase(-50, [50])).toBe(false)
    expect(regleeSelonLaBase(null, [-40])).toBe(false)
    expect(regleeSelonLaBase(80, [])).toBe(false)
    expect(regleeSelonLaBase(100, [-100, 100])).toBe(false)
  })
})

describe('les achats réglés par le relevé : la réponse et les mots', () => {
  it('seul un tableau d’identifiants se croit ; la facture n’est réglée que d’une lecture qui l’a dite', () => {
    const id = 'c0e38000-0000-4000-8000-0000000000e1'
    expect([...(achatsReglesDeLaReponse([id]) ?? [])]).toEqual([id])
    expect(achatsReglesDeLaReponse([])?.size).toBe(0)
    for (const mauvaise of [null, undefined, id, {}, [1], [id, 'e1'], [`${id} `], [id.toUpperCase()]]) {
      expect(achatsReglesDeLaReponse(mauvaise), JSON.stringify(mauvaise)).toBeNull()
    }
    expect(regleeParLeReleve(id, { etat: 'lus', ids: new Set([id]) })).toBe(true)
    expect(regleeParLeReleve(id, { etat: 'lus', ids: new Set() })).toBe(false)
    expect(regleeParLeReleve(id, { etat: 'non_demandes' })).toBe(false)
    expect(regleeParLeReleve(id, { etat: 'illisibles', motif: 'refus' })).toBe(false)
  })

  it('le client est tutoyé, le cabinet vouvoyé ; aucun mot ne promet un montant ni une date de la banque', () => {
    for (const texte of [REGLEE_PAR_LE_RELEVE, ACHATS_REGLES_ILLISIBLES]) expect(texte).toMatch(/\bton\b/i)
    expect(CE_QUE_LA_CASE_ACHATS_OUVRE_DU_RELEVE).toContain('votre rapprochement')
    expect(CE_QUE_LA_CASE_ACHATS_OUVRE_DU_RELEVE).toContain('jamais un montant, une date, un libellé ni un compte de la banque')
  })
})
