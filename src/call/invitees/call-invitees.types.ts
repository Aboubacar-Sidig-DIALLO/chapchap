/** Aperçu d'une invitation à un appel entre amis, avant d'entrer. */
export interface CallInvitePreview {
  inviterName: string;
  peerName: string;
  participantCount: number;
  /** Titre court pour la sonnerie / la page. */
  title: string;
  /**
   * L’hôte qui a lancé un appel à plusieurs (adhoc) : il entre avec le même
   * jeton, sans « invitation » à accepter.
   */
  isHost: boolean;
}

/** Ce que reçoit l’hôte après avoir lancé un appel à plusieurs amis. */
export interface StartedAdhocCall {
  /** Jeton pour rejoindre l’appel (même espace que les invités). */
  token: string;
  title: string;
}
