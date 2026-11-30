import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  type VoiceBroadcastInput,
  voiceBroadcastSchema,
} from './broadcast.schemas';
import type { VoiceBroadcastResult } from './broadcast.types';
import { VoiceBroadcastService } from './voice-broadcast.service';

/** Routes réservées aux utilisateurs connectés (garde globale de Better Auth). */
@Controller('broadcasts')
export class BroadcastController {
  constructor(private readonly voiceBroadcast: VoiceBroadcastService) {}

  /**
   * `POST /broadcasts/voice` : un vocal déjà envoyé (`POST /attachments`)
   * part chez plusieurs amis, chacun dans sa conversation privée.
   */
  @Post('voice')
  @HttpCode(200)
  sendVoice(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(voiceBroadcastSchema))
    input: VoiceBroadcastInput,
  ): Promise<VoiceBroadcastResult> {
    const { id, name } = session.user;
    return this.voiceBroadcast.send({ id, name }, input);
  }
}
