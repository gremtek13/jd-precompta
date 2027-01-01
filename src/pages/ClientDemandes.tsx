import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { routeDuClientOuverte } from '../lib/modulesDuCabinet'
import { supabase } from '../lib/supabase'
import { aujourdHuiAParis, formatDate } from '../lib/format'
import { pourLEspace } from '../lib/espaceVentes'
import { LIBELLE_TEXTE_DE_LA_REPONSE, MOTS_DE_L_ETAT, refusDeLaReponse, type EtatDUneDemande } from '../lib/documentsEtDemandes'
import {
  attenduDit, auteurDitAuClient, demandesDites, depotsCitables, derniereRelanceDiteAuClient, fichierDeLaReponseDit,
  LIEN_DEPOSER_DANS_MES_PIECES, lienDeDepotOffert, PRESENTATION_DE_MES_DEMANDES,
  AUCUN_FICHIER_A_JOINDRE, FICHIERS_A_JOINDRE, LIBELLE_DU_FICHIER_A_JOINDRE,
} from '../lib/documentsEtDemandesVue'
import { lireMesDemandes, type MesDemandesLues } from '../lib/documentsEtDemandesLecture'
import { estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { echecDUnGesteDuClient } from '../lib/gesteDuClientCoupe'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'

// « MES DEMANDES » (espace client, ligne 51.5, étape B3a ; la base : B2). À TOUT accès du dossier, sans case (MEG2-Q9) :
// ce que son cabinet lui demande, l'état de chaque demande (déduit), les relances, les réponses déjà envoyées — et sa
// réponse : un texte, un fichier du dossier déposé depuis l'ouverture de la demande — une pièce qu'il a déposée lui-même
// (« Mes pièces »), ou un document du dossier, le sien, celui d'un autre accès ou du cabinet (DEMDOC-Q1 (A)) —, ou les deux
// (`repondre_a_la_demande`). Une réponse ne se modifie pas ; une autre peut suivre tant que la demande est
// ouverte.
//
// RIEN N'EST AFFIRMÉ NI OFFERT SUR UNE LECTURE ABSENTE OU PARTIELLE : demandes, réponses et relances lues en entier, sinon
// aucune demande ne s'affiche ; les fichiers à joindre lus en entier, sinon aucun n'est proposé (le texte reste). Le refus du module se
// dit avant le clic, réécrit pour le client ; ce que seule la base sait (le dépôt est-il bien le sien) se dit après. Un
// verrou `useRef`, relâché après la relecture.

const BADGE: Readonly<Record<EtatDUneDemande, string>> = {
  ouverte: 'badge-ok', repondue: 'badge-neutral', en_retard: 'badge-warning', close: 'badge-neutral',
}

interface Saisie { texte: string; depot: string }
const SAISIE_VIDE: Saisie = { texte: '', depot: '' }

export default function ClientDemandes() {
  const { dossierActifId, session } = useAuth()
  const dossierId = dossierActifId
  const moi = session?.user.id ?? null
  const [lecture, setLecture] = useState<MesDemandesLues | null>(null)
  const [saisies, setSaisies] = useState<Record<string, Saisie>>({})
  const [message, setMessage] = useState<{ demande: string; genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const envoiEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  // UNE RÉPONSE PERDUE (relecture adverse du 13/12/2026) : les saisies parties sans réponse, chacune avec sa demande (une liste : une
  // coupure sur une demande ne doit pas rendre le bouton d'une autre). Une réponse ne se retire pas : la même saisie, renvoyée,
  // l'écrirait deux fois. « Envoyer ma réponse » se retient tant que la saisie reste celle-là et que la relecture entière n'a pas
  // montré la réponse ; la changer rend le bouton.
  const [reponsesCoupees, setReponsesCoupees] = useState<readonly string[]>([])
  const derniereLecture = useRef(0)
  // « Mes pièces » existe-t-elle pour cet accès ? La règle qui monte sa route (App.tsx, `routeDuClientOuverte`) : un lien vers
  // une adresse absente renverrait à l'accueil.
  const { ouverts } = useModulesOuverts()
  const mesPiecesOuverte = routeDuClientOuverte('/mes-pieces', ouverts)

  useEffect(() => {
    if (!dossierId || !moi) return
    // La coque remonte l'écran à chaque changement de société (`<Outlet key>`) ; une réponse arrivée après coup ne s'écrit pas.
    let annule = false
    const numero = ++derniereLecture.current
    lireMesDemandes(dossierId, moi).then((l) => { if (!annule && numero === derniereLecture.current) setLecture(l) })
    return () => { annule = true }
  }, [dossierId, moi])

  async function relire(id: string, compte: string) {
    const numero = ++derniereLecture.current
    const l = await lireMesDemandes(id, compte)
    if (numero === derniereLecture.current) setLecture(l)
    return l
  }

  const cleDeLaSaisie = (demandeId: string, s: Saisie) => JSON.stringify([dossierId, demandeId, s.texte, s.depot])

  const lue = lecture !== null && lecture.dossierId === dossierId ? lecture : null
  const entiere = lue !== null && lue.demandes.complete && lue.reponses.complete && lue.relances.complete
  const depotsLus = lue !== null && lue.pieces.complete && lue.documentsDivers.complete
  const dites = entiere ? demandesDites(lue.demandes.lignes, lue.reponses.lignes, lue.relances.lignes, aujourdHuiAParis()) : []

  /** La réponse telle qu'elle partira : un texte vide n'est pas un texte ; le dépôt choisi, pièce ou document. */
  function reponseDe(s: Saisie) {
    const [genre, id] = s.depot === '' ? [null, null] : s.depot.split(':')
    return {
      texte: s.texte.trim() === '' ? null : s.texte,
      pieceId: genre === 'piece' ? id : null,
      documentId: genre === 'document' ? id : null,
    }
  }

  async function repondre(demandeId: string, s: Saisie) {
    if (envoiEnCours.current || !dossierId || !moi) return
    if (reponsesCoupees.includes(cleDeLaSaisie(demandeId, s))) return
    envoiEnCours.current = true
    setOccupe(true)
    setMessage(null)
    const r = reponseDe(s)
    // Les réponses d'avant, lues en entier : une réponse de moi qui s'y ajoute après une coupure est celle qui est partie.
    const avant = new Set(lue !== null && lue.reponses.complete ? lue.reponses.lignes.map((x) => x.id) : [])
    let coupee = false
    try {
      const { error } = await supabase.rpc('repondre_a_la_demande', {
        p_demande_id: demandeId, p_texte: r.texte, p_piece_id: r.pieceId, p_document_id: r.documentId,
      })
      if (error) {
        coupee = estUneCoupureDuReseau(error)
        setMessage({ demande: demandeId, genre: 'erreur', texte: echecDUnGesteDuClient(error, 'reponse', 'Ta réponse n’est pas partie', 'refus de la base.') })
      } else {
        setMessage({ demande: demandeId, genre: 'ok', texte: 'Ta réponse est envoyée à ton cabinet.' })
        setSaisies((tout) => ({ ...tout, [demandeId]: SAISIE_VIDE }))
      }
    } finally {
      const relue = await relire(dossierId, moi)
      if (coupee) {
        const arrivee = relue.reponses.complete && relue.reponses.lignes.some((x) =>
          !avant.has(x.id) && x.demande_id === demandeId && x.auteur === moi
          && (x.texte ?? '').trim() === (r.texte ?? '').trim() && x.piece_id === r.pieceId && x.document_id === r.documentId)
        if (arrivee) {
          // La réponse est bien partie : le geste est fait, la saisie se vide, rien à retenir.
          setMessage({ demande: demandeId, genre: 'ok', texte: 'Ta réponse est envoyée à ton cabinet.' })
          setSaisies((tout) => ({ ...tout, [demandeId]: SAISIE_VIDE }))
        } else {
          const cle = cleDeLaSaisie(demandeId, s)
          setReponsesCoupees((l) => (l.includes(cle) ? l : [...l, cle]))
        }
      }
      envoiEnCours.current = false
      setOccupe(false)
    }
  }

  return (
    <>
      <div className="topbar"><h1>Mes demandes</h1></div>
      <p className="muted" style={{ marginTop: 0 }}>{PRESENTATION_DE_MES_DEMANDES}</p>
      {lue === null ? (
        <p className="muted">Chargement…</p>
      ) : !entiere ? (
        <BandeauLecturePartielle quoi="Les demandes de ton cabinet" accord="lues" technique={false}
          motif={lue.demandes.motif ?? lue.reponses.motif ?? lue.relances.motif}
          consequence="Aucune ne s’affiche : l’une d’elles, ou une réponse, pourrait manquer. Recharge la page." />
      ) : dites.length === 0 ? (
        <p className="muted">Ton cabinet ne t’a fait aucune demande pour l’instant.</p>
      ) : (
        <>
          <BandeauLecturePartielle quoi={FICHIERS_A_JOINDRE} accord="lus" technique={false}
            motif={lue.pieces.motif ?? lue.documentsDivers.motif}
            consequence="Aucun ne se joint à une réponse d’ici ; ton texte, lui, peut partir. Recharge la page." />
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
            {dites.map(({ demande, etat, reponses, relances }) => {
              const close = demande.close_le !== null
              const s = saisies[demande.id] ?? SAISIE_VIDE
              const refus = refusDeLaReponse(reponseDe(s), close)
              const retenue = reponsesCoupees.includes(cleDeLaSaisie(demande.id, s))
              const citables = depotsLus && moi !== null
                ? depotsCitables(demande, lue.pieces.lignes, lue.documentsDivers.lignes, lue.reponses.lignes, moi) : []
              const derniere = relances.length > 0 ? relances[relances.length - 1] : null
              return (
                <li key={demande.id} className="card" aria-label={`Demande « ${demande.objet} »`}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <strong>{demande.objet}</strong>
                    <span className={`badge ${BADGE[etat]}`}>{MOTS_DE_L_ETAT[etat]}</span>
                  </div>
                  <p className="muted" style={{ margin: '4px 0' }}>
                    Le {formatDate(demande.ouverte_le)} · ton cabinet attend : {attenduDit(demande.attendu).toLowerCase()}
                    {demande.echeance !== null && ` · avant le ${formatDate(demande.echeance)}`}
                    {derniere !== null && ` · ${derniereRelanceDiteAuClient(derniere)}`}
                  </p>
                  {demande.detail !== null && <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{demande.detail}</p>}
                  {reponses.length > 0 && (
                    <ul style={{ margin: '6px 0', paddingLeft: 16 }}>
                      {reponses.map((r) => {
                        const joint = fichierDeLaReponseDit(r, null)
                        return (
                          <li key={r.id}>
                            {moi !== null ? auteurDitAuClient(r.auteur, moi) : 'Un accès de ton dossier'}, le {formatDate(r.ecrite_le)}
                            {r.texte !== null && <> : <span style={{ whiteSpace: 'pre-wrap' }}>{r.texte}</span></>}
                            {/* Sans texte, le fichier joint suit la date d'un tiret : « Toi, le 20/10/2026 Fichier joint » se lisait d'une traite. */}
                            {joint !== null && <>{r.texte === null ? ' — ' : ' '}<span className="muted">{joint}</span></>}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {close ? (
                    <p className="muted" style={{ margin: '4px 0' }}>Cette demande est close : ton cabinet n’attend plus de réponse.</p>
                  ) : (
                    <div style={{ marginTop: 6 }}>
                      <label className="field">
                        {LIBELLE_TEXTE_DE_LA_REPONSE}
                        <textarea rows={3} maxLength={4000} value={s.texte} disabled={occupe}
                          onChange={(e) => setSaisies((tout) => ({ ...tout, [demande.id]: { ...s, texte: e.target.value } }))} />
                      </label>
                      <div className="field-row aligne-bas" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                        <label className="field" style={{ flex: '1 1 240px' }}>
                          {LIBELLE_DU_FICHIER_A_JOINDRE}
                          <select value={s.depot} disabled={occupe || !depotsLus}
                            onChange={(e) => setSaisies((tout) => ({ ...tout, [demande.id]: { ...s, depot: e.target.value } }))}>
                            <option value="">{citables.length === 0 && depotsLus ? AUCUN_FICHIER_A_JOINDRE : 'Aucun'}</option>
                            {citables.map((c) => (
                              <option key={`${c.genre}:${c.id}`} value={`${c.genre}:${c.id}`}>
                                {c.nom_fichier} (déposé le {formatDate(c.created_at)})
                              </option>
                            ))}
                          </select>
                        </label>
                        <button type="button" className="btn btn-primary" disabled={occupe || refus !== null || retenue}
                          title={refus !== null ? pourLEspace('client', refus)
                            : retenue ? 'Ta réponse est peut-être déjà partie : regarde la demande avant de la renvoyer, ou change ta saisie.' : undefined}
                          onClick={() => { void repondre(demande.id, s) }}>
                          Envoyer ma réponse
                        </button>
                      </div>
                      {/* Le dépôt se fait dans « Mes pièces », jamais ici : le lien y mène, sur une demande qui attend un fichier. */}
                      {lienDeDepotOffert(demande, mesPiecesOuverte) && (
                        <p style={{ margin: '6px 0 0' }}>
                          <Link to="/mes-pieces" data-testid="lien-depot-mes-pieces" className="lien-au-doigt">{LIEN_DEPOSER_DANS_MES_PIECES}</Link>
                        </p>
                      )}
                      {(s.texte !== '' || s.depot !== '') && refus !== null && (
                        <p className="error-text">{pourLEspace('client', refus)}</p>
                      )}
                    </div>
                  )}
                  {message !== null && message.demande === demande.id && (message.genre === 'ok'
                    ? <p role="status">{message.texte}</p>
                    : <p className="error-text" role="alert">{message.texte}</p>)}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}
