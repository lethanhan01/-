'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconFileUpload,
  IconSend,
} from '@tabler/icons-react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  FileInput,
  Group,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { formatVnd, type JobScheduleMatch } from '@/domain/jobLogic';
import type { ApplicationRecord, CanonicalJob, Company, StudentProfile } from '@/domain/types';
import { formatDateTimeVi } from '@/lib/format';
import { uploadFileViaSignedUrl } from '@/lib/uploads';
import { submitApplicationAction } from '@/server/actions/jobs';

export interface JobApplyViewProps {
  job: CanonicalJob;
  company: Company;
  scheduleMatch: JobScheduleMatch;
  profile: StudentProfile;
  existingApplication: ApplicationRecord | null;
}

interface ApplyFormValues {
  applicantName: string;
  university: string;
  phone: string;
  email: string;
  selectedShiftIds: string[];
  introNote: string;
  attachmentFile: File | null;
  confirmedTerms: boolean;
}

export function JobApplyView({
  job,
  company,
  scheduleMatch,
  profile,
  existingApplication,
}: Readonly<JobApplyViewProps>) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const preselectedShiftIds = useMemo(
    () => scheduleMatch.shiftDetails.filter((d) => d.fitsSchedule).map((d) => d.shift.id),
    [scheduleMatch]
  );

  const form = useForm<ApplyFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      applicantName: profile.fullName,
      university: profile.university,
      phone: profile.phone,
      email: profile.email,
      selectedShiftIds: preselectedShiftIds,
      introNote: profile.bio,
      attachmentFile: null,
      confirmedTerms: false,
    },
    validate: {
      applicantName: (v) => (v.trim().length < 2 ? 'Vui lòng nhập họ tên' : null),
      university: (v) => (v.trim().length < 3 ? 'Vui lòng nhập tên trường' : null),
      phone: (v) => (v.trim().length < 9 ? 'Vui lòng nhập số điện thoại liên hệ' : null),
      email: (v) => (!v.includes('@') ? 'Email không hợp lệ' : null),
      selectedShiftIds: (v) =>
        v.length === 0 ? 'Vui lòng chọn ít nhất 1 ca làm muốn đăng ký' : null,
      confirmedTerms: (v) =>
        !v ? 'Vui lòng xác nhận bạn đã kiểm tra kỹ điều kiện làm việc & hợp đồng' : null,
    },
  });

  const handleSubmit = async (values: ApplyFormValues) => {
    if (existingApplication || submitting) {
      return;
    }

    setSubmitting(true);
    try {
      let attachmentPath: string | null = null;
      let attachmentName: string | null = null;

      if (values.attachmentFile) {
        const uploaded = await uploadFileViaSignedUrl(values.attachmentFile, 'application-cvs');
        attachmentPath = uploaded.path;
        attachmentName = values.attachmentFile.name;
      }

      const result = await submitApplicationAction({
        jobId: job.id,
        selectedShiftIds: values.selectedShiftIds,
        applicantName: values.applicantName.trim(),
        university: values.university.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        introNote: values.introNote.trim(),
        attachmentPath,
        attachmentName,
        confirmedTerms: values.confirmedTerms,
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể gửi hồ sơ ứng tuyển',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title: 'Đã gửi hồ sơ ứng tuyển',
        message: `Hồ sơ ứng tuyển vị trí ${job.title} đã được ghi nhận.`,
        color: 'success',
      });
      router.push('/profile?tab=history');
      router.refresh();
    } catch (error) {
      notifications.show({
        title: 'Không thể gửi hồ sơ ứng tuyển',
        message:
          error instanceof Error
            ? error.message
            : 'Đã có lỗi khi tải tệp CV hoặc gửi hồ sơ. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Stack gap="md" maw={820} mx="auto">
      <Group justify="space-between" wrap="wrap">
        <Button
          component={Link}
          href={`/jobs/${job.id}`}
          variant="subtle"
          leftSection={<IconArrowLeft size={16} />}
        >
          Hủy & Quay lại Chi tiết (MH-03)
        </Button>
        <Badge color="brand">Tự động điền từ Hồ sơ MH-02</Badge>
      </Group>

      <Card p="md">
        <Stack gap={4}>
          <Text size="xs" fw={700} c="brand">
            ỨNG TUYỂN CÔNG VIỆC (MH-06)
          </Text>
          <Title order={1} size="h3">
            {job.title}
          </Title>
          <Group gap="md" wrap="wrap">
            <Text size="sm" fw={600}>
              {company.name}
            </Text>
            <Badge color="success" className="app-tabular">
              {formatVnd(job.hourlyWageVnd)}/giờ
            </Badge>
            <Text size="xs" c="dimmed">
              {company.address}
            </Text>
          </Group>
        </Stack>
      </Card>

      {existingApplication ? (
        <Alert
          color="success"
          icon={<IconCheck size={18} />}
          title="Bạn đã nộp hồ sơ cho công việc này"
        >
          <Stack gap="xs" align="flex-start">
            <Text size="xs">
              Hồ sơ đã được gửi lúc {formatDateTimeVi(existingApplication.submittedAt)}. Bạn có thể
              theo dõi trạng thái phản hồi trong lịch sử ứng tuyển.
            </Text>
            <Button component={Link} href="/profile?tab=history" size="xs" color="success">
              Xem lịch sử ứng tuyển (MH-02)
            </Button>
          </Stack>
        </Alert>
      ) : null}

      {company.warningFlag ? (
        <Alert color="danger" icon={<IconAlertTriangle size={18} />} title="Lưu ý cảnh báo an toàn">
          <Text size="xs">{company.warningFlag}</Text>
        </Alert>
      ) : null}

      <Card p="md">
        <Box
          component="form"
          onSubmit={form.onSubmit((values) => {
            void handleSubmit(values);
          })}
          noValidate
        >
          <Stack gap="md">
            <Title order={2} size="h4">
              1. Thông tin ứng viên (tự động điền từ MH-02)
            </Title>

            <Group grow>
              <TextInput
                withAsterisk
                label="Họ và tên"
                disabled={submitting || Boolean(existingApplication)}
                key={form.key('applicantName')}
                {...form.getInputProps('applicantName')}
              />
              <TextInput
                withAsterisk
                label="Trường học"
                disabled={submitting || Boolean(existingApplication)}
                key={form.key('university')}
                {...form.getInputProps('university')}
              />
            </Group>

            <Group grow>
              <TextInput
                withAsterisk
                label="Số điện thoại"
                disabled={submitting || Boolean(existingApplication)}
                key={form.key('phone')}
                {...form.getInputProps('phone')}
              />
              <TextInput
                withAsterisk
                label="Email"
                disabled={submitting || Boolean(existingApplication)}
                key={form.key('email')}
                {...form.getInputProps('email')}
              />
            </Group>

            <Group gap={6} wrap="wrap">
              <Text size="xs" fw={600} c="dimmed">
                Kỹ năng từ hồ sơ:
              </Text>
              {profile.skills.length > 0 ? (
                profile.skills.map((skill) => (
                  <Badge key={skill} size="xs" color="brand">
                    {skill}
                  </Badge>
                ))
              ) : (
                <Text size="xs" c="dimmed">
                  Chưa cập nhật kỹ năng trong hồ sơ.
                </Text>
              )}
            </Group>

            <Divider />

            <Title order={2} size="h4">
              2. Chọn ca làm & Đối chiếu lịch rảnh cá nhân
            </Title>
            <Checkbox.Group
              label="Đánh dấu các ca làm bạn có thể đăng ký"
              withAsterisk
              key={form.key('selectedShiftIds')}
              {...form.getInputProps('selectedShiftIds')}
            >
              <Stack gap="xs" mt="xs">
                {scheduleMatch.shiftDetails.map(({ shift, fitsSchedule, conflicts }) => (
                  <Card key={shift.id} p="xs" bg="var(--app-bg-subtle)">
                    <Group justify="space-between" wrap="wrap">
                      <Checkbox
                        value={shift.id}
                        label={shift.label}
                        disabled={submitting || Boolean(existingApplication)}
                      />
                      {fitsSchedule ? (
                        <Badge color="success" leftSection={<IconCheck size={12} />}>
                          Khớp lịch rảnh
                        </Badge>
                      ) : (
                        <Badge color="danger">
                          Trùng lịch học: {conflicts.slice(0, 2).join(', ')}
                        </Badge>
                      )}
                    </Group>
                  </Card>
                ))}
              </Stack>
            </Checkbox.Group>

            <Divider />

            <Title order={2} size="h4">
              3. Lời nhắn & Hồ sơ năng lực
            </Title>
            <Textarea
              label="Lời nhắn giới thiệu bản thân với nhà tuyển dụng"
              minRows={3}
              disabled={submitting || Boolean(existingApplication)}
              key={form.key('introNote')}
              {...form.getInputProps('introNote')}
            />

            <FileInput
              label="Đính kèm CV / Hồ sơ năng lực (tùy chọn)"
              placeholder="Chọn tệp PDF hoặc ảnh..."
              leftSection={<IconFileUpload size={16} />}
              accept=".pdf,.doc,.docx,image/*"
              clearable
              disabled={submitting || Boolean(existingApplication)}
              key={form.key('attachmentFile')}
              {...form.getInputProps('attachmentFile')}
            />

            <Checkbox
              label="Tôi đã kiểm tra kỹ mức lương, ca làm và điều kiện hợp đồng (không đặt cọc tiền, không giao nộp CCCD gốc) trước khi gửi hồ sơ."
              disabled={submitting || Boolean(existingApplication)}
              key={form.key('confirmedTerms')}
              {...form.getInputProps('confirmedTerms', { type: 'checkbox' })}
            />

            <Group justify="flex-end" mt="xs">
              <Button
                component={Link}
                href={`/jobs/${job.id}`}
                variant="default"
                disabled={submitting}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                color="success"
                loading={submitting}
                disabled={Boolean(existingApplication)}
                leftSection={<IconSend size={16} />}
              >
                Gửi hồ sơ ứng tuyển
              </Button>
            </Group>
          </Stack>
        </Box>
      </Card>
    </Stack>
  );
}
