import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import * as schema from './schema';
import { buildSeedRecords } from './seedDataFixtures';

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

    const anchorZoneIds = new Set(seed.anchorZones.map((z) => z.id));
    const profileIds = new Set(seed.profiles.map((p) => p.id));
    const companyIds = new Set(seed.companies.map((c) => c.id));
    const jobIds = new Set(seed.jobListings.map((j) => j.id));
    const shiftById = new Map(seed.jobShifts.map((s) => [s.id, s]));
    const postIds = new Set(seed.communityPosts.map((p) => p.id));
    const threadById = new Map(seed.chatThreads.map((t) => [t.id, t]));

    for (const profile of seed.profiles) {
      expect(anchorZoneIds.has(profile.anchorZoneId)).toBe(true);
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

    for (const shift of seed.jobShifts) {
      expect(jobIds.has(shift.jobId)).toBe(true);
      expect(shift.startHour).toBeLessThan(shift.endHour);
    }

    for (const entry of seed.jobEditHistory) {
      expect(jobIds.has(entry.jobId)).toBe(true);
    }

    for (const post of seed.communityPosts) {
      expect(profileIds.has(post.authorId)).toBe(true);
      if (post.companyId !== null && post.companyId !== undefined) {
        expect(companyIds.has(post.companyId)).toBe(true);
      }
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

    expect(seed.communityPosts).toHaveLength(8);
    const postTypes = new Set(seed.communityPosts.map((p) => p.type));
    expect(postTypes).toEqual(new Set(['review', 'question', 'warning']));
    expect(seed.postComments).toHaveLength(4);

    expect(seed.chatThreads).toHaveLength(2);
    expect(seed.chatMessages).toHaveLength(5);
    expect(seed.applications).toHaveLength(1);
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
