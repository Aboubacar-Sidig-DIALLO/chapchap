/** Contrat de l'API sociale — à garder synchronisé avec le front (`chat-nextjs/src/features/social/types.ts`). */

/**
 * Ce qu'on montre d'un autre utilisateur. Jamais son email : il suffit
 * à se connecter à son compte.
 */
export interface PublicUser {
  id: string;
  name: string;
  image: string | null;
}

/** Lien entre l'utilisateur connecté et quelqu'un d'autre. */
export type Relation =
  | 'none'
  /** Amis. */
  | 'friend'
  /** Il m'a envoyé une demande. */
  | 'incoming'
  /** Je lui ai envoyé une demande. */
  | 'outgoing';

/** Mot joint à une demande d'ami : une ligne, ou un vocal, jamais les deux. */
export interface FriendNote {
  message: string | null;
  voice: GroupVoiceDescription | null;
}

export interface SearchResult extends PublicUser, FriendNote {
  relation: Relation;
  /** Lien (ou demande) tempo : sa fin (ISO 8601) ; `null` : pour de bon, ou aucun lien. */
  expiresAt: string | null;
}

/** Une demande d'ami en attente ; `expiresAt` : amis tempo jusqu'à cette date, une fois acceptée. */
export interface FriendRequest extends PublicUser, FriendNote {
  expiresAt: string | null;
}

/** Présence d'un ami : en ligne, ou depuis quand il ne l'est plus. */
export interface Presence {
  online: boolean;
  /** Date ISO 8601 de son dernier départ ; `null` s'il est en ligne ou ne s'est jamais déconnecté. */
  lastSeenAt: string | null;
}

/** Appel en cours dans une conversation privée ou de groupe. */
export interface OngoingCall {
  /** Date ISO 8601 du début de l'appel. */
  startedAt: string;
  /** Qui y est en ce moment, par ordre d'arrivée (chacun une seule fois). */
  participants: PublicUser[];
  /**
   * Vu par vous : le propriétaire ou l'administrateur qui vous en a retiré.
   * Vous ne pouvez pas le rejoindre de vous-même tant que l'un d'eux ne vous
   * y rajoute pas. `null` : rien ne vous en empêche.
   */
  removedBy: PublicUser | null;
  /**
   * Appel éclair : sa durée et sa fin (`null` tant qu'il sonne), pour le dire
   * avant même de répondre ; `null` pour un appel ordinaire.
   */
  flash: { durationMs: number; endsAt: string | null } | null;
}

/** Un ami, avec sa présence (visible de ses seuls amis). */
export interface Friend extends PublicUser {
  presence: Presence;
  /** Appel en cours dans votre conversation avec lui. */
  call: OngoingCall | null;
  /**
   * La communication est bloquée entre vous (par vous, ou par lui) : vous
   * restez amis, mais rien ne passe ; `null` sinon.
   */
  blocking: Blocking | null;
  /** Épinglé en haut de votre accueil depuis (ISO 8601) ; `null` sinon. Lui n'en sait rien. */
  pinnedAt: string | null;
  /**
   * Ami tempo : votre lien se dissout à cette date (ISO 8601), avec sa
   * conversation, sauf si vous choisissez tous deux de le garder ; `null` : il dure.
   */
  expiresAt: string | null;
  /** Vous avez choisi de garder ce lien tempo. Son choix à lui ne vous est jamais dit. */
  isKept: boolean;
}

/** Un utilisateur arrive ou quitte l'application. */
export interface PresenceChange extends Presence {
  userId: string;
}

export interface FriendsOverview {
  friends: Friend[];
  /** Demandes reçues, en attente de ma réponse. */
  incoming: FriendRequest[];
  /** Demandes envoyées, en attente de leur réponse. */
  outgoing: FriendRequest[];
}

/**
 * Rôle dans un groupe. Le propriétaire a tous les droits ; les
 * administrateurs ajoutent des membres et suppriment des messages ; aucun
 * des deux n'est jamais restreint.
 */
export type GroupRole = 'owner' | 'admin' | 'member';

/** Ce que le propriétaire peut retirer aux membres : écrire, envoyer des vocaux, lancer un appel. */
export type GroupAction = 'write' | 'voice' | 'call';

/** Pour chaque action : permise ou non. */
export type GroupPermissions = Record<GroupAction, boolean>;

/**
 * Pourquoi une action est interdite : réservée aux administrateurs pour tout
 * le groupe (`group`), ou retirée à ce membre en particulier (`personal`).
 */
export type Restriction =
  | 'group'
  | 'personal'
  /** Entre amis : je l'ai bloqué. */
  | 'blocking'
  /** Entre amis : il m'a bloqué. */
  | 'blocked'
  /** Groupe verrouillé par son propriétaire : plus rien n'y passe, pour personne. */
  | 'locked';

/** Qui a bloqué l'autre, entre deux amis : moi (`by-me`), ou lui. */
export type Blocking = 'by-me' | 'by-them';

/** Ce qu'un utilisateur peut faire dans une conversation. */
export interface ConversationRights {
  /** Supprimer n'importe quel message (propriétaire et administrateurs d'un groupe). */
  moderate: boolean;
  /** Pour chaque action : `null` si elle est permise, sinon pourquoi elle ne l'est pas. */
  restrictions: Record<GroupAction, Restriction | null>;
}

export interface GroupMemberSummary extends PublicUser {
  role: GroupRole;
  /** Restrictions propres à ce membre (sans effet sur le propriétaire et les administrateurs). */
  permissions: GroupPermissions;
}

/** Quelqu'un invité dans un groupe, qui n'a pas encore répondu. */
export interface PendingGroupInvitation {
  user: PublicUser;
  invitedBy: PublicUser;
  /** Date ISO 8601. */
  createdAt: string;
}

/**
 * Public : trouvable par son nom, chacun peut demander à le rejoindre.
 * Privé : introuvable, on n'y entre que sur invitation.
 */
export type GroupVisibility = 'private' | 'public';

/** Quelqu'un qui demande à rejoindre le groupe (vu du propriétaire et des administrateurs). */
export interface GroupJoinRequestSummary {
  user: PublicUser;
  /** Date ISO 8601. */
  createdAt: string;
}

/** Où en est-on avec un groupe public trouvé par la recherche. */
export type JoinStatus = 'member' | 'requested' | 'invited' | 'none';

/** Un groupe public trouvé par son nom. */
export interface GroupSearchResult {
  id: string;
  name: string;
  /** Adresse de la photo, relative à l'API ; `null` sans photo. */
  photoUrl: string | null;
  memberCount: number;
  status: JoinStatus;
}

/** Un appel de groupe prévu : il sonnera chez tous les membres à `at`. */
export interface ScheduledGroupCall {
  /** Date ISO 8601. */
  at: string;
  /** Qui l'a prévu ; `null` s'il a supprimé son compte depuis. */
  by: PublicUser | null;
  /** Son sujet (« Point de la semaine ») ; `null` s'il n'en a pas. */
  title: string | null;
  /** Ses détails, en quelques lignes ; `null` s'il n'en a pas. */
  description: string | null;
  /** Ses détails de vive voix, à la place de l'écrit ; `null` s'il n'en a pas. */
  voice: GroupVoiceDescription | null;
}

/**
 * Votre sourdine du groupe (personne d'autre ne la voit) : ses messages
 * arrivent sans notification ni annonce, jusqu'à `until` (ISO 8601), ou
 * jusqu'à ce que vous la leviez (`null`).
 */
export interface GroupMute {
  until: string | null;
}

/** La présentation vocale d'un groupe : de quoi l'écouter, sa durée et son onde. */
export interface GroupVoiceDescription {
  /** Adresse relative à l'API. */
  url: string;
  durationMs: number;
  /** Amplitudes de 0 à 100. */
  waveform: number[];
}

export interface GroupSummary {
  id: string;
  name: string;
  /** Adresse de la photo, relative à l'API ; `null` sans photo. */
  photoUrl: string | null;
  /** Ce qu'est le groupe, en quelques mots ; `null` sans description. */
  description: string | null;
  /** Sa présentation vocale ; `null` sans elle. */
  voiceDescription: GroupVoiceDescription | null;
  /** Celui qui administre le groupe ; au départ, son créateur. */
  ownerId: string | null;
  /** Date ISO 8601. */
  createdAt: string;
  /** Par ordre d'arrivée. */
  members: GroupMemberSummary[];
  /** Invités qui n'ont pas encore répondu, du plus ancien au plus récent. */
  pendingInvitations: PendingGroupInvitation[];
  visibility: GroupVisibility;
  /**
   * Verrouillé par son propriétaire (date ISO 8601) : introuvable, fermé aux
   * arrivées, et plus rien ne s'y dit jusqu'au déverrouillage ; `null` sinon.
   */
  lockedAt: string | null;
  /**
   * Groupe éphémère : il se dissout tout seul à cette date (ISO 8601), avec
   * sa conversation ; `null` s'il dure.
   */
  expiresAt: string | null;
  /** Appel prévu (« Appel à 20:00 ») : il sonnera chez tous les membres à son heure ; `null` sinon. */
  scheduledCall: ScheduledGroupCall | null;
  /**
   * Demandes pour rejoindre le groupe, de la plus ancienne à la plus récente :
   * seuls le propriétaire et les administrateurs les voient (vide sinon).
   */
  joinRequests: GroupJoinRequestSummary[];
  /** Ce que tous les simples membres peuvent faire. */
  permissions: GroupPermissions;
  /** Appel en cours dans le groupe, visible sans y entrer. */
  call: OngoingCall | null;
  /** Votre sourdine en cours ; `null` : vous êtes prévenu de tout. */
  mute: GroupMute | null;
  /** Épinglé en haut de votre accueil depuis (ISO 8601) ; `null` sinon. */
  pinnedAt: string | null;
}

/** Membre d'un groupe tel que le voit un invité : qui il rejoindrait. */
export interface InvitationGroupMember extends PublicUser {
  role: GroupRole;
}

/**
 * Invitation reçue à rejoindre un groupe : de quoi décider en connaissance
 * de cause (le groupe, ses membres, qui invite).
 */
export interface GroupInvitation {
  id: string;
  group: {
    id: string;
    name: string;
    photoUrl: string | null;
    /** Sa présentation, à lire ou écouter avant d'accepter. */
    description: string | null;
    voiceDescription: GroupVoiceDescription | null;
    /** Par ordre d'arrivée. */
    members: InvitationGroupMember[];
  };
  invitedBy: PublicUser;
  /** Date ISO 8601. */
  createdAt: string;
}

/** Résultat d'une action sur un lien d'amitié. */
export interface FriendshipChange {
  relation: Relation;
  /** `false` si rien n'a changé (demande déjà envoyée, lien déjà supprimé…). */
  changed: boolean;
}

/** Ce que `POST /friends/:userId` renvoie : le lien, et le mot s'il s'agit d'une demande. */
export interface FriendLink extends FriendNote {
  relation: Relation;
  /** Fin du lien tempo (ISO 8601) ; `null` : pour de bon, ou plus de lien. */
  expiresAt: string | null;
}

/** Résultat interne d'une demande envoyée ou acceptée. */
export interface FriendRequestOutcome extends FriendshipChange, FriendLink {}

/** Événement à signaler à l'utilisateur concerné, en plus de la mise à jour de ses listes. */
export type SocialNotice =
  /** `expiresAt` (ISO 8601) : une proposition d'amis tempo, jusqu'à cette date. */
  | {
      type: 'friend-request';
      user: PublicUser;
      expiresAt: string | null;
      /** La ligne jointe ; `null` sans texte (un vocal est alors signalé par `hasVoice`). */
      message: string | null;
      /** Un vocal accompagne la demande. Son fichier n'est pas dans l'annonce : les listes le portent. */
      hasVoice: boolean;
    }
  | { type: 'friend-accepted'; user: PublicUser }
  /**
   * Votre lien tempo avec `user` finit bientôt (`expiresAt`, ISO 8601) :
   * c'est le moment de choisir de le garder.
   */
  | { type: 'friend-ending'; user: PublicUser; expiresAt: string }
  /** Vous avez tous deux choisi de garder votre lien tempo avec `user` : vous restez amis. */
  | { type: 'friend-kept'; user: PublicUser }
  /**
   * Votre lien tempo avec `user` est arrivé à sa fin, comme prévu. Rien
   * ne dit si l'un des deux voulait le garder.
   */
  | { type: 'friend-ended'; user: PublicUser }
  /** `user` vous invite à rejoindre ce groupe : à accepter ou refuser. */
  | {
      type: 'group-invitation';
      user: PublicUser;
      group: { id: string; name: string };
    }
  /**
   * `user` a accepté votre invitation (lien, QR code ou invitation de
   * groupe) : vous êtes amis (`group: null`), ou il a rejoint ce groupe.
   */
  | {
      type: 'invite-accepted';
      user: PublicUser;
      group: { id: string; name: string } | null;
    }
  /** `user` demande à rejoindre votre groupe public : à accepter ou refuser. */
  | {
      type: 'group-join-request';
      user: PublicUser;
      group: { id: string; name: string };
    }
  /** `user` (propriétaire ou administrateur) a accepté votre demande : vous êtes membre. */
  | {
      type: 'group-join-accepted';
      user: PublicUser;
      group: { id: string; name: string };
    }
  /** `user`, son propriétaire, a verrouillé (`locked`) ou déverrouillé ce groupe. */
  | {
      type: 'group-locked';
      user: PublicUser;
      group: { id: string; name: string };
      locked: boolean;
    }
  /** `user`, son propriétaire, a supprimé ce groupe : vous n'en faites plus partie. */
  | {
      type: 'group-deleted';
      user: PublicUser;
      group: { id: string; name: string };
    }
  /** `user` prévoit un appel du groupe à `at` (ISO 8601) : il sonnera chez tous à l'heure. */
  | {
      type: 'group-call-scheduled';
      user: PublicUser;
      group: { id: string; name: string };
      at: string;
      /** Le sujet de l'appel, s'il en a un. */
      title: string | null;
    }
  /** `user` a annulé l'appel prévu : il ne sonnera pas. */
  | {
      type: 'group-call-cancelled';
      user: PublicUser;
      group: { id: string; name: string };
    }
  /** Ce groupe éphémère est arrivé à sa date de fin : il s'est dissous, comme prévu. */
  | { type: 'group-dissolved'; group: { id: string; name: string } };

/** Événements Socket.io de l'espace `/social` (serveur → client). */
export interface SocialServerEvents {
  /**
   * Les amis, demandes ou groupes de l'utilisateur ont changé : le client
   * recharge ses listes. `notice` accompagne ce qui mérite d'être annoncé.
   */
  'social:changed': (event: { notice: SocialNotice | null }) => void;
  /** Nouveau message dans une conversation privée ou de groupe (jamais son contenu). */
  'social:message': (event: MessageNotice) => void;
  /** Un message annoncé n'est plus à lire (retiré ou supprimé) : la pastille le décompte. */
  'social:message-removed': (event: MessageRemovedNotice) => void;
  /**
   * Vous avez écouté un vocal jusqu'au bout (dans sa conversation, en podcast
   * ou depuis la file de l'accueil) : vos autres écrans le retirent de vos
   * vocaux en attente.
   */
  'social:voice-listened': (event: VoiceListenedNotice) => void;
  /** Vous avez vu ces messages, sur l'un de vos écrans : ils quittent vos non-lus. */
  'social:messages-read': (event: MessagesReadNotice) => void;
  /** Un ami arrive ou quitte l'application. */
  'presence:changed': (event: PresenceChange) => void;
  /**
   * Un appel sonne pour vous : il commence, ou le propriétaire ou un
   * administrateur vous invite à rejoindre le direct en cours.
   */
  'call:started': (event: CallInvite) => void;
  /** Un appel a commencé, changé de participants ou pris fin (`call: null`). */
  'call:changed': (event: CallChange) => void;
  /** Toutes vos sessions ont été fermées (adresse changée, compte supprimé) : la connexion va se fermer. */
  'session:ended': () => void;
}

/** Événements Socket.io de l'espace `/social` (client → serveur). */
export interface SocialClientEvents {
  /** Refuse l'appel de cet ami (il cesse aussitôt de sonner, des deux côtés). */
  'call:decline': (payload: { userId: string }) => void;
}

/** Invitation à rejoindre un appel : il commence, ou l'on vous y invite. */
export interface CallInvite {
  conversation: ConversationTarget;
  /** Qui fait sonner : celui qui lance l'appel, ou qui vous y invite. */
  by: PublicUser;
  /**
   * `started` : l'appel commence ; `invited` : on vous fait venir dans le direct
   * en cours ; `scheduled` : c'est l'heure de l'appel prévu par `by`.
   */
  reason: 'started' | 'invited' | 'scheduled';
  /** Appel prévu : son sujet, s'il en a un (« Point de la semaine »). */
  title?: string | null;
  /** Appel éclair : sa durée (ms), pour le dire dès la sonnerie ; absente sinon. */
  flashMs?: number | null;
}

export interface CallChange {
  conversation: ConversationTarget;
  call: OngoingCall | null;
}

/** Conversation vue depuis le destinataire : l'ami qui écrit, ou le groupe. */
export type ConversationTarget =
  | { type: 'direct'; userId: string }
  | { type: 'group'; groupId: string; groupName: string }
  /**
   * Invitation à un appel entre amis élargi : jeton dédié, sans accès à leur
   * conversation privée.
   */
  | { type: 'call-invite'; token: string; title: string };

/**
 * Genre d'un message annoncé, pour la tonalité d'accueil — jamais son contenu.
 * `text` / `voice` : tonalités distinctes ; le reste (`photo`, fichier…) partage
 * la tonalité douce du texte.
 */
export type MessageNoticeKind = 'text' | 'voice' | 'other';

/** Annonce d'un nouveau message, sans son contenu : de quoi signaler « Léa vous a écrit ». */
export interface MessageNotice {
  conversation: ConversationTarget;
  from: PublicUser;
  /** Pour le décompter s'il est retiré, et l'oublier à son expiration. */
  messageId: string;
  /** Date ISO 8601 à laquelle le message disparaît. */
  expiresAt: string;
  /** Genre du message (texte, vocal…) : tonalité d'annonce côté client. */
  kind: MessageNoticeKind;
  /** Il vous mentionne (« @Nom ») : la conversation l'annonce d'un « @ ». */
  mentioned?: true;
}

/** Un message annoncé a été retiré (par son auteur) ou supprimé (modération) : il n'est plus à lire. */
export interface MessageRemovedNotice {
  conversation: ConversationTarget;
  messageId: string;
}

/** Les messages que vous venez de voir, sur l'un de vos écrans : plus des non-lus. */
export interface MessagesReadNotice {
  conversation: ConversationTarget;
  messageIds: string[];
}

/** Le vocal que vous venez d'écouter : seul son identifiant voyage, rien de son contenu. */
export interface VoiceListenedNotice {
  messageId: string;
}
