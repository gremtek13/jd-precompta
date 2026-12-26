import { describe, expect, it } from 'vitest'
import { compteDuDeposantRetire } from './documentEnPiece'

// Le refus que la base rend d'une pièce au nom d'un compte disparu (la clé de `uploaded_by`), tel que PostgREST le transmet.
const REFUS_DE_L_AUTEUR = {
  code: '23503',
  message: 'insert or update on table "pieces" violates foreign key constraint "pieces_uploaded_by_fkey"',
  details: 'Key (uploaded_by)=(00000000-0000-0000-0000-000000000001) is not present in table "users".',
}

describe('compteDuDeposantRetire', () => {
  it('reconnaît le refus de la clé de `uploaded_by`, au code et au nom de la contrainte', () => {
    expect(compteDuDeposantRetire(REFUS_DE_L_AUTEUR)).toBe(true)
  })

  it('une autre clé étrangère, ou un autre code sur ce nom, ne se reconnaît pas', () => {
    expect(compteDuDeposantRetire({ ...REFUS_DE_L_AUTEUR, message: 'insert or update on table "pieces" violates foreign key constraint "pieces_sous_dossier_id_fkey"', details: '' })).toBe(false)
    expect(compteDuDeposantRetire({ ...REFUS_DE_L_AUTEUR, code: '42501' })).toBe(false)
    expect(compteDuDeposantRetire({ code: '23503' })).toBe(false)
  })

  it('aucun refus, rien à reconnaître', () => {
    expect(compteDuDeposantRetire(null)).toBe(false)
    expect(compteDuDeposantRetire(undefined)).toBe(false)
  })
})
