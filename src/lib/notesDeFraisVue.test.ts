import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { motsDuCabinet } from './espaceVentes'
import { LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS, LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS_CLIENT } from './droitsAcces'
import { JUSTIFICATIFS_AU_NOM_DE, REFUS_DES_NOTES, REFUS_LIBERE_LE_JUSTIFICATIF_PREVU, refusDeLaSaisie } from './notesDeFrais'
import {
  attentionDuJustificatifAuNomDe, choixDuJustificatifAuNomDe, FACTURE_A_TON_ACTIVITE, justificatifAuNomDeDitAuCabinet,
  justificatifAuNomDeDitAuClient,
  confirmationDeLApprobation, confirmationDeLaSoumission, confirmationDuRefus, confirmationDuRemboursement, confirmationDuRetrait,
  cumulDesKilometres, etatDuJustificatif, formulaireDeLaNote, formulaireNeuf, gestesDeLaNote, justificatifsCitables,
  mesNotesDeFraisOuvertes, saisieOuverte, SANS_LA_SAISIE, AUCUNE_NOTE_A_DECIDER, montantDesKilometres, notesAMontrer, parametresDeLEnregistrement, passagesDeLaNote,
  avisDuBaremeDeLaNote, detailDesKilometres, millesimeDuFormulaire,
  personneDiteAuClient, PRESENTATION_DE_MES_NOTES_DE_FRAIS, refusDeLaSoumission, refusDuMotifDeRefus, refusDuRemboursement,
  SANS_LA_CASE_FRAIS, saisieDuFormulaire, signalDeLaNote, signalDeLaTranche, type FormulaireDeNote, type NoteDeFrais,
  type PieceDeLAuteur,
} from './notesDeFraisVue'

// LES NOTES DE FRAIS À L'ÉCRAN (ligne 51.5, étape B8) : la règle et les mots, confrontés à la migration (B7, en production
// depuis le 03/12/2026) — les paramètres de `enregistrer_note_de_frais`, ce qu'une note cite, ce qu'un profil peut en
// faire —, et les mots du client.

const SCHEMA = new URL('../../supabase/schema/', import.meta.url)
const MIGRATION = readFileSync(new URL(readdirSync(SCHEMA).find((n) => /^\d{14}_notes_de_frais\.sql$/.test(n))!, SCHEMA), 'utf8')
// MANQ2-Q2 (A) : la préparée n° 41 (309, en production depuis le 09/12/2026), qui ajoute la forme à quinze paramètres.
const PREPAREE_41 = readFileSync(new URL('../../supabase/schema/20261209124216_justificatif_au_nom_de_l_entreprise.sql', import.meta.url), 'utf8')

const note = (n: Partial<NoteDeFrais>): NoteDeFrais => ({
  id: 'n1', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-11-02', nature: 'repas',
  motif: 'Déjeuner fictif', montant_ttc: 24.5, montant_tva: 2.23, distance_km: null, vehicule_type: null, puissance_fiscale: null,
  electrique: null, piece_id: 'p1', etat: 'brouillon', version: 1, cree_le: '2026-11-02T10:00:00Z', soumise_le: null,
  approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null,
  ...n,
})
const km = (n: Partial<NoteDeFrais>): NoteDeFrais => note({
  nature: 'kilometres', montant_ttc: 23.81, montant_tva: 0, piece_id: null, distance_km: 45, vehicule_type: 'voiture',
  puissance_fiscale: 3, electrique: false, ...n,
})
const piece = (p: Partial<PieceDeLAuteur>): PieceDeLAuteur => ({
  id: 'p1', dossier_id: 'd1', nom_fichier: 'ticket.pdf', statut: 'a_valider', uploaded_by: 'u1', date_piece: '2026-11-02',
  montant_ttc: 24.5, created_at: '2026-11-02T09:00:00Z', ...p,
})
const formulaire = (f: Partial<FormulaireDeNote>): FormulaireDeNote => ({ ...formulaireNeuf('2026-11-11'), ...f })

describe('« Mes notes de frais » et ses justificatifs', () => {
  it('l’écran n’existe qu’avec la migration et la case « Notes de frais »', () => {
    expect(mesNotesDeFraisOuvertes(true, { frais: true, achats: false })).toBe(true)
    expect(mesNotesDeFraisOuvertes(false, { frais: true, achats: true })).toBe(false)
    expect(mesNotesDeFraisOuvertes(true, { frais: false, achats: false })).toBe(false)
    // B8-Q1 : « Achats » seul ouvre l'écran (les décisions), jamais la saisie.
    expect(mesNotesDeFraisOuvertes(true, { frais: false, achats: true })).toBe(true)
    expect(mesNotesDeFraisOuvertes(false, { frais: false, achats: true })).toBe(false)
    expect(saisieOuverte({ frais: false })).toBe(false)
    expect(saisieOuverte({ frais: true })).toBe(true)
  })

  it('un justificatif citable : déposé par l’auteur dans ce dossier, à valider, cité par aucune autre note (B7-Q2)', () => {
    const pieces = [
      piece({}), piece({ id: 'p2', uploaded_by: 'u2' }), piece({ id: 'p3', statut: 'validee' }), piece({ id: 'p4' }),
      piece({ id: 'p5', dossier_id: 'd2' }), piece({ id: 'p6', created_at: '2026-11-05T09:00:00Z' }),
    ]
    const notes = [note({ id: 'n1', piece_id: 'p1' }), note({ id: 'n2', piece_id: 'p4' })]
    expect(justificatifsCitables(pieces, notes, 'u1', 'd1', null).map((p) => p.id)).toEqual(['p6'])
    // La note qui le cite déjà le garde.
    expect(justificatifsCitables(pieces, notes, 'u1', 'd1', 'n1').map((p) => p.id)).toEqual(['p6', 'p1'])
  })

  it('l’état du justificatif donne à `refusDeLaSaisie` les refus de la base, dans son ordre', () => {
    const notes = [note({ id: 'n2', piece_id: 'p4' })]
    const pieces = [piece({}), piece({ id: 'p2', uploaded_by: 'u2' }), piece({ id: 'p3', statut: 'validee' }), piece({ id: 'p4' })]
    const refus = (pieceId: string) => refusDeLaSaisie(saisieDuFormulaire(formulaire({ nature: 'repas', motif: 'Déjeuner', ttc: '24,50', pieceId }), false), {
      aujourdHui: '2026-11-11', achats: false, justificatif: etatDuJustificatif(pieceId, pieces, notes, 'u1', 'd1', null),
      dernierMillesime: false,
    })
    expect(refus('p1')).toBeNull()
    expect(refus('p2')).toBe(REFUS_DES_NOTES.justificatifDeLAuteur)
    expect(refus('inconnue')).toBe(REFUS_DES_NOTES.justificatifDeLAuteur)
    expect(refus('p3')).toBe(REFUS_DES_NOTES.justificatifValide)
    expect(refus('p4')).toBe(REFUS_DES_NOTES.justificatifCite)
    expect(etatDuJustificatif(null, pieces, notes, 'u1', 'd1', null)).toBeNull()
  })
})

describe('le formulaire, tel qu’il part', () => {
  it('des kilomètres : le montant du barème de l’année, ni TVA ni justificatif, même saisis avant de changer de nature', () => {
    const f = formulaire({
      nature: 'kilometres', motif: 'Rendez-vous', date: '2026-11-02', distance: '45', vehicule: 'voiture', puissance: '3',
      electrique: 'non', ttc: '99', tva: '5', pieceId: 'p1',
    })
    expect(montantDesKilometres(f, false)).toBe(23.81)
    const s = saisieDuFormulaire(f, false)
    expect(s).toMatchObject({ montantTtc: 23.81, montantTva: null, pieceId: null, distanceKm: 45,
      vehicule: { type: 'voiture', puissanceFiscale: 3, electrique: false } })
    expect(refusDeLaSaisie(s, { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false })).toBeNull()
    // Sans barème pour l'année, rien ne se calcule à sa place.
    expect(montantDesKilometres({ ...f, date: '2019-03-01' }, false)).toBeNull()
    expect(refusDeLaSaisie(saisieDuFormulaire({ ...f, date: '2019-03-01' }, false), { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false }))
      .toBe(REFUS_DES_NOTES.baremeAbsent(2019))
  })

  it('une dépense : ni distance ni véhicule, une TVA illisible refusée, jamais un zéro inventé', () => {
    const f = formulaire({ nature: 'repas', motif: 'Déjeuner', ttc: '24,50', tva: '2,2,3', distance: '45', vehicule: 'voiture' })
    const s = saisieDuFormulaire(f, false)
    expect(s).toMatchObject({ montantTtc: 24.5, distanceKm: null, vehicule: null })
    expect(refusDeLaSaisie(s, { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false })).toBe(REFUS_DES_NOTES.tva)
    expect(saisieDuFormulaire({ ...f, tva: '' }, false).montantTva).toBeNull()
    // La règle commune des nombres saisis : les milliers recopiés se lisent, des espaces hors des milliers se refusent.
    expect(saisieDuFormulaire({ ...f, ttc: '1 234,56', tva: '205,76 €' }, false)).toMatchObject({ montantTtc: 1234.56, montantTva: 205.76 })
    expect(saisieDuFormulaire({ ...f, ttc: '12 34' }, false).montantTtc).toBeNull()
    expect(refusDeLaSaisie(saisieDuFormulaire({ ...f, ttc: 'douze' }, false), { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false }))
      .toBe(REFUS_DES_NOTES.ttc)
  })

  it('la note d’un salarié se refuse sans « Achats » (B7-Q1)', () => {
    const s = saisieDuFormulaire(formulaire({ pourUnSalarie: true, salarie: 'Salarié fictif', nature: 'repas', motif: 'Déjeuner', ttc: '10' }), false)
    expect(refusDeLaSaisie(s, { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false })).toBe(REFUS_DES_NOTES.salarieSansAchats)
    expect(refusDeLaSaisie(s, { aujourdHui: '2026-11-11', achats: true, justificatif: null, dernierMillesime: false })).toBeNull()
  })

  it('les paramètres sont ceux de `enregistrer_note_de_frais`, dans son ordre ; un brouillon relu retient sa version', () => {
    const entete = /create function public\.enregistrer_note_de_frais\(([^)]*)\)/i.exec(MIGRATION)![1]
    const noms = [...entete.matchAll(/\b(p_[a-z_]+)\s/g)].map((m) => m[1])
    const f = formulaireDeLaNote(note({ version: 4 }))
    const p = parametresDeLEnregistrement('d1', f, saisieDuFormulaire(f, false), false)
    expect(Object.keys(p)).toEqual(noms)
    expect(p).toMatchObject({ p_note_id: 'n1', p_version_lue: 4, p_montant_ttc: 24.5, p_montant_tva: 2.23, p_piece_id: 'p1' })
    expect(formulaireDeLaNote(km({})).ttc).toBe('')
  })

  it('le justificatif dit en base (MANQ2-Q2 (A)) : les quinze paramètres de la forme de la préparée n° 41, dans son ordre', () => {
    const entete = /create function public\.enregistrer_note_de_frais\(([^)]*)\)/i.exec(PREPAREE_41)![1]
    const noms = [...entete.matchAll(/\b(p_[a-z_]+)\s/g)].map((m) => m[1])
    expect(noms).toHaveLength(15)
    const f = formulaireDeLaNote(note({ version: 4, justificatif_au_nom_de: 'entreprise' }))
    const p = parametresDeLEnregistrement('d1', f, saisieDuFormulaire(f, false), true)
    expect(Object.keys(p)).toEqual(noms)
    expect(p.p_justificatif_au_nom_de).toBe('entreprise')
    // Rien n'en est dit : le paramètre part nul, et la forme à quinze le garde nul.
    const neuf = formulaire({ nature: 'repas', motif: 'Déjeuner', ttc: '10' })
    expect(parametresDeLEnregistrement('d1', neuf, saisieDuFormulaire(neuf, false), true).p_justificatif_au_nom_de).toBeNull()
    // Le drapeau baissé : la forme de B7, à l'octet — la valeur saisie ne part pas.
    expect(parametresDeLEnregistrement('d1', f, saisieDuFormulaire(f, false), false)).not.toHaveProperty('p_justificatif_au_nom_de')
  })
})

describe('les kilomètres de l’année et la première tranche (B7-Q3)', () => {
  it('le cumul d’une personne, pour un type de véhicule et une année ; ni retirée, ni refusée, ni la note remplacée', () => {
    const notes = [
      km({ id: 'a', distance_km: 3000 }), km({ id: 'b', distance_km: 1000, etat: 'soumise' }),
      km({ id: 'c', distance_km: 900, etat: 'refusee' }), km({ id: 'd', distance_km: 800, etat: 'retiree' }),
      km({ id: 'e', distance_km: 700, beneficiaire_salarie: 'Salarié fictif' }), km({ id: 'f', distance_km: 600, auteur: 'u2' }),
      km({ id: 'g', distance_km: 500, date_depense: '2025-06-01' }), km({ id: 'h', distance_km: 400, vehicule_type: 'moto' }),
    ]
    const moi = { auteur: 'u1', beneficiaire_salarie: null }
    expect(cumulDesKilometres(notes, moi, 2026, 'voiture', null)).toBe(4000)
    expect(cumulDesKilometres(notes, moi, 2026, 'voiture', 'a')).toBe(1000)
    expect(cumulDesKilometres(notes, { auteur: 'u1', beneficiaire_salarie: 'Salarié fictif' }, 2026, 'voiture', null)).toBe(700)
  })

  it('au-delà de la première tranche, le signal ; en deçà, rien ; sans barème, rien', () => {
    expect(signalDeLaTranche(2026, 'voiture', 5000, 'client', false)).toBeNull()
    const signal = signalDeLaTranche(2026, 'voiture', 5001, 'client', false)!
    expect(signal).toContain('(5\u202f000 km)')
    expect(signal).toContain('ton cabinet régularise')
    expect(signalDeLaTranche(2026, 'voiture', 5001, 'cabinet', false)).toContain('le cabinet régularise')
    expect(signalDeLaTranche(2019, 'voiture', 9000, 'client', false)).toBeNull()
    expect(signalDeLaNote(km({ distance_km: 5200 }), [km({ distance_km: 5200 })], 'client', false)).not.toBeNull()
    expect(signalDeLaNote(note({}), [note({})], 'client', false)).toBeNull()
  })
})

describe('les gestes, aux règles des six fonctions', () => {
  const gestes = (n: NoteDeFrais, a: Partial<{ moi: string; cabinet: boolean; frais: boolean; achats: boolean }>) =>
    Object.entries(gestesDeLaNote(n, { moi: 'u1', cabinet: false, frais: true, achats: false, ...a })).filter(([, v]) => v).map(([k]) => k)

  it('son brouillon, son auteur ; celui d’un salarié, avec « Achats » ; jamais le cabinet', () => {
    expect(gestes(note({}), {})).toEqual(['modifier', 'soumettre', 'retirer'])
    expect(gestes(note({ auteur: 'u2' }), { achats: true })).toEqual([])
    expect(gestes(note({ beneficiaire_salarie: 'Salarié fictif' }), {})).toEqual([])
    expect(gestes(note({ beneficiaire_salarie: 'Salarié fictif' }), { achats: true })).toEqual(['modifier', 'soumettre', 'retirer'])
    expect(gestes(note({}), { cabinet: true, frais: false })).toEqual([])
  })

  it('une note soumise s’approuve ou se refuse, une approuvée se rembourse : « Achats » ou le cabinet', () => {
    expect(gestes(note({ etat: 'soumise' }), {})).toEqual([])
    expect(gestes(note({ etat: 'soumise', auteur: 'u2' }), { achats: true })).toEqual(['approuver', 'refuser'])
    expect(gestes(note({ etat: 'soumise' }), { cabinet: true, frais: false })).toEqual(['approuver', 'refuser'])
    expect(gestes(note({ etat: 'approuvee' }), { cabinet: true, frais: false })).toEqual(['rembourser'])
    for (const etat of ['refusee', 'remboursee', 'retiree'] as const) expect(gestes(note({ etat }), { cabinet: true, achats: true })).toEqual([])
  })

  it('les refus de la soumission, du motif et du remboursement, avant le clic', () => {
    expect(refusDeLaSoumission(note({ piece_id: null }), [], false)).toBe(REFUS_DES_NOTES.sansJustificatif)
    expect(refusDeLaSoumission(note({}), [piece({ statut: 'validee' })], false)).toBe(REFUS_DES_NOTES.justificatifValide)
    expect(refusDeLaSoumission(note({}), [piece({})], false)).toBeNull()
    expect(refusDeLaSoumission(km({}), [], false)).toBeNull()
    expect(refusDeLaSoumission(km({ montant_ttc: 23.8 }), [], false)).toBe(REFUS_DES_NOTES.baremeChange(2026))
    expect(refusDeLaSoumission(km({ date_depense: '2019-03-01' }), [], false)).toBe(REFUS_DES_NOTES.baremeAbsent(2019))
    expect(refusDuMotifDeRefus('  ')).toBe(REFUS_DES_NOTES.motifDuRefus)
    expect(refusDuMotifDeRefus('x'.repeat(201))).toBe(REFUS_DES_NOTES.motifDuRefus)
    expect(refusDuMotifDeRefus('Sans rapport avec l’activité')).toBeNull()
    const n = note({ etat: 'approuvee' })
    expect(refusDuRemboursement(n, '2026-11-01', 'virement', '2026-11-11')).toBe(REFUS_DES_NOTES.dateDuRemboursement)
    expect(refusDuRemboursement(n, '2026-11-12', 'virement', '2026-11-11')).toBe(REFUS_DES_NOTES.dateDuRemboursement)
    expect(refusDuRemboursement(n, '2026-11-05', '', '2026-11-11')).toBe(REFUS_DES_NOTES.moyenDuRemboursement)
    expect(refusDuRemboursement(n, '2026-11-05', 'paie', '2026-11-11')).toBeNull()
  })
})

describe('les mots', () => {
  it('le refus dit ce que devient le justificatif, selon la base (NDFREF-Q1 (A)) ; le drapeau levé, la migration en production (295)', () => {
    expect(REFUS_LIBERE_LE_JUSTIFICATIF_PREVU).toBe(true)
    const avecPiece = note({ piece_id: 'p1' })
    expect(confirmationDuRefus(avecPiece, 'Hors activité', false))
      .toContain('Son justificatif reste lié à la note refusée : il ne pourra plus être supprimé.')
    expect(confirmationDuRefus(avecPiece, 'Hors activité', true))
      .toContain('Son justificatif reste au dossier, libéré de la note : il pourra être supprimé, ou justifier une autre note.')
    // Des kilomètres n'ont pas de justificatif : rien n'en est dit, dans les deux états.
    const sansPiece = note({ piece_id: null })
    for (const libere of [false, true]) {
      expect(confirmationDuRefus(sansPiece, 'Hors activité', libere)).not.toContain('justificatif')
      expect(confirmationDuRefus(sansPiece, 'Hors activité', libere)).toMatch(/le refus ne se défait pas\.$/)
    }
  })

  it('une confirmation nomme la note qui part ; aucun texte montré au client n’a les mots du cabinet', () => {
    const n = note({})
    const textes = [
      confirmationDeLaSoumission(n), confirmationDuRetrait(n, 'ticket.pdf'), confirmationDeLApprobation(n),
      confirmationDuRefus(n, 'Hors activité', false), confirmationDuRefus(n, 'Hors activité', true),
      confirmationDuRemboursement(n, '2026-11-05', 'paie'),
    ]
    for (const t of textes) expect(t).toContain('Repas du 02/11/2026 — « Déjeuner fictif »')
    expect(confirmationDuRetrait(n, 'ticket.pdf')).toContain('« ticket.pdf »')
    expect(confirmationDuRemboursement(n, '2026-11-05', 'paie')).toContain('le 05/11/2026, avec la paie')
    const auClient = [
      ...textes, PRESENTATION_DE_MES_NOTES_DE_FRAIS, SANS_LA_CASE_FRAIS, SANS_LA_SAISIE, AUCUNE_NOTE_A_DECIDER, LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS_CLIENT,
      personneDiteAuClient(n, 'u1'), personneDiteAuClient(note({ auteur: 'u2', beneficiaire_salarie: 'Salarié fictif' }), 'u1'),
      signalDeLaTranche(2026, 'voiture', 6000, 'client', false)!,
      ...passagesDeLaNote(note({ etat: 'refusee', soumise_le: '2026-11-03T10:00:00Z', refusee_le: '2026-11-04T10:00:00Z', motif_refus: 'Hors activité' })),
    ]
    expect(auClient.flatMap(motsDuCabinet)).toEqual([])
  })

  it('le motif d’un refus que le cabinet saisit dit, dans son libellé, que l’auteur le lit — ce que la migration ouvre', () => {
    expect(LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS).toContain('« Notes de frais »')
    expect(LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS).toMatch(/le lit\)$/)
    expect(MIGRATION).toMatch(/create policy notes_de_frais_lecture_auteur on public\.notes_de_frais\s+for select to authenticated using \(auteur = \(select auth\.uid\(\)\) and client_du_dossier\(dossier_id, 'frais'\)\);/i)
    expect(MIGRATION).toContain('que l\'\'auteur de la note LIT : un écran du cabinet qui le saisit le dit dans son libellé')
  })

  it('un brouillon retiré ne se montre plus ; les plus récentes d’abord', () => {
    const notes = [note({ id: 'a', date_depense: '2026-10-01' }), note({ id: 'b', etat: 'retiree', piece_id: null }), note({ id: 'c', date_depense: '2026-11-05' })]
    expect(notesAMontrer(notes).map((n) => n.id)).toEqual(['c', 'a'])
  })
})

describe('au nom de qui est le justificatif (MANQ2-Q2 (A), FE-109)', () => {
  it('le formulaire : vide d’emblée, relu de la note, et nul pour des kilomètres, tel qu’il part', () => {
    expect(formulaireNeuf('2026-11-11').justificatifAuNomDe).toBe('')
    expect(formulaireDeLaNote(note({})).justificatifAuNomDe).toBe('')
    expect(formulaireDeLaNote(note({ justificatif_au_nom_de: null })).justificatifAuNomDe).toBe('')
    expect(formulaireDeLaNote(note({ justificatif_au_nom_de: 'beneficiaire' })).justificatifAuNomDe).toBe('beneficiaire')
    const f = formulaire({ nature: 'repas', motif: 'Déjeuner', ttc: '10' })
    expect(saisieDuFormulaire(f, false).justificatifAuNomDe).toBeNull()
    expect(saisieDuFormulaire({ ...f, justificatifAuNomDe: 'entreprise' }, false).justificatifAuNomDe).toBe('entreprise')
    const k = formulaire({ nature: 'kilometres', motif: 'Visite', distance: '45', vehicule: 'voiture', puissance: '3', electrique: 'non' })
    expect(saisieDuFormulaire({ ...k, justificatifAuNomDe: 'entreprise' }, false).justificatifAuNomDe).toBeNull()
    expect(refusDeLaSaisie(saisieDuFormulaire({ ...k, justificatifAuNomDe: 'entreprise' }, false),
      { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false })).toBeNull()
  })

  it('les choix du client : « Non précisé » d’abord, puis les deux valeurs de la base, dans son ordre', () => {
    for (const salarie of [false, true]) {
      const choix = choixDuJustificatifAuNomDe(salarie)
      expect(choix.map((c) => c.valeur)).toEqual(['', ...JUSTIFICATIFS_AU_NOM_DE])
      expect(choix[0].libelle).toBe('Non précisé')
    }
    expect(choixDuJustificatifAuNomDe(true)[2].libelle).toContain('au nom du salarié')
    expect(choixDuJustificatifAuNomDe(false)[2].libelle).toContain('à toi comme particulier')
  })

  it('ce que la note dit, au client : rien pour des kilomètres ni d’une note qui ne dit rien', () => {
    expect(justificatifAuNomDeDitAuClient(note({}))).toBeNull()
    expect(justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: null }))).toBeNull()
    expect(justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'entreprise' }))).toBe('Ce justificatif est une facture à ton activité.')
    expect(justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'beneficiaire' }))).toContain('à toi comme particulier')
    expect(justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'beneficiaire', beneficiaire_salarie: 'Salarié fictif' })))
      .toContain('au nom du salarié')
    expect(justificatifAuNomDeDitAuClient(km({ justificatif_au_nom_de: 'entreprise' }))).toBeNull()
  })

  it('ce que la note dit, au cabinet : aussi qu’elle n’en dit rien ; rien pour des kilomètres', () => {
    expect(justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: 'entreprise' }))).toBe('Le client dit ce justificatif une facture au nom de l’entreprise.')
    expect(justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: 'beneficiaire' }))).toContain('au nom du bénéficiaire de la note')
    expect(justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: null }))).toBe('Le client n’a pas dit au nom de qui est ce justificatif.')
    expect(justificatifAuNomDeDitAuCabinet(km({}))).toBeNull()
  })

  // notes-de-frais#2 (relecture du 01/01/2027) : le refus libère le justificatif (`piece_id` nul) sans toucher à sa
  // qualification, et un brouillon peut la porter sans pièce : aucune phrase ne dit « ce justificatif » d'une note qui n'en a pas.
  it('rien ne dit « ce justificatif » d’une note sans justificatif : refusée, ou brouillon sans pièce', () => {
    const refusee = note({ etat: 'refusee', piece_id: null, justificatif_au_nom_de: 'entreprise' })
    expect(justificatifAuNomDeDitAuClient(refusee)).toBeNull()
    expect(justificatifAuNomDeDitAuCabinet(refusee)).toBeNull()
    const brouillon = note({ etat: 'brouillon', piece_id: null, justificatif_au_nom_de: 'beneficiaire' })
    expect(justificatifAuNomDeDitAuClient(brouillon)).toBeNull()
    expect(justificatifAuNomDeDitAuCabinet(note({ etat: 'soumise', piece_id: null, justificatif_au_nom_de: null }))).toBeNull()
    expect(justificatifAuNomDeDitAuClient(note({ etat: 'refusee', justificatif_au_nom_de: 'entreprise' })))
      .toBe('Ce justificatif est une facture à ton activité.')
  })

  it('l’attention du cabinet : une note soumise, approuvée ou remboursée qui le dit au nom de l’entreprise, et elle seule', () => {
    for (const etat of ['soumise', 'approuvee', 'remboursee'] as const) {
      const a = attentionDuJustificatifAuNomDe(note({ etat, justificatif_au_nom_de: 'entreprise' }))
      expect(a, etat).toContain('art. 289 bis')
      expect(a, etat).toContain('1er septembre 2027')
      expect(a, etat).toContain('elle ne se compte qu’une fois')
    }
    for (const etat of ['brouillon', 'refusee', 'retiree'] as const) {
      expect(attentionDuJustificatifAuNomDe(note({ etat, justificatif_au_nom_de: 'entreprise' })), etat).toBeNull()
    }
    expect(attentionDuJustificatifAuNomDe(note({ etat: 'soumise', justificatif_au_nom_de: 'beneficiaire' }))).toBeNull()
    expect(attentionDuJustificatifAuNomDe(note({ etat: 'soumise', justificatif_au_nom_de: null }))).toBeNull()
    expect(attentionDuJustificatifAuNomDe(note({ etat: 'soumise' }))).toBeNull()
    expect(attentionDuJustificatifAuNomDe(km({ etat: 'soumise', justificatif_au_nom_de: 'entreprise' }))).toBeNull()
  })

  it('les mots du client n’ont pas ceux du cabinet ; ceux du cabinet ne tutoient pas', () => {
    const auClient = [
      ...choixDuJustificatifAuNomDe(false).map((c) => c.libelle), ...choixDuJustificatifAuNomDe(true).map((c) => c.libelle),
      FACTURE_A_TON_ACTIVITE,
      justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'entreprise' }))!,
      justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'beneficiaire' }))!,
      justificatifAuNomDeDitAuClient(note({ justificatif_au_nom_de: 'beneficiaire', beneficiaire_salarie: 'Salarié fictif' }))!,
    ]
    expect(auClient.flatMap(motsDuCabinet)).toEqual([])
    const auCabinet = [
      justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: 'entreprise' }))!,
      justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: 'beneficiaire' }))!,
      justificatifAuNomDeDitAuCabinet(note({ justificatif_au_nom_de: null }))!,
      attentionDuJustificatifAuNomDe(note({ etat: 'soumise', justificatif_au_nom_de: 'entreprise' }))!,
    ]
    for (const texte of auCabinet) expect(texte).not.toMatch(/(?<![\p{L}])(tu|toi|ton|ta|tes|te)(?![\p{L}])/iu)
  })
})

// KM2027-Q1 (la n° 60, `BAREME_DU_DERNIER_MILLESIME_PREVU` levé depuis son rangement) : les deux états joués. Baissé, une note
// datée après le dernier millésime du barème se refuse comme hier, sous l'année ; levé, elle se calcule au dernier, le formulaire
// le dit, et la note le garde — que son détail dit, à l'un et l'autre espace.
describe('une note de kilomètres datée après le dernier millésime du barème (KM2027-Q1)', () => {
  const f = formulaire({
    nature: 'kilometres', motif: 'Rendez-vous', date: '2027-01-05', distance: '45', vehicule: 'voiture', puissance: '3',
    electrique: 'non',
  })
  const contexte = (dernierMillesime: boolean) => ({ aujourdHui: '2027-01-15', achats: false, justificatif: null, dernierMillesime })

  it('baissé : rien ne se calcule, le refus nomme l’année, aucun avis — comme hier', () => {
    expect(montantDesKilometres(f, false)).toBeNull()
    expect(millesimeDuFormulaire(f, false)).toBe(2027)
    expect(avisDuBaremeDeLaNote(f, false)).toBeNull()
    expect(refusDeLaSaisie(saisieDuFormulaire(f, false), contexte(false))).toBe(REFUS_DES_NOTES.baremeAbsent(2027))
    expect(refusDeLaSoumission(km({ date_depense: '2027-01-05' }), [], false)).toBe(REFUS_DES_NOTES.baremeAbsent(2027))
    expect(signalDeLaTranche(2027, 'voiture', 9000, 'client', false)).toBeNull()
  })

  it('levé : le montant du dernier millésime, dit sous le montant ; la saisie et la soumission passent', () => {
    expect(montantDesKilometres(f, true)).toBe(23.81)
    expect(millesimeDuFormulaire(f, true)).toBe(2026)
    const avis = avisDuBaremeDeLaNote(f, true)!
    expect(avis).toBe('Le barème kilométrique de 2027 n’est pas encore dans l’application : ta note se calcule au dernier, celui '
      + 'de 2026, et le garde une fois soumise.')
    expect(motsDuCabinet(avis)).toEqual([])
    expect(refusDeLaSaisie(saisieDuFormulaire(f, true), contexte(true))).toBeNull()
    expect(refusDeLaSaisie({ ...saisieDuFormulaire(f, true), montantTtc: 23.8 }, contexte(true)))
      .toBe(REFUS_DES_NOTES.montantDesKilometres(2026))
    // Le cyclomoteur de 5 CV n'a de ligne dans aucun millésime : le refus nomme celui que la note applique, comme la base.
    expect(refusDeLaSaisie(saisieDuFormulaire({ ...f, vehicule: 'cyclomoteur', puissance: '5' }, true), contexte(true)))
      .toBe(REFUS_DES_NOTES.baremeAbsent(2026))
    expect(refusDeLaSoumission(km({ date_depense: '2027-01-05' }), [], true)).toBeNull()
    // Un brouillon que le barème de son année, entré depuis, ne retrouve plus : l'année de la dépense, comme la base.
    expect(refusDeLaSoumission(km({ date_depense: '2027-01-05', montant_ttc: 23.8 }), [], true)).toBe(REFUS_DES_NOTES.baremeChange(2027))
    // La première tranche se lit dans le barème que les notes de l'année appliquent.
    expect(signalDeLaTranche(2027, 'voiture', 5000, 'client', true)).toBeNull()
    expect(signalDeLaTranche(2027, 'voiture', 5001, 'client', true)).toContain('(5\u202f000 km)')
    expect(signalDeLaNote(km({ date_depense: '2027-01-05', distance_km: 5200 }), [km({ date_depense: '2027-01-05', distance_km: 5200 })],
      'cabinet', true)).toContain('le cabinet régularise')
  })

  it('levé ou baissé : une année qui a son barème ne change pas, et rien ne s’emprunte avant le premier millésime', () => {
    for (const dernier of [false, true]) {
      const g = { ...f, date: '2026-11-02' }
      expect(montantDesKilometres(g, dernier)).toBe(23.81)
      expect(millesimeDuFormulaire(g, dernier)).toBe(2026)
      expect(avisDuBaremeDeLaNote(g, dernier)).toBeNull()
      expect(montantDesKilometres({ ...f, date: '2019-03-01' }, dernier)).toBeNull()
      expect(refusDeLaSaisie(saisieDuFormulaire({ ...f, date: '2019-03-01' }, dernier), contexte(dernier)))
        .toBe(REFUS_DES_NOTES.baremeAbsent(2019))
      expect(refusDeLaSoumission(km({ date_depense: '2019-03-01' }), [], dernier)).toBe(REFUS_DES_NOTES.baremeAbsent(2019))
      expect(millesimeDuFormulaire({ date: '' }, dernier)).toBeNull()
      expect(avisDuBaremeDeLaNote({ date: '' }, dernier)).toBeNull()
      expect(avisDuBaremeDeLaNote({ date: '2019-03-01' }, dernier)).toBeNull()
    }
  })

  it('le détail d’une note dit le millésime qu’elle garde, quand il n’est pas celui de son année ; sans pronom', () => {
    const detail = detailDesKilometres(km({ date_depense: '2027-01-05', millesime_du_bareme: 2026 }))!
    expect(detail).toBe('45 km en voiture de 3 CV, au barème de 2026 (celui de 2027 n’était pas encore dans l’application)')
    expect(detail).not.toMatch(/(?<![\p{L}])(tu|toi|ton|ta|tes|te|vous|votre|vos)(?![\p{L}])/iu)
    expect(motsDuCabinet(detail)).toEqual([])
    // Le millésime de son année, nul (une note d'avant la migration, une autre nature) ou absent (le drapeau baissé) : comme hier.
    for (const n of [km({ millesime_du_bareme: 2026 }), km({ millesime_du_bareme: null }), km({})]) {
      expect(detailDesKilometres(n)).toBe('45 km en voiture de 3 CV, au barème de 2026')
    }
    expect(detailDesKilometres(note({}))).toBeNull()
  })
})

describe('Filet du 01/01/2027 — une TVA de zéro tapée dans le formulaire', () => {
  it('« 0 » dans « Dont TVA » part en zéro et n’est pas refusé (filet-pieces-client#1)', () => {
    const s = saisieDuFormulaire(formulaire({ nature: 'repas', motif: 'Déjeuner', ttc: '24,50', tva: '0' }), false)
    expect(s.montantTva).toBe(0)
    expect(refusDeLaSaisie(s, { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false })).toBeNull()
  })
})
