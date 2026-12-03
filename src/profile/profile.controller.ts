import {
  BadRequestException,
  Controller,
  Delete,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { memoryStorage } from 'multer';
import {
  type ProfilePhoto,
  ProfilePhotosService,
} from './profile-photos.service';
import { PROFILE_PHOTO_MAX_SIZE } from './profile.constants';

/** Profil de l'utilisateur connecté (garde globale de Better Auth). */
@Controller('profile')
export class ProfileController {
  constructor(private readonly profilePhotos: ProfilePhotosService) {}

  /**
   * `PUT /profile/photo` : nouvelle photo de profil, champ `photo` d'un
   * formulaire multipart. Gardée en mémoire le temps d'en vérifier le
   * format, puis enregistrée.
   */
  @Put('photo')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: PROFILE_PHOTO_MAX_SIZE, files: 1, fields: 0 },
    }),
  )
  setPhoto(
    @Session() session: UserSession,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ProfilePhoto> {
    if (!file) throw new BadRequestException('Aucune photo reçue');
    return this.profilePhotos.setPhoto(session.user.id, file.buffer);
  }

  /** `DELETE /profile/photo` : retire la photo de profil. */
  @Delete('photo')
  removePhoto(@Session() session: UserSession): Promise<ProfilePhoto> {
    return this.profilePhotos.setPhoto(session.user.id, null);
  }
}
