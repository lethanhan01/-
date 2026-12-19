import { Group, SimpleGrid, Skeleton, Stack } from '@mantine/core';

export default function ProfileLoading() {
  return (
    <Stack gap="md">
      <Skeleton h={96} radius="md" />
      <Group gap="sm">
        <Skeleton h={36} w={110} radius="md" />
        <Skeleton h={36} w={190} radius="md" />
        <Skeleton h={36} w={170} radius="md" />
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Skeleton h={380} radius="md" />
        <Stack gap="md">
          <Skeleton h={150} radius="md" />
          <Skeleton h={210} radius="md" />
        </Stack>
      </SimpleGrid>
    </Stack>
  );
}
