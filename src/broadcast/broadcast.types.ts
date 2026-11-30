/** Ce qu'est devenue une annonce (vocale ou écrite) : connu de son seul auteur. */
export interface BroadcastResult {
  /** Amis qui l'ont reçue, chacun dans sa conversation privée. */
  sentTo: string[];
  /** Ceux chez qui elle n'a pas pu partir, et pourquoi. */
  failed: { userId: string; error: string }[];
}
