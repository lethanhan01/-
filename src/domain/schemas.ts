import { z } from 'zod';
import {
  ALLOWED_CV_MIMES,
  ALLOWED_IMAGE_MIMES,
  MAX_CV_BYTES,
  MAX_EVIDENCE_IMAGES,
  MAX_IMAGE_BYTES,
} from './constants';

export const uuidSchema = z.string().uuid('Mã định danh UUID không hợp lệ');

export const weekdaySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const shiftPeriodSchema = z.enum(['morning', 'afternoon', 'evening', 'weekend']);
export const postTypeSchema = z.enum(['review', 'question', 'warning']);
export const jobStatusSchema = z.enum(['new', 'urgent']);

export const signInSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ'),
  password: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự'),
});

export const signUpSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ'),
  password: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự'),
  fullName: z.string().trim().min(2, 'Họ tên phải có ít nhất 2 ký tự').max(120),
  university: z.string().trim().min(3, 'Vui lòng nhập tên trường đại học').max(160),
  major: z.string().trim().min(2, 'Vui lòng nhập ngành học').max(120),
  yearLabel: z.string().trim().min(1, 'Vui lòng chọn năm học').max(60),
  phone: z.string().trim().min(9, 'Số điện thoại không hợp lệ').max(20),
});

export const anchorPointSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên điểm neo')
    .max(160, 'Tên điểm neo tối đa 160 ký tự'),
  lat: z.number().finite('Vĩ độ không hợp lệ').min(-90, 'Vĩ độ không hợp lệ').max(90),
  lng: z.number().finite('Kinh độ không hợp lệ').min(-180, 'Kinh độ không hợp lệ').max(180),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên phải có ít nhất 2 ký tự').max(120).optional(),
  university: z.string().trim().min(3, 'Vui lòng nhập tên trường').max(160).optional(),
  major: z.string().trim().min(2, 'Ngành học phải có ít nhất 2 ký tự').max(120).optional(),
  yearLabel: z.string().trim().min(1, 'Năm học không được để trống').max(60).optional(),
  phone: z.string().trim().min(9, 'Số điện thoại không hợp lệ').max(20).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  bio: z.string().trim().max(1000).optional(),
  anchorPoint: anchorPointSchema.nullable().optional(),
});

export const busyBlockSchema = z
  .object({
    weekday: weekdaySchema,
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((block) => block.startMinute < block.endMinute, {
    message: 'startMinute must be less than endMinute',
    path: ['endMinute'],
  });

export const busyScheduleSchema = z.array(busyBlockSchema);

export const ratingScoreSchema = z.number().int().min(1).max(5);

export const criteriaRatingsSchema = z.object({
  salaryTransparency: ratingScoreSchema,
  environment: ratingScoreSchema,
  scheduleFlexibility: ratingScoreSchema,
  benefits: ratingScoreSchema,
  jobQuality: ratingScoreSchema,
});

export const createReviewPostSchema = z.object({
  companyId: uuidSchema,
  title: z.string().trim().min(5, 'Tiêu đề cần ít nhất 5 ký tự').max(200),
  content: z.string().trim().min(15, 'Nội dung đánh giá cần ít nhất 15 ký tự').max(5000),
  verifiedWorker: z.boolean().optional().default(true),
  interviewedOnly: z.boolean().optional().default(false),
  criteriaRatings: criteriaRatingsSchema,
  evidenceImages: z
    .array(z.string().trim().min(1))
    .max(MAX_EVIDENCE_IMAGES, `Tối đa ${MAX_EVIDENCE_IMAGES} ảnh minh chứng`)
    .optional()
    .default([]),
});

export const createQaOrWarningPostSchema = z.object({
  type: z.enum(['question', 'warning']),
  companyId: uuidSchema.optional(),
  title: z.string().trim().min(5, 'Tiêu đề cần ít nhất 5 ký tự').max(200),
  content: z.string().trim().min(15, 'Nội dung bài viết cần ít nhất 15 ký tự').max(5000),
  evidenceImages: z
    .array(z.string().trim().min(1))
    .max(MAX_EVIDENCE_IMAGES, `Tối đa ${MAX_EVIDENCE_IMAGES} ảnh minh chứng`)
    .optional()
    .default([]),
});

export const shareTrustedJobSchema = z
  .object({
    companyId: uuidSchema.optional(),
    newCompanyName: z
      .string()
      .trim()
      .min(2, 'Tên địa điểm cần ít nhất 2 ký tự')
      .max(160)
      .optional(),
    newCompanyCategory: z.string().trim().min(1).max(80).optional(),
    address: z.string().trim().min(3, 'Vui lòng nhập địa chỉ cụ thể').max(300),
    district: z.string().trim().min(1).max(120).optional(),
    zoneId: z.string().trim().min(1).max(64).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    title: z.string().trim().min(3, 'Tên vị trí cần ít nhất 3 ký tự').max(160),
    hourlyWageVnd: z.number().int().min(10000, 'Mức lương tối thiểu 10.000đ/giờ').max(10_000_000),
    payCycle: z.string().trim().min(1).max(100).optional().default('Trả theo tháng'),
    shiftPeriods: z.array(shiftPeriodSchema).min(1, 'Vui lòng chọn ít nhất 1 khung ca'),
    sourceName: z.string().trim().min(1).max(120).optional().default('Sinh viên chia sẻ'),
    description: z.string().trim().min(10, 'Mô tả công việc cần ít nhất 10 ký tự').max(3000),
  })
  .superRefine((data, ctx) => {
    if (!data.companyId && !data.newCompanyName) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần chọn doanh nghiệp có sẵn hoặc nhập tên địa điểm mới',
        path: ['companyId'],
      });
    }
    if (!data.companyId && !data.district && !data.zoneId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần cung cấp quận/huyện hoặc khu vực neo',
        path: ['district'],
      });
    }
    const hasLat = data.lat !== undefined;
    const hasLng = data.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần cung cấp đồng thời cả lat và lng',
        path: [hasLat ? 'lng' : 'lat'],
      });
    }
    if (!data.companyId && !data.zoneId && (!hasLat || !hasLng)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần chọn khu vực bản đồ hoặc cung cấp tọa độ hợp lệ',
        path: ['zoneId'],
      });
    }
  });

export const addCommentSchema = z.object({
  content: z.string().trim().min(2, 'Bình luận cần ít nhất 2 ký tự').max(2000),
});

export const submitApplicationSchema = z.object({
  jobId: uuidSchema,
  selectedShiftIds: z.array(uuidSchema).min(1, 'Vui lòng chọn ít nhất 1 ca làm việc'),
  applicantName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(120),
  university: z.string().trim().min(3, 'Vui lòng nhập tên trường học').max(160),
  phone: z.string().trim().min(9, 'Số điện thoại không hợp lệ').max(20),
  email: z.string().trim().email('Email không hợp lệ'),
  introNote: z.string().trim().max(2000).optional().default(''),
  attachmentPath: z.string().trim().min(1).max(500).nullable().optional().default(null),
  attachmentName: z.string().trim().min(1).max(255).nullable().optional().default(null),
  confirmedTerms: z.literal(true, {
    error: 'Bạn cần xác nhận đã đọc điều khoản công việc',
  }),
});

export const submitScamReportSchema = z.object({
  companyId: uuidSchema,
  jobId: uuidSchema,
  reasons: z.array(z.string().trim().min(1).max(200)).min(1, 'Vui lòng chọn ít nhất 1 lý do'),
  details: z.string().trim().min(10, 'Vui lòng mô tả chi tiết ít nhất 10 ký tự').max(3000),
});

export const openThreadSchema = z.object({
  peerId: uuidSchema,
  contextPostId: uuidSchema.optional(),
  contextCompanyId: uuidSchema.optional(),
});

export const sendMessageSchema = z
  .object({
    text: z.string().trim().max(2000).optional().default(''),
    includeProfileCard: z.boolean().optional().default(false),
  })
  .refine((data) => data.text.length > 0 || data.includeProfileCard, {
    message: 'Cần nhập nội dung tin nhắn hoặc đính kèm thẻ hồ sơ',
    path: ['text'],
  });

const optionalCoercedNumber = (schema: z.ZodType<number, unknown>) =>
  z.preprocess(
    (val) =>
      val === '' || val === null || (typeof val === 'string' && val.trim() === '')
        ? undefined
        : val,
    schema.optional()
  );

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  if (typeof val === 'boolean') {
    return val;
  }
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
  }
  return val;
}, z.boolean().optional());

const optionalPeriodsQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  if (Array.isArray(val)) {
    const items = val.flatMap((entry) =>
      typeof entry === 'string'
        ? entry
            .split(',')
            .map((token) => token.trim())
            .filter(Boolean)
        : [entry]
    );
    return items.length > 0 ? items : undefined;
  }
  if (typeof val === 'string') {
    const items = val
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    return items.length > 0 ? items : undefined;
  }
  return val;
}, z.array(shiftPeriodSchema).optional());

export const geocodeQuerySchema = z
  .object({
    q: z.string().trim().min(2, 'Từ khóa tìm kiếm cần ít nhất 2 ký tự').max(200).optional(),
    lat: optionalCoercedNumber(z.coerce.number().finite().min(-90).max(90)),
    lng: optionalCoercedNumber(z.coerce.number().finite().min(-180).max(180)),
  })
  .superRefine((data, ctx) => {
    const hasQuery = data.q !== undefined;
    const hasLat = data.lat !== undefined;
    const hasLng = data.lng !== undefined;
    const hasCoords = hasLat || hasLng;

    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần cung cấp đồng thời cả lat và lng',
        path: [hasLat ? 'lng' : 'lat'],
      });
    }

    if (hasQuery && hasCoords) {
      ctx.addIssue({
        code: 'custom',
        message: 'Chỉ truyền q (tìm địa chỉ) hoặc cặp lat/lng (tra cứu ngược)',
        path: ['q'],
      });
    }

    if (!hasQuery && !hasCoords) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần truyền từ khóa tìm kiếm q hoặc cặp tọa độ lat/lng',
        path: ['q'],
      });
    }
  });

export const jobsFilterQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    lat: optionalCoercedNumber(z.coerce.number().finite().min(-90).max(90)),
    lng: optionalCoercedNumber(z.coerce.number().finite().min(-180).max(180)),
    radiusKm: optionalCoercedNumber(z.coerce.number().min(0.5).max(50)),
    minWage: optionalCoercedNumber(z.coerce.number().int().min(0).max(10_000_000)),
    minTrust: optionalCoercedNumber(z.coerce.number().min(0).max(5)),
    periods: optionalPeriodsQuery,
    onlyMatch: optionalBooleanQuery,
    status: jobStatusSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.lat !== undefined;
    const hasLng = data.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần cung cấp đồng thời cả lat và lng',
        path: [hasLat ? 'lng' : 'lat'],
      });
    }
  });

export const communitySortSchema = z.enum([
  'newest',
  'rating-desc',
  'rating-asc',
  'questions',
  'warnings',
]);

export const communityFeedQuerySchema = z.object({
  companyId: uuidSchema.optional(),
  sort: communitySortSchema.optional(),
  q: z.string().trim().max(120).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const signUploadRequestSchema = z.discriminatedUnion('bucket', [
  z.object({
    bucket: z.literal('evidence-images'),
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(ALLOWED_IMAGE_MIMES),
    sizeBytes: z.number().int().min(1).max(MAX_IMAGE_BYTES),
  }),
  z.object({
    bucket: z.literal('application-cvs'),
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(ALLOWED_CV_MIMES),
    sizeBytes: z.number().int().min(1).max(MAX_CV_BYTES),
  }),
]);

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type AnchorPointInput = z.infer<typeof anchorPointSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type GeocodeQueryInput = z.infer<typeof geocodeQuerySchema>;
export type CreateReviewPostInput = z.infer<typeof createReviewPostSchema>;
export type CreateQaOrWarningPostInput = z.infer<typeof createQaOrWarningPostSchema>;
export type ShareTrustedJobInput = z.infer<typeof shareTrustedJobSchema>;
export type AddCommentInput = z.infer<typeof addCommentSchema>;
export type SubmitApplicationInput = z.infer<typeof submitApplicationSchema>;
export type SubmitScamReportInput = z.infer<typeof submitScamReportSchema>;
export type OpenThreadInput = z.infer<typeof openThreadSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type JobsFilterQuery = z.infer<typeof jobsFilterQuerySchema>;
export type CommunitySortMode = z.infer<typeof communitySortSchema>;
export type CommunityFeedQuery = z.infer<typeof communityFeedQuerySchema>;
export type SignUploadRequest = z.infer<typeof signUploadRequestSchema>;
