import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import type { AttachmentsService } from '../attachments/attachments.service';
import { GroupVoicesService, voiceDescriptionOf } from './group-voices.service';

const ALICE = 'alice';
const BOB = 'bob';

const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(32)]);

/** En-tête WAV minimal (RIFF…WAVE), comme après « Reprendre » côté client. */
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32),
]);

describe('GroupVoicesService (présentations vocales des groupes)', () => {
  let root: string;
  let service: GroupVoicesService;
  let uploads: Map<
    string,
    { path: string; durationMs: number | null; uploaderId: string }
  >;
  const discard = jest.fn().mockResolvedValue(undefined);

  /** Un vocal envoyé (`POST /attachments`), avec ces octets et cette durée. */
  async function upload(
    id: string,
    bytes: Buffer,
    durationMs: number | null,
    uploaderId = ALICE,
  ) {
    const path = join(root, `upload-${id}`);
    await writeFile(path, bytes);
    uploads.set(id, { path, durationMs, uploaderId });
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'group-voices-'));
    process.env.GROUP_VOICE_DIR = join(root, 'voices');
    process.env.FRIEND_NOTE_DIR = join(root, 'notes');
    uploads = new Map();
    discard.mockClear();
    const attachments = {
      claim: (id: string, userId: string) => {
        const stored = uploads.get(id);
        if (!stored || stored.uploaderId !== userId) return undefined;
        return {
          path: stored.path,
          attachment: {
            id,
            ...(stored.durationMs !== null && {
              voice: { durationMs: stored.durationMs, waveform: [10, 80] },
            }),
          },
        };
      },
      discard,
    };
    service = new GroupVoicesService(
      attachments as unknown as AttachmentsService,
    );
    await service.onModuleInit();
  });

  afterEach(async () => {
    delete process.env.GROUP_VOICE_DIR;
    delete process.env.FRIEND_NOTE_DIR;
    await rm(root, { recursive: true, force: true });
  });

  it('garde pour de bon un vocal reconnu à sa signature', async () => {
    await upload('a1', WEBM, 12_000);

    const voice = await service.adopt('a1', ALICE);
    expect(voice).toMatchObject({ durationMs: 12_000, waveform: [10, 80] });
    expect(voice.file).toMatch(/\.webm$/);
    expect(service.find(voice.file)?.mimeType).toBe('audio/webm');
    expect(await readdir(join(root, 'voices'))).toEqual([voice.file]);
  });

  it('accepte le WAV produit quand on reprend un vocal', async () => {
    await upload('suite', WAV, 8_000);

    const voice = await service.adoptFriendNote('suite', ALICE);
    expect(voice.file).toMatch(/\.wav$/);
    expect(service.findFriendNote(voice.file)?.mimeType).toBe('audio/wav');
  });

  it('refuse ce qui n’est pas un vocal, ou un format inconnu', async () => {
    await upload('photo', WEBM, null);
    await upload('html', Buffer.from('<html><script>…</script>'), 5_000);

    await expect(service.adopt('photo', ALICE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.adopt('html', ALICE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.adopt('inconnu', ALICE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuse un vocal trop long', async () => {
    await upload('long', WEBM, 61_000);
    await expect(service.adopt('long', ALICE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuse le vocal d’un autre, et ne l’efface pas', async () => {
    await upload('alice-voice', WEBM, 12_000, ALICE);

    await expect(service.adopt('alice-voice', BOB)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await service.discardUpload('alice-voice', BOB);
    expect(discard).not.toHaveBeenCalled();
  });

  it('ne sert que des noms qu’il a lui-même donnés', () => {
    expect(service.find('../../etc/passwd')).toBeNull();
    expect(service.find('abc.webm')).toBeNull();
  });

  it('ne présente un vocal que s’il est complet', () => {
    const base = { voiceDescriptionWaveform: [] };
    expect(
      voiceDescriptionOf({
        ...base,
        voiceDescription: null,
        voiceDescriptionMs: null,
      }),
    ).toBeNull();
    expect(
      voiceDescriptionOf({
        ...base,
        voiceDescription: 'x.webm',
        voiceDescriptionMs: 3000,
      }),
    ).toEqual({ url: '/group-voices/x.webm', durationMs: 3000, waveform: [] });
  });
});
