import { Controller, Get } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ChatService } from './chat.service';
import type { UnreadConversation } from './chat.types';

/** Routes réservées aux utilisateurs connectés (garde globale de Better Auth). */
@Controller()
export class UnreadController {
  constructor(private readonly chatService: ChatService) {}

  /**
   * `GET /conversations/unread` : vos messages pas encore vus, par
   * conversation, y compris ceux reçus pendant votre absence. L'accueil en
   * tire ses pastilles dès la connexion ; les suivants arrivent en temps réel.
   */
  @Get('conversations/unread')
  unread(@Session() session: UserSession): UnreadConversation[] {
    return this.chatService.unreadFor(session.user.id);
  }
}
