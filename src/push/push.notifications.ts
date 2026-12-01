import type { ChatMessage, ViewOnceKind } from '../chat/chat.types';
import type {
  CallInvite,
  ConversationTarget,
  PublicUser,
  SocialNotice,
} from '../social/social.types';
import { FRONT_ROUTES } from './push.config';
import type { MessagePreview, PushNotification } from './push.types';

/**
 * Le texte des notifications push, en français. Jamais le contenu d'un
 * message : la notification dit qui écrit et quel genre de message, comme
 * l'accueil.
 */

/** Ce que contient un message (vocal, photos, fichiers ou texte), sans son contenu. */
export function messagePreview(
  message: Pick<ChatMessage, 'attachments' | 'viewOnce' | 'important'>,
): MessagePreview {
  const { attachments, viewOnce } = message;
  if (viewOnce?.items[0]) {
    return { type: 'view-once', kind: viewOnce.items[0].kind };
  }
  const voice = attachments.find((attachment) => attachment.voice);
  if (voice?.voice) {
    return {
      type: 'voice',
      durationMs: voice.voice.durationMs,
      ...(message.important && { important: true }),
    };
  }

  // Un message important s'annonce comme tel, plutôt que par ses pièces jointes.
  if (message.important) return { type: 'text', important: true };

  const photos = attachments.filter((attachment) => attachment.image);
  if (photos.length > 0 && photos.length === attachments.length) {
    return { type: 'photo', count: photos.length };
  }
  if (attachments.length > 0) {
    return { type: 'file', count: attachments.length };
  }
  return { type: 'text' };
}

const VIEW_ONCE_LABELS: Record<ViewOnceKind, string> = {
  voice: '🎙️ Vocal à écoute unique',
  image: '📷 Photo à vue unique',
  video: '🎬 Vidéo à vue unique',
  file: '📎 Fichier à ouverture unique',
};

/** « 0:42 » */
function formatDuration(ms: number) {
  const totalSeconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function describe(preview: MessagePreview) {
  switch (preview.type) {
    case 'voice':
      // Seul le texte change : un message important reste silencieux en heures calmes.
      return preview.important
        ? `❗ Vocal important · ${formatDuration(preview.durationMs)}`
        : `🎙️ Message vocal · ${formatDuration(preview.durationMs)}`;
    case 'photo':
      return preview.count > 1 ? `📷 ${preview.count} photos` : '📷 Photo';
    case 'file':
      return preview.count > 1 ? `📎 ${preview.count} fichiers` : '📎 Fichier';
    case 'view-once':
      return VIEW_ONCE_LABELS[preview.kind];
    case 'text':
      return preview.important ? '❗ Message important' : 'Nouveau message';
  }
}

/** Page de la conversation, et clé qui regroupe ses notifications. */
function conversationOf(target: ConversationTarget) {
  return target.type === 'direct'
    ? {
        key: `direct:${target.userId}`,
        url: FRONT_ROUTES.friend(target.userId),
      }
    : {
        key: `group:${target.groupId}`,
        url: FRONT_ROUTES.group(target.groupId),
      };
}

export function messageNotification(
  target: ConversationTarget,
  from: PublicUser,
  preview: MessagePreview,
  createdAt: string,
): PushNotification {
  const { key, url } = conversationOf(target);
  const body = describe(preview);
  return {
    tag: `message:${key}`,
    kind: 'message',
    title: target.type === 'group' ? target.groupName : from.name,
    body: target.type === 'group' ? `${from.name} : ${body}` : body,
    url,
    createdAt,
  };
}

export function callNotification(
  target: ConversationTarget,
  { by, reason }: Omit<CallInvite, 'conversation'>,
  createdAt: string,
): PushNotification {
  const { key, url } = conversationOf(target);
  return {
    tag: `call:${key}`,
    kind: 'call',
    ...(target.type === 'group'
      ? {
          title: target.groupName,
          body:
            reason === 'invited'
              ? `${by.name} vous invite au direct · touchez pour rejoindre`
              : `${by.name} a lancé un direct · touchez pour rejoindre`,
        }
      : {
          title: `${by.name} vous appelle`,
          body: 'Touchez pour répondre',
        }),
    url: FRONT_ROUTES.joinCall(url),
    createdAt,
  };
}

export function socialNotification(
  notice: SocialNotice,
  createdAt: string,
): PushNotification {
  // Qui l'a provoquée ; une dissolution, elle, ne vient de personne.
  const subjectId = 'user' in notice ? notice.user.id : notice.group.id;
  const base = {
    tag: `social:${notice.type}:${subjectId}`,
    kind: 'social' as const,
    url: FRONT_ROUTES.home,
    createdAt,
  };
  switch (notice.type) {
    case 'friend-request':
      return {
        ...base,
        title: notice.user.name,
        body: 'Vous a envoyé une demande d’ami',
      };
    case 'friend-accepted':
      return {
        ...base,
        title: notice.user.name,
        body: 'A accepté votre demande d’ami',
      };
    case 'group-invitation':
      return {
        ...base,
        tag: `social:group-invitation:${notice.group.id}`,
        title: notice.group.name,
        body: `${notice.user.name} vous invite à rejoindre le groupe`,
      };
    case 'invite-accepted':
      return notice.group
        ? {
            ...base,
            title: notice.group.name,
            body: `${notice.user.name} a rejoint le groupe grâce à votre invitation`,
          }
        : {
            ...base,
            title: notice.user.name,
            body: 'A accepté votre invitation : vous êtes amis',
          };
    case 'group-join-request':
      return {
        ...base,
        tag: `social:group-join-request:${notice.group.id}:${notice.user.id}`,
        title: notice.group.name,
        body: `${notice.user.name} demande à rejoindre le groupe`,
      };
    case 'group-join-accepted':
      return {
        ...base,
        tag: `social:group-join-accepted:${notice.group.id}`,
        url: FRONT_ROUTES.group(notice.group.id),
        title: notice.group.name,
        body: 'Votre demande est acceptée : vous faites partie du groupe',
      };
    case 'group-locked':
      return {
        ...base,
        tag: `social:group-locked:${notice.group.id}`,
        url: FRONT_ROUTES.group(notice.group.id),
        title: notice.group.name,
        body: notice.locked
          ? `${notice.user.name} a verrouillé le groupe pour le moment`
          : `${notice.user.name} a déverrouillé le groupe : il revit normalement`,
      };
    case 'group-deleted':
      return {
        ...base,
        tag: `social:group-deleted:${notice.group.id}`,
        title: notice.group.name,
        body: `${notice.user.name} a supprimé le groupe`,
      };
    case 'group-dissolved':
      return {
        ...base,
        tag: `social:group-dissolved:${notice.group.id}`,
        title: notice.group.name,
        body: 'Le groupe éphémère s’est dissous, comme prévu',
      };
  }
}
