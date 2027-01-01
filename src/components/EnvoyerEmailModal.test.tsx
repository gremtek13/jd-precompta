import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import EnvoyerEmailModal from './EnvoyerEmailModal'

// Le verrou d'exécution de l'envoi d'e-mail — le porteur le plus coûteux du motif « un verrou est un
// `useRef`, jamais un état React » (CLAUDE.md). Les autres porteurs dupliquent une LIGNE, qu'un
// cabinet peut supprimer ; celui-ci envoie deux fois le même e-mail au client, et rien ne le retire
// de sa boîte. Le déclencheur n'est même pas un double clic : c'est un formulaire, donc deux
// « Entrée » rapprochés suffisent.
//
// Aucun calcul pur ne peut voir ce défaut : la fonction appelée derrière est parfaitement correcte,
// c'est le nombre d'appels qui est faux. D'où un test d'écran.
const faux = vi.hoisted(() => ({
  appels: [] as unknown[],
  // La promesse du premier envoi reste EN ATTENTE : c'est la fenêtre réelle pendant laquelle la
  // seconde soumission arrive. La résoudre tout de suite supprimerait la fenêtre que le verrou ferme.
  resoudre: null as null | ((v: unknown) => void),
  rejeter: null as null | ((e: unknown) => void),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: (nom: string, options: unknown) => {
        faux.appels.push({ nom, options })
        return new Promise((resolve, reject) => { faux.resoudre = resolve; faux.rejeter = reject })
      },
    },
  },
}))

function monter(espace: 'cabinet' | 'client' = 'cabinet') {
  faux.appels = []
  faux.resoudre = null
  faux.rejeter = null
  render(
    <EnvoyerEmailModal
      espace={espace}
      dossierId="d1"
      type="facture"
      destinataireInitial="client@exemple.fr"
      titre="Envoyer la facture"
      description="La facture part par e-mail."
      onClose={() => {}}
    />,
  )
  return screen.getByRole('button', { name: 'Envoyer' })
}

describe('EnvoyerEmailModal — le verrou d’envoi', () => {
  it("n'envoie qu'une fois quand on soumet deux fois de suite", async () => {
    const bouton = monter()

    // LES DEUX SOUMISSIONS DANS LE MÊME `act`. Deux `fireEvent.click` successifs ouvrent chacun leur
    // `act`, qui rend le composant en sortant : le second tomberait sur un bouton déjà re-rendu, avec
    // `envoi` à true, et le test resterait VERT avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.appels).toHaveLength(1)
  })

  // IL FAUT TROIS SOUMISSIONS pour distinguer un verrou posé avant le `try` d'un verrou posé dedans,
  // et la troisième éprouve aussi que le verrou n'est pas relâché par le refus lui-même.
  //
  // CE COMMENTAIRE DISAIT « ici il n'y a pas de `try` », ET C'ÉTAIT LE DÉFAUT, pas une particularité
  // à contourner : le relâchement vivait en clair après l'`await`, donc une exception laissait le
  // verrou pris pour de bon. Le test l'avait sous les yeux et l'a traité comme un décor. Corrigé le
  // 21/09/2026, après le même défaut dans `SuperPdpFactureModal` — voir le dernier cas ci-dessous.
  it("ne se relâche pas sur le refus d'une soumission surnuméraire", async () => {
    const bouton = monter()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels).toHaveLength(1)
  })

  it("laisse renvoyer après un échec, sinon le cabinet serait bloqué", async () => {
    const bouton = monter()
    await act(async () => { bouton.click() })
    expect(faux.appels).toHaveLength(1)

    // La fonction répond une erreur : le verrou doit se relâcher, sans quoi un envoi raté
    // condamnerait la modale jusqu'à sa réouverture.
    await act(async () => { faux.resoudre?.({ data: { error: 'Adresse refusée' }, error: null }) })
    expect(screen.getByText(/Adresse refusée/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: 'Envoyer' }).click() })
    expect(faux.appels).toHaveLength(2)
  })

  // LE CAS QUE CE FICHIER N'AVAIT PAS, et qui échouait avant le 21/09/2026. Une EXCEPTION n'est pas
  // une erreur rendue : elle sortait de `envoyer` sans relâcher quoi que ce soit, et l'écran se
  // figeait — bouton grisé, aucun message, aucun renvoi possible sans rouvrir la modale. Sur une
  // action qui SORT de l'application, ne pas savoir si l'e-mail est parti est le pire résultat.
  it('relâche le verrou sur une exception inattendue, et dit pourquoi', async () => {
    const bouton = monter()
    await act(async () => { bouton.click() })
    await act(async () => { faux.rejeter?.(new Error('Réseau injoignable')) })

    expect(screen.getByText(/Réseau injoignable/)).toBeTruthy()
    const relance = screen.getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement
    expect(relance.disabled).toBe(false)
    await act(async () => { relance.click() })
    expect(faux.appels).toHaveLength(2)
  })
})

// LE REGISTRE DE LA FENÊTRE (04/12/2026, relecture d'usage avant la démonstration) : la relance d'une facture en retard s'ouvre
// des deux espaces ; l'indication du message disait « Laisse vide » au cabinet, qui se vouvoie (NEUF-Q4 (A)).
describe('EnvoyerEmailModal — le cabinet vouvoyé, le client tutoyé', () => {
  it('le cabinet lit « Laissez vide »', () => {
    monter('cabinet')
    expect(screen.getByLabelText('Message personnalisé (facultatif)').getAttribute('placeholder')).toBe('Laissez vide pour le message par défaut.')
  })

  it('le client lit « Laisse vide »', () => {
    monter('client')
    expect(screen.getByLabelText('Message personnalisé (facultatif)').getAttribute('placeholder')).toBe('Laisse vide pour le message par défaut.')
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : la réponse de `send-email` perdue (la connexion coupée, ou le délai passé). L'e-mail est
// peut-être parti — et une relance, notée au journal du dossier : la fenêtre disait « peut-être abouti, à vérifier », mais l'onglet
// ne relisait rien, et la ligne de la facture ne disait pas « relancée le … » ; un second envoi partait donc à l'aveugle. La fenêtre
// fait relire l'onglet (`onRelire`) avant de relâcher son verrou ; un refus rendu ne relit rien.
describe('EnvoyerEmailModal — une réponse perdue fait relire l’onglet', () => {
  function monterAvecRelecture(relectures: string[]) {
    faux.appels = []
    faux.resoudre = null
    render(
      <EnvoyerEmailModal espace="cabinet" dossierId="d1" type="relance_facture" factureId="f1" destinataireInitial="client@exemple.fr"
        titre="Relancer la facture" description="La relance part par e-mail." onClose={() => {}}
        onRelire={() => { relectures.push('onglet') }} />,
    )
    return screen.getByRole('button', { name: 'Envoyer' })
  }

  it('la connexion coupée : la phrase de l’issue inconnue, l’onglet relu', async () => {
    const relectures: string[] = []
    const bouton = monterAvecRelecture(relectures)
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudre!({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } }) })
    expect(document.querySelector('.error-text')?.textContent).toMatch(/a peut-être abouti/)
    expect(relectures).toEqual(['onglet'])
  })

  // envoyer-email#2 (relecture adverse du 01/01/2027) : send-email note au journal l'envoi dont Resend n'a pas dit l'issue, et répond 502
  // sous sa phrase ; l'onglet se relit, et la ligne de la facture dit « Relancée le … (issue inconnue) » (MAIL-ISSUE-Q2).
  it('une issue inconnue notée au journal (502, phrase de send-email) : l’onglet relu', async () => {
    const relectures: string[] = []
    const bouton = monterAvecRelecture(relectures)
    await act(async () => { bouton.click() })
    const phrase = "Resend n'a pas dit si l'e-mail est parti : l'issue de l'envoi n'est pas connue. Il est noté comme tel au journal des envois, " +
      "et compté dans le plafond du jour. Vérifier auprès du destinataire avant de le renvoyer, pour qu'il ne le reçoive pas deux fois."
    await act(async () => { faux.resoudre!({ data: null, error: { context: new Response(JSON.stringify({ error: phrase }), { status: 502 }) } }) })
    expect(document.querySelector('.error-text')?.textContent).toBe(phrase)
    expect(relectures).toEqual(['onglet'])
  })

  it('un refus certain de Resend (502 « Il n’est pas parti ») : rien relu', async () => {
    const relectures: string[] = []
    const bouton = monterAvecRelecture(relectures)
    await act(async () => { bouton.click() })
    const phrase = 'Échec de l’envoi : le service d’envoi a refusé l’e-mail (code 422). Il n’est pas parti.'
    await act(async () => { faux.resoudre!({ data: null, error: { context: new Response(JSON.stringify({ error: phrase }), { status: 502 }) } }) })
    expect(relectures).toEqual([])
  })

  it('un refus rendu par la fonction : rien relu', async () => {
    const relectures: string[] = []
    const bouton = monterAvecRelecture(relectures)
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudre!({ data: { error: 'Adresse refusée' }, error: null }) })
    expect(relectures).toEqual([])
  })
})

// MAIL-DEST-Q1 (A), 14/12/2026 : ce qu'un accès client envoie, dit avant le clic ; un message de plus de 2 000 caractères grise
// « Envoyer » et ne part pas. Le cabinet reste libre et ne voit pas l'avis.
describe('EnvoyerEmailModal — ce que le client envoie (MAIL-DEST-Q1)', () => {
  const saisir = (texte: string) => {
    const zone = screen.getByLabelText('Message personnalisé (facultatif)') as HTMLTextAreaElement
    fireEvent.change(zone, { target: { value: texte } })
  }

  it('le client lit la règle avant le clic', () => {
    monter('client')
    expect(screen.getByText(/ne part qu’à l’adresse de la fiche de ton client/)).toBeTruthy()
  })

  it('le client : 2 001 caractères grisent « Envoyer », le refus se dit, rien ne part ; 2 000 passent', async () => {
    const bouton = monter('client')
    saisir('a'.repeat(2001))
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Ton message compte 2001 caractères/)).toBeTruthy()
    await act(async () => { bouton.closest('form')?.requestSubmit() })
    expect(faux.appels).toHaveLength(0)
    saisir('a'.repeat(2000))
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
  })

  it('le cabinet : aucun avis, aucune borne', () => {
    const bouton = monter('cabinet')
    expect(screen.queryByText(/ne part qu’à l’adresse de la fiche de ton client/)).toBeNull()
    saisir('a'.repeat(2001))
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
  })
})
