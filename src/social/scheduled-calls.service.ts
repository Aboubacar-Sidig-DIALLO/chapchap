import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConversationAccessService } from './conversation-access.service';
import { type DueGroupCall, GroupsService } from './groups.service';
import { OngoingCallsService } from './ongoing-calls.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { SCHEDULED_CALL_SWEEP_MS } from './social.constants';

/**
 * Fait sonner les appels de groupe prévus à leur heure (« Appel à 20:00 »),
 * chez tous les membres, comme si leur auteur lançait l'appel : chacun le
 * rejoint d'un geste. Qui est déjà dans un appel en cours n'est pas dérangé ;
 * un groupe verrouillé entre-temps ne sonne pas.
 *
 * L'heure est en base : un passage toutes les quelques secondes (et un premier
 * au démarrage, pour rattraper un arrêt du serveur) suffit.
 */
@Injectable()
export class ScheduledCallsService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ScheduledCallsService.name);
  private timer?: NodeJS.Timeout;
  /** Un passage est en cours : le suivant attend son tour, sans chevauchement. */
  private isSweeping = false;

  constructor(
    private readonly groupsService: GroupsService,
    private readonly conversationAccess: ConversationAccessService,
    private readonly ongoingCalls: OngoingCallsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  onApplicationBootstrap() {
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SCHEDULED_CALL_SWEEP_MS);
    // Le passage ne doit pas empêcher le processus de s'arrêter.
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Fait sonner les appels dont l'heure est venue, et le dit aux membres. */
  async sweep(now = new Date()) {
    if (this.isSweeping) return;
    this.isSweeping = true;
    try {
      const due = await this.groupsService.takeDueCalls(now);
      for (const call of due) await this.ring(call);
    } catch (error) {
      // Base injoignable un instant : le prochain passage s'en chargera.
      this.logger.error('Appels prévus impossibles à faire sonner', error);
    } finally {
      this.isSweeping = false;
    }
  }

  private async ring({ groupId, by, title }: DueGroupCall) {
    const conversation = await this.conversationAccess.group(groupId);
    if (!conversation) return;

    // L'appel prévu a disparu de la fiche : tous les membres le voient.
    this.socialGateway.notifyChange(conversation.memberIds);
    this.socialEvents.groupUpdated(groupId);
    if (conversation.isLocked) return;

    const inCall = new Set(
      this.ongoingCalls
        .viewFor(conversation.key, by.id)
        ?.participants.map((user) => user.id) ?? [],
    );
    const ringIds = conversation.memberIds.filter((id) => !inCall.has(id));
    this.socialGateway.ringScheduledCall(conversation, ringIds, by, title);
  }
}
