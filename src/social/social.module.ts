import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { PushModule } from '../push/push.module';
import { AccountEventsListener } from './account-events.listener';
import { ConversationAccessService } from './conversation-access.service';
import { FriendNotesController } from './friend-notes.controller';
import { FriendsController } from './friends.controller';
import { FriendsService } from './friends.service';
import { FriendshipExpiryService } from './friendship-expiry.service';
import { GroupExpiryService } from './group-expiry.service';
import { GroupInvitationsController } from './group-invitations.controller';
import { GroupInvitationsService } from './group-invitations.service';
import { GroupJoinRequestsController } from './group-join-requests.controller';
import { GroupJoinRequestsService } from './group-join-requests.service';
import { GroupPhotosController } from './group-photos.controller';
import { GroupPhotosService } from './group-photos.service';
import { GroupVoicesController } from './group-voices.controller';
import { GroupVoicesService } from './group-voices.service';
import { GroupsController } from './groups.controller';
import { GroupsService } from './groups.service';
import { OngoingCallsService } from './ongoing-calls.service';
import { PinsController } from './pins.controller';
import { PinsService } from './pins.service';
import { PresenceService } from './presence.service';
import { ScheduledCallsService } from './scheduled-calls.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { TemporaryFriendsService } from './temporary-friends.service';

/**
 * Amis (recherche, demandes) et groupes d'amis, avec leur temps réel.
 * Expose au chat qui peut parler où, et quand cet accès prend fin ; reçoit
 * du module d'appel les appels en cours, pour les annoncer.
 */
@Module({
  // Ce qui est annoncé sur l'accueil l'est aussi par notification push ; la
  // présentation vocale d'un groupe arrive comme une pièce jointe.
  imports: [PushModule, AttachmentsModule],
  controllers: [
    FriendsController,
    FriendNotesController,
    GroupsController,
    GroupInvitationsController,
    GroupJoinRequestsController,
    GroupPhotosController,
    GroupVoicesController,
    PinsController,
  ],
  providers: [
    PinsService,
    AccountEventsListener,
    FriendsService,
    TemporaryFriendsService,
    FriendshipExpiryService,
    GroupsService,
    GroupExpiryService,
    ScheduledCallsService,
    GroupInvitationsService,
    GroupJoinRequestsService,
    GroupPhotosService,
    GroupVoicesService,
    SocialGateway,
    SocialEvents,
    ConversationAccessService,
    PresenceService,
    OngoingCallsService,
  ],
  exports: [
    FriendsService,
    TemporaryFriendsService,
    GroupsService,
    SocialGateway,
    SocialEvents,
    ConversationAccessService,
    PresenceService,
    OngoingCallsService,
  ],
})
export class SocialModule {}
