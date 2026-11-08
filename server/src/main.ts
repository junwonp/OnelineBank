import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createApplication } from './application.js';

async function main(): Promise<void> {
  const app = await createApplication();
  const config = app.get(ConfigService);
  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('PORT'), config.getOrThrow<string>('HOST'));
}

main().catch((error: unknown) => {
  // Startup failures must not print environment values or exception payloads.
  new ConsoleLogger('Bootstrap').error(
    error instanceof Error ? 'Server startup failed' : 'Unknown startup failure',
  );
  process.exitCode = 1;
});
