import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ChatModule } from '../chat/chat.module';
import { SocialModule } from '../social/social.module';
import { ScheduleRequestService } from './schedule-request.service';
import { ScheduledDeliveryService } from './scheduled-delivery.service';
import { ScheduledMessagesService } from './scheduled-messages.service';
import { ScheduledGateway } from './scheduled.gateway';

@Module({
  // Le chat reçoit le message à son heure ; les pièces jointes l'accompagnent ;
  // le module social dit si l'auteur a toujours le droit d'écrire là.
  imports: [ChatModule, AttachmentsModule, SocialModule],
  providers: [
    ScheduledGateway,
    ScheduledMessagesService,
    ScheduleRequestService,
    ScheduledDeliveryService,
  ],
})
export class ScheduledModule {}
