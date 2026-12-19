import { useEffect, useState } from 'react'
import { aujourdHuiAParis } from './format'

// LE JOUR DE PARIS D'UN ÉCRAN RESTÉ OUVERT (relecture « l'application laissée ouverte pendant le passage du jour ou de
// l'année », 19/12/2026).
//
// L'application est une SPA en `HashRouter` : elle ne recharge jamais la page, et l'outil du cabinet reste ouvert des jours
// durant. Un formulaire qui propose la date du jour la lisait UNE fois, à son ouverture (`useState(aujourdHuiAParis())`) : un
// onglet TVA ouvert le 31 décembre enregistrait la déclaration de janvier avec la date de dépôt du 31 décembre, une facture
// ouverte la veille partait datée de la veille — une date ÉCRITE fausse, que rien ne signalait puisqu'elle était plausible.
//
// Ce crochet rend le jour de Paris et le RELIT quand il peut avoir changé : au retour sur l'onglet (`visibilitychange`, qui
// couvre aussi la mise en veille de l'appareil), au retour du focus sur la fenêtre, et au passage de minuit à Paris (une
// minuterie posée sur le prochain minuit, reposée à chaque passage ; une minuterie d'un onglet en arrière-plan peut partir en
// retard, le retour sur l'onglet la rattrape). Un rendu n'a lieu que si le jour a changé ; chaque rendu, d'où qu'il vienne,
// relit le jour.
//
// Il ne sert QUE là où une valeur écrite ou un refus en dépend (une date proposée, l'année d'une saisie) ; un simple affichage
// se relit avec sa lecture. Ce qui se juge au moment du geste lit `aujourdHuiAParis()` dans le gestionnaire.

/** Les millisecondes qui restent avant le prochain minuit à Paris, à l'instant donné (au moins une seconde). */
export function millisecondesAvantMinuitAParis(instant: Date): number {
  const parties = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(instant)
  const valeur = (type: string) => Number(parties.find((p) => p.type === type)?.value ?? 0)
  const ecoulees = (valeur('hour') * 3600 + valeur('minute') * 60 + valeur('second')) * 1000 + instant.getMilliseconds()
  // Une seconde de marge : la minuterie part après minuit, jamais juste avant. Un jour de changement d'heure, le minuit qui
  // suit est à 23 ou 25 heures ; la minuterie, posée sur 24, le relit au pire une heure trop tôt (rien ne change, elle se
  // repose) ou une heure trop tard (le retour sur l'onglet et le focus restent).
  return Math.max(1000, 24 * 3600 * 1000 - ecoulees + 1000)
}

/** Le jour de Paris (AAAA-MM-JJ), relu au retour sur l'onglet, au retour du focus et au passage de minuit. */
export function useJourDeParis(): string {
  // L'état ne sert qu'à provoquer un rendu quand le jour change ; le jour rendu se lit à CHAQUE rendu, comme avant ce crochet —
  // une frappe passé minuit le relit aussi, sans attendre l'un des trois signaux.
  const [, setJour] = useState(aujourdHuiAParis)
  useEffect(() => {
    const relire = () => setJour((avant) => {
      const maintenant = aujourdHuiAParis()
      return maintenant === avant ? avant : maintenant
    })
    let minuterie: ReturnType<typeof setTimeout> | null = null
    const poser = () => {
      minuterie = setTimeout(() => { relire(); poser() }, millisecondesAvantMinuitAParis(new Date()))
    }
    const surVisibilite = () => {
      if (document.visibilityState !== 'visible') return
      relire()
      // Une minuterie d'un onglet en arrière-plan a pu être retardée ou suspendue : elle se repose sur le minuit qui vient.
      if (minuterie !== null) clearTimeout(minuterie)
      poser()
    }
    // Le jour a pu changer entre le premier rendu et l'effet.
    relire()
    poser()
    document.addEventListener('visibilitychange', surVisibilite)
    window.addEventListener('focus', relire)
    return () => {
      if (minuterie !== null) clearTimeout(minuterie)
      document.removeEventListener('visibilitychange', surVisibilite)
      window.removeEventListener('focus', relire)
    }
  }, [])
  return aujourdHuiAParis()
}

/**
 * Une date proposée au jour de Paris, qui SUIT le jour tant qu'on n'y a pas touché : `initiale` (la date d'un brouillon, d'une
 * ligne en base) la fixe d'emblée ; nulle, la date proposée est le jour, relu par `useJourDeParis`. Dès que la saisie la
 * change — vidée comprise —, elle ne bouge plus. Le troisième élément est la saisie seule (nulle tant qu'on n'y a pas touché) :
 * c'est elle, jamais la date rendue, qu'un écran donne à `useSaisieModifiee` — le jour qui passe ne « modifie » pas la saisie.
 */
export function useDateDuJourProposee(initiale?: string | null): [string, (date: string) => void, string | null] {
  const jour = useJourDeParis()
  const [saisie, setSaisie] = useState<string | null>(initiale ?? null)
  return [saisie ?? jour, setSaisie, saisie]
}
