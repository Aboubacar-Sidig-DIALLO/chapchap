import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { memoryStorage } from 'multer';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { groupKey } from './conversation-access.service';
import { GroupInvitationsService } from './group-invitations.service';
import { type GroupInvited, GroupsService } from './groups.service';
import { SocialEvents } from './social-events.service';
import { GROUP_PHOTO_MAX_SIZE } from './social.constants';
import { SocialGateway } from './social.gateway';
import {
  type CreateGroupInput,
  createGroupSchema,
  type DeleteGroupInput,
  deleteGroupSchema,
  type GroupDescriptionInput,
  groupDescriptionUpdateSchema,
  type GroupLifetimeInput,
  groupLifetimeSchema,
  type GroupLockInput,
  groupLockSchema,
  type GroupMuteInput,
  groupMuteSchema,
  type GroupPermissionsInput,
  groupPermissionsSchema,
  type GroupVisibilityInput,
  groupVisibilitySchema,
  idSchema,
  type InviteToGroupInput,
  inviteToGroupSchema,
  type LeaveGroupInput,
  leaveGroupSchema,
  type RenameGroupInput,
  renameGroupSchema,
  type ScheduleCallInput,
  scheduleCallSchema,
  type UpdateGroupMemberInput,
  updateGroupMemberSchema,
} from './social.schemas';
import type { GroupSummary, SocialNotice } from './social.types';
import { toPublicUser } from './social.utils';

const groupIdPipe = new ZodValidationPipe(idSchema);

/**
 * Routes réservées aux utilisateurs connectés (garde globale de Better Auth).
 * Les droits (membre, administrateur, propriétaire) sont vérifiés par
 * `GroupsService`.
 * Après chaque changement, les membres concernés sont prévenus en temps réel.
 */
@Controller('groups')
export class GroupsController {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly groupInvitations: GroupInvitationsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  /** `GET /groups` : mes groupes. */
  @Get()
  list(@Session() session: UserSession): Promise<GroupSummary[]> {
    return this.groupsService.list(session.user.id);
  }

  /** `GET /groups/:groupId` : un de mes groupes. */
  @Get(':groupId')
  get(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
  ): Promise<GroupSummary> {
    return this.groupsService.get(session.user.id, groupId);
  }

  /**
   * `POST /groups` : crée un groupe ; les personnes choisies (amies ou non)
   * sont invitées et prévenues en temps réel, elles n'entrent qu'en
   * acceptant. Sans invitation, le créateur reste seul membre.
   */
  @Post()
  async create(
    @Session() session: UserSession,
    @Body(new ZodValidationPipe(createGroupSchema)) body: CreateGroupInput,
  ): Promise<GroupSummary> {
    const created = await this.groupsService.create(session.user.id, body);
    this.announceInvitations(session, created);
    // Mes autres onglets et appareils se mettent à jour, sans annonce.
    this.socialGateway.notifyChange([session.user.id]);
    return created.group;
  }

  /** `PATCH /groups/:groupId` : renomme le groupe (propriétaire). */
  @Patch(':groupId')
  async rename(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(renameGroupSchema)) body: RenameGroupInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.rename(
      session.user.id,
      groupId,
      body.name,
    );
    this.notifyMembers(group);
    return group;
  }

  /**
   * `PUT /groups/:groupId/description` : change la présentation du groupe
   * (quelques mots, ou un vocal déjà envoyé), ou la supprime (les deux à
   * `null`). Propriétaire ; les membres la voient aussitôt.
   */
  @Put(':groupId/description')
  async setDescription(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupDescriptionUpdateSchema))
    body: GroupDescriptionInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.setDescription(
      session.user.id,
      groupId,
      body,
    );
    this.notifyMembers(group);
    return group;
  }

  /**
   * `PUT /groups/:groupId/permissions` : ce que les simples membres peuvent
   * faire (propriétaire). Les conversations ouvertes s'y adaptent aussitôt.
   */
  @Put(':groupId/permissions')
  async setPermissions(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupPermissionsSchema))
    body: GroupPermissionsInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.setPermissions(
      session.user.id,
      groupId,
      body,
    );
    this.notifyMembers(group);
    return group;
  }

  /**
   * `PUT /groups/:groupId/visibility` : public (trouvable, on peut demander à
   * le rejoindre) ou privé (sur invitation), propriétaire. Redevenu privé,
   * ses demandes en attente disparaissent, sans annonce.
   */
  @Put(':groupId/visibility')
  async setVisibility(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupVisibilitySchema))
    body: GroupVisibilityInput,
  ): Promise<GroupSummary> {
    const { group, droppedRequesterIds } =
      await this.groupsService.setVisibility(
        session.user.id,
        groupId,
        body.visibility,
      );
    this.notifyMembers(group);
    this.socialGateway.notifyChange(droppedRequesterIds);
    return group;
  }

  /**
   * `PUT /groups/:groupId/lock` : verrouille ou déverrouille le groupe
   * (propriétaire). Les membres en sont prévenus ; leurs conversations
   * ouvertes se figent ou se rouvrent aussitôt, et un appel en cours s'arrête.
   */
  @Put(':groupId/lock')
  async setLocked(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupLockSchema)) body: GroupLockInput,
  ): Promise<GroupSummary> {
    const me = session.user.id;
    const { group, changed } = await this.groupsService.setLocked(
      me,
      groupId,
      body.locked,
    );
    if (changed) {
      const others = group.members
        .map((member) => member.id)
        .filter((id) => id !== me);
      this.socialGateway.notifyChange(others, {
        type: 'group-locked',
        user: toPublicUser(session.user),
        group: { id: group.id, name: group.name },
        locked: body.locked,
      });
      this.socialGateway.notifyChange([me]);
      this.socialEvents.groupUpdated(group.id);
    }
    return group;
  }

  /**
   * `PUT /groups/:groupId/mute` : met le groupe en sourdine pour soi (8 h,
   * 1 semaine, toujours) ou la lève (`duration: null`). Personne d'autre n'en
   * sait rien ; seuls mes autres onglets et appareils se mettent à jour.
   */
  @Put(':groupId/mute')
  async setMute(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupMuteSchema)) body: GroupMuteInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.setMute(
      session.user.id,
      groupId,
      body.duration,
    );
    this.socialGateway.notifyChange([session.user.id]);
    return group;
  }

  /**
   * `PUT /groups/:groupId/lifetime` : nouvelle date de dissolution (prolonger,
   * écourter), ou `null` pour garder le groupe (propriétaire). Les membres
   * voient aussitôt la nouvelle échéance.
   */
  @Put(':groupId/lifetime')
  async setLifetime(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(groupLifetimeSchema)) body: GroupLifetimeInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.setLifetime(
      session.user.id,
      groupId,
      body.expiresAt,
    );
    this.notifyMembers(group);
    return group;
  }

  /**
   * `PUT /groups/:groupId/scheduled-call` : prévoit un appel du groupe
   * (« Appel à 20:00 »), avec son sujet et ses détails, ou le reprogramme.
   * Il faut pouvoir lancer un appel.
   * Les autres membres en sont prévenus ; il sonnera chez tous à l'heure.
   */
  @Put(':groupId/scheduled-call')
  async scheduleCall(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(scheduleCallSchema)) body: ScheduleCallInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.scheduleCall(
      session.user.id,
      groupId,
      body,
    );
    this.announceToOthers(session, group, {
      type: 'group-call-scheduled',
      user: toPublicUser(session.user),
      group: { id: group.id, name: group.name },
      at: body.at.toISOString(),
      title: body.title,
    });
    return group;
  }

  /**
   * `DELETE /groups/:groupId/scheduled-call` : annule l'appel prévu (son
   * auteur, le propriétaire ou un administrateur). Les autres membres le
   * savent : personne n'attend un appel qui ne sonnera pas.
   */
  @Delete(':groupId/scheduled-call')
  async cancelScheduledCall(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.cancelScheduledCall(
      session.user.id,
      groupId,
    );
    this.announceToOthers(session, group, {
      type: 'group-call-cancelled',
      user: toPublicUser(session.user),
      group: { id: group.id, name: group.name },
    });
    return group;
  }

  /**
   * `PUT /groups/:groupId/photo` : nouvelle photo (propriétaire), champ
   * `photo` d'un formulaire multipart. Gardée en mémoire le temps d'en
   * vérifier le format, puis enregistrée.
   */
  @Put(':groupId/photo')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: GROUP_PHOTO_MAX_SIZE, files: 1 },
    }),
  )
  async setPhoto(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<GroupSummary> {
    if (!file) throw new BadRequestException('Aucune photo reçue');
    const group = await this.groupsService.setPhoto(
      session.user.id,
      groupId,
      file.buffer,
    );
    this.notifyMembers(group);
    return group;
  }

  /** `DELETE /groups/:groupId/photo` : retire la photo (propriétaire). */
  @Delete(':groupId/photo')
  async removePhoto(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.setPhoto(
      session.user.id,
      groupId,
      null,
    );
    this.notifyMembers(group);
    return group;
  }

  /**
   * `POST /groups/:groupId/invitations` : invite des personnes dans le
   * groupe, amies ou non (propriétaire ou administrateur). Elles y entreront
   * en acceptant ; qui avait demandé à le rejoindre y entre aussitôt.
   */
  @Post(':groupId/invitations')
  async invite(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(inviteToGroupSchema)) body: InviteToGroupInput,
  ): Promise<GroupSummary> {
    const invited = await this.groupsService.invite(
      session.user.id,
      groupId,
      body.memberIds,
    );
    this.announceInvitations(session, invited);
    const { group, joinedIds } = invited;
    // Ils avaient demandé à entrer : c'est fait, ils l'apprennent.
    this.socialGateway.notifyChange(joinedIds, {
      type: 'group-join-accepted',
      user: toPublicUser(session.user),
      group: { id: group.id, name: group.name },
    });
    // Les membres voient les invitations en attente (et les arrivants) dans la fiche.
    this.socialGateway.notifyChange(
      group.members
        .map((member) => member.id)
        .filter((id) => !joinedIds.includes(id)),
    );
    if (joinedIds.length > 0) this.socialEvents.groupUpdated(group.id);
    return group;
  }

  /**
   * `DELETE /groups/:groupId/invitations/:userId` : annule l'invitation
   * envoyée à `userId` (propriétaire ou administrateur).
   */
  @Delete(':groupId/invitations/:userId')
  @HttpCode(204)
  async cancelInvitation(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    const memberIds = await this.groupInvitations.cancel(
      session.user.id,
      groupId,
      userId,
    );
    // L'invitation disparaît chez l'invité, sans annonce.
    this.socialGateway.notifyChange([userId, ...memberIds]);
  }

  /**
   * `PATCH /groups/:groupId/members/:userId` : nomme ou destitue un
   * administrateur, ou règle les restrictions d'un membre (propriétaire).
   */
  @Patch(':groupId/members/:userId')
  async updateMember(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
    @Body(new ZodValidationPipe(updateGroupMemberSchema))
    body: UpdateGroupMemberInput,
  ): Promise<GroupSummary> {
    const group = await this.groupsService.updateMember(
      session.user.id,
      groupId,
      userId,
      body,
    );
    this.notifyMembers(group);
    return group;
  }

  /** `DELETE /groups/:groupId/members/:userId` : retire un membre (propriétaire). */
  @Delete(':groupId/members/:userId')
  @HttpCode(204)
  async removeMember(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Param('userId', new ZodValidationPipe(idSchema)) userId: string,
  ): Promise<void> {
    const remainingIds = await this.groupsService.removeMember(
      session.user.id,
      groupId,
      userId,
    );
    this.socialGateway.notifyChange([userId, ...remainingIds]);
    this.socialEvents.revokeAccess({
      conversationKey: groupKey(groupId),
      userIds: [userId],
    });
    this.socialEvents.groupUpdated(groupId);
  }

  /**
   * `POST /groups/:groupId/leave` : quitte le groupe. Le propriétaire
   * désigne son successeur (`successorId`) tant qu'il reste des membres.
   */
  @Post(':groupId/leave')
  @HttpCode(204)
  async leave(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(leaveGroupSchema)) body: LeaveGroupInput,
  ): Promise<void> {
    const me = session.user.id;
    const remainingIds = await this.groupsService.leave(
      me,
      groupId,
      body.successorId,
    );
    // Mise à jour silencieuse pour les membres restants et mes autres onglets.
    this.socialGateway.notifyChange([me, ...remainingIds]);
    // Plus membre : la conversation du groupe se ferme pour lui.
    this.socialEvents.revokeAccess({
      conversationKey: groupKey(groupId),
      userIds: [me],
    });
    if (remainingIds.length > 0) this.socialEvents.groupUpdated(groupId);
  }

  /**
   * `DELETE /groups/:groupId` : supprime le groupe pour tous (propriétaire,
   * qui en recopie le nom). Les membres en sont avertis, et sa conversation
   * se ferme avec ses messages.
   */
  @Delete(':groupId')
  @HttpCode(204)
  async delete(
    @Session() session: UserSession,
    @Param('groupId', groupIdPipe) groupId: string,
    @Body(new ZodValidationPipe(deleteGroupSchema)) body: DeleteGroupInput,
  ): Promise<void> {
    const me = session.user.id;
    const { group, memberIds } = await this.groupsService.delete(
      me,
      groupId,
      body.confirmName,
    );
    const others = memberIds.filter((id) => id !== me);
    this.socialGateway.notifyChange(others, {
      type: 'group-deleted',
      user: toPublicUser(session.user),
      group,
    });
    // Mes autres onglets et appareils se mettent à jour, sans annonce.
    this.socialGateway.notifyChange([me]);
    this.socialEvents.revokeAccess({
      conversationKey: groupKey(groupId),
      userIds: memberIds,
      isGone: true,
    });
  }

  /** Annonce l'invitation à ceux qui viennent de la recevoir. */
  private announceInvitations(
    session: UserSession,
    { group, invitedIds }: GroupInvited,
  ) {
    this.socialGateway.notifyChange(invitedIds, {
      type: 'group-invitation',
      user: toPublicUser(session.user),
      group: { id: group.id, name: group.name },
    });
  }

  /**
   * Annonce `notice` aux autres membres ; les onglets et appareils de son
   * auteur se mettent à jour sans annonce, comme les conversations ouvertes.
   */
  private announceToOthers(
    session: UserSession,
    group: GroupSummary,
    notice: SocialNotice,
  ) {
    const me = session.user.id;
    const others = group.members
      .map((member) => member.id)
      .filter((id) => id !== me);
    this.socialGateway.notifyChange(others, notice);
    this.socialGateway.notifyChange([me]);
    this.socialEvents.groupUpdated(group.id);
  }

  /** Mise à jour silencieuse pour les membres, et les conversations ouvertes du groupe. */
  private notifyMembers(group: GroupSummary) {
    this.socialGateway.notifyChange(group.members.map((member) => member.id));
    this.socialEvents.groupUpdated(group.id);
  }
}
