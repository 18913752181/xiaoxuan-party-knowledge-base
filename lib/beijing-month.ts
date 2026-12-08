export function beijingMonthRange(now = new Date()) {
  const local = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, -8)).toISOString();
  const end = new Date(Date.UTC(year, month + 1, 1, -8)).toISOString();
  return { start, end };
}
