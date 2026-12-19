import { HANOI_BOUNDS } from './constants';
import {
  BusyScheduleMap,
  CanonicalJob,
  CommunityPost,
  CompanySummary,
  CriteriaRatings,
  DedupeStats,
  JobShift,
  JobStatus,
  RawJobListing,
  RawJobSummary,
  WEEKDAYS,
  Weekday,
} from './types';

export interface DeduplicateResult<T extends RawJobSummary = RawJobListing> extends DedupeStats {
  jobs: Array<T & { mergedSources: string[]; duplicateCount: number }>;
}

export const JOB_STATUS_META: Record<JobStatus, { label: string; color: string }> = {
  new: { label: 'Đang tuyển', color: 'brand' },
  urgent: { label: 'Tuyển gấp', color: 'warning' },
};

const WEEKDAY_LABEL_MAP = Object.fromEntries(WEEKDAYS.map((d) => [d.key, d.shortLabel])) as Record<
  Weekday,
  string
>;

/**
 * Hides expired listings and merges duplicate job listings gathered from multiple sources.
 */
export function deduplicateAndFilterJobs(
  rawJobs: RawJobListing[],
  nowMs?: number
): DeduplicateResult<RawJobListing> & { jobs: CanonicalJob[] };
export function deduplicateAndFilterJobs<T extends RawJobSummary>(
  rawJobs: T[],
  nowMs?: number
): DeduplicateResult<T>;
export function deduplicateAndFilterJobs<T extends RawJobSummary>(
  rawJobs: T[],
  nowMs: number = Date.now()
): DeduplicateResult<T> {
  let expiredHiddenCount = 0;
  let mergedDuplicatesCount = 0;
  const groups = new Map<string, T[]>();

  for (const job of rawJobs) {
    const expiresMs = Date.parse(job.expiresAt);
    if (!Number.isNaN(expiresMs) && expiresMs <= nowMs) {
      expiredHiddenCount += 1;
      continue;
    }
    const existing = groups.get(job.dedupeKey);
    if (existing) {
      existing.push(job);
    } else {
      groups.set(job.dedupeKey, [job]);
    }
  }

  const jobs: Array<T & { mergedSources: string[]; duplicateCount: number }> = [];

  for (const list of groups.values()) {
    list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const primary = list[0];
    const mergedSources = Array.from(new Set(list.map((item) => item.sourceName)));
    const duplicateCount = list.length;
    if (duplicateCount > 1) {
      mergedDuplicatesCount += duplicateCount - 1;
    }
    jobs.push({
      ...primary,
      mergedSources,
      duplicateCount,
    });
  }

  return { jobs, expiredHiddenCount, mergedDuplicatesCount };
}

export interface ShiftMatchDetail {
  shift: JobShift;
  fitsSchedule: boolean;
  conflicts: string[];
}

export interface JobScheduleMatch {
  shiftDetails: ShiftMatchDetail[];
  matchingCount: number;
  totalCount: number;
  matchPercent: number;
  isMatch: boolean;
}

export function computeJobScheduleMatch(
  shifts: JobShift[],
  busyMap: BusyScheduleMap
): JobScheduleMatch {
  const shiftDetails: ShiftMatchDetail[] = shifts.map((shift) => {
    const conflicts: string[] = [];
    for (const day of shift.days) {
      const busyMinutes = busyMap[day] ?? [];
      const startMinute = shift.startHour * 60;
      const endMinute = shift.endHour * 60;
      let earliestConflict: number | null = null;
      for (let i = 0; i < busyMinutes.length; i += 1) {
        const minute = busyMinutes[i];
        if (minute >= startMinute && minute < endMinute) {
          if (earliestConflict === null || minute < earliestConflict) {
            earliestConflict = minute;
            if (earliestConflict === startMinute) {
              break;
            }
          }
        }
      }
      if (earliestConflict !== null) {
        const h = Math.floor(earliestConflict / 60);
        const m = earliestConflict % 60;
        conflicts.push(
          `${WEEKDAY_LABEL_MAP[day]} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
        );
      }
    }
    return {
      shift,
      fitsSchedule: conflicts.length === 0,
      conflicts,
    };
  });

  const matchingCount = shiftDetails.filter((d) => d.fitsSchedule).length;
  const totalCount = shifts.length;
  const matchPercent = totalCount > 0 ? Math.round((matchingCount / totalCount) * 100) : 0;

  return {
    shiftDetails,
    matchingCount,
    totalCount,
    matchPercent,
    isMatch: matchingCount > 0,
  };
}

export function computeFreeSummary(busyMap: BusyScheduleMap): {
  totalBusyHours: number;
  totalFreeHours: number;
  freeBlocksByDay: { dayLabel: string; ranges: string[] }[];
} {
  let totalBusyHours = 0;
  const freeBlocksByDay: { dayLabel: string; ranges: string[] }[] = [];

  for (const day of WEEKDAYS) {
    const busy = new Set((busyMap[day.key] ?? []).filter((minute) => minute >= 0 && minute < 1440));
    const freeMinutes = 1440 - busy.size;
    totalBusyHours += (1440 - freeMinutes) / 60;

    const formatMinute = (minute: number) =>
      `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

    const ranges: string[] = [];
    let rangeStart: number | null = null;
    for (let minute = 0; minute <= 1440; minute += 1) {
      if (minute < 1440 && !busy.has(minute)) {
        if (rangeStart === null) {
          rangeStart = minute;
        }
      } else if (rangeStart !== null) {
        if (minute - rangeStart >= 180) {
          ranges.push(`${formatMinute(rangeStart)}-${formatMinute(minute)}`);
        }
        rangeStart = null;
      }
    }
    if (ranges.length > 0) {
      freeBlocksByDay.push({ dayLabel: day.shortLabel, ranges });
    }
  }

  return {
    totalBusyHours: Math.round(totalBusyHours * 100) / 100,
    totalFreeHours: Math.round((168 - totalBusyHours) * 100) / 100,
    freeBlocksByDay,
  };
}

export function isWithinHanoiBounds(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  return (
    lat >= HANOI_BOUNDS.minLat &&
    lat <= HANOI_BOUNDS.maxLat &&
    lng >= HANOI_BOUNDS.minLng &&
    lng <= HANOI_BOUNDS.maxLng
  );
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

export type CriteriaRatingKey = keyof CriteriaRatings;

export const REPUTATION_TOOLTIP =
  'Điểm uy tín tích lũy khi sinh viên đăng đánh giá xác thực (+10đ), chia sẻ tin an toàn (+15đ) hoặc được cộng đồng bình chọn hữu ích.';

export const CRITERIA_RATING_ITEMS: {
  key: CriteriaRatingKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'salaryTransparency',
    label: 'Minh bạch lương',
    description: 'Lương thực nhận có đúng như tin tuyển dụng, trả đúng hạn và không thu phí ẩn.',
  },
  {
    key: 'environment',
    label: 'Môi trường',
    description: 'Thái độ của quản lý, đồng nghiệp và mức độ an toàn, thoải mái tại nơi làm việc.',
  },
  {
    key: 'scheduleFlexibility',
    label: 'Linh hoạt lịch',
    description:
      'Mức độ hỗ trợ đổi ca, sắp xếp giờ làm phù hợp với lịch học và lịch thi của sinh viên.',
  },
  {
    key: 'benefits',
    label: 'Chế độ & Đãi ngộ',
    description: 'Phụ cấp ăn uống, gửi xe, thưởng lễ/tết, tăng lương hoặc hỗ trợ đồng phục.',
  },
  {
    key: 'jobQuality',
    label: 'Chất lượng công việc',
    description: 'Khối lượng công việc thực tế có đúng mô tả và giúp tích lũy kỹ năng hay không.',
  },
];

export type StarBucket = 5 | 4 | 3 | 2 | 1;

export interface RatingDistributionItem {
  stars: StarBucket;
  count: number;
  percent: number;
}

export interface CriteriaAverageItem {
  key: CriteriaRatingKey;
  label: string;
  average: number;
  count: number;
}

export interface CompanyRatingStats {
  reviewCount: number;
  averageRating: number;
  distribution: RatingDistributionItem[];
  criteriaAverages: CriteriaAverageItem[];
  reviewPosts: CommunityPost[];
}

export function computePostOverallRating(ratings: CriteriaRatings): number {
  const values = CRITERIA_RATING_ITEMS.map(({ key }) => ratings[key]).filter(
    (v): v is number => typeof v === 'number' && v > 0
  );
  if (values.length === 0) {
    return 0;
  }
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(1));
}

export function computeCompanyRatingStats(
  companyId: string,
  posts: CommunityPost[]
): CompanyRatingStats {
  const reviewPosts = posts
    .filter(
      (post) =>
        post.companyId === companyId && post.type === 'review' && Boolean(post.criteriaRatings)
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const reviewCount = reviewPosts.length;
  const bucketCounts: Record<StarBucket, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const criteriaSums: Record<CriteriaRatingKey, { sum: number; count: number }> = {
    salaryTransparency: { sum: 0, count: 0 },
    environment: { sum: 0, count: 0 },
    scheduleFlexibility: { sum: 0, count: 0 },
    benefits: { sum: 0, count: 0 },
    jobQuality: { sum: 0, count: 0 },
  };

  let overallSum = 0;

  for (const post of reviewPosts) {
    const ratings = post.criteriaRatings;
    if (!ratings) {
      continue;
    }
    const overall = computePostOverallRating(ratings);
    overallSum += overall;
    const bucket = Math.min(5, Math.max(1, Math.round(overall))) as StarBucket;
    bucketCounts[bucket] += 1;

    for (const { key } of CRITERIA_RATING_ITEMS) {
      const value = ratings[key];
      if (typeof value === 'number' && value > 0) {
        criteriaSums[key].sum += value;
        criteriaSums[key].count += 1;
      }
    }
  }

  const averageRating = reviewCount > 0 ? Number((overallSum / reviewCount).toFixed(1)) : 0;
  const distribution: RatingDistributionItem[] = ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: bucketCounts[stars],
    percent: reviewCount > 0 ? Math.round((bucketCounts[stars] / reviewCount) * 100) : 0,
  }));

  const criteriaAverages: CriteriaAverageItem[] = CRITERIA_RATING_ITEMS.map(({ key, label }) => {
    const entry = criteriaSums[key];
    return {
      key,
      label,
      average: entry.count > 0 ? Number((entry.sum / entry.count).toFixed(1)) : 0,
      count: entry.count,
    };
  });

  return {
    reviewCount,
    averageRating,
    distribution,
    criteriaAverages,
    reviewPosts,
  };
}

export function syncCompaniesWithPosts<T extends CompanySummary>(
  companies: T[],
  posts: CommunityPost[]
): T[] {
  const postsByCompanyId = new Map<string, CommunityPost[]>();
  for (const post of posts) {
    if (!post.companyId || post.type !== 'review' || !post.criteriaRatings) {
      continue;
    }
    const bucket = postsByCompanyId.get(post.companyId);
    if (bucket) {
      bucket.push(post);
    } else {
      postsByCompanyId.set(post.companyId, [post]);
    }
  }

  return companies.map((company) => {
    const bucket = postsByCompanyId.get(company.id);
    if (!bucket || bucket.length === 0) {
      return company;
    }
    const stats = computeCompanyRatingStats(company.id, bucket);
    if (stats.reviewCount === 0) {
      return company;
    }
    return {
      ...company,
      trustScore: stats.averageRating,
      reviewCount: stats.reviewCount,
    };
  });
}
