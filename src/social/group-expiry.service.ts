import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { groupKey } from './conversation-access.service';
import { GroupsService } from './groups.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { GROUP_EXPIRY_SWEEP_MS } from './social.constants';

/**
 * Dissout les groupes éphémères à leur date de fin, comme si leur
 * propriétaire les supprimait : les membres en sont prévenus (annonce et
 * notification), et la conversation se ferme avec ses messages.
 *
 * La date est en base : un balayage régulier (et un premier au démarrage,
 * pour rattraper un arrêt du serveur) suffit, sans minuterie par groupe.
 */
@Injectable()
export class GroupExpiryService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(GroupExpiryService.name);
  private timer?: NodeJS.Timeout;
  /** Un balayage est en cours : le suivant attend son tour, sans chevauchement. */
  private isSweeping = false;

  constructor(
    private readonly groupsService: GroupsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  onApplicationBootstrap() {
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), GROUP_EXPIRY_SWEEP_MS);
    // Le balayage ne doit pas empêcher le processus de s'arrêter.
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Dissout les groupes arrivés à échéance et prévient leurs membres. */
  async sweep(now = new Date()) {
    if (this.isSweeping) return;
    this.isSweeping = true;
    try {
      const dissolved = await this.groupsService.dissolveExpired(now);
      for (const { group, memberIds } of dissolved) {
        this.socialGateway.notifyChange(memberIds, {
          type: 'group-dissolved',
          group,
        });
        this.socialEvents.revokeAccess({
          conversationKey: groupKey(group.id),
          userIds: memberIds,
          isGone: true,
        });
      }
    } catch (error) {
      // Base injoignable un instant : le prochain passage s'en chargera.
      this.logger.error('Dissolution des groupes éphémères impossible', error);
    } finally {
      this.isSweeping = false;
    }
  }
}
