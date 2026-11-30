import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { SocialModule } from '../social/social.module';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';

/** Invitations éphémères (lien ou QR code) : devenir ami, ou rejoindre un groupe. */
@Module({
  // Le mot vocal d'une invitation est une pièce jointe (vocal).
  imports: [AttachmentsModule, SocialModule],
  controllers: [InvitesController],
  providers: [InvitesService],
})
export class InvitesModule {}
