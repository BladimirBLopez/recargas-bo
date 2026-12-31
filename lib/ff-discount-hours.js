export function ffDiscountOpen(config, now = new Date()) {
  const openHour = Number(config?.open_hour);
  const closeHour = Number(config?.close_hour);
  if (!Number.isInteger(openHour) || !Number.isInteger(closeHour) || openHour < 0 || closeHour > 23 || openHour >= closeHour) {
    return false;
  }

  const timeZone = String(config?.timezone || 'America/La_Paz');
  try {
    const hour = Number(new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now));
    return hour >= openHour && hour < closeHour;
  } catch {
    return false;
  }
}
