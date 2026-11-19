import { type DynamicModule, Module } from '@nestjs/common';
import { AuditLogService } from './audit/audit-log.service.js';
import { CONFIG, type Config } from './config/config.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { StaticWebModule } from './web/static-web.module.js';

@Module({
  imports: [DbModule],
  controllers: [HealthController],
  providers: [ReadinessService, AuditLogService],
})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: config.webDist ? [StaticWebModule.forRoot(config.webDist)] : [],
      providers: [{ provide: CONFIG, useValue: config }],
      exports: [CONFIG],
    };
  }
}
