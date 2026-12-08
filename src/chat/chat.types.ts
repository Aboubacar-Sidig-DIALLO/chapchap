import type {
  Attachment,
  VoiceMetadata,
} from '../attachments/attachment.types';
import type { CallServerEvents, CallSummary } from '../call/call.types';
import type { AuthSocketData } from '../auth/socket-auth';
import type {
  Conversation,
  ConversationRef,
  ScheduledCallInfo,
} from '../social/conversation-access.service';
import type {
  ConversationRights,
  GroupRole,
  PresenceChange,
  PublicUser,
} from '../social/social.types';
import type {
  ScheduledFailure,
  ScheduledMessageView,
} from '../scheduled/scheduled.types';
import type {
  TalkChunkEvent,
  TalkEndedEvent,
  TalkEvent,
} from '../talkie/talkie.types';
import type {
  TogetherEndedEvent,
  TogetherEvent,
  TogetherReactionEvent,
} from '../talkie/together/together.types';
import type { ReactionEmoji } from './chat.constants';

export interface ChatUser {
  id: string;
  name: string;
  /** Photo de profil (adresse relative à l'API) ; absente sans photo. */
  avatarUrl?: string;
  /**
   * Invité d'un appel de groupe, sans compte : présent le temps de l'appel
   * seulement (jamais auteur d'un message).
   */
  isGuest?: boolean;
}

export interface ChatMessage {
  id: string;
  /** Numéro d'ordre attribué par le serveur (1, 2, 3…), base des accusés de lecture. */
  seq: number;
  author: ChatUser;
  /** Peut être vide si le message ne contient que des pièces jointes. */
  content: string;
  attachments: Attachment[];
  /** Date ISO 8601, fixée par le serveur. */
  createdAt: string;
  /**
   * Date ISO 8601 à laquelle le message disparaît pour tout le monde : une
   * heure après que le dernier destinataire l'a vu. Tant que l'un d'eux ne l'a
   * pas vu, c'est la limite de garde (une semaine après l'envoi).
   */
  expiresAt: string;
  /** Le compte à rebours de chacun, qui ne part qu'à sa première vue. */
  countdown: MessageCountdown;
  /** Participants ayant écouté le message vocal (hors auteur). */
  listenedBy: ChatUser[];
  /** Jusqu'où chaque participant a écouté le vocal, même partiellement. */
  listenProgress: ListenProgress[];
  /** Une réaction au plus par participant. */
  reactions: Reaction[];
  /** Le message auquel celui-ci répond (et, pour un vocal, à quel moment). */
  replyTo?: ReplyRef;
  /**
   * Trace d'un direct terminé : message déposé par le serveur (jamais par un
   * client), au nom de celui qui l'avait lancé.
   */
  call?: CallSummary;
  /**
   * Supprimé par un modérateur du groupe (propriétaire ou administrateur) :
   * contenu, pièces jointes et réactions effacés, seule reste la mention.
   */
  deletedBy?: ChatUser;
  /** Date ISO 8601 de la dernière modification par son auteur (texte corrigé, pièce jointe retirée). */
  editedAt?: string;
  /**
   * Vue unique : son texte ou ses pièces jointes ne sont pas diffusés
   * (`content` et `attachments` sont vides), seulement annoncés ; chaque
   * destinataire l'ouvre une fois.
   */
  viewOnce?: ViewOnce;
  /**
   * Marqué important par son auteur, à l'envoi (un texte ou un vocal) : il
   * se distingue dans la conversation, et un vocal passe en tête de l'écoute
   * enchaînée. Il ne traverse
   * pas pour autant les heures calmes de ses destinataires.
   */
  important?: true;
  /**
   * Membres du groupe interpellés par « @Nom » dans le texte (vérifiés par le
   * serveur : membres, hors auteur, nom présent dans le texte). Absent : personne.
   */
  mentions?: ChatUser[];
  /**
   * Vocal « à écouter ensemble » : tant que son auteur ne l'a pas lancé pour
   * tous, son fichier est retenu par le serveur (`attachments` est vide) et
   * personne ne peut l'écouter, pas même lui.
   */
  premiere?: Premiere;
  /**
   * Tour de table (groupes) : une question posée à tous (écrite ou dite),
   * et chacun y répond d'un vocal ou par écrit. On ne découvre
   * les réponses des autres qu'après avoir répondu soi-même (voir `round-table.ts`).
   */
  roundTable?: RoundTable;
}

/** Le tour de table d'un message : sa question, et les réponses. */
export interface RoundTable {
  /** La question écrite (« Ta meilleure nouvelle de la semaine ? ») ; `null` : le vocal suffit. */
  question: string | null;
  /** Par ordre d'arrivée. */
  answers: RoundTableAnswer[];
}

/**
 * Une réponse, vocale ou écrite : qui, quand, et son genre (pour un vocal,
 * sa durée et sa forme) — visibles de tous, pour donner envie. Son contenu
 * (`voice` ou `text`) n'est remis qu'à ceux qui ont répondu.
 */
export interface RoundTableAnswer {
  user: ChatUser;
  /** Date ISO 8601. */
  answeredAt: string;
  kind: 'voice' | 'text';
  /** Vocal : sa durée et sa forme d'onde. */
  durationMs?: number;
  waveform?: number[];
  /** Le fichier d'une réponse vocale ; absent tant que le lecteur n'a pas répondu lui-même. */
  voice?: Attachment;
  /** Le texte d'une réponse écrite ; absent tant que le lecteur n'a pas répondu lui-même. */
  text?: string;
}

/**
 * Répondre à un tour de table : d'un vocal déjà envoyé (`POST /attachments`),
 * ou par écrit — l'un ou l'autre.
 */
export interface RoundTableAnswerPayload {
  messageId: string;
  attachmentId?: string;
  text?: string;
}

/** Un vocal à écouter ensemble : ce qu'on en montre avant son lancement. */
export interface Premiere {
  /** Durée et forme d'onde, pour la carte scellée (rien du son lui-même). */
  durationMs: number;
  waveform: number[];
  /** Date ISO 8601 de son lancement (ou de sa libération) ; absente : encore scellé. */
  releasedAt?: string;
}

/**
 * Le message attend ses destinataires : pour chacun, son heure ne commence
 * qu'une fois le message vu à l'écran. Un absent ne rate donc rien.
 */
export interface MessageCountdown {
  /** Destinataires (membres à l'envoi, hors auteur) qui ne l'ont pas encore vu. */
  waitingFor: string[];
  /** Pour ceux qui l'ont vu : la fin de leur heure (ISO 8601), par id. */
  endsAt: Record<string, string>;
}

/** Le compte à rebours d'un message a changé (quelqu'un l'a vu, ou a quitté le groupe). */
export interface CountdownEvent {
  messageId: string;
  expiresAt: string;
  countdown: MessageCountdown;
}

/** Genre d'un contenu à vue unique (un texte ou une pièce jointe), seule chose qu'on en sait avant de l'ouvrir. */
export type ViewOnceKind = 'text' | ViewOnceFileKind;

/** Genre d'une pièce jointe à vue unique. */
export type ViewOnceFileKind = 'voice' | 'image' | 'video' | 'file';

export interface ViewOnceItem {
  kind: ViewOnceKind;
  /** Durée d'un vocal. */
  durationMs?: number;
}

export interface ViewOnce {
  items: ViewOnceItem[];
  /** Destinataires qui l'ont ouvert (et ne peuvent plus le rouvrir). */
  openedBy: ChatUser[];
}

/** Une pièce jointe à vue unique, remise à celui qui l'ouvre, et à lui seul. */
export interface ViewOnceFile {
  kind: ViewOnceFileKind;
  name: string;
  mimeType: string;
  /** Chemin relatif à l'API, valable une minute : `/attachments/once/<ticket>`. */
  url: string;
  /** Durée et forme d'onde d'un vocal. */
  voice?: VoiceMetadata;
}

/** Ouverture d'un message à vue unique : son texte, ou ses fichiers, pour cette fois seulement. */
export type ViewOnceOpenAck =
  | { ok: true; files: ViewOnceFile[]; text?: string }
  | { ok: false; error: string };

export interface ViewOnceOpenedEvent {
  messageId: string;
  user: ChatUser;
}

export interface MessageDeletedEvent {
  messageId: string;
  deletedBy: ChatUser;
}

/** Réponse à une action sur un message (suppression, modification…). */
export type MessageActionAck = { ok: true } | { ok: false; error: string };

export interface Reaction {
  user: ChatUser;
  emoji: ReactionEmoji;
  /** Posée sur un moment précis du vocal (ms depuis son début) ; absente : sur tout le message. */
  atMs?: number;
}

/**
 * Référence au message cité, jamais une copie : chacun le retrouve dans sa
 * propre conversation, et un message retiré ou supprimé ne survit pas dans
 * ses réponses.
 */
export interface ReplyRef {
  messageId: string;
  /** Moment précis du vocal cité (ms depuis son début). */
  atMs?: number;
}

export interface ReactionsEvent {
  messageId: string;
  reactions: Reaction[];
}

/** Part d'un vocal déjà entendue par un participant (ne recule jamais). */
export interface ListenProgress {
  user: ChatUser;
  /** Entier de 0 à 100. */
  percent: number;
}

/** Ce qu'un participant est en train de faire. */
export type UserActivity = 'typing' | 'recording';

export interface SendMessagePayload {
  id: string;
  content: string;
  /** Ids obtenus via `POST /attachments`. */
  attachmentIds?: string[];
  /** Vue unique : un texte seul, ou des pièces jointes seules. */
  viewOnce?: boolean;
  /** Marqué important (vérifié par le serveur : un texte ou un vocal, jamais à vue unique). */
  important?: boolean;
  /** Vocal à écouter ensemble (vérifié par le serveur : un vocal seul, dans un groupe). */
  together?: boolean;
  /** Tour de table, et sa question écrite facultative (vérifié par le serveur : un vocal seul, dans un groupe). */
  roundTable?: unknown;
  /** Le message auquel on répond (vérifié par le serveur). */
  replyTo?: unknown;
  /** Ids des membres mentionnés (« @Nom ») ; vérifiés par le serveur. */
  mentions?: unknown;
}

export type SendMessageAck =
  { ok: true; message: ChatMessage } | { ok: false; error: string };

/**
 * Accusé de réception / lecture d'un utilisateur, sous forme de « curseurs » :
 * tous les messages dont le `seq` est ≤ `deliveredSeq` ont été reçus par son
 * navigateur, et ceux ≤ `readSeq` ont été affichés à l'écran.
 * Un seul objet par utilisateur, quel que soit le nombre de messages.
 */
export interface ReadReceipt {
  user: ChatUser;
  deliveredSeq: number;
  readSeq: number;
}

/** `activity: null` : le participant ne fait plus rien. */
export interface ActivityEvent {
  user: ChatUser;
  activity: UserActivity | null;
}

export interface ListenedEvent {
  messageId: string;
  user: ChatUser;
}

export interface ProgressEvent extends ListenProgress {
  messageId: string;
}

/** `messageId: null` : le participant n'écoute plus rien. */
export interface ListeningEvent {
  messageId: string | null;
  user: ChatUser;
}

/** Contrat Socket.io — à garder synchronisé avec le client (`lib/socket.ts`). */
/** Ce que le client sait de la conversation ouverte. */
export interface ConversationInfo {
  type: Conversation['type'];
  title: string;
  /** Photo du groupe (adresse relative à l'API) ; `null` sinon. */
  photoUrl: string | null;
  /** Ce que l'utilisateur peut y faire (écrire, parler, appeler, modérer). */
  rights: ConversationRights;
  /** Son rôle (entre amis : `member`) : le propriétaire peut déverrouiller le groupe d'ici. */
  role: GroupRole;
  /** Groupe éphémère, ou ami tempo : la date de dissolution (ISO 8601) ; `null` sinon. */
  expiresAt: string | null;
  /** Ami tempo : vous avez choisi de garder ce lien (son choix à lui ne vous est jamais dit). */
  isKept: boolean;
  /** Appel de groupe prévu : son heure, qui l'a prévu, son sujet et ses détails ; `null` sinon. */
  scheduledCall: ScheduledCallInfo | null;
  /** Les membres du groupe, qu'on peut mentionner (« @Nom ») ; vide entre amis. */
  members: PublicUser[];
  /**
   * Rôle de chaque membre (déjà visible dans les infos du groupe) : de quoi
   * ne proposer de supprimer que les messages qu'on peut supprimer
   * (`canModerateMessage`). Vide entre amis.
   */
  rolesByUser: Record<string, GroupRole>;
}

/** Événements du chat ; ceux de l'appel, qui partage la connexion, viennent de `CallServerEvents`. */
export interface ServerToClientEvents extends CallServerEvents {
  /** Conversation ouverte (accès vérifié), juste avant son historique. */
  'conversation:ready': (conversation: ConversationInfo) => void;
  /** Le groupe a changé : nom, photo, ou vos droits. */
  'conversation:updated': (conversation: ConversationInfo) => void;
  /** Accès retiré (ami retiré, groupe quitté) : la connexion va être fermée. */
  'conversation:closed': () => void;
  /** Toutes les sessions de l'utilisateur ont été fermées : la connexion va se fermer. */
  'session:ended': () => void;
  'chat:history': (messages: ChatMessage[]) => void;
  'message:new': (message: ChatMessage) => void;
  /** Son auteur a modifié un message (texte corrigé, pièce jointe retirée) ; diffusé à tous. */
  'message:updated': (message: ChatMessage) => void;
  /** Son auteur a retiré un message que personne n'avait vu : il disparaît partout. */
  'message:unsent': (event: { messageId: string }) => void;
  /** Un modérateur a supprimé un message (diffusé à tous). */
  'message:deleted': (event: MessageDeletedEvent) => void;
  /** Groupe : qui a la conversation ouverte en ce moment. */
  'users:online': (users: ChatUser[]) => void;
  /**
   * Conversation privée : présence de l'ami dans l'application (en ligne, hors
   * ligne depuis…), à l'ouverture puis à chaque changement.
   */
  'friend:presence': (presence: PresenceChange) => void;
  /** Tous les accusés à la connexion, puis uniquement ceux qui changent. */
  'receipts:update': (receipts: ReadReceipt[]) => void;
  /** Des comptes à rebours ont démarré ou changé (diffusé à tous). */
  'messages:countdown': (events: CountdownEvent[]) => void;
  /** Un participant écrit, enregistre un vocal, ou s'arrête. */
  activity: (event: ActivityEvent) => void;
  /** Un participant a écouté un message vocal (diffusé à tous). */
  'voice:listened': (event: ListenedEvent) => void;
  /** Un participant écoute un vocal en ce moment, ou s'arrête (état éphémère). */
  'voice:listening': (event: ListeningEvent) => void;
  /** Un participant a avancé dans l'écoute d'un vocal (diffusé à tous). */
  'voice:progress': (event: ProgressEvent) => void;
  /** Les réactions d'un message ont changé (diffusé à tous). */
  'message:reactions': (event: ReactionsEvent) => void;
  /** Un destinataire a ouvert un message à vue unique (diffusé à tous). */
  'view-once:opened': (event: ViewOnceOpenedEvent) => void;
  /** Talkie-walkie : quelqu'un prend la parole en direct. */
  'talkie:started': (event: TalkEvent) => void;
  /** Un morceau de sa voix (PCM 16 bits, 16 kHz, mono). */
  'talkie:chunk': (event: TalkChunkEvent) => void;
  /** Il a relâché le micro ; diffusé à tous, orateur compris. */
  'talkie:ended': (event: TalkEndedEvent) => void;
  /** Écouter ensemble : un vocal démarre pour tous à `startsAt` (heure du serveur). */
  'together:started': (event: TogetherEvent) => void;
  /** L'écoute a été mise en pause ou reprise : la nouvelle horloge partagée. */
  'together:updated': (event: TogetherEvent) => void;
  /** Une réaction en direct pendant l'écoute (pas renvoyée à son auteur). */
  'together:reaction': (event: TogetherReactionEvent) => void;
  /** L'écoute est finie, ou arrêtée pour tous. */
  'together:ended': (event: TogetherEndedEvent) => void;
  /** Vos messages programmés dans cette conversation, à la connexion puis à chaque changement. */
  'scheduled:list': (messages: ScheduledMessageView[]) => void;
  /** Un de vos messages programmés n'a pas pu partir à son heure. */
  'scheduled:failed': (failure: ScheduledFailure) => void;
}

/** Données d'une connexion de chat : l'utilisateur (session) et sa conversation (accès vérifié). */
export interface SocketData extends AuthSocketData {
  conversation: Conversation;
}

/** Un message pas encore vu : de quoi le compter, puis l'oublier à son expiration. */
export interface UnreadMessage {
  id: string;
  /** Date ISO 8601 à laquelle le message disparaît. */
  expiresAt: string;
  /** Il vous mentionne : la conversation l'annonce d'un « @ ». */
  mentioned?: true;
}

/** Les messages pas encore vus d'une conversation, vue par leur destinataire. */
export interface UnreadConversation {
  /** L'ami qui vous a écrit, ou le groupe. */
  conversation: ConversationRef;
  messages: UnreadMessage[];
}

/**
 * Un vocal qui attend d'être écouté, pour la file d'écoute de l'accueil
 * (« Écouter les 7 vocaux en attente ») — à garder synchronisé avec le front
 * (`chat-nextjs/src/features/listen-queue/types.ts`).
 */
export interface UnheardVoice {
  /** L'ami qui l'a envoyé, ou le groupe. */
  conversation: ConversationRef;
  /** Le nom du groupe (« Rando ») ; `null` entre amis. */
  groupName: string | null;
  messageId: string;
  author: ChatUser;
  /** Le fichier audio, sa durée et sa forme d'onde. */
  voice: Attachment & { voice: VoiceMetadata };
  /** Date ISO 8601 de l'envoi. */
  createdAt: string;
  /** Marqué important : il passe en tête de la file. */
  important?: true;
  /** Jusqu'où il a déjà été écouté (0 à 99), pour reprendre là. */
  listenedPercent: number;
}
