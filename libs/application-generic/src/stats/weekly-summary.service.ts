import { DB, type Db, type Workspace } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { appLink, emailContextFrom } from '../notify/email-links.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { displayNameOrFallback } from '../text/display-name.js';
import { addDays, localDay } from '../warmup/shared/local-time.js';
import { StatsService } from './stats.service.js';
import { WeeklyFactsService } from './weekly-facts.service.js';
import { weeklyReportValues } from './weekly-report-values.js';

// The Monday email (docs/portal.md, Weekly summary): last week's campaign numbers for every workspace, to its owners
// and admins. Each workspace claims its week with one conditional update, so a retried job never emails it twice.

const WEEK_DAYS = 7;
const DATE_WORDS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
const SHORT_DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
const DAY_MS = 86_400_000;

@Injectable()
export class WeeklySummaryService {
  private readonly logger = new Logger(WeeklySummaryService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly stats: StatsService,
    private readonly weekly: WeeklyFactsService,
    private readonly lookups: AdminLookups,
    private readonly outbox: EmailOutbox,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** Emails every workspace whose last full week has not been sent yet. Returns how many were sent. */
  async run(now = new Date()): Promise<number> {
    const workspaces = await acrossWorkspaces('the weekly summary goes to every workspace', () =>
      this.db.workspace.findMany({ where: { status: { not: 'closed' } } })
    );
    let sent = 0;
    for (const workspace of workspaces) {
      try {
        if (await this.sendFor(workspace, now)) sent += 1;
      } catch (error) {
        this.logger.error({ err: error, workspaceId: workspace.id }, 'Weekly summary failed');
      }
    }
    return sent;
  }

  private async sendFor(workspace: Workspace, now: Date): Promise<boolean> {
    const week = lastFullWeek(now, workspace.timezone);
    // Only the run that moves the marker sends; a second run finds it moved and sends nothing.
    const claimed = await this.db.workspace.updateMany({
      where: { id: workspace.id, OR: [{ weeklySummarySentFor: null }, { weeklySummarySentFor: { not: week.start } }] },
      data: { weeklySummarySentFor: week.start },
    });
    if (claimed.count === 0) return false;

    const inboxes = await this.stats.inboxes(workspace.id, WEEK_DAYS, undefined, week.endAt);
    const startAt = new Date(`${week.start}T00:00:00Z`);
    const facts = await this.weekly.factsFor(
      workspace.id,
      {
        start: startAt,
        end: new Date(week.endAt.getTime() + 1000),
        previousStart: new Date(startAt.getTime() - WEEK_DAYS * DAY_MS),
      },
      inboxes.totals.cold,
      appLink(emailContextFrom(this.config), '/interested')
    );
    const recipients = await this.db.member.findMany({
      where: { workspaceId: workspace.id, role: { in: ['owner', 'admin'] } },
      select: { userId: true },
    });
    const users = await this.lookups.usersById(recipients.map((member) => member.userId));
    const context = emailContextFrom(this.config);
    for (const [userId, user] of users) {
      const values = weeklyReportValues(facts, {
        firstName: displayNameOrFallback(user.name.split(' ')[0], 'person', 'there'),
        weekStart: shortDate(week.start),
        weekEnd: shortDate(week.end),
        preferencesUrl: appLink(context, '/settings'),
      });
      // One report per workspace, week and person: a re-run of the same Monday never repeats it.
      await this.outbox.queueEmail('updates/weekly-report', user.email, values, [workspace.id, week.start, userId]);
    }
    this.logger.log({ workspaceId: workspace.id, week: week.start, recipients: users.size }, 'Weekly summary sent');
    return true;
  }
}

/** The Monday-to-Sunday week before the one `now` is in, in this timezone. */
export function lastFullWeek(now: Date, timeZone: string): { start: string; end: string; endAt: Date; words: string } {
  const today = localDay(now, timeZone);
  const daysIntoWeek = (today.weekday + 6) % 7;
  const thisMonday = addDays(today.key, -daysIntoWeek);
  const start = addDays(thisMonday, -WEEK_DAYS);
  const end = addDays(thisMonday, -1);
  // The end of the week as a moment: the last second of its Sunday, read in UTC, which is close enough for counts.
  const endAt = new Date(`${end}T23:59:59Z`);
  const startDate = new Date(`${start}T12:00:00Z`);
  const words = `${startDate.toLocaleDateString('en-GB', DATE_WORDS)} to ${new Date(`${end}T12:00:00Z`).toLocaleDateString('en-GB', { ...DATE_WORDS, year: 'numeric' })}`;
  return { start, end, endAt, words };
}

/** "26 Oct 2026", from a YYYY-MM-DD local day. */
function shortDate(dayKey: string): string {
  return new Date(`${dayKey}T12:00:00Z`).toLocaleDateString('en-GB', SHORT_DATE);
}
