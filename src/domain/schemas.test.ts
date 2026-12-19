import { describe, expect, it } from 'vitest';
import { MAX_CV_BYTES, MAX_IMAGE_BYTES } from './constants';
import {
  addCommentSchema,
  anchorPointSchema,
  busyScheduleSchema,
  communityFeedQuerySchema,
  createQaOrWarningPostSchema,
  createReviewPostSchema,
  geocodeQuerySchema,
  jobsFilterQuerySchema,
  openThreadSchema,
  sendMessageSchema,
  shareTrustedJobSchema,
  signInSchema,
  signUpSchema,
  signUploadRequestSchema,
  submitApplicationSchema,
  submitScamReportSchema,
  updateProfileSchema,
  uuidSchema,
} from './schemas';

const VALID_UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const VALID_UUID_2 = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const VALID_UUID_3 = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('domain schemas', () => {
  describe('communityFeedQuerySchema', () => {
    it('applies defaults offset=0 and limit=20 and accepts all 5 sort modes', () => {
      const parsed = communityFeedQuerySchema.parse({});
      expect(parsed.offset).toBe(0);
      expect(parsed.limit).toBe(20);
      for (const sort of ['newest', 'rating-desc', 'rating-asc', 'questions', 'warnings']) {
        expect(communityFeedQuerySchema.safeParse({ sort }).success).toBe(true);
      }
    });

    it('coerces numeric query strings and rejects invalid companyId, sort, negative offset, or limit > 50', () => {
      const parsed = communityFeedQuerySchema.parse({ offset: '40', limit: '20', q: ' ca tối ' });
      expect(parsed).toMatchObject({ offset: 40, limit: 20, q: 'ca tối' });
      expect(communityFeedQuerySchema.safeParse({ companyId: 'bad' }).success).toBe(false);
      expect(communityFeedQuerySchema.safeParse({ sort: 'oldest' }).success).toBe(false);
      expect(communityFeedQuerySchema.safeParse({ offset: '-1' }).success).toBe(false);
      expect(communityFeedQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    });
  });

  describe('uuidSchema', () => {
    it('accepts valid UUID v4 strings', () => {
      expect(uuidSchema.safeParse(VALID_UUID_1).success).toBe(true);
      expect(uuidSchema.safeParse(VALID_UUID_3).success).toBe(true);
    });

    it('rejects legacy string IDs and malformed UUIDs', () => {
      expect(uuidSchema.safeParse('job-highlands-1').success).toBe(false);
      expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
      expect(uuidSchema.safeParse('').success).toBe(false);
    });
  });

  describe('auth schemas', () => {
    it('validates signInSchema', () => {
      expect(
        signInSchema.safeParse({ email: 'sv@sis.hust.edu.vn', password: 'password123' }).success
      ).toBe(true);
      expect(signInSchema.safeParse({ email: 'bad-email', password: 'password123' }).success).toBe(
        false
      );
      expect(
        signInSchema.safeParse({ email: 'sv@sis.hust.edu.vn', password: '12345' }).success
      ).toBe(false);
    });

    it('validates signUpSchema with required student fields including university', () => {
      expect(
        signUpSchema.safeParse({
          email: 'minhanh@sis.hust.edu.vn',
          password: 'password123',
          fullName: 'Nguyễn Minh Anh',
          university: 'Đại học Bách khoa Hà Nội',
          major: 'Khoa học Máy tính',
          yearLabel: 'Năm 3',
          phone: '0912345678',
        }).success
      ).toBe(true);

      expect(
        signUpSchema.safeParse({
          email: 'minhanh@sis.hust.edu.vn',
          password: 'password123',
          fullName: 'Nguyễn Minh Anh',
          major: 'Khoa học Máy tính',
          yearLabel: 'Năm 3',
          phone: '0912345678',
        }).success
      ).toBe(false);

      expect(
        signUpSchema.safeParse({
          email: 'minhanh@sis.hust.edu.vn',
          password: '123',
          fullName: '',
          university: '',
          major: '',
          yearLabel: '',
          phone: '',
        }).success
      ).toBe(false);
    });
  });

  describe('anchorPointSchema & updateProfileSchema', () => {
    it('validates anchorPointSchema with non-empty trimmed label and finite lat/lng bounds', () => {
      const valid = anchorPointSchema.safeParse({
        label: '  KTX Đại học Bách khoa  ',
        lat: 21.0056,
        lng: 105.8431,
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data).toEqual({
          label: 'KTX Đại học Bách khoa',
          lat: 21.0056,
          lng: 105.8431,
        });
      }

      expect(
        anchorPointSchema.safeParse({ label: '   ', lat: 21.0056, lng: 105.8431 }).success
      ).toBe(false);
      expect(
        anchorPointSchema.safeParse({ label: 'A'.repeat(161), lat: 21.0056, lng: 105.8431 }).success
      ).toBe(false);
      expect(
        anchorPointSchema.safeParse({ label: 'Điểm neo', lat: 91, lng: 105.8431 }).success
      ).toBe(false);
      expect(
        anchorPointSchema.safeParse({ label: 'Điểm neo', lat: 21.0056, lng: -181 }).success
      ).toBe(false);
      expect(
        anchorPointSchema.safeParse({ label: 'Điểm neo', lat: Number.NaN, lng: 105.8431 }).success
      ).toBe(false);
    });

    it('accepts valid profile updates with anchorPoint (object or null) and strips immutable fields', () => {
      const parsed = updateProfileSchema.safeParse({
        fullName: 'Trần Văn B',
        major: 'Kỹ thuật Máy tính',
        yearLabel: 'Năm 4',
        phone: '0987654321',
        skills: ['Pha chế', 'Tiếng Anh'],
        bio: 'Tìm việc gần trường',
        anchorPoint: {
          label: 'Phòng trọ Cầu Giấy',
          lat: 21.0368,
          lng: 105.7825,
        },
        scheduleSetupCompleted: true,
        email: 'hacker@evil.com',
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.fullName).toBe('Trần Văn B');
        expect(parsed.data.anchorPoint).toEqual({
          label: 'Phòng trọ Cầu Giấy',
          lat: 21.0368,
          lng: 105.7825,
        });
        expect('email' in parsed.data).toBe(false);
        expect('scheduleSetupCompleted' in parsed.data).toBe(false);
      }

      const cleared = updateProfileSchema.safeParse({ anchorPoint: null });
      expect(cleared.success).toBe(true);
      if (cleared.success) {
        expect(cleared.data.anchorPoint).toBeNull();
      }
    });
  });

  describe('geocodeQuerySchema', () => {
    it('accepts forward search (?q=...) and reverse lookup (?lat=&lng=), rejecting invalid combinations', () => {
      const search = geocodeQuerySchema.safeParse({ q: '  Đại học Kinh tế Quốc dân  ' });
      expect(search.success).toBe(true);
      if (search.success) {
        expect(search.data.q).toBe('Đại học Kinh tế Quốc dân');
      }

      const reverse = geocodeQuerySchema.safeParse({ lat: '21.0056', lng: '105.8431' });
      expect(reverse.success).toBe(true);
      if (reverse.success) {
        expect(reverse.data.lat).toBe(21.0056);
        expect(reverse.data.lng).toBe(105.8431);
      }

      expect(geocodeQuerySchema.safeParse({}).success).toBe(false);
      expect(geocodeQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
      expect(geocodeQuerySchema.safeParse({ lat: '21.0056' }).success).toBe(false);
      expect(geocodeQuerySchema.safeParse({ lng: '105.8431' }).success).toBe(false);
      expect(
        geocodeQuerySchema.safeParse({ q: 'Bách Khoa', lat: '21.0056', lng: '105.8431' }).success
      ).toBe(false);
    });
  });

  describe('busyScheduleSchema', () => {
    it('validates BusyBlockInput[] within 0..1440 with startMinute < endMinute', () => {
      expect(
        busyScheduleSchema.safeParse([
          { weekday: 'mon', startMinute: 0, endMinute: 60 },
          { weekday: 'fri', startMinute: 780, endMinute: 1440 },
        ]).success
      ).toBe(true);

      expect(
        busyScheduleSchema.safeParse([{ weekday: 'mon', startMinute: 600, endMinute: 600 }]).success
      ).toBe(false);
      expect(
        busyScheduleSchema.safeParse([{ weekday: 'mon', startMinute: 700, endMinute: 600 }]).success
      ).toBe(false);
      expect(
        busyScheduleSchema.safeParse([{ weekday: 'mon', startMinute: -1, endMinute: 60 }]).success
      ).toBe(false);
      expect(
        busyScheduleSchema.safeParse([{ weekday: 'mon', startMinute: 1400, endMinute: 1441 }])
          .success
      ).toBe(false);
    });
  });

  describe('community post schemas', () => {
    it('validates createReviewPostSchema with 5 criteria ratings and max 3 evidence images', () => {
      const validPayload = {
        companyId: VALID_UUID_1,
        title: 'Review ca tối Highlands Tạ Quang Bửu',
        content: 'Lương trả đúng hạn vào mùng 5 hàng tháng, quản lý dễ đổi ca khi thi.',
        criteriaRatings: {
          salaryTransparency: 5,
          environment: 4,
          scheduleFlexibility: 5,
          benefits: 4,
          jobQuality: 5,
        },
        evidenceImages: ['evidence/1.jpg', 'evidence/2.jpg', 'evidence/3.jpg'],
      };
      expect(createReviewPostSchema.safeParse(validPayload).success).toBe(true);

      expect(
        createReviewPostSchema.safeParse({
          ...validPayload,
          companyId: 'comp-highlands',
        }).success
      ).toBe(false);

      expect(
        createReviewPostSchema.safeParse({
          ...validPayload,
          title: 'Ngắn',
        }).success
      ).toBe(false);

      expect(
        createReviewPostSchema.safeParse({
          ...validPayload,
          content: 'Quá ngắn',
        }).success
      ).toBe(false);

      expect(
        createReviewPostSchema.safeParse({
          ...validPayload,
          criteriaRatings: { ...validPayload.criteriaRatings, benefits: 6 },
        }).success
      ).toBe(false);

      expect(
        createReviewPostSchema.safeParse({
          ...validPayload,
          evidenceImages: ['1.jpg', '2.jpg', '3.jpg', '4.jpg'],
        }).success
      ).toBe(false);
    });

    it('validates createQaOrWarningPostSchema for question and warning types', () => {
      expect(
        createQaOrWarningPostSchema.safeParse({
          type: 'question',
          title: 'Hỏi về ca làm cuối tuần quanh Bách Khoa',
          content:
            'Có bạn nào từng làm tại Circle K Tạ Quang Bửu cho mình xin review ca sáng không?',
        }).success
      ).toBe(true);

      expect(
        createQaOrWarningPostSchema.safeParse({
          type: 'warning',
          companyId: VALID_UUID_1,
          title: 'Cảnh báo thu phí đồng phục trước khi thử việc',
          content: 'Nơi này yêu cầu đóng 350k tiền đồng phục trước khi ký hợp đồng thử việc.',
          evidenceImages: ['evidence/receipt.png'],
        }).success
      ).toBe(true);

      expect(
        createQaOrWarningPostSchema.safeParse({
          type: 'review',
          title: 'Không hợp lệ cho QA schema',
          content: 'Review phải đi qua createReviewPostSchema chứ không phải QA schema.',
        }).success
      ).toBe(false);

      expect(
        createQaOrWarningPostSchema.safeParse({
          type: 'question',
          companyId: 'not-a-uuid',
          title: 'Hỏi về công ty với mã sai',
          content: 'Nội dung đủ dài nhưng companyId không phải định dạng UUID hợp lệ.',
        }).success
      ).toBe(false);
    });
  });

  describe('shareTrustedJobSchema', () => {
    const baseJob = {
      address: '1 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
      district: 'Hai Bà Trưng',
      lat: 21.0063,
      lng: 105.8461,
      title: 'Nhân viên pha chế ca tối',
      hourlyWageVnd: 28000,
      shiftPeriods: ['evening'] as const,
      description: 'Hỗ trợ pha chế cơ bản, được đào tạo có lương trong tuần đầu tiên.',
    };

    it('accepts either existing companyId uuid or newCompanyName >= 2 and allows server-resolved coordinates from zoneId', () => {
      expect(shareTrustedJobSchema.safeParse({ ...baseJob, companyId: VALID_UUID_1 }).success).toBe(
        true
      );
      expect(
        shareTrustedJobSchema.safeParse({ ...baseJob, newCompanyName: 'Quán Cà Phê Bách Khoa' })
          .success
      ).toBe(true);
      expect(
        shareTrustedJobSchema.safeParse({
          address: baseJob.address,
          zoneId: 'zone-bach-khoa-hn',
          newCompanyName: 'Quán Cà Phê Bách Khoa',
          title: baseJob.title,
          hourlyWageVnd: baseJob.hourlyWageVnd,
          shiftPeriods: baseJob.shiftPeriods,
          description: baseJob.description,
        }).success
      ).toBe(true);
    });

    it('rejects missing company reference, low wage, empty shifts, or short text', () => {
      const missingCompany = shareTrustedJobSchema.safeParse(baseJob);
      expect(missingCompany.success).toBe(false);
      if (!missingCompany.success) {
        expect(missingCompany.error.issues.map((issue) => issue.message)).toContain(
          'Cần chọn doanh nghiệp có sẵn hoặc nhập tên địa điểm mới'
        );
      }
      expect(
        shareTrustedJobSchema.safeParse({
          ...baseJob,
          companyId: VALID_UUID_1,
          hourlyWageVnd: 9000,
        }).success
      ).toBe(false);
      expect(
        shareTrustedJobSchema.safeParse({ ...baseJob, companyId: VALID_UUID_1, shiftPeriods: [] })
          .success
      ).toBe(false);
      expect(
        shareTrustedJobSchema.safeParse({ ...baseJob, companyId: VALID_UUID_1, title: 'AB' })
          .success
      ).toBe(false);
      expect(
        shareTrustedJobSchema.safeParse({
          ...baseJob,
          companyId: VALID_UUID_1,
          description: 'Quá ngắn',
        }).success
      ).toBe(false);
    });
  });

  describe('comment, application, scam report, and chat schemas', () => {
    it('validates addCommentSchema', () => {
      expect(addCommentSchema.safeParse({ content: 'Cảm ơn review rất chi tiết!' }).success).toBe(
        true
      );
      expect(addCommentSchema.safeParse({ content: ' ' }).success).toBe(false);
    });

    it('validates submitApplicationSchema', () => {
      const validApp = {
        jobId: VALID_UUID_1,
        selectedShiftIds: [VALID_UUID_2],
        applicantName: 'Nguyễn Minh Anh',
        university: 'Đại học Bách khoa Hà Nội',
        phone: '0912345678',
        email: 'minhanh@sis.hust.edu.vn',
        introNote: 'Em có thể làm tối T2-T4-T6.',
        attachmentPath: 'cv/minhanh.pdf',
        attachmentName: 'minhanh.pdf',
        confirmedTerms: true as const,
      };
      expect(submitApplicationSchema.safeParse(validApp).success).toBe(true);
      expect(submitApplicationSchema.safeParse({ ...validApp, university: '' }).success).toBe(
        false
      );
      expect(submitApplicationSchema.safeParse({ ...validApp, selectedShiftIds: [] }).success).toBe(
        false
      );
      expect(
        submitApplicationSchema.safeParse({ ...validApp, selectedShiftIds: ['shift-1'] }).success
      ).toBe(false);
      const unconfirmedTerms = submitApplicationSchema.safeParse({
        ...validApp,
        confirmedTerms: false,
      });
      expect(unconfirmedTerms.success).toBe(false);
      if (!unconfirmedTerms.success) {
        expect(unconfirmedTerms.error.issues[0]?.message).toBe(
          'Bạn cần xác nhận đã đọc điều khoản công việc'
        );
      }
    });

    it('validates submitScamReportSchema', () => {
      expect(
        submitScamReportSchema.safeParse({
          companyId: VALID_UUID_1,
          jobId: VALID_UUID_2,
          reasons: ['Thu phí đặt cọc'],
          details: 'Yêu cầu đóng 500k tiền cọc trước khi nhận lịch làm việc.',
        }).success
      ).toBe(true);
      expect(
        submitScamReportSchema.safeParse({
          companyId: 'comp-1',
          jobId: VALID_UUID_2,
          reasons: [],
          details: 'Ngắn',
        }).success
      ).toBe(false);
    });

    it('validates openThreadSchema and sendMessageSchema', () => {
      expect(
        openThreadSchema.safeParse({
          peerId: VALID_UUID_1,
          contextPostId: VALID_UUID_2,
          contextCompanyId: VALID_UUID_3,
        }).success
      ).toBe(true);
      expect(openThreadSchema.safeParse({ peerId: 'student-1' }).success).toBe(false);

      expect(
        sendMessageSchema.safeParse({ text: 'Chào bạn, cho mình hỏi ca tối nhé' }).success
      ).toBe(true);
      expect(sendMessageSchema.safeParse({ text: '', includeProfileCard: true }).success).toBe(
        true
      );
      expect(sendMessageSchema.safeParse({ text: '   ', includeProfileCard: false }).success).toBe(
        false
      );
    });
  });

  describe('jobsFilterQuerySchema', () => {
    it('coerces URL query string parameters cleanly', () => {
      const parsed = jobsFilterQuerySchema.safeParse({
        q: 'barista',
        radiusKm: '3.5',
        minWage: '25000',
        minTrust: '4.0',
        periods: 'evening,weekend',
        onlyMatch: 'true',
        status: 'urgent',
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.radiusKm).toBe(3.5);
        expect(parsed.data.minWage).toBe(25000);
        expect(parsed.data.minTrust).toBe(4);
        expect(parsed.data.periods).toEqual(['evening', 'weekend']);
        expect(parsed.data.onlyMatch).toBe(true);
        expect(parsed.data.status).toBe('urgent');
      }
    });

    it('accepts paired lat/lng coordinates and rejects partial or out-of-range coordinates', () => {
      const valid = jobsFilterQuerySchema.safeParse({
        lat: '21.0368',
        lng: '105.7825',
        radiusKm: '5',
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.lat).toBe(21.0368);
        expect(valid.data.lng).toBe(105.7825);
      }

      const partialLat = jobsFilterQuerySchema.safeParse({ lat: '21.0368' });
      expect(partialLat.success).toBe(false);
      if (!partialLat.success) {
        expect(partialLat.error.issues[0]?.message).toBe('Cần cung cấp đồng thời cả lat và lng');
      }
      expect(jobsFilterQuerySchema.safeParse({ lng: '105.7825' }).success).toBe(false);
      expect(jobsFilterQuerySchema.safeParse({ lat: 'Infinity', lng: '105.7825' }).success).toBe(
        false
      );
      expect(jobsFilterQuerySchema.safeParse({ lat: '91', lng: '105.7825' }).success).toBe(false);
      expect(jobsFilterQuerySchema.safeParse({ lat: '21.0368', lng: '181' }).success).toBe(false);
      expect(jobsFilterQuerySchema.safeParse({ lat: 'abc', lng: '105.7825' }).success).toBe(false);
      expect(jobsFilterQuerySchema.safeParse({ lat: '   ', lng: '105.7825' }).success).toBe(false);
      expect(jobsFilterQuerySchema.safeParse({ lat: '21.0368', lng: '  ' }).success).toBe(false);
    });
  });

  describe('signUploadRequestSchema', () => {
    it('enforces MIME and size limits per bucket', () => {
      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'evidence-images',
          fileName: 'receipt.webp',
          contentType: 'image/webp',
          sizeBytes: MAX_IMAGE_BYTES,
        }).success
      ).toBe(true);

      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'evidence-images',
          fileName: 'too-big.png',
          contentType: 'image/png',
          sizeBytes: MAX_IMAGE_BYTES + 1,
        }).success
      ).toBe(false);

      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'evidence-images',
          fileName: 'cv.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        }).success
      ).toBe(false);

      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'application-cvs',
          fileName: 'resume.pdf',
          contentType: 'application/pdf',
          sizeBytes: MAX_CV_BYTES,
        }).success
      ).toBe(true);

      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'application-cvs',
          fileName: 'resume.pdf',
          contentType: 'application/pdf',
          sizeBytes: MAX_CV_BYTES + 1,
        }).success
      ).toBe(false);

      expect(
        signUploadRequestSchema.safeParse({
          bucket: 'application-cvs',
          fileName: 'bad.html',
          contentType: 'text/html',
          sizeBytes: 1024,
        }).success
      ).toBe(false);
    });
  });
});
