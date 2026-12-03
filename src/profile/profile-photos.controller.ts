import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import { ProfilePhotosService } from './profile-photos.service';

@Controller('profile-photos')
export class ProfilePhotosController {
  constructor(private readonly profilePhotos: ProfilePhotosService) {}

  /**
   * `GET /profile-photos/:photo` : une photo de profil.
   *
   * Public, comme les photos de groupe : le nom, aléatoire (UUID), sert de
   * clé d'accès et n'est communiqué qu'à ceux qui voient l'utilisateur. Il
   * change à chaque nouvelle photo : le navigateur peut la garder en cache
   * indéfiniment.
   */
  @Get(':photo')
  @AllowAnonymous()
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  download(@Param('photo') name: string): Promise<StreamableFile> {
    return this.profilePhotos.stream(name);
  }
}
