import 'server-only';

import type { StudentAnchorPoint, StudentProfile } from '@/domain/types';
import type { ProfileRow } from '@/server/db/schema';

export function mapAnchorPointFromRow(
  row: Pick<ProfileRow, 'anchorLabel' | 'anchorLat' | 'anchorLng'> | undefined
): StudentAnchorPoint | null {
  if (
    !row ||
    typeof row.anchorLabel !== 'string' ||
    row.anchorLabel.trim().length === 0 ||
    typeof row.anchorLat !== 'number' ||
    !Number.isFinite(row.anchorLat) ||
    typeof row.anchorLng !== 'number' ||
    !Number.isFinite(row.anchorLng)
  ) {
    return null;
  }

  return {
    label: row.anchorLabel.trim(),
    lat: row.anchorLat,
    lng: row.anchorLng,
  };
}

export function mapProfileRow(row: ProfileRow): StudentProfile {
  return {
    id: row.id,
    fullName: row.fullName,
    university: row.university,
    major: row.major,
    yearLabel: row.yearLabel,
    phone: row.phone,
    email: row.email,
    skills: row.skills ?? [],
    bio: row.bio,
    reputationPoints: row.reputationPoints,
    verifiedStudent: row.verifiedStudent,
    anchorPoint: mapAnchorPointFromRow(row),
    scheduleSetupCompleted: row.scheduleSetupCompleted,
  };
}
