import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { auth } from './auth/auth';
import { BroadcastModule } from './broadcast/broadcast.module';
import { setClientIp } from './auth/client-ip';
import { ImpersonationReadOnlyInterceptor } from './auth/impersonation-read-only.interceptor';
import { CallModule } from './call/call.module';
import { ChatModule } from './chat/chat.module';
import { DatabaseModule } from './database/database.module';
import { InvitesModule } from './invites/invites.module';
import { ProfileModule } from './profile/profile.module';
import { QuietModeModule } from './quiet-mode/quiet-mode.module';
import { ScheduledModule } from './scheduled/scheduled.module';
import { SocialModule } from './social/social.module';
import { TalkieModule } from './talkie/talkie.module';

@Module({
  imports: [
    // Monte Better Auth sur `/api/auth/*` et protège par défaut toutes les
    // routes HTTP : une route publique se déclare avec `@AllowAnonymous()`.
    // `middleware` passe l'IP du client à Better Auth avant chaque requête.
    AuthModule.forRoot({ auth, middleware: setClientIp }),
    DatabaseModule,
    SocialModule,
    ProfileModule,
    InvitesModule,
    QuietModeModule,
    ChatModule,
    CallModule,
    TalkieModule,
    ScheduledModule,
    BroadcastModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Session « en tant que » : consultation seulement.
    { provide: APP_INTERCEPTOR, useClass: ImpersonationReadOnlyInterceptor },
  ],
})
export class AppModule {}
