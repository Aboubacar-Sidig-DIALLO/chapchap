import {
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { Roles } from '@thallesp/nestjs-better-auth';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import type { KnownDeviceView } from '../auth/known-devices/known-device-view';
import { findFeature, getFeatureCatalog } from './features/feature-catalog';
import type {
  FeatureCatalog,
  FeatureDoc,
} from './features/feature-catalog.types';
import {
  featureSlugSchema,
  idParamSchema,
  type ListUsersQuery,
  listUsersQuerySchema,
} from './admin.schemas';
import { AdminService } from './admin.service';
import type { AdminStats, AdminUserPage } from './admin.types';

/**
 * Lecture pour l'administration, réservée aux comptes de rôle `admin`.
 *
 * Les actions sur les comptes (création, modification, rôle, suspension,
 * sessions, connexion « en tant que », suppression) passent par le plugin
 * Admin de Better Auth (`/api/auth/admin/*`), qui vérifie lui aussi le rôle.
 * Seuls les appareils de confiance, que ce plugin ignore, se gèrent ici.
 */
@Controller('admin')
@Roles(['admin'])
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /** `GET /admin/stats` : vue d'ensemble des comptes. */
  @Get('stats')
  stats(): Promise<AdminStats> {
    return this.adminService.stats();
  }

  /**
   * `GET /admin/users?search=&filter=&sort=&page=` : les comptes, recherchés
   * dans le nom et l'adresse sans tenir compte de la casse (ce que la liste
   * du plugin ne permet pas), avec leur présence.
   */
  @Get('users')
  listUsers(
    @Query(new ZodValidationPipe(listUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<AdminUserPage> {
    return this.adminService.listUsers(query);
  }

  /**
   * `GET /admin/features` : l'annuaire des fonctionnalités (domaines et
   * résumé de chaque fiche). Réservé aux administrateurs : les fiches
   * détaillent le fonctionnement interne, sécurité comprise.
   */
  @Get('features')
  featureCatalog(): FeatureCatalog {
    return getFeatureCatalog();
  }

  /** `GET /admin/features/:slug` : une fiche complète. */
  @Get('features/:slug')
  feature(
    @Param('slug', new ZodValidationPipe(featureSlugSchema)) slug: string,
  ): FeatureDoc {
    const feature = findFeature(slug);
    if (!feature) {
      throw new NotFoundException('Cette fonctionnalité n’est pas documentée.');
    }
    return feature;
  }

  /** `GET /admin/users/:userId/trusted-devices` : ses appareils de confiance. */
  @Get('users/:userId/trusted-devices')
  listTrustedDevices(
    @Param('userId', new ZodValidationPipe(idParamSchema)) userId: string,
  ): Promise<KnownDeviceView[]> {
    return this.adminService.listTrustedDevices(userId);
  }

  /** `DELETE /admin/users/:userId/trusted-devices/:deviceId` : en oublier un. */
  @Delete('users/:userId/trusted-devices/:deviceId')
  @HttpCode(204)
  forgetTrustedDevice(
    @Param('userId', new ZodValidationPipe(idParamSchema)) userId: string,
    @Param('deviceId', new ZodValidationPipe(idParamSchema)) deviceId: string,
  ): Promise<void> {
    return this.adminService.forgetTrustedDevice(userId, deviceId);
  }

  /**
   * `DELETE /admin/users/:userId/trusted-devices` : les oublier tous (compte
   * compromis) ; le mot de passe sera de nouveau demandé partout.
   */
  @Delete('users/:userId/trusted-devices')
  @HttpCode(204)
  forgetAllTrustedDevices(
    @Param('userId', new ZodValidationPipe(idParamSchema)) userId: string,
  ): Promise<void> {
    return this.adminService.forgetAllTrustedDevices(userId);
  }
}
