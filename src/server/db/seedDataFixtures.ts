import { createHash } from 'node:crypto';
import { computePostOverallRating } from '@/domain/jobLogic';
import type {
  JobStatus,
  PostType,
  ProfileCardSnapshot,
  ShiftPeriod,
  Weekday,
  WorkplaceVideoPreview,
} from '@/domain/types';

export function deterministicUuid(namespace: string, key: string): string {
  const hash = createHash('sha256').update(`parttime-jobs-sv:${namespace}:${key}`).digest();
  const bytes = Uint8Array.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Buffer.from(bytes).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function offsetDate(baseMs: number, offsetHours: number): Date {
  return new Date(baseMs + offsetHours * 3_600_000);
}

function orderParticipants(userA: string, userB: string): [string, string] {
  return userA < userB ? [userA, userB] : [userB, userA];
}

export interface DemoAuthAccountSeed {
  id: string;
  email: string;
  password: string;
  fullName: string;
  university: string;
  major: string;
  yearLabel: string;
  phone: string;
}

export interface SeedAnchorZone {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export interface SeedProfile {
  id: string;
  fullName: string;
  university: string;
  major: string;
  yearLabel: string;
  phone: string;
  email: string;
  skills: string[];
  bio: string;
  reputationPoints: number;
  verifiedStudent: boolean;
  scheduleSetupCompleted: boolean;
  anchorLabel: string | null;
  anchorLat: number | null;
  anchorLng: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SeedStudentBusyBlock {
  id: string;
  profileId: string;
  weekday: Weekday;
  startMinute: number;
  endMinute: number;
}

export interface SeedCompany {
  id: string;
  name: string;
  category: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  trustScore: number;
  reviewCount: number;
  mapVerified: boolean;
  businessLicenseCode: string | null;
  businessLicenseVerified: boolean;
  warningFlag: string | null;
  videoPreview: WorkplaceVideoPreview | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SeedCompanyPhoto {
  id: string;
  companyId: string;
  url: string;
  caption: string;
  sortOrder: number;
}

export interface SeedJobListing {
  id: string;
  dedupeKey: string;
  companyId: string;
  createdBy: string | null;
  title: string;
  hourlyWageVnd: number;
  payCycle: string;
  description: string;
  hasWrittenContract: boolean;
  depositRequired: boolean;
  holdIdCard: boolean;
  probationNote: string;
  sourceName: string;
  status: JobStatus;
  postedAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

export interface SeedJobShift {
  id: string;
  jobId: string;
  label: string;
  days: Weekday[];
  startHour: number;
  endHour: number;
  period: ShiftPeriod;
}

export interface SeedJobEditHistory {
  id: string;
  jobId: string;
  editedAt: Date;
  note: string;
}

export interface SeedCommunityPost {
  id: string;
  type: PostType;
  companyId: string | null;
  authorId: string;
  verifiedWorker: boolean;
  interviewedOnly: boolean;
  title: string;
  content: string;
  ratingSalaryTransparency: number | null;
  ratingEnvironment: number | null;
  ratingScheduleFlexibility: number | null;
  ratingBenefits: number | null;
  ratingJobQuality: number | null;
  evidenceImages: string[];
  helpfulCount: number;
  createdAt: Date;
}

export interface SeedPostHelpfulVote {
  postId: string;
  userId: string;
  createdAt: Date;
}

export interface SeedPostComment {
  id: string;
  postId: string;
  authorId: string;
  content: string;
  createdAt: Date;
}

export interface SeedChatThread {
  id: string;
  participantAId: string;
  participantBId: string;
  contextPostId: string | null;
  contextCompanyId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SeedChatThreadRead {
  threadId: string;
  userId: string;
  lastReadAt: Date;
}

export interface SeedChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  body: string;
  profileCardSnapshot: ProfileCardSnapshot | null;
  sentAt: Date;
}

export interface SeedApplication {
  id: string;
  jobId: string;
  companyId: string;
  applicantId: string;
  selectedShiftIds: string[];
  selectedShiftLabels: string[];
  applicantName: string;
  university: string;
  phone: string;
  email: string;
  introNote: string;
  attachmentPath: string | null;
  attachmentName: string | null;
  confirmedTerms: boolean;
  status: 'submitted' | 'reviewing';
  submittedAt: Date;
}

export interface SeedScamReport {
  id: string;
  companyId: string;
  jobId: string;
  reporterId: string;
  reasons: string[];
  details: string;
  createdAt: Date;
}

export interface SeedRecords {
  demoAuthAccounts: DemoAuthAccountSeed[];
  anchorZones: SeedAnchorZone[];
  profiles: SeedProfile[];
  studentBusyBlocks: SeedStudentBusyBlock[];
  companies: SeedCompany[];
  companyPhotos: SeedCompanyPhoto[];
  jobListings: SeedJobListing[];
  jobShifts: SeedJobShift[];
  jobEditHistory: SeedJobEditHistory[];
  communityPosts: SeedCommunityPost[];
  postHelpfulVotes: SeedPostHelpfulVote[];
  postComments: SeedPostComment[];
  chatThreads: SeedChatThread[];
  chatThreadReads: SeedChatThreadRead[];
  chatMessages: SeedChatMessage[];
  applications: SeedApplication[];
  scamReports: SeedScamReport[];
}

interface RawCompanySeed {
  key: string;
  name: string;
  category: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  trustScore: number;
  mapVerified: boolean;
  businessLicenseCode: string | null;
  businessLicenseVerified: boolean;
  warningFlag: string | null;
  photos: { key: string; url: string; caption: string }[];
  videoPreview?: WorkplaceVideoPreview;
}

interface RawJobSeed {
  key: string;
  dedupeKey: string;
  companyKey: string;
  title: string;
  hourlyWageVnd: number;
  payCycle: string;
  shifts: {
    key: string;
    label: string;
    days: Weekday[];
    startHour: number;
    endHour: number;
    period: ShiftPeriod;
  }[];
  description: string;
  hasWrittenContract: boolean;
  depositRequired: boolean;
  holdIdCard: boolean;
  probationNote: string;
  sourceName: string;
  status: JobStatus;
  postedOffsetHours: number;
  updatedOffsetHours: number;
  expiresOffsetHours: number;
  editHistory: { offsetHours: number; note: string }[];
}

interface RawPostSeed {
  key: string;
  type: PostType;
  companyKey: string | null;
  authorKey: string;
  verifiedWorker: boolean;
  interviewedOnly?: boolean;
  title: string;
  content: string;
  criteriaRatings?: {
    salaryTransparency: number;
    environment: number;
    scheduleFlexibility: number;
    benefits: number;
    jobQuality: number;
  };
  evidenceImages: string[];
  createdOffsetHours: number;
  comments: {
    key: string;
    authorKey: string;
    content: string;
    createdOffsetHours: number;
  }[];
}

const SEED_ANCHOR_ZONES: SeedAnchorZone[] = [
  { id: 'zone-bach-khoa-hn', label: 'Đại học Bách khoa Hà Nội', lat: 21.0056, lng: 105.8431 },
  { id: 'zone-dong-da-hn', label: 'Chùa Bộc - Thái Hà (Đống Đa)', lat: 21.0091, lng: 105.8286 },
  { id: 'zone-cau-giay-hn', label: 'Xuân Thủy - Cầu Giấy', lat: 21.0368, lng: 105.7825 },
  { id: 'zone-hoan-kiem-hn', label: 'Hồ Gươm - Phố Cổ (Hoàn Kiếm)', lat: 21.0285, lng: 105.8542 },
];

const PERSONA_KEYS = [
  'peer-bao',
  'peer-huy',
  'peer-ngan',
  'peer-tuan',
  'peer-linh',
  'peer-nam',
  'peer-duyen',
  'peer-khoi',
  'peer-vy',
] as const;

const RAW_COMPANIES: RawCompanySeed[] = [
  {
    key: 'comp-highlands',
    name: 'Highlands Coffee - Tạ Quang Bửu',
    category: 'F&B / Cà phê',
    address: '1 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0063,
    lng: 105.8461,
    trustScore: 4.7,
    mapVerified: true,
    businessLicenseCode: '0312948571',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [
      {
        key: 'ph-1',
        url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80',
        caption: 'Quầy pha chế và khu vực phục vụ sinh viên',
      },
      {
        key: 'ph-2',
        url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80',
        caption: 'Không gian ca tối thoáng và sạch sẽ',
      },
    ],
    videoPreview: {
      title: 'Một ca làm Barista part-time tại Highlands Tạ Quang Bửu',
      durationLabel: '01:15',
      thumbnailUrl:
        'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=80',
      summary:
        'Clip quay bởi bạn Trần Gia Bảo (đã làm 8 tháng): quy trình bàn giao ca, máy POS, và khu vực để đồ cá nhân có khóa riêng cho nhân viên.',
    },
  },
  {
    key: 'comp-circlek',
    name: 'Circle K - Tạ Quang Bửu',
    category: 'Cửa hàng tiện lợi',
    address: '112 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0024,
    lng: 105.8466,
    trustScore: 4.4,
    mapVerified: true,
    businessLicenseCode: '0311874209',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [
      {
        key: 'ph-3',
        url: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=800&q=80',
        caption: 'Quầy thu ngân và kệ hàng mới sắp xếp',
      },
    ],
  },
  {
    key: 'comp-cachep',
    name: 'Nhà sách Cá Chép - Thái Hà',
    category: 'Bán lẻ / Nhà sách',
    address: '115 Thái Hà, phường Trung Liệt, quận Đống Đa, Hà Nội',
    district: 'Đống Đa',
    lat: 21.0124,
    lng: 105.8226,
    trustScore: 4.8,
    mapVerified: true,
    businessLicenseCode: '0309451120',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [
      {
        key: 'ph-4',
        url: 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=800&q=80',
        caption: 'Khu trưng bày sách tầng 2',
      },
    ],
    videoPreview: {
      title: 'Tour không gian làm việc & hướng dẫn sắp xếp đầu sách',
      durationLabel: '00:58',
      thumbnailUrl:
        'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=800&q=80',
      summary:
        'Quản lý thân thiện, hỗ trợ đổi ca linh hoạt mùa thi học kỳ, trả lương chuyển khoản đúng ngày 05 hàng tháng.',
    },
  },
  {
    key: 'comp-horizon',
    name: 'Anh ngữ Horizon - Chùa Bộc',
    category: 'Giáo dục / Trợ giảng',
    address: '95 Chùa Bộc, phường Quang Trung, quận Đống Đa, Hà Nội',
    district: 'Đống Đa',
    lat: 21.0078,
    lng: 105.8294,
    trustScore: 4.6,
    mapVerified: true,
    businessLicenseCode: '0314782311',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [
      {
        key: 'ph-5',
        url: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80',
        caption: 'Phòng học giao tiếp nhóm nhỏ 12 học viên',
      },
    ],
  },
  {
    key: 'comp-coopxtra',
    name: 'Co.opXtra - Trương Định',
    category: 'Siêu thị / Kho vận nhẹ',
    address: '460 Trương Định, phường Tân Mai, quận Hoàng Mai, Hà Nội',
    district: 'Hoàng Mai',
    lat: 20.9862,
    lng: 105.8465,
    trustScore: 4.5,
    mapVerified: true,
    businessLicenseCode: '0301170922',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [
      {
        key: 'ph-6',
        url: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=800&q=80',
        caption: 'Khu vực đóng gói đơn hàng online',
      },
    ],
  },
  {
    key: 'comp-maytea',
    name: 'Trà Sữa Mây - Phạm Ngọc Thạch',
    category: 'F&B / Trà sữa',
    address: '84 Phạm Ngọc Thạch, phường Trung Tự, quận Đống Đa, Hà Nội',
    district: 'Đống Đa',
    lat: 21.0085,
    lng: 105.8339,
    trustScore: 3.9,
    mapVerified: true,
    businessLicenseCode: null,
    businessLicenseVerified: false,
    warningFlag: null,
    photos: [
      {
        key: 'ph-7',
        url: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&q=80',
        caption: 'Quầy order tại chi nhánh Đống Đa',
      },
    ],
  },
  {
    key: 'comp-anhduong',
    name: 'Cơ sở Sự kiện & Đóng gói Ánh Dương',
    category: 'CTV Sự kiện / Thời vụ',
    address: 'Ngõ 190 Giải Phóng, phường Phương Liệt, quận Thanh Xuân, Hà Nội',
    district: 'Thanh Xuân',
    lat: 20.9924,
    lng: 105.8406,
    trustScore: 2.1,
    mapVerified: false,
    businessLicenseCode: null,
    businessLicenseVerified: false,
    warningFlag:
      'Có báo cáo từ cộng đồng về yêu cầu đóng phí đồng phục 450.000đ trước khi nhận việc.',
    photos: [],
  },
  {
    key: 'comp-hust-dacoffee',
    name: 'Da Coffee - Đại Cồ Việt',
    category: 'F&B / Cà phê',
    address: '75 Đại Cồ Việt, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0074,
    lng: 105.8456,
    trustScore: 4.5,
    mapVerified: true,
    businessLicenseCode: '0109842716',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-brewlab',
    name: 'Brew Lab Coffee - Tạ Quang Bửu',
    category: 'F&B / Cà phê',
    address: '36 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0046,
    lng: 105.8467,
    trustScore: 4.3,
    mapVerified: true,
    businessLicenseCode: '0109216384',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-circlek-lenghi',
    name: 'Circle K - Lê Thanh Nghị',
    category: 'Cửa hàng tiện lợi',
    address: '101 Lê Thanh Nghị, phường Đồng Tâm, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0014,
    lng: 105.8458,
    trustScore: 4.4,
    mapVerified: true,
    businessLicenseCode: '0101732668',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-comtam',
    name: 'Cơm tấm Mộc - Trần Đại Nghĩa',
    category: 'F&B / Cơm văn phòng',
    address: '15 Trần Đại Nghĩa, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0052,
    lng: 105.8453,
    trustScore: 4.1,
    mapVerified: true,
    businessLicenseCode: '0108561937',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-winmart-bachmai',
    name: 'WinMart+ - Bạch Mai',
    category: 'Cửa hàng tiện lợi',
    address: '42 Bạch Mai, phường Cầu Dền, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0049,
    lng: 105.8513,
    trustScore: 4.2,
    mapVerified: true,
    businessLicenseCode: '0104918404',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-bakery-giaiphong',
    name: 'Bếp Nhỏ Bakery - Giải Phóng',
    category: 'F&B / Bánh ngọt',
    address: '128 Giải Phóng, phường Phương Mai, quận Đống Đa, Hà Nội',
    district: 'Đống Đa',
    lat: 21.0018,
    lng: 105.8414,
    trustScore: 4.6,
    mapVerified: true,
    businessLicenseCode: '0107985123',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-english-dai-co-viet',
    name: 'Horizon English - Đại Cồ Việt',
    category: 'Giáo dục / Trợ giảng',
    address: '22 Đại Cồ Việt, phường Lê Đại Hành, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0081,
    lng: 105.8486,
    trustScore: 4.7,
    mapVerified: true,
    businessLicenseCode: '0107439218',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-tea-taquangbuu',
    name: 'Mây Tea & Topping - Tạ Quang Bửu',
    category: 'F&B / Trà sữa',
    address: '9 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0059,
    lng: 105.8464,
    trustScore: 4.0,
    mapVerified: true,
    businessLicenseCode: '0109027451',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-book-lenghi',
    name: 'Nhà sách Sinh viên - Lê Thanh Nghị',
    category: 'Bán lẻ / Văn phòng phẩm',
    address: '66 Lê Thanh Nghị, phường Đồng Tâm, quận Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0021,
    lng: 105.8476,
    trustScore: 4.5,
    mapVerified: true,
    businessLicenseCode: '0106672845',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    key: 'comp-hust-cinema-xadan',
    name: 'Lumi Cinema - Xã Đàn',
    category: 'Giải trí / Rạp phim',
    address: '29 Xã Đàn, phường Phương Liên, quận Đống Đa, Hà Nội',
    district: 'Đống Đa',
    lat: 21.0094,
    lng: 105.8384,
    trustScore: 4.3,
    mapVerified: true,
    businessLicenseCode: '0108893142',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
];

const RAW_JOBS: RawJobSeed[] = [
  {
    key: 'job-highlands-1',
    dedupeKey: 'highlands-nvh-barista',
    companyKey: 'comp-highlands',
    title: 'Barista & Phục vụ Part-time (Linh hoạt theo TKB)',
    hourlyWageVnd: 32000,
    payCycle: 'Chuyển khoản mùng 10 hàng tháng',
    shifts: [
      {
        key: 'sh-hl-1',
        label: 'Ca Tối T2-T4-T6 (17:00 - 21:30)',
        days: ['mon', 'wed', 'fri'],
        startHour: 17,
        endHour: 22,
        period: 'evening',
      },
      {
        key: 'sh-hl-2',
        label: 'Ca Sáng Cuối tuần T7-CN (07:30 - 12:00)',
        days: ['sat', 'sun'],
        startHour: 8,
        endHour: 12,
        period: 'weekend',
      },
      {
        key: 'sh-hl-3',
        label: 'Ca Sáng T2-T4 (07:00 - 11:30)',
        days: ['mon', 'wed'],
        startHour: 7,
        endHour: 12,
        period: 'morning',
      },
    ],
    description:
      'Pha chế thức uống theo công thức chuẩn, hỗ trợ order tại quầy và giữ vệ sinh khu vực làm việc. Được đào tạo có hưởng lương 100%.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 14 ngày, hưởng 100% lương cơ bản + phụ cấp gửi xe.',
    sourceName: 'Fanpage Chính thức Highlands',
    status: 'new',
    postedOffsetHours: -8,
    updatedOffsetHours: -2,
    expiresOffsetHours: 240,
    editHistory: [
      { offsetHours: -8, note: 'Đăng tin tuyển dụng ban đầu (30.000đ/giờ).' },
      {
        offsetHours: -2,
        note: 'Điều chỉnh tăng mức lương lên 32.000đ/giờ và bổ sung ca cuối tuần.',
      },
    ],
  },
  {
    key: 'job-highlands-dup',
    dedupeKey: 'highlands-nvh-barista',
    companyKey: 'comp-highlands',
    title: 'Highlands Nhà Văn Hóa SV tuyển Barista gấp',
    hourlyWageVnd: 32000,
    payCycle: 'Chuyển khoản mùng 10 hàng tháng',
    shifts: [
      {
        key: 'sh-hl-1',
        label: 'Ca Tối T2-T4-T6 (17:00 - 21:30)',
        days: ['mon', 'wed', 'fri'],
        startHour: 17,
        endHour: 22,
        period: 'evening',
      },
    ],
    description: 'Tuyển nhân viên pha chế tại Nhà Văn Hóa Sinh Viên.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 14 ngày, hưởng 100% lương.',
    sourceName: 'Facebook Group Việc làm ĐHQG',
    status: 'new',
    postedOffsetHours: -12,
    updatedOffsetHours: -6,
    expiresOffsetHours: 240,
    editHistory: [{ offsetHours: -12, note: 'Tổng hợp từ group sinh viên.' }],
  },
  {
    key: 'job-circlek-1',
    dedupeKey: 'circlek-vvn-cashier',
    companyKey: 'comp-circlek',
    title: 'Nhân viên Bán hàng & Thu ngân Ca Chiều/Tối',
    hourlyWageVnd: 30000,
    payCycle: 'Trả lương 2 lần/tháng (ngày 05 & 20)',
    shifts: [
      {
        key: 'sh-ck-1',
        label: 'Ca Chiều T3-T5 (14:00 - 18:00)',
        days: ['tue', 'thu'],
        startHour: 14,
        endHour: 18,
        period: 'afternoon',
      },
      {
        key: 'sh-ck-2',
        label: 'Ca Tối T7-CN (18:00 - 22:00)',
        days: ['sat', 'sun'],
        startHour: 18,
        endHour: 22,
        period: 'weekend',
      },
    ],
    description:
      'Thanh toán POS, châm hàng lên kệ, chế biến đồ ăn nhanh tại quầy. Không yêu cầu kinh nghiệm trước.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Ký hợp đồng lao động part-time từ ngày đầu, cấp miễn phí 2 áo đồng phục.',
    sourceName: 'Cổng tuyển dụng Circle K',
    status: 'urgent',
    postedOffsetHours: -24,
    updatedOffsetHours: -4,
    expiresOffsetHours: 168,
    editHistory: [{ offsetHours: -24, note: 'Đăng tin tuyển thu ngân chi nhánh Võ Văn Ngân.' }],
  },
  {
    key: 'job-circlek-dup',
    dedupeKey: 'circlek-vvn-cashier',
    companyKey: 'comp-circlek',
    title: 'Circle K Võ Văn Ngân tìm bạn đứng quầy',
    hourlyWageVnd: 30000,
    payCycle: '2 lần/tháng',
    shifts: [
      {
        key: 'sh-ck-2',
        label: 'Ca Tối T7-CN (18:00 - 22:00)',
        days: ['sat', 'sun'],
        startHour: 18,
        endHour: 22,
        period: 'weekend',
      },
    ],
    description: 'Tuyển thu ngân ca cuối tuần.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Không cần đặt cọc.',
    sourceName: 'Chợ Tốt Việc Làm',
    status: 'urgent',
    postedOffsetHours: -26,
    updatedOffsetHours: -10,
    expiresOffsetHours: 168,
    editHistory: [],
  },
  {
    key: 'job-coop-1',
    dedupeKey: 'coopxtra-linhtrung-packer',
    companyKey: 'comp-coopxtra',
    title: 'Cộng tác viên Soạn & Đóng gói Đơn Online',
    hourlyWageVnd: 34000,
    payCycle: 'Chuyển khoản hàng tuần vào thứ 6',
    shifts: [
      {
        key: 'sh-co-1',
        label: 'Ca Chiều T2-T4-T6 (13:00 - 17:00)',
        days: ['mon', 'wed', 'fri'],
        startHour: 13,
        endHour: 17,
        period: 'afternoon',
      },
      {
        key: 'sh-co-2',
        label: 'Ca Chiều Cuối tuần T7-CN (13:00 - 17:00)',
        days: ['sat', 'sun'],
        startHour: 13,
        endHour: 17,
        period: 'weekend',
      },
    ],
    description:
      'Nhận đơn trên máy quét mã vạch, soạn hàng tiêu dùng trong siêu thị mát mẻ và bàn giao cho shipper.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Ký cam kết thời vụ rõ ràng, được nghỉ tối đa 2 ngày báo trước khi thi.',
    sourceName: 'Website Saigon Co.op',
    status: 'new',
    postedOffsetHours: -48,
    updatedOffsetHours: -1,
    expiresOffsetHours: 192,
    editHistory: [
      { offsetHours: -48, note: 'Mở đợt tuyển tháng 11.' },
      { offsetHours: -1, note: 'Bổ sung thêm 2 suất ca chiều T2-T4-T6.' },
    ],
  },
  {
    key: 'job-horizon-1',
    dedupeKey: 'horizon-bx-ta',
    companyKey: 'comp-horizon',
    title: 'Trợ giảng Tiếng Anh Giao Tiếp (IELTS >= 6.0)',
    hourlyWageVnd: 55000,
    payCycle: 'Chuyển khoản ngày 05 hàng tháng',
    shifts: [
      {
        key: 'sh-hz-1',
        label: 'Ca Tối T3-T5 (18:00 - 21:00)',
        days: ['tue', 'thu'],
        startHour: 18,
        endHour: 21,
        period: 'evening',
      },
      {
        key: 'sh-hz-2',
        label: 'Ca Sáng T7-CN (08:00 - 11:30)',
        days: ['sat', 'sun'],
        startHour: 8,
        endHour: 12,
        period: 'weekend',
      },
    ],
    description:
      'Hỗ trợ giảng viên nước ngoài trên lớp, chấm bài tập ngắn và kèm từ vựng cho học viên thiếu nhi/sinh viên.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Dự giờ 2 buổi có phụ cấp 100.000đ/buổi trước khi nhận lớp chính thức.',
    sourceName: 'Cộng đồng Sinh viên chia sẻ',
    status: 'new',
    postedOffsetHours: -5,
    updatedOffsetHours: -5,
    expiresOffsetHours: 300,
    editHistory: [{ offsetHours: -5, note: 'Đăng tin có xác nhận hợp đồng.' }],
  },
  {
    key: 'job-cachep-1',
    dedupeKey: 'cachep-q3-staff',
    companyKey: 'comp-cachep',
    title: 'Nhân viên Tư vấn Sách & Văn phòng phẩm',
    hourlyWageVnd: 35000,
    payCycle: 'Chuyển khoản ngày 05 hàng tháng',
    shifts: [
      {
        key: 'sh-cc-1',
        label: 'Ca Tối T2-T4-T6 (17:30 - 21:30)',
        days: ['mon', 'wed', 'fri'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
      {
        key: 'sh-cc-2',
        label: 'Ca Chiều T7-CN (13:30 - 17:30)',
        days: ['sat', 'sun'],
        startHour: 14,
        endHour: 18,
        period: 'weekend',
      },
    ],
    description:
      'Giới thiệu đầu sách cho khách hàng, kiểm kê và trưng bày kệ sách mới. Môi trường yên tĩnh, phù hợp sinh viên.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Ký hợp đồng part-time 6 tháng, thưởng KPI cuối quý.',
    sourceName: 'Fanpage Nhà sách Cá Chép',
    status: 'urgent',
    postedOffsetHours: -96,
    updatedOffsetHours: -12,
    expiresOffsetHours: 18,
    editHistory: [{ offsetHours: -96, note: 'Đăng tin tuyển chi nhánh Võ Văn Tần.' }],
  },
  {
    key: 'job-maytea-1',
    dedupeKey: 'maytea-d2-server',
    companyKey: 'comp-maytea',
    title: 'Nhân viên Phục vụ Quán Trà Sữa Ca Tối',
    hourlyWageVnd: 27000,
    payCycle: 'Nhận tiền mặt hoặc chuyển khoản cuối tuần',
    shifts: [
      {
        key: 'sh-mt-1',
        label: 'Ca Tối T3-T5-CN (18:00 - 22:00)',
        days: ['tue', 'thu', 'sun'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
    ],
    description: 'Bưng đồ uống, dọn bàn và hỗ trợ khách gửi xe trước quán.',
    hasWrittenContract: false,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thỏa thuận miệng 3 ngày đầu (22.000đ/h), chính thức 27.000đ/h.',
    sourceName: 'Facebook Group Bình Thạnh',
    status: 'urgent',
    postedOffsetHours: -18,
    updatedOffsetHours: -18,
    expiresOffsetHours: 120,
    editHistory: [],
  },
  {
    key: 'job-anhduong-1',
    dedupeKey: 'anhduong-ctv-event',
    companyKey: 'comp-anhduong',
    title: 'CTV Đóng gói Quà Tết & Chạy Sự Kiện Lương Cao',
    hourlyWageVnd: 65000,
    payCycle: 'Trả theo đợt sự kiện',
    shifts: [
      {
        key: 'sh-ad-1',
        label: 'Ca Tối Linh hoạt (18:00 - 21:00)',
        days: ['mon', 'wed', 'fri'],
        startHour: 18,
        endHour: 21,
        period: 'evening',
      },
    ],
    description:
      'Đóng gói sản phẩm mẫu và phát quà tại trung tâm thương mại. Phỏng vấn nhận việc ngay.',
    hasWrittenContract: false,
    depositRequired: true,
    holdIdCard: false,
    probationNote: 'Yêu cầu đóng trước 450.000đ tiền đồng phục & thẻ ra vào.',
    sourceName: 'Tin tổng hợp mạng xã hội',
    status: 'urgent',
    postedOffsetHours: -30,
    updatedOffsetHours: -30,
    expiresOffsetHours: 36,
    editHistory: [],
  },
  {
    key: 'job-expired-demo',
    dedupeKey: 'expired-demo-job',
    companyKey: 'comp-highlands',
    title: 'Tin tuyển dụng đã hết hạn (phải tự động ẩn)',
    hourlyWageVnd: 28000,
    payCycle: 'Hàng tháng',
    shifts: [
      {
        key: 'sh-exp-1',
        label: 'Ca Tối T7 (18:00 - 21:00)',
        days: ['sat'],
        startHour: 18,
        endHour: 21,
        period: 'weekend',
      },
    ],
    description: 'Tin mẫu đã quá hạn để kiểm tra bộ lọc tự động ẩn.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Đã kết thúc đợt tuyển.',
    sourceName: 'Facebook Group',
    status: 'urgent',
    postedOffsetHours: -240,
    updatedOffsetHours: -240,
    expiresOffsetHours: -12,
    editHistory: [],
  },
  {
    key: 'job-hust-dacoffee-barista',
    dedupeKey: 'hust-dacoffee-barista',
    companyKey: 'comp-hust-dacoffee',
    title: 'Barista & Thu ngân Ca Sáng/Cuối tuần',
    hourlyWageVnd: 30000,
    payCycle: 'Chuyển khoản ngày 10 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-dacoffee-1',
        label: 'Ca Sáng T2-T4-T6 (07:00 - 11:00)',
        days: ['mon', 'wed', 'fri'],
        startHour: 7,
        endHour: 11,
        period: 'morning',
      },
      {
        key: 'sh-hust-dacoffee-2',
        label: 'Ca Cuối tuần T7-CN (08:00 - 13:00)',
        days: ['sat', 'sun'],
        startHour: 8,
        endHour: 13,
        period: 'weekend',
      },
    ],
    description:
      'Pha chế đồ uống, nhận order và hỗ trợ chuẩn bị quầy. Có đào tạo công thức, ưu tiên sinh viên quanh Bách Khoa.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 7 ngày hưởng đủ lương, hỗ trợ gửi xe theo ca.',
    sourceName: 'Fanpage Da Coffee - Đại Cồ Việt',
    status: 'new',
    postedOffsetHours: -10,
    updatedOffsetHours: -4,
    expiresOffsetHours: 240,
    editHistory: [{ offsetHours: -10, note: 'Đăng tin tuyển barista part-time.' }],
  },
  {
    key: 'job-hust-brewlab-server',
    dedupeKey: 'hust-brewlab-server',
    companyKey: 'comp-hust-brewlab',
    title: 'Nhân viên Phục vụ Quán Cà phê Ca Tối',
    hourlyWageVnd: 28000,
    payCycle: 'Thanh toán chuyển khoản vào thứ 6 hàng tuần',
    shifts: [
      {
        key: 'sh-hust-brewlab-1',
        label: 'Ca Tối T2-T4-T6 (17:30 - 22:00)',
        days: ['mon', 'wed', 'fri'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
      {
        key: 'sh-hust-brewlab-2',
        label: 'Ca Chiều T7-CN (13:00 - 17:00)',
        days: ['sat', 'sun'],
        startHour: 13,
        endHour: 17,
        period: 'weekend',
      },
    ],
    description:
      'Đón khách, phục vụ đồ uống, dọn bàn và hỗ trợ đóng cửa quán. Lịch làm có thể đổi theo lịch học.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 3 ca có hướng dẫn, không thu phí đồng phục.',
    sourceName: 'Cộng đồng sinh viên Bách Khoa',
    status: 'new',
    postedOffsetHours: -22,
    updatedOffsetHours: -3,
    expiresOffsetHours: 216,
    editHistory: [{ offsetHours: -3, note: 'Bổ sung ca chiều cuối tuần.' }],
  },
  {
    key: 'job-hust-circlek-cashier',
    dedupeKey: 'hust-circlek-lenghi-cashier',
    companyKey: 'comp-hust-circlek-lenghi',
    title: 'Thu ngân & Bán hàng Ca Chiều/Tối',
    hourlyWageVnd: 32000,
    payCycle: 'Trả lương 2 lần/tháng vào ngày 05 và 20',
    shifts: [
      {
        key: 'sh-hust-circlek-1',
        label: 'Ca Chiều T2-T5 (14:00 - 18:00)',
        days: ['mon', 'tue', 'thu'],
        startHour: 14,
        endHour: 18,
        period: 'afternoon',
      },
      {
        key: 'sh-hust-circlek-2',
        label: 'Ca Tối T6-CN (18:00 - 22:00)',
        days: ['fri', 'sat', 'sun'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
    ],
    description:
      'Thanh toán POS, bổ sung hàng lên kệ và chuẩn bị đồ ăn nhanh. Không yêu cầu kinh nghiệm, được cấp đồng phục.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Ký hợp đồng part-time, có phụ cấp ca tối và đào tạo tại cửa hàng.',
    sourceName: 'Cổng tuyển dụng Circle K',
    status: 'urgent',
    postedOffsetHours: -16,
    updatedOffsetHours: -5,
    expiresOffsetHours: 168,
    editHistory: [{ offsetHours: -16, note: 'Mở 2 vị trí ca chiều và ca tối.' }],
  },
  {
    key: 'job-hust-comtam-server',
    dedupeKey: 'hust-comtam-moc-server',
    companyKey: 'comp-hust-comtam',
    title: 'Nhân viên Phục vụ Quán Cơm Ca Trưa',
    hourlyWageVnd: 26000,
    payCycle: 'Thanh toán vào cuối mỗi tuần',
    shifts: [
      {
        key: 'sh-hust-comtam-1',
        label: 'Ca Trưa T2-T6 (10:30 - 14:00)',
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        startHour: 11,
        endHour: 14,
        period: 'morning',
      },
      {
        key: 'sh-hust-comtam-2',
        label: 'Ca Tối T3-T5 (17:00 - 21:00)',
        days: ['tue', 'thu'],
        startHour: 17,
        endHour: 21,
        period: 'evening',
      },
    ],
    description:
      'Đón khách, ghi món, bưng đồ và giữ khu vực ăn uống sạch sẽ. Phù hợp sinh viên học gần Đại Cồ Việt.',
    hasWrittenContract: false,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 2 buổi có người hướng dẫn, hỗ trợ một suất cơm mỗi ca.',
    sourceName: 'Bảng tin việc làm quanh Bách Khoa',
    status: 'new',
    postedOffsetHours: -7,
    updatedOffsetHours: -7,
    expiresOffsetHours: 180,
    editHistory: [],
  },
  {
    key: 'job-hust-winmart-cashier',
    dedupeKey: 'hust-winmart-bachmai-cashier',
    companyKey: 'comp-hust-winmart-bachmai',
    title: 'Cộng tác viên Bán hàng & Sắp xếp Kệ',
    hourlyWageVnd: 29000,
    payCycle: 'Chuyển khoản ngày 15 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-winmart-1',
        label: 'Ca Chiều T2-T4-T6 (13:30 - 17:30)',
        days: ['mon', 'wed', 'fri'],
        startHour: 14,
        endHour: 18,
        period: 'afternoon',
      },
      {
        key: 'sh-hust-winmart-2',
        label: 'Ca Sáng Cuối tuần (08:00 - 12:00)',
        days: ['sat', 'sun'],
        startHour: 8,
        endHour: 12,
        period: 'weekend',
      },
    ],
    description:
      'Tư vấn sản phẩm, kiểm kê tồn kho và sắp xếp kệ hàng. Ca làm cố định, đăng ký tối thiểu 4 ca mỗi tuần.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Đào tạo nghiệp vụ bán lẻ có hưởng lương, không yêu cầu kinh nghiệm.',
    sourceName: 'Website WinMart+',
    status: 'new',
    postedOffsetHours: -30,
    updatedOffsetHours: -8,
    expiresOffsetHours: 264,
    editHistory: [{ offsetHours: -8, note: 'Cập nhật lịch ca cuối tuần.' }],
  },
  {
    key: 'job-hust-bakery-sales',
    dedupeKey: 'hust-bepnho-bakery-sales',
    companyKey: 'comp-hust-bakery-giaiphong',
    title: 'Nhân viên Bán bánh & Đóng gói Đơn',
    hourlyWageVnd: 27000,
    payCycle: 'Nhận lương vào ngày 05 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-bakery-1',
        label: 'Ca Sáng T2-T6 (06:30 - 10:30)',
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        startHour: 7,
        endHour: 11,
        period: 'morning',
      },
      {
        key: 'sh-hust-bakery-2',
        label: 'Ca Tối T3-T5-T7 (17:00 - 21:00)',
        days: ['tue', 'thu', 'sat'],
        startHour: 17,
        endHour: 21,
        period: 'evening',
      },
    ],
    description:
      'Tư vấn bánh, đóng gói đơn mang đi và vệ sinh quầy. Có thể đăng ký ca sáng trước giờ học.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 5 ca, cấp áo tạp dề và hỗ trợ gửi xe.',
    sourceName: 'Fanpage Bếp Nhỏ Bakery',
    status: 'new',
    postedOffsetHours: -13,
    updatedOffsetHours: -13,
    expiresOffsetHours: 192,
    editHistory: [],
  },
  {
    key: 'job-hust-english-ta',
    dedupeKey: 'hust-horizon-english-ta',
    companyKey: 'comp-hust-english-dai-co-viet',
    title: 'Trợ giảng Tiếng Anh Thiếu nhi (IELTS 6.0+)',
    hourlyWageVnd: 35000,
    payCycle: 'Chuyển khoản ngày 10 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-english-1',
        label: 'Ca Tối T2-T4 (18:00 - 21:00)',
        days: ['mon', 'wed'],
        startHour: 18,
        endHour: 21,
        period: 'evening',
      },
      {
        key: 'sh-hust-english-2',
        label: 'Ca Sáng T7-CN (08:30 - 11:30)',
        days: ['sat', 'sun'],
        startHour: 9,
        endHour: 12,
        period: 'weekend',
      },
    ],
    description:
      'Hỗ trợ giáo viên quản lý lớp, sửa bài và hướng dẫn phát âm cho học sinh tiểu học. Có giáo án mẫu.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Dự giờ 2 buổi có phụ cấp, yêu cầu giao tiếp tiếng Anh tốt.',
    sourceName: 'Cộng đồng trợ giảng Hà Nội',
    status: 'new',
    postedOffsetHours: -9,
    updatedOffsetHours: -2,
    expiresOffsetHours: 300,
    editHistory: [{ offsetHours: -9, note: 'Đăng tin tuyển trợ giảng học kỳ mới.' }],
  },
  {
    key: 'job-hust-tea-counter',
    dedupeKey: 'hust-maytea-counter',
    companyKey: 'comp-hust-tea-taquangbuu',
    title: 'Nhân viên Pha chế & Order Trà sữa',
    hourlyWageVnd: 30000,
    payCycle: 'Trả lương vào thứ 7 hàng tuần',
    shifts: [
      {
        key: 'sh-hust-tea-1',
        label: 'Ca Chiều T2-T6 (15:00 - 18:30)',
        days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        startHour: 15,
        endHour: 19,
        period: 'afternoon',
      },
      {
        key: 'sh-hust-tea-2',
        label: 'Ca Tối T6-CN (18:00 - 22:00)',
        days: ['fri', 'sat', 'sun'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
    ],
    description:
      'Nhận order, pha chế theo định lượng và bàn giao đồ uống cho khách. Quán đông sinh viên, có phụ cấp doanh số.',
    hasWrittenContract: false,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Đào tạo công thức trong 3 ca đầu, không thu phí học việc.',
    sourceName: 'Fanpage Mây Tea & Topping',
    status: 'urgent',
    postedOffsetHours: -20,
    updatedOffsetHours: -6,
    expiresOffsetHours: 144,
    editHistory: [{ offsetHours: -6, note: 'Bổ sung phụ cấp doanh số cho ca tối.' }],
  },
  {
    key: 'job-hust-book-sales',
    dedupeKey: 'hust-studentbook-sales',
    companyKey: 'comp-hust-book-lenghi',
    title: 'Nhân viên Tư vấn Sách & Văn phòng phẩm',
    hourlyWageVnd: 28000,
    payCycle: 'Chuyển khoản ngày 05 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-book-1',
        label: 'Ca Chiều T2-T4-T6 (13:00 - 17:00)',
        days: ['mon', 'wed', 'fri'],
        startHour: 13,
        endHour: 17,
        period: 'afternoon',
      },
      {
        key: 'sh-hust-book-2',
        label: 'Ca Tối T3-T5 (17:30 - 21:30)',
        days: ['tue', 'thu'],
        startHour: 18,
        endHour: 22,
        period: 'evening',
      },
    ],
    description:
      'Tư vấn giáo trình, bán văn phòng phẩm và kiểm kê hàng. Môi trường yên tĩnh, ưu tiên sinh viên yêu sách.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Hợp đồng part-time 3 tháng, được đổi ca trước lịch thi.',
    sourceName: 'Fanpage Nhà sách Sinh viên',
    status: 'new',
    postedOffsetHours: -40,
    updatedOffsetHours: -11,
    expiresOffsetHours: 228,
    editHistory: [{ offsetHours: -11, note: 'Cập nhật ca tối ngày thường.' }],
  },
  {
    key: 'job-hust-cinema-cashier',
    dedupeKey: 'hust-lumicinema-cashier',
    companyKey: 'comp-hust-cinema-xadan',
    title: 'Nhân viên Soát vé & Quầy Bắp nước',
    hourlyWageVnd: 33000,
    payCycle: 'Trả lương vào ngày 15 hàng tháng',
    shifts: [
      {
        key: 'sh-hust-cinema-1',
        label: 'Ca Tối T2-T5 (17:30 - 22:30)',
        days: ['mon', 'tue', 'wed', 'thu'],
        startHour: 18,
        endHour: 23,
        period: 'evening',
      },
      {
        key: 'sh-hust-cinema-2',
        label: 'Ca Cuối tuần T7-CN (14:00 - 22:00)',
        days: ['sat', 'sun'],
        startHour: 14,
        endHour: 22,
        period: 'weekend',
      },
    ],
    description:
      'Soát vé, hướng dẫn khách vào phòng chiếu và chuẩn bị bắp nước. Có phụ cấp gửi xe sau 22:00.',
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Đào tạo nghiệp vụ 2 buổi có lương, đăng ký tối thiểu 3 ca mỗi tuần.',
    sourceName: 'Trang tuyển dụng Lumi Cinema',
    status: 'new',
    postedOffsetHours: -6,
    updatedOffsetHours: -6,
    expiresOffsetHours: 204,
    editHistory: [],
  },
];

const RAW_POSTS: RawPostSeed[] = [
  {
    key: 'post-1',
    type: 'review',
    companyKey: 'comp-highlands',
    authorKey: 'peer-bao',
    verifiedWorker: true,
    title: 'Review chi tiết 8 tháng làm Barista tại Highlands Nhà Văn Hóa SV',
    content:
      'Mình làm từ học kỳ 2 năm hai. Điểm cộng lớn nhất là quản lý rất tôn trọng lịch thi, chỉ cần báo trước 4 ngày trên nhóm là đổi ca được. Lương 32k/h chuyển khoản đúng mùng 10, không giữ lương hay bắt cọc đồng nào.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 5,
      benefits: 5,
      jobQuality: 5,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -36,
    comments: [
      {
        key: 'cmt-1',
        authorKey: 'peer-vy',
        content: 'Cho mình hỏi ca tối kết thúc lúc 21:30 có kịp xe buýt 19 về KTX Khu A không bạn?',
        createdOffsetHours: -20,
      },
      {
        key: 'cmt-2',
        authorKey: 'peer-bao',
        content:
          'Đi bộ từ Nhà Văn Hóa sang Khu A tầm 8 phút thôi bạn, rất an toàn vì có bảo vệ KĐT.',
        createdOffsetHours: -18,
      },
    ],
  },
  {
    key: 'post-2',
    type: 'warning',
    companyKey: 'comp-anhduong',
    authorKey: 'peer-huy',
    verifiedWorker: false,
    title: 'Cảnh báo: Cơ sở Sự kiện Ánh Dương đòi cọc 450k tiền đồng phục',
    content:
      'Mình mới tới phỏng vấn ở hẻm 45 Kha Vạn Cân hôm qua. Tin đăng ghi 65k/h nhưng tới nơi chỉ cho làm hợp đồng CTV miệng và bắt đóng 450.000đ tiền áo + thẻ nhân viên mới được xếp ca. Mọi người né gấp!',
    evidenceImages: [
      'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -14,
    comments: [
      {
        key: 'cmt-3',
        authorKey: 'student-minhanh',
        content: 'Cảm ơn bạn đã cảnh báo kịp thời, suýt nữa mình hẹn lịch phỏng vấn cuối tuần này.',
        createdOffsetHours: -10,
      },
    ],
  },
  {
    key: 'post-3',
    type: 'review',
    companyKey: 'comp-cachep',
    authorKey: 'peer-ngan',
    verifiedWorker: true,
    title: 'Môi trường cực kỳ nhẹ nhàng tại Nhà sách Cá Chép Võ Văn Tần',
    content:
      'Công việc chủ yếu đứng sắp xếp sách, hỗ trợ khách tìm kệ và trực tầng 2. Không áp lực doanh số, máy lạnh mát cả ngày. Rất hợp cho bạn nào học khu vực Q1-Q3 hoặc đi tuyến buýt 06/14.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 5,
      jobQuality: 5,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -72,
    comments: [],
  },
  {
    key: 'post-4',
    type: 'question',
    companyKey: 'comp-coopxtra',
    authorKey: 'peer-tuan',
    verifiedWorker: false,
    title: 'Hỏi kinh nghiệm làm CTV đóng gói Co.opXtra Linh Trung có nặng không?',
    content:
      'Mình thấy tin trả lương theo tuần thứ 6 khá ổn nhưng không rõ đơn hàng online có phải khiêng thùng nước nặng nhiều không? Ai từng làm cho mình xin review với.',
    evidenceImages: [
      'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -9,
    comments: [
      {
        key: 'cmt-4',
        authorKey: 'peer-nam',
        content:
          'Có xe đẩy siêu thị nên không nặng đâu bạn, phần nặng thường chia cho các bạn nam hỗ trợ nhau.',
        createdOffsetHours: -5,
      },
    ],
  },
  {
    key: 'post-5',
    type: 'review',
    companyKey: 'comp-horizon',
    authorKey: 'peer-linh',
    verifiedWorker: true,
    title: 'Trợ giảng Anh ngữ Horizon Hàng Xanh — Lương 55k/h chuẩn hợp đồng',
    content:
      'Có ký hợp đồng CTV rõ ràng, 2 buổi đầu dự giờ vẫn có trợ cấp 100k/buổi. Giáo viên nước ngoài dễ tính, có cơ hội luyện nói tiếng Anh miễn phí.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 4,
      scheduleFlexibility: 5,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -60,
    comments: [],
  },
  {
    key: 'post-coop-1',
    type: 'review',
    companyKey: 'comp-coopxtra',
    authorKey: 'peer-nam',
    verifiedWorker: true,
    title: 'Trải nghiệm 4 tháng soạn đơn online tại Co.opXtra Linh Trung',
    content:
      'Chuyển khoản đều đặn mỗi thứ 6 hàng tuần, không trễ lương bao giờ. Trong siêu thị có máy lạnh mát mẻ, có xe đẩy soạn hàng nên không bị quá sức, hợp đồng CTV ký rõ từ ngày đầu.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 5,
      jobQuality: 4,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=700&q=80',
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -18,
    comments: [],
  },
  {
    key: 'post-coop-2',
    type: 'review',
    companyKey: 'comp-coopxtra',
    authorKey: 'peer-duyen',
    verifiedWorker: true,
    title: 'Ca chiều cuối tuần Co.opXtra Linh Trung khá linh hoạt cho lịch học',
    content:
      'Quản lý quầy online duyệt đổi ca nhanh khi sinh viên có lịch thi giữa kỳ. Máy quét mã vạch dễ dùng, chỉ mất khoảng 1 buổi đầu làm quen quy trình đóng gói.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 4,
      scheduleFlexibility: 5,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -30,
    comments: [],
  },
  {
    key: 'post-coop-3',
    type: 'review',
    companyKey: 'comp-coopxtra',
    authorKey: 'peer-khoi',
    verifiedWorker: true,
    title: 'Lương 34k/h ổn định, giờ cao điểm cuối tuần đơn hơi nhiều',
    content:
      'Nhìn chung môi trường uy tín, không thu phí đồng phục hay giữ giấy tờ. Chỉ có chiều thứ 7 và chủ nhật lượng đơn online tăng cao nên cần thao tác nhanh tay một chút.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [
      'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=700&q=80',
    ],
    createdOffsetHours: -52,
    comments: [],
  },
  {
    key: 'post-review-circlek',
    type: 'review',
    companyKey: 'comp-circlek',
    authorKey: 'peer-vy',
    verifiedWorker: true,
    title: 'Review ca chiều tại Circle K 112 Tạ Quang Bửu — trả lương đúng hẹn',
    content:
      'Cửa hàng ngay gần khu Bách Khoa nên đi học xong tạt sang làm rất tiện. Hợp đồng part-time ký rõ từ ngày đầu, cấp áo miễn phí và trả lương 2 kỳ vào mùng 5 và 20 đúng lịch.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -44,
    comments: [],
  },
  {
    key: 'post-review-maytea',
    type: 'review',
    companyKey: 'comp-maytea',
    authorKey: 'peer-duyen',
    verifiedWorker: true,
    title: 'Trải nghiệm làm phục vụ tại Trà Sữa Mây Phạm Ngọc Thạch',
    content:
      'Quán ở 84 Phạm Ngọc Thạch khá đông khách buổi tối nhưng đồng nghiệp thân thiện, hướng dẫn pha chế tận tình. Lương nhận chuyển khoản đủ giờ làm, không thu tiền cọc hay giữ giấy tờ.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -48,
    comments: [],
  },
  {
    key: 'post-review-anhduong',
    type: 'review',
    companyKey: 'comp-anhduong',
    authorKey: 'peer-huy',
    verifiedWorker: false,
    interviewedOnly: true,
    title: 'Đánh giá sau buổi phỏng vấn tại Cơ sở Sự kiện Ánh Dương (Ngõ 190 Giải Phóng)',
    content:
      'Đi phỏng vấn ở khu Phương Liệt, Thanh Xuân nhưng bên tuyển dụng không đưa hợp đồng văn bản, yêu cầu đóng trước 450.000đ phí đồng phục mới xếp lịch. Sinh viên nên cân nhắc kỹ trước khi nhận việc.',
    criteriaRatings: {
      salaryTransparency: 1,
      environment: 2,
      scheduleFlexibility: 2,
      benefits: 2,
      jobQuality: 3,
    },
    evidenceImages: [],
    createdOffsetHours: -56,
    comments: [],
  },
  {
    key: 'post-review-dacoffee',
    type: 'review',
    companyKey: 'comp-hust-dacoffee',
    authorKey: 'peer-bao',
    verifiedWorker: true,
    title: 'Review 4 tháng làm Barista tại Da Coffee 75 Đại Cồ Việt',
    content:
      'Quán nằm sát cổng Bách Khoa, không gian sạch sẽ và máy lạnh mát. Quản lý cho sinh viên đăng ký lịch trước đầu tuần để tránh trùng tiết học, trả lương minh bạch đúng mùng 5.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -64,
    comments: [],
  },
  {
    key: 'post-review-brewlab',
    type: 'review',
    companyKey: 'comp-hust-brewlab',
    authorKey: 'peer-nam',
    verifiedWorker: true,
    title: 'Làm ca tối tại Brew Lab Coffee 36 Tạ Quang Bửu khá ổn định',
    content:
      'Khách chủ yếu là sinh viên ngồi học bài nên không khí nhẹ nhàng. Đào tạo pha chế bài bản có tính lương, hỗ trợ gửi xe miễn phí cho nhân viên ca tối.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -68,
    comments: [],
  },
  {
    key: 'post-review-circlek-lenghi',
    type: 'review',
    companyKey: 'comp-hust-circlek-lenghi',
    authorKey: 'peer-tuan',
    verifiedWorker: true,
    title: 'Thu ngân ca tối ở Circle K 101 Lê Thanh Nghị minh bạch giờ công',
    content:
      'Chấm công bằng phần mềm rõ ràng từng phút tăng ca, có phụ cấp sau 22h. Khu vực Đồng Tâm đông sinh viên nên cuối tuần hơi bận nhưng đồng đội hỗ trợ rất tốt.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -76,
    comments: [],
  },
  {
    key: 'post-review-comtam',
    type: 'review',
    companyKey: 'comp-hust-comtam',
    authorKey: 'peer-khoi',
    verifiedWorker: true,
    title: 'Review ca trưa tại Cơm tấm Mộc 15 Trần Đại Nghĩa',
    content:
      'Quán đông vào khung 11h30-13h nhưng được bao ăn trưa miễn phí sau ca nên tiết kiệm đáng kể cho sinh viên. Chủ quán trả lương đều hàng tuần, dễ xin nghỉ khi trùng lịch thi.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -80,
    comments: [],
  },
  {
    key: 'post-review-winmart-bachmai',
    type: 'review',
    companyKey: 'comp-hust-winmart-bachmai',
    authorKey: 'peer-vy',
    verifiedWorker: true,
    title: 'Trải nghiệm bán hàng part-time tại WinMart+ 42 Bạch Mai',
    content:
      'Công việc chủ yếu xếp hàng lên kệ, kiểm hạn sử dụng và hỗ trợ quầy thu ngân. Lịch ca chia rõ ràng theo tuần, cửa hàng trưởng hỗ trợ đổi ca rất linh hoạt.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 5,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -84,
    comments: [],
  },
  {
    key: 'post-review-bakery-giaiphong',
    type: 'review',
    companyKey: 'comp-hust-bakery-giaiphong',
    authorKey: 'peer-ngan',
    verifiedWorker: true,
    title: 'Bếp Nhỏ Bakery 128 Giải Phóng — môi trường dễ thương, lương đúng hẹn',
    content:
      'Không gian tiệm bánh gọn gàng, sạch sẽ ở khu Phương Mai, Đống Đa. Quản lý hướng dẫn đóng hộp và tư vấn bánh rất nhiệt tình, cuối ca hay tặng bánh mới cho nhân viên.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -88,
    comments: [],
  },
  {
    key: 'post-review-english-daicoviet',
    type: 'review',
    companyKey: 'comp-hust-english-dai-co-viet',
    authorKey: 'peer-linh',
    verifiedWorker: true,
    title: 'Trợ giảng tiếng Anh tại Horizon English 22 Đại Cồ Việt cực kỳ uy tín',
    content:
      'Cơ sở Lê Đại Hành cách cổng Parabol vài phút đi bộ. Hợp đồng CTV ghi rõ mức lương theo buổi, thanh toán đúng ngày 10, rất hợp với sinh viên muốn luyện giao tiếp tiếng Anh.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 5,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -92,
    comments: [],
  },
  {
    key: 'post-review-tea-taquangbuu',
    type: 'review',
    companyKey: 'comp-hust-tea-taquangbuu',
    authorKey: 'peer-duyen',
    verifiedWorker: true,
    title: 'Review đứng quầy order tại Mây Tea & Topping 9 Tạ Quang Bửu',
    content:
      'Ngay đầu phố Tạ Quang Bửu nên tiện đi lại giữa các ca học. Công việc vừa sức, được thử việc có lương và thanh toán đúng thỏa thuận ban đầu.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -96,
    comments: [],
  },
  {
    key: 'post-review-book-lenghi',
    type: 'review',
    companyKey: 'comp-hust-book-lenghi',
    authorKey: 'peer-ngan',
    verifiedWorker: true,
    title: 'Làm thêm tại Nhà sách Sinh viên 66 Lê Thanh Nghị rất nhẹ nhàng',
    content:
      'Phù hợp cho bạn nào thích môi trường yên tĩnh, chủ yếu sắp xếp giáo trình và văn phòng phẩm. Lương chuyển khoản rõ ràng, quản lý tạo điều kiện nghỉ ôn thi cuối kỳ.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: [],
    createdOffsetHours: -100,
    comments: [],
  },
  {
    key: 'post-review-cinema-xadan',
    type: 'review',
    companyKey: 'comp-hust-cinema-xadan',
    authorKey: 'peer-khoi',
    verifiedWorker: true,
    title: 'Review soát vé & quầy bắp nước tại Lumi Cinema 29 Xã Đàn',
    content:
      'Rạp ở khu Phương Liên, Đống Đa khá hiện đại, có phụ cấp gửi xe sau 22h và đào tạo nghiệp vụ có lương. Cuối tuần khách đông nhưng phân ca hợp lý nên không bị quá tải.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    createdOffsetHours: -104,
    comments: [],
  },
];

export function buildSeedRecords(nowMs: number = Date.now()): SeedRecords {
  const baseCreatedAt = offsetDate(nowMs, -30 * 24);
  const profileId = (key: string) => deterministicUuid('profile', key);
  const companyId = (key: string) => deterministicUuid('company', key);
  const jobId = (key: string) => deterministicUuid('job', key);
  const shiftId = (jobKey: string, shiftKey: string) =>
    deterministicUuid('job_shift', `${jobKey}:${shiftKey}`);
  const postId = (key: string) => deterministicUuid('post', key);

  const minhAnhId = profileId('student-minhanh');
  const hoangNamId = profileId('student-hoangnam');

  const demoAuthAccounts: DemoAuthAccountSeed[] = [
    {
      id: minhAnhId,
      email: 'minhanh@hcmut.edu.vn',
      password: '123456',
      fullName: 'Nguyễn Minh Anh',
      university: 'ĐH Bách Khoa TP.HCM',
      major: 'Khoa học Máy tính',
      yearLabel: 'Năm 3',
      phone: '0901234567',
    },
    {
      id: hoangNamId,
      email: 'hoangnam@ueh.edu.vn',
      password: '123456',
      fullName: 'Trần Hoàng Nam',
      university: 'ĐH Kinh tế TP.HCM (UEH)',
      major: 'Quản trị Kinh doanh',
      yearLabel: 'Năm 2',
      phone: '0912345678',
    },
  ];

  const anchorZones: SeedAnchorZone[] = SEED_ANCHOR_ZONES.map((z) => ({
    id: z.id,
    label: z.label,
    lat: z.lat,
    lng: z.lng,
  }));

  const anchorZoneById = new Map(anchorZones.map((zone) => [zone.id, zone]));
  const anchorFromZone = (zoneId: string) => {
    const zone = anchorZoneById.get(zoneId);
    return {
      anchorLabel: zone?.label ?? null,
      anchorLat: zone?.lat ?? null,
      anchorLng: zone?.lng ?? null,
    };
  };

  const profiles: SeedProfile[] = [
    {
      id: minhAnhId,
      fullName: 'Nguyễn Minh Anh',
      university: 'ĐH Bách Khoa TP.HCM',
      major: 'Khoa học Máy tính',
      yearLabel: 'Năm 3',
      phone: '0901234567',
      email: 'minhanh@hcmut.edu.vn',
      skills: ['Giao tiếp tiếng Anh', 'Pha chế cơ bản', 'Tin học văn phòng', 'Quản lý thu ngân'],
      bio: 'Sinh viên năm 3 sống tại KTX Khu B ĐHQG. Tìm việc part-time buổi chiều/tối hoặc cuối tuần, ưu tiên môi trường minh bạch hợp đồng.',
      reputationPoints: 125,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: offsetDate(nowMs, -2),
    },
    {
      id: hoangNamId,
      fullName: 'Trần Hoàng Nam',
      university: 'ĐH Kinh tế TP.HCM (UEH)',
      major: 'Quản trị Kinh doanh',
      yearLabel: 'Năm 2',
      phone: '0912345678',
      email: 'hoangnam@ueh.edu.vn',
      skills: ['Bán hàng', 'Tin học văn phòng', 'Giao tiếp khách hàng'],
      bio: 'Sinh viên năm 2 tìm việc part-time ca tối và cuối tuần, ưu tiên lịch làm linh hoạt mùa thi.',
      reputationPoints: 80,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: offsetDate(nowMs, -12),
    },
    {
      id: profileId('peer-bao'),
      fullName: 'Trần Gia Bảo',
      university: 'ĐH Bách Khoa - ĐHQG TP.HCM',
      major: 'Kỹ thuật Cơ khí',
      yearLabel: 'Năm 3',
      phone: '0902000001',
      email: 'giabao.tran@demo.svwork.vn',
      skills: ['Pha chế Barista', 'Thu ngân POS', 'Đào tạo nhân viên mới'],
      bio: 'Đã làm Barista part-time 8 tháng tại Highlands Tạ Quang Bửu.',
      reputationPoints: 185,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-huy'),
      fullName: 'Phạm Quốc Huy',
      university: 'ĐH Sư phạm Kỹ thuật TP.HCM',
      major: 'Kỹ thuật Điện - Điện tử',
      yearLabel: 'Năm 3',
      phone: '0902000002',
      email: 'quochuy.pham@demo.svwork.vn',
      skills: ['Tổ chức sự kiện', 'Hỗ trợ kỹ thuật'],
      bio: 'Thường xuyên chia sẻ cảnh báo tin tuyển dụng có dấu hiệu thu phí cọc.',
      reputationPoints: 120,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-dong-da-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-ngan'),
      fullName: 'Võ Kim Ngân',
      university: 'ĐH KHXH&NV - ĐHQG TP.HCM',
      major: 'Ngôn ngữ Anh',
      yearLabel: 'Năm 3',
      phone: '0902000003',
      email: 'kimngan.vo@demo.svwork.vn',
      skills: ['Tư vấn bán lẻ', 'Sắp xếp trưng bày', 'Tiếng Anh giao tiếp'],
      bio: 'Nhân viên part-time tại Nhà sách Cá Chép.',
      reputationPoints: 140,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-dong-da-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-tuan'),
      fullName: 'Đặng Anh Tuấn',
      university: 'ĐH Nông Lâm TP.HCM',
      major: 'Công nghệ Thực phẩm',
      yearLabel: 'Năm 2',
      phone: '0902000004',
      email: 'anhtuan.dang@demo.svwork.vn',
      skills: ['Kho vận nhẹ', 'Bán hàng siêu thị'],
      bio: 'Tìm việc part-time siêu thị và đóng gói đơn hàng.',
      reputationPoints: 45,
      verifiedStudent: true,
      scheduleSetupCompleted: false,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-linh'),
      fullName: 'Nguyễn Ngọc Linh',
      university: 'ĐH Ngoại thương CS2',
      major: 'Kinh tế Đối ngoại',
      yearLabel: 'Năm 3',
      phone: '0902000005',
      email: 'ngoclinh.nguyen@demo.svwork.vn',
      skills: ['IELTS 7.5', 'Trợ giảng Tiếng Anh', 'Giao tiếp sư phạm'],
      bio: 'Trợ giảng tiếng Anh giao tiếp tại Anh ngữ Horizon.',
      reputationPoints: 95,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-dong-da-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-nam'),
      fullName: 'Hoàng Nhật Nam',
      university: 'ĐH Công nghệ Thông tin - ĐHQG TP.HCM',
      major: 'Hệ thống Thông tin',
      yearLabel: 'Năm 3',
      phone: '0902000006',
      email: 'nhatnam.hoang@demo.svwork.vn',
      skills: ['Soạn đơn online', 'Quét mã vạch POS', 'Tin học văn phòng'],
      bio: '4 tháng kinh nghiệm CTV đóng gói đơn hàng tại Co.opXtra.',
      reputationPoints: 160,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-duyen'),
      fullName: 'Trần Thị Mỹ Duyên',
      university: 'ĐH Kinh tế - Luật - ĐHQG TP.HCM',
      major: 'Luật Kinh tế',
      yearLabel: 'Năm 2',
      phone: '0902000007',
      email: 'myduyen.tran@demo.svwork.vn',
      skills: ['Đóng gói đơn hàng', 'Chăm sóc khách hàng'],
      bio: 'Làm ca chiều cuối tuần tại Co.opXtra.',
      reputationPoints: 110,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-cau-giay-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-khoi'),
      fullName: 'Lê Minh Khôi',
      university: 'ĐH Giao thông Vận tải TP.HCM',
      major: 'Logistics & Quản lý Chuỗi cung ứng',
      yearLabel: 'Năm 2',
      phone: '0902000008',
      email: 'minhkhoi.le@demo.svwork.vn',
      skills: ['Kho vận', 'Điều phối đơn hàng'],
      bio: 'Sinh viên ngành Logistics làm thêm tại Co.opXtra.',
      reputationPoints: 75,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      ...anchorFromZone('zone-hoan-kiem-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
    {
      id: profileId('peer-vy'),
      fullName: 'Lê Thảo Vy',
      university: 'ĐH Kinh tế - Luật',
      major: 'Tài chính - Ngân hàng',
      yearLabel: 'Năm 2',
      phone: '0902000009',
      email: 'thaovy.le@demo.svwork.vn',
      skills: ['Thu ngân', 'Phục vụ F&B'],
      bio: 'Tìm việc ca tối gần khu vực ký túc xá.',
      reputationPoints: 60,
      verifiedStudent: true,
      scheduleSetupCompleted: false,
      ...anchorFromZone('zone-bach-khoa-hn'),
      createdAt: baseCreatedAt,
      updatedAt: baseCreatedAt,
    },
  ];

  const studentBusyBlocks: SeedStudentBusyBlock[] = [
    {
      id: deterministicUuid('busy_block', 'student-minhanh:mon:420-660'),
      profileId: minhAnhId,
      weekday: 'mon',
      startMinute: 420,
      endMinute: 660,
    },
    {
      id: deterministicUuid('busy_block', 'student-minhanh:tue:780-1020'),
      profileId: minhAnhId,
      weekday: 'tue',
      startMinute: 780,
      endMinute: 1020,
    },
    {
      id: deterministicUuid('busy_block', 'student-minhanh:wed:420-660'),
      profileId: minhAnhId,
      weekday: 'wed',
      startMinute: 420,
      endMinute: 660,
    },
    {
      id: deterministicUuid('busy_block', 'student-minhanh:thu:780-960'),
      profileId: minhAnhId,
      weekday: 'thu',
      startMinute: 780,
      endMinute: 960,
    },
    {
      id: deterministicUuid('busy_block', 'student-minhanh:fri:420-600'),
      profileId: minhAnhId,
      weekday: 'fri',
      startMinute: 420,
      endMinute: 600,
    },
  ];

  const reviewRatingsByCompanyKey = new Map<string, number[]>();
  for (const post of RAW_POSTS) {
    if (post.type === 'review' && post.companyKey && post.criteriaRatings) {
      const overall = computePostOverallRating(post.criteriaRatings);
      const list = reviewRatingsByCompanyKey.get(post.companyKey) ?? [];
      list.push(overall);
      reviewRatingsByCompanyKey.set(post.companyKey, list);
    }
  }

  const companies: SeedCompany[] = RAW_COMPANIES.map((raw) => {
    const ratings = reviewRatingsByCompanyKey.get(raw.key);
    const hasReviews = ratings !== undefined && ratings.length > 0;
    const syncedTrustScore = hasReviews
      ? Number((ratings.reduce((acc, v) => acc + v, 0) / ratings.length).toFixed(1))
      : raw.trustScore;
    const syncedReviewCount = hasReviews ? ratings.length : 0;

    return {
      id: companyId(raw.key),
      name: raw.name,
      category: raw.category,
      address: raw.address,
      district: raw.district,
      lat: raw.lat,
      lng: raw.lng,
      trustScore: syncedTrustScore,
      reviewCount: syncedReviewCount,
      mapVerified: raw.mapVerified,
      businessLicenseCode: raw.businessLicenseCode,
      businessLicenseVerified: raw.businessLicenseVerified,
      warningFlag: raw.warningFlag,
      videoPreview: raw.videoPreview ?? null,
      createdAt: baseCreatedAt,
      updatedAt: offsetDate(nowMs, -12),
    };
  });

  const companyPhotos: SeedCompanyPhoto[] = RAW_COMPANIES.flatMap((raw) =>
    raw.photos.map((photo, index) => ({
      id: deterministicUuid('company_photo', `${raw.key}:${photo.key}`),
      companyId: companyId(raw.key),
      url: photo.url,
      caption: photo.caption,
      sortOrder: index,
    }))
  );

  const jobListings: SeedJobListing[] = RAW_JOBS.map((raw) => ({
    id: jobId(raw.key),
    dedupeKey: raw.dedupeKey,
    companyId: companyId(raw.companyKey),
    createdBy: null,
    title: raw.title,
    hourlyWageVnd: raw.hourlyWageVnd,
    payCycle: raw.payCycle,
    description: raw.description,
    hasWrittenContract: raw.hasWrittenContract,
    depositRequired: raw.depositRequired,
    holdIdCard: raw.holdIdCard,
    probationNote: raw.probationNote,
    sourceName: raw.sourceName,
    status: raw.status,
    postedAt: offsetDate(nowMs, raw.postedOffsetHours),
    updatedAt: offsetDate(nowMs, raw.updatedOffsetHours),
    expiresAt: offsetDate(nowMs, raw.expiresOffsetHours),
  }));

  const jobShifts: SeedJobShift[] = RAW_JOBS.flatMap((raw) =>
    raw.shifts.map((shift) => ({
      id: shiftId(raw.key, shift.key),
      jobId: jobId(raw.key),
      label: shift.label,
      days: shift.days,
      startHour: shift.startHour,
      endHour: shift.endHour,
      period: shift.period,
    }))
  );

  const jobEditHistory: SeedJobEditHistory[] = RAW_JOBS.flatMap((raw) =>
    raw.editHistory.map((entry, idx) => ({
      id: deterministicUuid('job_edit_history', `${raw.key}:${idx}`),
      jobId: jobId(raw.key),
      editedAt: offsetDate(nowMs, entry.offsetHours),
      note: entry.note,
    }))
  );

  const postHelpfulVotes: SeedPostHelpfulVote[] = [];
  const voteCountByPostId = new Map<string, number>();

  for (let idx = 0; idx < RAW_POSTS.length; idx += 1) {
    const raw = RAW_POSTS[idx];
    const currentPostId = postId(raw.key);
    const eligibleVoters = PERSONA_KEYS.filter((personaKey) => personaKey !== raw.authorKey);
    const maxVotes = Math.min(8, eligibleVoters.length);
    const voteCount = 2 + ((idx * 3 + raw.key.length) % (maxVotes - 1));

    for (let v = 0; v < voteCount; v += 1) {
      const voterKey = eligibleVoters[(idx + v) % eligibleVoters.length];
      postHelpfulVotes.push({
        postId: currentPostId,
        userId: profileId(voterKey),
        createdAt: offsetDate(nowMs, raw.createdOffsetHours + 0.5 + v * 0.25),
      });
    }
    voteCountByPostId.set(currentPostId, voteCount);
  }

  const communityPosts: SeedCommunityPost[] = RAW_POSTS.map((raw) => {
    const currentPostId = postId(raw.key);
    return {
      id: currentPostId,
      type: raw.type,
      companyId: raw.companyKey ? companyId(raw.companyKey) : null,
      authorId: profileId(raw.authorKey),
      verifiedWorker: raw.verifiedWorker,
      interviewedOnly: raw.interviewedOnly ?? false,
      title: raw.title,
      content: raw.content,
      ratingSalaryTransparency: raw.criteriaRatings?.salaryTransparency ?? null,
      ratingEnvironment: raw.criteriaRatings?.environment ?? null,
      ratingScheduleFlexibility: raw.criteriaRatings?.scheduleFlexibility ?? null,
      ratingBenefits: raw.criteriaRatings?.benefits ?? null,
      ratingJobQuality: raw.criteriaRatings?.jobQuality ?? null,
      evidenceImages: raw.evidenceImages,
      helpfulCount: voteCountByPostId.get(currentPostId) ?? 0,
      createdAt: offsetDate(nowMs, raw.createdOffsetHours),
    };
  });

  const postComments: SeedPostComment[] = RAW_POSTS.flatMap((raw) =>
    raw.comments.map((comment) => ({
      id: deterministicUuid('post_comment', comment.key),
      postId: postId(raw.key),
      authorId: profileId(comment.authorKey),
      content: comment.content,
      createdAt: offsetDate(nowMs, comment.createdOffsetHours),
    }))
  );

  const peerBaoId = profileId('peer-bao');
  const peerLinhId = profileId('peer-linh');

  const threadBaoId = deterministicUuid('chat_thread', 'thread-bao');
  const threadLinhId = deterministicUuid('chat_thread', 'thread-linh');
  const [baoA, baoB] = orderParticipants(minhAnhId, peerBaoId);
  const [linhA, linhB] = orderParticipants(minhAnhId, peerLinhId);

  const chatThreads: SeedChatThread[] = [
    {
      id: threadBaoId,
      participantAId: baoA,
      participantBId: baoB,
      contextPostId: postId('post-1'),
      contextCompanyId: companyId('comp-highlands'),
      createdAt: offsetDate(nowMs, -3),
      updatedAt: offsetDate(nowMs, -1),
    },
    {
      id: threadLinhId,
      participantAId: linhA,
      participantBId: linhB,
      contextPostId: postId('post-5'),
      contextCompanyId: companyId('comp-horizon'),
      createdAt: offsetDate(nowMs, -24),
      updatedAt: offsetDate(nowMs, -22),
    },
  ];

  const chatMessages: SeedChatMessage[] = [
    {
      id: deterministicUuid('chat_message', 'msg-1'),
      threadId: threadBaoId,
      senderId: peerBaoId,
      body: 'Chào Minh Anh, mình thấy bạn đang tìm ca tối quanh Làng ĐHQG. Highlands NVH SV tuần này còn thiếu 2 bạn ca T2-T4-T6 đó!',
      profileCardSnapshot: null,
      sentAt: offsetDate(nowMs, -3),
    },
    {
      id: deterministicUuid('chat_message', 'msg-2'),
      threadId: threadBaoId,
      senderId: minhAnhId,
      body: 'Cảm ơn Bảo nhiều! Cho mình hỏi phỏng vấn họ có hỏi kinh nghiệm pha chế trước không?',
      profileCardSnapshot: null,
      sentAt: offsetDate(nowMs, -2),
    },
    {
      id: deterministicUuid('chat_message', 'msg-3'),
      threadId: threadBaoId,
      senderId: peerBaoId,
      body: 'Không bắt buộc đâu, quản lý chủ yếu xem bạn có đi đúng giờ và khớp lịch tối hay không thôi. Bạn gửi thẻ hồ sơ qua mình giới thiệu thêm cho.',
      profileCardSnapshot: null,
      sentAt: offsetDate(nowMs, -1),
    },
    {
      id: deterministicUuid('chat_message', 'msg-4'),
      threadId: threadLinhId,
      senderId: minhAnhId,
      body: 'Chào Linh, mình đọc bài review Horizon của bạn. Nếu mình chưa thi IELTS nhưng có TOEIC 780 thì nộp trợ giảng được không?',
      profileCardSnapshot: null,
      sentAt: offsetDate(nowMs, -24),
    },
    {
      id: deterministicUuid('chat_message', 'msg-5'),
      threadId: threadLinhId,
      senderId: peerLinhId,
      body: 'Được nha bạn, trung tâm có bài test nói nhanh 10 phút với trưởng nhóm học thuật thôi.',
      profileCardSnapshot: null,
      sentAt: offsetDate(nowMs, -22),
    },
  ];

  const chatThreadReads: SeedChatThreadRead[] = [
    {
      threadId: threadBaoId,
      userId: minhAnhId,
      lastReadAt: offsetDate(nowMs, -2),
    },
    {
      threadId: threadBaoId,
      userId: peerBaoId,
      lastReadAt: offsetDate(nowMs, -1),
    },
    {
      threadId: threadLinhId,
      userId: minhAnhId,
      lastReadAt: offsetDate(nowMs, -21),
    },
    {
      threadId: threadLinhId,
      userId: peerLinhId,
      lastReadAt: offsetDate(nowMs, -21),
    },
  ];

  const applications: SeedApplication[] = [
    {
      id: deterministicUuid('application', 'app-seed-1'),
      jobId: jobId('job-coop-1'),
      companyId: companyId('comp-coopxtra'),
      applicantId: minhAnhId,
      selectedShiftIds: [shiftId('job-coop-1', 'sh-co-2')],
      selectedShiftLabels: ['Ca Chiều Cuối tuần T7-CN (13:00 - 17:00)'],
      applicantName: 'Nguyễn Minh Anh',
      university: 'ĐH Bách Khoa TP.HCM',
      phone: '0901234567',
      email: 'minhanh@hcmut.edu.vn',
      introNote: 'Em ở KTX Khu B nên đi làm cuối tuần rất thuận tiện và đúng giờ.',
      attachmentPath: null,
      attachmentName: 'CV_NguyenMinhAnh_2026.pdf',
      confirmedTerms: true,
      status: 'reviewing',
      submittedAt: offsetDate(nowMs, -40),
    },
  ];

  return {
    demoAuthAccounts,
    anchorZones,
    profiles,
    studentBusyBlocks,
    companies,
    companyPhotos,
    jobListings,
    jobShifts,
    jobEditHistory,
    communityPosts,
    postHelpfulVotes,
    postComments,
    chatThreads,
    chatThreadReads,
    chatMessages,
    applications,
    scamReports: [],
  };
}
