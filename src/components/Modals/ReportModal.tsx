'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Box, Button, Checkbox, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { submitScamReportAction } from '@/server/actions/jobs';

export interface ReportModalProps {
  opened: boolean;
  onClose: () => void;
  companyId: string;
  jobId: string;
  companyName: string;
  onSubmitted?: () => void;
}

const REPORT_REASONS = [
  'Yêu cầu đóng tiền đặt cọc / phí giữ chỗ / đồng phục',
  'Yêu cầu giữ căn cước công dân hoặc giấy tờ tùy thân gốc',
  'Thông tin mức lương hoặc địa chỉ làm việc sai sự thật',
  'Dấu hiệu đa cấp hoặc lôi kéo chuyển sang công việc khác',
];

interface ReportFormValues {
  reasons: string[];
  details: string;
}

export function ReportModal({
  opened,
  onClose,
  companyId,
  jobId,
  companyName,
  onSubmitted,
}: Readonly<ReportModalProps>) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<ReportFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      reasons: [],
      details: '',
    },
    validate: {
      reasons: (val) => (val.length === 0 ? 'Vui lòng chọn ít nhất 1 dấu hiệu vi phạm' : null),
      details: (val) =>
        val.trim().length < 10
          ? 'Mô tả chi tiết tối thiểu 10 ký tự để ban quản trị xác minh'
          : null,
    },
  });

  const handleSubmit = async (values: ReportFormValues) => {
    setSubmitting(true);
    try {
      const result = await submitScamReportAction({
        companyId,
        jobId,
        reasons: values.reasons,
        details: values.details.trim(),
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể gửi báo cáo',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title: 'Đã gửi báo cáo vi phạm',
        message: 'Cảm ơn bạn đã góp phần bảo vệ cộng đồng sinh viên (+5đ uy tín).',
        color: 'success',
      });
      form.reset();
      router.refresh();
      onSubmitted?.();
      onClose();
    } catch {
      notifications.show({
        title: 'Không thể gửi báo cáo',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại sau.',
        color: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Báo cáo công việc này">
      <Box
        component="form"
        onSubmit={form.onSubmit((values) => {
          void handleSubmit(values);
        })}
        noValidate
      >
        <Stack gap="md">
          <Text size="xs" c="dimmed">
            Doanh nghiệp đang báo cáo: {companyName}
          </Text>

          <Checkbox.Group
            label="Chọn dấu hiệu vi phạm bạn gặp phải"
            withAsterisk
            key={form.key('reasons')}
            {...form.getInputProps('reasons')}
          >
            <Stack gap="xs" mt="xs">
              {REPORT_REASONS.map((reason) => (
                <Checkbox key={reason} value={reason} label={reason} />
              ))}
            </Stack>
          </Checkbox.Group>

          <Textarea
            withAsterisk
            label="Mô tả chi tiết tình huống hoặc bằng chứng"
            placeholder="Ví dụ: Khi tới phỏng vấn tại địa chỉ..., người tuyển dụng yêu cầu nộp 400.000đ..."
            minRows={3}
            key={form.key('details')}
            {...form.getInputProps('details')}
          />

          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" color="danger" loading={submitting}>
              Gửi báo cáo ngay
            </Button>
          </Group>
        </Stack>
      </Box>
    </Modal>
  );
}
