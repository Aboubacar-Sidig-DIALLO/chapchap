import { Module } from '@nestjs/common';
import { ProfilePhotosController } from './profile-photos.controller';
import { ProfilePhotosService } from './profile-photos.service';
import { ProfileController } from './profile.controller';

/**
 * Profil de l'utilisateur : sa photo. Nom, email et préférences passent par
 * Better Auth (`/api/auth/update-user`).
 */
@Module({
  controllers: [ProfileController, ProfilePhotosController],
  providers: [ProfilePhotosService],
})
export class ProfileModule {}
