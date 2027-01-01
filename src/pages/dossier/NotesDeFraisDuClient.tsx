import { useEffect, useRef, useState } from 'react'
import { typo } from '../../lib/typographie'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatDate, formatMoney } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS } from '../../lib/droitsAcces'
import {
  BAREME_DU_DERNIER_MILLESIME_PREVU, JUSTIFICATIF_AU_NOM_DE_PREVU, NOTES_DE_FRAIS_PREVUES, REFUS_LIBERE_LE_JUSTIFICATIF_PREVU,
} from '../../lib/notesDeFrais'
import {
  attentionDuJustificatifAuNomDe, confirmationDeLApprobation, confirmationDuRefus, confirmationDuRemboursement,
  detailDesKilometres, gestesDeLaNote, justificatifAuNomDeDitAuCabinet, LIBELLES_DES_NATURES, MOTS_DE_L_ETAT, notesAMontrer,
  passagesDeLaNote, personneDiteAuCabinet, signalDeLaNote, type NoteDeFrais,
} from '../../lib/notesDeFraisVue'
import { lireLesNotesDeFraisDuDossier, type NotesDeFraisDuDossierLues } from '../../lib/notesDeFraisLecture'
import {
  achatsDesAccesLus, phraseDesKilometres, pourQuiEstLaNote, rangementDuJustificatif, suiteDuRemboursement,
} from '../../lib/notesDeFraisEnComptabilite'
import type { ModeComptable } from '../../lib/types'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import DecisionDeLaNoteDeFrais, { type DecisionSaisie } from '../../components/DecisionDeLaNoteDeFrais'

// LES NOTES DE FRAIS DU CLIENT, CÔTÉ CABINET (espace client, ligne 51.5, étape B8 ; la base : B7). Montée par l'onglet
// Justificatifs sous `NOTES_DE_FRAIS_PREVUES` seulement : là où le cabinet valide les pièces que ces notes citent, et où vivent
// déjà les achats du client (la fiche d'une pièce d'achat, étape B5). Elle dit les notes que le client a SOUMISES et leur
// suite — un brouillon reste chez son auteur, il ne se compte qu'en nombre —, et offre, comme la base les ouvre au cabinet du
// dossier : approuver, refuser sous un motif dont le libellé dit que l'auteur le LIT, déclarer le remboursement. Chaque geste
// par sa fonction seule, à la version lue, sur une confirmation qui nomme la note, sous un verrou `useRef` relâché après la
// relecture. Rien ne s'écrit en comptabilité d'ici : l'écriture d'une note au 421 vient après. Une lecture partielle ou
// refusée le dit et n'offre aucun geste. Tous ses boutons sont `type="button"`.
//
// Lot L3 (conception 58, § 2.1 ; lib/notesDeFraisEnComptabilite.ts) : pour une note approuvée ou remboursée, la section dit
// quel type son justificatif doit porter — « Note de frais » pour celle de l'exploitant, qui compte à sa date face au compte de
// l'exploitant ; « Achat » pour celle d'un salarié, qui compte à son remboursement — et signale une pièce rangée autrement,
// sans rien changer : le cabinet décide en validant la pièce. `mode` : le modèle comptable que la page a lu, sans défaut (null :
// il ne s'est pas relu, et le type ne se dit pas).
//
// MANQ2-Q2 (A) (la préparée n° 41, en production depuis le 09/12/2026, 309), sous `JUSTIFICATIF_AU_NOM_DE_PREVU`, levé : la section dit ce que la note dit de son
// justificatif — au nom de l'entreprise, au nom du bénéficiaire, ou rien —, et, d'une note qui le dit au nom de l'entreprise, une
// attention : la même facture peut arriver par la plateforme de réception du client (FE-109 ; CGI, art. 289 bis). Rien ne se
// refuse ni ne s'écrit ; le cabinet ne saisit pas de note (B7).

const BADGE: Readonly<Record<NoteDeFrais['etat'], string>> = {
  brouillon: 'badge-neutral', soumise: 'badge-warning', approuvee: 'badge-ok', refusee: 'badge-danger', remboursee: 'badge-ok',
  retiree: 'badge-neutral',
}

export default function NotesDeFraisDuClient({ dossierId, mode }: { dossierId: string; mode: ModeComptable | null }) {
  const [lecture, setLecture] = useState<NotesDeFraisDuDossierLues | null>(null)
  const [decision, setDecision] = useState<{ noteId: string; genre: 'refus' | 'remboursement' } | null>(null)
  const [message, setMessage] = useState<{ noteId: string; genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const decisionEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const derniereLecture = useRef(0)

  useEffect(() => {
    if (!NOTES_DE_FRAIS_PREVUES) return
    let annule = false
    const numero = ++derniereLecture.current
    lireLesNotesDeFraisDuDossier(dossierId).then((l) => { if (!annule && numero === derniereLecture.current) setLecture(l) })
    return () => { annule = true }
  }, [dossierId])

  // Le jour de Paris, relu au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts) : la date proposée d'un
  // remboursement et son refus « à venir » le suivent, l'écran restant ouvert d'un jour à l'autre.
  const jourDeParis = useJourDeParis()

  if (!NOTES_DE_FRAIS_PREVUES) return null

  async function relire() {
    const numero = ++derniereLecture.current
    const l = await lireLesNotesDeFraisDuDossier(dossierId)
    if (numero === derniereLecture.current) setLecture(l)
  }

  async function agir(n: NoteDeFrais, nom: string, args: Record<string, unknown>, reussi: string, rate: string) {
    if (decisionEnCours.current) return
    decisionEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { error } = await supabase.rpc(nom, args)
      if (error) {
        setMessage({ noteId: n.id, genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la décision est peut-être enregistrée') ?? `${rate} : ${messageErreur(error, 'refus de la base.')}` })
      } else {
        setMessage({ noteId: n.id, genre: 'ok', texte: reussi })
        setDecision(null)
      }
    } finally {
      await relire()
      decisionEnCours.current = false
      setOccupe(false)
    }
  }

  function approuver(n: NoteDeFrais) {
    if (decisionEnCours.current || !window.confirm(confirmationDeLApprobation(n))) return
    void agir(n, 'approuver_note_de_frais', { p_note_id: n.id, p_version_lue: n.version }, 'La note est approuvée.', 'La note n’est pas approuvée')
  }

  function decider(n: NoteDeFrais, d: DecisionSaisie, suite: string | null) {
    if (decisionEnCours.current) return
    if (d.genre === 'refus') {
      if (!window.confirm(confirmationDuRefus(n, d.motif, REFUS_LIBERE_LE_JUSTIFICATIF_PREVU))) return
      void agir(n, 'refuser_note_de_frais', { p_note_id: n.id, p_version_lue: n.version, p_motif: d.motif },
        'La note est refusée ; son auteur lit le motif.', 'La note n’est pas refusée')
    } else {
      if (!window.confirm(confirmationDuRemboursement(n, d.date, d.moyen) + (suite === null ? '' : ` ${suite}`))) return
      void agir(n, 'rembourser_note_de_frais', { p_note_id: n.id, p_version_lue: n.version, p_date: d.date, p_moyen: d.moyen },
        'Le remboursement est déclaré.', 'Le remboursement n’est pas déclaré')
    }
  }

  const lue = lecture !== null && lecture.dossierId === dossierId ? lecture : null
  const lesNotes = lue !== null && lue.lesNotes.complete ? lue.lesNotes.lignes : null
  const justificatifs = lue !== null && lue.justificatifs.complete ? lue.justificatifs.lignes : null
  const achats = lue !== null ? achatsDesAccesLus(lue.acces) : null
  const aujourdhui = jourDeParis

  // Aucune note, ni soumise ni en brouillon, sur des lectures revenues ENTIÈRES : la carte se tait, au lieu d'occuper le haut
  // de l'onglet pour dire qu'il n'y a rien. Jamais avant le retour ni sur une lecture partielle, qui gardent leur phrase.
  if (lesNotes !== null && justificatifs !== null && lesNotes.length === 0) return null

  return (
    <section className="card" aria-label="Notes de frais du client" style={{ marginBottom: 14 }}>
      <h2 style={{ marginTop: 0 }}>Notes de frais du client</h2>
      {lue === null ? (
        <p className="muted">Chargement…</p>
      ) : lesNotes === null || justificatifs === null ? (
        <BandeauLecturePartielle quoi="Les notes de frais du client" accord="lues" motif={lue.lesNotes.motif ?? lue.justificatifs.motif}
          consequence="Aucune ne se dit ni ne se décide d’ici." />
      ) : (() => {
        const montrees = notesAMontrer(lesNotes).filter((n) => n.etat !== 'brouillon')
        const brouillons = lesNotes.filter((n) => n.etat === 'brouillon').length
        return (
          <>
            {brouillons > 0 && (
              <p className="muted" style={{ marginTop: 0 }}>
                {brouillons === 1 ? 'Un brouillon est en cours' : `${brouillons} brouillons sont en cours`} chez le client : il ne se dit
                qu’une fois soumis.
              </p>
            )}
            {montrees.length === 0 ? (
              <p className="muted">Le client n’a soumis aucune note de frais.</p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
                {montrees.map((n) => {
                  const gestes = gestesDeLaNote(n, { moi: '', cabinet: true, frais: false, achats: false })
                  const ouverte = decision !== null && decision.noteId === n.id ? decision : null
                  const justificatif = n.piece_id === null ? null : justificatifs.find((p) => p.id === n.piece_id) ?? null
                  const kilometres = detailDesKilometres(n)
                  const signal = signalDeLaNote(n, lesNotes, 'cabinet', BAREME_DU_DERNIER_MILLESIME_PREVU)
                  const rangement = rangementDuJustificatif(n, justificatif, achats, mode)
                  const suite = suiteDuRemboursement(n, pourQuiEstLaNote(n, achats), mode)
                  const horsDesComptes = phraseDesKilometres(n)
                  const auNomDe = JUSTIFICATIF_AU_NOM_DE_PREVU ? justificatifAuNomDeDitAuCabinet(n) : null
                  const attention = JUSTIFICATIF_AU_NOM_DE_PREVU ? attentionDuJustificatifAuNomDe(n) : null
                  return (
                    <li key={n.id} aria-label={`Note « ${LIBELLES_DES_NATURES[n.nature]} du ${formatDate(n.date_depense)} »`}
                      style={{ borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <strong>{LIBELLES_DES_NATURES[n.nature]}</strong>
                        <span className={`badge ${BADGE[n.etat]}`}>{MOTS_DE_L_ETAT[n.etat]}</span>
                        <span className="muted">{personneDiteAuCabinet(n)}</span>
                      </div>
                      <p className="muted" style={{ margin: '4px 0' }}>
                        du {formatDate(n.date_depense)} · « {n.motif} » · <span>{formatMoney(n.montant_ttc)}</span> TTC
                        {n.montant_tva > 0 && <> dont <span>{formatMoney(n.montant_tva)}</span> de TVA déclarée</>}
                      </p>
                      {kilometres !== null && <p style={{ margin: '4px 0' }}>{kilometres}</p>}
                      {horsDesComptes !== null && (
                        <p className="muted" role="note" aria-label="Ce que compte la note" style={{ margin: '4px 0' }}>{horsDesComptes}</p>
                      )}
                      {n.piece_id !== null && (
                        <p style={{ margin: '4px 0' }}>
                          Justificatif : {justificatif !== null
                            ? <><span className="nom-fichier">{justificatif.nom_fichier}</span>{justificatif.statut === 'a_valider' ? ' (à valider)' : ''}</>
                            : 'une pièce du dossier qui ne s’est pas relue'}
                        </p>
                      )}
                      {auNomDe !== null && <p className="muted" style={{ margin: '4px 0' }}>{auNomDe}</p>}
                      {attention !== null && (
                        <div role="note" aria-label="Une facture au nom de l’entreprise" style={{ margin: '4px 0' }}>
                          <span className="badge badge-warning">Peut arriver par la plateforme</span>
                          <p className="muted" style={{ margin: '2px 0' }}>{attention}</p>
                        </div>
                      )}
                      {passagesDeLaNote(n).length > 0 && <p className="muted" style={{ margin: '4px 0' }}>{typo(passagesDeLaNote(n).join(' · '))}</p>}
                      {signal !== null && <p className="muted" role="note" style={{ margin: '4px 0' }}>{signal}</p>}
                      {rangement !== null && (
                        <div role="note" aria-label="Le type de son justificatif" style={{ margin: '4px 0' }}>
                          {rangement.aRanger && <span className="badge badge-warning">Justificatif à ranger</span>}
                          {rangement.phrases.map((p) => <p key={p} className="muted" style={{ margin: '2px 0' }}>{p}</p>)}
                        </div>
                      )}
                      {ouverte !== null ? (
                        <DecisionDeLaNoteDeFrais note={n} genre={ouverte.genre} espace="cabinet" libelleDuMotif={LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS}
                          aujourdhui={aujourdhui} occupe={occupe} annuler={() => setDecision(null)} envoyer={(d) => decider(n, d, suite)} />
                      ) : (gestes.approuver || gestes.rembourser) && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                          {gestes.approuver && (
                            <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => approuver(n)}>Approuver</button>
                          )}
                          {gestes.refuser && (
                            <button type="button" className="btn btn-outline btn-sm" disabled={occupe}
                              onClick={() => setDecision({ noteId: n.id, genre: 'refus' })}>Refuser</button>
                          )}
                          {gestes.rembourser && (
                            <button type="button" className="btn btn-primary btn-sm" disabled={occupe}
                              onClick={() => setDecision({ noteId: n.id, genre: 'remboursement' })}>Déclarer remboursée</button>
                          )}
                        </div>
                      )}
                      {message !== null && message.noteId === n.id && (message.genre === 'ok'
                        ? <p role="status" style={{ margin: '4px 0' }}>{message.texte}</p>
                        : <p className="error-text" role="alert">{message.texte}</p>)}
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              Une note approuvée ou remboursée n’écrit rien en comptabilité : le remboursement est déclaré, et la pièce qui la
              justifie se valide comme les autres, au type que la note dit. Une note de kilomètres n’a pas de pièce : rien ne la
              compte d’elle-même.
            </p>
          </>
        )
      })()}
    </section>
  )
}
