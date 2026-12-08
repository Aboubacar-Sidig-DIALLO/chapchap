import { randomBytes, randomUUID } from 'node:crypto';
import { copyFile, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { CLEANUP_INTERVAL_MS, MESSAGE_TTL_MS } from '../chat/chat.constants';
import type {
  Attachment,
  ImageMetadata,
  VoiceMetadata,
} from './attachment.types';
import {
  INLINE_TYPES,
  MAX_VOICE_DURATION_MS,
  MAX_WAVEFORM_BARS,
  UPLOAD_DIR,
} from './attachments.constants';

const MAX_NAME_LENGTH = 255;
/** Côté maximal accepté pour les dimensions annoncées d'une image (px). */
const MAX_IMAGE_SIDE = 20_000;

interface StoredAttachment {
  attachment: Attachment;
  /** Emplacement du fichier sur le disque. */
  path: string;
  /** Horodatage (ms) à partir duquel le fichier est supprimé. */
  expiresAt: number;
  /**
   * Qui l'a envoyé (`POST /attachments`) : seul lui peut s'en servir (voir
   * `claim`). Absent sur les copies faites par le serveur, que personne ne
   * peut réutiliser.
   */
  uploaderId?: string;
  /**
   * Joint à un message à vue unique : plus jamais servi par son adresse
   * publique, seulement par un ticket remis à l'ouverture.
   */
  sealed?: boolean;
}

/** Droit, pour un utilisateur, de télécharger une pièce jointe à vue unique, brièvement. */
interface Ticket {
  attachmentId: string;
  userId: string;
  expiresAt: number;
}

/** Champs texte envoyés avec le fichier (formulaire multipart). */
export type UploadFields = Partial<
  Record<'durationMs' | 'waveform' | 'width' | 'height' | 'color', unknown>
>;

/**
 * Multer décode le nom de fichier en latin1 alors que les navigateurs l'envoient
 * en UTF-8 : sans cette conversion, « photo été.jpg » deviendrait « photo Ã©tÃ©.jpg ».
 */
function decodeFileName(originalName: string) {
  const name = Buffer.from(originalName, 'latin1').toString('utf8').trim();
  return name.slice(0, MAX_NAME_LENGTH) || 'fichier';
}

/** `audio/webm;codecs=opus` → `audio/webm`. */
function normalizeMimeType(mimeType: string) {
  return (
    mimeType.split(';')[0].trim().toLowerCase() || 'application/octet-stream'
  );
}

function isWaveform(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_WAVEFORM_BARS &&
    value.every(
      (level) => Number.isInteger(level) && level >= 0 && level <= 100,
    )
  );
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/**
 * Métadonnées d'un vocal, si elles sont valides. Elles ne viennent que du
 * client : des valeurs incohérentes sont ignorées plutôt que de bloquer l'envoi.
 */
function parseVoiceMetadata(
  mimeType: string,
  fields: UploadFields,
): VoiceMetadata | undefined {
  if (!mimeType.startsWith('audio/')) return undefined;

  const durationMs = Number(fields.durationMs);
  if (
    !Number.isInteger(durationMs) ||
    durationMs <= 0 ||
    durationMs > MAX_VOICE_DURATION_MS
  ) {
    return undefined;
  }

  const waveform = parseJson(fields.waveform);
  return { durationMs, waveform: isWaveform(waveform) ? waveform : [] };
}

function isImageSide(value: number) {
  return Number.isInteger(value) && value > 0 && value <= MAX_IMAGE_SIDE;
}

/** Métadonnées d'une image affichable, si elles sont valides (sinon ignorées). */
function parseImageMetadata(
  mimeType: string,
  fields: UploadFields,
): ImageMetadata | undefined {
  if (!mimeType.startsWith('image/') || !INLINE_TYPES.has(mimeType)) {
    return undefined;
  }

  const width = Number(fields.width);
  const height = Number(fields.height);
  const { color } = fields;
  if (
    !isImageSide(width) ||
    !isImageSide(height) ||
    typeof color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(color)
  ) {
    return undefined;
  }

  return { width, height, color: color.toLowerCase() };
}

/** Les fichiers enregistrés portent un UUID pour nom (voir le contrôleur) : rien d'autre n'est supprimé. */
const STORED_FILE_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Registre des pièces jointes, éphémère comme les messages : les métadonnées
 * sont en mémoire, les fichiers sur disque le temps de leur durée de vie
 * (celle du message qui les contient), puis supprimés.
 */
@Injectable()
export class AttachmentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Attachments');
  private readonly attachments = new Map<string, StoredAttachment>();
  private readonly tickets = new Map<string, Ticket>();
  private cleanupTimer?: NodeJS.Timeout;

  /**
   * Au démarrage, les métadonnées en mémoire ont disparu : les fichiers
   * restés sur disque (arrêt du serveur) sont orphelins et supprimés.
   */
  async onModuleInit() {
    await this.removeOrphanFiles();
    this.cleanupTimer = setInterval(
      () => void this.removeExpired(),
      CLEANUP_INTERVAL_MS,
    );
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  register(
    file: Express.Multer.File,
    uploaderId: string,
    fields: UploadFields = {},
  ): Attachment {
    const id = file.filename;
    const mimeType = normalizeMimeType(file.mimetype);
    const voice = parseVoiceMetadata(mimeType, fields);
    const image = parseImageMetadata(mimeType, fields);

    const attachment: Attachment = {
      id,
      name: decodeFileName(file.originalname),
      mimeType,
      size: file.size,
      url: `/attachments/${id}`,
      ...(voice && { voice }),
      ...(image && { image }),
    };

    // Un fichier jamais envoyé dans un message disparaît lui aussi au bout d'une heure.
    this.attachments.set(id, {
      attachment,
      path: file.path,
      expiresAt: Date.now() + MESSAGE_TTL_MS,
      uploaderId,
    });
    return attachment;
  }

  /** La pièce jointe, tant qu'elle n'a pas expiré. */
  find(id: string): StoredAttachment | undefined {
    const stored = this.attachments.get(id);
    return stored && stored.expiresAt > Date.now() ? stored : undefined;
  }

  /** La pièce jointe servie par son adresse publique : ni expirée, ni à vue unique. */
  findPublic(id: string): StoredAttachment | undefined {
    const stored = this.find(id);
    return stored?.sealed ? undefined : stored;
  }

  /**
   * Une pièce jointe désignée par un client, s'il l'a envoyée lui-même.
   *
   * Son id n'est pas secret (il figure dans son adresse, que reçoit chaque
   * participant de la conversation) : sans cette vérification, n'importe qui
   * pourrait la republier ailleurs à son nom, voire la faire effacer (un
   * vocal adopté ou diffusé est supprimé une fois copié). Toute entrée venant
   * d'un client passe donc par ici, jamais par `find` ou `findPublic`.
   */
  claim(id: unknown, userId: string): StoredAttachment | undefined {
    if (typeof id !== 'string') return undefined;
    const stored = this.findPublic(id);
    return stored?.uploaderId === userId ? stored : undefined;
  }

  /**
   * Résout les ids envoyés par `userId` (voir `claim`) ; `null` si l'un d'eux
   * est inconnu, expiré, envoyé par quelqu'un d'autre, ou déjà scellé dans un
   * message à vue unique (qu'on ne pourrait pas, ainsi, faire réapparaître
   * ailleurs).
   */
  resolve(ids: unknown[], userId: string): Attachment[] | null {
    const attachments: Attachment[] = [];

    for (const id of new Set(ids)) {
      const stored = this.claim(id, userId);
      if (!stored) return null;
      attachments.push(stored.attachment);
    }

    return attachments;
  }

  /**
   * Aligne la durée de vie des fichiers sur celle du message qui les contient,
   * qu'elle s'allonge (il attend ses destinataires) ou se raccourcisse (tous
   * l'ont vu) : un fichier ne survit jamais à son message.
   */
  expireAt(attachments: Attachment[], expiresAt: string) {
    const until = Date.parse(expiresAt);
    for (const { id } of attachments) {
      const stored = this.attachments.get(id);
      if (stored) stored.expiresAt = until;
    }
  }

  /**
   * Une copie indépendante d'une pièce jointe (vocal envoyé à plusieurs) :
   * son propre fichier, sa propre adresse, et donc sa propre durée de vie.
   * Rien ne relie les copies entre elles, ni à leur original.
   */
  async duplicate(attachment: Attachment): Promise<Attachment> {
    const source = this.findPublic(attachment.id);
    if (!source) throw new Error(`Pièce jointe ${attachment.id} introuvable`);

    const id = randomUUID();
    const path = join(UPLOAD_DIR, id);
    await copyFile(source.path, path);

    const copy: Attachment = {
      ...source.attachment,
      id,
      url: `/attachments/${id}`,
    };
    this.attachments.set(id, {
      attachment: copy,
      path,
      expiresAt: source.expiresAt,
    });
    return copy;
  }

  /** Joint à un message à vue unique : l'adresse publique ne le sert plus. */
  seal(attachments: Attachment[]) {
    for (const { id } of attachments) {
      const stored = this.attachments.get(id);
      if (stored) stored.sealed = true;
    }
  }

  /** Vocal à écouter ensemble, lancé par son auteur : l'adresse publique le sert de nouveau. */
  unseal(attachments: Attachment[]) {
    for (const { id } of attachments) {
      const stored = this.attachments.get(id);
      if (stored) stored.sealed = false;
    }
  }

  /**
   * Un ticket pour télécharger une pièce jointe à vue unique : aléatoire,
   * réservé à `userId`, valable `ttlMs`. Il tient lieu d'adresse.
   */
  issueTicket(attachmentId: string, userId: string, ttlMs: number): string {
    const token = randomBytes(32).toString('base64url');
    this.tickets.set(token, {
      attachmentId,
      userId,
      expiresAt: Date.now() + ttlMs,
    });
    return token;
  }

  /**
   * La pièce jointe d'un ticket encore valable, présenté par celui à qui il a
   * été remis. Le ticket ne sert qu'une fois : la vue unique est garantie par
   * le serveur, pas seulement par l'interface (rejouer la requête ne donne
   * plus rien). Le client télécharge le fichier d'un bloc et le garde en
   * mémoire le temps de l'affichage : il n'a jamais besoin d'y revenir.
   */
  redeem(token: string, userId: string): StoredAttachment | undefined {
    const ticket = this.tickets.get(token);
    if (!ticket || ticket.userId !== userId) return undefined;
    this.tickets.delete(token);
    return ticket.expiresAt > Date.now()
      ? this.find(ticket.attachmentId)
      : undefined;
  }

  /** Efface tout de suite des pièces jointes (message supprimé) : métadonnées et fichiers. */
  async discard(attachments: Attachment[]) {
    for (const { id } of attachments) {
      const stored = this.attachments.get(id);
      if (!stored) continue;
      this.attachments.delete(id);
      await rm(stored.path, { force: true }).catch((error: unknown) =>
        this.logger.error(`Suppression impossible de ${id} : ${String(error)}`),
      );
    }
  }

  /** Supprime les pièces jointes et les tickets expirés : métadonnées et fichiers. */
  async removeExpired(now = Date.now()) {
    for (const [token, ticket] of this.tickets) {
      if (ticket.expiresAt <= now) this.tickets.delete(token);
    }

    const expired = [...this.attachments].filter(
      ([, stored]) => stored.expiresAt <= now,
    );
    for (const [id, stored] of expired) {
      this.attachments.delete(id);
      await rm(stored.path, { force: true }).catch((error: unknown) =>
        this.logger.error(`Suppression impossible de ${id} : ${String(error)}`),
      );
    }
  }

  private async removeOrphanFiles() {
    const names = await readdir(UPLOAD_DIR).catch(() => [] as string[]);
    const orphans = names.filter((name) => STORED_FILE_NAME.test(name));
    await Promise.all(
      orphans.map((name) => rm(join(UPLOAD_DIR, name), { force: true })),
    );
    if (orphans.length > 0) {
      this.logger.log(
        `${orphans.length} fichier(s) d'une session précédente supprimé(s)`,
      );
    }
  }
}
