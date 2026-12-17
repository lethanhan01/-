export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const viDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VIETNAM_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const viTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VIETNAM_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

function getPart(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((part) => part.type === type)?.value ?? '';
}

export function formatDateVi(value: string | number | Date): string {
  const parts = viDateFormatter.formatToParts(toDate(value));
  const day = getPart(parts, 'day');
  const month = getPart(parts, 'month');
  const year = getPart(parts, 'year');
  return `${day}/${month}/${year}`;
}

export function formatTimeVi(value: string | number | Date): string {
  const parts = viTimeFormatter.formatToParts(toDate(value));
  const hour = getPart(parts, 'hour');
  const minute = getPart(parts, 'minute');
  return `${hour}:${minute}`;
}

export function formatDateTimeVi(value: string | number | Date): string {
  return `${formatTimeVi(value)} ${formatDateVi(value)}`;
}
