import { Grid, GridCol, Skeleton, Stack } from '@mantine/core';

export default function MessagesLoading() {
  return (
    <Grid gap="md">
      <GridCol span={{ base: 12, md: 4 }}>
        <Stack gap="xs">
          <Skeleton h={40} radius="md" />
          <Skeleton h={76} radius="md" />
          <Skeleton h={76} radius="md" />
          <Skeleton h={76} radius="md" />
          <Skeleton h={76} radius="md" />
        </Stack>
      </GridCol>
      <GridCol span={{ base: 12, md: 8 }}>
        <Stack gap="sm">
          <Skeleton h={64} radius="md" />
          <Skeleton h={360} radius="md" />
          <Skeleton h={48} radius="md" />
        </Stack>
      </GridCol>
    </Grid>
  );
}
