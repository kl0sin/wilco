import { type DynamicModule, Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { AuditLogService } from './audit/audit-log.service.js';
import { AUTH, createAuth } from './auth/auth.js';
import { CONFIG, type Config } from './config/config.js';
import { DbModule, KYSELY } from './db/db.module.js';
import type { DB } from './db/db.types.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { MembershipService } from './people/membership.service.js';
import { StaticWebModule } from './web/static-web.module.js';

@Module({
  imports: [DbModule],
  controllers: [HealthController],
  providers: [ReadinessService, AuditLogService, MembershipService],
})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: config.webDist ? [StaticWebModule.forRoot(config.webDist)] : [],
      providers: [
        { provide: CONFIG, useValue: config },
        {
          provide: AUTH,
          inject: [KYSELY, AuditLogService, MembershipService],
          useFactory: (db: Kysely<DB>, audit: AuditLogService, membership: MembershipService) =>
            createAuth({
              db,
              config,
              audit,
              beforeSession: (user, origin) =>
                membership.ensure(user, origin).then(() => undefined),
            }),
        },
      ],
      exports: [CONFIG, AUTH],
    };
  }
}
