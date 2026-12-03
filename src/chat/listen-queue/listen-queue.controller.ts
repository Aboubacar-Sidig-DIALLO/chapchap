import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UnheardVoice } from '../chat.types';
import {
  type VoiceListenInput,
  voiceListenSchema,
} from './listen-queue.schemas';
import { ListenQueueService } from './listen-queue.service';

/** File d'écoute de l'accueil (routes réservées aux utilisateurs connectés). */
@Controller('conversations')
export class ListenQueueController {
  constructor(private readonly listenQueue: ListenQueueService) {}

  /** `GET /conversations/unheard-voices` : vos vocaux en attente, de toutes vos conversations, dans l'ordre d'écoute. */
  @Get('unheard-voices')
  unheard(@Session() session: UserSession): Promise<UnheardVoice[]> {
    return this.listenQueue.unheardFor(session.user.id);
  }

  /**
   * `POST /conversations/voice-listens` : où en est l'écoute d'un vocal de la
   * file ; `percent: 100` le marque écouté (et vu).
   */
  @Post('voice-listens')
  @HttpCode(204)
  async record(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(voiceListenSchema)) body: VoiceListenInput,
  ): Promise<void> {
    const { id, name } = session.user;
    await this.listenQueue.record({ id, name }, body);
  }
}
