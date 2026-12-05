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
  message: Pick<ChatMessage, 'attachments' | 'viewOnce' | 'important'> &
    Partial<Pick<ChatMessage, 'premiere' | 'roundTable'>>,
): MessagePreview {
  const { attachments, viewOnce, premiere } = message;
  if (message.roundTable) return { type: 'round-table' };
  if (premiere && !premiere.releasedAt) {
    return { type: 'premiere', durationMs: premiere.durationMs };
  }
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
  text: '💬 Message à lecture unique',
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
    case 'premiere':
      return `🎧 Vocal à écouter ensemble · ${formatDuration(preview.durationMs)}`;
    case 'round-table':
      return '🎙️ Tour de table · à vous de répondre';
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
  if (target.type === 'direct') {
    return {
      key: `direct:${target.userId}`,
      url: FRONT_ROUTES.friend(target.userId),
    };
  }
  if (target.type === 'group') {
    return {
      key: `group:${target.groupId}`,
      url: FRONT_ROUTES.group(target.groupId),
    };
  }
  return {
    key: `call-invite:${target.token}`,
    url: FRONT_ROUTES.callInvite(target.token),
  };
}

/**
 * Un nouveau message. `mentioned` : il vous mentionne, et la notification le
 * dit plutôt que son genre (« Aboubacar vous a mentionné »), sans rien
 * dévoiler de plus du texte.
 */
export function messageNotification(
  target: ConversationTarget,
  from: PublicUser,
  preview: MessagePreview,
  createdAt: string,
  mentioned = false,
): PushNotification {
  const { key, url } = conversationOf(target);
  const body = mentioned
    ? mentionDescription(from, preview)
    : target.type === 'group'
      ? `${from.name} : ${describe(preview)}`
      : describe(preview);
  return {
    // À part : une mention n'est pas noyée par les messages qui la suivent.
    tag: mentioned ? `mention:${key}` : `message:${key}`,
    kind: 'message',
    title: target.type === 'group' ? target.groupName : from.name,
    body,
    url,
    createdAt,
  };
}

/** « Aboubacar vous a mentionné », complété de ce que le texte accompagne (vocal, photos…). */
function mentionDescription(from: PublicUser, preview: MessagePreview) {
  const mention = `${from.name} vous a mentionné`;
  return preview.type === 'text' && !preview.important
    ? mention
    : `${mention} · ${describe(preview)}`;
}

/**
 * Ce que dit la notification d'un appel de groupe, selon pourquoi il sonne ;
 * un appel prévu annonce son sujet, s'il en a un.
 */
const GROUP_CALL_BODIES: Record<
  CallInvite['reason'],
  (name: string, title: string | null) => string
> = {
  started: (name) => `${name} a lancé un direct · touchez pour rejoindre`,
  invited: (name) => `${name} vous invite au direct · touchez pour rejoindre`,
  scheduled: (name, title) =>
    title
      ? `C'est l'heure de « ${title} » · touchez pour rejoindre`
      : `C'est l'heure de l'appel prévu par ${name} · touchez pour rejoindre`,
};

/** « 10 min », « 1 h » : la durée d'un appel éclair. */
function flashDuration(flashMs: number) {
  const minutes = Math.round(flashMs / 60_000);
  return minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`;
}

export function callNotification(
  target: ConversationTarget,
  {
    by,
    reason,
    title = null,
    flashMs = null,
  }: Omit<CallInvite, 'conversation'>,
  createdAt: string,
): PushNotification {
  const { key, url } = conversationOf(target);
  // Appel éclair : on le dit d'emblée, c'est ce qui rend facile de répondre.
  const flash = flashMs ? `⚡ Appel éclair · ${flashDuration(flashMs)} · ` : '';
  if (target.type === 'call-invite') {
    return {
      tag: `call:${key}`,
      kind: 'call',
      title: target.title,
      body: `${by.name} vous invite à rejoindre l’appel · touchez pour répondre`,
      url,
      createdAt,
    };
  }
  return {
    tag: `call:${key}`,
    kind: 'call',
    ...(target.type === 'group'
      ? {
          title: target.groupName,
          body: flash + GROUP_CALL_BODIES[reason](by.name, title),
        }
      : {
          title: `${by.name} vous appelle`,
          body: `${flash}Touchez pour répondre`,
        }),
    url: FRONT_ROUTES.joinCall(url),
    createdAt,
  };
}

/** Le mot de la demande, s'il tient dans une notification ; sinon de quoi la reconnaître. */
function friendRequestBody(notice: {
  expiresAt: string | null;
  message: string | null;
  hasVoice: boolean;
}): string {
  if (notice.message) return notice.message;
  if (notice.hasVoice) return 'Vous a envoyé un vocal';
  return notice.expiresAt
    ? 'Vous propose une amitié tempo'
    : 'Vous a envoyé une demande d’ami';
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
        body: friendRequestBody(notice),
      };
    case 'friend-accepted':
      return {
        ...base,
        title: notice.user.name,
        body: 'A accepté votre demande d’ami',
      };
    case 'friend-ending':
      return {
        ...base,
        url: FRONT_ROUTES.friend(notice.user.id),
        title: notice.user.name,
        body: 'Votre lien finit dans moins d’une heure. Le garder ?',
      };
    case 'friend-kept':
      return {
        ...base,
        url: FRONT_ROUTES.friend(notice.user.id),
        title: notice.user.name,
        body: 'Lien gardé : vous restez amis !',
      };
    case 'friend-ended':
      return {
        ...base,
        title: notice.user.name,
        body: 'Votre lien tempo a pris fin, comme prévu',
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
    case 'group-call-scheduled':
      return {
        ...base,
        tag: `social:group-call:${notice.group.id}`,
        url: FRONT_ROUTES.group(notice.group.id),
        title: notice.group.name,
        body: `${notice.user.name} prévoit ${notice.title ? `« ${notice.title} »` : 'un appel'} ${formatDelay(notice.at, createdAt)} · il sonnera à l'heure`,
      };
    case 'group-call-cancelled':
      return {
        ...base,
        // Même étiquette : l'annulation remplace l'annonce de l'appel.
        tag: `social:group-call:${notice.group.id}`,
        url: FRONT_ROUTES.group(notice.group.id),
        title: notice.group.name,
        body: `${notice.user.name} a annulé l'appel prévu`,
      };
  }
}

/**
 * « dans 45 min », « dans 2 h », « dans 3 jours » : un délai plutôt qu'une
 * heure, juste quel que soit le fuseau horaire de celui qui le lit.
 */
function formatDelay(at: string, from: string): string {
  const minutes = Math.max(
    1,
    Math.round((Date.parse(at) - Date.parse(from)) / 60_000),
  );
  if (minutes < 60) return `dans ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `dans ${hours} h`;
  const days = Math.round(hours / 24);
  return `dans ${days} jour${days > 1 ? 's' : ''}`;
}
