import { join } from 'node:path';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PhotoStore } from '../common/photo-store';

export type { StoredPhoto } from '../common/photo-store';

/** Photos de groupe, sur disque (voir `PhotoStore`). */
@Injectable()
export class GroupPhotosService extends PhotoStore implements OnModuleInit {
  constructor() {
    // Dossier distinct de celui des pièces jointes, qui est vidé à chaque
    // démarrage : une photo de groupe, elle, est durable.
    super(
      process.env.GROUP_PHOTO_DIR ??
        join(process.cwd(), 'storage', 'group-photos'),
      'GroupPhotos',
    );
  }

  async onModuleInit() {
    await this.init();
  }

  /** Adresse publique d'une photo, relative à l'API. */
  static url(photo: string | null): string | null {
    return photo ? `/group-photos/${photo}` : null;
  }
}
