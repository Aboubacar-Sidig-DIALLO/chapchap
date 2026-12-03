import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  type ConversationRef,
  directKeyMembers,
} from '../social/conversation-access.service';
import { CLEANUP_INTERVAL_MS } from './chat.constants';
import type { ChatMessage, ChatUser, UnreadConversation } from './chat.types';
import { isMentioned } from './mentions';
import { ConversationStore } from './conversation-store';

const GROUP_KEY_PREFIX = 'group:';

/** La conversation `key` vue par `userId` : l'ami avec qui il parle, ou le groupe. */
function refFor(key: string, userId: string): ConversationRef | null {
  if (key.startsWith(GROUP_KEY_PREFIX)) {
    return { type: 'group', groupId: key.slice(GROUP_KEY_PREFIX.length) };
  }
  const members = directKeyMembers(key);
  if (!members?.includes(userId)) return null;
  const friendId = members[0] === userId ? members[1] : members[0];
  return { type: 'direct', userId: friendId };
}

interface Connection {
  user: ChatUser;
  conversationKey: string;
}

/**
 * Toutes les conversations en cours, en mémoire uniquement : un redémarrage
 * les efface, et chaque message disparaît une heure après avoir été vu.
 */
@Injectable()
export class ChatService implements OnModuleInit, OnModuleDestroy {
  private readonly stores = new Map<string, ConversationStore>();
  /** Par identifiant de connexion (un onglet). */
  private readonly connections = new Map<string, Connection>();
  private cleanupTimer?: NodeJS.Timeout;

  onModuleInit() {
    this.cleanupTimer = setInterval(
      () => this.removeExpired(),
      CLEANUP_INTERVAL_MS,
    );
    // Le ménage ne doit pas empêcher le processus de s'arrêter.
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  /** La conversation `key`, créée à la première utilisation. */
  conversation(key: string): ConversationStore {
    let store = this.stores.get(key);
    if (!store) {
      store = new ConversationStore();
      this.stores.set(key, store);
    }
    return store;
  }

  /** La conversation `key` si elle a déjà des messages en mémoire, sans la créer. */
  find(key: string): ConversationStore | undefined {
    return this.stores.get(key);
  }

  /**
   * Les non-lus de `userId`, par conversation : les messages qu'il attend
   * encore de voir, reçus même pendant son absence. Seuls ses destinataires
   * attendent un message (membres à l'envoi, et toujours membres) : rien
   * d'une conversation qui ne le concerne pas ne peut apparaître.
   */
  unreadFor(userId: string, now = Date.now()): UnreadConversation[] {
    const unread: UnreadConversation[] = [];
    for (const [key, store] of this.stores) {
      const messages = store.unseenBy(userId, now);
      const conversation = refFor(key, userId);
      if (messages.length === 0 || !conversation) continue;
      unread.push({
        conversation,
        messages: messages.map((message) => ({
          id: message.id,
          expiresAt: message.expiresAt,
          ...(isMentioned(message, userId) && { mentioned: true as const }),
        })),
      });
    }
    return unread;
  }

  /**
   * Les vocaux que `userId` n'a pas encore écoutés, par conversation (vue
   * par lui), dans les conversations où il en a. L'accès à chacune reste à
   * vérifier (amitié ou appartenance au groupe, aujourd'hui).
   */
  unheardVoicesFor(userId: string, now = Date.now()) {
    const found: { conversation: ConversationRef; messages: ChatMessage[] }[] =
      [];
    for (const [key, store] of this.stores) {
      const messages = store.unheardVoicesBy(userId, now);
      const conversation = refFor(key, userId);
      if (messages.length > 0 && conversation) {
        found.push({ conversation, messages });
      }
    }
    return found;
  }

  /** Efface tous les messages d'une conversation (ex. amitié rompue). */
  deleteConversation(key: string) {
    this.stores.delete(key);
  }

  addConnection(socketId: string, user: ChatUser, conversationKey: string) {
    this.connections.set(socketId, { user, conversationKey });
  }

  removeConnection(socketId: string) {
    this.connections.delete(socketId);
  }

  /**
   * Personnes présentes dans une conversation, dédoublonnées (un même
   * utilisateur peut ouvrir plusieurs onglets).
   */
  getOnlineUsers(conversationKey: string): ChatUser[] {
    const users = new Map<string, ChatUser>();
    for (const connection of this.connections.values()) {
      if (connection.conversationKey === conversationKey) {
        users.set(connection.user.id, connection.user);
      }
    }
    return [...users.values()];
  }

  /**
   * Efface les messages expirés, puis les conversations vides où plus
   * personne n'est connecté (leurs accusés de lecture avec elles).
   */
  removeExpired(now = Date.now()) {
    const activeKeys = new Set(
      [...this.connections.values()].map((c) => c.conversationKey),
    );
    for (const [key, store] of this.stores) {
      if (store.pruneExpired(now) && !activeKeys.has(key)) {
        this.stores.delete(key);
      }
    }
  }
}
