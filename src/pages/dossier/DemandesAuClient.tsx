import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { extraireErreurFonction, MOTS_DES_REFUS_DES_FONCTIONS } from '../../lib/invokeErreur'
import { estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { issueDeLEnvoiInconnue } from '../../lib/envoisReserves'
import { aujourdHuiAParis, formatDate } from '../../lib/format'
import { ouvrirApercu } from '../../lib/apercu'
import {
  CE_QU_ATTEND_UNE_DEMANDE, DOCUMENTS_ET_DEMANDES_PREVUS, LIBELLE_DETAIL_DE_LA_DEMANDE, LIBELLE_OBJET_DE_LA_DEMANDE,
  MOTIFS_DE_CLOTURE, MOTS_DE_L_ETAT, RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE, refusDeLaCloture, refusDeLaDemande,
  type EtatDUneDemande,
} from '../../lib/documentsEtDemandes'
import {
  accesProposables, accesProposeDOffice, attenduDit, CHOISIS_L_ACCES, confirmationDeLaCloture,
  confirmationDeLaRelanceParEmail, demandesDites, fichierDeLaReponseDit, issueDeLaRelanceParEmail, motifDit,
  phrasesDesAccesNonProposes, relancesDitesAuCabinet, type DemandeDuCabinet,
} from '../../lib/documentsEtDemandesVue'
import { CASE_DOSSIER_PREVUE } from '../../lib/caseDossier'
import {
  lireLesAccesARelancer, lireLesDemandesDuCabinet, type AccesARelancerLus, type DemandesDuCabinetLues,
} from '../../lib/documentsEtDemandesLecture'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import ConfirmationArticle from './ConfirmationArticle'

// « DEMANDES AU CLIENT » (espace client, ligne 51.5, étape B3a ; la base : B2). Dans l'onglet des documents administratifs,
// sous `DOCUMENTS_ET_DEMANDES_PREVUS` : le cabinet ouvre une demande (un objet, une échéance, ce qu'il attend), la relance
// — à l'écran du client seulement : la relance par e-mail est l'étape B3b —, la clôt par un motif de la liste fermée
// (B2-Q1 ; une demande ne se modifie pas, elle se clôt « remplacée », B2-Q4), et lit les réponses et ce qu'elles joignent.
//
// L'ÉTAT D'UNE DEMANDE SE DÉDUIT, et seulement de listes lues en entier (demandes, réponses, relances) : sinon aucune n'est
// montrée et aucun geste n'est offert. Les refus se disent avant le clic, aux mots de la base. Un seul verrou `useRef` pour
// les quatre gestes, relâché après la relecture.
//
// LA RELANCE PAR E-MAIL (étape B3b), sous `RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE` avec `DOCUMENTS_ET_DEMANDES_PREVUS`
// (baissés : rien ne se lit ni ne s'offre de plus). Elle part de `send-email` (le modèle « relance_demande »), au cabinet
// seul, vers l'adresse d'UN accès choisi à chaque relance (B3B-Q1), proposé d'office s'il est seul, parmi les accès lus EN
// ENTIER : une lecture partielle ou refusée n'offre aucun bouton, et le dit ; un accès sans adresse lisible ne se propose
// pas, et se compte. La confirmation nomme l'adresse et ce qui part — l'objet et l'échéance, jamais le détail (B3B-Q2) —, et
// la signature du cabinet (B3B-Q3). L'adresse n'est jamais dans la requête : la fonction la relit sur l'accès. La case
// « Dossier » lue (`CASE_DOSSIER_PREVUE`), un accès qui ne la porte pas ne se propose pas, et se compte (B6C-Q3 (A)).

const BADGE: Readonly<Record<EtatDUneDemande, string>> = {
  ouverte: 'badge-ok', repondue: 'badge-neutral', en_retard: 'badge-warning', close: 'badge-neutral',
}

export default function DemandesAuClient({ dossierId }: { dossierId: string }) {
  const [lecture, setLecture] = useState<DemandesDuCabinetLues | null>(null)
  const [objet, setObjet] = useState('')
  const [detail, setDetail] = useState('')
  const [echeance, setEcheance] = useState('')
  const [attendu, setAttendu] = useState<string>('fichier')
  const [motifs, setMotifs] = useState<Record<string, string>>({})
  const [aClore, setAClore] = useState<{ demande: DemandeDuCabinet; motif: string } | null>(null)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const gesteEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const derniereLecture = useRef(0)
  // Lu au rendu, jamais au chargement du module : les tests jouent les deux états des drapeaux.
  const relanceParEmailOfferte = DOCUMENTS_ET_DEMANDES_PREVUS && RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE
  const [accesLus, setAccesLus] = useState<AccesARelancerLus | null>(null)
  const [aRelancer, setARelancer] = useState<{ demande: DemandeDuCabinet; accesId: string | null } | null>(null)
  // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : la saisie partie sans réponse, avec son dossier. La demande est
  // peut-être ouverte, et une seconde ne se retire plus (elle se clôt seulement) : « Ouvrir la demande » se retient tant que la
  // saisie reste celle-là ; la changer rend le bouton.
  const [ouvertureCoupee, setOuvertureCoupee] = useState<string | null>(null)

  async function relire() {
    const numero = ++derniereLecture.current
    const l = await lireLesDemandesDuCabinet(dossierId)
    if (numero === derniereLecture.current) setLecture(l)
  }

  useEffect(() => {
    let annule = false
    const numero = ++derniereLecture.current
    lireLesDemandesDuCabinet(dossierId).then((l) => {
      if (!annule && numero === derniereLecture.current) setLecture(l)
    })
    return () => { annule = true }
  }, [dossierId])

  // Les accès, une fois par dossier, sous les drapeaux seulement ; la réponse se garde AVEC le dossier lu.
  useEffect(() => {
    if (!relanceParEmailOfferte) return
    let annule = false
    lireLesAccesARelancer(dossierId).then((l) => { if (!annule) setAccesLus(l) })
    return () => { annule = true }
  }, [dossierId, relanceParEmailOfferte])

  const lue = lecture !== null && lecture.dossierId === dossierId ? lecture : null
  const entiere = lue !== null && lue.demandes.complete && lue.reponses.complete && lue.relances.complete
  const aujourdhui = aujourdHuiAParis()
  const saisie = { objet, detail: detail.trim() === '' ? null : detail, echeance: echeance === '' ? null : echeance, attendu }
  const cleDeLaSaisie = JSON.stringify([dossierId, saisie.objet, saisie.detail, saisie.echeance, saisie.attendu])
  const saisieCoupee = ouvertureCoupee === cleDeLaSaisie
  const refusDeLaSaisie = lue === null ? null
    : !entiere ? 'Les demandes du dossier ne sont pas lues en entier : rien ne s’ouvre, ne se relance ni ne se clôt.'
      : refusDeLaDemande(saisie, aujourdhui)
  const dites = entiere ? demandesDites(lue.demandes.lignes, lue.reponses.lignes, lue.relances.lignes, aujourdhui) : []
  const accesDuDossier = relanceParEmailOfferte && accesLus !== null && accesLus.dossierId === dossierId ? accesLus : null
  const proposables = accesDuDossier !== null && accesDuDossier.acces.complete ? accesProposables(accesDuDossier.acces.lignes, CASE_DOSSIER_PREVUE) : null
  const nomDuDepot = (genre: 'piece' | 'document', id: string | null) => {
    if (id === null || lue === null) return null
    const lus = genre === 'piece' ? lue.pieces : lue.documentsDivers
    return lus.complete ? lus.lignes.find((x) => x.id === id) ?? null : null
  }

  // Les trois gestes partagent un verrou : posé avant l'appel, relâché après la relecture. Chacun dit son refus.
  function commencer() {
    setOccupe(true)
    setMessage(null)
  }
  async function terminer() {
    await relire()
    setAClore(null)
    setARelancer(null)
    setOccupe(false)
  }
  // `peutEtre` : ce que la base a peut-être fait quand sa réponse se perd (connexion coupée) — « n’a pas été » le niait.
  const dire = (error: unknown, reussi: string, rate: string, peutEtre: string) => setMessage(error
    ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, peutEtre) ?? `${rate} : ${messageErreur(error, 'refus de la base.')}` }
    : { genre: 'ok', texte: reussi })

  async function ouvrirLaDemande() {
    if (gesteEnCours.current || saisieCoupee) return
    gesteEnCours.current = true
    commencer()
    try {
      const partie = cleDeLaSaisie
      const { error } = await supabase.rpc('ouvrir_demande', {
        p_dossier_id: dossierId, p_objet: saisie.objet, p_detail: saisie.detail, p_echeance: saisie.echeance, p_attendu: saisie.attendu,
      })
      dire(error, `La demande « ${saisie.objet} » est ouverte : les accès qui portent « Dossier » la lisent.`, 'La demande n’a pas été ouverte',
        `la demande « ${saisie.objet} » est peut-être ouverte`)
      if (!error) { setObjet(''); setDetail(''); setEcheance(''); setOuvertureCoupee(null) }
      else if (estUneCoupureDuReseau(error)) setOuvertureCoupee(partie)
    } finally {
      await terminer()
      gesteEnCours.current = false
    }
  }

  async function relancer(demande: DemandeDuCabinet) {
    if (gesteEnCours.current) return
    gesteEnCours.current = true
    commencer()
    try {
      const { error } = await supabase.rpc('relancer_demande', { p_demande_id: demande.id })
      dire(error, `La demande « ${demande.objet} » est relancée dans l’espace du client.`, 'La demande n’a pas été relancée',
        `la relance de la demande « ${demande.objet} » est peut-être enregistrée`)
    } finally {
      await terminer()
      gesteEnCours.current = false
    }
  }

  // La relance par e-mail : l'identifiant de la demande et celui de l'accès, rien d'autre — l'adresse se relit en base.
  async function relancerParEmail(demande: DemandeDuCabinet, acces: { user_id: string; email: string }) {
    if (gesteEnCours.current) return
    gesteEnCours.current = true
    commencer()
    try {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; relanceInscrite?: boolean; error?: string }>('send-email', {
        body: { dossierId, type: 'relance_demande', demandeId: demande.id, accesId: acces.user_id },
      })
      if (error || data?.error || data?.ok !== true) {
        const raison = data?.error ?? (error ? await extraireErreurFonction(error, 'Échec de l’envoi.') : 'réponse illisible de la fonction.')
        // Sans réponse (connexion coupée, délai passé, relais à la place de la fonction), ou quand send-email dit elle-même que
        // Resend n'a pas dit l'issue, l'e-mail est peut-être parti : « n’est pas partie » le niait (jourb-6#1). La règle est celle
        // des devis et d'`EnvoyerEmailModal`, écrite une fois.
        const incertaine = error ? await issueDeLEnvoiInconnue(error) : false
        setMessage({ genre: 'erreur', texte: `La relance par e-mail ${incertaine ? 'est peut-être partie' : 'n’est pas partie'} : ${raison}` })
      } else {
        setMessage(issueDeLaRelanceParEmail(demande.objet, acces.email, data.relanceInscrite))
      }
    } catch (erreur) {
      setMessage({ genre: 'erreur', texte: estUneCoupureDuReseau(erreur)
        ? `La relance par e-mail est peut-être partie : ${MOTS_DES_REFUS_DES_FONCTIONS.reseau}`
        : `La relance par e-mail n’a pas abouti : ${messageErreur(erreur, 'échec de l’envoi.')}` })
    } finally {
      await terminer()
      gesteEnCours.current = false
    }
  }

  async function clore(demande: DemandeDuCabinet, motif: string) {
    if (gesteEnCours.current) return
    gesteEnCours.current = true
    commencer()
    try {
      const { error } = await supabase.rpc('clore_demande', { p_demande_id: demande.id, p_motif: motif })
      dire(error, `La demande « ${demande.objet} » est close (${motifDit(motif)}).`, 'La demande n’a pas été close',
        `la demande « ${demande.objet} » est peut-être close`)
    } finally {
      await terminer()
      gesteEnCours.current = false
    }
  }

  // Une pièce comme un document du dossier vivent dans le seau des pièces (l'onglet Documents les ouvre de même).
  const ouvertureDuDepotEnCours = useRef(false)
  async function ouvrirLeDepot(chemin: string) {
    if (ouvertureDuDepotEnCours.current) return
    ouvertureDuDepotEnCours.current = true
    try {
      const resultat = await ouvrirApercu('pieces', chemin, 300, dossierId)
      if (!resultat.ok) setMessage({ genre: 'erreur', texte: resultat.message })
    } finally {
      ouvertureDuDepotEnCours.current = false
    }
  }

  const fenetre = aClore === null ? null : confirmationDeLaCloture(aClore.demande, aClore.motif)
  const accesARelancer = aRelancer === null || proposables === null ? null
    : proposables.proposables.find((a) => a.user_id === aRelancer.accesId) ?? null
  const fenetreDeRelance = aRelancer === null ? null : confirmationDeLaRelanceParEmail(aRelancer.demande, accesARelancer?.email ?? null)

  return (
    <section style={{ marginTop: 24 }} aria-labelledby="demandes-au-client-titre">
      <h3 id="demandes-au-client-titre" style={{ marginBottom: 4 }}>Demandes au client</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Les accès qui portent « Dossier » lisent les demandes, avec ou sans la case « Documents », et y répondent depuis leur espace :
        un texte, un fichier qu’ils ont déposé, ou les deux. Une demande ne se modifie pas : pour la changer, clôturez-la sous le
        motif « remplacée » et ouvrez-en une autre. {relanceParEmailOfferte
          ? 'La relance à l’écran se lit dans l’espace du client ; la relance par e-mail part en plus à l’adresse d’un accès que vous choisissez.'
          : 'La relance se lit dans l’espace du client, sans e-mail.'}
      </p>
      {lue === null ? (
        <p className="muted">Chargement…</p>
      ) : (
        <>
          <BandeauLecturePartielle quoi="Les demandes" accord="lues" motif={lue.demandes.motif}
            consequence="Aucune ne s’affiche, et rien ne s’ouvre ni ne se clôt : rechargez la page." />
          <BandeauLecturePartielle quoi="Les réponses" accord="lues" motif={lue.reponses.motif}
            consequence="L’état des demandes ne se déduit pas, et rien ne s’ouvre ni ne se clôt : rechargez la page." />
          <BandeauLecturePartielle quoi="Les relances" accord="lues" motif={lue.relances.motif}
            consequence="Aucune demande ne s’affiche : rechargez la page." />
          {accesDuDossier !== null && (
            <BandeauLecturePartielle quoi="Les accès du dossier" accord="lus" motif={accesDuDossier.acces.motif}
              consequence="Aucune relance par e-mail ne s’offre : rechargez la page." />
          )}
          {proposables !== null && phrasesDesAccesNonProposes(proposables).map((phrase) => <p key={phrase} className="muted">{phrase}</p>)}
          {lue.reponses.complete && (
            <>
              <BandeauLecturePartielle quoi="Les pièces jointes aux réponses" accord="lues" motif={lue.pieces.motif}
                consequence="Elles ne s’ouvrent pas d’ici : rechargez la page." />
              <BandeauLecturePartielle quoi="Les documents joints aux réponses" accord="lus" motif={lue.documentsDivers.motif}
                consequence="Ils ne s’ouvrent pas d’ici : rechargez la page." />
            </>
          )}
          <div className="field-row aligne-bas" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '2 1 240px' }}>
              {LIBELLE_OBJET_DE_LA_DEMANDE}
              <input type="text" value={objet} maxLength={200} disabled={occupe} onChange={(e) => setObjet(e.target.value)} />
            </label>
            <label className="field" style={{ flex: '1 1 160px' }}>
              Ce que vous attendez
              <select value={attendu} disabled={occupe} onChange={(e) => setAttendu(e.target.value)}>
                {Object.entries(CE_QU_ATTEND_UNE_DEMANDE).map(([valeur, mots]) => <option key={valeur} value={valeur}>{mots}</option>)}
              </select>
            </label>
            <label className="field" style={{ flex: '0 1 160px' }}>
              Échéance (facultative)
              <input type="date" value={echeance} min={aujourdhui} disabled={occupe} onChange={(e) => setEcheance(e.target.value)} />
            </label>
          </div>
          <label className="field" style={{ marginTop: 8 }}>
            {LIBELLE_DETAIL_DE_LA_DEMANDE}
            <textarea value={detail} maxLength={4000} rows={3} disabled={occupe} onChange={(e) => setDetail(e.target.value)} />
          </label>
          {objet !== '' && refusDeLaSaisie && <p className="error-text">{refusDeLaSaisie}</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '8px 0 12px' }}>
            <button type="button" className="btn btn-primary" disabled={occupe || refusDeLaSaisie !== null || saisieCoupee}
              title={refusDeLaSaisie ?? (saisieCoupee ? 'Cette demande est peut-être déjà ouverte : relisez la liste avant de la renvoyer.' : undefined)}
              onClick={() => { void ouvrirLaDemande() }}>
              Ouvrir la demande
            </button>
          </div>
          {message && (message.genre === 'ok'
            ? <p role="status">{message.texte}</p>
            : <p className="error-text" role="alert">{message.texte}</p>)}
          {entiere && (dites.length === 0 ? (
            <p className="muted">Aucune demande n’est ouverte à ce dossier.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
              {dites.map(({ demande, etat, reponses, relances }) => {
                const motif = motifs[demande.id] ?? 'satisfaite'
                const refusDeClore = refusDeLaCloture(motif, demande.close_le !== null)
                return (
                  <li key={demande.id} className="card" aria-label={`Demande « ${demande.objet} »`}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <strong>{demande.objet}</strong>
                      <span className={`badge ${BADGE[etat]}`}>{MOTS_DE_L_ETAT[etat]}</span>
                    </div>
                    <p className="muted" style={{ margin: '4px 0' }}>
                      Ouverte le {formatDate(demande.ouverte_le)} · {attenduDit(demande.attendu)}
                      {demande.echeance !== null && ` · échéance le ${formatDate(demande.echeance)}`}
                      {relances.length > 0 && ` · ${relancesDitesAuCabinet(relances)}`}
                      {demande.close_le !== null && ` · close le ${formatDate(demande.close_le)} (${motifDit(demande.motif_de_cloture)})`}
                    </p>
                    {demande.detail !== null && <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{demande.detail}</p>}
                    {reponses.length > 0 && (
                      <ul style={{ margin: '6px 0', paddingLeft: 16 }}>
                        {reponses.map((r) => {
                          const genre = r.fichier === 'document' ? 'document' : 'piece'
                          const depot = nomDuDepot(genre, genre === 'piece' ? r.piece_id : r.document_id)
                          const joint = fichierDeLaReponseDit(r, depot?.nom_fichier ?? null)
                          return (
                            <li key={r.id}>
                              Réponse du {formatDate(r.ecrite_le)}
                              {r.texte !== null && <> : <span style={{ whiteSpace: 'pre-wrap' }}>{r.texte}</span></>}
                              {/* Sans texte, le fichier joint suit la date d'un tiret : « Toi, le 20/10/2026 Fichier joint » se lisait d'une traite. */}
                              {joint !== null && <>{r.texte === null ? ' — ' : ' '}<span className="muted nom-fichier">{joint}</span></>}
                              {depot !== null && (
                                <> <button type="button" className="btn btn-outline btn-sm"
                                  onClick={() => { void ouvrirLeDepot(depot.storage_path) }}>Ouvrir</button></>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    {demande.close_le === null && (
                      <div className="field-row aligne-bas" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                        <button type="button" className="btn btn-outline btn-sm" disabled={occupe}
                          onClick={() => { void relancer(demande) }}>
                          Relancer à l’écran
                        </button>
                        {proposables !== null && proposables.proposables.length > 0 && (
                          <button type="button" className="btn btn-outline btn-sm" disabled={occupe}
                            onClick={() => setARelancer({ demande, accesId: accesProposeDOffice(proposables.proposables) })}>
                            Relancer par e-mail
                          </button>
                        )}
                        <label className="field">
                          Motif de clôture
                          <select value={motif} disabled={occupe}
                            onChange={(e) => setMotifs((m) => ({ ...m, [demande.id]: e.target.value }))}>
                            {Object.entries(MOTIFS_DE_CLOTURE).map(([valeur, mots]) => <option key={valeur} value={valeur}>{mots}</option>)}
                          </select>
                        </label>
                        <button type="button" className="btn btn-outline btn-sm" disabled={occupe || refusDeClore !== null}
                          title={refusDeClore ?? undefined} onClick={() => setAClore({ demande, motif })}>
                          Clore
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          ))}
        </>
      )}
      {aClore && fenetre && (
        <ConfirmationArticle
          titre={fenetre.titre} boutonLabel={fenetre.bouton} occupe={occupe} refus={null} erreur={null}
          onConfirmer={() => { void clore(aClore.demande, aClore.motif) }}
          onAnnuler={() => setAClore(null)}
        >
          {fenetre.paragraphes.map((p) => <p key={p}>{p}</p>)}
        </ConfirmationArticle>
      )}
      {aRelancer && fenetreDeRelance && proposables !== null && (
        <ConfirmationArticle
          titre={fenetreDeRelance.titre} boutonLabel={fenetreDeRelance.bouton} occupe={occupe}
          refus={accesARelancer === null ? CHOISIS_L_ACCES : null} erreur={null}
          onConfirmer={() => { if (accesARelancer !== null) void relancerParEmail(aRelancer.demande, accesARelancer) }}
          onAnnuler={() => setARelancer(null)}
        >
          {proposables.proposables.length > 1 && (
            <label className="field" style={{ marginBottom: 8 }}>
              Accès à relancer
              <select value={aRelancer.accesId ?? ''} disabled={occupe}
                onChange={(e) => setARelancer({ ...aRelancer, accesId: e.target.value === '' ? null : e.target.value })}>
                <option value="">— choisissez un accès —</option>
                {proposables.proposables.map((a) => <option key={a.user_id} value={a.user_id}>{a.email}</option>)}
              </select>
            </label>
          )}
          {/* Sans accès choisi, le refus de la fenêtre dit déjà « Choisissez l'accès… », en rouge sous le texte : la même phrase
              en tête de la confirmation la disait deux fois (banc, 04/12/2026). */}
          {fenetreDeRelance.paragraphes
            .filter((p) => accesARelancer !== null || p !== CHOISIS_L_ACCES)
            .map((p) => <p key={p}>{p}</p>)}
        </ConfirmationArticle>
      )}
    </section>
  )
}
