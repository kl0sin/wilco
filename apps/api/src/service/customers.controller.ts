import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import {
  type AddCustomerPerson,
  addCustomerPersonSchema,
  type CreateCustomerCompany,
  createCustomerCompanySchema,
  type CustomerCompanyDetail,
  type CustomerCompanyList,
  type CustomerPerson,
  type UpdateCustomerCompany,
  updateCustomerCompanySchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess, CurrentCaller } from '../access/auth.guard.js';
import type { Caller } from '../access/caller.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { CustomersService } from './customers.service.js';

// Organisation › Customers (Customer Service design, "Who manages what").
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<CustomerCompanyList> {
    return this.customers.list(access);
  }

  @Post()
  create(
    @CurrentCaller() caller: Caller,
    @Body(new ZodPipe(createCustomerCompanySchema)) body: CreateCustomerCompany,
  ): Promise<CustomerCompanyDetail> {
    return this.customers.create(caller, body);
  }

  @Get(':id')
  get(
    @CurrentAccess() access: Access,
    @Param('id', uuidParam) id: string,
  ): Promise<CustomerCompanyDetail> {
    return this.customers.get(access, id);
  }

  @Patch(':id')
  update(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(updateCustomerCompanySchema)) body: UpdateCustomerCompany,
  ): Promise<CustomerCompanyDetail> {
    return this.customers.update(caller, id, body);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
  ): Promise<CustomerCompanyDetail> {
    return this.customers.archive(caller, id);
  }

  @Post(':id/people')
  addPerson(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(addCustomerPersonSchema)) body: AddCustomerPerson,
  ): Promise<CustomerPerson> {
    return this.customers.addPerson(caller, id, body);
  }

  @Post(':id/people/:userId/disable')
  @HttpCode(200)
  disablePerson(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<CustomerPerson> {
    return this.customers.disablePerson(caller, id, userId);
  }

  @Post(':id/people/:userId/enable')
  @HttpCode(200)
  enablePerson(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<CustomerPerson> {
    return this.customers.enablePerson(caller, id, userId);
  }

  @Delete(':id/people/:userId')
  @HttpCode(204)
  removePerson(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<void> {
    return this.customers.removePerson(caller, id, userId);
  }

  @Post(':id/people/:userId/portal-email')
  @HttpCode(202)
  portalEmail(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<void> {
    return this.customers.portalEmail(caller, id, userId);
  }

  @Put(':id/projects/:key')
  @HttpCode(204)
  giveProject(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('key') key: string,
  ): Promise<void> {
    return this.customers.setAccess(caller, id, key, true);
  }

  @Delete(':id/projects/:key')
  @HttpCode(204)
  takeProject(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Param('key') key: string,
  ): Promise<void> {
    return this.customers.setAccess(caller, id, key, false);
  }
}
