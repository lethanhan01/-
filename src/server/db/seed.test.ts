import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { computePostOverallRating } from '@/domain/jobLogic';
import * as schema from './schema';
import * as seedModule from './seed';
import { buildSeedRecords, deterministicUuid } from './seedDataFixtures';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const EXPECTED_TABLES: ReadonlyArray<{ exportName: keyof typeof schema; tableName: string }> = [
  { exportName: 'anchorZones', tableName: 'anchor_zones' },
  { exportName: 'profiles', tableName: 'profiles' },
  { exportName: 'studentBusyBlocks', tableName: 'student_busy_blocks' },
  { exportName: 'companies', tableName: 'companies' },
  { exportName: 'companyPhotos', tableName: 'company_photos' },
  { exportName: 'jobListings', tableName: 'job_listings' },
  { exportName: 'jobShifts', tableName: 'job_shifts' },
  { exportName: 'jobEditHistory', tableName: 'job_edit_history' },
  { exportName: 'communityPosts', tableName: 'community_posts' },
  { exportName: 'postHelpfulVotes', tableName: 'post_helpful_votes' },
  { exportName: 'postComments', tableName: 'post_comments' },
  { exportName: 'chatThreads', tableName: 'chat_threads' },
  { exportName: 'chatThreadReads', tableName: 'chat_thread_reads' },
  { exportName: 'chatMessages', tableName: 'chat_messages' },
  { exportName: 'applications', tableName: 'applications' },
  { exportName: 'scamReports', tableName: 'scam_reports' },
];

describe('PostgreSQL Drizzle schema (16 tables)', () => {
  it('exports all 16 expected tables with exact snake_case table names', () => {
    expect(EXPECTED_TABLES).toHaveLength(16);

    for (const { exportName, tableName } of EXPECTED_TABLES) {
      const table = schema[exportName];
      expect(table, `Missing table export "${String(exportName)}"`).toBeDefined();
      expect(getTableName(table as Parameters<typeof getTableName>[0])).toBe(tableName);
    }
  });

  it('exports all 5 required PostgreSQL enums', () => {
    expect(schema.weekdayEnum.enumValues).toEqual([
      'mon',
      'tue',
      'wed',
      'thu',
      'fri',
      'sat',
      'sun',
    ]);
    expect(schema.jobStatusEnum.enumValues).toEqual(['new', 'urgent']);
    expect(schema.shiftPeriodEnum.enumValues).toEqual([
      'morning',
      'afternoon',
      'evening',
      'weekend',
    ]);
    expect(schema.postTypeEnum.enumValues).toEqual(['review', 'question', 'warning']);
    expect(schema.applicationStatusEnum.enumValues).toEqual(['submitted', 'reviewing']);
  });

  it('enforces weekday[] enum array, CHECK constraints, unique application index, and FK indexes in schema.ts', () => {
    const shiftCfg = getTableConfig(schema.jobShifts);
    const daysCol = shiftCfg.columns.find((c) => c.name === 'days');
    expect(daysCol?.getSQLType()).toBe('weekday[]');
    expect(shiftCfg.checks.map((c) => c.name)).toContain('job_shifts_hour_range_check');
    expect(shiftCfg.indexes.map((i) => i.config.name)).toContain('job_shifts_job_id_idx');

    const postCfg = getTableConfig(schema.communityPosts);
    expect(postCfg.checks.map((c) => c.name)).toContain('community_posts_rating_range_check');

    const appCfg = getTableConfig(schema.applications);
    expect(appCfg.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        'applications_job_applicant_uidx',
        'applications_applicant_submitted_idx',
      ])
    );
    const uniqueAppIdx = appCfg.indexes.find(
      (i) => i.config.name === 'applications_job_applicant_uidx'
    );
    expect(uniqueAppIdx?.config.unique).toBe(true);

    expect(getTableConfig(schema.companyPhotos).indexes.map((i) => i.config.name)).toContain(
      'company_photos_company_id_idx'
    );
    expect(getTableConfig(schema.jobEditHistory).indexes.map((i) => i.config.name)).toContain(
      'job_edit_history_job_id_idx'
    );
    expect(getTableConfig(schema.postComments).indexes.map((i) => i.config.name)).toContain(
      'post_comments_post_id_idx'
    );
    expect(getTableConfig(schema.scamReports).indexes.map((i) => i.config.name)).toContain(
      'scam_reports_company_id_idx'
    );
  });

  it('casts job_shifts.days with an explicit USING weekday[] clause in migration 0002', () => {
    const migrationPath = path.resolve(
      process.cwd(),
      'drizzle',
      '0002_harden_schema_constraints_and_indexes.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sqlText = fs.readFileSync(migrationPath, 'utf8');
    expect(sqlText).toMatch(
      /ALTER\s+TABLE\s+"job_shifts"\s+ALTER\s+COLUMN\s+"days"\s+SET\s+DATA\s+TYPE\s+"?public"?\."?weekday"?\[\]\s+USING\s+"days"::"?public"?\."?weekday"?\[\]/i
    );
    expect(sqlText).toContain('applications_job_applicant_uidx');
    expect(sqlText).toContain('job_shifts_hour_range_check');
    expect(sqlText).toContain('community_posts_rating_range_check');
  });

  it('defines configurable anchor columns and migration 0004 cleanly', () => {
    const profileCfg = getTableConfig(schema.profiles);
    expect(profileCfg.columns.map((c) => c.name)).toEqual(
      expect.arrayContaining(['anchor_label', 'anchor_lat', 'anchor_lng'])
    );
    expect(profileCfg.columns.map((c) => c.name)).not.toContain('anchor_zone_id');
    expect(profileCfg.checks.map((c) => c.name)).toContain(
      'profiles_anchor_point_consistency_check'
    );

    const migration0004Path = path.resolve(
      process.cwd(),
      'drizzle',
      '0004_configurable_anchor_point.sql'
    );
    expect(fs.existsSync(migration0004Path)).toBe(true);
    const migration0004Sql = fs.readFileSync(migration0004Path, 'utf8');
    expect(migration0004Sql).toContain('anchor_label');
    expect(migration0004Sql).toContain('anchor_lat');
    expect(migration0004Sql).toContain('anchor_lng');
    expect(migration0004Sql).toContain('DROP COLUMN "anchor_zone_id"');
    expect(migration0004Sql).toContain('profiles_anchor_point_consistency_check');
  });

  it('defines query optimization indexes in schema and migration 0005 cleanly', () => {
    const companiesIdx = getTableConfig(schema.companies).indexes.map((i) => i.config.name);
    const jobsIdx = getTableConfig(schema.jobListings).indexes.map((i) => i.config.name);
    const postsIdx = getTableConfig(schema.communityPosts).indexes.map((i) => i.config.name);
    const votesIdx = getTableConfig(schema.postHelpfulVotes).indexes.map((i) => i.config.name);

    expect(companiesIdx).toContain('companies_lat_lng_idx');
    expect(jobsIdx).toEqual(
      expect.arrayContaining([
        'job_listings_expires_updated_idx',
        'job_listings_company_expires_updated_idx',
      ])
    );
    expect(postsIdx).toContain('community_posts_created_at_idx');
    expect(votesIdx).toContain('post_helpful_votes_user_post_idx');

    const migration0005Path = path.resolve(
      process.cwd(),
      'drizzle',
      '0005_optimize_query_indexes.sql'
    );
    expect(fs.existsSync(migration0005Path)).toBe(true);
    const migration0005Sql = fs.readFileSync(migration0005Path, 'utf8');
    expect(migration0005Sql).toContain('companies_lat_lng_idx');
    expect(migration0005Sql).toContain('job_listings_expires_updated_idx');
    expect(migration0005Sql).toContain('job_listings_company_expires_updated_idx');
    expect(migration0005Sql).toContain('community_posts_created_at_idx');
    expect(migration0005Sql).toContain('post_helpful_votes_user_post_idx');
  });
});

describe('buildSeedRecords (deterministic fixtures & FK integrity)', () => {
  const FIXED_NOW_MS = Date.UTC(2026, 3, 15, 10, 0, 0);

  it('produces identical deterministic records with valid unique v4 UUIDs across calls', () => {
    const first = buildSeedRecords(FIXED_NOW_MS);
    const second = buildSeedRecords(FIXED_NOW_MS);

    expect(first).toEqual(second);

    const checkUniqueUuids = (label: string, ids: string[]) => {
      expect(ids.length, `${label} should not be empty`).toBeGreaterThan(0);
      const unique = new Set(ids);
      expect(unique.size, `${label} contains duplicate IDs`).toBe(ids.length);
      for (const id of ids) {
        expect(id, `${label} has invalid v4 UUID: ${id}`).toMatch(UUID_V4_RE);
      }
    };

    checkUniqueUuids(
      'profiles',
      first.profiles.map((p) => p.id)
    );
    checkUniqueUuids(
      'studentBusyBlocks',
      first.studentBusyBlocks.map((b) => b.id)
    );
    checkUniqueUuids(
      'companies',
      first.companies.map((c) => c.id)
    );
    checkUniqueUuids(
      'companyPhotos',
      first.companyPhotos.map((p) => p.id)
    );
    checkUniqueUuids(
      'jobListings',
      first.jobListings.map((j) => j.id)
    );
    checkUniqueUuids(
      'jobShifts',
      first.jobShifts.map((s) => s.id)
    );
    checkUniqueUuids(
      'jobEditHistory',
      first.jobEditHistory.map((e) => e.id)
    );
    checkUniqueUuids(
      'communityPosts',
      first.communityPosts.map((p) => p.id)
    );
    checkUniqueUuids(
      'postComments',
      first.postComments.map((c) => c.id)
    );
    checkUniqueUuids(
      'chatThreads',
      first.chatThreads.map((t) => t.id)
    );
    checkUniqueUuids(
      'chatMessages',
      first.chatMessages.map((m) => m.id)
    );
    checkUniqueUuids(
      'applications',
      first.applications.map((a) => a.id)
    );
  });

  it('maintains strict foreign key integrity and CHECK constraints across all entities', () => {
    const seed = buildSeedRecords(FIXED_NOW_MS);

    const profileIds = new Set(seed.profiles.map((p) => p.id));
    const companyIds = new Set(seed.companies.map((c) => c.id));
    const jobIds = new Set(seed.jobListings.map((j) => j.id));
    const shiftById = new Map(seed.jobShifts.map((s) => [s.id, s]));
    const postIds = new Set(seed.communityPosts.map((p) => p.id));
    const threadById = new Map(seed.chatThreads.map((t) => [t.id, t]));

    for (const profile of seed.profiles) {
      const hasAnyAnchor =
        profile.anchorLabel !== null || profile.anchorLat !== null || profile.anchorLng !== null;
      if (hasAnyAnchor) {
        expect(typeof profile.anchorLabel).toBe('string');
        expect(profile.anchorLabel!.trim().length).toBeGreaterThan(0);
        expect(profile.anchorLat).toBeGreaterThanOrEqual(-90);
        expect(profile.anchorLat).toBeLessThanOrEqual(90);
        expect(profile.anchorLng).toBeGreaterThanOrEqual(-180);
        expect(profile.anchorLng).toBeLessThanOrEqual(180);
      }
    }

    for (const block of seed.studentBusyBlocks) {
      expect(profileIds.has(block.profileId)).toBe(true);
      expect(block.startMinute).toBeGreaterThanOrEqual(0);
      expect(block.endMinute).toBeLessThanOrEqual(1440);
      expect(block.startMinute).toBeLessThan(block.endMinute);
    }

    for (const photo of seed.companyPhotos) {
      expect(companyIds.has(photo.companyId)).toBe(true);
    }

    for (const job of seed.jobListings) {
      expect(companyIds.has(job.companyId)).toBe(true);
      if (job.createdBy !== null && job.createdBy !== undefined) {
        expect(profileIds.has(job.createdBy)).toBe(true);
      }
    }

    const validWeekdays = new Set<string>(schema.weekdayEnum.enumValues);
    for (const shift of seed.jobShifts) {
      expect(jobIds.has(shift.jobId)).toBe(true);
      expect(shift.startHour).toBeGreaterThanOrEqual(0);
      expect(shift.endHour).toBeLessThanOrEqual(24);
      expect(shift.startHour).toBeLessThan(shift.endHour);
      expect(shift.days.length).toBeGreaterThan(0);
      for (const day of shift.days) {
        expect(validWeekdays.has(day)).toBe(true);
      }
    }

    for (const entry of seed.jobEditHistory) {
      expect(jobIds.has(entry.jobId)).toBe(true);
    }

    const postById = new Map(seed.communityPosts.map((p) => [p.id, p]));
    const demoAccountIds = new Set(seed.demoAuthAccounts.map((a) => a.id));

    for (const post of seed.communityPosts) {
      expect(profileIds.has(post.authorId)).toBe(true);
      if (post.companyId !== null && post.companyId !== undefined) {
        expect(companyIds.has(post.companyId)).toBe(true);
      }
      const ratingValues = [
        post.ratingSalaryTransparency,
        post.ratingEnvironment,
        post.ratingScheduleFlexibility,
        post.ratingBenefits,
        post.ratingJobQuality,
      ];
      for (const rating of ratingValues) {
        if (rating !== null) {
          expect(Number.isInteger(rating)).toBe(true);
          expect(rating).toBeGreaterThanOrEqual(1);
          expect(rating).toBeLessThanOrEqual(5);
        }
      }
      if (post.type === 'review') {
        expect(ratingValues.every((v) => v !== null)).toBe(true);
      }
    }

    const seenVotes = new Set<string>();
    const votesByPostId = new Map<string, number>();
    for (const vote of seed.postHelpfulVotes) {
      const post = postById.get(vote.postId);
      expect(post).toBeDefined();
      expect(profileIds.has(vote.userId)).toBe(true);
      expect(demoAccountIds.has(vote.userId)).toBe(false);
      expect(vote.userId).not.toBe(post?.authorId);
      const pairKey = `${vote.postId}:${vote.userId}`;
      expect(seenVotes.has(pairKey)).toBe(false);
      seenVotes.add(pairKey);
      votesByPostId.set(vote.postId, (votesByPostId.get(vote.postId) ?? 0) + 1);
    }
    expect(seed.postHelpfulVotes.length).toBeGreaterThan(0);
    for (const post of seed.communityPosts) {
      const count = votesByPostId.get(post.id) ?? 0;
      expect(post.helpfulCount).toBe(count);
      expect(post.helpfulCount).toBeGreaterThanOrEqual(2);
      expect(post.helpfulCount).toBeLessThanOrEqual(8);
    }

    for (const comment of seed.postComments) {
      expect(postIds.has(comment.postId)).toBe(true);
      expect(profileIds.has(comment.authorId)).toBe(true);
    }

    for (const thread of seed.chatThreads) {
      expect(profileIds.has(thread.participantAId)).toBe(true);
      expect(profileIds.has(thread.participantBId)).toBe(true);
      expect(
        thread.participantAId < thread.participantBId,
        `Thread ${thread.id} violates participantAId < participantBId`
      ).toBe(true);
      if (thread.contextPostId !== null && thread.contextPostId !== undefined) {
        expect(postIds.has(thread.contextPostId)).toBe(true);
      }
      if (thread.contextCompanyId !== null && thread.contextCompanyId !== undefined) {
        expect(companyIds.has(thread.contextCompanyId)).toBe(true);
      }
    }

    for (const read of seed.chatThreadReads) {
      expect(threadById.has(read.threadId)).toBe(true);
      expect(profileIds.has(read.userId)).toBe(true);
    }

    for (const message of seed.chatMessages) {
      const thread = threadById.get(message.threadId);
      expect(thread).toBeDefined();
      expect(profileIds.has(message.senderId)).toBe(true);
      expect([thread?.participantAId, thread?.participantBId]).toContain(message.senderId);
    }

    for (const app of seed.applications) {
      expect(jobIds.has(app.jobId)).toBe(true);
      expect(companyIds.has(app.companyId)).toBe(true);
      expect(profileIds.has(app.applicantId)).toBe(true);
      expect(app.selectedShiftIds.length).toBeGreaterThan(0);
      for (const shiftId of app.selectedShiftIds) {
        const shift = shiftById.get(shiftId);
        expect(shift).toBeDefined();
        expect(shift?.jobId).toBe(app.jobId);
      }
    }
  });

  it('faithfully ports demo student accounts, all companies, jobs (duplicates + expired), posts, and threads', () => {
    const seed = buildSeedRecords(FIXED_NOW_MS);

    const demoEmails = seed.demoAuthAccounts.map((a) => a.email);
    expect(demoEmails).toContain('minhanh@hcmut.edu.vn');
    expect(demoEmails).toContain('hoangnam@ueh.edu.vn');
    for (const demo of seed.demoAuthAccounts) {
      expect(demo.password).toBe('123456');
      expect(seed.profiles.some((p) => p.id === demo.id && p.email === demo.email)).toBe(true);
    }

    expect(seed.anchorZones).toHaveLength(4);
    expect(seed.companies).toHaveLength(17);
    expect(seed.companyPhotos).toHaveLength(7);
    expect(seed.companies.filter((c) => c.videoPreview !== null)).toHaveLength(2);

    expect(seed.jobListings).toHaveLength(20);
    const dedupeCounts = new Map<string, number>();
    for (const job of seed.jobListings) {
      dedupeCounts.set(job.dedupeKey, (dedupeCounts.get(job.dedupeKey) ?? 0) + 1);
    }
    expect(dedupeCounts.get('highlands-nvh-barista')).toBe(2);
    expect(dedupeCounts.get('circlek-vvn-cashier')).toBe(2);
    expect(seed.jobListings.some((j) => j.expiresAt.getTime() < FIXED_NOW_MS)).toBe(true);

    expect(seed.communityPosts).toHaveLength(21);
    expect(seed.communityPosts.filter((p) => p.type === 'review')).toHaveLength(19);
    expect(seed.communityPosts.filter((p) => p.type === 'question')).toHaveLength(1);
    expect(seed.communityPosts.filter((p) => p.type === 'warning')).toHaveLength(1);
    const postTypes = new Set(seed.communityPosts.map((p) => p.type));
    expect(postTypes).toEqual(new Set(['review', 'question', 'warning']));
    expect(seed.postComments).toHaveLength(4);

    for (const company of seed.companies) {
      const reviewPosts = seed.communityPosts.filter(
        (p) => p.type === 'review' && p.companyId === company.id
      );
      expect(
        reviewPosts.length,
        `Company ${company.name} missing review post`
      ).toBeGreaterThanOrEqual(1);
      expect(company.reviewCount).toBe(reviewPosts.length);
      const avg = Number(
        (
          reviewPosts.reduce(
            (sum, p) =>
              sum +
              computePostOverallRating({
                salaryTransparency: p.ratingSalaryTransparency!,
                environment: p.ratingEnvironment!,
                scheduleFlexibility: p.ratingScheduleFlexibility!,
                benefits: p.ratingBenefits!,
                jobQuality: p.ratingJobQuality!,
              }),
            0
          ) / reviewPosts.length
        ).toFixed(1)
      );
      expect(company.trustScore).toBe(avg);
    }

    const anhDuong = seed.companies.find(
      (c) => c.id === deterministicUuid('company', 'comp-anhduong')
    );
    expect(anhDuong).toBeDefined();
    expect(anhDuong!.trustScore).toBeLessThan(3.5);

    expect(seed.chatThreads).toHaveLength(2);
    expect(seed.chatMessages).toHaveLength(5);
    expect(seed.applications).toHaveLength(1);
  });
});

describe('Seed CLI boundary & live counter reconciliation (src/server/db/seed.ts)', () => {
  it('keeps seed.ts free of server-only and DAL imports and preserves user-reported warning_flag', () => {
    const seedSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'server', 'db', 'seed.ts'),
      'utf8'
    );
    expect(seedSource).not.toMatch(/['"]server-only['"]/);
    expect(seedSource).not.toMatch(/['"]@\/server\/dal\//);
    expect(seedSource).toMatch(/COALESCE\(excluded\.warning_flag/i);
  });

  it('reconcileSeededCounters updates helpful_count, review_count, and trust_score from live DB rows', async () => {
    const reconcile = (
      seedModule as unknown as {
        reconcileSeededCounters?: (
          tx: unknown,
          seededPostIds: string[],
          seededCompanyIds: string[]
        ) => Promise<void>;
      }
    ).reconcileSeededCounters;
    expect(typeof reconcile).toBe('function');

    const postId1 = deterministicUuid('post', 'post-1');
    const companyId1 = deterministicUuid('company', 'comp-highlands');
    const companyId2 = deterministicUuid('company', 'comp-circlek');

    const updateCalls: { table: unknown; values: Record<string, unknown> }[] = [];
    const fakeTx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn().mockResolvedValue([
            {
              companyId: companyId1,
              ratingSalaryTransparency: 5,
              ratingEnvironment: 5,
              ratingScheduleFlexibility: 5,
              ratingBenefits: 5,
              ratingJobQuality: 5,
            },
            {
              companyId: companyId1,
              ratingSalaryTransparency: 4,
              ratingEnvironment: 4,
              ratingScheduleFlexibility: 4,
              ratingBenefits: 4,
              ratingJobQuality: 4,
            },
            {
              companyId: companyId2,
              ratingSalaryTransparency: 4,
              ratingEnvironment: 5,
              ratingScheduleFlexibility: 4,
              ratingBenefits: 4,
              ratingJobQuality: 5,
            },
          ]),
        })),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((values: Record<string, unknown>) => {
          updateCalls.push({ table, values });
          return { where: vi.fn().mockResolvedValue(undefined) };
        }),
      })),
    };

    await reconcile!(fakeTx, [postId1], [companyId1, companyId2]);

    expect(
      updateCalls.some((c) => c.table === schema.communityPosts && 'helpfulCount' in c.values)
    ).toBe(true);
    expect(
      updateCalls.some(
        (c) =>
          c.table === schema.companies && c.values.reviewCount === 2 && c.values.trustScore === 4.5
      )
    ).toBe(true);
    expect(
      updateCalls.some(
        (c) =>
          c.table === schema.companies && c.values.reviewCount === 1 && c.values.trustScore === 4.4
      )
    ).toBe(true);
  });
});

describe('RLS migration SQL (drizzle/0001_enable_rls.sql)', () => {
  it('enables ROW LEVEL SECURITY on all 16 tables with zero public policies', () => {
    const rlsPath = path.resolve(process.cwd(), 'drizzle', '0001_enable_rls.sql');
    expect(fs.existsSync(rlsPath), 'drizzle/0001_enable_rls.sql must exist').toBe(true);

    const sqlText = fs.readFileSync(rlsPath, 'utf8');
    for (const { tableName } of EXPECTED_TABLES) {
      const pattern = new RegExp(
        `ALTER\\s+TABLE\\s+public\\."?${tableName}"?\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`,
        'i'
      );
      expect(sqlText, `Missing ENABLE ROW LEVEL SECURITY for table "${tableName}"`).toMatch(
        pattern
      );
    }

    expect(sqlText).not.toMatch(/CREATE\s+POLICY/i);
  });
});

describe('Runtime DB client (src/server/db/index.ts)', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    vi.resetModules();
  });

  it('imports cleanly without connecting or throwing when DATABASE_URL is unset', async () => {
    delete process.env.DATABASE_URL;
    vi.resetModules();

    const dbModule = await import('./index');
    expect(typeof dbModule.getDb).toBe('function');
    expect(() => dbModule.getDb()).toThrow(/DATABASE_URL/);
  });
});
