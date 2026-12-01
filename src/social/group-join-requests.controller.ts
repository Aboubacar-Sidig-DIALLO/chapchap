import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  GroupJoinRequestsService,
  type HandledRequest,
} from './group-join-requests.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { idSchema, searchQuerySchema } from './social.schemas';
import type { GroupSearchResult, JoinStatus } from './social.types';
import { toPublicUser } from './social.utils';

const idPipe = new ZodValidationPipe(idSchema);

/**
 * Groupes publics : les trouver, demander à les rejoindre, et, pour le
 * propriétaire et les administrateurs, répondre aux demandes. Réservé aux
 * utilisateurs connectés (garde globale de Better Auth) ; les droits sont
 * vérifiés par `GroupJoinRequestsService`.
 */
@Controller()
export class GroupJoinRequestsController {
  constructor(
    private readonly joinRequests: GroupJoinRequestsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  /** `GET /public-groups?q=` : groupes publics dont le nom correspond. */
  @Get('public-groups')
  search(
    @Session() session: UserSession,
    @Query('q', new ZodValidationPipe(searchQuerySchema)) query: string,
  ): Promise<GroupSearchResult[]> {
    return this.joinRequests.search(session.user.id, query);
  }

  /**
   * `POST /groups/:groupId/join-request` : je demande à rejoindre un groupe
   * public. Ses responsables en sont prévenus. Déjà invité : j'y entre.
   */
  @Post('groups/:groupId/join-request')
  @HttpCode(200)
  async request(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
  ): Promise<{ status: JoinStatus }> {
    const me = session.user.id;
    const outcome = await this.joinRequests.request(me, groupId);

    if (outcome.status === 'member') {
      this.socialGateway.notifyChange(outcome.memberIds);
      this.socialEvents.groupUpdated(groupId);
    } else if (outcome.changed) {
      this.socialGateway.notifyChange(outcome.managerIds, {
        type: 'group-join-request',
        user: toPublicUser(session.user),
        group: outcome.group,
      });
      // Les autres membres voient la demande arriver dans la fiche, sans annonce.
      this.socialGateway.notifyChange([me, ...outcome.memberIds]);
    }
    return { status: outcome.status };
  }

  /** `DELETE /groups/:groupId/join-request` : je retire ma demande. */
  @Delete('groups/:groupId/join-request')
  @HttpCode(204)
  async cancel(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
  ): Promise<void> {
    const me = session.user.id;
    const memberIds = await this.joinRequests.cancel(me, groupId);
    this.socialGateway.notifyChange([me, ...memberIds]);
  }

  /**
   * `POST /groups/:groupId/join-requests/:userId/accept` : il entre dans le
   * groupe (propriétaire ou administrateur). Il en est prévenu.
   */
  @Post('groups/:groupId/join-requests/:userId/accept')
  @HttpCode(204)
  async accept(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
    @Param('userId', idPipe) userId: string,
  ): Promise<void> {
    const handled = await this.joinRequests.accept(
      session.user.id,
      groupId,
      userId,
    );
    this.socialGateway.notifyChange([userId], {
      type: 'group-join-accepted',
      user: toPublicUser(session.user),
      group: handled.group,
    });
    this.notifyMembers(handled, userId);
    this.socialEvents.groupUpdated(groupId);
  }

  /**
   * `DELETE /groups/:groupId/join-requests/:userId` : la demande est refusée
   * (propriétaire ou administrateur). Rien n'est annoncé : on ne signale pas
   * un refus, la demande disparaît simplement.
   */
  @Delete('groups/:groupId/join-requests/:userId')
  @HttpCode(204)
  async decline(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
    @Param('userId', idPipe) userId: string,
  ): Promise<void> {
    const handled = await this.joinRequests.decline(
      session.user.id,
      groupId,
      userId,
    );
    this.socialGateway.notifyChange([userId, ...handled.memberIds]);
  }

  /** Les membres (hors celui qui vient d'être annoncé) se mettent à jour, sans annonce. */
  private notifyMembers({ memberIds }: HandledRequest, announcedId: string) {
    this.socialGateway.notifyChange(
      memberIds.filter((id) => id !== announcedId),
    );
  }
}
