import {
  EXTEND_VOICE_GRACE_MS,
  EXTEND_VOICE_WINDOW_MS,
  MESSAGE_TTL_MS,
  type ReactionEmoji,
  UNSEEN_MESSAGE_TTL_MS,
} from './chat.constants';
import type { Attachment } from '../attachments/attachment.types';
import type {
  ChatMessage,
  ChatUser,
  Reaction,
  ReadReceipt,
} from './chat.types';
import { applyReaction, canReact, withoutMoments } from './reactions';
import { isMomentOf, voiceDurationOf } from './replies';
import {
  hasAnswered,
  roundTableFor,
  type RoundTableReply,
  type RoundTableRequest,
  toAnswer,
} from './round-table';
import { viewOnceItems } from './view-once';

const HISTORY_LIMIT = 200;

/**
 * Un vocal à écouter ensemble, avant son lancement : le message ne garde que
 * sa durée et sa forme d'onde, le fichier reste au serveur.
 */
function premiereOf(attachments: Attachment[]): Partial<ChatMessage> {
  const voice = attachments.find((attachment) => attachment.voice)?.voice;
  if (!voice) return {};
  return {
    attachments: [],
    premiere: { durationMs: voice.durationMs, waveform: voice.waveform },
  };
}

/** Résultat d'un changement demandé par l'auteur : refusé, avec la raison. */
export type AuthorChange<T> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_FOUND = 'Ce message a déjà disparu';
const NOT_YOURS = 'Vous ne pouvez changer que vos propres messages';
const ALREADY_SEEN =
  'Ce message a déjà été vu : il ne peut plus être modifié ni supprimé';
const ALREADY_HEARD = 'Ce vocal a déjà été écouté : la suite part à part';

export type NewMessage = Omit<
  ChatMessage,
  | 'seq'
  | 'expiresAt'
  | 'countdown'
  | 'listenedBy'
  | 'listenProgress'
  | 'reactions'
  | 'viewOnce'
  | 'premiere'
  | 'roundTable'
>;

/** Ce que le serveur garde pour lui d'un message à vue unique. */
interface ViewOnceSecret {
  /** Le vrai texte, jamais diffusé (vide pour des pièces jointes). */
  content: string;
  /** Les vraies pièces jointes, jamais diffusées. */
  attachments: Attachment[];
  /** Ceux qui peuvent l'ouvrir (une fois) : les membres, sauf son auteur (sans limite), à l'envoi. */
  recipientIds: ReadonlySet<string>;
}

/**
 * Un compte à rebours a changé : le message à rediffuser, et ses fichiers
 * (vue unique comprise) à caler sur sa nouvelle échéance.
 */
export interface CountdownChange {
  message: ChatMessage;
  attachments: Attachment[];
}

/** Options d'un nouveau message. */
interface NewMessageOptions {
  /** Ceux qui doivent le voir (les membres à l'envoi) ; son auteur en est écarté. */
  recipientIds: readonly string[];
  /**
   * Vue unique : chaque destinataire l'ouvrira une fois. Son texte ou ses
   * pièces jointes restent alors ici, seule leur annonce est diffusée.
   */
  viewOnce?: boolean;
  /**
   * Vocal à écouter ensemble : son fichier reste ici, scellé, jusqu’à ce que
   * son auteur le lance pour tous (`releasePremiere`).
   */
  together?: boolean;
  /** Tour de table : le vocal est une question posée au groupe, à laquelle chacun répond. */
  roundTable?: RoundTableRequest | null;
}

/** Une réponse à un tour de table, refusée (avec la raison) ou enregistrée. */
export type RoundTableAnswering =
  { ok: true; message: ChatMessage } | { ok: false; error: string };

/** Résultat de l'ouverture d'un message à vue unique. */
export type ViewOnceOpening =
  | {
      ok: true;
      /** Son texte (vide pour des pièces jointes). */
      content: string;
      attachments: Attachment[];
      /** Son auteur le rouvre : rien n'est compté, rien n'est annoncé aux autres. */
      isAuthor: boolean;
    }
  | { ok: false; error: string };

/**
 * Messages d'une conversation, en mémoire uniquement : rien n'est jamais
 * écrit en base ni sur disque. Chaque message attend ses destinataires, puis
 * disparaît, pour chacun, une heure après qu'il l'a vu.
 */
export class ConversationStore {
  private messages: ChatMessage[] = [];
  /** Texte ou pièces jointes des messages à vue unique, par id de message. */
  private readonly viewOnceSecrets = new Map<string, ViewOnceSecret>();
  /** Fichier des vocaux à écouter ensemble, pas encore lancés, par id de message. */
  private readonly premiereSecrets = new Map<string, Attachment[]>();
  /**
   * Contenu des réponses aux tours de table (vocal ou texte), par id de
   * message puis par auteur : jamais diffusé tel quel (voir `viewFor`).
   */
  private readonly roundTableReplies = new Map<
    string,
    Map<string, RoundTableReply>
  >();
  private readonly receipts = new Map<string, ReadReceipt>();
  private lastSeq = 0;

  getHistory(): ChatMessage[] {
    return [...this.messages];
  }

  /**
   * L'historique tel que le voit `viewerId` : sans les messages dont son
   * heure est passée, et les réponses des tours de table auxquels il a répondu.
   */
  historyFor(viewerId: string, now = Date.now()): ChatMessage[] {
    return this.messages
      .filter((message) => {
        const endsAt = message.countdown.endsAt[viewerId];
        return endsAt === undefined || Date.parse(endsAt) > now;
      })
      .map((message) => this.viewFor(message, viewerId));
  }

  /**
   * Le message tel que le voit `viewerId`. Un tour de table ne lui livre le
   * vocal des réponses qu'une fois qu'il a répondu lui-même ; le reste est
   * le même pour tous.
   */
  viewFor(message: ChatMessage, viewerId: string): ChatMessage {
    if (!message.roundTable) return message;
    return {
      ...message,
      roundTable: roundTableFor(
        message.roundTable,
        viewerId,
        this.roundTableReplies.get(message.id),
      ),
    };
  }

  /**
   * `user` répond au tour de table, d'un vocal ou par écrit (`reply`), une
   * fois. Il découvre alors les réponses des autres (voir `viewFor`).
   */
  answerRoundTable(
    messageId: string,
    user: ChatUser,
    reply: RoundTableReply,
    now = Date.now(),
  ): RoundTableAnswering {
    const message = this.find(messageId);
    const roundTable = message?.roundTable;
    if (!message || !roundTable || message.deletedBy) {
      return { ok: false, error: 'Ce tour de table est terminé' };
    }
    const endsAt = message.countdown.endsAt[user.id];
    if (
      Date.parse(message.expiresAt) <= now ||
      (endsAt !== undefined && Date.parse(endsAt) <= now)
    ) {
      return { ok: false, error: 'Ce tour de table est terminé' };
    }
    if (hasAnswered(roundTable, user.id)) {
      return { ok: false, error: 'Vous avez déjà répondu' };
    }
    roundTable.answers.push(toAnswer(user, reply, new Date(now).toISOString()));
    const replies =
      this.roundTableReplies.get(messageId) ??
      new Map<string, RoundTableReply>();
    replies.set(user.id, reply);
    this.roundTableReplies.set(messageId, replies);
    return { ok: true, message };
  }

  /**
   * Les messages que `userId` attend encore de voir (ses non-lus) : ni
   * supprimés, ni expirés. Ses propres messages n'en font jamais partie.
   */
  unseenBy(userId: string, now = Date.now()): ChatMessage[] {
    return this.messages.filter(
      (message) =>
        !message.deletedBy &&
        Date.parse(message.expiresAt) > now &&
        message.countdown.waitingFor.includes(userId),
    );
  }

  isEmpty(): boolean {
    return this.messages.length === 0;
  }

  /** Retire les messages expirés ; `true` si la conversation n'en contient plus aucun. */
  pruneExpired(now = Date.now()): boolean {
    this.messages = this.messages.filter((message) => {
      const isAlive = Date.parse(message.expiresAt) > now;
      if (!isAlive) this.forgetSecrets(message.id);
      return isAlive;
    });
    return this.isEmpty();
  }

  find(messageId: string): ChatMessage | undefined {
    return this.messages.find((item) => item.id === messageId);
  }

  /**
   * Ajoute un message et lui attribue son numéro d'ordre et son compte à
   * rebours, qui attend ses destinataires. Idempotent : un message déjà reçu
   * (même id, ex. renvoi après un timeout) est retourné tel quel avec
   * `isNew: false`.
   */
  addMessage(
    input: NewMessage,
    {
      recipientIds,
      viewOnce = false,
      together = false,
      roundTable = null,
    }: NewMessageOptions,
  ): { message: ChatMessage; isNew: boolean } {
    const existing = this.find(input.id);
    if (existing) return { message: existing, isNew: false };

    const waitingFor = [...new Set(recipientIds)].filter(
      (id) => id !== input.author.id,
    );
    // Personne à attendre (seul dans le groupe) : son heure part tout de suite.
    const lifetimeMs =
      waitingFor.length > 0 ? UNSEEN_MESSAGE_TTL_MS : MESSAGE_TTL_MS;

    const message: ChatMessage = {
      ...input,
      ...(viewOnce && {
        content: '',
        attachments: [],
        viewOnce: {
          items: viewOnceItems(input.content, input.attachments),
          openedBy: [],
        },
      }),
      ...(together && premiereOf(input.attachments)),
      ...(roundTable && {
        roundTable: { question: roundTable.question, answers: [] },
      }),
      seq: ++this.lastSeq,
      expiresAt: new Date(
        Date.parse(input.createdAt) + lifetimeMs,
      ).toISOString(),
      countdown: { waitingFor, endsAt: {} },
      listenedBy: [],
      listenProgress: [],
      reactions: [],
    };
    this.messages.push(message);
    if (viewOnce) {
      this.viewOnceSecrets.set(message.id, {
        content: input.content,
        attachments: input.attachments,
        recipientIds: new Set(waitingFor),
      });
    }
    if (together) this.premiereSecrets.set(message.id, input.attachments);
    if (this.messages.length > HISTORY_LIMIT) {
      const oldest = this.messages.shift();
      if (oldest) this.forgetSecrets(oldest.id);
    }

    return { message, isNew: true };
  }

  /**
   * `user` a vu à l'écran tous les messages jusqu'à `upToSeq` : pour ceux qui
   * l'attendaient, son heure commence maintenant. Sans effet sur ceux qu'il a
   * déjà vus (l'heure ne repart jamais de zéro) ni sur les siens.
   */
  markSeen(userId: string, upToSeq: number, now = Date.now()) {
    const changes: CountdownChange[] = [];
    for (const message of this.messages) {
      if (message.seq > upToSeq) break;
      const change = this.startCountdown(message, userId, now);
      if (change) changes.push(change);
    }
    return changes;
  }

  /**
   * `user` a vu ce seul message, sans ouvrir la conversation (un vocal écouté
   * depuis l'accueil) : son heure commence, pour lui. Les autres messages
   * l'attendent toujours.
   */
  markMessageSeen(
    userId: string,
    messageId: string,
    now = Date.now(),
  ): CountdownChange[] {
    const message = this.find(messageId);
    const change = message && this.startCountdown(message, userId, now);
    return change ? [change] : [];
  }

  /** L'heure de `userId` démarre pour ce message, s'il l'attendait encore. */
  private startCountdown(
    message: ChatMessage,
    userId: string,
    now: number,
  ): CountdownChange | null {
    const { waitingFor, endsAt } = message.countdown;
    if (!waitingFor.includes(userId)) return null;

    message.countdown = {
      waitingFor: waitingFor.filter((id) => id !== userId),
      endsAt: {
        ...endsAt,
        [userId]: new Date(now + MESSAGE_TTL_MS).toISOString(),
      },
    };
    return this.settleExpiry(message, now);
  }

  /**
   * Les vocaux que `userId` n'a pas encore écoutés jusqu'au bout, du plus
   * ancien au plus récent : ceux qui lui ont été envoyés (destinataire à
   * l'envoi), encore là pour lui, ni supprimés, ni à vue unique (ils
   * s'ouvrent à part), ni scellés (à écouter ensemble, pas encore lancés).
   */
  unheardVoicesBy(userId: string, now = Date.now()): ChatMessage[] {
    return this.historyFor(userId, now).filter(
      ({
        author,
        attachments,
        countdown,
        listenedBy,
        deletedBy,
        viewOnce,
        expiresAt,
      }) =>
        !deletedBy &&
        !viewOnce &&
        author.id !== userId &&
        Date.parse(expiresAt) > now &&
        (countdown.waitingFor.includes(userId) || userId in countdown.endsAt) &&
        attachments.some((attachment) => attachment.voice) &&
        !listenedBy.some((listener) => listener.id === userId),
    );
  }

  /**
   * Les membres ont changé : on n'attend plus ceux qui sont partis, qui ne
   * verront jamais ces messages.
   */
  retainRecipients(memberIds: readonly string[], now = Date.now()) {
    const members = new Set(memberIds);
    const changes: CountdownChange[] = [];

    for (const message of this.messages) {
      const { waitingFor } = message.countdown;
      const kept = waitingFor.filter((id) => members.has(id));
      if (kept.length === waitingFor.length) continue;

      message.countdown = { ...message.countdown, waitingFor: kept };
      changes.push(this.settleExpiry(message, now));
    }
    return changes;
  }

  /**
   * Recale la fin de vie du message sur les heures de ses destinataires : la
   * dernière à finir, une fois que tous l'ont vu. Tant que l'un d'eux
   * l'attend, la limite de garde tient (sans jamais écourter l'heure d'un autre).
   */
  private settleExpiry(message: ChatMessage, now: number): CountdownChange {
    const { waitingFor, endsAt } = message.countdown;
    const ends = Object.values(endsAt).map((date) => Date.parse(date));
    const lastEnd = ends.length > 0 ? Math.max(...ends) : now + MESSAGE_TTL_MS;
    const expiresAt =
      waitingFor.length > 0
        ? Math.max(Date.parse(message.expiresAt), lastEnd)
        : lastEnd;

    message.expiresAt = new Date(expiresAt).toISOString();
    return { message, attachments: this.attachmentsOf(message) };
  }

  /**
   * Ouvre un message à vue unique. La restriction ne vaut que pour ses
   * destinataires : chacun reçoit son texte ou ses pièces jointes une seule
   * fois. Son auteur, lui, le rouvre à volonté, sans que cela compte comme
   * une ouverture. Le contenu vit donc aussi longtemps que le message.
   */
  openViewOnce(messageId: string, user: ChatUser): ViewOnceOpening {
    const message = this.find(messageId);
    const secret = this.viewOnceSecrets.get(messageId);
    if (!message?.viewOnce || message.deletedBy || !secret) {
      return { ok: false, error: 'Ce contenu a déjà disparu' };
    }
    const content = {
      content: secret.content,
      attachments: secret.attachments,
    };
    if (message.author.id === user.id) {
      return { ok: true, ...content, isAuthor: true };
    }
    if (!secret.recipientIds.has(user.id)) {
      return {
        ok: false,
        error: 'Envoyé avant votre arrivée : il ne vous est pas destiné',
      };
    }
    const { openedBy } = message.viewOnce;
    if (openedBy.some((item) => item.id === user.id)) {
      return { ok: false, error: 'Déjà ouvert : il ne s’ouvre qu’une fois' };
    }

    openedBy.push(user);
    return { ok: true, ...content, isAuthor: false };
  }

  /**
   * L'auteur lance (ou libère) son vocal à écouter ensemble : son fichier
   * rejoint le message, pour tous. Renvoie le message à rediffuser et le
   * fichier à desceller.
   */
  releasePremiere(
    messageId: string,
    author: ChatUser,
    now = Date.now(),
  ): AuthorChange<{ message: ChatMessage; attachments: Attachment[] }> {
    const message = this.find(messageId);
    const attachments = this.premiereSecrets.get(messageId);
    if (!message?.premiere || message.deletedBy || !attachments) {
      return { ok: false, error: 'Ce vocal a déjà été lancé' };
    }
    if (message.author.id !== author.id) {
      return {
        ok: false,
        error: `Seul ${message.author.name} peut le lancer pour tous`,
      };
    }

    this.premiereSecrets.delete(messageId);
    message.attachments = attachments;
    message.premiere = {
      ...message.premiere,
      releasedAt: new Date(now).toISOString(),
    };
    return { ok: true, message, attachments };
  }

  /**
   * Ses pièces jointes, y compris celles gardées ici (vue unique, vocal pas
   * encore lancé, réponses d'un tour de table) : elles vivent et
   * disparaissent avec lui.
   */
  private attachmentsOf(message: ChatMessage): Attachment[] {
    const own =
      this.viewOnceSecrets.get(message.id)?.attachments ??
      this.premiereSecrets.get(message.id) ??
      message.attachments;
    const answerVoices = [
      ...(this.roundTableReplies.get(message.id)?.values() ?? []),
    ].flatMap((reply) => ('voice' in reply ? [reply.voice] : []));
    return [...own, ...answerVoices];
  }

  /** Le message n'est plus : ce qu'on gardait pour lui non plus. */
  private forgetSecrets(messageId: string) {
    this.viewOnceSecrets.delete(messageId);
    this.premiereSecrets.delete(messageId);
    this.roundTableReplies.delete(messageId);
  }

  /**
   * Note qu'un participant a écouté un message vocal. Sans effet (`false`) si
   * le message n'est pas un vocal, si c'est son auteur, ou si c'est déjà noté.
   */
  markListened(messageId: string, user: ChatUser): boolean {
    const message = this.findVoiceOfOthers(messageId, user);
    if (
      !message ||
      message.listenedBy.some((listener) => listener.id === user.id)
    ) {
      return false;
    }

    message.listenedBy.push(user);
    return true;
  }

  /**
   * Note jusqu'où un participant a écouté un vocal (`percent`, entier de 0 à 100).
   * La progression ne recule jamais : retourne `true` seulement si elle avance.
   * La toute première est toujours notée, même à 0 % : l'écoute a commencé, et
   * le vocal ne peut plus être complété par son auteur.
   */
  updateListenProgress(
    messageId: string,
    user: ChatUser,
    percent: number,
  ): boolean {
    const message = this.findVoiceOfOthers(messageId, user);
    if (!message) return false;

    const entry = message.listenProgress.find(
      (item) => item.user.id === user.id,
    );
    if (entry && percent <= entry.percent) return false;

    if (entry) entry.percent = percent;
    else message.listenProgress.push({ user, percent });
    return true;
  }

  /**
   * Pose, remplace ou retire (`null`) la réaction de `user` sur tout le
   * message ou, avec `atMs`, sur ce moment précis de son vocal (« 🔥 à
   * 0:42 ») — un participant peut réagir à plusieurs moments (`reactions.ts`).
   * Retourne les réactions à jour, ou `null` si rien n'a changé (ou si le
   * moment n'existe pas dans le vocal).
   */
  setReaction(
    messageId: string,
    user: ChatUser,
    emoji: ReactionEmoji | null,
    atMs?: number,
  ): Reaction[] | null {
    const message = this.messages.find((item) => item.id === messageId);
    if (!message || !canReact(message, user.id)) return null;
    if (atMs !== undefined && !isMomentOf(message, atMs)) return null;

    const reactions = applyReaction(message.reactions, user, emoji, atMs);
    if (reactions) message.reactions = reactions;
    return reactions;
  }

  /**
   * L'auteur corrige le texte de son message, tant que personne d'autre ne
   * l'a vu. Vider le texte n'est permis que s'il reste des pièces jointes.
   */
  editMessage(
    messageId: string,
    author: ChatUser,
    content: string,
    /** Les mentions du texte corrigé, déjà vérifiées (`parseMentions`). */
    mentions: ChatUser[],
  ): AuthorChange<{ message: ChatMessage; changed: boolean }> {
    const found = this.findChangeable(messageId, author);
    if (!found.ok) return found;
    const { message } = found;

    if (message.viewOnce) {
      return { ok: false, error: 'Un message à vue unique ne se modifie pas' };
    }
    if (message.roundTable) {
      return { ok: false, error: 'Un tour de table ne se modifie pas' };
    }
    if (content === message.content)
      return { ok: true, message, changed: false };
    if (!content && message.attachments.length === 0) {
      return {
        ok: false,
        error: 'Un message ne peut pas être vide : supprimez-le plutôt',
      };
    }
    message.content = content;
    if (mentions.length > 0) message.mentions = mentions;
    else delete message.mentions;
    message.editedAt = new Date().toISOString();
    return { ok: true, message, changed: true };
  }

  /**
   * L'auteur retire son message, tant que personne d'autre ne l'a vu : il
   * disparaît sans laisser de trace. Renvoie ses pièces jointes, à effacer.
   */
  unsendMessage(
    messageId: string,
    author: ChatUser,
  ): AuthorChange<{ attachments: Attachment[] }> {
    const found = this.findChangeable(messageId, author);
    if (!found.ok) return found;

    const attachments = this.attachmentsOf(found.message);
    this.messages = this.messages.filter((item) => item.id !== messageId);
    this.forgetSecrets(messageId);
    return { ok: true, attachments };
  }

  /**
   * L'auteur annule l'écoute ensemble de son vocal : le message disparaît
   * sans laisser de trace, même déjà entendu (c'est l'écoute qu'il retire).
   * Réservé aux vocaux « à écouter ensemble ». Renvoie ses pièces jointes, à effacer.
   */
  withdrawPremiere(
    messageId: string,
    author: ChatUser,
  ): AuthorChange<{ attachments: Attachment[] }> {
    const message = this.find(messageId);
    if (!message?.premiere || message.deletedBy) {
      return { ok: false, error: 'Ce vocal a déjà disparu' };
    }
    if (message.author.id !== author.id) return { ok: false, error: NOT_YOURS };

    const attachments = this.attachmentsOf(message);
    this.messages = this.messages.filter((item) => item.id !== messageId);
    this.forgetSecrets(messageId);
    return { ok: true, attachments };
  }

  /**
   * L'auteur retire une pièce jointe (photo, fichier, vocal) de son message,
   * tant que personne d'autre ne l'a vu. S'il ne reste plus rien, le message
   * disparaît (`message: null`).
   */
  removeAttachment(
    messageId: string,
    attachmentId: string,
    author: ChatUser,
  ): AuthorChange<{ attachment: Attachment; message: ChatMessage | null }> {
    const found = this.findChangeable(messageId, author);
    if (!found.ok) return found;
    const { message } = found;
    // Sa question, c'est son vocal : on retire le tour de table entier, ou rien.
    if (message.roundTable) {
      return { ok: false, error: 'Retirez plutôt le tour de table entier' };
    }

    const attachment = message.attachments.find(
      (item) => item.id === attachmentId,
    );
    if (!attachment) {
      return { ok: false, error: 'Cette pièce jointe a déjà disparu' };
    }
    message.attachments = message.attachments.filter(
      (item) => item.id !== attachmentId,
    );
    if (!message.content && message.attachments.length === 0) {
      this.messages = this.messages.filter((item) => item.id !== messageId);
      return { ok: true, attachment, message: null };
    }
    // Plus de vocal : ses moments disparaissent, chacun garde une réaction au message.
    if (voiceDurationOf(message) === null) {
      message.reactions = withoutMoments(message.reactions);
    }
    message.editedAt = new Date().toISOString();
    return { ok: true, attachment, message };
  }

  /**
   * L'auteur complète son vocal (« on a oublié quelque chose ») : le fichier
   * est remplacé par la version complète, enregistrée à la suite. Le message
   * garde son id, sa place et son heure ; le destinataire n'en reçoit qu'un.
   * Permis tant que personne ne l'a écouté, même en partie (un vocal affiché
   * mais pas encore écouté peut encore grandir). Renvoie l'ancien fichier, à effacer.
   *
   * Et seulement juste après son envoi : on commence la suite dans les
   * `EXTEND_VOICE_WINDOW_MS` qui suivent la dernière version, puis on a le
   * temps de l'enregistrer (la durée ajoutée) et de l'envoyer
   * (`EXTEND_VOICE_GRACE_MS`). Vérifié ici, sur les heures du serveur : un
   * client modifié ne peut pas réécrire, des heures plus tard, un vocal resté
   * à sa place d'origine.
   */
  extendVoice(
    messageId: string,
    author: ChatUser,
    voice: Attachment,
    now = Date.now(),
  ): AuthorChange<{ message: ChatMessage; previous: Attachment }> {
    const message = this.messages.find((item) => item.id === messageId);
    if (!message || message.deletedBy || message.call) {
      return { ok: false, error: NOT_FOUND };
    }
    if (message.author.id !== author.id) return { ok: false, error: NOT_YOURS };

    const [previous] = message.attachments;
    // Un vocal à écouter ensemble ne se complète pas : on l'a lancé tel quel.
    const isPlainVoice =
      !message.viewOnce &&
      !message.premiere &&
      !message.roundTable &&
      !message.content &&
      message.attachments.length === 1;
    if (!isPlainVoice || !previous.voice || !voice.voice) {
      return { ok: false, error: 'Seul un vocal peut être complété' };
    }
    if (message.listenedBy.length > 0 || message.listenProgress.length > 0) {
      return { ok: false, error: ALREADY_HEARD };
    }
    // La version complète contient la première : elle ne peut pas être plus courte.
    if (voice.voice.durationMs < previous.voice.durationMs) {
      return { ok: false, error: 'Ce vocal ne complète pas le précédent' };
    }
    const lastVersionAt = Date.parse(message.editedAt ?? message.createdAt);
    const addedMs = voice.voice.durationMs - previous.voice.durationMs;
    const deadline =
      lastVersionAt + EXTEND_VOICE_WINDOW_MS + addedMs + EXTEND_VOICE_GRACE_MS;
    if (now > deadline) {
      return { ok: false, error: 'Trop tard pour compléter ce vocal' };
    }

    message.attachments = [voice];
    message.editedAt = new Date(now).toISOString();
    return { ok: true, message, previous };
  }

  /**
   * Vu par quelqu'un d'autre que son auteur : lu à l'écran, ou vocal écouté
   * (même en partie). Il fait alors partie de la conversation pour de bon.
   */
  isSeenByOthers(message: ChatMessage): boolean {
    if (
      message.listenedBy.length > 0 ||
      message.listenProgress.length > 0 ||
      (message.viewOnce?.openedBy.length ?? 0) > 0
    ) {
      return true;
    }
    for (const receipt of this.receipts.values()) {
      if (
        receipt.user.id !== message.author.id &&
        receipt.readSeq >= message.seq
      ) {
        return true;
      }
    }
    return false;
  }

  /** Le message de `author` qu'il peut encore changer, ou pourquoi il ne le peut plus. */
  private findChangeable(
    messageId: string,
    author: ChatUser,
  ): AuthorChange<{ message: ChatMessage }> {
    const message = this.messages.find((item) => item.id === messageId);
    if (!message || message.deletedBy || message.call) {
      return { ok: false, error: NOT_FOUND };
    }
    if (message.author.id !== author.id) return { ok: false, error: NOT_YOURS };
    if (this.isSeenByOthers(message)) return { ok: false, error: ALREADY_SEEN };
    return { ok: true, message };
  }

  /**
   * Supprime un message pour tout le monde (modération) : il ne garde que la
   * mention de qui l'a supprimé. Renvoie son auteur et ses pièces jointes (à
   * effacer du disque) ; `null` si le message n'existe pas, est déjà supprimé
   * ou est la trace d'un appel.
   */
  deleteMessage(
    messageId: string,
    by: ChatUser,
  ): { author: ChatUser; attachments: Attachment[] } | null {
    const message = this.messages.find((item) => item.id === messageId);
    if (!message || message.deletedBy || message.call) return null;

    const { author } = message;
    const attachments = this.attachmentsOf(message);
    this.forgetSecrets(messageId);
    Object.assign(message, {
      content: '',
      attachments: [],
      reactions: [],
      listenedBy: [],
      listenProgress: [],
      viewOnce: undefined,
      premiere: undefined,
      roundTable: undefined,
      deletedBy: by,
    } satisfies Partial<ChatMessage>);
    return { author, attachments };
  }

  /** Vrai si `user` peut signaler l'écoute en cours de ce message (un vocal d'un autre). */
  canListen(messageId: string, user: ChatUser): boolean {
    return this.findVoiceOfOthers(messageId, user) !== undefined;
  }

  private findVoiceOfOthers(messageId: string, user: ChatUser) {
    const message = this.messages.find((item) => item.id === messageId);
    const isVoice = message?.attachments.some((attachment) => attachment.voice);
    return isVoice && message?.author.id !== user.id ? message : undefined;
  }

  getReceipts(): ReadReceipt[] {
    return [...this.receipts.values()];
  }

  /**
   * Fait avancer les curseurs de réception / lecture d'un utilisateur. Ils ne
   * reculent jamais, ne dépassent pas le dernier message, et un message lu est
   * forcément reçu. Retourne l'accusé mis à jour, ou `null` s'il n'a pas changé
   * (rien à diffuser).
   */
  updateReceipt(
    user: ChatUser,
    { deliveredSeq = 0, readSeq = 0 }: Partial<Omit<ReadReceipt, 'user'>>,
  ): ReadReceipt | null {
    const current = this.receipts.get(user.id) ?? {
      user,
      deliveredSeq: 0,
      readSeq: 0,
    };

    const nextReadSeq = Math.min(
      Math.max(current.readSeq, readSeq),
      this.lastSeq,
    );
    const nextDeliveredSeq = Math.min(
      Math.max(current.deliveredSeq, deliveredSeq, nextReadSeq),
      this.lastSeq,
    );

    if (
      nextReadSeq === current.readSeq &&
      nextDeliveredSeq === current.deliveredSeq
    ) {
      return null;
    }

    const receipt: ReadReceipt = {
      user,
      deliveredSeq: nextDeliveredSeq,
      readSeq: nextReadSeq,
    };
    this.receipts.set(user.id, receipt);
    return receipt;
  }
}
