import 'reflect-metadata';
import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { TerminusModule } from '@nestjs/terminus';
import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AccountsModule } from './accounts.module.js';
import { validateConfig } from './config.js';
import { ErrorDto, ErrorFilter } from './error.filter.js';
import { HealthController } from './health.controller.js';
import { RequestLoggingInterceptor } from './request-logging.js';
import type { RequestLog } from './request-logging.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate: validateConfig }),
    TerminusModule,
    AccountsModule,
  ],
  controllers: [HealthController],
})
class AppModule {}

export async function createApplication(
  options: { readonly log?: (entry: RequestLog) => void } = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
  });
  const logging = new RequestLoggingInterceptor(options.log);
  app.use((request: Request, response: Response, next: NextFunction) => {
    logging.observe(request, response);
    next();
  });
  app.use(json({ limit: '16kb' }));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalInterceptors(logging);
  const config = new DocumentBuilder()
    .setTitle('OnelineBank Stage 1 demo')
    .setVersion('1.0')
    .setDescription(
      'Local in-memory demo. x-demo-uid is spoofable partitioning, NOT authentication. Restart loses all records.',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config, { extraModels: [ErrorDto] });
  for (const path of Object.values(document.paths)) {
    for (const operation of [path.get, path.post, path.patch, path.delete]) {
      if (!operation) continue;
      for (const status of ['400', '404', '500']) {
        operation.responses = {
          ...operation.responses,
          [status]: {
            description: 'Normalized error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorDto' } } },
          },
        };
      }
    }
  }
  SwaggerModule.setup('docs', app, document);
  return app;
}
