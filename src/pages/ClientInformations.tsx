import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import type { InformationsDossier, VehiculeType } from '../lib/types'
import { messageErreur } from '../lib/messageErreur'
import { estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { chargerInformationsDossier, enregistrerInformationsDossier } from '../lib/informationsDossier'
import { useDerniereLecture } from '../lib/derniereLecture'

// LES REFUS D'UN ENREGISTREMENT, DITS AU CLIENT (relecture adverse du 12/12/2026). Le module, partagé avec l'onglet du cabinet,
// rend le message de la base tel quel — en anglais, au nom d'une table — et, pour une ligne changée depuis la lecture, la phrase
// du cabinet, qui vouvoie. Au client : une phrase française tutoyée, le message de la base en infobulle seulement (PRAT-Q1).
const INFORMATIONS_NON_ENREGISTREES = 'Tes informations n’ont pas pu être enregistrées : recharge la page et réessaie, '
  + 'ou dis-le à ton cabinet si ça recommence.'
// Une connexion coupée ne se dit pas « n'ont pas pu être enregistrées » : la base a pu écrire sans que la réponse revienne
// (la relecture adverse du 12/12/2026, `echecDuGeste`, ici tutoyé).
export const INFORMATIONS_PEUT_ETRE_ENREGISTREES = 'La connexion à internet s’est coupée avant la réponse : tes informations sont '
  + 'peut-être enregistrées. Recharge la page une fois le réseau revenu pour le vérifier, avant de les ressaisir.'
const INFORMATIONS_CHANGEES_DEPUIS_AU_CLIENT = 'Tes informations ont changé depuis leur lecture, ou la base a refusé de les '
  + 'écrire : rien n’est enregistré. Elles sont relues ; reprends ta modification sur elles.'

// Version client du même formulaire que InformationsTab (cabinet) — mêmes champs, même table
// (informations_dossier, upsert sur dossier_id), juste un texte adapté à quelqu'un qui n'est pas
// comptable. Le client peut renseigner directement plutôt que de passer par un aller-retour avec le
// cabinet ; ce dernier garde la main dessus depuis son propre onglet Informations si besoin d'ajuster.
export default function ClientInformations() {
  const { dossierActifId } = useAuth()
  const dossierId = dossierActifId
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  // La phrase dite au client, et le message de la base, en infobulle seulement.
  const [error, setError] = useState<{ phrase: string; technique: string | null } | null>(null)
  const [saved, setSaved] = useState(false)

  const [vehiculeType, setVehiculeType] = useState<VehiculeType>('aucun')
  const [vehiculeLibelle, setVehiculeLibelle] = useState('')
  const [joursTravailles, setJoursTravailles] = useState('')
  const [ticketsRestaurant, setTicketsRestaurant] = useState(false)
  const [chequesVacances, setChequesVacances] = useState(false)
  const [notes, setNotes] = useState('')
  // Jumeau du cabinet : « on n'a pas pu lire » et « il n'y a rien à lire » donnent le même formulaire
  // vide, et l'enregistrement porte TOUS les champs (voir lib/informationsDossier.ts).
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  // La ligne lue, que l'enregistrement retient (VERS-Q1, lib/informationsDossier.ts) ; nulle, il insère.
  const [informationsLues, setInformationsLues] = useState<InformationsDossier | null>(null)
  const enregistrementEnCours = useRef(false)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // `garderLaSaisie` : après une réponse perdue, la ligne lue (sa version) se relit, mais le formulaire reste tel que tu l'as tapé —
  // sinon le réessai, parti de la version d'avant ta propre écriture, se disait « changées depuis leur lecture » et ta saisie
  // d'entre-temps disparaissait (accueil-ventes-client#1, relecture adverse du 01/01/2027 ; la règle d'InformationsTab).
  async function load(garderLaSaisie = false) {
    const courante = commencerLecture()
    if (!dossierId) return
    if (!garderLaSaisie) setLoading(true)
    const { informations, erreur } = await chargerInformationsDossier(dossierId)
    if (!courante()) return
    // Après une réponse perdue, une relecture refusée (le réseau toujours coupé) ne démonte pas le formulaire : la saisie et la phrase
    // « peut-être enregistrées » restent, avec la ligne lue d'avant ; un réessai qui se heurte à sa propre écriture se dit « changées
    // depuis », puis relit (jourb-15#1, seconde relecture du 01/01/2027).
    if (garderLaSaisie && erreur) return
    setErreurChargement(erreur)
    setInformationsLues(informations)
    if (informations && !garderLaSaisie) {
      setVehiculeType(informations.vehicule_type)
      setVehiculeLibelle(informations.vehicule_libelle ?? '')
      setJoursTravailles(informations.jours_travailles_an != null ? String(informations.jours_travailles_an) : '')
      setTicketsRestaurant(informations.tickets_restaurant)
      setChequesVacances(informations.cheques_vacances)
      setNotes(informations.notes ?? '')
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [dossierId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!dossierId) return
    // Enregistrer ce qu'on n'a pas su lire, c'est l'effacer. Seconde ceinture : le bouton est grisé.
    if (erreurChargement) return
    // Le verrou d'exécution : sans ligne lue, l'enregistrement INSÈRE (VERS-Q1), et deux envois du même rendu se heurteraient.
    if (enregistrementEnCours.current) return
    enregistrementEnCours.current = true
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const erreur = await enregistrerInformationsDossier(dossierId, {
        vehiculeType, vehiculeLibelle, joursTravailles, ticketsRestaurant, chequesVacances, notes,
      }, informationsLues)
      if (erreur) {
        // Le message du module, composé par `messageErreur` (la coupure déjà traduite), en infobulle seulement.
        const technique = erreur.message
        setError(erreur.changee
          ? { phrase: INFORMATIONS_CHANGEES_DEPUIS_AU_CLIENT, technique: null }
          : { phrase: estUneCoupureDuReseau(technique) ? INFORMATIONS_PEUT_ETRE_ENREGISTREES : INFORMATIONS_NON_ENREGISTREES, technique })
        // Changées depuis la lecture : la ligne se relit, pour que le prochain enregistrement parte de ce que la base porte. Coupée :
        // elle se relit aussi, la saisie gardée, avant que le verrou ne tombe.
        if (erreur.changee) await load()
        else if (erreur.coupee) await load(true)
        return
      }
      setSaved(true)
      load()
    } catch (err) {
      setError({ phrase: estUneCoupureDuReseau(err) ? INFORMATIONS_PEUT_ETRE_ENREGISTREES : INFORMATIONS_NON_ENREGISTREES, technique: messageErreur(err) })
      if (estUneCoupureDuReseau(err)) await load(true)
    } finally {
      enregistrementEnCours.current = false
      setSaving(false)
    }
  }

  if (!dossierId) {
    return <p className="muted">Aucun dossier ne t’est encore rattaché — contacte ton cabinet comptable.</p>
  }

  return (
    <>
      <div className="topbar"><h1>Mes informations</h1></div>

      {loading ? (
        <p className="muted">Chargement…</p>
      ) : erreurChargement ? (
        // UNE LECTURE RATÉE N'OFFRE AUCUN FORMULAIRE (CLAUDE.md, « Lecture → formulaire → écriture de tous les champs ») : le
        // formulaire vide s'affichait au-dessus de la phrase, « Aucun » véhicule et rien de coché, comme si le praticien n'avait jamais
        // répondu (banc, 360 px, 18/12/2026). Le motif de la base dans l'infobulle, pas en tête de la phrase (relecture adverse du
        // 02/12/2026) : il s'y lisait tel quel, « permission denied for table informations_dossier », en anglais et au nom d'une table.
        <div className="card" style={{ maxWidth: 640 }}>
          <p className="error-text" role="alert" title={erreurChargement} style={{ margin: 0 }}>
            Tes réponses n’ont pas pu être chargées : le formulaire ne s’affiche pas, pour que rien de ce que tu avais mis ne
            s’efface. Recharge la page.
          </p>
        </div>
      ) : (
        <div className="card" style={{ maxWidth: 640 }}>
          <p className="muted" style={{ marginTop: -4 }}>
            À renseigner une fois, tu pourras revenir modifier plus tard si ça change — ça aide ton cabinet
            à savoir quels justificatifs te demander.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="vehiculeType">Véhicule</label>
                <select id="vehiculeType" value={vehiculeType} onChange={(e) => setVehiculeType(e.target.value as VehiculeType)}>
                  <option value="aucun">Aucun</option>
                  <option value="personnel_ik">Personnel — indemnités kilométriques (IK)</option>
                  <option value="societe">Véhicule de société</option>
                </select>
              </div>
              {vehiculeType !== 'aucun' && (
                <div className="field">
                  <label htmlFor="vehiculeLibelle">Véhicule (modèle)</label>
                  <input id="vehiculeLibelle" value={vehiculeLibelle} onChange={(e) => setVehiculeLibelle(e.target.value)} placeholder="ex. Peugeot 308" />
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="jours">Jours travaillés dans l’année</label>
              <input id="jours" type="number" inputMode="numeric" min={0} max={366} value={joursTravailles} onChange={(e) => setJoursTravailles(e.target.value)} style={{ maxWidth: 140 }} />
            </div>

            <div className="field">
              <label>
                <input type="checkbox" checked={ticketsRestaurant} onChange={(e) => setTicketsRestaurant(e.target.checked)} style={{ marginRight: 6 }} />
                J’ai des titres-restaurant
              </label>
            </div>
            <div className="field">
              <label>
                <input type="checkbox" checked={chequesVacances} onChange={(e) => setChequesVacances(e.target.checked)} style={{ marginRight: 6 }} />
                J’ai des chèques-vacances
              </label>
            </div>

            <div className="field">
              <label htmlFor="notes">Autres informations utiles (mutuelle, local professionnel…)</label>
              <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {error && <p className="error-text" title={error.technique ?? undefined}>{error.phrase}</p>}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
              {saved && <span className="muted">Enregistré ✓</span>}
            </div>
          </form>
        </div>
      )}
    </>
  )
}
