import { Group, Skeleton, Stack } from '@mantine/core';

export default function CommunityLoading() {
  return (
    <Stack gap="md">
      <Group gap="sm" wrap="wrap">
        <Skeleton h={38} flex={1} miw={220} radius="md" />
        <Skeleton h={38} w={{ base: '100%', sm: 240 }} radius="md" />
        <Skeleton h={38} w={110} radius="md" />
      </Group>
      <Skeleton h={210} radius="md" />
      <Skeleton h={210} radius="md" />
      <Skeleton h={210} radius="md" />
    </Stack>
  );
}
