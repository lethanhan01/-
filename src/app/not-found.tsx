'use client';

import Link from 'next/link';
import {
  Badge,
  Button,
  Center,
  Container,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconCompassOff, IconHome } from '@tabler/icons-react';

export default function NotFound() {
  return (
    <Container size="sm" py="xl">
      <Center mih="60vh">
        <Paper withBorder radius="lg" p="xl" shadow="xs" w="100%">
          <Stack align="center" gap="md">
            <ThemeIcon size="xl" radius="xl" variant="light" color="warning">
              <IconCompassOff size={24} />
            </ThemeIcon>
            <Badge color="neutral" variant="light" size="lg">
              404
            </Badge>
            <Title order={2} ta="center">
              Không tìm thấy trang
            </Title>
            <Text c="dimmed" ta="center" size="sm">
              Đường dẫn bạn truy cập không tồn tại hoặc nội dung đã được di chuyển.
            </Text>
            <Button
              component={Link}
              href="/"
              color="brand"
              mt="xs"
              leftSection={<IconHome size={16} />}
            >
              Về trang chủ
            </Button>
          </Stack>
        </Paper>
      </Center>
    </Container>
  );
}
