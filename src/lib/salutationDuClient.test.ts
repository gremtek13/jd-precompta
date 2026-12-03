import { describe, expect, it } from 'vitest'
import { prenomDeLaSalutation, salutationDuClient } from './salutationDuClient'

describe('la salutation de l’accueil du client', () => {
  it('le premier mot du nom du contact', () => {
    expect(salutationDuClient('Marie Dupont')).toBe('Bonjour Marie')
    expect(salutationDuClient('  Marie   Dupont ')).toBe('Bonjour Marie')
    expect(salutationDuClient('Marie')).toBe('Bonjour Marie')
  })

  it('sans nom, « Bonjour » seul', () => {
    expect(salutationDuClient(null)).toBe('Bonjour')
    expect(salutationDuClient(undefined)).toBe('Bonjour')
    expect(salutationDuClient('   ')).toBe('Bonjour')
  })

  it('une civilité ou un titre en tête, sans tenir compte de la casse ni du point : « Bonjour » seul', () => {
    for (const nom of ['Dr Martin', 'Dr. Martin', 'DR MARTIN', 'Docteur Martin', 'Pr Durand', 'Mme Durand', 'M. Durand',
      'Mr Durand', 'Mlle Durand', 'Me Durand', 'Maître Durand', 'MAÎTRE Durand', 'dr martin']) {
      expect(salutationDuClient(nom), nom).toBe('Bonjour')
      expect(prenomDeLaSalutation(nom), nom).toBeNull()
    }
  })

  it('un prénom qui COMMENCE par un titre n’en est pas un : le mot entier se compare', () => {
    expect(salutationDuClient('Mélanie Durand')).toBe('Bonjour Mélanie')
    expect(salutationDuClient('Drew Martin')).toBe('Bonjour Drew')
    expect(salutationDuClient('Prune Durand')).toBe('Bonjour Prune')
  })
})
