import { type Db, isUniqueViolation } from '@leadoko/dal/db';

type DayCounter = 'warmupSent' | 'campaignSent' | 'bounces';

/** Adds one to a counter of the mailbox's day row, making the row when it is the day's first count. */
export async function countOnMailboxDay(
  db: Pick<Db, 'mailboxDay'>,
  day: { workspaceId: string; mailboxId: string; day: string },
  counter: DayCounter
): Promise<void> {
  const { workspaceId, mailboxId } = day;
  const bump = () =>
    db.mailboxDay.upsert({
      where: { mailboxId_day: { mailboxId, day: day.day }, workspaceId },
      create: { workspaceId, mailboxId, day: day.day, [counter]: 1 },
      update: { [counter]: { increment: 1 } },
    });
  try {
    await bump();
  } catch (error) {
    // Two counts created the day's row at once; the row exists now, so the second lands on it.
    if (!isUniqueViolation(error)) throw error;
    await bump();
  }
}
