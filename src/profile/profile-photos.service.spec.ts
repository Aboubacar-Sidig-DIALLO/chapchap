import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountEvents } from '../auth/account-events';
import type { PrismaClient } from '../generated/prisma/client';
import { ProfilePhotosService } from './profile-photos.service';

const PNG = Buffer.from('89504e470d0a1a0a0000', 'hex');

describe('ProfilePhotosService', () => {
  let dir: string;
  let image: string | null;
  let failUpdate: boolean;
  let service: ProfilePhotosService;

  const prisma = {
    user: {
      findUniqueOrThrow: () => Promise.resolve({ image }),
      update: ({ data }: { data: { image: string | null } }) => {
        if (failUpdate) return Promise.reject(new Error('base indisponible'));
        image = data.image;
        return Promise.resolve({});
      },
    },
  } as unknown as PrismaClient;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'profile-photos-'));
    process.env.PROFILE_PHOTO_DIR = dir;
    image = null;
    failUpdate = false;
    service = new ProfilePhotosService(prisma);
    await service.onModuleInit();
  });

  afterEach(async () => {
    service.onModuleDestroy();
    delete process.env.PROFILE_PHOTO_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  it('remplace la photo, efface l’ancienne et prévient les proches', async () => {
    const updated: string[] = [];
    const subscription = accountEvents.updated$.subscribe(({ userId }) =>
      updated.push(userId),
    );

    const first = await service.setPhoto('ana', PNG);
    const second = await service.setPhoto('ana', PNG);

    expect(second.image).toMatch(/^\/profile-photos\/[0-9a-f-]{36}\.png$/);
    expect(second.image).not.toBe(first.image);
    expect(await readdir(dir)).toEqual([
      ProfilePhotosService.nameOf(second.image),
    ]);
    expect(updated).toEqual(['ana', 'ana']);
    subscription.unsubscribe();
  });

  it('retire la photo', async () => {
    await service.setPhoto('ana', PNG);
    expect(await service.setPhoto('ana', null)).toEqual({ image: null });
    expect(await readdir(dir)).toEqual([]);
  });

  it('ne laisse aucun fichier orphelin si le compte ne peut être mis à jour', async () => {
    failUpdate = true;
    await expect(service.setPhoto('ana', PNG)).rejects.toThrow();
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuse ce qui n’est pas une image', async () => {
    await expect(
      service.setPhoto('ana', Buffer.from('<svg onload=alert(1)>')),
    ).rejects.toThrow('Choisissez une image JPEG, PNG ou WebP');
  });

  it('ne reconnaît que ses propres adresses', () => {
    expect(
      ProfilePhotosService.nameOf('https://evil.example/x.png'),
    ).toBeNull();
    expect(ProfilePhotosService.nameOf(null)).toBeNull();
    expect(ProfilePhotosService.nameOf('/profile-photos/a.png')).toBe('a.png');
  });
});
