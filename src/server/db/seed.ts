import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { computePostOverallRating } from '@/domain/jobLogic';
import { createCliDb, type CliDatabase } from './cliClient';
import {
  anchorZones,
  applications,
  chatMessages,
  chatThreadReads,
  chatThreads,
  communityPosts,
  companies,
  companyPhotos,
  jobEditHistory,
  jobListings,
  jobShifts,
  postComments,
  postHelpfulVotes,
  profiles,
  scamReports,
  studentBusyBlocks,
} from './schema';
import { buildSeedRecords, type DemoAuthAccountSeed } from './seedDataFixtures';

async function ensureDemoAuthUsers(accounts: DemoAuthAccountSeed[]): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.log(
      '[seed] Skipping Supabase Auth user creation (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set).'
    );
    return;
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  for (const account of accounts) {
    const { error } = await adminClient.auth.admin.createUser({
      id: account.id,
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: {
        fullName: account.fullName,
        university: account.university,
        major: account.major,
        yearLabel: account.yearLabel,
        phone: account.phone,
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('already') || msg.includes('exists') || msg.includes('duplicate')) {
        console.log(`[seed] Demo auth user already exists: ${account.email}`);
      } else {
        console.warn(`[seed] Warning creating demo auth user ${account.email}: ${error.message}`);
      }
    } else {
      console.log(`[seed] Created demo auth user: ${account.email}`);
    }
  }
}

export type SeedTransaction = Parameters<Parameters<CliDatabase['transaction']>[0]>[0];

export async function reconcileSeededCounters(
  tx: SeedTransaction,
  seededPostIds: string[],
  seededCompanyIds: string[]
): Promise<void> {
  if (seededPostIds.length > 0) {
    await tx
      .update(communityPosts)
      .set({
        helpfulCount: sql`(SELECT count(*)::int FROM ${postHelpfulVotes} WHERE ${postHelpfulVotes.postId} = ${communityPosts.id})`,
      })
      .where(inArray(communityPosts.id, seededPostIds));
  }

  if (seededCompanyIds.length > 0) {
    const reviewRows = await tx
      .select({
        companyId: communityPosts.companyId,
        ratingSalaryTransparency: communityPosts.ratingSalaryTransparency,
        ratingEnvironment: communityPosts.ratingEnvironment,
        ratingScheduleFlexibility: communityPosts.ratingScheduleFlexibility,
        ratingBenefits: communityPosts.ratingBenefits,
        ratingJobQuality: communityPosts.ratingJobQuality,
      })
      .from(communityPosts)
      .where(
        and(
          inArray(communityPosts.companyId, seededCompanyIds),
          eq(communityPosts.type, 'review'),
          isNotNull(communityPosts.ratingSalaryTransparency),
          isNotNull(communityPosts.ratingEnvironment),
          isNotNull(communityPosts.ratingScheduleFlexibility),
          isNotNull(communityPosts.ratingBenefits),
          isNotNull(communityPosts.ratingJobQuality)
        )
      );

    const scoresByCompanyId = new Map<string, number[]>();
    for (const row of reviewRows) {
      if (
        row.companyId === null ||
        row.ratingSalaryTransparency === null ||
        row.ratingEnvironment === null ||
        row.ratingScheduleFlexibility === null ||
        row.ratingBenefits === null ||
        row.ratingJobQuality === null
      ) {
        continue;
      }

      const overall = computePostOverallRating({
        salaryTransparency: row.ratingSalaryTransparency,
        environment: row.ratingEnvironment,
        scheduleFlexibility: row.ratingScheduleFlexibility,
        benefits: row.ratingBenefits,
        jobQuality: row.ratingJobQuality,
      });

      if (overall > 0) {
        const list = scoresByCompanyId.get(row.companyId) ?? [];
        list.push(overall);
        scoresByCompanyId.set(row.companyId, list);
      }
    }

    for (const companyId of seededCompanyIds) {
      const scores = scoresByCompanyId.get(companyId) ?? [];
      if (scores.length === 0) {
        await tx
          .update(companies)
          .set({
            reviewCount: 0,
          })
          .where(eq(companies.id, companyId));
      } else {
        const averageScore = Number(
          (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1)
        );
        await tx
          .update(companies)
          .set({
            reviewCount: scores.length,
            trustScore: averageScore,
          })
          .where(eq(companies.id, companyId));
      }
    }
  }
}

export async function seedDatabase(
  db: CliDatabase,
  options: { nowMs?: number; syncAuthUsers?: boolean } = {}
): Promise<void> {
  const records = buildSeedRecords(options.nowMs ?? Date.now());

  if (options.syncAuthUsers !== false) {
    await ensureDemoAuthUsers(records.demoAuthAccounts);
  }

  await db.transaction(async (tx) => {
    if (records.anchorZones.length > 0) {
      await tx
        .insert(anchorZones)
        .values(records.anchorZones)
        .onConflictDoUpdate({
          target: anchorZones.id,
          set: {
            label: sql`excluded.label`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
          },
        });
    }

    if (records.profiles.length > 0) {
      await tx
        .insert(profiles)
        .values(records.profiles)
        .onConflictDoUpdate({
          target: profiles.id,
          set: {
            fullName: sql`excluded.full_name`,
            university: sql`excluded.university`,
            major: sql`excluded.major`,
            yearLabel: sql`excluded.year_label`,
            phone: sql`excluded.phone`,
            email: sql`excluded.email`,
            skills: sql`excluded.skills`,
            bio: sql`excluded.bio`,
            reputationPoints: sql`excluded.reputation_points`,
            verifiedStudent: sql`excluded.verified_student`,
            scheduleSetupCompleted: sql`excluded.schedule_setup_completed`,
            anchorLabel: sql`excluded.anchor_label`,
            anchorLat: sql`excluded.anchor_lat`,
            anchorLng: sql`excluded.anchor_lng`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    if (records.studentBusyBlocks.length > 0) {
      await tx
        .insert(studentBusyBlocks)
        .values(records.studentBusyBlocks)
        .onConflictDoUpdate({
          target: studentBusyBlocks.id,
          set: {
            weekday: sql`excluded.weekday`,
            startMinute: sql`excluded.start_minute`,
            endMinute: sql`excluded.end_minute`,
          },
        });
    }

    if (records.companies.length > 0) {
      await tx
        .insert(companies)
        .values(records.companies)
        .onConflictDoUpdate({
          target: companies.id,
          set: {
            name: sql`excluded.name`,
            category: sql`excluded.category`,
            address: sql`excluded.address`,
            district: sql`excluded.district`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
            trustScore: sql`excluded.trust_score`,
            reviewCount: sql`excluded.review_count`,
            mapVerified: sql`excluded.map_verified`,
            businessLicenseCode: sql`excluded.business_license_code`,
            businessLicenseVerified: sql`excluded.business_license_verified`,
            warningFlag: sql`COALESCE(excluded.warning_flag, ${companies.warningFlag})`,
            videoPreview: sql`excluded.video_preview`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    if (records.companyPhotos.length > 0) {
      await tx
        .insert(companyPhotos)
        .values(records.companyPhotos)
        .onConflictDoUpdate({
          target: companyPhotos.id,
          set: {
            url: sql`excluded.url`,
            caption: sql`excluded.caption`,
            sortOrder: sql`excluded.sort_order`,
          },
        });
    }

    if (records.jobListings.length > 0) {
      await tx
        .insert(jobListings)
        .values(records.jobListings)
        .onConflictDoUpdate({
          target: jobListings.id,
          set: {
            dedupeKey: sql`excluded.dedupe_key`,
            companyId: sql`excluded.company_id`,
            title: sql`excluded.title`,
            hourlyWageVnd: sql`excluded.hourly_wage_vnd`,
            payCycle: sql`excluded.pay_cycle`,
            description: sql`excluded.description`,
            hasWrittenContract: sql`excluded.has_written_contract`,
            depositRequired: sql`excluded.deposit_required`,
            holdIdCard: sql`excluded.hold_id_card`,
            probationNote: sql`excluded.probation_note`,
            sourceName: sql`excluded.source_name`,
            status: sql`excluded.status`,
            postedAt: sql`excluded.posted_at`,
            updatedAt: sql`excluded.updated_at`,
            expiresAt: sql`excluded.expires_at`,
          },
        });
    }

    if (records.jobShifts.length > 0) {
      await tx
        .insert(jobShifts)
        .values(records.jobShifts)
        .onConflictDoUpdate({
          target: jobShifts.id,
          set: {
            label: sql`excluded.label`,
            days: sql`excluded.days`,
            startHour: sql`excluded.start_hour`,
            endHour: sql`excluded.end_hour`,
            period: sql`excluded.period`,
          },
        });
    }

    if (records.jobEditHistory.length > 0) {
      await tx
        .insert(jobEditHistory)
        .values(records.jobEditHistory)
        .onConflictDoNothing({ target: jobEditHistory.id });
    }

    if (records.communityPosts.length > 0) {
      await tx
        .insert(communityPosts)
        .values(records.communityPosts)
        .onConflictDoUpdate({
          target: communityPosts.id,
          set: {
            type: sql`excluded.type`,
            companyId: sql`excluded.company_id`,
            verifiedWorker: sql`excluded.verified_worker`,
            interviewedOnly: sql`excluded.interviewed_only`,
            title: sql`excluded.title`,
            content: sql`excluded.content`,
            ratingSalaryTransparency: sql`excluded.rating_salary_transparency`,
            ratingEnvironment: sql`excluded.rating_environment`,
            ratingScheduleFlexibility: sql`excluded.rating_schedule_flexibility`,
            ratingBenefits: sql`excluded.rating_benefits`,
            ratingJobQuality: sql`excluded.rating_job_quality`,
            evidenceImages: sql`excluded.evidence_images`,
            helpfulCount: sql`excluded.helpful_count`,
          },
        });
    }

    if (records.postHelpfulVotes.length > 0) {
      await tx
        .insert(postHelpfulVotes)
        .values(records.postHelpfulVotes)
        .onConflictDoNothing({ target: [postHelpfulVotes.postId, postHelpfulVotes.userId] });
    }

    if (records.postComments.length > 0) {
      await tx
        .insert(postComments)
        .values(records.postComments)
        .onConflictDoUpdate({
          target: postComments.id,
          set: {
            content: sql`excluded.content`,
          },
        });
    }

    if (records.chatThreads.length > 0) {
      await tx.insert(chatThreads).values(records.chatThreads).onConflictDoNothing();
    }

    if (records.chatThreadReads.length > 0) {
      await tx
        .insert(chatThreadReads)
        .values(records.chatThreadReads)
        .onConflictDoUpdate({
          target: [chatThreadReads.threadId, chatThreadReads.userId],
          set: {
            lastReadAt: sql`excluded.last_read_at`,
          },
        });
    }

    if (records.chatMessages.length > 0) {
      await tx
        .insert(chatMessages)
        .values(records.chatMessages)
        .onConflictDoNothing({ target: chatMessages.id });
    }

    if (records.applications.length > 0) {
      await tx
        .insert(applications)
        .values(records.applications)
        .onConflictDoNothing({ target: applications.id });
    }

    if (records.scamReports.length > 0) {
      await tx
        .insert(scamReports)
        .values(records.scamReports)
        .onConflictDoNothing({ target: scamReports.id });
    }

    await reconcileSeededCounters(
      tx,
      records.communityPosts.map((post) => post.id),
      records.companies.map((company) => company.id)
    );
  });
}

async function runCli(): Promise<void> {
  const connection = createCliDb();
  try {
    await seedDatabase(connection.db);
    console.log('[seed] Database seeding completed idempotently.');
  } finally {
    await connection.close();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((error: unknown) => {
    console.error('[seed] Failed to seed database:', error);
    process.exitCode = 1;
  });
}
