import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ChatModule } from '../chat/chat.module';
import { SocialModule } from '../social/social.module';
import { BroadcastController } from './broadcast.controller';
import { BroadcastService } from './broadcast.service';

/** Une annonce (vocale ou écrite) à plusieurs amis, chacun dans sa conversation privée. */
@Module({
  imports: [AttachmentsModule, ChatModule, SocialModule],
  controllers: [BroadcastController],
  providers: [BroadcastService],
})
export class BroadcastModule {}
