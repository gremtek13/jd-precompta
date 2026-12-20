import ChampNombre from '../../components/ChampNombre'
import { formatDate } from '../../lib/format'
import { MONTANT_SIGNE } from '../../lib/saisieDecimale'
import type { ReponseDeLOuverture } from '../../lib/controleDeLOfxParLEnchainement'

// LE SOLDE D'OUVERTURE D'UN RELEVÉ OFX, DEMANDÉ À L'IMPORT (OFX-COUV-Q1 (A) et OFXV-Q3 (B), tranchées le 20/12/2026 ;
// lib/controleDeLOfxParLEnchainement.ts). Un OFX ne donne que son solde de clôture : quand aucun relevé précédent du compte ne
// donne le solde du matin de son premier jour, le cabinet le saisit, lu sur le relevé de la banque — ou dit qu'il ne l'a pas, et le
// relevé s'importe sans contrôle, comme hier. Aucun choix d'emblée, aucun montant proposé : l'import attend une réponse, et le dit
// avant le clic (`refusDeLOuverture`) ; un solde saisi qui ne fait pas boucler le relevé le retient aussi (OFXV-Q3 (B)).
//
// DERRIÈRE `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU`, levé le 20/12/2026, que l'écran d'import lit : baissé, la question ne se pose jamais.
// Le cadre de la charte, sans style en ligne (la règle de QuestionDeLaConvention.tsx, banc du 18/12/2026).

export function QuestionDeLOuvertureDeLOfx({ jour, raison, reponse, onRepondre }: {
  /** Le premier jour de la liste des opérations du fichier (AAAA-MM-JJ) : le solde se demande au matin de ce jour. */
  jour: string
  /** Pourquoi l'enchaînement avec les relevés déjà importés ne le donne pas. */
  raison: string
  reponse: ReponseDeLOuverture | null
  onRepondre: (reponse: ReponseDeLOuverture) => void
}) {
  const saisi = reponse?.choix === 'saisi' ? reponse.texte : ''
  return (
    <fieldset className="field">
      <legend>Le solde d’ouverture de ce relevé OFX, au matin du {formatDate(jour)}</legend>
      <p className="muted" style={{ marginTop: 0 }}>
        {raison} Le fichier ne donne que son solde de clôture : saisissez le solde d’ouverture lu sur le relevé de la banque, pour
        que l’import contrôle le relevé et que ses jours comptent comme couverts. Un solde débiteur se saisit précédé du signe moins
        (« -1 234,56 »). Il se garde avec le contrôle du relevé.
      </p>
      <label>
        <input type="radio" name="ouverture-de-l-ofx" value="saisi" checked={reponse?.choix === 'saisi'}
          onChange={() => onRepondre({ choix: 'saisi', texte: saisi })} />{' '}
        Je saisis le solde du matin du {formatDate(jour)}
      </label>
      {reponse?.choix === 'saisi' && (
        <div className="field">
          <label htmlFor="ouverture-de-l-ofx-montant">Solde au matin du {formatDate(jour)}, en euros</label>
          <ChampNombre id="ouverture-de-l-ofx-montant" regles={MONTANT_SIGNE} value={saisi}
            onChange={(e) => onRepondre({ choix: 'saisi', texte: e.target.value })} />
        </div>
      )}
      <label>
        <input type="radio" name="ouverture-de-l-ofx" value="sans_controle" checked={reponse?.choix === 'sans_controle'}
          onChange={() => onRepondre({ choix: 'sans_controle' })} />{' '}
        Je n’ai pas ce solde : importer le relevé sans contrôle (aucun de ses jours ne comptera comme couvert)
      </label>
    </fieldset>
  )
}
