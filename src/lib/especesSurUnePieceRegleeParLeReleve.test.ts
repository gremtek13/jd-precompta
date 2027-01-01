import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ESPECES_SUR_UNE_PIECE_REGLEE, especesRefuseesParLeReleve, FONCTION_DES_REGLEMENTS_DU_RELEVE, lireLesReglementsDuReleve,
  motifDesReglementsDuReleve, REGLEMENTS_DU_RELEVE_EN_LECTURE, REGLEMENTS_DU_RELEVE_ILLISIBLES, reglementsDuReleveDeMesPieces,
  reglementsDuReleveDemandesSelon, type ReglementsDuReleve,
} from './especesSurUnePieceRegleeParLeReleve'
import { motsDuCabinet } from './espaceVentes'

// COURSES2-Q1 : « Mes pièces » ne propose plus de payer en espèces une facture d'achat que le relevé règle déjà. Ses mots
// confrontés à la préparée 74, au caractère près, et à l'essai qui la rejoue ; ses états, côté fermé.

const PREPAREE = readFileSync('supabase/schema/20261227085430_caisse_hors_des_pieces_reglees_par_le_releve.sql', 'utf8')
const RETOUR = readFileSync('supabase/preparees/retour/20261225100100_retour_caisse_hors_des_pieces_reglees_par_le_releve.sql', 'utf8')
const ESSAI = readFileSync('supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql', 'utf8')
const enSql = (s: string) => `'${s.replace(/'/g, "''")}'`

describe('les mots, ceux de la préparée 74', () => {
  it('le refus au client est la phrase de l’écran, au caractère près, dans la préparée et dans son essai — jamais dans le retour', () => {
    expect(PREPAREE).toContain(`raise exception ${enSql(ESPECES_SUR_UNE_PIECE_REGLEE)}\n          using errcode = '23514';`)
    expect(ESSAI).toContain(enSql(ESPECES_SUR_UNE_PIECE_REGLEE))
    expect(RETOUR).not.toContain('réglerait deux fois')
  })

  it('aucun mot de la banque ni du cabinet dans ce que le client lit', () => {
    for (const phrase of [ESPECES_SUR_UNE_PIECE_REGLEE, REGLEMENTS_DU_RELEVE_ILLISIBLES, REGLEMENTS_DU_RELEVE_EN_LECTURE]) {
      expect(phrase).not.toMatch(/relevé|rapproch|banque|mouvement|virement|vous\b/i)
      expect(motsDuCabinet(phrase)).toEqual([])
    }
  })

  it('la lecture est celle de « Mes achats », sous les mêmes cases', () => {
    expect(FONCTION_DES_REGLEMENTS_DU_RELEVE).toBe('achats_regles_par_le_releve')
    const ecran = readFileSync('src/pages/ClientUpload.tsx', 'utf8')
    expect(ecran).toContain("supabase.rpc('achats_regles_par_le_releve', { p_dossier_id: id })")
  })
})

describe('la lecture est demandée', () => {
  it('sous « Achats » ET « Dossier », la caisse ouverte, le drapeau levé ; sinon jamais', () => {
    expect(reglementsDuReleveDemandesSelon(true, true, { achats: true, dossier: true })).toBe(true)
    expect(reglementsDuReleveDemandesSelon(true, true, { achats: false, dossier: true })).toBe(false)
    expect(reglementsDuReleveDemandesSelon(true, true, { achats: true, dossier: false })).toBe(false)
    expect(reglementsDuReleveDemandesSelon(true, false, { achats: true, dossier: true })).toBe(false)
    expect(reglementsDuReleveDemandesSelon(false, true, { achats: true, dossier: true })).toBe(false)
  })
})

describe('la lecture', () => {
  it('des identifiants : lus ; une erreur, une forme étrangère ou une requête qui lève : illisibles, jamais un ensemble vide', async () => {
    const lus = await lireLesReglementsDuReleve(Promise.resolve({ data: ['c0c0e740-0000-4000-8200-000000000001'], error: null }))
    expect(lus.etat).toBe('lus')
    expect(lus.etat === 'lus' && [...lus.ids]).toEqual(['c0c0e740-0000-4000-8200-000000000001'])
    expect((await lireLesReglementsDuReleve(Promise.resolve({ data: null, error: { message: 'Accès refusé', code: '42501' } }))).etat).toBe('illisibles')
    expect((await lireLesReglementsDuReleve(Promise.resolve({ data: { a: 1 }, error: null }))).etat).toBe('illisibles')
    expect((await lireLesReglementsDuReleve(Promise.reject(new TypeError('Load failed')))).etat).toBe('illisibles')
  })
})

describe('l’état et le refus, sur une pièce', () => {
  const achat = { id: 'p1', type_piece: 'achat' as const }
  const autreAchat = { id: 'p9', type_piece: 'achat' as const }
  const vente = { id: 'p1', type_piece: 'vente' as const }
  const lue = (ids: string[]) => ({ dossierId: 'd1', lecture: { etat: 'lus' as const, ids: new Set(ids) } })

  it('non demandée : « Mes pièces » d’hier, rien refusé', () => {
    const r = reglementsDuReleveDeMesPieces(false, lue(['p1']), 'd1')
    expect(r).toEqual({ etat: 'sans_objet' })
    expect(especesRefuseesParLeReleve(achat, r)).toBeNull()
  })

  it('pas revenue, ou revenue pour une autre société : l’achat refusé, la vente jamais', () => {
    for (const r of [reglementsDuReleveDeMesPieces(true, null, 'd1'), reglementsDuReleveDeMesPieces(true, lue(['p1']), 'd2')]) {
      expect(r.etat).toBe('attente')
      expect(especesRefuseesParLeReleve(achat, r)).toBe(REGLEMENTS_DU_RELEVE_EN_LECTURE)
      expect(especesRefuseesParLeReleve(vente, r)).toBeNull()
    }
  })

  it('illisible : l’achat refusé (côté fermé), son motif gardé pour l’infobulle', () => {
    const r = reglementsDuReleveDeMesPieces(true, { dossierId: 'd1', lecture: { etat: 'illisibles', motif: 'coupé' } }, 'd1')
    expect(especesRefuseesParLeReleve(achat, r)).toBe(REGLEMENTS_DU_RELEVE_ILLISIBLES)
    expect(motifDesReglementsDuReleve(r)).toBe('coupé')
  })

  it('lue : seule la facture d’achat que le relevé règle est refusée, sous la phrase de la base', () => {
    const r: ReglementsDuReleve = reglementsDuReleveDeMesPieces(true, lue(['p1']), 'd1')
    expect(especesRefuseesParLeReleve(achat, r)).toBe(ESPECES_SUR_UNE_PIECE_REGLEE)
    expect(especesRefuseesParLeReleve(autreAchat, r)).toBeNull()
    expect(especesRefuseesParLeReleve(vente, r)).toBeNull()
    expect(motifDesReglementsDuReleve(r)).toBeNull()
  })

  // La LIMITE de l'écran (relecture adverse du 26/12/2026, preparees-72-74#1) : la lecture ne rend jamais un avoir d'achat, que
  // la section 8 bis juge sur la valeur absolue de son TTC. Offert avant le clic, refusé par la base après : c'est dit en tête du
  // module, et l'essai le rejoue (étape « avoir d'achat rapproché »). Si la lecture venait à rendre les avoirs, ce test tombe.
  it('un avoir d’achat : jamais dans la lecture, donc offert avant le clic — la base le refuse après, et le module le dit', () => {
    const avoir = { id: 'p-avoir', type_piece: 'achat' as const }
    expect(especesRefuseesParLeReleve(avoir, reglementsDuReleveDeMesPieces(true, lue([]), 'd1'))).toBeNull()
    const lecture = readFileSync('supabase/schema/20261208052854_achats_regles_par_le_releve.sql', 'utf8')
    expect(lecture).toContain("p.type_piece = 'achat' and p.montant_ttc > 0")
    expect(lecture).toContain('un avoir ne l\'\'est jamais')
    expect(PREPAREE).toContain('round(abs(v_ttc) - abs(v_releve), 2) <= least(abs(v_ttc) * 0.02, 5)')
    expect(readFileSync('src/lib/especesSurUnePieceRegleeParLeReleve.ts', 'utf8')).toMatch(/ni un AVOIR D'ACHAT[\s\S]*refuse APRÈS le clic/)
    expect(ESSAI).toContain('avoir d\'\'achat rapproché')
  })

  it('« non demandés » de la lecture commune : sans objet', () => {
    expect(reglementsDuReleveDeMesPieces(true, { dossierId: 'd1', lecture: { etat: 'non_demandes' } }, 'd1')).toEqual({ etat: 'sans_objet' })
  })
})
