import { Controller, Delete, HttpCode, Param, Put } from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PinsService } from './pins.service';
import { SocialGateway } from './social.gateway';
import { idSchema } from './social.schemas';

const idPipe = new ZodValidationPipe(idSchema);

/**
 * Épingler ses amis ou groupes préférés en haut de l'accueil (`PUT`), ou les
 * remettre à leur place (`DELETE`). Un choix personnel : seuls mes autres
 * onglets et appareils se mettent à jour, l'autre n'en sait rien.
 */
@Controller('pins')
export class PinsController {
  constructor(
    private readonly pinsService: PinsService,
    private readonly socialGateway: SocialGateway,
  ) {}

  /** `PUT /pins/friends/:userId` */
  @Put('friends/:userId')
  @HttpCode(204)
  async pinFriend(
    @Session() session: UserSession,
    @Param('userId', idPipe) friendId: string,
  ) {
    const me = session.user.id;
    this.refresh(me, await this.pinsService.pinFriend(me, friendId));
  }

  /** `DELETE /pins/friends/:userId` */
  @Delete('friends/:userId')
  @HttpCode(204)
  async unpinFriend(
    @Session() session: UserSession,
    @Param('userId', idPipe) friendId: string,
  ) {
    const me = session.user.id;
    this.refresh(me, await this.pinsService.unpinFriend(me, friendId));
  }

  /** `PUT /pins/groups/:groupId` */
  @Put('groups/:groupId')
  @HttpCode(204)
  async pinGroup(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
  ) {
    const me = session.user.id;
    this.refresh(me, await this.pinsService.pinGroup(me, groupId));
  }

  /** `DELETE /pins/groups/:groupId` */
  @Delete('groups/:groupId')
  @HttpCode(204)
  async unpinGroup(
    @Session() session: UserSession,
    @Param('groupId', idPipe) groupId: string,
  ) {
    const me = session.user.id;
    this.refresh(me, await this.pinsService.unpinGroup(me, groupId));
  }

  /** Mes autres onglets et appareils suivent, sans annonce. */
  private refresh(userId: string, changed: boolean) {
    if (changed) this.socialGateway.notifyChange([userId]);
  }
}
