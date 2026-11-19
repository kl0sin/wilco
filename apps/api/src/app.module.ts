import { type DynamicModule, Module } from '@nestjs/common';
import { CONFIG, type Config } from './config/config.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { ReservedNotFoundModule } from './web/reserved-not-found.module.js';
import { StaticWebModule } from './web/static-web.module.js';

@Module({
  imports: [DbModule],
  controllers: [HealthController],
  providers: [ReadinessService],
})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      global: true,
      // ReservedNotFoundModule stays last: its catch-all routes would hide any real route registered after it.
      imports: [
        ...(config.webDist ? [StaticWebModule.forRoot(config.webDist)] : []),
        ReservedNotFoundModule,
      ],
      providers: [{ provide: CONFIG, useValue: config }],
      exports: [CONFIG],
    };
  }
}
