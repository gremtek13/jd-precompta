// Ce que lib/conversionHeic.ts lit de libheif-js (LGPL-3.0, https://github.com/catdad-experiments/libheif-js) : l'ESM qui porte
// le binaire WebAssembly en lui-même (aucun fichier `.wasm` à aller chercher ailleurs). Sa déclaration publiée (libheif.d.ts) ne
// décrit que le module bas niveau d'Emscripten, pas `HeifDecoder` ni `HeifImage`, que sa propre surcouche ajoute : les quelques
// méthodes employées sont décrites ici, d'après le README du paquet et sa source (libheif-wasm/libheif.js, version 1.23.5).
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  export interface HeifImage {
    get_width(): number
    get_height(): number
    is_primary(): boolean
    /** Remplit `cible.data` (RGBA entrelacé) ; le rappel reçoit `cible`, ou null si le décodage a échoué. */
    display(cible: { data: Uint8ClampedArray; width: number; height: number }, rappel: (rendu: unknown) => void): void
    free(): void
  }
  export interface HeifDecoder {
    /** Le contexte HEIF courant (un pointeur du tas WebAssembly), libéré au décodage suivant ou par `heif_context_free`. */
    decoder: number | null
    decode(octets: Uint8Array): HeifImage[]
  }
  export interface LibHeif {
    HeifDecoder: new () => HeifDecoder
    heif_context_free?: (contexte: number) => void
  }
  /** La fabrique du module : synchrone, le binaire étant porté par le fichier même. */
  const fabrique: (options?: Record<string, unknown>) => LibHeif
  export default fabrique
}
