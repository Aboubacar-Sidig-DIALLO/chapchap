import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { SocialModule } from '../social/social.module';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { MessagePublisher } from './message-publisher';
import { UnreadController } from './unread.controller';

@Module({
  // Le module social dit qui peut parler où, et prévient quand cet accès prend fin.
  imports: [AttachmentsModule, SocialModule],
  controllers: [UnreadController],
  providers: [
    ChatGateway,
    ChatService,
    // De quoi déposer un message depuis ailleurs (vocal à plusieurs).
    { provide: MessagePublisher, useExisting: ChatGateway },
  ],
  exports: [ChatService, MessagePublisher],
})
export class ChatModule {}
