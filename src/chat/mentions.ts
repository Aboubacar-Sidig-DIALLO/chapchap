import type { PublicUser } from '../social/social.types';
import type { ChatUser } from './chat.types';

/**
 * Mentions dans un groupe : « @Aboubacar » interpelle un membre, qui en est
 * prévenu même s'il a coupé le fil de la conversation.
 *
 * Le client désigne les membres mentionnés par leur id ; le serveur ne garde
 * que ceux qui sont membres du groupe, autres que l'auteur, et dont le
 * « @Nom » figure bel et bien dans le texte. Le nom retenu est celui que
 * connaît le serveur : impossible de mentionner quelqu'un d'extérieur, ni
 * d'afficher un nom inventé.
 */

/** De quoi interpeller tout un petit groupe, pas de quoi en faire un outil de spam. */
export const MAX_MENTIONS_PER_MESSAGE = 20;

/** Lettre, chiffre ou « _ » : ce qui prolonge un mot (et donc un nom). */
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Les noms mentionnés dans `content` parmi `names` : chaque « @ » en début
 * de mot (une adresse e-mail n'est pas une mention), suivi d'un nom entier
 * (« @Abou » n'est pas « @Aboubacar »). À une même place, le nom le plus long
 * l'emporte : « @Abou Bakr » mentionne Abou Bakr, pas Abou.
 * À garder synchronisé avec le client (`features/chat/lib/mentions.ts`).
 */
export function mentionedNames(
  content: string,
  names: readonly string[],
): Set<string> {
  const candidates = [...new Set(names)]
    .filter((name) => name.length > 0)
    .sort((a, b) => b.length - a.length);
  const found = new Set<string>();

  for (let index = 0; index < content.length; index++) {
    if (content[index] !== '@') continue;
    const before = content[index - 1];
    if (before !== undefined && WORD_CHAR.test(before)) continue;

    const name = candidates.find((candidate) => {
      if (!content.startsWith(candidate, index + 1)) return false;
      const after = content[index + 1 + candidate.length];
      return after === undefined || !WORD_CHAR.test(after);
    });
    if (name) {
      found.add(name);
      index += name.length;
    }
  }
  return found;
}

export type MentionParsing =
  { ok: true; mentions: ChatUser[] } | { ok: false; error: string };

const INVALID_MENTIONS = 'Mentions invalides';

/**
 * Les membres réellement mentionnés par `authorId` dans `content`, d'après
 * les ids envoyés par le client (`raw`). Absent : aucune mention. Un id qui
 * ne désigne plus personne (membre parti, nom effacé du texte) est ignoré
 * sans erreur : le message part quand même.
 */
export function parseMentions(
  raw: unknown,
  content: string,
  members: readonly PublicUser[],
  authorId: string,
): MentionParsing {
  if (raw === undefined || raw === null) return { ok: true, mentions: [] };
  if (
    !Array.isArray(raw) ||
    raw.length > MAX_MENTIONS_PER_MESSAGE ||
    !raw.every((id) => typeof id === 'string')
  ) {
    return { ok: false, error: INVALID_MENTIONS };
  }

  const ids = new Set(raw);
  const names = mentionedNames(
    content,
    members.map((member) => member.name),
  );
  const mentions = members
    .filter(
      (member) =>
        ids.has(member.id) && member.id !== authorId && names.has(member.name),
    )
    .map(({ id, name }) => ({ id, name }));
  return { ok: true, mentions };
}

/** Vrai si `userId` est mentionné dans ce message. */
export function isMentioned(
  message: { mentions?: ChatUser[] },
  userId: string,
): boolean {
  return message.mentions?.some((user) => user.id === userId) ?? false;
}
