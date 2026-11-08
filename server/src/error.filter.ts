import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type { Request, Response } from 'express';

export class ErrorDto {
  @ApiProperty()
  declare readonly statusCode: number;

  @ApiProperty()
  declare readonly code: string;

  @ApiProperty()
  declare readonly message: string;

  @ApiProperty()
  declare readonly path: string;

  @ApiProperty({ format: 'date-time' })
  declare readonly timestamp: string;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    // Never serialize exception messages: parser errors can contain submitted data.
    const parserStatus = error instanceof Error && 'status' in error ? error.status : undefined;
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : parserStatus === 400
          ? 400
          : parserStatus === 413
            ? 413
            : 500;
    const errors: Readonly<Record<number, readonly [string, string]>> = {
      400: ['BAD_REQUEST', 'Invalid request'],
      404: ['NOT_FOUND', 'Resource not found'],
      413: ['PAYLOAD_TOO_LARGE', 'Request body too large'],
    };
    const [code, message] =
      errors[status] ??
      (status >= 500
        ? ['INTERNAL_ERROR', 'Internal server error']
        : [`HTTP_${status}`, 'Request rejected']);
    response.status(status).json({
      statusCode: status,
      code,
      message,
      path: request.path,
      timestamp: new Date().toISOString(),
    } satisfies ErrorDto);
  }
}
