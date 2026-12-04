import type { OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AttachmentsService } from '../../attachments/attachments.service';
import { isReactionEmoji } from '../../chat/chat.constants';
import { ChatService } from '../../chat/chat.service';
import type {
  ChatMessage,
  MessageActionAck,
  ServerToClientEvents,
  SocketData,
} from '../../chat/chat.types';
import { CLIENT_ORIGIN } from '../../config';
import { QuietModeService } from '../../quiet-mode/quiet-mode.service';
import {
  ConversationAccessService,
  rightsIn,
} from '../../social/conversation-access.service';
import { isCutOff, restrictionError } from '../../social/group-rights';
import { SocialGateway } from '../../social/social.gateway';
import { userRoom } from '../../social/social.utils';
import { recipientsOf, targetForOthers } from '../../chat/message-audience';
import { TalkieService } from '../talkie.service';
import { END_GRACE_MS, MAX_PAUSE_MS } from './together.constants';
import { TogetherService, type Listening } from './together.service';
import type {
  TogetherEndedEvent,
  TogetherEvent,
  TogetherStartAck,
} from './together.types';

type TogetherServer = Server<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
type TogetherSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** Même forme que les ids de message générés par le client. */
const MESSAGE_ID = /^[\w-]{1,64}$/;

const refuse = (error: string): TogetherStartAck => ({ ok: false, error });

/** Ce que les clients savent d'une écoute : sans ses compteurs internes. */
function toEvent({
  id,
  messageId,
  by,
  startsAt,
  durationMs,
  pausedElapsedMs,
}: Listening): TogetherEvent {
  return { id, messageId, by, startsAt, durationMs, pausedElapsedMs };
}

/**
 * Pourquoi ce message ne peut pas être lancé pour tous ; `null` s'il le peut.
 * Seul un vocal envoyé « à écouter ensemble », encore scellé et encore là,
 * se lance — une seule fois : ensuite, c'est un vocal comme les autres.
 */
function launchError(message: ChatMessage | undefined, now: number) {
  if (!message || message.deletedBy || Date.parse(message.expiresAt) <= now) {
    return 'Ce vocal a disparu';
  }
  if (!message.premiere) {
    return 'Seul un vocal envoyé « à écouter ensemble » se lance pour tous';
  }
  if (message.premiere.releasedAt) {
    return "Déjà lancé : ce vocal s'écoute désormais normalement";
  }
  return null;
}

/**
 * Écouter ensemble : dans un groupe, un vocal envoyé avec cette intention
 * démarre au même instant chez tous ceux qui ont la conversation ouverte, et
 * les réactions s'envolent en direct.
 *
 * Bâti sur le talkie-walkie (même canal : une seule chose en direct à la
 * fois, mêmes droits, mêmes heures calmes), mais sans relayer le moindre
 * son : chacun lit le fichier du vocal, qu'il a déjà. Le serveur ne donne
 * que le top départ, en son heure ; les clients s'y calent grâce à
 * `time:sync`.
 *
 * Le vocal arrive scellé : personne ne peut l'écouter (son fichier n'est
 * pas servi) tant que son auteur ne l'a pas lancé. Le lancer le libère pour
 * tous, à l'instant même où l'écoute part ; s'il ne veut plus attendre, son
 * auteur peut aussi le libérer sans écoute. Dans les deux cas, une seule
 * fois : ensuite, c'est un vocal ordinaire, que chacun écoute à son rythme.
 */
@WebSocketGateway({ cors: { origin: CLIENT_ORIGIN, credentials: true } })
export class TogetherGateway implements OnGatewayConnection, OnModuleDestroy {
  // `!` : assigné par Nest après la construction (`@WebSocketServer`).
  @WebSocketServer()
  private readonly server!: TogetherServer;
  /** Fin programmée de chaque écoute (par conversation). */
  private readonly endTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly together: TogetherService,
    private readonly talkie: TalkieService,
    private readonly chatService: ChatService,
    private readonly conversationAccess: ConversationAccessService,
    private readonly quietMode: QuietModeService,
    private readonly attachmentsService: AttachmentsService,
    private readonly socialGateway: SocialGateway,
  ) {}

  onModuleDestroy() {
    this.endTimers.forEach((timer) => clearTimeout(timer));
  }

  /** Arrivé pendant une écoute : on la rejoint en cours de route — sauf en heures calmes. */
  async handleConnection(client: TogetherSocket) {
    const { user, conversation } = client.data;
    const listening = this.together.current(conversation.key);
    if (!listening || listening.quietUserIds.includes(user.id)) return;

    if (await this.quietMode.isQuiet(user.id)) {
      listening.quietUserIds.push(user.id);
      return;
    }
    // Toujours la même écoute (l'attente a pu durer) : on l'annonce.
    if (this.together.current(conversation.key) === listening) {
      client.emit('together:started', toEvent(listening));
    }
  }

  /**
   * L'heure du serveur, pour que chaque client mesure l'écart avec la sienne
   * (comme NTP, en plus simple) et démarre au bon instant.
   */
  @SubscribeMessage('time:sync')
  handleTimeSync(): number {
    return Date.now();
  }

  /** L'auteur lance pour tous son vocal scellé : il est libéré, et l'écoute part. */
  @SubscribeMessage('together:start')
  async handleStart(
    @ConnectedSocket() client: TogetherSocket,
    @MessageBody() payload: unknown,
  ): Promise<TogetherStartAck> {
    const { messageId } = (payload ?? {}) as Record<string, unknown>;
    if (typeof messageId !== 'string' || !MESSAGE_ID.test(messageId)) {
      return refuse('Vocal introuvable');
    }

    const { user, conversation } = client.data;
    if (conversation.type !== 'group') {
      return refuse("L'écoute ensemble se lance dans un groupe");
    }
    // Les droits ont pu changer depuis la connexion : ils sont relus en base.
    const rights = await this.conversationAccess.rights(user.id, conversation);
    const forbidden = rights
      ? restrictionError(rights, ['voice'])
      : "Vous n'avez plus accès à cette conversation";
    if (forbidden) return refuse(forbidden);

    const now = Date.now();
    // Ce que l'utilisateur voit lui-même de la conversation (son compte à rebours compris).
    const message = this.chatService
      .find(conversation.key)
      ?.historyFor(user.id, now)
      .find((item) => item.id === messageId);
    const error = launchError(message, now);
    if (error || !message?.premiere)
      return refuse(error ?? 'Ce vocal a disparu');
    // La surprise appartient à son auteur : lui seul la lance.
    if (message.author.id !== user.id) {
      return refuse(`Seul ${message.author.name} peut le lancer pour tous`);
    }

    const present = this.chatService
      .getOnlineUsers(conversation.key)
      .filter((listener) => listener.id !== user.id);
    if (present.length === 0) {
      return refuse("Personne d'autre n'a la conversation ouverte");
    }
    const quietUserIds = await this.quietMode.quietUserIds(
      present.map((listener) => listener.id),
    );
    if (quietUserIds.length === present.length) {
      return refuse('Ceux qui sont là sont en heures calmes');
    }

    // Une seule chose en direct à la fois : une voix, ou une écoute.
    const talk = this.talkie.current(conversation.key);
    if (talk) return refuse(`${talk.user.name} parle en direct`);
    if (this.together.current(conversation.key)) {
      return refuse('Une écoute ensemble est déjà en cours');
    }

    // Le vocal est libéré pour tous, à l'instant même du lancement.
    const released = this.release(client, messageId);
    if (!released.ok) return refuse(released.error);
    const listening = this.together.start(conversation.key, {
      messageId,
      by: user,
      durationMs: message.premiere.durationMs,
      quietUserIds,
    });
    if (!listening) return refuse('Une écoute ensemble est déjà en cours');

    this.scheduleEnd(conversation.key, listening);
    // Tout le monde, lanceur compris (ses autres onglets aussi), sauf les heures calmes.
    this.toAudience(conversation.key, listening).emit(
      'together:started',
      toEvent(listening),
    );
    return { ok: true, session: toEvent(listening) };
  }

  /**
   * Une réaction pendant l'écoute : elle s'envole chez les autres (le client
   * l'affiche déjà chez soi), et devient une réaction au moment du vocal
   * quand c'est permis (jamais sur son propre vocal).
   */
  @SubscribeMessage('together:react')
  handleReact(
    @ConnectedSocket() client: TogetherSocket,
    @MessageBody() payload: unknown,
  ) {
    const { emoji } = (payload ?? {}) as Record<string, unknown>;
    if (!isReactionEmoji(emoji)) return;

    const { user, conversation } = client.data;
    const listening = this.together.current(conversation.key);
    if (!listening || listening.quietUserIds.includes(user.id)) return;
    // Amis bloqués, groupe verrouillé : même une réaction ne passe pas.
    if (isCutOff(rightsIn(conversation, user.id))) return;
    if (!this.together.allowReaction(listening, user.id)) return;

    const atMs = this.together.positionAt(listening);
    client
      .to(conversation.key)
      .except(listening.quietUserIds.map(userRoom))
      .emit('together:reaction', { id: listening.id, user, emoji, atMs });

    const moment = this.together.momentToKeep(listening, user.id, atMs);
    if (moment === null) return;
    const reactions = this.chatService
      .find(conversation.key)
      ?.setReaction(listening.messageId, user, emoji, moment);
    if (reactions) {
      this.server.to(conversation.key).emit('message:reactions', {
        messageId: listening.messageId,
        reactions,
      });
    }
  }

  /**
   * Libère son vocal scellé sans écoute ensemble (personne n'est là, ou on
   * ne veut plus attendre) : chacun l'écoutera quand il voudra.
   */
  @SubscribeMessage('together:release')
  async handleRelease(
    @ConnectedSocket() client: TogetherSocket,
    @MessageBody() payload: unknown,
  ): Promise<MessageActionAck> {
    const { messageId } = (payload ?? {}) as Record<string, unknown>;
    if (typeof messageId !== 'string' || !MESSAGE_ID.test(messageId)) {
      return { ok: false, error: 'Vocal introuvable' };
    }

    const { user, conversation } = client.data;
    const rights = await this.conversationAccess.rights(user.id, conversation);
    const forbidden = rights
      ? restrictionError(rights, ['voice'])
      : "Vous n'avez plus accès à cette conversation";
    if (forbidden) return { ok: false, error: forbidden };

    return this.release(client, messageId);
  }

  /**
   * L'émetteur annule l'écoute : elle s'arrête pour tous, et son vocal
   * disparaît de la conversation, fichier compris — comme jamais envoyé.
   */
  @SubscribeMessage('together:cancel')
  handleCancel(@ConnectedSocket() client: TogetherSocket): MessageActionAck {
    const listening = this.ownListening(client);
    if (!listening) {
      return {
        ok: false,
        error: "Seul l'émetteur du vocal peut annuler l'écoute",
      };
    }

    const { user, conversation } = client.data;
    this.finish(conversation.key, listening.id, 'cancelled');

    const withdrawn = this.chatService
      .find(conversation.key)
      ?.withdrawPremiere(listening.messageId, user);
    // Déjà disparu (expiré, supprimé) : l'écoute est annulée, c'est l'essentiel.
    if (!withdrawn?.ok) return { ok: true };

    void this.attachmentsService.discard(withdrawn.attachments);
    this.server
      .to(conversation.key)
      .emit('message:unsent', { messageId: listening.messageId });
    // Ceux qui n'ont pas la conversation ouverte : la pastille se décompte.
    const target = targetForOthers(conversation, user.id);
    if (target) {
      this.socialGateway.notifyMessageRemoved(
        recipientsOf(conversation, user.id),
        { conversation: target, messageId: listening.messageId },
      );
    }
    return { ok: true };
  }

  /**
   * Met en pause ou reprend pour tous — seul l'émetteur du vocal pilote sa
   * lecture : la nouvelle horloge partagée arrive à chacun, qui s'y cale.
   */
  @SubscribeMessage('together:toggle-pause')
  handleTogglePause(@ConnectedSocket() client: TogetherSocket) {
    const listening = this.ownListening(client);
    if (!listening || !this.together.togglePause(listening)) return;

    this.announceUpdate(client.data.conversation.key, listening);
  }

  /**
   * Place le vocal ailleurs pour tous (revenir en arrière, sauter un
   * passage) — seul l'émetteur du vocal ; la pause est conservée.
   */
  @SubscribeMessage('together:seek')
  handleSeek(
    @ConnectedSocket() client: TogetherSocket,
    @MessageBody() payload: unknown,
  ) {
    const { atMs } = (payload ?? {}) as Record<string, unknown>;
    if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return;

    const listening = this.ownListening(client);
    if (!listening || !this.together.seek(listening, atMs)) return;

    this.announceUpdate(client.data.conversation.key, listening);
  }

  /** La nouvelle horloge partagée : fin reprogrammée, et annoncée à tous. */
  private announceUpdate(key: string, listening: Listening) {
    this.scheduleEnd(key, listening);
    this.toAudience(key, listening).emit(
      'together:updated',
      toEvent(listening),
    );
  }

  /**
   * L'écoute en cours, si c'est celle de l'émetteur du vocal : lui seul
   * l'a lancée, lui seul la pilote (pause, reprise, retour) ou l'annule.
   */
  private ownListening(client: TogetherSocket): Listening | null {
    const { user, conversation } = client.data;
    const listening = this.together.current(conversation.key);
    return listening?.by.id === user.id ? listening : null;
  }

  /**
   * Le vocal scellé rejoint son message : son fichier est de nouveau servi,
   * et le message mis à jour arrive chez tous (heures calmes comprises).
   */
  private release(client: TogetherSocket, messageId: string): MessageActionAck {
    const { user, conversation } = client.data;
    const result = this.chatService
      .find(conversation.key)
      ?.releasePremiere(messageId, user);
    if (!result) return { ok: false, error: 'Ce vocal a déjà disparu' };
    if (!result.ok) return result;

    this.attachmentsService.unseal(result.attachments);
    this.server.to(conversation.key).emit('message:updated', result.message);
    return { ok: true };
  }

  /** Clôt l'écoute et prévient tous ceux qui l'entendaient. */
  private finish(
    key: string,
    id: string,
    reason: TogetherEndedEvent['reason'],
  ) {
    const listening = this.together.end(key, id);
    if (!listening) return;

    clearTimeout(this.endTimers.get(key));
    this.endTimers.delete(key);
    this.toAudience(key, listening).emit('together:ended', { id, reason });
  }

  /**
   * Le vocal fini (avec une marge), l'écoute se clôt d'elle-même, même sans
   * personne ; en pause, elle se clôt si la pause s'éternise. Reprogrammée à
   * chaque pause, reprise ou déplacement.
   */
  private scheduleEnd(key: string, listening: Listening) {
    clearTimeout(this.endTimers.get(key));
    const delay =
      listening.pausedElapsedMs === null
        ? listening.startsAt + listening.durationMs + END_GRACE_MS - Date.now()
        : MAX_PAUSE_MS;
    const timer = setTimeout(() => {
      this.endTimers.delete(key);
      this.finish(key, listening.id, 'finished');
    }, delay);
    timer.unref();
    this.endTimers.set(key, timer);
  }

  /** Toutes les connexions de la conversation, sauf celles des personnes en heures calmes. */
  private toAudience(key: string, listening: Listening) {
    return this.server.to(key).except(listening.quietUserIds.map(userRoom));
  }
}
