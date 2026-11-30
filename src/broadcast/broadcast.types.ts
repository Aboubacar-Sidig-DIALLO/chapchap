/** Ce qu'est devenu un vocal envoyé à plusieurs : connu de son seul auteur. */
export interface VoiceBroadcastResult {
  /** Amis qui l'ont reçu, chacun dans sa conversation privée. */
  sentTo: string[];
  /** Ceux chez qui il n'a pas pu partir, et pourquoi. */
  failed: { userId: string; error: string }[];
}
