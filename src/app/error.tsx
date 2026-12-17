'use client';

import Link from 'next/link';
import {
  Button,
  Center,
  Container,
  Group,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconAlertTriangle, IconHome, IconRefresh } from '@tabler/icons-react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

const DB_TIMEOUT_OR_QUERY_RE =
  /failed query|statement timeout|postgres|econnrefused|etimedout|connection terminated|57014/i;

function resolveFriendlyErrorMessage(error: Error & { digest?: string }): string {
  const raw = error?.message ?? '';
  if (DB_TIMEOUT_OR_QUERY_RE.test(raw)) {
    return 'Hệ thống đang bận hoặc kết nối cơ sở dữ liệu bị gián đoạn. Vui lòng thử lại sau giây lát.';
  }
  return 'Hệ thống gặp lỗi khi tải trang. Vui lòng thử lại sau giây lát.';
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const friendlyMessage = resolveFriendlyErrorMessage(error);

  return (
    <Container size="sm" py="xl">
      <Center mih="60vh">
        <Paper withBorder radius="lg" p="xl" shadow="xs" w="100%">
          <Stack align="center" gap="md">
            <ThemeIcon size="xl" radius="xl" variant="light" color="danger">
              <IconAlertTriangle size={24} />
            </ThemeIcon>
            <Title order={2} ta="center">
              Đã xảy ra sự cố không mong muốn
            </Title>
            <Text c="dimmed" ta="center" size="sm">
              {friendlyMessage}
            </Text>
            <Group justify="center" mt="xs">
              <Button color="brand" leftSection={<IconRefresh size={16} />} onClick={reset}>
                Thử lại
              </Button>
              <Button
                component={Link}
                href="/"
                variant="default"
                leftSection={<IconHome size={16} />}
              >
                Về trang chủ
              </Button>
            </Group>
          </Stack>
        </Paper>
      </Center>
    </Container>
  );
}
