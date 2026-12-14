import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Process liveness only. No database or external services are connected yet. */
  @Get()
  getHealth() {
    return { status: 'ok', service: 'beri-backend' };
  }
}
