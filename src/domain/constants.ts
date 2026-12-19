import type { ShiftPeriod, Weekday } from './types';

export const HANOI_BOUNDS = {
  minLat: 20.5,
  maxLat: 21.5,
  minLng: 105.2,
  maxLng: 106.2,
} as const;

export const HANOI_DEFAULT_CENTER = {
  lat: 21.0285,
  lng: 105.8542,
} as const;

export const PHOTO_FALLBACK = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360"><rect width="600" height="360" fill="#E2E8F0"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#475569" font-family="sans-serif" font-size="20">Ảnh thực tế nơi làm việc</text></svg>'
)}`;

export const PERIOD_TO_SHIFT: Record<
  ShiftPeriod,
  { label: string; days: Weekday[]; startHour: number; endHour: number }
> = {
  morning: {
    label: 'Ca Sáng T2-T4-T6 (08:00 - 12:00)',
    days: ['mon', 'wed', 'fri'],
    startHour: 8,
    endHour: 12,
  },
  afternoon: {
    label: 'Ca Chiều T3-T5 (13:30 - 17:30)',
    days: ['tue', 'thu'],
    startHour: 14,
    endHour: 18,
  },
  evening: {
    label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)',
    days: ['mon', 'wed', 'fri'],
    startHour: 18,
    endHour: 22,
  },
  weekend: {
    label: 'Ca Cuối tuần T7-CN (08:30 - 12:30)',
    days: ['sat', 'sun'],
    startHour: 9,
    endHour: 13,
  },
};

export const MAX_EVIDENCE_IMAGES = 3;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_CV_BYTES = 10 * 1024 * 1024;

export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const ALLOWED_CV_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
