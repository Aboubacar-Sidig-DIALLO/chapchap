import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  type TextBroadcastInput,
  textBroadcastSchema,
  type VoiceBroadcastInput,
  voiceBroadcastSchema,
} from './broadcast.schemas';
import { BroadcastService } from './broadcast.service';
import type { BroadcastResult } from './broadcast.types';

/**
 * Annonces à plusieurs amis, chacune déposée dans sa conversation privée.
 * Routes réservées aux utilisateurs connectés (garde globale de Better Auth).
 */
@Controller('broadcasts')
export class BroadcastController {
  constructor(private readonly broadcast: BroadcastService) {}

  /** `POST /broadcasts/voice` : un vocal déjà envoyé (`POST /attachments`). */
  @Post('voice')
  @HttpCode(200)
  sendVoice(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(voiceBroadcastSchema))
    input: VoiceBroadcastInput,
  ): Promise<BroadcastResult> {
    const { id, name } = session.user;
    return this.broadcast.sendVoice({ id, name }, input);
  }

  /** `POST /broadcasts/text` : un message écrit. */
  @Post('text')
  @HttpCode(200)
  sendText(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(textBroadcastSchema))
    input: TextBroadcastInput,
  ): Promise<BroadcastResult> {
    const { id, name } = session.user;
    return this.broadcast.sendText({ id, name }, input);
  }
}
