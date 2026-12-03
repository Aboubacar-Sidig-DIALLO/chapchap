import type { ReactionEmoji } from '../chat/chat.constants';
import type { ChatUser } from '../chat/chat.types';
import type { CallRole } from '../social/group-rights';
import type { CallFloor } from './speaking-floor';

/** Ce qu'un participant partage : son micro (non coupé) et sa caméra. */
export interface CallMedia {
  audio: boolean;
  video: boolean;
}

/**
 * Participant au direct d'une conversation. `peerId` est l'identifiant de sa connexion
 * (un onglet), qui sert d'adresse pour la signalisation WebRTC.
 */
export interface CallParticipant extends CallMedia {
  peerId: string;
  user: ChatUser;
  /**
   * Sa place dans le groupe, hôte (le membre qui a lancé l'appel) ou
   * invité : qui peut couper son micro ou le retirer (`canModerateCall`).
   * L'hôte n'a la main qu'en l'absence du propriétaire et des
   * administrateurs (`callAuthority`). Entre amis : `member`.
   */
  role: CallRole;
  /**
   * Micro coupé par qui gère le direct (qui) : seuls ceux qui le gèrent, et
   * pas moins haut que lui, peuvent le réactiver. `null` : il gère son micro.
   */
  micLockedBy: ChatUser | null;
  /** Date ISO 8601 d'arrivée dans le direct. */
  joinedAt: string;
}

/**
 * Appel éclair : sa durée, choisie avant de le lancer, et l'heure à laquelle
 * il se terminera tout seul.
 */
export interface CallFlash {
  durationMs: number;
  /**
   * Date ISO 8601 de fin ; `null` tant que l'appel sonne (entre amis, le
   * minuteur part de la réponse).
   */
  endsAt: string | null;
}

/** Trace d'un appel terminé, déposée dans la conversation. */
export interface CallSummary {
  /** Dates ISO 8601. */
  startedAt: string;
  endedAt: string;
  /**
   * Groupe : durée du direct. Entre amis : temps de conversation, compté
   * depuis la réponse (0 si personne n'a répondu).
   */
  durationMs: number;
  /** Tous ceux qui y sont passés, par ordre d'arrivée (le premier l'a lancé). */
  participants: ChatUser[];
  /** Au moins une caméra s'est allumée. */
  hadVideo: boolean;
  /** Entre amis : l'appel a été refusé par celui qu'on appelait. */
  declined: boolean;
  /**
   * Appel éclair : sa durée prévue, et s'il est allé jusqu'au bout du
   * minuteur (`ranOut`) ; `null` pour un appel ordinaire.
   */
  flash: { durationMs: number; ranOut: boolean } | null;
}

/** Message WebRTC (offre, réponse, candidat ICE) relayé tel quel entre deux participants. */
export interface CallSignal {
  peerId: string;
  data: unknown;
}

export interface CallReaction {
  peerId: string;
  emoji: ReactionEmoji;
}

/** Réponse à « faire sonner des membres » : ceux chez qui ça sonne vraiment. */
export type CallRingAck =
  { ok: true; rungIds: string[] } | { ok: false; error: string };

export type CallJoinAck =
  | {
      ok: true;
      /** Ceux qui étaient déjà là : à qui se connecter. */
      participants: CallParticipant[];
      /**
       * Vous entrez micro coupé : le direct compte déjà du monde
       * (`MUTED_ARRIVAL_FROM`). Libre à vous de l'ouvrir pour parler.
       */
      mutedOnArrival: boolean;
    }
  | { ok: false; error: string };

/** Événements de l'appel reçus par tous ses participants, membres comme invités. */
export interface CallServerEvents {
  'call:participants': (participants: CallParticipant[]) => void;
  'call:ended': () => void;
  'call:signal': (signal: CallSignal) => void;
  'call:reaction': (reaction: CallReaction) => void;
  /**
   * `by` (propriétaire ou administrateur) a coupé votre micro : il reste
   * bloqué jusqu'à ce que le propriétaire ou un administrateur le réactive.
   */
  'call:muted': (event: CallModeration) => void;
  /** `by` a réactivé votre micro : il est de nouveau ouvert, et à vous. */
  'call:unmuted': (event: CallModeration) => void;
  /**
   * `by` vous a retiré de l'appel : vous n'y revenez pas de vous-même tant
   * qu'il dure (le propriétaire ou un administrateur peut vous y rajouter).
   * Un invité perd aussi sa connexion.
   */
  'call:removed': (event: CallModeration) => void;
  /** `by` vous a rajouté au direct dont vous aviez été retiré : vous pouvez le rejoindre. */
  'call:readmitted': (event: CallModeration) => void;
  /**
   * Le tour de parole (qui parle, qui attend), à la connexion puis à chaque
   * changement ; `null` : chacun parle librement.
   */
  'call:floor': (floor: CallFloor | null) => void;
  /** `by` (propriétaire ou administrateur) vous a retiré la parole : elle passe à un autre. */
  'call:floor-revoked': (event: CallModeration) => void;
  /**
   * L'appel éclair en cours (durée, heure de fin), à la connexion puis à
   * chaque changement ; `null` : appel ordinaire, ou pas d'appel.
   */
  'call:flash': (flash: CallFlash | null) => void;
}

/** Qui, parmi le propriétaire et les administrateurs, a agi sur vous pendant l'appel. */
export interface CallModeration {
  by: ChatUser;
}

/** Espace `/call-guests` : mêmes événements que les membres. */
export type GuestServerEvents = CallServerEvents;
