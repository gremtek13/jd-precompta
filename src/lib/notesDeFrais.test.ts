import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { indemniteKilometriqueCentimes } from './baremeKilometrique'
import { racinesDuDirigeantNonAssocieSelon } from './dirigeantAu468'
import {
  BAREME_DU_DERNIER_MILLESIME_PREVU, centimesDesKilometres, depassementDeLaPremiereTranche, ETATS_DES_NOTES,
  JUSTIFICATIF_AU_NOM_DE_PREVU, JUSTIFICATIFS_AU_NOM_DE, millesimeDeLaNote,
  MOYENS_DE_REMBOURSEMENT, NATURES_DE_FRAIS, NOTES_DE_FRAIS_PREVUES, REFUS_DES_NOTES, REFUS_DU_JUSTIFICATIF_AU_NOM_DE,
  REFUS_LIBERE_LE_JUSTIFICATIF_PREVU, refusDeLaSaisie, ROLE_DU_PERSONNEL, type SaisieDeNote, TABLES_DES_NOTES_DE_FRAIS,
} from './notesDeFrais'
import { ROLES_COMPTABLES } from './planComptable'
import { migrationRangee, motifDeDefinition } from '../test/schema'

// LES NOTES DE FRAIS (ligne 51.5, B7) : le module confronté au texte de la migration (en production depuis le 03/12/2026), à
// son essai et à celui du plan comptable — les mots et l'ordre des refus, les listes fermées, le rôle du personnel et
// l'empreinte du catalogue qui le porte, le barème appelé en base et jamais recopié.

const RACINE = new URL('../../', import.meta.url)
const PREPAREES = new URL('supabase/preparees/', RACINE)
const SCHEMA = new URL('supabase/schema/', RACINE)
const NOM = readdirSync(SCHEMA).find((n) => /^\d{14}_notes_de_frais\.sql$/.test(n))!
const MIGRATION = readFileSync(new URL(NOM, SCHEMA), 'utf8')
const RETOUR = readFileSync(new URL('retour/20261111238100_retour_notes_de_frais.sql', PREPAREES), 'utf8')
const ESSAI = readFileSync(new URL('supabase/essais/notesDeFrais.sql', RACINE), 'utf8')
const ESSAI_DU_PLAN = readFileSync(new URL('supabase/essais/planComptable.sql', RACINE), 'utf8')

/** Le corps d'une fonction de la migration, de son `create function` à la fin de son corps. */
function corps(nom: string): string {
  const debut = new RegExp(`create function public\\.${nom}\\(`, 'i').exec(MIGRATION)?.index ?? -1
  expect(debut, nom).toBeGreaterThanOrEqual(0)
  return MIGRATION.slice(debut, MIGRATION.indexOf('\n$$;', debut))
}
/** Un message tel que la migration l'écrit : l'apostrophe doublée. */
const enSql = (m: string) => m.replace(/'/g, "''")
/** La liste d'une contrainte `… in ('a', 'b')` de la migration. */
function liste(contrainte: string): string[] {
  const m = new RegExp(`constraint ${contrainte} check \\(\\w+ in \\(([^)]*)\\)\\)`).exec(MIGRATION)
  expect(m, contrainte).not.toBeNull()
  return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])
}

const SAISIE: SaisieDeNote = {
  dateDepense: '2026-11-02', nature: 'repas', motif: 'Déjeuner', montantTtc: 24.5, montantTva: 2.23, beneficiaireSalarie: null,
  pieceId: null, distanceKm: null, vehicule: null,
}
const KM: SaisieDeNote = {
  ...SAISIE, nature: 'kilometres', montantTtc: 23.81, montantTva: null, distanceKm: 45,
  vehicule: { type: 'voiture', puissanceFiscale: 3, electrique: false },
}
const CONTEXTE = { aujourdHui: '2026-11-11', achats: false, justificatif: null, dernierMillesime: false }

describe('le drapeau et la migration', () => {
  it('le drapeau suit l’export', () => {
    const exportee = readdirSync(SCHEMA).some((n) => /^\d{14}_notes_de_frais\.sql$/.test(n))
    expect(NOTES_DE_FRAIS_PREVUES).toBe(exportee)
    expect(NOTES_DE_FRAIS_PREVUES).toBe(true)
  })

  it('la migration crée la table du module, ni drop ni truncate ni suppression de ligne, sans barre oblique inverse ni retour chariot', () => {
    for (const t of TABLES_DES_NOTES_DE_FRAIS) expect(MIGRATION).toContain(`create table public.${t} (`)
    const code = MIGRATION.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n')
    expect(code).not.toMatch(/\b(drop|truncate)\b/i)
    expect(code).not.toMatch(/delete\s+from/i)
    expect(MIGRATION).not.toMatch(/[\\\r]/)
    // Le retour, lui, retire la table et le rôle : destructif, à coller.
    expect(RETOUR).toMatch(/drop table public\.notes_de_frais;/i)
    expect(RETOUR).toMatch(/delete from public\.roles_comptables where role = 'personnel';/)
  })
})

describe('les listes fermées, celles des contraintes de la table', () => {
  it('les natures, les états, les moyens du remboursement', () => {
    expect(liste('notes_de_frais_nature')).toEqual([...NATURES_DE_FRAIS])
    expect(liste('notes_de_frais_etat_connu')).toEqual([...ETATS_DES_NOTES])
    expect(liste('notes_de_frais_moyen')).toEqual([...MOYENS_DE_REMBOURSEMENT])
  })
})

describe('les refus, sous les mots de la base et dans son ordre', () => {
  it('chaque mot du module est dans la migration, au caractère près', () => {
    for (const [cle, valeur] of Object.entries(REFUS_DES_NOTES)) {
      const texte = typeof valeur === 'function'
        ? valeur(2026).replace('2026', '%') : valeur
      expect(MIGRATION.includes(enSql(texte)), cle).toBe(true)
    }
  })

  it('enregistrer_note_de_frais refuse dans l’ordre que le module suit', () => {
    const R = REFUS_DES_NOTES
    const ordre = [R.accesDossier, R.accesNote, R.plusUnBrouillon, R.version, R.salarieSansAchats, R.nomDuSalarie, R.date, R.nature,
      R.motif, R.distance, R.vehicule, R.tvaDesKilometres, R.justificatifDesKilometres, R.baremeAbsent(0).replace('0', '%'),
      R.montantDesKilometres(0).replace('0', '%'), R.pasUnVehicule, R.ttc, R.tva, R.justificatifDeLAuteur, R.justificatifValide,
      R.justificatifCite]
    const texte = corps('enregistrer_note_de_frais')
    const rangs = ordre.map((m) => texte.indexOf(enSql(m)))
    for (const [i, r] of rangs.entries()) expect(r, ordre[i]).toBeGreaterThanOrEqual(0)
    expect([...rangs].sort((a, b) => a - b)).toEqual(rangs)
  })

  it('NDFREF (295) récrit le refus sous les mêmes mots, dans le même ordre, et libère le justificatif ; le drapeau suit l’export', () => {
    // `refus_libere_le_justificatif` remplace `refuser_note_de_frais` et `garder_note_de_frais` (en production depuis le
    // 04/12/2026) : le corps en vigueur du refus est le sien, et le module doit le suivre comme il suit celui de 288.
    const nom = readdirSync(SCHEMA).find((n) => /^\d{14}_refus_libere_le_justificatif\.sql$/.test(n))
    expect(REFUS_LIBERE_LE_JUSTIFICATIF_PREVU).toBe(nom !== undefined)
    expect(REFUS_LIBERE_LE_JUSTIFICATIF_PREVU).toBe(true)
    const texte = readFileSync(new URL(nom!, SCHEMA), 'utf8')
    const debut = texte.search(motifDeDefinition('refuser_note_de_frais'))
    expect(debut).toBeGreaterThanOrEqual(0)
    const refus = texte.slice(debut, texte.indexOf('\n$$;', debut))
    const R = REFUS_DES_NOTES
    const rangs = [R.accesNote, R.pasSoumise, R.version, R.motifDuRefus].map((m) => refus.indexOf(enSql(m)))
    for (const r of rangs) expect(r).toBeGreaterThanOrEqual(0)
    expect([...rangs].sort((a, b) => a - b)).toEqual(rangs)
    expect(refus).toMatch(/piece_id = null/)
  })

  it('les décisions : l’accès, puis l’état, puis la version, puis la saisie', () => {
    const R = REFUS_DES_NOTES
    for (const [nom, etat, saisie] of [['approuver_note_de_frais', R.pasSoumise, null], ['refuser_note_de_frais', R.pasSoumise, R.motifDuRefus],
      ['rembourser_note_de_frais', R.pasApprouvee, R.dateDuRemboursement]] as const) {
      const texte = corps(nom)
      const rangs = [R.accesNote, etat, R.version, ...(saisie ? [saisie] : [])].map((m) => texte.indexOf(enSql(m)))
      for (const r of rangs) expect(r, nom).toBeGreaterThanOrEqual(0)
      expect([...rangs].sort((a, b) => a - b), nom).toEqual(rangs)
    }
  })

  it('la saisie juste passe ; chaque défaut rend son refus, le premier rencontré', () => {
    const R = REFUS_DES_NOTES
    expect(refusDeLaSaisie(SAISIE, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie(KM, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, beneficiaireSalarie: 'Salarié fictif A' }, CONTEXTE)).toBe(R.salarieSansAchats)
    expect(refusDeLaSaisie({ ...SAISIE, beneficiaireSalarie: ' Salarié fictif A' }, { ...CONTEXTE, achats: true })).toBe(R.nomDuSalarie)
    expect(refusDeLaSaisie({ ...SAISIE, beneficiaireSalarie: 'Salarié fictif A' }, { ...CONTEXTE, achats: true })).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, dateDepense: '2026-11-12' }, CONTEXTE)).toBe(R.date)
    expect(refusDeLaSaisie({ ...SAISIE, nature: 'cadeau' }, CONTEXTE)).toBe(R.nature)
    expect(refusDeLaSaisie({ ...SAISIE, motif: '   ' }, CONTEXTE)).toBe(R.motif)
    expect(refusDeLaSaisie({ ...SAISIE, motif: ' ' }, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, montantTtc: 24.505 }, CONTEXTE)).toBe(R.ttc)
    expect(refusDeLaSaisie({ ...SAISIE, montantTva: 24.5 }, CONTEXTE)).toBe(R.tva)
    expect(refusDeLaSaisie({ ...SAISIE, distanceKm: 45 }, CONTEXTE)).toBe(R.pasUnVehicule)
    expect(refusDeLaSaisie({ ...KM, montantTtc: 23.8 }, CONTEXTE)).toBe(R.montantDesKilometres(2026))
    expect(refusDeLaSaisie({ ...KM, dateDepense: '2024-06-03' }, CONTEXTE)).toBe(R.baremeAbsent(2024))
    expect(refusDeLaSaisie({ ...KM, vehicule: { type: 'cyclomoteur', puissanceFiscale: 5, electrique: false } }, CONTEXTE)).toBe(R.baremeAbsent(2026))
    expect(refusDeLaSaisie({ ...KM, montantTva: 1 }, CONTEXTE)).toBe(R.tvaDesKilometres)
    expect(refusDeLaSaisie({ ...KM, pieceId: 'p' }, CONTEXTE)).toBe(R.justificatifDesKilometres)
    expect(refusDeLaSaisie({ ...KM, distanceKm: 0 }, CONTEXTE)).toBe(R.distance)
    expect(refusDeLaSaisie({ ...KM, vehicule: { type: 'camion', puissanceFiscale: 3, electrique: false } }, CONTEXTE)).toBe(R.vehicule)
    const piece = { ...SAISIE, pieceId: 'p' }
    expect(refusDeLaSaisie(piece, CONTEXTE)).toBe(R.justificatifDeLAuteur)
    const sien = { deposeParLAuteurDansCeDossier: true, aValider: true, citeParUneAutreNote: false }
    expect(refusDeLaSaisie(piece, { ...CONTEXTE, justificatif: sien })).toBeNull()
    expect(refusDeLaSaisie(piece, { ...CONTEXTE, justificatif: { ...sien, aValider: false } })).toBe(R.justificatifValide)
    expect(refusDeLaSaisie(piece, { ...CONTEXTE, justificatif: { ...sien, citeParUneAutreNote: true } })).toBe(R.justificatifCite)
  })
})

describe('les kilomètres : le barème que la base tient, appelé, jamais recopié', () => {
  it('la migration appelle indemnite_kilometrique_centimes à l’enregistrement et à la soumission, et ne porte aucun barème', () => {
    expect(corps('enregistrer_note_de_frais')).toContain('public.indemnite_kilometrique_centimes(v_annee, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km)')
    expect(corps('soumettre_note_de_frais')).toContain('public.indemnite_kilometrique_centimes(v_annee, v_note.vehicule_type')
    expect(MIGRATION).not.toMatch(/bareme_kilometrique\(\)|\b(529|606|636|665|697)\b/)
  })

  it('le montant du module est celui du barème de l’année, en entiers ; l’essai le confronte en base (45 km, 3 CV : 23,81 €)', () => {
    expect(centimesDesKilometres('2026-11-03', 45, { type: 'voiture', puissanceFiscale: 3, electrique: false }, false))
      .toBe(indemniteKilometriqueCentimes({ type: 'voiture', puissanceFiscale: 3, kmProfessionnel: 45, electrique: false }, 2026))
    expect(centimesDesKilometres('2026-11-03', 45, { type: 'voiture', puissanceFiscale: 3, electrique: false }, false)).toBe(2381n)
    expect(ESSAI).toContain("'kilometres', 'Visite chez un client', 23.81, null, null, null, 45, 'voiture', 3, false")
    expect(ESSAI).toContain("'kilometres', 'Visite', 23.80, null, null, null, 45, 'voiture', 3, false")
    expect(centimesDesKilometres('2024-06-03', 45, { type: 'voiture', puissanceFiscale: 3, electrique: false }, false)).toBeNull()
    expect(centimesDesKilometres('2026-11-03', 45, { type: 'cyclomoteur', puissanceFiscale: 5, electrique: false }, false)).toBeNull()
  })

  it('le dépassement de la première tranche se dit, lu dans le barème de l’année (MEG2-Q8)', () => {
    expect(depassementDeLaPremiereTranche(2026, 'voiture', 5000, false)).toBe(false)
    expect(depassementDeLaPremiereTranche(2026, 'voiture', 5001, false)).toBe(true)
    expect(depassementDeLaPremiereTranche(2026, 'moto', 3001, false)).toBe(true)
    expect(depassementDeLaPremiereTranche(2026, 'cyclomoteur', 3000, false)).toBe(false)
    expect(depassementDeLaPremiereTranche(2024, 'voiture', 9000, false)).toBeNull()
  })
})

describe('le rôle du personnel au catalogue (MEG2-Q7, B7-Q4)', () => {
  it('est celui que la migration insère, colonne par colonne', () => {
    const m = /insert into public\.roles_comptables \(role, racines, compte_defaut, libelle_defaut, prefixe_auxiliaire_defaut, ordre\)\nvalues \('(\w+)', array\[([^\]]*)\], '(\d+)', '([^']*)', null, (\d+)\);/.exec(MIGRATION)
    expect(m).not.toBeNull()
    const [, role, racines, compte, libelle, ordre] = m!
    expect({ role, racines: [...racines.matchAll(/'(\d+)'/g)].map((x) => x[1]), compteDefaut: compte, libelleDefaut: libelle, prefixeAuxiliaireDefaut: null, ordre: Number(ordre) })
      .toEqual(ROLE_DU_PERSONNEL)
  })

  it('n’est pas dans le catalogue de l’application : aucune racine ni aucun rang d’un autre rôle', () => {
    expect(ROLES_COMPTABLES.map((r) => r.role)).not.toContain('personnel')
    expect(ROLES_COMPTABLES.map((r) => r.ordre)).not.toContain(ROLE_DU_PERSONNEL.ordre)
    for (const r of ROLES_COMPTABLES) {
      for (const a of r.racines) for (const b of ROLE_DU_PERSONNEL.racines) {
        expect(a.startsWith(b) || b.startsWith(a), `${r.role} ${a} / ${b}`).toBe(false)
      }
    }
  })

  it('l’empreinte du catalogue qui le porte est celle que planComptable.sql exige, avec et sans le 468', () => {
    const ligne = (r: { role: string; racines: readonly string[]; compteDefaut: string; libelleDefaut: string | null; prefixeAuxiliaireDefaut: string | null; ordre: number }, au468: boolean) =>
      [r.role, (r.role === 'autres_debiteurs_crediteurs' ? racinesDuDirigeantNonAssocieSelon(au468) : r.racines).join(','), r.compteDefaut,
        r.libelleDefaut ?? '', r.prefixeAuxiliaireDefaut ?? '', String(r.ordre)].join('|')
    for (const [au468, nom] of [[false, 'empreinte_catalogue_personnel'], [true, 'empreinte_catalogue_468_personnel']] as const) {
      const epinglee = new RegExp(`${nom} constant text := '([0-9a-f]{32})'`).exec(ESSAI_DU_PLAN)?.[1]
      const texte = [...ROLES_COMPTABLES, ROLE_DU_PERSONNEL].map((r) => ligne(r, au468)).join('\n')
      expect(createHash('md5').update(texte, 'utf8').digest('hex'), nom).toBe(epinglee)
    }
    expect(ESSAI_DU_PLAN).toContain("m.name = 'notes_de_frais'")
  })
})

// MANQ2-Q2 (A) — LA PRÉPARÉE N° 41 (`justificatif_au_nom_de_l_entreprise`, en production depuis le 09/12/2026, 309, son fichier
// rangé dans l'export sous sa version) : une colonne de la note, une liste fermée de deux
// valeurs, nulle quand rien n'en est dit ; une SECONDE forme d'`enregistrer_note_de_frais`, à quinze paramètres, qui est celle
// de B7 aux seuls remplacements nommés ci-dessous — la forme à quatorze reste, son empreinte vérifiée en tête et en fin.
const NOM_41 = '20261209124216_justificatif_au_nom_de_l_entreprise.sql'
const PREPAREE_41 = readFileSync(new URL(NOM_41, SCHEMA), 'utf8')
const RETOUR_41 = readFileSync(new URL('retour/20261208110100_retour_justificatif_au_nom_de_l_entreprise.sql', PREPAREES), 'utf8')
const ESSAI_41 = readFileSync(new URL('supabase/essais/justificatifAuNomDeLEntreprise.sql', RACINE), 'utf8')
const SIGNATURE_15 = 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)'

/** La forme à quinze paramètres, telle que la préparée l'écrit : de son `create function` à la fin de son corps. */
function corpsA15(): string {
  const debut = PREPAREE_41.search(/create function public\.enregistrer_note_de_frais\(/i)
  expect(debut).toBeGreaterThanOrEqual(0)
  return PREPAREE_41.slice(debut, PREPAREE_41.indexOf('\n$$;', debut))
}

/** Les remplacements qui font de la forme de B7 celle à quinze paramètres, et eux seuls (scratchpad : composer.py). */
const REMPLACEMENTS_41: readonly (readonly [string, string])[] = [
  ['p_distance_km integer, p_vehicule_type text, p_puissance_fiscale integer, p_electrique boolean)\n  returns public.notes_de_frais',
    'p_distance_km integer, p_vehicule_type text, p_puissance_fiscale integer, p_electrique boolean,\n  p_justificatif_au_nom_de text)\n  returns public.notes_de_frais'],
  ["    if p_piece_id is not null then\n      raise exception 'Des kilomètres ne citent pas de justificatif",
    "    if p_piece_id is not null or p_justificatif_au_nom_de is not null then\n      raise exception 'Des kilomètres ne citent pas de justificatif"],
  ['  end if;\n  -- 6. Le justificatif : une pièce',
    "  end if;\n"
    + "  -- 5 bis (MANQ2-Q2 (A)). Au nom de qui est le justificatif : une facture au nom de l'entreprise (« entreprise »), ou un ticket —\n"
    + "  --    ou une facture — au nom du bénéficiaire de la note (« beneficiaire ») ; nul, rien n'en est dit. Des kilomètres n'en disent\n"
    + "  --    rien (ci-dessus, sous le refus d'un justificatif cité) ; une autre valeur se refuse ici, avant le jugement de la pièce.\n"
    + "  if p_justificatif_au_nom_de is not null and p_justificatif_au_nom_de not in ('entreprise', 'beneficiaire') then\n"
    + `    raise exception '${enSql(REFUS_DU_JUSTIFICATIF_AU_NOM_DE)}'\n`
    + "      using errcode = '22023';\n"
    + '  end if;\n'
    + '  -- 6. Le justificatif : une pièce'],
  ['montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id)',
    'montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id,\n                                       justificatif_au_nom_de)'],
  ['p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, p_piece_id)',
    'p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, p_piece_id,\n            p_justificatif_au_nom_de)'],
  ['           piece_id = p_piece_id, version = version + 1, modifiee_le = now()',
    '           piece_id = p_piece_id, justificatif_au_nom_de = p_justificatif_au_nom_de, version = version + 1,\n           modifiee_le = now()'],
]

describe('MANQ2-Q2 (A) : au nom de qui est le justificatif (préparée n° 41, 309)', () => {
  it('le drapeau suit l’export, et il est levé (309, 09/12/2026) ; la migration n’est plus préparée', () => {
    expect(JUSTIFICATIF_AU_NOM_DE_PREVU).toBe(migrationRangee('justificatif_au_nom_de_l_entreprise'))
    expect(JUSTIFICATIF_AU_NOM_DE_PREVU).toBe(true)
    expect(readdirSync(PREPAREES).filter((n) => n.endsWith('_justificatif_au_nom_de_l_entreprise.sql'))).toEqual([])
  })

  it('la colonne, nulle permise, et ses deux contraintes : la liste fermée du module, rien pour des kilomètres', () => {
    expect(PREPAREE_41).toContain('  add column justificatif_au_nom_de text,\n')
    const m = /add constraint notes_de_frais_justificatif_au_nom_de check \(justificatif_au_nom_de in \(([^)]*)\)\)/.exec(PREPAREE_41)
    expect(m).not.toBeNull()
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toEqual([...JUSTIFICATIFS_AU_NOM_DE])
    expect(PREPAREE_41).toContain("add constraint notes_de_frais_justificatif_des_kilometres check (nature <> 'kilometres' or justificatif_au_nom_de is null);")
    expect(PREPAREE_41).not.toMatch(/justificatif_au_nom_de text not null/i)
  })

  it('la forme à quinze paramètres est celle de B7 aux seuls remplacements nommés', () => {
    let texte = corpsA15()
    for (const [avant, apres] of REMPLACEMENTS_41) {
      expect(texte.split(apres).length - 1, apres.slice(0, 60)).toBe(1)
      texte = texte.replace(apres, avant)
    }
    expect(texte).toBe(corps('enregistrer_note_de_frais'))
  })

  it('la garde nomme l’empreinte de la forme à quatorze en production, en tête et en fin ; la forme à quinze n’a aucun défaut', () => {
    const b7 = corps('enregistrer_note_de_frais')
    const prosrc = `${b7.slice(b7.indexOf('$$') + 2)}\n`
    const empreinte = createHash('md5').update(prosrc, 'utf8').digest('hex')
    expect(empreinte).toBe('d4cbde011d0ee3057438f39ef39be72c')
    expect(PREPAREE_41.split(empreinte).length - 1).toBe(2)
    expect(corpsA15()).not.toMatch(/\bdefault\b/i)
    expect(PREPAREE_41).toContain(`revoke execute on function ${SIGNATURE_15} from public, anon;`)
    expect(PREPAREE_41).toContain(`grant execute on function ${SIGNATURE_15} to authenticated;`)
    expect(PREPAREE_41).not.toMatch(/create\s+or\s+replace/i)
    expect(PREPAREE_41).not.toMatch(/\b(drop|truncate|delete\s+from)\b/i)
    expect(PREPAREE_41).not.toMatch(/\bcreate\s+policy\b|\bgrant\s+(select|insert|update|delete)\b/i)
  })

  it('ses refus : le mot du module, à sa place dans l’ordre de la forme à quinze, et dans l’essai', () => {
    const R = REFUS_DES_NOTES
    expect(PREPAREE_41).toContain(enSql(REFUS_DU_JUSTIFICATIF_AU_NOM_DE))
    expect(ESSAI_41).toContain(enSql(REFUS_DU_JUSTIFICATIF_AU_NOM_DE))
    const texte = corpsA15()
    const ordre = [R.tvaDesKilometres, R.justificatifDesKilometres, R.pasUnVehicule, R.ttc, R.tva, REFUS_DU_JUSTIFICATIF_AU_NOM_DE,
      R.justificatifDeLAuteur, R.justificatifValide, R.justificatifCite]
    const rangs = ordre.map((m) => texte.indexOf(enSql(m)))
    for (const [i, r] of rangs.entries()) expect(r, ordre[i]).toBeGreaterThanOrEqual(0)
    expect([...rangs].sort((a, b) => a - b)).toEqual(rangs)
  })

  it('le retour, à coller, ne retire que ce que la préparée a posé', () => {
    const sans = RETOUR_41.replace(/--[^\n]*/g, '')
    // Un `drop function` court jusqu'au point-virgule (sa signature porte des virgules) ; un retrait de l'`alter table`, jusqu'à
    // sa virgule.
    expect([...sans.matchAll(/\bdrop\s+(function\s+[^;]+|\w+\s+[^,;\n]+)/gi)].map((m) => m[1].trim())).toEqual([
      `function ${SIGNATURE_15}`,
      'constraint notes_de_frais_justificatif_des_kilometres',
      'constraint notes_de_frais_justificatif_au_nom_de',
      'column justificatif_au_nom_de',
    ])
  })

  it('la saisie : nulle ou l’une des deux valeurs passe ; une autre se refuse après le montant, avant le justificatif', () => {
    const R = REFUS_DES_NOTES
    expect(refusDeLaSaisie({ ...SAISIE, justificatifAuNomDe: null }, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, justificatifAuNomDe: 'entreprise' }, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, justificatifAuNomDe: 'beneficiaire' }, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, justificatifAuNomDe: 'salarie' }, CONTEXTE)).toBe(REFUS_DU_JUSTIFICATIF_AU_NOM_DE)
    expect(refusDeLaSaisie({ ...SAISIE, montantTtc: 24.505, justificatifAuNomDe: 'salarie' }, CONTEXTE)).toBe(R.ttc)
    expect(refusDeLaSaisie({ ...SAISIE, pieceId: 'p', justificatifAuNomDe: 'salarie' }, CONTEXTE)).toBe(REFUS_DU_JUSTIFICATIF_AU_NOM_DE)
    expect(refusDeLaSaisie({ ...KM, justificatifAuNomDe: 'entreprise' }, CONTEXTE)).toBe(R.justificatifDesKilometres)
    expect(refusDeLaSaisie({ ...KM, justificatifAuNomDe: null }, CONTEXTE)).toBeNull()
  })
})

// KM2027-Q1 — LA N° 60 (`bareme_du_dernier_millesime_publie`, préparée le 19/12/2026, collée le 20/12/2026, 331) : une note de
// kilomètres datée après le dernier millésime du barème que la base tient prend ce dernier, et le garde (`millesime_du_bareme`).
// Les trois corps qu'elle remplace sont ceux de production aux seuls remplacements nommés ci-dessous (scratchpad : composer.py),
// que ce test défait ; son retour les rend à l'octet. `BAREME_DU_DERNIER_MILLESIME_PREVU` levé au commit qui suit son rangement.
const NOM_60 = 'bareme_du_dernier_millesime_publie'
const RANGEE_60 = readdirSync(SCHEMA).find((n) => /^\d{14}_/.test(n) && n.slice(15) === `${NOM_60}.sql`)
const PREPAREE_60 = readFileSync(RANGEE_60 ? new URL(RANGEE_60, SCHEMA) : new URL(`20261219160000_${NOM_60}.sql`, PREPAREES), 'utf8')
const RETOUR_60 = readFileSync(new URL(`retour/20261219160100_retour_${NOM_60}.sql`, PREPAREES), 'utf8')

/** Les définitions d'une fonction dans un texte, de leur `create [or replace] function` à la fin de leur corps, ramenées à
 *  `create function` : la forme de B7 et de la n° 41, qu'elles remplacent. */
function definitionsDans(texte: string, nom: string): string[] {
  return [...texte.matchAll(new RegExp(`create (?:or replace )?function public\\.${nom}\\(`, 'gi'))]
    .map((m) => texte.slice(m.index, texte.indexOf('\n$$;', m.index)).replace(/^create or replace function/i, 'create function'))
}
/** Le corps tel que `pg_proc.prosrc` le porte, et son empreinte (les retours chariot écartés, comme les gardes). */
const prosrcDe = (d: string) => `${d.slice(d.indexOf('$$') + 2)}\n`
const empreinteDe = (d: string) => createHash('md5').update(prosrcDe(d).replace(/\r/g, ''), 'utf8').digest('hex')
/** Défait des remplacements nommés, chacun présent une fois. */
function defaire(texte: string, paires: readonly (readonly [string, string])[]): string {
  let t = texte
  for (const [avant, apres] of paires) {
    expect(t.split(apres).length - 1, apres.slice(0, 70)).toBe(1)
    t = t.replace(apres, () => avant)
  }
  return t
}
/** Le texte d'un bloc `do $<nom>$ … $<nom>$;`. */
const bloc = (texte: string, nom: string) => texte.slice(texte.indexOf(`do $${nom}$`), texte.indexOf(`$${nom}$;`))

const REMPLACEMENTS_60_ENREGISTRER: readonly (readonly [string, string])[] = [
  ["  v_annee integer;\n  v_centimes bigint;\n  v_id uuid;",
    "  v_annee integer;\n  v_millesime integer;\n  v_centimes bigint;\n  v_id uuid;"],
  ["  -- 5. Des kilomètres : la distance et le véhicule, ni TVA ni justificatif, au barème de l'année de la dépense — celui que\n  --    la base tient, jamais recopié ni emprunté à une autre année (MEG2-Q8 ; B7-Q3 : le barème appliqué à la distance de\n  --    la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).\n",
    "  -- 5. Des kilomètres : la distance et le véhicule, ni TVA ni justificatif, au barème de l'année de la dépense — celui que\n  --    la base tient, jamais recopié ; après le dernier millésime qu'elle tient, ce dernier, gardé avec la note\n  --    (`millesime_du_bareme`) et dit par l'écran (KM2027-Q1, la préparée n° 60) ; avant le premier, aucun (MEG2-Q8 ; B7-Q3 :\n  --    le barème appliqué à la distance de la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).\n"],
  ["    v_annee := extract(year from p_date)::integer;\n    v_centimes := public.indemnite_kilometrique_centimes(v_annee, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);\n    if v_centimes is null then\n      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.', v_annee\n        using errcode = '22023';\n    end if;\n    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then\n      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_annee\n        using errcode = '22023';\n    end if;\n",
    "    v_annee := extract(year from p_date)::integer;\n    v_millesime := public.millesime_du_bareme_des_notes(v_annee);\n    v_centimes := public.indemnite_kilometrique_centimes(v_millesime, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);\n    if v_centimes is null then\n      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.',\n        coalesce(v_millesime, v_annee) using errcode = '22023';\n    end if;\n    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then\n      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_millesime\n        using errcode = '22023';\n    end if;\n"],
  ["puissance_fiscale, electrique, piece_id",
    "puissance_fiscale, electrique, millesime_du_bareme, piece_id"],
  ["p_puissance_fiscale, p_electrique, p_piece_id",
    "p_puissance_fiscale, p_electrique, v_millesime, p_piece_id"],
  ["           piece_id = p_piece_id, ",
    "           millesime_du_bareme = v_millesime, piece_id = p_piece_id, "],
]
const REMPLACEMENTS_60_SOUMETTRE: readonly (readonly [string, string])[] = [
  ["  v_annee integer;\n  v_centimes bigint;\nbegin",
    "  v_annee integer;\n  v_millesime integer;\n  v_centimes bigint;\nbegin"],
  ["    v_annee := extract(year from v_note.date_depense)::integer;\n    v_centimes := public.indemnite_kilometrique_centimes(v_annee, v_note.vehicule_type, v_note.puissance_fiscale,\n                                                         v_note.electrique, v_note.distance_km);\n    if v_centimes is null then\n      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.', v_annee\n        using errcode = '22023';\n    end if;\n",
    "    v_annee := extract(year from v_note.date_depense)::integer;\n    -- KM2027-Q1 (la préparée n° 60) : le barème que la règle de l'enregistrement donne aujourd'hui ; la note soumise garde ce\n    -- millésime, et son montant ne change plus quand le barème de son année entre en base.\n    v_millesime := public.millesime_du_bareme_des_notes(v_annee);\n    v_centimes := public.indemnite_kilometrique_centimes(v_millesime, v_note.vehicule_type, v_note.puissance_fiscale,\n                                                         v_note.electrique, v_note.distance_km);\n    if v_centimes is null then\n      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.',\n        coalesce(v_millesime, v_annee) using errcode = '22023';\n    end if;\n"],
  ["  update public.notes_de_frais set etat = 'soumise', soumise_le = now(), version = version + 1, modifiee_le = now()\n",
    "  update public.notes_de_frais set etat = 'soumise', soumise_le = now(), millesime_du_bareme = v_millesime,\n         version = version + 1, modifiee_le = now()\n"],
]

describe('KM2027-Q1 : la note de kilomètres au dernier millésime du barème (préparée n° 60)', () => {
  const [e14, e15] = definitionsDans(PREPAREE_60, 'enregistrer_note_de_frais')
  const [soumettre] = definitionsDans(PREPAREE_60, 'soumettre_note_de_frais')
  const [regle] = definitionsDans(PREPAREE_60, 'millesime_du_bareme_des_notes')
  const PRODUCTION = ['d4cbde011d0ee3057438f39ef39be72c', '84428a945ce624530052020e75270d79', '6c9be621e18b8b81efc94f9a11a46ffe']

  // Collée par le cabinet le 20/12/2026 (331) : rangée dans l'export sous 20261220130000, son retour resté dans retour/.
  it('le drapeau suit l’export : levé, la migration rangée, son retour à côté', () => {
    expect(BAREME_DU_DERNIER_MILLESIME_PREVU).toBe(migrationRangee(NOM_60))
    expect(BAREME_DU_DERNIER_MILLESIME_PREVU).toBe(true)
    expect(RANGEE_60).toBe(`20261220130000_${NOM_60}.sql`)
    expect(readdirSync(PREPAREES)).not.toContain(`20261219160000_${NOM_60}.sql`)
    expect(definitionsDans(PREPAREE_60, 'enregistrer_note_de_frais')).toHaveLength(2)
    expect(definitionsDans(PREPAREE_60, 'soumettre_note_de_frais')).toHaveLength(1)
    expect(definitionsDans(PREPAREE_60, 'millesime_du_bareme_des_notes')).toHaveLength(1)
  })

  it('chaque corps remplacé est celui de production aux seuls remplacements nommés', () => {
    expect([corps('enregistrer_note_de_frais'), corpsA15(), corps('soumettre_note_de_frais')].map(empreinteDe)).toEqual(PRODUCTION)
    expect(defaire(e14, REMPLACEMENTS_60_ENREGISTRER)).toBe(corps('enregistrer_note_de_frais'))
    expect(defaire(e15, REMPLACEMENTS_60_ENREGISTRER)).toBe(corpsA15())
    expect(defaire(soumettre, REMPLACEMENTS_60_SOUMETTRE)).toBe(corps('soumettre_note_de_frais'))
    // Les refus du barème nomment le millésime appliqué (l'année quand rien ne s'applique) ; un barème changé, l'année.
    for (const d of [e14, e15, soumettre]) expect(d).toContain('coalesce(v_millesime, v_annee) using errcode = \'22023\';')
    for (const d of [e14, e15]) expect(d).toContain(`'${enSql(REFUS_DES_NOTES.montantDesKilometres(0).replace('0', '%'))}', v_millesime`)
    expect(soumettre).toContain(`'${enSql(REFUS_DES_NOTES.baremeChange(0).replace('0', '%'))}', v_annee`)
  })

  it('la garde de tête nomme les corps de production et la garde de la table ; la garde de fin, ce qu’elle pose', () => {
    const posees = [e14, e15, soumettre, regle].map(empreinteDe)
    expect(posees).toEqual(['146112a57bbf885d81bf2f7421aaf098', '666eb6da90c6087103f541ec709f4d37', '6edfd80e5f171007868d5eecec088bed',
      'a9bbe69ca8e7605ae299c24b5dec4c2d'])
    const tete = bloc(PREPAREE_60, 'garde')
    const fin = bloc(PREPAREE_60, 'fin')
    for (const e of PRODUCTION) {
      expect(tete).toContain(e)
      expect(fin).not.toContain(e)
    }
    expect(tete).toContain('3964d0f0ddb39a1984deacf836804e83')
    expect(tete).toContain("perform set_config('lock_timeout', '3s', true);")
    for (const e of posees) expect(fin).toContain(e)
    // Le retour : sa garde de tête, ce que la migration a posé ; sa fin, la production rendue.
    const teteDuRetour = bloc(RETOUR_60, 'garde')
    const finDuRetour = bloc(RETOUR_60, 'fin')
    for (const e of posees.slice(0, 3)) expect(teteDuRetour).toContain(e)
    for (const e of PRODUCTION) expect(finDuRetour).toContain(e)
  })

  it('le retour rend les corps de production à l’octet et ne retire que ce qu’elle a posé : destructif, à coller', () => {
    expect(definitionsDans(RETOUR_60, 'enregistrer_note_de_frais')).toEqual([corps('enregistrer_note_de_frais'), corpsA15()])
    expect(definitionsDans(RETOUR_60, 'soumettre_note_de_frais')).toEqual([corps('soumettre_note_de_frais')])
    const code = RETOUR_60.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n')
    expect([...code.matchAll(/\bdrop\b/gi)]).toHaveLength(3)
    expect(code).toMatch(/drop function public\.millesime_du_bareme_des_notes\(integer\);/i)
    expect(code).toMatch(/alter table public\.notes_de_frais\n {2}drop constraint notes_de_frais_millesime_du_bareme,\n {2}drop column millesime_du_bareme;/i)
  })

  it('par l’outil : ni le mot de la suppression, ni barre oblique inverse, ni retour chariot ; la colonne nulle permise', () => {
    expect(PREPAREE_60).not.toMatch(/\b(drop|truncate|delete)\b/i)
    expect(PREPAREE_60).not.toMatch(/[\\\r]/)
    expect(PREPAREE_60).toMatch(/add column millesime_du_bareme integer,\n/i)
    expect(PREPAREE_60).not.toMatch(/millesime_du_bareme integer not null/i)
  })

  it('l’essai garde ses mutations sous elle : chaque fragment qu’une mutation récrit est dans le corps qu’elle pose', () => {
    const corpsPoses: Record<string, string> = {
      'enregistrer_note_de_frais(uuid,uuid,integer,date,text,text,numeric,numeric,text,uuid,integer,text,integer,boolean)': e14,
      'soumettre_note_de_frais(uuid,integer)': soumettre,
      'millesime_du_bareme_des_notes(integer)': regle,
    }
    let vues = 0
    for (const [, signature, fragment] of ESSAI.matchAll(/\$m\$FONCTION:([^:]+):([^:]+):[^$]*\$m\$/g)) {
      const c = corpsPoses[signature]
      if (c === undefined) continue
      vues++
      expect(c, `${signature} : ${fragment}`).toContain(fragment)
    }
    // M3, M4, M5 et M14 sur l'enregistrement ; M7 et M13 sur la soumission ; M12 sur la règle.
    expect(vues).toBe(7)
    for (const m of ['M12', 'M13', 'M14', 'M15']) expect(ESSAI).toContain(`('${m}', '${m} — `)
  })

  it('le module redit la règle, ses deux états joués', () => {
    const R = REFUS_DES_NOTES
    const v3 = { type: 'voiture', puissanceFiscale: 3, electrique: false } as const
    expect(millesimeDeLaNote('2027-01-05', true)).toBe(2026)
    expect(millesimeDeLaNote('2027-01-05', false)).toBe(2027)
    expect(millesimeDeLaNote('2024-06-03', true)).toBeNull()
    expect(millesimeDeLaNote('2026-11-03', true)).toBe(2026)
    expect(centimesDesKilometres('2027-01-05', 45, v3, true)).toBe(2381n)
    expect(centimesDesKilometres('2027-01-05', 45, v3, false)).toBeNull()
    expect(centimesDesKilometres('2024-06-03', 45, v3, true)).toBeNull()
    expect(centimesDesKilometres('2026-11-03', 45, v3, true)).toBe(2381n)
    const k27 = { ...KM, dateDepense: '2027-01-05' }
    const leve = { ...CONTEXTE, aujourdHui: '2027-01-15', dernierMillesime: true }
    const baisse = { ...leve, dernierMillesime: false }
    expect(refusDeLaSaisie(k27, leve)).toBeNull()
    expect(refusDeLaSaisie({ ...k27, montantTtc: 23.8 }, leve)).toBe(R.montantDesKilometres(2026))
    expect(refusDeLaSaisie({ ...k27, vehicule: { type: 'cyclomoteur', puissanceFiscale: 5, electrique: false } }, leve)).toBe(R.baremeAbsent(2026))
    expect(refusDeLaSaisie(k27, baisse)).toBe(R.baremeAbsent(2027))
    expect(refusDeLaSaisie({ ...KM, dateDepense: '2024-06-03' }, leve)).toBe(R.baremeAbsent(2024))
    expect(depassementDeLaPremiereTranche(2027, 'voiture', 5000, true)).toBe(false)
    expect(depassementDeLaPremiereTranche(2027, 'voiture', 5001, true)).toBe(true)
    expect(depassementDeLaPremiereTranche(2027, 'voiture', 5001, false)).toBeNull()
    expect(depassementDeLaPremiereTranche(2024, 'voiture', 9000, true)).toBeNull()
  })
})

describe('Filet du 01/01/2027 — les bornes du TTC et de la TVA d’une note de frais', () => {
  it('admet une TVA de zéro, comme la base (p_montant_tva < 0 refusé, zéro permis) (filet-pieces-client#1)', () => {
    expect(refusDeLaSaisie({ ...SAISIE, montantTva: 0 }, CONTEXTE)).toBeNull()
    expect(refusDeLaSaisie({ ...SAISIE, montantTva: -0.01 }, CONTEXTE)).toBe(REFUS_DES_NOTES.tva)
  })

  it('refuse avant le clic un TTC de zéro, admet un centime, comme la base (p_montant_ttc <= 0) (filet-pieces-client#3)', () => {
    expect(refusDeLaSaisie({ ...SAISIE, montantTtc: 0, montantTva: null }, CONTEXTE)).toBe(REFUS_DES_NOTES.ttc)
    expect(refusDeLaSaisie({ ...SAISIE, montantTtc: 0.01, montantTva: null }, CONTEXTE)).toBeNull()
  })
})
