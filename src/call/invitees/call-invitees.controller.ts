import {
  Body,
  Controller,
  Get,
  GoneException,
  Param,
  Post,
} from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CALL_INVITE_TOKEN_PATTERN } from './call-invitees.constants';
import {
  type StartAdhocCallInput,
  startAdhocCallSchema,
} from './call-invitees.schemas';
import { CallInviteesService } from './call-invitees.service';
import type {
  CallInvitePreview,
  StartedAdhocCall,
} from './call-invitees.types';

const INVITE_GONE =
  'Cette invitation n’est plus valable : elle a expiré, ou l’appel est terminé.';

/**
 * Invitations à un appel entre amis (compte connecté).
 * `GET /call-invites/:token` — aperçu.
 * `POST /call-invites/adhoc` — lancer un appel à plusieurs amis d’un coup.
 */
@Controller('call-invites')
export class CallInviteesController {
  constructor(private readonly invitees: CallInviteesService) {}

  /**
   * Lance un appel à plusieurs amis, sans créer de groupe ni de conversation.
   * Renvoie le jeton de l’hôte pour entrer tout de suite ; les amis sonnent.
   */
  @Post('adhoc')
  startAdhoc(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(startAdhocCallSchema))
    body: StartAdhocCallInput,
  ): Promise<StartedAdhocCall> {
    const { id, name } = session.user;
    return this.invitees.startAdhoc({ id, name }, body.friendIds);
  }

  @Get(':token')
  preview(
    @Session() session: UserSession,
    @Param('token') token: string,
  ): CallInvitePreview {
    if (!CALL_INVITE_TOKEN_PATTERN.test(token)) {
      throw new GoneException(INVITE_GONE);
    }
    return this.invitees.preview(token, session.user.id);
  }
}
