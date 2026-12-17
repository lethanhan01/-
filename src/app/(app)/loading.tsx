import { Container, Grid, Skeleton, Stack } from '@mantine/core';

export default function AppGroupLoading() {
  return (
    <Container size="xl" py="md">
      <Stack gap="md">
        <Skeleton h={44} radius="md" />
        <Grid gap="md">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Skeleton h={480} radius="md" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Stack gap="sm">
              <Skeleton h={150} radius="md" />
              <Skeleton h={110} radius="md" />
              <Skeleton h={110} radius="md" />
            </Stack>
          </Grid.Col>
        </Grid>
      </Stack>
    </Container>
  );
}
