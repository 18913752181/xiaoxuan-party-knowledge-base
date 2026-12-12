export function beijingDay(now = new Date()) {
  const date = new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  return { date, start: new Date(date + "T00:00:00+08:00").toISOString() };
}

