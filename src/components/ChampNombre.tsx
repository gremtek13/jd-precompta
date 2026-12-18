// LE CHAMP D'UN NOMBRE — montant, taux, quantité, kilométrage (18/12/2026). Un champ TEXTE que `lib/saisieDecimale.ts` lit,
// jamais `<input type="number">`, que le navigateur lit dans SA langue : sous un Chrome qui n'est pas en français, « 45,90 »
// y devenait 4590 sans erreur (voir l'en-tête du module). `inputMode` donne au téléphone son clavier : décimal pour un champ
// positif à décimales, numérique pour un entier positif ; un champ signé garde le clavier entier, le seul qui porte le « − »
// sur un iPhone.
//
// Le champ ne décide de rien : il rend le texte tapé (`onChange`, comme un `<input>`), et l'écran le lit par la même règle
// avant d'écrire (`refusDesSaisies`, puis `nombreSaisi`). Ce qu'il ajoute : une saisie refusée se DIT sous lui dès qu'on le
// quitte (`aria-invalid`, la raison du module), et le formulaire qui le porte ne part pas (`setCustomValidity`).
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react'
import { lireLaSaisie, modeDeSaisie, type ReglesDeSaisie } from '../lib/saisieDecimale'

type Proprietes = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'min' | 'max' | 'step' | 'value' | 'defaultValue'> & {
  readonly regles: ReglesDeSaisie
  readonly value?: string
  readonly defaultValue?: string
}

export default function ChampNombre({ regles, value, defaultValue, onChange, onBlur, ...reste }: Proprietes) {
  const [tape, setTape] = useState(defaultValue ?? '')
  const [quitte, setQuitte] = useState(false)
  const champ = useRef<HTMLInputElement>(null)
  const idDuRefus = useId()
  const courant = value ?? tape
  const lu = lireLaSaisie(courant, regles)
  const refus = lu.etat === 'refusee' ? lu.raison : null
  useEffect(() => { champ.current?.setCustomValidity(refus ?? '') }, [refus])
  const dit = refus !== null && quitte
  return (
    <>
      <input
        {...reste}
        {...(value !== undefined ? { value } : { defaultValue })}
        ref={champ}
        type="text"
        // Le repère d'un champ numérique, que `type` ne porte plus : un test qui remplit un écran (ecransAvantLecture) y tape un nombre.
        data-champ-nombre=""
        inputMode={modeDeSaisie(regles)}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={dit ? true : undefined}
        // Le refus s'ajoute à ce que l'écran relie déjà au champ (une aide, une note), sans le remplacer.
        aria-describedby={dit ? [reste['aria-describedby'], idDuRefus].filter(Boolean).join(' ') : reste['aria-describedby']}
        onChange={(e) => { setTape(e.target.value); onChange?.(e) }}
        onBlur={(e) => { setQuitte(true); onBlur?.(e) }}
      />
      {dit && <span id={idDuRefus} className="error-text champ-nombre-refus" role="alert">{refus}</span>}
    </>
  )
}
