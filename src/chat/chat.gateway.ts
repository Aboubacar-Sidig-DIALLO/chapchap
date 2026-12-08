import type { OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Server, Socket } from 'socket.io';
import { AttachmentsService } from '../attachments/attachments.service';
import { accountEvents } from '../auth/account-events';
import { authenticateSocket, findChatUser } from '../auth/socket-auth';
import { CLIENT_ORIGIN } from '../config';
import {
  type Conversation,
  ConversationAccessService,
  directKeyMembers,
  groupKey,
  parseConversationRef,
  rightsIn,
} from '../social/conversation-access.service';
import {
  actionsOfMessage,
  canModerateMessage,
  DIRECT_RIGHTS,
  isCutOff,
  restrictionError,
} from '../social/group-rights';
import {
  type AccessRevoked,
  SocialEvents,
} from '../social/social-events.service';
import { PresenceService } from '../social/presence.service';
import type { GroupAction, PresenceChange } from '../social/social.types';
import { SocialGateway } from '../social/social.gateway';
import { userRoom } from '../social/social.utils';
import { isReactionEmoji } from './chat.constants';
import { ChatService } from './chat.service';
import type { ConversationStore, CountdownChange } from './conversation-store';
import {
  notifyNewMessage,
  recipientsOf,
  targetForOthers,
} from './message-audience';
import { MAX_MESSAGE_LENGTH, parseMessageDraft } from './message-draft';
import { parseMentions } from './mentions';
import type { MessagePublisher } from './message-publisher';
import { parseReplyTo } from './replies';
import { parseRoundTableReply } from './round-table';
import type {
  ChatMessage,
  ChatUser,
  ConversationInfo,
  MessageActionAck,
  SendMessageAck,
  SendMessagePayload,
  ServerToClientEvents,
  SocketData,
  UserActivity,
  ViewOnceFile,
  ViewOnceOpenAck,
} from './chat.types';
import { VIEW_ONCE_TICKET_TTL_MS, viewOnceKind } from './view-once';

type ChatServer = Server<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
type ChatSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const NO_ACCESS = "Vous n'avez plus accès à cette conversation";

/** Ce que le client sait de sa conversation, dont ses propres droits. */
function conversationInfo(
  conversation: Conversation,
  userId: string,
): ConversationInfo {
  const { type, title, photoUrl } = conversation;
  const rights = rightsIn(conversation, userId) ?? DIRECT_RIGHTS;
  const role = conversation.rolesByUser[userId] ?? 'member';
  const expiresAt = conversation.expiresAt ?? null;
  const scheduledCall = conversation.scheduledCall ?? null;
  return {
    type,
    title,
    photoUrl,
    rights,
    role,
    expiresAt,
    isKept: conversation.keptByIds?.includes(userId) ?? false,
    scheduledCall,
    members: conversation.members,
    rolesByUser: conversation.groupId ? conversation.rolesByUser : {},
  };
}

/** Les ids des mentions déjà posées, plus ceux que le client ajoute (vérifiés ensuite). */
function withPreviousMentions(previous: ChatUser[], added: unknown): unknown[] {
  const ids = previous.map((user) => user.id);
  const extra: unknown[] = Array.isArray(added) ? added : [];
  return [...new Set([...ids, ...extra])];
}

function isUserActivity(value: unknown): value is UserActivity {
  return value === 'typing' || value === 'recording';
}

function isSeq(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isPercent(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  );
}

/**
 * Discussions en temps réel : les conversations entre amis et celles des
 * groupes. Chaque connexion ouvre une seule conversation (sa « salle »),
 * et tout ce qui s'y passe reste dans cette salle.
 */
@WebSocketGateway({ cors: { origin: CLIENT_ORIGIN, credentials: true } })
export class ChatGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy,
    MessagePublisher
{
  // `!` : assigné par Nest après la construction (`@WebSocketServer`).
  @WebSocketServer()
  private readonly server!: ChatServer;
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private readonly chatService: ChatService,
    private readonly attachmentsService: AttachmentsService,
    private readonly conversationAccess: ConversationAccessService,
    private readonly socialEvents: SocialEvents,
    private readonly socialGateway: SocialGateway,
    private readonly presence: PresenceService,
  ) {}

  /**
   * Chat et direct partagent ce serveur. Une connexion n'est acceptée
   * qu'avec une session valide, puis un accès vérifié à la conversation demandée.
   */
  afterInit(server: ChatServer) {
    server.use(authenticateSocket);
    server.use((socket, next) => this.authorizeConversation(socket, next));

    this.subscriptions.push(
      this.socialEvents.accessRevoked$.subscribe(
        (event) => void this.closeConversation(event),
      ),
      this.socialEvents.groupUpdated$.subscribe(
        (groupId) => void this.refreshGroupConversation(groupId),
      ),
      this.socialEvents.directBlockChanged$.subscribe(
        ({ conversationKey }) =>
          void this.refreshDirectConversation(conversationKey),
      ),
      this.socialEvents.directUpdated$.subscribe(
        (conversationKey) =>
          void this.refreshDirectConversation(conversationKey),
      ),
      this.presence.changes$.subscribe((change) =>
        this.relayFriendPresence(change),
      ),
      // Sessions fermées (adresse changée, compte supprimé) : plus de conversation ouverte.
      accountEvents.signedOutEverywhere$.subscribe(({ userId }) => {
        this.server.to(userRoom(userId)).emit('session:ended');
        this.server.in(userRoom(userId)).disconnectSockets(true);
      }),
      accountEvents.updated$.subscribe(
        ({ userId }) => void this.refreshUser(userId),
      ),
    );
  }

  /**
   * Nom ou photo changés : ses connexions ouvertes (chat, appel, talkie)
   * signent désormais ses prochains messages avec les nouveaux, sans attendre
   * une reconnexion. Mise à jour en place : les présences et participants
   * d'appel, qui partagent cet objet, suivent d'eux-mêmes.
   */
  private async refreshUser(userId: string) {
    try {
      const sockets = await this.server.in(userRoom(userId)).fetchSockets();
      if (sockets.length === 0) return;
      const user = await findChatUser(userId);
      if (!user) return;
      for (const socket of sockets) Object.assign(socket.data.user, user);
    } catch {
      // Sans gravité : la prochaine connexion lira l'identité à jour.
    }
  }

  onModuleDestroy() {
    for (const subscription of this.subscriptions) subscription.unsubscribe();
  }

  /** `client.data` est rempli par les middlewares : utilisateur et conversation sont garantis. */
  handleConnection(client: ChatSocket) {
    const { user, conversation } = client.data;
    void client.join([conversation.key, userRoom(user.id)]);
    // Une session « en tant que » regarde sans être vue : ni présente dans la
    // conversation, ni en ligne pour les amis.
    if (!client.data.readOnly) {
      this.chatService.addConnection(client.id, user, conversation.key);
      // Être dans une conversation, c'est aussi être en ligne pour ses amis.
      this.presence.connected(user.id);
      this.broadcastOnlineUsers(conversation.key);
    } else {
      // Elle voit qui est là, sans être annoncée à personne.
      client.emit(
        'users:online',
        this.chatService.getOnlineUsers(conversation.key),
      );
    }

    const store = this.chatService.conversation(conversation.key);
    client.emit('conversation:ready', conversationInfo(conversation, user.id));
    client.emit('chat:history', store.historyFor(user.id));
    client.emit('receipts:update', store.getReceipts());
    if (conversation.friendId) {
      void this.sendFriendPresence(client, conversation.friendId);
    }
  }

  handleDisconnect(client: ChatSocket) {
    const { user, conversation } = client.data;
    if (!user || !conversation || client.data.readOnly) return;

    this.chatService.removeConnection(client.id);
    this.presence.disconnected(user.id);
    const room = client.to(conversation.key);
    room.emit('activity', { user, activity: null });
    room.emit('voice:listening', { user, messageId: null });
    this.broadcastOnlineUsers(conversation.key);
  }

  /** La valeur retournée est transmise au client comme accusé de réception. */
  @SubscribeMessage('message:send')
  async handleSendMessage(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: SendMessagePayload,
  ): Promise<SendMessageAck> {
    const { user, conversation } = client.data;

    if (typeof payload?.id !== 'string') {
      return { ok: false, error: 'Message invalide' };
    }
    // Renvoi d'un message déjà reçu (réponse perdue) : on le confirme tel quel.
    const existing = this.store(client).find(payload.id);
    if (existing) {
      return existing.author.id === user.id
        ? { ok: true, message: existing }
        : { ok: false, error: 'Message invalide' };
    }
    const draft = parseMessageDraft(payload, (ids) =>
      this.attachmentsService.resolve(ids, client.data.user.id),
    );
    if (!draft.ok) return draft;
    const { content, attachments, viewOnce, important, together, roundTable } =
      draft;
    // Écouter ensemble a besoin d'un public : celui d'un groupe.
    if (together && conversation.type !== 'group') {
      return {
        ok: false,
        error: "L'écoute ensemble se choisit dans un groupe",
      };
    }
    // Un tour de table, c'est faire parler tout un groupe.
    if (roundTable && conversation.type !== 'group') {
      return { ok: false, error: 'Le tour de table se lance dans un groupe' };
    }
    const reply = parseReplyTo(payload.replyTo, (id) =>
      this.store(client).find(id),
    );
    if (!reply.ok) return reply;
    const mentioned = parseMentions(
      payload.mentions,
      content,
      conversation.members,
      user.id,
    );
    if (!mentioned.ok) return mentioned;
    const { mentions } = mentioned;

    // L'amitié, l'appartenance au groupe ou une autorisation a pu changer
    // depuis la connexion : les droits sont relus à chaque envoi.
    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) return { ok: false, error: NO_ACCESS };
    // La question écrite d'un tour de table, c'est écrire : il en faut le droit.
    const restricted = restrictionError(
      rights,
      actionsOfMessage(content || (roundTable?.question ?? ''), attachments),
    );
    if (restricted) return { ok: false, error: restricted };

    const { message, isNew } = this.store(client).addMessage(
      {
        id: payload.id,
        author: user,
        content,
        attachments,
        createdAt: new Date().toISOString(),
        ...(reply.replyTo && { replyTo: reply.replyTo }),
        ...(important && { important: true as const }),
        ...(mentions.length > 0 && { mentions }),
      },
      {
        recipientIds: recipientsOf(conversation, user.id),
        viewOnce,
        together,
        roundTable,
      },
    );

    if (isNew) {
      this.attachmentsService.expireAt(attachments, message.expiresAt);
      // Vue unique, ou vocal à écouter ensemble : l'adresse publique ne sert pas le fichier.
      if (viewOnce || together) this.attachmentsService.seal(attachments);
      client.to(conversation.key).emit('message:new', message);
      notifyNewMessage(this.socialGateway, conversation, message);
    }

    return { ok: true, message };
  }

  /**
   * Un message déposé hors d'une connexion de chat (vocal envoyé à plusieurs
   * depuis l'accueil) : il arrive chez tous ceux qui ont la conversation
   * ouverte, son auteur compris, et ses destinataires en sont prévenus.
   */
  publish(conversation: Conversation, message: ChatMessage) {
    this.server.to(conversation.key).emit('message:new', message);
    notifyNewMessage(this.socialGateway, conversation, message);
  }

  /**
   * Le participant écrit (`typing`), enregistre un vocal (`recording`) ou
   * s'arrête (`null`). Ce qu'il n'a pas le droit d'envoyer n'est pas annoncé.
   */
  @SubscribeMessage('activity')
  handleActivity(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() activity: unknown,
  ) {
    const { user, conversation } = client.data;
    const restrictions = rightsIn(conversation, user.id)?.restrictions;
    const isAllowed =
      isUserActivity(activity) &&
      !restrictions?.[activity === 'typing' ? 'write' : 'voice'];

    client.to(conversation.key).emit('activity', {
      user,
      activity: isAllowed ? activity : null,
    });
  }

  /**
   * L'auteur corrige le texte de son message, tant que personne d'autre ne
   * l'a vu (vérifié par la conversation, au moment même de la demande).
   */
  @SubscribeMessage('message:edit')
  async handleEdit(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<MessageActionAck> {
    const {
      messageId,
      content: raw,
      mentions: mentionIds,
    } = (payload ?? {}) as Record<string, unknown>;
    if (typeof messageId !== 'string' || typeof raw !== 'string') {
      return { ok: false, error: 'Message invalide' };
    }
    const content = raw.trim();
    if (content.length > MAX_MESSAGE_LENGTH) {
      return { ok: false, error: 'Message trop long' };
    }

    const { user } = client.data;
    const accessError = await this.authorError(
      client,
      content ? ['write'] : [],
    );
    if (accessError) return { ok: false, error: accessError };

    // Les mentions déjà posées restent valables tant que leur « @Nom » reste dans le texte.
    const previous = this.store(client).find(messageId)?.mentions ?? [];
    const mentioned = parseMentions(
      withPreviousMentions(previous, mentionIds),
      content,
      client.data.conversation.members,
      user.id,
    );
    if (!mentioned.ok) return mentioned;

    const result = this.store(client).editMessage(
      messageId,
      user,
      content,
      mentioned.mentions,
    );
    if (!result.ok) return result;
    if (result.changed) {
      this.server
        .to(client.data.conversation.key)
        .emit('message:updated', result.message);
    }
    return { ok: true };
  }

  /**
   * L'auteur retire son message tant que personne d'autre ne l'a vu : il
   * disparaît partout, ses fichiers avec lui.
   */
  @SubscribeMessage('message:unsend')
  async handleUnsend(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() messageId: unknown,
  ): Promise<MessageActionAck> {
    if (typeof messageId !== 'string') {
      return { ok: false, error: 'Message invalide' };
    }
    const accessError = await this.authorError(client, []);
    if (accessError) return { ok: false, error: accessError };

    const result = this.store(client).unsendMessage(
      messageId,
      client.data.user,
    );
    if (!result.ok) return result;
    void this.attachmentsService.discard(result.attachments);
    this.server
      .to(client.data.conversation.key)
      .emit('message:unsent', { messageId });
    this.notifyRemoved(client, messageId, client.data.user.id);
    return { ok: true };
  }

  /**
   * L'auteur retire une photo, un fichier ou un vocal de son message, tant
   * que personne d'autre ne l'a vu. Sans plus rien dedans, le message disparaît.
   */
  @SubscribeMessage('message:remove-attachment')
  async handleRemoveAttachment(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<MessageActionAck> {
    const { messageId, attachmentId } = (payload ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof messageId !== 'string' || typeof attachmentId !== 'string') {
      return { ok: false, error: 'Pièce jointe invalide' };
    }
    const accessError = await this.authorError(client, []);
    if (accessError) return { ok: false, error: accessError };

    const result = this.store(client).removeAttachment(
      messageId,
      attachmentId,
      client.data.user,
    );
    if (!result.ok) return result;
    void this.attachmentsService.discard([result.attachment]);
    const room = this.server.to(client.data.conversation.key);
    if (result.message) {
      room.emit('message:updated', result.message);
    } else {
      // Plus rien dedans : le message disparaît, comme retiré.
      room.emit('message:unsent', { messageId });
      this.notifyRemoved(client, messageId, client.data.user.id);
    }
    return { ok: true };
  }

  /**
   * L'auteur complète son vocal, tant que personne ne l'a écouté : le fichier
   * est remplacé par la version complète (déjà envoyée, `POST /attachments`),
   * et chacun voit le même message grandir.
   */
  @SubscribeMessage('message:extend-voice')
  async handleExtendVoice(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<MessageActionAck> {
    const { messageId, attachmentId } = (payload ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof messageId !== 'string' || typeof attachmentId !== 'string') {
      return { ok: false, error: 'Vocal invalide' };
    }
    const accessError = await this.authorError(client, ['voice']);
    if (accessError) return { ok: false, error: accessError };

    const [voice] =
      this.attachmentsService.resolve([attachmentId], client.data.user.id) ??
      [];
    if (!voice) {
      return { ok: false, error: 'Pièce jointe introuvable ou expirée' };
    }
    const result = this.store(client).extendVoice(
      messageId,
      client.data.user,
      voice,
    );
    if (!result.ok) return result;

    this.attachmentsService.expireAt([voice], result.message.expiresAt);
    void this.attachmentsService.discard([result.previous]);
    this.server
      .to(client.data.conversation.key)
      .emit('message:updated', result.message);
    return { ok: true };
  }

  /**
   * Répond à un tour de table d'un vocal (déjà envoyé), une fois. Il faut
   * pouvoir envoyer un vocal dans le groupe (droits relus en base). Chacun
   * reçoit le tour de table à jour, tel qu'il le voit : celui qui vient de
   * répondre découvre les réponses des autres ; qui n'a pas répondu voit
   * seulement qu'une réponse de plus l'attend.
   */
  @SubscribeMessage('round-table:answer')
  async handleRoundTableAnswer(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ): Promise<SendMessageAck> {
    const { messageId, ...answer } = (payload ?? {}) as Record<string, unknown>;
    if (typeof messageId !== 'string') {
      return { ok: false, error: 'Réponse invalide' };
    }
    const parsed = parseRoundTableReply(answer, (ids) =>
      this.attachmentsService.resolve(ids, client.data.user.id),
    );
    if (!parsed.ok) return parsed;
    const { reply } = parsed;
    // Répondre d'un vocal, c'est parler ; par écrit, c'est écrire.
    const accessError = await this.authorError(client, [
      'voice' in reply ? 'voice' : 'write',
    ]);
    if (accessError) return { ok: false, error: accessError };

    const { user, conversation } = client.data;
    const store = this.store(client);
    const result = store.answerRoundTable(messageId, user, reply);
    if (!result.ok) return result;

    // Un vocal vit et disparaît avec le tour de table.
    if ('voice' in reply) {
      this.attachmentsService.expireAt([reply.voice], result.message.expiresAt);
    }
    await this.emitToEach(conversation.key, (viewerId) =>
      store.viewFor(result.message, viewerId),
    );
    return { ok: true, message: store.viewFor(result.message, user.id) };
  }

  /**
   * Diffuse un message mis à jour à chaque connexion de la conversation,
   * dans la version que son utilisateur a le droit de voir.
   */
  private async emitToEach(
    conversationKey: string,
    viewFor: (viewerId: string) => ChatMessage,
  ) {
    const sockets = await this.server.in(conversationKey).fetchSockets();
    for (const socket of sockets) {
      socket.emit('message:updated', viewFor(socket.data.user.id));
    }
  }

  /**
   * Supprime un message pour tout le monde : réservé au propriétaire et aux
   * administrateurs d'un groupe (droits relus en base), chacun sur ses propres
   * messages et ceux de plus bas que lui (`canModerateMessage`). Ses fichiers
   * sont effacés aussitôt.
   */
  @SubscribeMessage('message:delete')
  async handleDelete(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() messageId: unknown,
  ): Promise<MessageActionAck> {
    const { user, conversation } = client.data;
    if (typeof messageId !== 'string') {
      return { ok: false, error: 'Message invalide' };
    }

    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) return { ok: false, error: NO_ACCESS };
    if (!rights.moderate) {
      return {
        ok: false,
        error:
          'Seuls le propriétaire et les administrateurs du groupe peuvent supprimer un message',
      };
    }
    const target = this.store(client).find(messageId);
    if (!target || target.deletedBy) {
      return { ok: false, error: 'Ce message a déjà disparu' };
    }
    if (target.author.id !== user.id) {
      const rankError = await this.outranksError(
        conversation,
        user.id,
        target.author.id,
      );
      if (rankError) return { ok: false, error: rankError };
    }

    const deleted = this.store(client).deleteMessage(messageId, user);
    if (!deleted) {
      return { ok: false, error: 'Ce message a déjà disparu' };
    }
    void this.attachmentsService.discard(deleted.attachments);
    this.server
      .to(conversation.key)
      .emit('message:deleted', { messageId, deletedBy: user });
    this.notifyRemoved(client, messageId, deleted.author.id);
    return { ok: true };
  }

  /**
   * Ouvre un message à vue unique : on reçoit, à soi seul, son texte, ou de
   * quoi télécharger ses pièces jointes pendant une minute. Un destinataire
   * ne l'ouvre qu'une fois, et tous l'apprennent ; son auteur le rouvre à
   * volonté, sans que personne n'en soit averti. Les fichiers vivent et
   * disparaissent avec le message.
   */
  @SubscribeMessage('view-once:open')
  async handleOpenViewOnce(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() messageId: unknown,
  ): Promise<ViewOnceOpenAck> {
    if (typeof messageId !== 'string') {
      return { ok: false, error: 'Message invalide' };
    }
    const { user, conversation } = client.data;
    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) return { ok: false, error: NO_ACCESS };

    const opening = this.store(client).openViewOnce(messageId, user);
    if (!opening.ok) return opening;

    const files = opening.attachments.map((attachment): ViewOnceFile => ({
      kind: viewOnceKind(attachment),
      name: attachment.name,
      mimeType: attachment.mimeType,
      url: `/attachments/once/${this.attachmentsService.issueTicket(
        attachment.id,
        user.id,
        VIEW_ONCE_TICKET_TTL_MS,
      )}`,
      ...(attachment.voice && { voice: attachment.voice }),
    }));
    if (!opening.isAuthor) {
      this.server
        .to(conversation.key)
        .emit('view-once:opened', { messageId, user });
    }
    return {
      ok: true,
      files,
      ...(opening.content && { text: opening.content }),
    };
  }

  /**
   * Le participant a écouté un message vocal (dans sa conversation, en
   * podcast…) ; diffusé à tous (dont ses autres onglets), et retiré de ses
   * vocaux en attente sur l'accueil.
   */
  @SubscribeMessage('voice:listened')
  handleListened(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() messageId: unknown,
  ) {
    const { user, conversation } = client.data;
    if (
      typeof messageId === 'string' &&
      this.store(client).markListened(messageId, user)
    ) {
      this.server
        .to(conversation.key)
        .emit('voice:listened', { messageId, user });
      this.socialGateway.notifyVoiceListened(user.id, { messageId });
    }
  }

  /**
   * Un vocal écouté depuis l'accueil (file d'écoute), sans connexion à la
   * conversation (accès déjà vérifié) : sa progression, puis, entendu
   * jusqu'au bout, « écouté » et « vu » — pour ce seul message —, comme dans
   * la conversation. Ceux qui l'ont ouverte le voient aussitôt, et l'accueil
   * de l'auditeur ne le compte plus parmi ses non-lus.
   * `false` si ce vocal n'est plus à écouter (disparu, supprimé…).
   */
  recordListen(
    conversation: Conversation,
    user: ChatUser,
    messageId: string,
    percent: number,
  ): boolean {
    const store = this.chatService.find(conversation.key);
    const message = store?.find(messageId);
    if (!store || !message || !store.canListen(messageId, user)) return false;

    if (store.updateListenProgress(messageId, user, percent)) {
      this.server
        .to(conversation.key)
        .emit('voice:progress', { messageId, user, percent });
    }
    if (percent < 100) return true;

    if (store.markListened(messageId, user)) {
      this.server
        .to(conversation.key)
        .emit('voice:listened', { messageId, user });
      // Ses autres écrans (un autre onglet, son téléphone) le retirent aussi de la file.
      this.socialGateway.notifyVoiceListened(user.id, { messageId });
    }
    const changes = store.markMessageSeen(user.id, messageId);
    this.applyCountdowns(conversation.key, changes);
    const target = targetForOthers(conversation, message.author.id);
    if (changes.length > 0 && target) {
      this.socialGateway.notifyMessageRemoved([user.id], {
        conversation: target,
        messageId,
      });
    }
    return true;
  }

  /**
   * Le participant écoute un vocal en ce moment (`messageId`) ou s'arrête (`null`).
   * Éphémère, comme `activity` : rien n'est stocké, la déconnexion y met fin.
   */
  @SubscribeMessage('voice:listening')
  handleListening(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() messageId: unknown,
  ) {
    const { user, conversation } = client.data;
    const isValid =
      typeof messageId === 'string' &&
      this.store(client).canListen(messageId, user);

    client.to(conversation.key).emit('voice:listening', {
      user,
      messageId: isValid ? messageId : null,
    });
  }

  /** Le participant a écouté `percent` % du vocal ; diffusé à tous s'il avance. */
  @SubscribeMessage('voice:progress')
  handleProgress(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ) {
    const { messageId, percent } = (payload ?? {}) as Record<string, unknown>;
    const { user, conversation } = client.data;
    if (
      typeof messageId === 'string' &&
      isPercent(percent) &&
      this.store(client).updateListenProgress(messageId, user, percent)
    ) {
      this.server
        .to(conversation.key)
        .emit('voice:progress', { messageId, user, percent });
    }
  }

  /**
   * Le participant réagit à un message (`emoji`), ou retire sa réaction
   * (`null`). `atMs` : sur un moment précis de son vocal (« 🔥 à 0:42 ») ;
   * chaque moment a sa propre réaction, indépendante de celle au message.
   *
   * Le client l'affiche sans attendre : un refus le lui dit (accusé), pour
   * qu'il la retire au lieu de montrer une réaction que personne d'autre ne voit.
   */
  @SubscribeMessage('message:react')
  handleReact(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: unknown,
  ): MessageActionAck {
    const { messageId, emoji, atMs } = (payload ?? {}) as Record<
      string,
      unknown
    >;
    // Le moment lui-même est vérifié par la conversation, qui connaît le vocal.
    if (
      typeof messageId !== 'string' ||
      (emoji !== null && !isReactionEmoji(emoji)) ||
      (atMs !== undefined && atMs !== null && typeof atMs !== 'number')
    ) {
      return { ok: false, error: 'Réaction invalide' };
    }
    // Amis bloqués, groupe verrouillé : même une réaction ne passe pas.
    const rights =
      rightsIn(client.data.conversation, client.data.user.id) ?? DIRECT_RIGHTS;
    if (isCutOff(rights)) {
      return {
        ok: false,
        error: restrictionError(rights, ['write']) ?? NO_ACCESS,
      };
    }

    const reactions = this.store(client).setReaction(
      messageId,
      client.data.user,
      emoji,
      atMs ?? undefined,
    );
    if (!reactions) {
      return { ok: false, error: 'Impossible de réagir à ce message' };
    }
    this.server
      .to(client.data.conversation.key)
      .emit('message:reactions', { messageId, reactions });
    return { ok: true };
  }

  /** Le navigateur a reçu tous les messages jusqu'à `seq` inclus. */
  @SubscribeMessage('messages:delivered')
  handleDelivered(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() seq: unknown,
  ) {
    if (isSeq(seq)) this.updateReceipt(client, { deliveredSeq: seq });
  }

  /**
   * L'utilisateur a vu à l'écran tous les messages jusqu'à `seq` inclus : le
   * compte à rebours de ceux qui l'attendaient démarre, pour lui. Ils quittent
   * aussi ses non-lus sur ses autres écrans (téléphone, autre onglet).
   */
  @SubscribeMessage('messages:read')
  handleRead(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() seq: unknown,
  ) {
    if (!isSeq(seq)) return;
    this.updateReceipt(client, { readSeq: seq });

    const { user, conversation } = client.data;
    const changes = this.store(client).markSeen(user.id, seq);
    this.applyCountdowns(conversation.key, changes);

    // Ses messages ne l'attendent jamais : ceux-ci viennent tous des autres.
    // Entre amis, la conversation vue par lui porte le nom de l'ami.
    const target =
      changes.length > 0 &&
      targetForOthers(conversation, changes[0].message.author.id);
    if (target) {
      this.socialGateway.notifyMessagesRead(user.id, {
        conversation: target,
        messageIds: changes.map(({ message }) => message.id),
      });
    }
  }

  /**
   * Middleware : la conversation demandée (`handshake.auth.conversation`)
   * doit être accessible à l'utilisateur, sinon la connexion est refusée.
   */
  private authorizeConversation(
    socket: ChatSocket,
    next: (error?: Error) => void,
  ) {
    const auth = socket.handshake.auth as Record<string, unknown> | undefined;
    const ref = parseConversationRef(auth?.conversation);
    if (!ref) return next(new Error('BAD_REQUEST'));

    this.conversationAccess
      .open(socket.data.user.id, ref)
      .then((conversation) => {
        if (!conversation) return next(new Error('FORBIDDEN'));
        socket.data.conversation = conversation;
        next();
      })
      .catch(() => next(new Error('FORBIDDEN')));
  }

  /**
   * Avant qu'un auteur change son message : il doit toujours avoir accès à
   * la conversation, et le droit d'écrire s'il y met du texte (droits relus
   * en base). Retirer ou supprimer reste permis, même restreint.
   */
  private async authorError(
    client: ChatSocket,
    actions: GroupAction[],
  ): Promise<string | null> {
    const { user, conversation } = client.data;
    const rights = await this.conversationAccess.rights(user.id, conversation);
    if (!rights) return NO_ACCESS;
    return restrictionError(rights, actions);
  }

  /** La conversation ouverte par cette connexion. */
  private store(client: ChatSocket) {
    return this.chatService.conversation(client.data.conversation.key);
  }

  /** Diffusé à toute la conversation, y compris l'émetteur (synchronise ses autres onglets). */
  private updateReceipt(
    client: ChatSocket,
    update: Parameters<ConversationStore['updateReceipt']>[1],
  ) {
    const receipt = this.store(client).updateReceipt(client.data.user, update);
    if (receipt) {
      this.server
        .to(client.data.conversation.key)
        .emit('receipts:update', [receipt]);
    }
  }

  /**
   * Pourquoi `moderatorId` ne peut pas supprimer le message de `authorId`
   * (`null` s'il le peut) : rôles relus en base, l'un ou l'autre ayant pu
   * être nommé ou destitué depuis l'ouverture de la conversation.
   */
  private async outranksError(
    conversation: Conversation,
    moderatorId: string,
    authorId: string,
  ): Promise<string | null> {
    const fresh =
      conversation.groupId &&
      (await this.conversationAccess.group(conversation.groupId));
    if (!fresh) return NO_ACCESS;
    // Parti du groupe depuis : ses messages restent ceux d'un simple membre.
    const authorRole = fresh.rolesByUser[authorId] ?? 'member';
    if (canModerateMessage(fresh.rolesByUser[moderatorId], authorRole)) {
      return null;
    }
    return authorRole === 'owner'
      ? 'Le message du propriétaire ne peut pas être supprimé'
      : 'Seul le propriétaire peut supprimer le message d’un administrateur';
  }

  /**
   * Des comptes à rebours ont changé : les fichiers suivent la nouvelle fin
   * de vie de leur message, et toute la conversation en est informée.
   */
  private applyCountdowns(conversationKey: string, changes: CountdownChange[]) {
    if (changes.length === 0) return;

    for (const { message, attachments } of changes) {
      this.attachmentsService.expireAt(attachments, message.expiresAt);
    }
    this.server.to(conversationKey).emit(
      'messages:countdown',
      changes.map(({ message }) => ({
        messageId: message.id,
        expiresAt: message.expiresAt,
        countdown: message.countdown,
      })),
    );
  }

  /**
   * Un message retiré par son auteur ou supprimé par un modérateur n'est plus
   * à lire : les pastilles de l'accueil des destinataires le décomptent.
   */
  private notifyRemoved(
    client: ChatSocket,
    messageId: string,
    authorId: string,
  ) {
    const { conversation } = client.data;
    const target = targetForOthers(conversation, authorId);
    if (!target) return;

    this.socialGateway.notifyMessageRemoved(
      recipientsOf(conversation, authorId),
      { conversation: target, messageId },
    );
  }

  /**
   * Ferme une conversation pour ceux qui n'y ont plus accès. Quand plus aucun
   * de ses membres n'y a droit (amitié rompue, groupe supprimé), ses messages
   * sont effacés.
   */
  private async closeConversation({
    conversationKey,
    userIds,
    isGone = false,
  }: AccessRevoked) {
    const sockets = await this.server.in(conversationKey).fetchSockets();
    for (const socket of sockets) {
      if (userIds.includes(socket.data.user.id)) {
        socket.emit('conversation:closed');
        socket.disconnect(true);
      }
    }

    const members = sockets[0]?.data.conversation.memberIds;
    const everyoneRevoked =
      isGone ||
      conversationKey.startsWith('direct:') ||
      (members?.every((id) => userIds.includes(id)) ?? false);
    if (everyoneRevoked) this.chatService.deleteConversation(conversationKey);
  }

  /**
   * Le groupe a changé : ses connexions ouvertes reprennent son nom, sa
   * photo, ses membres (à qui sont signalés les nouveaux messages) et les
   * droits de chacun, que son interface applique aussitôt. Ses messages
   * n'attendent plus ceux qui sont partis.
   */
  private async refreshGroupConversation(groupId: string) {
    const key = groupKey(groupId);
    const sockets = await this.server.in(key).fetchSockets();
    const store = this.chatService.find(key);
    if (sockets.length === 0 && !store) return;

    const conversation = await this.conversationAccess.group(groupId);
    if (!conversation) return;
    if (store) {
      this.applyCountdowns(key, store.retainRecipients(conversation.memberIds));
    }
    for (const socket of sockets) {
      socket.data.conversation = conversation;
      socket.emit(
        'conversation:updated',
        conversationInfo(conversation, socket.data.user.id),
      );
    }
  }

  /**
   * Blocage posé ou levé entre deux amis, ou lien tempo changé : leurs
   * connexions ouvertes reprennent leurs droits et leur date de fin (relus en
   * base), que leur interface applique aussitôt.
   */
  private async refreshDirectConversation(key: string) {
    const sockets = await this.server.in(key).fetchSockets();
    for (const socket of sockets) {
      const { user, conversation } = socket.data;
      if (!conversation.friendId) continue;
      const fresh = await this.conversationAccess.open(user.id, {
        type: 'direct',
        userId: conversation.friendId,
      });
      if (!fresh) continue;
      socket.data.conversation = fresh;
      socket.emit('conversation:updated', conversationInfo(fresh, user.id));
    }
  }

  /** Conversation privée : où en est l'ami (en ligne, hors ligne depuis…). */
  private async sendFriendPresence(client: ChatSocket, friendId: string) {
    try {
      const presence = await this.presence.presenceOf(friendId);
      client.emit('friend:presence', { userId: friendId, ...presence });
    } catch {
      // Base momentanément indisponible : l'en-tête s'en passe.
    }
  }

  /**
   * Relaie l'arrivée ou le départ d'un utilisateur dans ses conversations
   * privées ouvertes (l'autre ami y voit sa présence changer).
   */
  private relayFriendPresence(change: PresenceChange) {
    const keys = [...this.server.sockets.adapter.rooms.keys()].filter((key) =>
      directKeyMembers(key)?.includes(change.userId),
    );
    if (keys.length > 0) this.server.to(keys).emit('friend:presence', change);
  }

  private broadcastOnlineUsers(conversationKey: string) {
    this.server
      .to(conversationKey)
      .emit('users:online', this.chatService.getOnlineUsers(conversationKey));
  }
}
