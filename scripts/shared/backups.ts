/** Naming and retention of the nightly database backups. */
export const BACKUP_PREFIX = "backups/db-backup-";
const KEY_PATTERN = /^backups\/db-backup-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json$/;
const KEEP_ALL_MS = 30 * 24 * 60 * 60 * 1000;

export const backupKey = (date: Date) =>
  `${BACKUP_PREFIX}${date.toISOString().replace(/[:.]/g, "-")}.json`;

export function backupDate(key: string): Date | undefined {
  const match = KEY_PATTERN.exec(key);
  return match ? new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`) : undefined;
}

/**
 * Keeps everything from the last 30 days and the newest backup of each older
 * month. Age comes from the name: R2's LastModified is reset whenever a backup
 * is copied, which would make old backups look like one month's worth.
 * Files with an unknown name are never selected.
 */
export function backupsToPrune(keys: string[], now: Date): string[] {
  const months = new Set<string>();
  return keys
    .flatMap((key) => {
      const date = backupDate(key);
      return date && now.getTime() - date.getTime() > KEEP_ALL_MS ? [{ key, date }] : [];
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .filter(({ date }) => {
      const month = date.toISOString().slice(0, 7);
      if (months.has(month)) return true;
      months.add(month);
      return false;
    })
    .map(({ key }) => key);
}
