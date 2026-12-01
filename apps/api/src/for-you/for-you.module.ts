import { Module } from '@nestjs/common';
import { DbModule } from '../db/db.module.js';
import { FollowController } from './follow.controller.js';
import { FollowService } from './follow.service.js';
import { ForYouController } from './for-you.controller.js';
import {
  FOR_YOU_HORIZON_SECONDS,
  FOR_YOU_SETTINGS,
  ForYouService,
  type ForYouSettings,
} from './for-you.service.js';
import { SeenService } from './seen.service.js';

// For you (design 2026-11-30-wilco-for-you): the read, the probe, the look, the seen stamp and following. The settings are one object per app, so an end-to-end spec can set the horizon in seconds through `app.get(FOR_YOU_SETTINGS)`.
@Module({
  imports: [DbModule],
  controllers: [ForYouController, FollowController],
  providers: [
    ForYouService,
    SeenService,
    FollowService,
    {
      provide: FOR_YOU_SETTINGS,
      useFactory: (): ForYouSettings => ({ horizonSeconds: FOR_YOU_HORIZON_SECONDS }),
    },
  ],
  // MCP's get_for_you and get_issue's follow line read through them.
  exports: [ForYouService, FollowService],
})
export class ForYouModule {}
