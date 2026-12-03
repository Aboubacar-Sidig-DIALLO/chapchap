import { join } from 'node:path';
import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Subscription } from 'rxjs';
import { accountEvents } from '../auth/account-events';
import { PhotoStore } from '../common/photo-store';
import { InjectPrisma } from '../database/database.module';
import type { PrismaClient } from '../generated/prisma/client';
import { PROFILE_PHOTO_PATH } from './profile.constants';

/** Ce que renvoie un changement de photo : la nouvelle adresse, ou `null`. */
export interface ProfilePhoto {
  image: string | null;
}

/**
 * Photos de profil, sur disque (voir `PhotoStore`). Le champ `User.image`
 * garde l'adresse publique de la photo (`/profile-photos/<uuid>.webp`) :
 * elle accompagne l'utilisateur partout où il apparaît (listes d'amis,
 * membres d'un groupe, messages, appels) sans autre requête.
 *
 * Seul ce service écrit ce champ : Better Auth refuse qu'un client y mette
 * une adresse de son choix (voir `src/auth/auth.ts`).
 */
@Injectable()
export class ProfilePhotosService
  extends PhotoStore
  implements OnModuleInit, OnModuleDestroy
{
  private subscription?: Subscription;

  constructor(@InjectPrisma() private readonly prisma: PrismaClient) {
    super(
      process.env.PROFILE_PHOTO_DIR ??
        join(process.cwd(), 'storage', 'profile-photos'),
      'ProfilePhotos',
    );
  }

  async onModuleInit() {
    await this.init();
    // Compte supprimé : sa photo n'a plus de raison d'être.
    this.subscription = accountEvents.deleted$.subscribe(
      ({ image }) => void this.remove(ProfilePhotosService.nameOf(image)),
    );
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  /** Nom du fichier d'une adresse de photo de profil ; `null` pour toute autre valeur. */
  static nameOf(image: string | null | undefined): string | null {
    return image?.startsWith(PROFILE_PHOTO_PATH)
      ? image.slice(PROFILE_PHOTO_PATH.length)
      : null;
  }

  /**
   * Remplace la photo de `userId` (`bytes`), ou la retire (`null`).
   * L'ancienne est supprimée du disque ; amis et membres de ses groupes sont
   * prévenus, comme pour un changement de nom.
   */
  async setPhoto(userId: string, bytes: Buffer | null): Promise<ProfilePhoto> {
    // Format vérifié avant de toucher au compte.
    const name = bytes ? await this.save(bytes) : null;
    const image = name && `${PROFILE_PHOTO_PATH}${name}`;

    try {
      const { image: previous } = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { image: true },
      });
      await this.prisma.user.update({
        where: { id: userId },
        data: { image },
      });
      await this.remove(ProfilePhotosService.nameOf(previous));
    } catch (error) {
      await this.remove(name);
      throw error;
    }

    accountEvents.updated$.next({ userId });
    return { image };
  }
}
