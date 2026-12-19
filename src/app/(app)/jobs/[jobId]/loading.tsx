import { Grid, GridCol, Group, Skeleton, Stack } from '@mantine/core';

export default function JobDetailLoading() {
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Skeleton h={34} w={110} radius="md" />
        <Group gap="xs">
          <Skeleton h={24} w={96} radius="sm" />
          <Skeleton h={24} w={150} radius="sm" />
        </Group>
      </Group>
      <Grid gap="md">
        <GridCol span={{ base: 12, md: 8 }}>
          <Stack gap="md">
            <Skeleton h={280} radius="md" />
            <Skeleton h={200} radius="md" />
            <Skeleton h={220} radius="md" />
          </Stack>
        </GridCol>
        <GridCol span={{ base: 12, md: 4 }}>
          <Stack gap="md">
            <Skeleton h={260} radius="md" />
            <Skeleton h={220} radius="md" />
          </Stack>
        </GridCol>
      </Grid>
    </Stack>
  );
}
