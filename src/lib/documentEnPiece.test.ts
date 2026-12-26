import { describe, expect, it } from 'vitest'
import { compteDuDeposantRetire, questionDesPrecisionsPerdues, type PrecisionDuDocument } from './documentEnPiece'

const precision = (champs: Partial<PrecisionDuDocument> = {}): PrecisionDuDocument => ({
  origine: 'client', texte: 'Payé par carte perso', created_at: '2025-03-12T08:30:00Z', ...champs,
})

describe('questionDesPrecisionsPerdues', () => {
  it('sans précision, aucune question', () => {
    expect(questionDesPrecisionsPerdues('facture.pdf', [])).toBeNull()
  })

  it('une précision : nommée, avec son origine et sa date, au singulier', () => {
    expect(questionDesPrecisionsPerdues('facture.pdf', [precision()])).toBe(
      '« C’est une facture » sur « facture.pdf » : le document part, et 1 précision part avec lui — la pièce créée ne la reprend '
      + 'pas :\n— du client, le 12/03/2025 : « Payé par carte perso »\n\nContinuer quand même ?',
    )
  })

  it('au-delà de trois, les trois premières citées puis leur reste compté ; un texte long coupé, ses blancs réunis', () => {
    const question = questionDesPrecisionsPerdues('facture.pdf', [
      precision({ texte: `Ligne un\n\n${'x'.repeat(200)}` }),
      precision({ origine: 'cabinet', created_at: '2025-03-14T10:00:00Z', texte: 'Vu' }),
      precision({ texte: 'Trois' }),
      precision({ texte: 'Quatre' }),
      precision({ texte: 'Cinq' }),
    ]) ?? ''
    expect(question).toContain('et 5 précisions partent avec lui — la pièce créée ne les reprend pas')
    expect(question).toContain(`— du client, le 12/03/2025 : « Ligne un ${'x'.repeat(70)}… »`)
    expect(question).toContain('— du cabinet, le 14/03/2025 : « Vu »')
    expect(question).toContain('— et 2 autres\n')
    expect(question).not.toContain('Quatre')
  })
})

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
