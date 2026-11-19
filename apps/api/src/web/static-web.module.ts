import { type DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';

// Serves the built web app, answering every other GET outside the reserved paths with its index.html so deep links work.
@Module({})
export class StaticWebModule {
  static forRoot(webDist: string): DynamicModule {
    return {
      module: StaticWebModule,
      imports: [
        ServeStaticModule.forRoot({ rootPath: webDist, exclude: ['/api{/*path}', '/mcp{/*path}'] }),
      ],
    };
  }
}
