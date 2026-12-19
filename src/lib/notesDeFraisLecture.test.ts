import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  colonnesDeLaNote, lireLesNotesDeFraisDesControles, lireLesNotesDeFraisDuDossier, lireMesNotesDeFrais, notesDeFraisDesControles,
} from './notesDeFraisLecture'

// Ce que « Mes notes de frais » lit (étape B8) : RIEN, drapeau baissé (la table n'existe pas avant B7) ; levé, les cases
// « Notes de frais » et « Achats » relues à la base, seul `true` accorde. B8-Q1 (12/11/2026) : « Achats » SEUL ouvre la
// lecture (les décisions), et la lecture rend `frais` faux pour que l'écran taise la saisie ; ni l'une ni l'autre, `sans_frais`.

const faux = vi.hoisted(() => ({
  drapeau: true,
  justificatif: false,
  millesime: false,
  droits: { data: { frais: true, achats: false } as unknown, error: null as unknown },
  lues: [] as string[],
  colonnes: [] as string[],
  refuser: null as string | null,
  lever: null as string | null,
}))

vi.mock('./notesDeFrais', async (original) => ({
  ...await original<typeof import('./notesDeFrais')>(),
  get NOTES_DE_FRAIS_PREVUES() { return faux.drapeau },
  get JUSTIFICATIF_AU_NOM_DE_PREVU() { return faux.justificatif },
  get BAREME_DU_DERNIER_MILLESIME_PREVU() { return faux.millesime },
}))
vi.mock('./supabase', () => {
  const requete = (table: string) => {
    const r = {
      select: (c: string) => { faux.colonnes.push(`${table}: ${c}`); return r }, order: () => r, eq: () => r, in: () => r,
      range: () => {
        faux.lues.push(table)
        if (faux.lever === table) throw new Error('requête rompue')
        return Promise.resolve(faux.refuser === table
          ? { data: null, error: { message: 'refus fictif' }, count: null }
          : { data: [], error: null, count: 0 })
      },
    }
    return r
  }
  return { supabase: { from: requete, rpc: (nom: string) => { faux.lues.push(`rpc:${nom}`); return Promise.resolve(faux.droits) } } }
})

afterEach(() => {
  faux.drapeau = true; faux.justificatif = false; faux.millesime = false; faux.droits = { data: { frais: true, achats: false }, error: null }; faux.lues = []
  faux.colonnes = []
  faux.refuser = null; faux.lever = null
})

// Lot L3 : la section du cabinet lit aussi les accès du dossier et leur case « Achats » — à part : refusée, elle ne fait tomber
// ni les notes ni leurs justificatifs —, et le type de chaque justificatif.
describe('les notes de frais du dossier, côté cabinet : les accès et leur case « Achats » (lot L3)', () => {
  it('drapeau baissé : rien ne se lit, les trois lectures en échec', async () => {
    faux.drapeau = false
    const l = await lireLesNotesDeFraisDuDossier('d1')
    expect([l.lesNotes.complete, l.justificatifs.complete, l.acces.complete]).toEqual([false, false, false])
    expect(faux.lues).toEqual([])
  })

  it('levé : les accès avec leur case « Achats » ; leur refus ne fait tomber que leur lecture', async () => {
    const l = await lireLesNotesDeFraisDuDossier('d1')
    expect(faux.colonnes).toContain('memberships: id, dossier_id, user_id, droit_achats')
    expect([l.lesNotes.complete, l.justificatifs.complete, l.acces.complete]).toEqual([true, true, true])
    faux.refuser = 'memberships'
    const refusee = await lireLesNotesDeFraisDuDossier('d1')
    expect([refusee.lesNotes.complete, refusee.justificatifs.complete, refusee.acces.complete]).toEqual([true, true, false])
    // Une requête qui LÈVE ne fait pas rejeter la lecture : elle tombe du côté signalé, avec son motif.
    faux.refuser = null
    faux.lever = 'memberships'
    const rompue = await lireLesNotesDeFraisDuDossier('d1')
    expect([rompue.lesNotes.complete, rompue.acces.complete, rompue.acces.motif]).toEqual([true, false, 'requête rompue'])
  })
})

// L3-Q3 (A) : ce que les contrôles reçoivent, les deux états du drapeau.
describe('les notes de frais des contrôles', () => {
  it('drapeau baissé : sans objet, sans un appel ; levé : les trois lectures de la section, gardées avec leur dossier', async () => {
    faux.drapeau = false
    expect(await lireLesNotesDeFraisDesControles('d1')).toEqual({ etat: 'sans_objet' })
    expect(faux.lues).toEqual([])
    faux.drapeau = true
    const lues = await lireLesNotesDeFraisDesControles('d1')
    expect(lues.etat).toBe('lues')
    expect(faux.lues).toContain('notes_de_frais')
    const section = await lireLesNotesDeFraisDuDossier('d1')
    expect(notesDeFraisDesControles(section, 'd2')).toEqual({ etat: 'sans_objet' })
    expect(notesDeFraisDesControles(null, 'd1')).toEqual({ etat: 'sans_objet' })
  })
})

describe('« Mes notes de frais » : les cases relues à la base', () => {
  it('drapeau baissé : rien ne se lit, et l’échec se dit', async () => {
    faux.drapeau = false
    expect((await lireMesNotesDeFrais('d1', 'u1')).etat).toBe('echec')
    expect(faux.lues).toEqual([])
  })

  it('« Notes de frais » : la saisie ; « Achats » seul : les décisions sans la saisie (B8-Q1) ; aucune des deux : sans_frais', async () => {
    const avecFrais = await lireMesNotesDeFrais('d1', 'u1')
    expect(avecFrais.etat === 'lues' && [avecFrais.frais, avecFrais.achats]).toEqual([true, false])
    faux.droits = { data: { frais: false, achats: true }, error: null }
    const achatsSeul = await lireMesNotesDeFrais('d1', 'u1')
    expect(achatsSeul.etat === 'lues' && [achatsSeul.frais, achatsSeul.achats, achatsSeul.lesNotes.complete]).toEqual([false, true, true])
    // Seul `true` accorde : une chaîne n'est pas une case cochée.
    faux.droits = { data: { frais: 'true', achats: 'true' }, error: null }
    expect(await lireMesNotesDeFrais('d1', 'u1')).toEqual({ dossierId: 'd1', etat: 'sans_frais' })
    faux.droits = { data: { frais: false, achats: false }, error: null }
    expect(await lireMesNotesDeFrais('d1', 'u1')).toEqual({ dossierId: 'd1', etat: 'sans_frais' })
  })
})

// MANQ2-Q2 (A) : `justificatif_au_nom_de` n'est nommé que sous son drapeau (la préparée n° 41) — avant sa migration, PostgREST
// refuserait toute la lecture des notes pour une colonne inconnue.
describe('la colonne du justificatif au nom de l’entreprise, sous son drapeau seul', () => {
  it('baissé : les colonnes de B7, aux deux lectures ; levé : la colonne en plus, aux deux', async () => {
    expect(colonnesDeLaNote(false, false)).not.toContain('justificatif_au_nom_de')
    expect(colonnesDeLaNote(true, false)).toBe(`${colonnesDeLaNote(false, false)}, justificatif_au_nom_de`)
    await lireMesNotesDeFrais('d1', 'u1')
    await lireLesNotesDeFraisDuDossier('d1')
    const notes = () => faux.colonnes.filter((c) => c.startsWith('notes_de_frais: '))
    expect(notes()).toEqual([`notes_de_frais: ${colonnesDeLaNote(false, false)}`, `notes_de_frais: ${colonnesDeLaNote(false, false)}`])
    faux.colonnes = []
    faux.justificatif = true
    await lireMesNotesDeFrais('d1', 'u1')
    await lireLesNotesDeFraisDuDossier('d1')
    expect(notes()).toEqual([`notes_de_frais: ${colonnesDeLaNote(true, false)}`, `notes_de_frais: ${colonnesDeLaNote(true, false)}`])
  })
})

// KM2027-Q1 : `millesime_du_bareme` n'est nommé que sous son drapeau (la préparée n° 60, pas appliquée) — même règle.
describe('la colonne du millésime du barème d’une note, sous son drapeau seul', () => {
  it('baissé : les colonnes d’hier, à l’octet ; levé : la colonne en plus, en dernier, aux deux lectures', async () => {
    const hier = 'id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc, montant_tva, distance_km, '
      + 'vehicule_type, puissance_fiscale, electrique, piece_id, etat, version, cree_le, soumise_le, approuvee_le, refusee_le, '
      + 'motif_refus, remboursee_le, date_remboursement, moyen_remboursement'
    expect(colonnesDeLaNote(false, false)).toBe(hier)
    expect(colonnesDeLaNote(true, false)).toBe(`${hier}, justificatif_au_nom_de`)
    expect(colonnesDeLaNote(false, true)).toBe(`${hier}, millesime_du_bareme`)
    expect(colonnesDeLaNote(true, true)).toBe(`${hier}, justificatif_au_nom_de, millesime_du_bareme`)
    const notes = () => faux.colonnes.filter((c) => c.startsWith('notes_de_frais: '))
    faux.justificatif = true
    await lireMesNotesDeFrais('d1', 'u1')
    await lireLesNotesDeFraisDuDossier('d1')
    expect(notes()).toEqual([`notes_de_frais: ${hier}, justificatif_au_nom_de`, `notes_de_frais: ${hier}, justificatif_au_nom_de`])
    faux.colonnes = []
    faux.millesime = true
    await lireMesNotesDeFrais('d1', 'u1')
    await lireLesNotesDeFraisDuDossier('d1')
    expect(notes()).toEqual([`notes_de_frais: ${hier}, justificatif_au_nom_de, millesime_du_bareme`,
      `notes_de_frais: ${hier}, justificatif_au_nom_de, millesime_du_bareme`])
  })
})
