import { Container, Grid, GridCol, Skeleton, Stack } from '@mantine/core';

export default function AppGroupLoading() {
  return (
    <Container size="xl" py="md">
      <Stack gap="md">
        <Skeleton h={44} radius="md" />
        <Grid gap="md">
          <GridCol span={{ base: 12, md: 7 }}>
            <Skeleton h={480} radius="md" />
          </GridCol>
          <GridCol span={{ base: 12, md: 5 }}>
            <Stack gap="sm">
              <Skeleton h={150} radius="md" />
              <Skeleton h={110} radius="md" />
              <Skeleton h={110} radius="md" />
            </Stack>
          </GridCol>
        </Grid>
      </Stack>
    </Container>
  );
}
