import { randomUUID } from 'node:crypto';
import { ConsoleLogger } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';

export interface RequestLog {
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly durationMs: number;
  readonly requestId: string;
}

export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly observed = new WeakSet<Response>();
  private readonly logger = new ConsoleLogger('HTTP', { json: true });
  constructor(
    private readonly sink: (entry: RequestLog) => void = (entry) => this.logger.log(entry),
  ) {}

  observe(request: Request, response: Response): void {
    if (this.observed.has(response)) return;
    this.observed.add(response);
    const requestId = randomUUID();
    const start = performance.now();
    response.setHeader('x-request-id', requestId);
    // Middleware installs this before parsing, so malformed JSON and 404s are covered too.
    response.once('finish', () => {
      const route: unknown = request.route;
      const template =
        typeof route === 'object' &&
        route !== null &&
        'path' in route &&
        typeof route.path === 'string'
          ? route.path
          : 'unmatched';
      this.sink({
        method: request.method,
        route: template,
        status: response.statusCode,
        durationMs: Math.max(0, performance.now() - start),
        requestId,
      });
    });
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    this.observe(http.getRequest<Request>(), http.getResponse<Response>());
    return next.handle();
  }
}
