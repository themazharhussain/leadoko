import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';

export type AuditRecord = {
  workspaceId: string;
  userId: string;
  action: string;
  targetId?: string;
  details?: Record<string, unknown>;
  requestId?: string;
};

/**
 * Where staff actions are filed (made a super admin, retried jobs). Not a real workspace: no customer workspace can have
 * this id, so a customer's own audit log never shows them, while every entry still pins one workspace id.
 */
export const STAFF_AUDIT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async record(entry: AuditRecord): Promise<void> {
    await this.db.auditEntry.create({ data: entry });
  }

  /** A staff action that belongs to no customer workspace; admin's audit log shows it as "Leadoko staff". */
  async recordStaff(entry: Omit<AuditRecord, 'workspaceId'>): Promise<void> {
    await this.db.auditEntry.create({ data: { ...entry, workspaceId: STAFF_AUDIT_WORKSPACE_ID } });
  }
}
