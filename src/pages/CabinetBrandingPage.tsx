import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { CONTRASTE_MINIMAL_DU_TEXTE, contrasteDuBlancSur, eclaircir, normaliserCouleurHex } from '../lib/colors'
import { signalerMajBranding } from '../lib/branding'
import { NOM_DU_PRODUIT } from '../lib/identiteDuProduit'
import type { Cabinet } from '../lib/types'
import { messageErreur } from '../lib/messageErreur'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../lib/coupureDuReseau'
import { motifDeLaLecture } from '../lib/motifAuClient'
import { retirerFichiers } from '../lib/stockage'
import { POLICES_CABINET } from '../lib/polices'
import { extensionDuLogo, poids, preparerLogo, refusDUnLogo, TAILLE_MAX } from '../lib/bornesStockage'
import { MODELE_DU_CABINET_PREVU } from '../lib/modeleDuCabinet'
import ModeleDuCabinetCarte from './ModeleDuCabinetCarte'
import ModulesDeVotreCabinet from '../components/ModulesDeVotreCabinet'
import { OPTIONS_DES_CABINETS_PREVUES } from '../lib/modulesDuCabinet'
import { useDerniereLecture } from '../lib/derniereLecture'

// Polices proposées, pas de champ libre : chacune est servie par l'application elle-même
// (lib/polices.ts), donc un nom hors de la liste ne se chargerait pas. La police par défaut est
// Manrope (index.css) — cette ligne annonçait « Inter », repli de la pile depuis le changement.
const POLICES_PROPOSEES = [
  { valeur: '', label: 'Manrope (par défaut)' },
  ...POLICES_CABINET.map((p) => ({ valeur: p.nom, label: p.libelle })),
]

const COULEUR_DEFAUT = '#2f7a6f' // --color-primary par défaut (thème clair), point de départ neutre

// Charte graphique du cabinet — réservée aux chefs de cabinet (voir Layout, lien affiché seulement si
// estChef) : couleur d'accent, police et logo remplacent les valeurs par défaut JD Precompta pour tout
// le monde connecté sous ce cabinet, comptables comme clients (voir lib/branding.ts, appliqué dans
// Layout). couleur_primaire_claire n'est jamais saisie ici : dérivée automatiquement à l'enregistrement
// (voir lib/colors.ts) — demander deux couleurs cohérentes à régler à la main n'aurait pas de sens.
export default function CabinetBrandingPage() {
  const { monCabinetId } = useAuth()
  const [cabinet, setCabinet] = useState<Cabinet | null>(null)
  const [loading, setLoading] = useState(true)
  const [couleur, setCouleur] = useState(COULEUR_DEFAUT)
  const [police, setPolice] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  // Le logo choisi dont la réponse des bornes est attendue : celle d'un logo déjà remplacé par un autre choix ne décide
  // plus rien (ligne 22.6).
  const choixDuLogo = useRef<File | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Verrou d'exécution de l'enregistrement, en `useRef` : `setSaving(true)` ne prend effet qu'au rendu suivant, donc deux
  // soumissions du même rendu envoyaient deux logos au seau — le cabinet n'en désignait qu'un, l'autre restait orphelin —,
  // ou butaient l'une sur l'autre et disaient l'échec d'un enregistrement réussi. Relâché après la relecture de la charte,
  // que l'enregistrement attend déjà.
  const enregistrementEnCours = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [succes, setSucces] = useState(false)
  // Troisième copie du motif d'informationsDossier.ts, et celle qui perd le plus : sans cette
  // lecture, `logoStoragePath` repart de `cabinet?.logo_storage_path ?? null`, donc l'enregistrement
  // EFFACE le chemin du logo — le fichier reste dans le seau, plus rien ne le désigne — et la
  // couleur comme la police retombent sur leurs valeurs par défaut. Tant que ce drapeau est levé,
  // on ne sait pas ce que le cabinet porte, donc on n'enregistre pas par-dessus.
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function charger() {
    const courante = commencerLecture()
    if (!monCabinetId) return
    setLoading(true)
    // Les colonnes de `Cabinet`, nommées : jamais `*`, qui demanderait aussi les plafonds de l'assistant, fermés aux rôles de
    // l'API par la migration `plafonds_hors_du_client` (OPT1-Q3 ; lecturesDesCabinets.test.ts).
    const { data, error: chargeError } = await supabase.from('cabinets')
      .select('id, nom, couleur_primaire, couleur_primaire_claire, police_google_font, logo_storage_path, created_at')
      .eq('id', monCabinetId).maybeSingle()
    if (!courante()) return
    // La phrase d'abord, le message de la base entre parenthèses (PRAT3-Q1) : il ne la remplace plus.
    setErreurChargement(chargeError ? `${motifDeLaLecture("La charte du cabinet n'a pas pu être lue", chargeError)}.` : null)
    if (data) {
      setCabinet(data)
      setCouleur(data.couleur_primaire ?? COULEUR_DEFAUT)
      setPolice(data.police_google_font ?? '')
    }
    setLoading(false)
  }

  useEffect(() => { charger() }, [monCabinetId])

  // Aperçu local du logo choisi avant tout enregistrement, ou aperçu du logo déjà en place sinon —
  // même logique que FichePiece pour la pièce jointe.
  useEffect(() => {
    if (logoFile) {
      const url = URL.createObjectURL(logoFile)
      setLogoPreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    if (cabinet?.logo_storage_path) {
      setLogoPreviewUrl(supabase.storage.from('cabinet-logos').getPublicUrl(cabinet.logo_storage_path).data.publicUrl)
    } else {
      setLogoPreviewUrl(null)
    }
  }, [logoFile, cabinet?.logo_storage_path])

  // LE SEAU DES LOGOS EST PUBLIC (ligne 22.6) : il sert chaque fichier sous le type qu'on lui a dit, à quiconque a
  // l'adresse. Un SVG, qui peut porter du script, n'y entre plus — ni par ce champ, ni par son contrôle : un logo est un
  // PNG, un JPEG ou un WebP reconnu à ses premiers octets (pas à son nom), de 500 Kio au plus (lib/bornesStockage.ts). Le
  // fichier est retenu tout de suite pour l'aperçu, et retiré dès la réponse s'il dépasse les bornes ; une lecture ratée
  // se journalise, l'enregistrement le rejuge.
  async function choisirLogo(e: ChangeEvent<HTMLInputElement>) {
    const champ = e.target
    const choisi = champ.files?.[0] ?? null
    choixDuLogo.current = choisi
    setLogoFile(choisi)
    setError(null)
    if (!choisi) return
    let refus
    try {
      refus = await refusDUnLogo(choisi)
    } catch (err) {
      console.warn('[CabinetBranding] le logo choisi n’a pas pu être lu ; l’enregistrement le rejugera :', messageErreur(err, 'illisible'))
      return
    }
    if (!refus || choixDuLogo.current !== choisi) return
    choixDuLogo.current = null
    setLogoFile(null)
    champ.value = ''
    setError(`Ce logo n’est pas pris : ${refus.message}.`)
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    if (!monCabinetId) return
    // Seconde ceinture : le bouton est déjà grisé (voir `erreurChargement`).
    if (erreurChargement) return
    // La forme normalisée s'écrit, jamais la saisie brute : « 2f7a6f » passerait la validation mais n'est pas une couleur CSS (nl-6#1).
    const couleurEcrite = normaliserCouleurHex(couleur)
    if (couleurEcrite === null) {
      setError('Couleur invalide — choisissez-en une avec le sélecteur ci-dessus.')
      return
    }
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (enregistrementEnCours.current) return
    enregistrementEnCours.current = true
    setSaving(true)
    setError(null)
    setSucces(false)
    // LA LIGNE D'ABORD, L'ANCIEN LOGO ENSUITE (relecture adverse du 12/12/2026) : l'ancien fichier se retirait avant l'écriture de
    // la ligne, et une écriture refusée laissait le cabinet désigner un fichier retiré — un logo cassé sur les écrans du cabinet
    // et de ses clients. Désormais l'ancien ne part qu'une fois la ligne relue ; refusée, c'est le NOUVEAU qui se retire.
    // Le nouveau logo ne se retire que sur un refus RENDU par la base (DEPOT-CABINET-Q1) : une réponse perdue en route a pu
    // laisser la ligne écrite, qui le désigne alors.
    let nouveauLogo: string | null = null
    let refusRendu = false
    try {
      const ancienLogo = cabinet?.logo_storage_path ?? null
      let logoStoragePath = ancienLogo
      if (logoFile) {
        // Rejugé avant l'envoi : le corps part RÉÉTIQUETÉ du type que sa signature prouve, et l'extension du chemin est
        // celle de ce type — jamais celle du nom du fichier.
        const pret = await preparerLogo(logoFile)
        if ('refus' in pret) throw new Error(`Ce logo n’est pas pris : ${pret.refus.message}.`)
        const chemin = `${monCabinetId}/logo-${Date.now()}.${extensionDuLogo(pret.type)}`
        const { error: uploadError } = await supabase.storage.from('cabinet-logos').upload(chemin, pret.corps)
        if (uploadError) {
          // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot, lib/importFichiers.ts) : le logo a pu
          // arriver sans que sa réponse revienne, et la charte n'a pas été tentée — « la charte est peut-être enregistrée » le
          // laissait croire. Rien ne le retire (une issue inconnue), et l'erreur le dit.
          if (estUneCoupureDuReseau(uploadError)) {
            console.error(`[CabinetBranding] l'envoi de ${chemin} est resté sans réponse : le logo a peut-être été reçu, sans charte qui le désigne`)
            throw new Error(`${CONNEXION_COUPEE_EN_TETE}. La charte n’est pas enregistrée ; faute de réponse, on ne sait pas si le logo `
              + 'envoyé est arrivé : s’il l’est, il reste dans l’espace du cabinet, sans charte qui le désigne.')
          }
          throw uploadError
        }
        nouveauLogo = chemin
        logoStoragePath = chemin
      }

      const { data: ecrite, error: updateError } = await supabase
        .from('cabinets')
        .update({
          couleur_primaire: couleurEcrite,
          couleur_primaire_claire: eclaircir(couleurEcrite, 0.88),
          police_google_font: police || null,
          logo_storage_path: logoStoragePath,
        })
        .eq('id', monCabinetId)
        .select('id').maybeSingle()
      if (updateError) {
        refusRendu = !estUneCoupureDuReseau(updateError)
        throw updateError
      }
      // Zéro ligne sans erreur : la base a écarté l'écriture (la policy, un cabinet changé) ; ce n'est pas un succès.
      refusRendu = !ecrite
      if (!ecrite) throw new Error('La charte n’a pas été enregistrée : la base n’a rendu aucune ligne. Rechargez la page avant de recommencer.')
      nouveauLogo = null

      // L'ancien logo n'est pas gardé — un seul logo actif à la fois. Best-effort, une fois la ligne écrite : un échec de
      // retrait laisse un fichier que rien ne désigne, jamais un cabinet qui désigne un fichier retiré.
      if (logoFile && ancienLogo) {
        await retirerFichiers('cabinet-logos', [ancienLogo], 'CabinetBranding', monCabinetId)
      }

      setLogoFile(null)
      setSucces(true)
      await charger()
      signalerMajBranding() // sans ça, la sidebar (déjà montée) ne voyait le changement qu'au rechargement de la page
    } catch (err) {
      // Le nouveau logo envoyé que la ligne ne désigne pas se retire (best-effort, journalisé par retirerFichiers).
      if (nouveauLogo && refusRendu) await retirerFichiers('cabinet-logos', [nouveauLogo], 'CabinetBranding', monCabinetId)
      setError(gesteDuCabinetCoupe(err, 'la charte est peut-être enregistrée', 'la charte') ?? messageErreur(err))
    } finally {
      enregistrementEnCours.current = false
      setSaving(false)
    }
  }

  async function retirerLogo() {
    if (!monCabinetId || !cabinet?.logo_storage_path) return
    if (!window.confirm('Retirer le logo du cabinet ?')) return
    setSaving(true)
    setError(null)
    try {
      // La ligne d'abord, relue, le fichier ensuite (relecture adverse du 12/12/2026) : retiré d'abord, une écriture refusée
      // laissait le cabinet désigner un fichier qui n'existe plus.
      const ancienLogo = cabinet.logo_storage_path
      const { data: ecrite, error: updateError } = await supabase.from('cabinets').update({ logo_storage_path: null })
        .eq('id', monCabinetId).select('id').maybeSingle()
      if (updateError) throw updateError
      if (!ecrite) throw new Error('Le logo n’a pas été retiré : la base n’a rendu aucune ligne. Rechargez la page avant de recommencer.')
      await retirerFichiers('cabinet-logos', [ancienLogo], 'CabinetBranding', monCabinetId)
      setLogoFile(null)
      await charger()
      signalerMajBranding()
    } catch (err) {
      setError(messageErreur(err))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="muted">Chargement…</p>

  return (
    <>
      <div className="topbar">
        <h1>Apparence du cabinet</h1>
      </div>
      {/* Les modules de votre cabinet (NEUF-Q2 (A), 02/12/2026), en lecture seule, sous le drapeau des options : ce que la coque a
          lu pour le cabinet du compte, sans lecture de plus ; seul le super-administrateur les ouvre (pages/OptionsDesCabinets.tsx).
          En TÊTE de la page (NEUF3-Q5 (A), 02/12/2026) : le premier jour d'un cabinet neuf, ce qui lui est ouvert se lit avant
          sa charte. 32 px : le paragraphe de la charte, qui suit, remonte de 12 px vers le titre. */}
      {OPTIONS_DES_CABINETS_PREVUES && <div style={{ marginBottom: 32 }}><ModulesDeVotreCabinet /></div>}
      <p className="muted" style={{ marginTop: -12, marginBottom: 20 }}>
        Couleur, police et logo remplacent les valeurs par défaut de {NOM_DU_PRODUIT} pour tout le monde
        connecté sous ce cabinet — les comptables de l'équipe comme les clients.
      </p>

      <div className="card" style={{ maxWidth: 480 }}>
        <form onSubmit={enregistrer}>
          <div className="field">
            <label htmlFor="couleur">Couleur d'accent</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                id="couleur"
                type="color"
                value={normaliserCouleurHex(couleur) ?? COULEUR_DEFAUT}
                onChange={(e) => setCouleur(e.target.value)}
                style={{ width: 44, height: 36, padding: 2, cursor: 'pointer' }}
              />
              <input
                type="text"
                value={couleur}
                onChange={(e) => setCouleur(e.target.value)}
                placeholder="#2f7a6f"
                style={{ width: 110 }}
              />
              <button type="button" className="btn btn-sm" style={{ background: normaliserCouleurHex(couleur) ?? undefined, color: '#fff', border: 'none' }} disabled>
                Aperçu
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="police">Police</label>
            <select id="police" value={police} onChange={(e) => setPolice(e.target.value)}>
              {POLICES_PROPOSEES.map((p) => <option key={p.valeur} value={p.valeur}>{p.label}</option>)}
            </select>
          </div>

          <div className="field">
            <label htmlFor="logo">Logo</label>
            {logoPreviewUrl && (
              <div style={{ marginBottom: 8 }}>
                <img
                  src={logoPreviewUrl}
                  alt="Logo du cabinet"
                  style={{ maxHeight: 60, maxWidth: 220, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--color-border)', padding: 6, background: '#fff' }}
                />
              </div>
            )}
            <input id="logo" type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => { void choisirLogo(e) }} />
            <span className="muted" style={{ fontSize: '0.82rem' }}>PNG, JPEG ou WebP, {poids(TAILLE_MAX['cabinet-logos'])} au plus.</span>
            {cabinet?.logo_storage_path && !logoFile && (
              <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} onClick={retirerLogo} disabled={saving}>
                Retirer le logo
              </button>
            )}
          </div>

          {(() => {
            const contraste = contrasteDuBlancSur(couleur)
            return contraste !== null && contraste < CONTRASTE_MINIMAL_DU_TEXTE ? (
              <p className="muted" role="status">
                Avec cette couleur, le texte blanc des boutons sera peu lisible : contraste de{' '}
                {contraste.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} pour 1, sous les 4,5 pour 1 que recommandent
                les règles d'accessibilité (WCAG 2.1, critère 1.4.3). Une couleur plus foncée se lit mieux.
              </p>
            ) : null
          })()}
          {erreurChargement && (
            <p className="error-text">
              {erreurChargement} La charte affichée ci-dessus est donc celle par défaut et non celle
              du cabinet : enregistrer maintenant remplacerait ses couleurs et ferait perdre son
              logo. Rechargez la page avant de modifier quoi que ce soit.
            </p>
          )}
          {error && <p className="error-text">{error}</p>}
          {succes && <p className="muted" style={{ color: 'var(--color-primary)' }}>Enregistré.</p>}

          <button type="submit" className="btn btn-primary" disabled={saving || erreurChargement !== null} style={{ marginTop: 6 }}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </form>
      </div>

      {/* Le modèle de plan du cabinet (ligne 43, PC5), sous le drapeau de sa migration ; la page n'est montée que pour le chef. */}
      {MODELE_DU_CABINET_PREVU && monCabinetId && (
        <div style={{ marginTop: 20 }}><ModeleDuCabinetCarte cabinetId={monCabinetId} /></div>
      )}

    </>
  )
}
