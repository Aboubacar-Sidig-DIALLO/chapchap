import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { AttachmentsService } from '../attachments/attachments.service';
import {
  FRIEND_NOTE_VOICE_MAX_MS,
  GROUP_VOICE_DESCRIPTION_MAX_MS,
  GROUP_VOICE_DESCRIPTION_MIN_MS,
} from './social.constants';
import type { GroupVoiceDescription } from './social.types';

/**
 * Formats acceptés — ceux qu'enregistrent les navigateurs (WebM, Ogg ; MP4
 * sur Safari), et le WAV produit quand on reprend un vocal pour y ajouter
 * la suite —, reconnus à leur signature, jamais au type annoncé par le client.
 */
const FORMATS = [
  {
    extension: 'webm',
    mimeType: 'audio/webm',
    matches: (bytes: Buffer) =>
      bytes.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')),
  },
  {
    extension: 'ogg',
    mimeType: 'audio/ogg',
    matches: (bytes: Buffer) => bytes.toString('ascii', 0, 4) === 'OggS',
  },
  {
    extension: 'm4a',
    mimeType: 'audio/mp4',
    matches: (bytes: Buffer) => bytes.toString('ascii', 4, 8) === 'ftyp',
  },
  {
    extension: 'wav',
    mimeType: 'audio/wav',
    matches: (bytes: Buffer) =>
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WAVE',
  },
] as const;

/** Nom d'un fichier stocké : un UUID aléatoire et son extension, rien d'autre. */
const VOICE_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|ogg|m4a|wav)$/;

const UNAVAILABLE = 'Ce vocal n’est plus disponible : enregistrez-le à nouveau';

/** Une présentation vocale gardée : son fichier, sa durée et son onde. */
export interface StoredVoice {
  file: string;
  durationMs: number;
  waveform: number[];
}

/** Un vocal durable tel que la base le garde (fichier, durée, onde) ; `null` sans lui. */
function voiceNoteOf(
  file: string | null,
  durationMs: number | null,
  waveform: number[],
): GroupVoiceDescription | null {
  if (!file || !durationMs) return null;
  return { url: GroupVoicesService.url(file), durationMs, waveform };
}

/** La présentation vocale d'un groupe telle que la base la garde ; `null` sans elle. */
export function voiceDescriptionOf(group: {
  voiceDescription: string | null;
  voiceDescriptionMs: number | null;
  voiceDescriptionWaveform: number[];
}): GroupVoiceDescription | null {
  return voiceNoteOf(
    group.voiceDescription,
    group.voiceDescriptionMs,
    group.voiceDescriptionWaveform,
  );
}

/** Les détails vocaux de l'appel prévu, tels que la base les garde ; `null` sans eux. */
export function callVoiceOf(group: {
  callVoice: string | null;
  callVoiceMs: number | null;
  callVoiceWaveform: number[];
}): GroupVoiceDescription | null {
  return voiceNoteOf(
    group.callVoice,
    group.callVoiceMs,
    group.callVoiceWaveform,
  );
}

/** Les colonnes de l'appel prévu pour ses détails vocaux ; `null` : aucun. */
export function callVoiceColumns(voice: StoredVoice | null) {
  return {
    callVoice: voice?.file ?? null,
    callVoiceMs: voice?.durationMs ?? null,
    callVoiceWaveform: voice?.waveform ?? [],
  };
}

/** Les colonnes du groupe pour cette présentation vocale ; `null` : aucune. */
export function voiceColumns(voice: StoredVoice | null) {
  return {
    voiceDescription: voice?.file ?? null,
    voiceDescriptionMs: voice?.durationMs ?? null,
    voiceDescriptionWaveform: voice?.waveform ?? [],
  };
}

/** Un fichier servi : où le lire, et sous quel type. */
export interface VoiceFile {
  path: string;
  mimeType: string;
}

/**
 * Vocaux durables des groupes — leur présentation, les détails de l'appel
 * prévu —, sur disque (comme leurs photos), quand les vocaux d'une
 * conversation, eux, disparaissent. Chaque
 * fichier reçoit un nom aléatoire : son adresse sert de clé d'accès et peut
 * être mise en cache indéfiniment.
 */
@Injectable()
export class GroupVoicesService implements OnModuleInit {
  private readonly logger = new Logger('GroupVoices');
  private readonly dir =
    process.env.GROUP_VOICE_DIR ??
    join(process.cwd(), 'storage', 'group-voices');

  /** Mots vocaux des demandes d'ami : un autre dossier, pour ne pas les servir avec les groupes. */
  private readonly noteDir =
    process.env.FRIEND_NOTE_DIR ??
    join(process.cwd(), 'storage', 'friend-notes');

  constructor(private readonly attachments: AttachmentsService) {}

  async onModuleInit() {
    await mkdir(this.dir, { recursive: true });
    await mkdir(this.noteDir, { recursive: true });
  }

  /** Adresse publique d'une présentation vocale, relative à l'API. */
  static url(file: string): string {
    return `/group-voices/${file}`;
  }

  /**
   * Garde pour de bon le vocal d'une présentation de groupe ou des détails
   * d'un appel (une minute au plus), déjà envoyé par `userId`
   * (`POST /attachments`). Le vocal d'origine reste à effacer, une fois le
   * groupe enregistré (`discardUpload`).
   */
  async adopt(attachmentId: string, userId: string): Promise<StoredVoice> {
    return this.keep(this.dir, attachmentId, userId, {
      maxMs: GROUP_VOICE_DESCRIPTION_MAX_MS,
    });
  }

  /** Garde le vocal d'une demande d'ami (trente secondes au plus), hors du dossier public des groupes. */
  async adoptFriendNote(
    attachmentId: string,
    userId: string,
  ): Promise<StoredVoice> {
    return this.keep(this.noteDir, attachmentId, userId, {
      maxMs: FRIEND_NOTE_VOICE_MAX_MS,
    });
  }

  /**
   * Vérifie un vocal envoyé par `userId` lui-même (jamais celui d'un autre,
   * qu'on effacerait ensuite), sa durée et la signature de son fichier, puis
   * le copie sous un nom aléatoire, hors des pièces jointes, qui expirent.
   */
  private async keep(
    dir: string,
    attachmentId: string,
    userId: string,
    { maxMs }: { maxMs: number },
  ): Promise<StoredVoice> {
    const stored = this.attachments.claim(attachmentId, userId);
    const voice = stored?.attachment.voice;
    if (!stored || !voice) throw new BadRequestException(UNAVAILABLE);
    if (
      voice.durationMs < GROUP_VOICE_DESCRIPTION_MIN_MS ||
      voice.durationMs > maxMs
    ) {
      throw new BadRequestException(
        `Ce vocal dure ${maxMs / 1000} secondes au plus`,
      );
    }

    const head = await readHead(stored.path);
    const format = FORMATS.find((candidate) => candidate.matches(head));
    if (!format) {
      throw new BadRequestException('Format audio non pris en charge');
    }
    const file = `${randomUUID()}.${format.extension}`;
    await copyFile(stored.path, join(dir, file));
    return { file, durationMs: voice.durationMs, waveform: voice.waveform };
  }

  /** Efface le vocal envoyé par `userId`, une fois sa copie durable en place. */
  async discardUpload(attachmentId: string, userId: string) {
    const stored = this.attachments.claim(attachmentId, userId);
    if (stored) await this.attachments.discard([stored.attachment]);
  }

  /** Le fichier `name`, si ce nom est bien celui d'un vocal de groupe ; sinon `null`. */
  find(name: string): VoiceFile | null {
    return this.locate(this.dir, name);
  }

  /** Le fichier `name`, si ce nom est bien celui d'un mot de demande d'ami ; sinon `null`. */
  findFriendNote(name: string): VoiceFile | null {
    return this.locate(this.noteDir, name);
  }

  /** Un nom aléatoire que le service a lui-même donné, dans `dir` ; sinon `null`. */
  private locate(dir: string, name: string): VoiceFile | null {
    if (!VOICE_NAME.test(name)) return null;
    const extension = name.slice(name.lastIndexOf('.') + 1);
    const format = FORMATS.find((item) => item.extension === extension);
    return format ? { path: join(dir, name), mimeType: format.mimeType } : null;
  }

  /** Supprime le vocal d'un groupe disparu (sans effet si `null`). */
  async remove(name: string | null) {
    await this.erase(this.dir, name);
  }

  /** Supprime le vocal d'une demande d'ami terminée (sans effet si `null`). */
  async removeFriendNote(name: string | null) {
    await this.erase(this.noteDir, name);
  }

  private async erase(dir: string, name: string | null) {
    const voice = name ? this.locate(dir, name) : null;
    if (!voice) return;
    await rm(voice.path, { force: true }).catch((error: unknown) =>
      this.logger.warn(`Vocal non supprimé : ${String(error)}`),
    );
  }
}

/** Les premiers octets d'un fichier : de quoi reconnaître sa signature. */
async function readHead(path: string, length = 12): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
