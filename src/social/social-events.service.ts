import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

/** Des utilisateurs perdent l'accès à une conversation (ami retiré, groupe quitté). */
export interface AccessRevoked {
  conversationKey: string;
  userIds: string[];
  /**
   * La conversation elle-même n'existe plus (groupe supprimé) : ses messages
   * sont effacés, même si personne ne l'a ouverte en ce moment.
   */
  isGone?: boolean;
}

/** Deux amis se bloquent ou se débloquent : leur conversation privée change de droits. */
export interface DirectBlockChanged {
  conversationKey: string;
  /** `true` : la communication vient d'être bloquée ; `false` : rétablie. */
  isBlocked: boolean;
}

/**
 * Événements internes du module social, écoutés par le chat sans que les
 * deux modules dépendent l'un de l'autre.
 */
@Injectable()
export class SocialEvents {
  private readonly accessRevokedSubject = new Subject<AccessRevoked>();
  private readonly groupUpdatedSubject = new Subject<string>();
  private readonly directBlockSubject = new Subject<DirectBlockChanged>();
  private readonly directUpdatedSubject = new Subject<string>();

  /** À écouter pour fermer les conversations devenues interdites. */
  readonly accessRevoked$ = this.accessRevokedSubject.asObservable();

  /**
   * Nom, photo, membres ou droits d'un groupe (son identifiant) ont changé :
   * ses conversations ouvertes se mettent à jour.
   */
  readonly groupUpdated$ = this.groupUpdatedSubject.asObservable();

  /**
   * Blocage posé ou levé entre deux amis : leur conversation ouverte reprend
   * ses droits, et un appel en cours entre eux prend fin.
   */
  readonly directBlockChanged$ = this.directBlockSubject.asObservable();

  /**
   * Un lien tempo a changé (choix de le garder, devenu durable) : les
   * connexions ouvertes sur cette conversation privée (sa clé) se mettent à jour.
   */
  readonly directUpdated$ = this.directUpdatedSubject.asObservable();

  directBlockChanged(event: DirectBlockChanged) {
    this.directBlockSubject.next(event);
  }

  directUpdated(conversationKey: string) {
    this.directUpdatedSubject.next(conversationKey);
  }

  revokeAccess(event: AccessRevoked) {
    this.accessRevokedSubject.next(event);
  }

  groupUpdated(groupId: string) {
    this.groupUpdatedSubject.next(groupId);
  }
}
