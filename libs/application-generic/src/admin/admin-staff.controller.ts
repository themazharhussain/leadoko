import { DB, type Db } from '@leadoko/dal/db';
import { Body, Controller, Delete, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Auth } from '../auth/auth.js';
import { AUTH } from '../auth/auth.tokens.js';
import { CurrentViewer, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { AuditService } from '../workspaces/audit.service.js';
import { grantSuperAdmin, planSuperAdmin, revokeSuperAdmin, type StaffDeps } from './grant-super-admin.js';
import { SuperAdminGuard } from './super-admin.guard.js';

// Staff (docs/security.md): the super admins, and adding or removing one. Only a super admin can call these
// (SuperAdminGuard); every change is written to the audit log with who made it.

const staffRow = z.object({ userId: z.string(), email: z.string(), name: z.string() });
const staffReply = z.object({ items: z.array(staffRow) });
const addBody = z.object({ email: z.email().trim().toLowerCase().max(254) });
const addReply = z.object({ userId: z.string(), created: z.boolean() });

@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin/staff')
@UseGuards(SuperAdminGuard)
export class AdminStaffController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly audit: AuditService,
    @Inject(DB) private readonly db: Db
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every super admin, by email' })
  @ApiOkResponse({ schema: apiSchema(staffReply) })
  @ApiErrors(401, 404)
  async list() {
    const users = await this.db.user.findMany({
      where: { role: 'super_admin' },
      select: { id: true, email: true, name: true },
      orderBy: { email: 'asc' },
    });
    return { items: users.map((user) => ({ userId: user.id, email: user.email, name: user.name })) };
  }

  @Post()
  @ApiOperation({ summary: 'Make someone a super admin; an account is made for an email that has none' })
  @ApiBody({ schema: apiSchema(addBody) })
  @ApiOkResponse({ schema: apiSchema(addReply) })
  @ApiErrors(400, 401, 404, 409)
  async add(@CurrentViewer() viewer: Viewer, @Body() body: unknown) {
    const { email } = parseBody(addBody, body);
    if ((await planSuperAdmin(this.auth, email)).kind === 'already') throw new AppError('STAFF_ALREADY_SUPER_ADMIN');
    return grantSuperAdmin(this.deps(), email, { userId: viewer.userId, label: viewer.email });
  }

  @Delete(':userId')
  @ApiOperation({ summary: 'Take the super admin role back; it ends on their next request' })
  @ApiOkResponse({ schema: apiSchema(z.object({ ok: z.literal(true) })) })
  @ApiErrors(401, 404, 409)
  async remove(@CurrentViewer() viewer: Viewer, @Param('userId') userId: string) {
    // Someone must always be left who can add staff back, so nobody removes themselves.
    if (userId === viewer.userId) throw new AppError('STAFF_CANNOT_REMOVE_SELF');
    const staff = await this.db.user.findFirst({ where: { id: userId, role: 'super_admin' } });
    if (!staff) throw new AppError('NOT_FOUND');
    await revokeSuperAdmin(this.deps(), userId, staff.email, { userId: viewer.userId, label: viewer.email });
    return { ok: true as const };
  }

  private deps(): StaffDeps {
    return { auth: this.auth, audit: this.audit };
  }
}
