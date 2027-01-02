// How long a request is kept (spec §9): RETENTION_MONTHS from its last activity. The privacy
// note promises it, and the nightly Cron Trigger keeps the promise by deleting what expired.

/** RETENTION_MONTHS as a number; anything but a whole number of months, 1 or more, throws. */
export function retentionMonths(env: Env): number {
  const months = Number(env.RETENTION_MONTHS);
  if (!Number.isInteger(months) || months < 1) {
    throw new Error('RETENTION_MONTHS must be a whole number of months, 1 or more');
  }
  return months;
}

/**
 * The moment `months` before `now`, in UTC. On a day the earlier month does not have, it is
 * that month's last day: one month before 31 March is 28 (or 29) February, not 3 March.
 */
export function cutoff(now: Date, months: number): Date {
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(now.getUTCDate(), lastDay),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds()
    )
  );
}

/**
 * Deletes the requests whose last activity is older than the retention period at `now`, with
 * their history (the events go by cascade), and returns how many requests went.
 */
export async function purgeExpired(env: Env, now: Date): Promise<number> {
  const before = cutoff(now, retentionMonths(env)).toISOString();
  // Counted from RETURNING: D1's meta.changes also counts the events deleted by cascade.
  const { results } = await env.DB.prepare(
    'DELETE FROM requests WHERE last_activity_at < ? RETURNING id'
  )
    .bind(before)
    .all();
  return results.length;
}
