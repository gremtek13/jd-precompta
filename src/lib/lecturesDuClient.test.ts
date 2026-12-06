import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LECTURES_DU_CLIENT_RESSERREES, caseDossierDuRendu } from './caseDossier'
import {
  PHRASE_DE_LA_ROUTE_FERMEE, PHRASE_DE_TES_DEPOTS, ROUTES_DU_DOSSIER_ENTIER, TITRE_DE_TES_DEPOTS,
  filtreDeSesDepots, litLeDossierEntier, neLitQueSesDepots, ouvreLeDossierEntier, phraseDeLaPorteeIllisible, porteeDuRendu,
} from './lecturesDuClient'
import { ROUTES_DE_L_ESPACE_CLIENT } from './modulesDuCabinet'

// B6B, SECONDE PARTIE : LA RÈGLE DES ÉCRANS DU CLIENT DEVANT LE RESSERREMENT (conception 61, § 6.6).
const RACINE = resolve(__dirname, '../..')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/lecturesDuClient.ts'), 'utf8')
// B6c, rangée dans l'export (297) : cherchée par son nom, sa version étant celle de sa ligne d'historique.
const FICHIER_B6C = readdirSync(resolve(RACINE, 'supabase/schema')).filter((n) => n.endsWith('_lectures_du_client_resserrees.sql'))
const B6C = FICHIER_B6C.length === 1 ? readFileSync(resolve(RACINE, 'supabase/schema', FICHIER_B6C[0]), 'utf8') : ''

describe('le drapeau', () => {
  it('est levé depuis que B6c est dans l’export (une seule migration de ce nom) ; l’état baissé reste joué par paramètre', () => {
    expect(LECTURES_DU_CLIENT_RESSERREES).toBe(true)
    expect(FICHIER_B6C).toHaveLength(1)
    expect(B6C).toMatch(/LE RESSERREMENT DES LECTURES DU CLIENT/)
    // Plus de préparée de ce nom : elle ne se rejoue plus au banc.
    expect(readdirSync(resolve(RACINE, 'supabase/preparees')).filter((n) => n.includes('lectures_du_client_resserrees'))).toEqual([])
  })

  it('le module n’importe qu’un type, et ne sort nulle part', () => {
    const imports = MODULE.split('\n').filter((l) => /^import\b/.test(l))
    expect(imports).toEqual(["import type { CaseDossierLue } from './caseDossier'"])
    expect(MODULE).not.toMatch(/supabase|fetch\(|new Date|Date\.now/)
  })
})

describe('les routes du dossier entier', () => {
  it('sont des routes du client, et chacune lit ce que B6c ferme', () => {
    for (const r of ROUTES_DU_DOSSIER_ENTIER) expect(ROUTES_DE_L_ESPACE_CLIENT).toContain(r)
    // Ce que chacune lit, fermé sans « Dossier » par la préparée : les informations, les demandes, les cotisations.
    for (const table of ['informations_dossier', 'demandes_cabinet', 'cotisations_declarees']) expect(B6C).toContain(table)
  })

  it('baissé, toujours le dossier entier ; levé, la case lue', () => {
    expect(litLeDossierEntier(false, false)).toBe(true)
    expect(litLeDossierEntier(false, true)).toBe(true)
    expect(litLeDossierEntier(true, true)).toBe(true)
    expect(litLeDossierEntier(true, false)).toBe(false)
  })
})

describe('la portée, tirée de la case relue', () => {
  it('vraie : le dossier entier ; fausse : ses dépôts ; illisible : le côté fermé', () => {
    expect(porteeDuRendu(caseDossierDuRendu({ dossier: true }, null))).toEqual({ etat: 'dossier' })
    expect(porteeDuRendu(caseDossierDuRendu({ dossier: false }, null))).toEqual({ etat: 'ses_depots' })
    for (const [data, erreur] of [[null, { message: 'refus' }], [null, null], [{ ventes: true }, null], [{ dossier: 'oui' }, null]] as const) {
      const p = porteeDuRendu(caseDossierDuRendu(data, erreur))
      expect(p.etat).toBe('illisible')
      expect(ouvreLeDossierEntier(p)).toBe(false)
      expect(neLitQueSesDepots(p)).toBe(false)
    }
    expect(ouvreLeDossierEntier({ etat: 'en_cours' })).toBe(false)
    expect(neLitQueSesDepots({ etat: 'en_cours' })).toBe(false)
  })

  it('le filtre de ses dépôts : l’auteur d’une pièce, le déposant d’un document ; sans session, rien', () => {
    expect(filtreDeSesDepots('u1')).toEqual({ pieces: ['uploaded_by', 'u1'], documents: ['deposant', 'u1'] })
    for (const sans of [null, undefined, '']) expect(filtreDeSesDepots(sans)).toBeNull()
    // Les deux colonnes, celles que B6c juge.
    expect(B6C).toMatch(/uploaded_by/)
    expect(B6C).toMatch(/deposant/)
  })
})

describe('les mots', () => {
  it('tutoient et ne nomment aucun onglet du cabinet', () => {
    const textes = [PHRASE_DE_TES_DEPOTS, PHRASE_DE_LA_ROUTE_FERMEE, phraseDeLaPorteeIllisible(), TITRE_DE_TES_DEPOTS]
    for (const t of textes) {
      expect(t).not.toMatch(/\bvous\b|\bvotre\b|\bvos\b/i)
      expect(t).not.toMatch(/onglet|Accès|Justificatifs|Vue d'ensemble|Banque\b/)
    }
    expect(PHRASE_DE_TES_DEPOTS).toMatch(/toi-même/)
    expect(PHRASE_DE_TES_DEPOTS).toMatch(/e-mail/)
  })
})
