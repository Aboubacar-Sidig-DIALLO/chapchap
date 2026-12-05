import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { directKey } from './conversation-access.service';
import { FriendsService } from './friends.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import {
  addFriendSchema,
  idSchema,
  searchQuerySchema,
  type AddFriendInput,
} from './social.schemas';
import { toPublicUser } from './social.utils';
import type {
  FriendLink,
  FriendsOverview,
  Relation,
  SearchResult,
} from './social.types';
import { TemporaryFriendsService } from './temporary-friends.service';

/** Routes réservées aux utilisateurs connectés (garde globale de Better Auth). */
@Controller()
export class FriendsController {
  constructor(
    private readonly friendsService: FriendsService,
    private readonly temporaryFriends: TemporaryFriendsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  /** `GET /users/search?q=` : recherche par nom. */
  @Get('users/search')
  search(
    @Session() session: UserSession,
    @Query('q', new ZodValidationPipe(searchQuerySchema)) query: string,
  ): Promise<SearchResult[]> {
    return this.friendsService.search(session.user.id, query);
  }

  /** `GET /friends` : amis et demandes en cours. */
  @Get('friends')
  overview(@Session() session: UserSession): Promise<FriendsOverview> {
    return this.friendsService.overview(session.user.id);
  }

  /**
   * `POST /friends/:userId` : envoie une demande (pour de bon, ou tempo
   * jusqu'à `expiresAt`, avec un mot écrit ou vocal), ou accepte celle
   * reçue, à ses conditions. L'autre personne en est prévenue en temps réel.
   */
  @Post('friends/:userId')
  @HttpCode(200)
  async add(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
    @Body(new ZodValidationPipe(addFriendSchema)) body: AddFriendInput,
  ): Promise<FriendLink> {
    const me = session.user.id;
    const outcome = await this.friendsService.addFriend(me, userId, body);

    if (outcome.changed) {
      const user = toPublicUser(session.user);
      this.socialGateway.notifyChange(
        [userId],
        outcome.relation === 'friend'
          ? { type: 'friend-accepted', user }
          : {
              type: 'friend-request',
              user,
              expiresAt: outcome.expiresAt,
              message: outcome.message,
              hasVoice: outcome.voice !== null,
            },
      );
      // Mes autres onglets et appareils se mettent à jour, sans annonce.
      this.socialGateway.notifyChange([me]);
    }
    return {
      relation: outcome.relation,
      expiresAt: outcome.expiresAt,
      message: outcome.message,
      voice: outcome.voice,
    };
  }

  /**
   * `POST /friends/:userId/block` : bloque un ami. Vous restez amis, mais
   * plus rien ne passe entre vous : sa conversation se verrouille des deux
   * côtés, et un appel en cours prend fin. Il n'en reçoit aucune annonce.
   */
  @Post('friends/:userId/block')
  @HttpCode(204)
  async block(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    const me = session.user.id;
    if (await this.friendsService.block(me, userId)) {
      this.blockChanged(me, userId, true);
    }
  }

  /** `DELETE /friends/:userId/block` : débloque un ami ; tout redevient possible. */
  @Delete('friends/:userId/block')
  @HttpCode(204)
  async unblock(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    const me = session.user.id;
    if (await this.friendsService.unblock(me, userId)) {
      this.blockChanged(me, userId, false);
    }
  }

  /**
   * `DELETE /friends/:userId` : retire un ami, refuse ou annule une demande.
   * Les listes des deux personnes se mettent à jour, sans annonce : on ne
   * signale pas un refus.
   */
  @Delete('friends/:userId')
  async remove(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<{ relation: Relation }> {
    const me = session.user.id;
    const { relation, changed } = await this.friendsService.removeFriend(
      me,
      userId,
    );

    if (changed) {
      this.socialGateway.notifyChange([me, userId]);
      // Plus amis : leur conversation privée se ferme aussitôt, des deux côtés.
      this.socialEvents.revokeAccess({
        conversationKey: directKey(me, userId),
        userIds: [me, userId],
      });
    }
    return { relation };
  }

  /**
   * `PUT /friends/:userId/keep` : garder ce lien tempo. L'autre n'en
   * sait rien ; s'il l'a gardé aussi, vous restez amis, et tous deux en sont
   * prévenus.
   */
  @Put('friends/:userId/keep')
  @HttpCode(204)
  keep(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    return this.setKept(session, userId, true);
  }

  /** `DELETE /friends/:userId/keep` : se raviser ; le lien finira à sa date. */
  @Delete('friends/:userId/keep')
  @HttpCode(204)
  unkeep(
    @Session() session: UserSession,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    return this.setKept(session, userId, false);
  }

  private async setKept(session: UserSession, userId: string, kept: boolean) {
    const me = session.user.id;
    const { changed, lastingWith } = await this.temporaryFriends.setKept(
      me,
      userId,
      kept,
    );
    if (!changed) return;

    if (lastingWith) {
      this.socialGateway.notifyChange([me], {
        type: 'friend-kept',
        user: lastingWith,
      });
      this.socialGateway.notifyChange([userId], {
        type: 'friend-kept',
        user: toPublicUser(session.user),
      });
    } else {
      // Un choix secret : seuls mes autres onglets et appareils se mettent à jour.
      this.socialGateway.notifyChange([me]);
    }
    this.socialEvents.directUpdated(directKey(me, userId));
  }

  /** Les listes des deux se mettent à jour (sans annonce), leur conversation aussi. */
  private blockChanged(me: string, userId: string, isBlocked: boolean) {
    this.socialGateway.notifyChange([me, userId]);
    this.socialEvents.directBlockChanged({
      conversationKey: directKey(me, userId),
      isBlocked,
    });
  }
}
