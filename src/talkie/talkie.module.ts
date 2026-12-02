import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ChatModule } from '../chat/chat.module';
import { QuietModeModule } from '../quiet-mode/quiet-mode.module';
import { SocialModule } from '../social/social.module';
import { TalkieGateway } from './talkie.gateway';
import { TalkieService } from './talkie.service';
import { TogetherGateway } from './together/together.gateway';
import { TogetherService } from './together/together.service';

/**
 * Le direct d'une conversation : le talkie-walkie (une voix relayée en
 * direct) et l'écoute ensemble (un vocal lancé au même instant pour tous).
 * Les deux partagent le même canal : une seule chose en direct à la fois.
 */
@Module({
  // Le chat dit qui a la conversation ouverte ; le module social, qui a le droit d'y parler ;
  // les heures calmes, qui ne veut pas l'entendre en direct ; les pièces jointes,
  // de quoi libérer un vocal scellé à l'instant où on le lance.
  imports: [AttachmentsModule, ChatModule, SocialModule, QuietModeModule],
  providers: [TalkieGateway, TalkieService, TogetherGateway, TogetherService],
})
export class TalkieModule {}
