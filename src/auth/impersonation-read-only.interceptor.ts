import {
  type CallHandler,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import type { Request } from 'express';
import { IMPERSONATION_READ_ONLY, isImpersonated } from './session-guards';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Les routes HTTP en lecture seule pour une session « en tant que » : un
 * administrateur consulte, il ne modifie rien au nom de l'utilisateur.
 *
 * Intercepteur plutôt que garde : il s'exécute toujours après le garde
 * d'authentification, qui a déjà déposé la session sur la requête. Les routes
 * de Better Auth (`/api/auth/*`, dont « Revenir à mon compte ») ne passent pas
 * par les contrôleurs Nest et restent donc utilisables.
 */
@Injectable()
export class ImpersonationReadOnlyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() === 'http') {
      const request = context
        .switchToHttp()
        .getRequest<Request & { session?: UserSession | null }>();
      if (
        !SAFE_METHODS.has(request.method) &&
        isImpersonated(request.session?.session)
      ) {
        throw new ForbiddenException(IMPERSONATION_READ_ONLY);
      }
    }
    return next.handle();
  }
}
