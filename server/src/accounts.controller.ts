import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccountDto, CreateAccountDto, UpdateAccountDto } from './account.dto.js';
import { AccountsService } from './accounts.service.js';
import type { Account } from './accounts.service.js';
import { DemoUid } from './demo-uid.js';

@ApiTags('accounts')
@ApiHeader({
  name: 'x-demo-uid',
  required: false,
  description: 'Demo-only spoofable partition. Default: demo-user. Not authentication.',
  schema: { type: 'string', minLength: 1, maxLength: 128 },
})
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @ApiOkResponse({ type: AccountDto, isArray: true })
  list(@DemoUid() uid: string): readonly Account[] {
    return this.accounts.list(uid);
  }

  @Post()
  @ApiCreatedResponse({ type: AccountDto })
  create(@DemoUid() uid: string, @Body() body: CreateAccountDto): Account {
    return this.accounts.create(uid, body);
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: AccountDto })
  find(@DemoUid() uid: string, @Param('id', new ParseUUIDPipe()) id: string): Account {
    return this.accounts.find(uid, id);
  }

  @Patch(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: AccountDto })
  update(
    @DemoUid() uid: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateAccountDto,
  ): Account {
    if (body.name === undefined && body.bank === undefined && body.account === undefined) {
      throw new BadRequestException();
    }
    return this.accounts.update(uid, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  remove(@DemoUid() uid: string, @Param('id', new ParseUUIDPipe()) id: string): void {
    this.accounts.remove(uid, id);
  }
}
