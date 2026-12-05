import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { directKey } from './conversation-access.service';
import { SocialEvents } from './social-events.service';
import { SocialGateway } from './social.gateway';
import { FRIENDSHIP_EXPIRY_SWEEP_MS } from './social.constants';
import { TemporaryFriendsService } from './temporary-friends.service';

/**
 * Fait vivre les amis tempo : une heure avant la fin, chacun de ceux
 * qui n'ont pas encore gardé le lien est invité à le faire ; à l'échéance,
 * le lien se dissout comme un retrait, et la conversation se ferme avec ses
 * messages. Chacun apprend seulement que le lien a pris fin, jamais si
 * l'autre voulait le garder.
 *
 * Les dates sont en base : un balayage régulier (et un premier au
 * démarrage, pour rattraper un arrêt du serveur) suffit.
 */
@Injectable()
export class FriendshipExpiryService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(FriendshipExpiryService.name);
  private timer?: NodeJS.Timeout;
  /** Un balayage est en cours : le suivant attend son tour, sans chevauchement. */
  private isSweeping = false;

  constructor(
    private readonly temporaryFriends: TemporaryFriendsService,
    private readonly socialGateway: SocialGateway,
    private readonly socialEvents: SocialEvents,
  ) {}

  onApplicationBootstrap() {
    void this.sweep();
    this.timer = setInterval(
      () => void this.sweep(),
      FRIENDSHIP_EXPIRY_SWEEP_MS,
    );
    // Le balayage ne doit pas empêcher le processus de s'arrêter.
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()) {
    if (this.isSweeping) return;
    this.isSweeping = true;
    try {
      await this.announceEndings(now);
      await this.dissolve(now);
    } catch (error) {
      // Base injoignable un instant : le prochain passage s'en chargera.
      this.logger.error('Balayage des amis tempo impossible', error);
    } finally {
      this.isSweeping = false;
    }
  }

  /** « Garder ? » : seulement à qui n'a pas encore fait son choix. */
  private async announceEndings(now: Date) {
    const ending = await this.temporaryFriends.claimEndingNotices(now);
    for (const { userA, userB, expiresAt, keptByA, keptByB } of ending) {
      const at = expiresAt.toISOString();
      if (!keptByA) {
        this.socialGateway.notifyChange([userA.id], {
          type: 'friend-ending',
          user: userB,
          expiresAt: at,
        });
      }
      if (!keptByB) {
        this.socialGateway.notifyChange([userB.id], {
          type: 'friend-ending',
          user: userA,
          expiresAt: at,
        });
      }
    }
  }

  private async dissolve(now: Date) {
    const dissolved = await this.temporaryFriends.dissolveExpired(now);
    for (const { userA, userB, wasFriends } of dissolved) {
      // Une demande restée sans réponse s'efface des listes, sans annonce.
      if (!wasFriends) {
        this.socialGateway.notifyChange([userA.id, userB.id]);
        continue;
      }
      this.socialGateway.notifyChange([userA.id], {
        type: 'friend-ended',
        user: userB,
      });
      this.socialGateway.notifyChange([userB.id], {
        type: 'friend-ended',
        user: userA,
      });
      this.socialEvents.revokeAccess({
        conversationKey: directKey(userA.id, userB.id),
        userIds: [userA.id, userB.id],
      });
    }
  }
}
