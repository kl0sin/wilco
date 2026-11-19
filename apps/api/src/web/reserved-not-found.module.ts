import { All, Controller, Module, NotFoundException } from '@nestjs/common';

// Unknown paths under /api and /mcp get a JSON 404 instead of the web app or Express's HTML page. Import this module last, or it hides real routes.
@Controller()
class ReservedNotFoundController {
  @All(['api', 'api/{*rest}', 'mcp', 'mcp/{*rest}'])
  notFound(): never {
    throw new NotFoundException();
  }
}

@Module({ controllers: [ReservedNotFoundController] })
export class ReservedNotFoundModule {}
