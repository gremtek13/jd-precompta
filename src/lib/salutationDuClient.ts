// LA SALUTATION DE L'ACCUEIL DU CLIENT : « Bonjour » suivi du premier mot du nom du contact que le cabinet a saisi
// (« Marie Dupont » → « Bonjour Marie »). Un praticien de santé se saisit souvent « Dr Martin » ou « Mme Durand » : le
// premier mot est alors une civilité ou un titre, et « Bonjour Dr » se lirait mal. Rien ne permet de deviner le prénom
// derrière : la salutation reste « Bonjour » seul.

/** Les civilités et titres qu'un premier mot peut porter, comparés sans la casse et sans le point final. */
const CIVILITES_ET_TITRES: ReadonlySet<string> = new Set([
  'dr', 'docteur', 'pr', 'professeur', 'mme', 'madame', 'm', 'mr', 'monsieur', 'mlle', 'mademoiselle', 'me', 'maître', 'maitre',
])

/** Le premier mot du nom du contact s'il peut servir de prénom, sinon null (nom absent, vide, ou civilité en tête). */
export function prenomDeLaSalutation(contactNom: string | null | undefined): string | null {
  const premier = contactNom?.trim().split(/\s+/)[0] ?? ''
  if (premier === '') return null
  const forme = premier.replace(/\.$/, '').toLocaleLowerCase('fr-FR')
  return CIVILITES_ET_TITRES.has(forme) ? null : premier
}

/** La salutation de l'accueil : « Bonjour Marie », ou « Bonjour » seul. */
export function salutationDuClient(contactNom: string | null | undefined): string {
  const prenom = prenomDeLaSalutation(contactNom)
  return prenom === null ? 'Bonjour' : `Bonjour ${prenom}`
}
