import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GroupInvitationsService } from './group-invitations.service';
import { GroupsService } from './groups.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { idSchema } from './social.schemas';
import type { GroupInvitation, GroupSummary } from './social.types';
import { toPublicUser } from './social.utils';

const invitationIdPipe = new ZodValidationPipe(idSchema);

/**
 * Invitations reçues à rejoindre un groupe. Réservé aux utilisateurs
 * connectés (garde globale de Better Auth) ; chacun ne voit et ne répond
 * qu'aux siennes (vérifié par `GroupInvitationsService`).
 */
@Controller('group-invitations')
export class GroupInvitationsController {
  constructor(
    private readonly groupInvitations: GroupInvitationsService,
    private readonly groupsService: GroupsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  /** `GET /group-invitations` : mes invitations en attente. */
  @Get()
  list(@Session() session: UserSession): Promise<GroupInvitation[]> {
    return this.groupInvitations.listFor(session.user.id);
  }

  /**
   * `POST /group-invitations/:invitationId/accept` : je rejoins le groupe.
   * Son auteur l'apprend ; les autres membres voient arriver le nouveau venu.
   */
  @Post(':invitationId/accept')
  async accept(
    @Session() session: UserSession,
    @Param('invitationId', invitationIdPipe) invitationId: string,
  ): Promise<GroupSummary> {
    const me = session.user.id;
    const { group, inviterId, joined, memberIds } =
      await this.groupInvitations.accept(me, invitationId);

    if (joined) {
      this.socialGateway.notifyChange([inviterId], {
        type: 'invite-accepted',
        user: toPublicUser(session.user),
        group,
      });
      const others = memberIds.filter((id) => id !== inviterId);
      this.socialGateway.notifyChange([...new Set([me, ...others])]);
      this.socialEvents.groupUpdated(group.id);
    } else {
      this.socialGateway.notifyChange([me]);
    }
    return this.groupsService.get(me, group.id);
  }

  /**
   * `POST /group-invitations/:invitationId/decline` : je ne rejoins pas le
   * groupe. Rien n'est annoncé : l'invitation disparaît des listes en attente.
   */
  @Post(':invitationId/decline')
  @HttpCode(204)
  async decline(
    @Session() session: UserSession,
    @Param('invitationId', invitationIdPipe) invitationId: string,
  ): Promise<void> {
    const me = session.user.id;
    const groupId = await this.groupInvitations.decline(me, invitationId);
    const memberIds = await this.groupInvitations.memberIds(groupId);
    this.socialGateway.notifyChange([me, ...memberIds]);
  }
}
