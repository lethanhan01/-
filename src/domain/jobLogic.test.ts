import { describe, expect, it } from 'vitest';
import {
  computeCompanyRatingStats,
  computeFreeSummary,
  computeJobScheduleMatch,
  computePostOverallRating,
  deduplicateAndFilterJobs,
  haversineDistanceKm,
  isWithinHanoiBounds,
  syncCompaniesWithPosts,
} from './jobLogic';
import type {
  BusyScheduleMap,
  CommunityPost,
  Company,
  CompanySummary,
  JobShift,
  RawJobListing,
  RawJobSummary,
} from './types';

function makeRange(startMinute: number, endMinute: number): number[] {
  return Array.from({ length: endMinute - startMinute }, (_, idx) => startMinute + idx);
}

const COMP_HIGHLANDS_ID = '550e8400-e29b-41d4-a716-446655440001';
const COMP_COOP_ID = '550e8400-e29b-41d4-a716-446655440002';
const COMP_NO_REVIEWS_ID = '550e8400-e29b-41d4-a716-446655440003';

const HIGHLANDS_SHIFTS: JobShift[] = [
  {
    id: '550e8400-e29b-41d4-a716-446655440101',
    label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)',
    days: ['mon', 'wed', 'fri'],
    startHour: 18,
    endHour: 22,
    period: 'evening',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440102',
    label: 'Ca Cuối tuần T7-CN (08:00 - 12:00)',
    days: ['sat', 'sun'],
    startHour: 8,
    endHour: 12,
    period: 'weekend',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440103',
    label: 'Ca Sáng T2-T4 (08:00 - 12:00)',
    days: ['mon', 'wed'],
    startHour: 8,
    endHour: 12,
    period: 'morning',
  },
];

function createInlineRawJobs(nowMs: number): RawJobListing[] {
  const iso = (offsetHours: number) => new Date(nowMs + offsetHours * 3600_000).toISOString();
  const baseContract = {
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 1 tuần hưởng 100% lương cơ bản',
  };

  return [
    {
      id: '550e8400-e29b-41d4-a716-446655440201',
      dedupeKey: 'highlands-tqb-barista',
      companyId: COMP_HIGHLANDS_ID,
      title: 'Nhân viên Pha chế Barista (Bản cũ)',
      hourlyWageVnd: 26000,
      payCycle: 'Trả theo tháng',
      shifts: HIGHLANDS_SHIFTS,
      description: 'Pha chế đồ uống và hỗ trợ khách hàng tại quầy.',
      contractTerms: baseContract,
      sourceName: 'Facebook Group Việc làm HUST',
      status: 'new',
      postedAt: iso(-48),
      updatedAt: iso(-24),
      expiresAt: iso(72),
      editHistory: [],
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440202',
      dedupeKey: 'highlands-tqb-barista',
      companyId: COMP_HIGHLANDS_ID,
      title: 'Nhân viên Pha chế Barista (Bản mới)',
      hourlyWageVnd: 28000,
      payCycle: 'Trả theo tháng',
      shifts: HIGHLANDS_SHIFTS,
      description: 'Pha chế đồ uống và hỗ trợ khách hàng tại quầy.',
      contractTerms: baseContract,
      sourceName: 'Fanpage Chính thức Highlands',
      status: 'urgent',
      postedAt: iso(-48),
      updatedAt: iso(-2),
      expiresAt: iso(96),
      editHistory: [],
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440203',
      dedupeKey: 'expired-listing-key',
      companyId: COMP_COOP_ID,
      title: 'Tin đã hết hạn',
      hourlyWageVnd: 25000,
      payCycle: 'Trả theo tuần',
      shifts: [HIGHLANDS_SHIFTS[0]],
      description: 'Tin tuyển dụng đã quá hạn hiển thị.',
      contractTerms: baseContract,
      sourceName: 'Fanpage Co.op',
      status: 'new',
      postedAt: iso(-200),
      updatedAt: iso(-100),
      expiresAt: iso(-1),
      editHistory: [],
    },
    {
      id: '550e8400-e29b-41d4-a716-446655440204',
      dedupeKey: 'coop-cashier-evening',
      companyId: COMP_COOP_ID,
      title: 'Thu ngân ca tối',
      hourlyWageVnd: 27000,
      payCycle: 'Trả theo tháng',
      shifts: [HIGHLANDS_SHIFTS[0]],
      description: 'Quầy thu ngân siêu thị tiện lợi.',
      contractTerms: baseContract,
      sourceName: 'Tuyển dụng trực tiếp',
      status: 'new',
      postedAt: iso(-12),
      updatedAt: iso(-6),
      expiresAt: iso(120),
      editHistory: [],
    },
  ];
}

describe('jobLogic', () => {
  it('hides expired jobs and merges duplicate sources by dedupeKey keeping newest updatedAt', () => {
    const now = Date.parse('2026-12-17T08:00:00.000Z');
    const result = deduplicateAndFilterJobs(createInlineRawJobs(now), now);

    expect(result.expiredHiddenCount).toBe(1);
    expect(result.mergedDuplicatesCount).toBe(1);
    expect(result.jobs).toHaveLength(2);

    const highlands = result.jobs.find((j) => j.dedupeKey === 'highlands-tqb-barista');
    expect(highlands).toBeDefined();
    expect(highlands?.id).toBe('550e8400-e29b-41d4-a716-446655440202');
    expect(highlands?.duplicateCount).toBe(2);
    expect(highlands?.mergedSources).toContain('Fanpage Chính thức Highlands');
    expect(highlands?.mergedSources).toContain('Facebook Group Việc làm HUST');
  });

  it('computes schedule match and detects conflicts accurately', () => {
    const busySchedule: BusyScheduleMap = {
      mon: makeRange(420, 660), // 07:00 - 11:00
      tue: makeRange(780, 1020),
      wed: makeRange(420, 660), // 07:00 - 11:00
      thu: makeRange(780, 960),
      fri: makeRange(420, 600),
      sat: [],
      sun: [],
    };

    const match = computeJobScheduleMatch(HIGHLANDS_SHIFTS, busySchedule);

    expect(match.totalCount).toBe(3);
    expect(match.matchingCount).toBe(2);
    expect(match.matchPercent).toBe(67);
    expect(match.isMatch).toBe(true);
    expect(match.shiftDetails[0].fitsSchedule).toBe(true);
    expect(match.shiftDetails[1].fitsSchedule).toBe(true);
    expect(match.shiftDetails[2].fitsSchedule).toBe(false);
    expect(match.shiftDetails[2].conflicts).toEqual(['T2 08:00', 'T4 08:00']);
  });

  it('computes weekly free summary hours and >= 3h blocks', () => {
    const busySchedule: BusyScheduleMap = {
      mon: makeRange(420, 660), // 4h busy
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    };

    const summary = computeFreeSummary(busySchedule);
    expect(summary.totalBusyHours).toBe(4);
    expect(summary.totalFreeHours).toBe(164);
    expect(summary.freeBlocksByDay[0]).toEqual({
      dayLabel: 'T2',
      ranges: ['00:00-07:00', '11:00-24:00'],
    });
  });

  it('calculates haversine distance in km between Hanoi landmarks', () => {
    // HUST (21.0056, 105.8431) -> Hoan Kiem (21.0285, 105.8542) ~ 2.79 km
    const km = haversineDistanceKm(21.0056, 105.8431, 21.0285, 105.8542);
    expect(km).toBeGreaterThan(2.5);
    expect(km).toBeLessThan(3.2);
  });

  it('checks whether coordinates fall within Hanoi bounds', () => {
    expect(isWithinHanoiBounds(21.0056, 105.8431)).toBe(true);
    expect(isWithinHanoiBounds(20.5, 105.2)).toBe(true);
    expect(isWithinHanoiBounds(21.5, 106.2)).toBe(true);
    expect(isWithinHanoiBounds(10.7769, 106.7009)).toBe(false);
    expect(isWithinHanoiBounds(Number.NaN, 105.8431)).toBe(false);
  });

  it('computes overall post rating, company stats, and syncs companies with posts', () => {
    expect(
      computePostOverallRating({
        salaryTransparency: 5,
        environment: 4,
        scheduleFlexibility: 5,
        benefits: 4,
        jobQuality: 5,
      })
    ).toBe(4.6);

    const companies: Company[] = [
      {
        id: COMP_COOP_ID,
        name: 'Co.opXtra Bách Khoa',
        category: 'Siêu thị',
        address: '10 Giải Phóng, Hai Bà Trưng, Hà Nội',
        district: 'Hai Bà Trưng',
        lat: 21.005,
        lng: 105.841,
        trustScore: 3.0,
        reviewCount: 0,
        mapVerified: true,
        businessLicenseCode: '0101234567',
        businessLicenseVerified: true,
        warningFlag: null,
        photos: [],
      },
      {
        id: COMP_NO_REVIEWS_ID,
        name: 'Nhà sách Baseline',
        category: 'Bán lẻ',
        address: '20 Lê Thanh Nghị, Hai Bà Trưng, Hà Nội',
        district: 'Hai Bà Trưng',
        lat: 21.004,
        lng: 105.845,
        trustScore: 4.2,
        reviewCount: 5,
        mapVerified: true,
        businessLicenseCode: null,
        businessLicenseVerified: false,
        warningFlag: null,
        photos: [],
      },
    ];

    const posts: CommunityPost[] = [
      {
        id: '550e8400-e29b-41d4-a716-446655440301',
        type: 'review',
        companyId: COMP_COOP_ID,
        authorId: '550e8400-e29b-41d4-a716-446655440401',
        authorName: 'Nguyễn Văn A',
        authorUniversity: 'Đại học Bách khoa Hà Nội',
        verifiedWorker: true,
        interviewedOnly: false,
        title: 'Môi trường ổn định',
        content: 'Lương minh bạch, quản lý hỗ trợ đổi ca thi.',
        criteriaRatings: {
          salaryTransparency: 5,
          environment: 5,
          scheduleFlexibility: 4,
          benefits: 4,
          jobQuality: 5,
        },
        evidenceImages: [],
        helpfulCount: 3,
        createdAt: '2026-12-10T10:00:00.000Z',
        comments: [],
      },
      {
        id: '550e8400-e29b-41d4-a716-446655440302',
        type: 'review',
        companyId: COMP_COOP_ID,
        authorId: '550e8400-e29b-41d4-a716-446655440402',
        authorName: 'Trần Thị B',
        authorUniversity: 'Đại học Bách khoa Hà Nội',
        verifiedWorker: true,
        interviewedOnly: false,
        title: 'Ca tối hơi đông cuối tuần',
        content: 'Nhìn chung lương đúng hẹn nhưng cuối tuần khá bận.',
        criteriaRatings: {
          salaryTransparency: 4,
          environment: 4,
          scheduleFlexibility: 4,
          benefits: 3,
          jobQuality: 4,
        },
        evidenceImages: [],
        helpfulCount: 1,
        createdAt: '2026-12-12T10:00:00.000Z',
        comments: [],
      },
      {
        id: '550e8400-e29b-41d4-a716-446655440303',
        type: 'question',
        companyId: COMP_COOP_ID,
        authorId: '550e8400-e29b-41d4-a716-446655440403',
        authorName: 'Lê Văn C',
        authorUniversity: 'Đại học Bách khoa Hà Nội',
        verifiedWorker: false,
        interviewedOnly: false,
        title: 'Có hỗ trợ gửi xe không?',
        content: 'Mình muốn hỏi gửi xe nhân viên có miễn phí không?',
        evidenceImages: [],
        helpfulCount: 0,
        createdAt: '2026-12-13T10:00:00.000Z',
        comments: [],
      },
    ];

    const stats = computeCompanyRatingStats(COMP_COOP_ID, posts);
    // Post 1 overall = 4.6 (bucket 5), Post 2 overall = 3.8 (bucket 4), average = (4.6 + 3.8) / 2 = 4.2
    expect(stats.reviewCount).toBe(2);
    expect(stats.averageRating).toBe(4.2);
    expect(stats.distribution.map((d) => [d.stars, d.count])).toEqual([
      [5, 1],
      [4, 1],
      [3, 0],
      [2, 0],
      [1, 0],
    ]);
    expect(stats.criteriaAverages).toHaveLength(5);

    const synced = syncCompaniesWithPosts(companies, posts);
    const syncedCoop = synced.find((c) => c.id === COMP_COOP_ID);
    const syncedBaseline = synced.find((c) => c.id === COMP_NO_REVIEWS_ID);
    expect(syncedCoop?.trustScore).toBe(4.2);
    expect(syncedCoop?.reviewCount).toBe(2);
    expect(syncedBaseline?.trustScore).toBe(4.2);
    expect(syncedBaseline?.reviewCount).toBe(5);
  });

  it('finds earliest conflict on unsorted busyMap in a single O(N) pass without per-minute includes scans', () => {
    let elementReads = 0;
    const rawMon = [510, 495, 500, ...makeRange(600, 900)];
    const trackedMon = new Proxy(rawMon, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) {
          elementReads += 1;
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const busySchedule: BusyScheduleMap = {
      mon: trackedMon,
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    };

    const morningShift: JobShift = {
      id: '550e8400-e29b-41d4-a716-446655440199',
      label: 'Ca Sáng T2 (08:00 - 12:00)',
      days: ['mon'],
      startHour: 8,
      endHour: 12,
      period: 'morning',
    };

    const match = computeJobScheduleMatch([morningShift], busySchedule);
    expect(match.isMatch).toBe(false);
    expect(match.shiftDetails[0].conflicts).toEqual(['T2 08:15']);
    expect(elementReads).toBeLessThanOrEqual(rawMon.length);
  });

  it('supports slim RawJobSummary deduplication and CompanySummary rating sync', () => {
    const now = Date.parse('2026-12-17T08:00:00.000Z');
    const slimJobs: RawJobSummary[] = createInlineRawJobs(now).map((job) => ({
      id: job.id,
      companyId: job.companyId,
      dedupeKey: job.dedupeKey,
      title: job.title,
      hourlyWageVnd: job.hourlyWageVnd,
      payCycle: job.payCycle,
      status: job.status,
      sourceName: job.sourceName,
      postedAt: job.postedAt,
      updatedAt: job.updatedAt,
      expiresAt: job.expiresAt,
      shifts: job.shifts,
    }));

    const deduped = deduplicateAndFilterJobs(slimJobs, now);
    expect(deduped.expiredHiddenCount).toBe(1);
    expect(deduped.mergedDuplicatesCount).toBe(1);
    expect(deduped.jobs).toHaveLength(2);
    expect('description' in deduped.jobs[0]).toBe(false);

    const slimCompanies: CompanySummary[] = [
      {
        id: COMP_COOP_ID,
        name: 'Co.opXtra Bách Khoa',
        category: 'Siêu thị',
        address: '10 Giải Phóng',
        district: 'Hai Bà Trưng',
        lat: 21.005,
        lng: 105.841,
        trustScore: 0,
        reviewCount: 0,
        mapVerified: true,
        businessLicenseCode: null,
        businessLicenseVerified: false,
        warningFlag: null,
      },
    ];
    const posts: CommunityPost[] = [
      {
        id: '550e8400-e29b-41d4-a716-446655440399',
        type: 'review',
        companyId: COMP_COOP_ID,
        authorId: '550e8400-e29b-41d4-a716-446655440499',
        authorName: 'SV Test',
        authorUniversity: 'HUST',
        verifiedWorker: true,
        interviewedOnly: false,
        title: 'Tốt',
        content: 'Trả lương đúng hạn.',
        criteriaRatings: {
          salaryTransparency: 5,
          environment: 5,
          scheduleFlexibility: 5,
          benefits: 5,
          jobQuality: 5,
        },
        evidenceImages: [],
        helpfulCount: 0,
        createdAt: '2026-12-10T10:00:00.000Z',
        comments: [],
      },
    ];

    const synced = syncCompaniesWithPosts(slimCompanies, posts);
    expect(synced[0].trustScore).toBe(5);
    expect(synced[0].reviewCount).toBe(1);
    expect('photos' in synced[0]).toBe(false);
  });
});
