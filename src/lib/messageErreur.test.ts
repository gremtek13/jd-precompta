import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COUPURE_AVANT_LA_REPONSE, MORCEAU_NON_CHARGE, PASSERELLE_AVANT_LA_REPONSE } from './coupureDuReseau'
import { describe, expect, it } from 'vitest'
import { echecDuGeste, finDePhrase, messageErreur } from './messageErreur'

// Le cas qui justifie tout le module est le PREMIER : une erreur Postgrest est un objet NU. Un test
// qui ne poserait que des instances d'`Error` passerait au vert avec le défaut d'origine intact —
// c'est exactement ce qui a permis à `err instanceof Error` de vivre dans quarante-six catch.
describe('messageErreur', () => {
  it("rend le message d'une erreur Postgrest, qui n'est PAS une instance d'Error", () => {
    // La forme exacte rendue par supabase-js sur le chemin non levant : JSON.parse du corps.
    const erreurPostgrest = {
      message: 'new row violates row-level security policy for table "ecritures_brouillon"',
      details: null,
      hint: null,
      code: '42501',
    }
    expect(erreurPostgrest instanceof Error).toBe(false)
    expect(messageErreur(erreurPostgrest)).toBe(
      'new row violates row-level security policy for table "ecritures_brouillon"',
    )
  })

  it("rend aussi le message d'une vraie Error — les deux formes passent par la même branche", () => {
    expect(messageErreur(new Error('Lecture du PDF impossible.'))).toBe('Lecture du PDF impossible.')
    expect(messageErreur(new TypeError('x is not a function'))).toBe('x is not a function')
  })

  it('retombe sur le repli quand il n’y a rien à dire', () => {
    expect(messageErreur(null)).toBe('Une erreur est survenue.')
    expect(messageErreur(undefined)).toBe('Une erreur est survenue.')
    expect(messageErreur({})).toBe('Une erreur est survenue.')
    expect(messageErreur(new Error(''))).toBe('Une erreur est survenue.')
    expect(messageErreur({ message: '   ' })).toBe('Une erreur est survenue.')
  })

  it('refuse un `message` qui n’est pas une chaîne plutôt que de l’afficher', () => {
    // Une valeur d'un autre type ne vient pas de Postgres. « 42 » à l'écran serait plus déroutant
    // que le repli, et un objet imprimerait « [object Object] ».
    expect(messageErreur({ message: 42 })).toBe('Une erreur est survenue.')
    expect(messageErreur({ message: { texte: 'non' } })).toBe('Une erreur est survenue.')
    expect(messageErreur({ message: null })).toBe('Une erreur est survenue.')
  })

  it('rend une chaîne levée telle quelle, son repli sinon', () => {
    expect(messageErreur('Le fichier est trop volumineux.')).toBe('Le fichier est trop volumineux.')
    expect(messageErreur('')).toBe('Une erreur est survenue.')
    expect(messageErreur('   ')).toBe('Une erreur est survenue.')
  })

  it('utilise le repli de l’appelant, qui porte la conséquence pour l’utilisateur', () => {
    expect(messageErreur(null, "L'import a échoué.")).toBe("L'import a échoué.")
    // Et jamais à la place d'un message réel : le repli ne sert QUE faute de mieux.
    expect(messageErreur({ message: 'timeout' }, "L'import a échoué.")).toBe('timeout')
  })
})

// UNE CONNEXION COUPÉE, À LA SOURCE (12/12/2026) : jamais l'anglais du moteur, jamais « rien n'a été fait ».
describe('messageErreur devant une connexion coupée ou un morceau non chargé', () => {
  const PERSONNEL = /\b(vous|votre|vos|tu|ton|ta|tes|te|toi|vérifiez|vérifie|réessayez|réessaie)\b/i
  it('rend la phrase française, qui dit l’issue inconnue, sur les trois moteurs nus ou portés par supabase-js', () => {
    for (const e of [
      new TypeError('Load failed'), new TypeError('Failed to fetch'), new TypeError('NetworkError when attempting to fetch resource.'),
      { message: 'TypeError: Load failed', details: '', hint: '', code: '' }, 'TypeError: Failed to fetch',
    ]) {
      const m = messageErreur(e, 'repli')
      expect(m).toBe(COUPURE_AVANT_LA_REPONSE)
      expect(m).not.toMatch(/Failed|Load failed|NetworkError|TypeError/)
      expect(m).toMatch(/peut-être abouti/)
      expect(m).not.toMatch(/rien n.a été|n.a pas été/)
      expect(m).not.toMatch(PERSONNEL)
    }
  })
  it('enchâssée dans un message composé, seul le fragment du moteur est remplacé', () => {
    expect(messageErreur(new Error('Restauration interrompue sur « pieces » : TypeError: Failed to fetch')))
      .toBe('Restauration interrompue sur « pieces » : la connexion à internet s’est coupée avant la réponse — une lecture se refait simplement, mais un enregistrement a peut-être abouti, à vérifier avant de recommencer.')
  })
  it('un morceau de l’application non chargé a sa phrase, impersonnelle', () => {
    for (const e of [
      new TypeError('Failed to fetch dynamically imported module: https://exemple.test/assets/pdf-lib-abc.js'),
      new TypeError('Importing a module script failed.'), new TypeError('error loading dynamically imported module'),
    ]) expect(messageErreur(e, 'repli')).toBe(MORCEAU_NON_CHARGE)
    expect(MORCEAU_NON_CHARGE).not.toMatch(PERSONNEL)
  })
  it('un refus de la base reste le sien', () => {
    expect(messageErreur({ message: 'new row violates row-level security policy', code: '42501' })).toBe('new row violates row-level security policy')
  })
})

describe('echecDuGeste : le constat d’un échec, que la coupure ne contredit pas', () => {
  it('une coupure : la phrase seule, sans « n’a pas pu être »', () => {
    expect(echecDuGeste('Le rapprochement n’a pas pu être enregistré', { message: 'TypeError: Load failed', code: '' }))
      .toBe(COUPURE_AVANT_LA_REPONSE)
    // Une raison déjà traduite (une chaîne rendue par un module) se reconnaît aussi.
    expect(echecDuGeste('Le commentaire n’a pas été retiré', messageErreur(new TypeError('Failed to fetch')))).toBe(COUPURE_AVANT_LA_REPONSE)
  })
  it('un refus rendu : le constat et la raison, comme hier', () => {
    expect(echecDuGeste('Le rapprochement n’a pas pu être enregistré', { message: 'permission denied', code: '42501' }))
      .toBe('Le rapprochement n’a pas pu être enregistré : permission denied')
    expect(echecDuGeste('Le bien n’a pas pu être retiré', null)).toBe('Le bien n’a pas pu être retiré : raison inconnue')
    expect(echecDuGeste('X n’a pas été retiré', null, 'refus de la base.')).toBe('X n’a pas été retiré : refus de la base.')
  })
  // erreurs-coupures#2 (01/01/2027) : sous une erreur de passerelle, la connexion de l'utilisateur tient ; « la connexion à internet
  // s'est coupée » l'envoyait vérifier son wifi, et contredisait `messageErreur`, qui dit déjà la phrase du relais.
  it('une erreur de passerelle : la phrase du relais, jamais celle de la connexion coupée (erreurs-coupures#2)', () => {
    expect(echecDuGeste('Le rapprochement n’a pas pu être enregistré', { message: 'error code: 520' })).toBe(PASSERELLE_AVANT_LA_REPONSE)
    expect(echecDuGeste('X', { message: '<html><head><title>502 Bad Gateway</title></head></html>' })).toBe(PASSERELLE_AVANT_LA_REPONSE)
    expect(echecDuGeste('X', { name: 'AuthRetryableFetchError', status: 503, message: 'x' })).toBe(PASSERELLE_AVANT_LA_REPONSE)
    // Déjà dite par `messageErreur` (une chaîne rendue par un module), elle se reconnaît encore.
    expect(echecDuGeste('X', messageErreur('error code: 524'))).toBe(PASSERELLE_AVANT_LA_REPONSE)
    expect(echecDuGeste('X', new Error(`Le dépôt : ${messageErreur('error code: 524')}`))).toBe(PASSERELLE_AVANT_LA_REPONSE)
  })
})

describe('finDePhrase', () => {
  it('ajoute le point d’un message qui n’en a pas', () => {
    expect(finDePhrase('permission denied for table pieces')).toBe('permission denied for table pieces.')
  })
  it('ne double pas le point, ni ne suit un point d’exclamation, d’interrogation ou de suspension', () => {
    expect(finDePhrase('Une pièce figée ne se valide plus.')).toBe('Une pièce figée ne se valide plus.')
    expect(finDePhrase('Refusé !')).toBe('Refusé !')
    expect(finDePhrase('Vraiment ?')).toBe('Vraiment ?')
    expect(finDePhrase('Et ensuite…')).toBe('Et ensuite…')
    expect(finDePhrase('Fini. ')).toBe('Fini.')
  })
})

// LES MONTANTS D'UN REFUS DE LA BASE AU FORMAT DE L'APPLICATION (18/12/2026). Tout refus qui atteint l'écran passe par
// `messageErreur` : c'est là qu'un montant écrit par `replace(to_char(x, 'FM999999999990.00'), '.', ',')` (« 5000,00 € »)
// prend la forme de `formatMoney` (« 5 000,00 € »). Éprouvé sur chaque `raise exception` de l'export qui compose un montant.
describe('messageErreur — les montants des refus de la base', () => {
  const euros = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n)

  it('remet au format de l’écran les montants d’un refus, objet nu ou texte, et rien d’autre', () => {
    expect(messageErreur({ message: 'Les parts font 5000,00 € au lieu des 4748,50 € du mouvement.' }))
      .toBe(`Les parts font ${euros(5000)} au lieu des ${euros(4748.5)} du mouvement.`)
    expect(messageErreur('Ces pièces ne se soldent pas : il reste 1234567,89 € sur le compte.'))
      .toBe(`Ces pièces ne se soldent pas : il reste ${euros(1234567.89)} sur le compte.`)
    // Le signe que la base écrit devant le nombre reste tel quel ; une facture, une date, un taux ne bougent pas.
    expect(messageErreur({ message: 'La caisse serait négative (-12,30 €) le 05/03/2025 : facture F2026-0001, à 20 %.' }))
      .toBe(`La caisse serait négative (-${euros(12.3)}) le 05/03/2025 : facture F2026-0001, à 20 %.`)
    // Déjà au format de l'application : inchangé.
    expect(messageErreur({ message: `Il reste ${euros(5000)} à encaisser.` })).toBe(`Il reste ${euros(5000)} à encaisser.`)
  })

  it('ne laisse aucun montant à la manière de la base dans les refus de l’export qui en composent', () => {
    const dossier = join(process.cwd(), 'supabase', 'schema')
    const gabarits = new Set<string>()
    for (const f of readdirSync(dossier).filter((n) => n.endsWith('.sql'))) {
      const texte = readFileSync(join(dossier, f), 'utf8')
      for (const m of texte.matchAll(/raise exception\s+'((?:[^']|'')*)'([^;]*);/g)) {
        if (m[2].includes('FM999999999990.00') && m[1].includes('% €')) gabarits.add(m[1])
      }
    }
    // Un plancher : l'export en compte trente-huit gabarits distincts (18/12/2026) ; zéro dirait un balayage aveugle, pas un format juste.
    expect(gabarits.size).toBeGreaterThanOrEqual(38)
    for (const g of gabarits) {
      const message = g.replace(/''/g, "'").replace(/%%/g, '\u0000').replace(/%/g, '12345,67').replace(/\u0000/g, '%')
      const dit = messageErreur({ message })
      expect(dit, g).not.toMatch(/(?<![\d.,])\d+,\d{2} €/)
      expect(dit, g).toContain(euros(12345.67))
    }
  })
})
