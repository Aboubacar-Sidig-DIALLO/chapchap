import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ChatModule } from '../chat/chat.module';
import { SocialModule } from '../social/social.module';
import { BroadcastController } from './broadcast.controller';
import { VoiceBroadcastService } from './voice-broadcast.service';

/** Un vocal envoyé à plusieurs amis, chacun dans sa conversation privée. */
@Module({
  imports: [AttachmentsModule, ChatModule, SocialModule],
  controllers: [BroadcastController],
  providers: [VoiceBroadcastService],
})
export class BroadcastModule {}
