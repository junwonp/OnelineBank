import { BadRequestException, createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export function parseDemoUid(value: string | readonly string[] | undefined): string {
  if (value === undefined) return 'demo-user';
  if (
    typeof value !== 'string' ||
    value.includes(',') ||
    [...value].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || (code >= 127 && code <= 159);
    })
  ) {
    throw new BadRequestException();
  }
  const uid = value.trim();
  if (uid.length === 0 || uid.length > 128) throw new BadRequestException();
  return uid;
}

export const DemoUid = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const request = context.switchToHttp().getRequest<Request>();
  return parseDemoUid(request.headers['x-demo-uid']);
});
