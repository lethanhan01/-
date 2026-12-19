'use client';

import '@mantine/dropzone/styles.css';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconHelp,
  IconPhoto,
  IconTrash,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Image,
  Input,
  Modal,
  MultiSelect,
  NumberInput,
  Rating,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { Dropzone, IMAGE_MIME_TYPE } from '@mantine/dropzone';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { MAX_EVIDENCE_IMAGES, MAX_IMAGE_BYTES } from '@/domain/constants';
import { CRITERIA_RATING_ITEMS } from '@/domain/jobLogic';
import type { CompanySummary, ShiftPeriod, StudentAnchorZone } from '@/domain/types';
import { uploadFileViaSignedUrl } from '@/lib/uploads';
import { createPostAction } from '@/server/actions/community';
import { shareTrustedJobAction } from '@/server/actions/jobs';
import classes from './PostComposerModal.module.css';

export type ComposerMode = 'review' | 'qa' | 'share';

export interface PostComposerModalProps {
  opened: boolean;
  onClose: () => void;
  companies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
  prefillCompanyId?: string;
  lockCompany?: boolean;
  initialMode?: ComposerMode;
  onCreated?: () => void;
}

interface ReviewFormValues {
  companyId: string;
  title: string;
  content: string;
  salaryTransparency: number;
  environment: number;
  scheduleFlexibility: number;
  benefits: number;
  jobQuality: number;
}

interface QaFormValues {
  companyId: string;
  title: string;
  content: string;
}

interface ShareJobFormValues {
  companyId: string;
  newCompanyName: string;
  zoneId: string;
  address: string;
  title: string;
  hourlyWageVnd: number | string;
  payCycle: string;
  shiftPeriods: ShiftPeriod[];
  sourceName: string;
  description: string;
}

interface UploadedEvidenceItem {
  id: string;
  path: string;
  previewUrl: string;
  isObjectUrl: boolean;
}

interface CompanyOption {
  value: string;
  label: string;
}

let evidenceSeq = 0;

function nextEvidenceId(): string {
  evidenceSeq += 1;
  return `ev-${Date.now()}-${evidenceSeq}`;
}

const requireStarRating = (value: number) => (value < 1 ? 'Vui lòng chọn từ 1 đến 5 sao' : null);

function EvidenceImageUploader({
  images,
  uploading,
  onDropFiles,
  onRemove,
  disabled = false,
}: Readonly<{
  images: UploadedEvidenceItem[];
  uploading: boolean;
  onDropFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
}>) {
  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Text size="xs" fw={600}>
          Ảnh minh chứng
        </Text>
        <Badge size="xs" color="neutral">
          {images.length}/{MAX_EVIDENCE_IMAGES} ảnh
        </Badge>
      </Group>

      <Dropzone
        onDrop={onDropFiles}
        onReject={() => {
          notifications.show({
            title: 'Tệp ảnh không hợp lệ',
            message: 'Chỉ chấp nhận ảnh PNG, JPG, WEBP dung lượng tối đa 5MB.',
            color: 'danger',
          });
        }}
        accept={IMAGE_MIME_TYPE}
        maxSize={MAX_IMAGE_BYTES}
        loading={uploading}
        disabled={disabled || uploading || images.length >= MAX_EVIDENCE_IMAGES}
      >
        <Group justify="center" gap="sm" mih={64} className={classes.dropzoneInner}>
          <Dropzone.Accept>
            <IconUpload size={22} />
          </Dropzone.Accept>
          <Dropzone.Reject>
            <IconX size={22} />
          </Dropzone.Reject>
          <Dropzone.Idle>
            <IconPhoto size={22} />
          </Dropzone.Idle>
          <Text size="xs" c="dimmed">
            {uploading
              ? 'Đang tải ảnh minh chứng lên...'
              : 'Kéo thả ảnh hợp đồng, bảng lương hoặc nơi làm việc vào đây'}
          </Text>
        </Group>
      </Dropzone>

      {images.length > 0 ? (
        <SimpleGrid cols={3} spacing="xs">
          {images.map((img, idx) => (
            <Box key={img.id} pos="relative">
              <Image
                src={img.previewUrl}
                radius="sm"
                fit="cover"
                loading="lazy"
                decoding="async"
                className={classes.previewThumb4x3}
                alt={`Minh chứng ${idx + 1}`}
              />
              <ActionIcon
                size="xs"
                color="danger"
                variant="filled"
                pos="absolute"
                top={4}
                right={4}
                aria-label={`Xóa ảnh minh chứng ${idx + 1}`}
                onClick={() => onRemove(img.id)}
              >
                <IconTrash size={12} />
              </ActionIcon>
            </Box>
          ))}
        </SimpleGrid>
      ) : null}
    </Stack>
  );
}

function revokeObjectUrlIfNeeded(item: UploadedEvidenceItem) {
  if (item.isObjectUrl && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(item.previewUrl);
  }
}

function useEvidenceUploader() {
  const [evidenceImages, setEvidenceImages] = useState<UploadedEvidenceItem[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const evidenceImagesRef = useRef<UploadedEvidenceItem[]>(evidenceImages);

  useEffect(() => {
    evidenceImagesRef.current = evidenceImages;
  }, [evidenceImages]);

  useEffect(
    () => () => {
      for (const item of evidenceImagesRef.current) {
        revokeObjectUrlIfNeeded(item);
      }
    },
    []
  );

  const handleDropEvidence = async (files: File[]) => {
    const remainingSlots = MAX_EVIDENCE_IMAGES - evidenceImagesRef.current.length;
    if (remainingSlots <= 0) {
      return;
    }

    const selected = files.slice(0, remainingSlots);
    setUploadingImages(true);
    try {
      const uploadedItems = await Promise.all(
        selected.map(async (file): Promise<UploadedEvidenceItem> => {
          const uploaded = await uploadFileViaSignedUrl(file, 'evidence-images');
          const hasPublicUrl = Boolean(uploaded.publicUrl);
          return {
            id: nextEvidenceId(),
            path: uploaded.path,
            previewUrl: uploaded.publicUrl || URL.createObjectURL(file),
            isObjectUrl: !hasPublicUrl,
          };
        })
      );
      setEvidenceImages((prev) => {
        const merged = [...prev, ...uploadedItems];
        const kept = merged.slice(0, MAX_EVIDENCE_IMAGES);
        for (const dropped of merged.slice(MAX_EVIDENCE_IMAGES)) {
          revokeObjectUrlIfNeeded(dropped);
        }
        return kept;
      });
    } catch (error) {
      notifications.show({
        title: 'Tải ảnh thất bại',
        message:
          error instanceof Error
            ? error.message
            : 'Vui lòng chọn tệp ảnh hợp lệ (PNG, JPG, WEBP) tối đa 5MB.',
        color: 'danger',
      });
    } finally {
      setUploadingImages(false);
    }
  };

  const handleRemoveEvidence = (id: string) => {
    setEvidenceImages((prev) => {
      const removed = prev.find((item) => item.id === id);
      if (removed) {
        revokeObjectUrlIfNeeded(removed);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const resetEvidence = () => {
    setEvidenceImages((prev) => {
      for (const item of prev) {
        revokeObjectUrlIfNeeded(item);
      }
      return [];
    });
  };

  return {
    evidenceImages,
    uploadingImages,
    handleDropEvidence,
    handleRemoveEvidence,
    resetEvidence,
  };
}

export function ReviewComposerForm({
  companyOptions,
  defaultCompanyId,
  lockCompany = false,
  onClose,
  onCreated,
}: Readonly<{
  companyOptions: CompanyOption[];
  defaultCompanyId: string;
  lockCompany?: boolean;
  onClose: () => void;
  onCreated?: () => void;
}>) {
  const router = useRouter();
  const [experienceStatus, setExperienceStatus] = useState<'worked' | 'interviewed' | null>(
    'worked'
  );
  const [submitting, setSubmitting] = useState(false);
  const {
    evidenceImages,
    uploadingImages,
    handleDropEvidence,
    handleRemoveEvidence,
    resetEvidence,
  } = useEvidenceUploader();

  const reviewForm = useForm<ReviewFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      companyId: defaultCompanyId,
      title: '',
      content: '',
      salaryTransparency: 0,
      environment: 0,
      scheduleFlexibility: 0,
      benefits: 0,
      jobQuality: 0,
    },
    validate: {
      companyId: (v) => (!v ? 'Vui lòng chọn cơ sở' : null),
      title: (v) => (v.trim().length < 5 ? 'Tiêu đề tối thiểu 5 ký tự' : null),
      content: (v) => (v.trim().length < 15 ? 'Nội dung tối thiểu 15 ký tự' : null),
      salaryTransparency: requireStarRating,
      environment: requireStarRating,
      scheduleFlexibility: requireStarRating,
      benefits: requireStarRating,
      jobQuality: requireStarRating,
    },
  });

  const handleSubmitReview = async (values: ReviewFormValues) => {
    setSubmitting(true);
    try {
      const result = await createPostAction({
        type: 'review',
        companyId: values.companyId,
        title: values.title.trim(),
        content: values.content.trim(),
        verifiedWorker: experienceStatus === 'worked',
        interviewedOnly: experienceStatus === 'interviewed',
        criteriaRatings: {
          salaryTransparency: values.salaryTransparency,
          environment: values.environment,
          scheduleFlexibility: values.scheduleFlexibility,
          benefits: values.benefits,
          jobQuality: values.jobQuality,
        },
        evidenceImages: evidenceImages.map((img) => img.path),
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể đăng đánh giá',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title: 'Đã đăng đánh giá công ty',
        message: 'Cảm ơn bạn đã chia sẻ trải nghiệm thực tế (+10đ uy tín).',
        color: 'success',
      });
      reviewForm.reset();
      setExperienceStatus('worked');
      resetEvidence();
      router.refresh();
      onCreated?.();
      onClose();
    } catch {
      notifications.show({
        title: 'Không thể đăng đánh giá',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      component="form"
      onSubmit={reviewForm.onSubmit((values) => {
        void handleSubmitReview(values);
      })}
      noValidate
    >
      <Stack gap="sm">
        <Select
          withAsterisk
          readOnly={lockCompany}
          searchable={!lockCompany}
          allowDeselect={!lockCompany}
          label="Cơ sở"
          data={companyOptions}
          key={reviewForm.key('companyId')}
          {...reviewForm.getInputProps('companyId')}
        />

        <TextInput
          withAsterisk
          label="Tiêu đề"
          placeholder="Ví dụ: Trải nghiệm 3 tháng làm ca tối..."
          key={reviewForm.key('title')}
          {...reviewForm.getInputProps('title')}
        />

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          {CRITERIA_RATING_ITEMS.map(({ key, label, description }) => (
            <Input.Wrapper
              key={key}
              withAsterisk
              error={reviewForm.errors[key]}
              label={
                <Group gap={4} component="span" display="inline-flex">
                  <Text span size="xs" fw={600}>
                    {label}
                  </Text>
                  <Tooltip label={description} multiline w={240} withArrow>
                    <ActionIcon
                      type="button"
                      size="xs"
                      variant="subtle"
                      color="neutral"
                      aria-label={`Giải thích tiêu chí ${label}`}
                    >
                      <IconHelp size={13} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              }
            >
              <Group gap="xs" mt={4}>
                <Rating
                  color="warning"
                  getSymbolLabel={(star) => `${label}: ${star} sao`}
                  key={reviewForm.key(key)}
                  {...reviewForm.getInputProps(key)}
                />
              </Group>
            </Input.Wrapper>
          ))}
        </SimpleGrid>

        <Textarea
          withAsterisk
          label="Nội dung đánh giá"
          placeholder="Chia sẻ ngắn gọn về lương, quản lý, hợp đồng..."
          minRows={3}
          key={reviewForm.key('content')}
          {...reviewForm.getInputProps('content')}
        />

        <Stack gap="xs">
          <Checkbox
            label="Đã từng làm việc"
            checked={experienceStatus === 'worked'}
            onChange={(e) => setExperienceStatus(e.currentTarget.checked ? 'worked' : null)}
          />
          <Checkbox
            label="Chưa từng làm việc nhưng đã phỏng vấn"
            checked={experienceStatus === 'interviewed'}
            onChange={(e) => setExperienceStatus(e.currentTarget.checked ? 'interviewed' : null)}
          />
        </Stack>

        <EvidenceImageUploader
          images={evidenceImages}
          uploading={uploadingImages}
          disabled={submitting}
          onDropFiles={(files) => {
            void handleDropEvidence(files);
          }}
          onRemove={handleRemoveEvidence}
        />

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button type="submit" loading={submitting} disabled={uploadingImages}>
            Đăng đánh giá
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

export function QaComposerForm({
  companyOptions,
  defaultCompanyId,
  lockCompany = false,
  onClose,
  onCreated,
}: Readonly<{
  companyOptions: CompanyOption[];
  defaultCompanyId: string;
  lockCompany?: boolean;
  onClose: () => void;
  onCreated?: () => void;
}>) {
  const router = useRouter();
  const [subType, setSubType] = useState<'question' | 'warning'>('question');
  const [submitting, setSubmitting] = useState(false);
  const {
    evidenceImages,
    uploadingImages,
    handleDropEvidence,
    handleRemoveEvidence,
    resetEvidence,
  } = useEvidenceUploader();

  const qaForm = useForm<QaFormValues>({
    mode: 'uncontrolled',
    initialValues: { companyId: defaultCompanyId, title: '', content: '' },
    validate: {
      title: (v) => (v.trim().length < 5 ? 'Tiêu đề tối thiểu 5 ký tự' : null),
      content: (v) => (v.trim().length < 15 ? 'Nội dung tối thiểu 15 ký tự' : null),
    },
  });

  const handleSubmitQa = async (values: QaFormValues) => {
    setSubmitting(true);
    try {
      const result = await createPostAction({
        type: subType,
        companyId: values.companyId || undefined,
        title: values.title.trim(),
        content: values.content.trim(),
        evidenceImages: evidenceImages.map((img) => img.path),
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể đăng bài viết',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title:
          subType === 'warning' ? 'Đã đăng cảnh báo cộng đồng' : 'Đã đăng câu hỏi lên bảng tin',
        message: 'Cảm ơn bạn đã đóng góp cho cộng đồng sinh viên (+5đ uy tín).',
        color: 'success',
      });
      qaForm.reset();
      setSubType('question');
      resetEvidence();
      router.refresh();
      onCreated?.();
      onClose();
    } catch {
      notifications.show({
        title: 'Không thể đăng bài viết',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      component="form"
      onSubmit={qaForm.onSubmit((values) => {
        void handleSubmitQa(values);
      })}
      noValidate
    >
      <Stack gap="sm">
        <SegmentedControl
          value={subType}
          onChange={(v) => setSubType(v as 'question' | 'warning')}
          data={[
            { value: 'question', label: 'Đặt câu hỏi kinh nghiệm' },
            { value: 'warning', label: 'Cảnh báo lừa đảo' },
          ]}
        />
        <Select
          clearable={!lockCompany}
          readOnly={lockCompany}
          searchable={!lockCompany}
          allowDeselect={!lockCompany}
          label="Cơ sở (tùy chọn)"
          placeholder="Chọn cơ sở liên quan"
          data={companyOptions}
          key={qaForm.key('companyId')}
          {...qaForm.getInputProps('companyId')}
        />
        <TextInput
          withAsterisk
          label="Tiêu đề"
          placeholder="Ví dụ: Ca tối quanh khu Bách Khoa về KTX có an toàn không?"
          key={qaForm.key('title')}
          {...qaForm.getInputProps('title')}
        />
        <Textarea
          withAsterisk
          label="Nội dung chi tiết"
          placeholder="Mô tả rõ câu hỏi hoặc dấu hiệu bất thường bạn gặp phải..."
          minRows={4}
          key={qaForm.key('content')}
          {...qaForm.getInputProps('content')}
        />

        <EvidenceImageUploader
          images={evidenceImages}
          uploading={uploadingImages}
          disabled={submitting}
          onDropFiles={(files) => {
            void handleDropEvidence(files);
          }}
          onRemove={handleRemoveEvidence}
        />

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button type="submit" color="brand" loading={submitting} disabled={uploadingImages}>
            Đăng lên bảng tin
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

export function ShareJobComposerForm({
  companies,
  anchorZones,
  companyOptions,
  defaultCompanyId,
  onClose,
  onCreated,
}: Readonly<{
  companies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
  companyOptions: CompanyOption[];
  defaultCompanyId: string;
  onClose: () => void;
  onCreated?: () => void;
}>) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const shareForm = useForm<ShareJobFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      companyId: defaultCompanyId,
      newCompanyName: '',
      zoneId: anchorZones[0]?.id ?? '',
      address: '',
      title: '',
      hourlyWageVnd: '',
      payCycle: '',
      shiftPeriods: [],
      sourceName: '',
      description: '',
    },
    validate: {
      title: (v) => (v.trim().length < 3 ? 'Vui lòng nhập tên vị trí (tối thiểu 3 ký tự)' : null),
      address: (v, vals) =>
        !vals.companyId && v.trim().length < 3 ? 'Vui lòng nhập địa chỉ cơ sở mới' : null,
      newCompanyName: (v, vals) =>
        !vals.companyId && v.trim().length < 2
          ? 'Vui lòng nhập tên cơ sở hoặc chọn bên trên'
          : null,
      zoneId: (v, vals) =>
        !vals.companyId && !v ? 'Vui lòng chọn khu vực bản đồ từ danh sách cơ sở dữ liệu' : null,
      hourlyWageVnd: (v) =>
        v === '' || !Number.isFinite(Number(v)) || Number(v) < 10000
          ? 'Mức lương tối thiểu 10.000đ/giờ'
          : null,
      shiftPeriods: (v) => (v.length === 0 ? 'Chọn ít nhất 1 khung ca làm' : null),
      description: (v) => (v.trim().length < 10 ? 'Mô tả ngắn tối thiểu 10 ký tự' : null),
    },
  });

  const handleSubmitShare = async (values: ShareJobFormValues) => {
    const existingCompany = companies.find((c) => c.id === values.companyId);
    const zone = anchorZones.find((z) => z.id === values.zoneId);

    if (!existingCompany && !zone) {
      notifications.show({
        title: 'Thiếu dữ liệu khu vực bản đồ',
        message: 'Chưa có Khu vực bản đồ hợp lệ trong cơ sở dữ liệu để tạo cơ sở mới.',
        color: 'danger',
      });
      return;
    }

    setSubmitting(true);
    try {
      const result = await shareTrustedJobAction({
        companyId: existingCompany?.id,
        newCompanyName: existingCompany ? undefined : values.newCompanyName.trim(),
        address: existingCompany?.address || values.address.trim(),
        district: existingCompany?.district || zone?.label,
        zoneId: existingCompany ? undefined : zone?.id,
        lat: existingCompany?.lat ?? zone?.lat,
        lng: existingCompany?.lng ?? zone?.lng,
        title: values.title.trim(),
        hourlyWageVnd: Math.round(Number(values.hourlyWageVnd)),
        payCycle: values.payCycle.trim() || 'Trả theo tháng',
        shiftPeriods: values.shiftPeriods,
        sourceName: values.sourceName.trim() || 'Sinh viên chia sẻ',
        description: values.description.trim(),
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể chia sẻ tin tuyển dụng',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title: 'Đã chia sẻ tin tuyển dụng uy tín',
        message: 'Tin của bạn đã được hiển thị trên Bản đồ việc làm (+15đ uy tín).',
        color: 'success',
      });
      shareForm.reset();
      router.refresh();
      onCreated?.();
      onClose();
    } catch {
      notifications.show({
        title: 'Không thể chia sẻ tin tuyển dụng',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      component="form"
      onSubmit={shareForm.onSubmit((values) => {
        void handleSubmitShare(values);
      })}
      noValidate
    >
      <Stack gap="sm">
        <Text size="xs" c="dimmed">
          Tin tuyển dụng uy tín bạn chia sẻ sẽ đi qua bộ khử trùng lặp và xuất hiện ngay dưới dạng
          ghim mới trên Bản đồ việc làm.
        </Text>
        {anchorZones.length === 0 ? (
          <Alert
            color="warning"
            icon={<IconAlertTriangle size={16} />}
            title="Chưa có dữ liệu Khu vực bản đồ trong cơ sở dữ liệu"
          >
            Bạn vẫn có thể chia sẻ tin cho cơ sở đã có sẵn. Để thêm cơ sở mới, quản trị viên cần cập
            nhật bảng khu vực bản đồ trước.
          </Alert>
        ) : null}
        <Select
          clearable
          searchable
          label="Chọn cơ sở có sẵn (hoặc bỏ trống để nhập cơ sở mới)"
          placeholder="Tìm trong danh sách cơ sở..."
          data={companyOptions}
          key={shareForm.key('companyId')}
          {...shareForm.getInputProps('companyId')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput
            label="Tên cơ sở mới (nếu chưa có)"
            placeholder="Ví dụ: Phê La Tạ Quang Bửu"
            key={shareForm.key('newCompanyName')}
            {...shareForm.getInputProps('newCompanyName')}
          />
          <Select
            label="Khu vực bản đồ"
            placeholder={
              anchorZones.length > 0 ? 'Chọn khu vực bản đồ' : 'Chưa có dữ liệu khu vực bản đồ'
            }
            disabled={anchorZones.length === 0}
            data={anchorZones.map((z) => ({ value: z.id, label: z.label }))}
            key={shareForm.key('zoneId')}
            {...shareForm.getInputProps('zoneId')}
          />
        </SimpleGrid>
        <TextInput
          label="Địa chỉ cụ thể"
          placeholder="Ví dụ: 18 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội"
          key={shareForm.key('address')}
          {...shareForm.getInputProps('address')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput
            withAsterisk
            label="Vị trí tuyển dụng"
            placeholder="Ví dụ: Nhân viên phục vụ ca tối"
            key={shareForm.key('title')}
            {...shareForm.getInputProps('title')}
          />
          <NumberInput
            withAsterisk
            label="Mức lương / giờ (VNĐ)"
            placeholder="Ví dụ: 30000"
            step={1000}
            min={10000}
            key={shareForm.key('hourlyWageVnd')}
            {...shareForm.getInputProps('hourlyWageVnd')}
          />
        </SimpleGrid>
        <MultiSelect
          withAsterisk
          label="Khung ca làm tuyển dụng"
          placeholder="Chọn một hoặc nhiều khung ca"
          data={[
            { value: 'morning', label: 'Ca Sáng (08:00 - 12:00)' },
            { value: 'afternoon', label: 'Ca Chiều (13:30 - 17:30)' },
            { value: 'evening', label: 'Ca Tối (18:00 - 22:00)' },
            { value: 'weekend', label: 'Ca Cuối tuần (T7 - CN)' },
          ]}
          key={shareForm.key('shiftPeriods')}
          {...shareForm.getInputProps('shiftPeriods')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput
            label="Chu kỳ trả lương"
            placeholder="Ví dụ: Chuyển khoản hàng tháng"
            key={shareForm.key('payCycle')}
            {...shareForm.getInputProps('payCycle')}
          />
          <TextInput
            label="Nguồn xác thực"
            placeholder="Ví dụ: Sinh viên cùng trường giới thiệu"
            key={shareForm.key('sourceName')}
            {...shareForm.getInputProps('sourceName')}
          />
        </SimpleGrid>
        <Textarea
          withAsterisk
          label="Mô tả công việc & điều kiện minh bạch"
          minRows={3}
          key={shareForm.key('description')}
          {...shareForm.getInputProps('description')}
        />
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button type="submit" color="success" loading={submitting}>
            Chia sẻ lên Bản đồ (+15đ uy tín)
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

function PostComposerBody({
  companies,
  anchorZones,
  prefillCompanyId,
  lockCompany = false,
  initialMode,
  onClose,
  onCreated,
}: Readonly<{
  companies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
  prefillCompanyId?: string;
  lockCompany?: boolean;
  initialMode: ComposerMode;
  onClose: () => void;
  onCreated?: () => void;
}>) {
  const [mode, setMode] = useState<ComposerMode>(initialMode);
  const companyOptions = companies.map((c) => ({ value: c.id, label: c.name }));
  const prefillKey = prefillCompanyId || 'none';

  return (
    <Stack gap="md">
      <SegmentedControl
        fullWidth
        value={mode}
        onChange={(value) => setMode(value as ComposerMode)}
        data={[
          { value: 'review', label: 'Đánh giá công ty' },
          { value: 'qa', label: 'Hỏi đáp / Cảnh báo' },
          { value: 'share', label: 'Chia sẻ tin uy tín' },
        ]}
      />

      {mode === 'review' ? (
        <ReviewComposerForm
          key={`review-${prefillKey}`}
          companyOptions={companyOptions}
          defaultCompanyId={prefillCompanyId || companies[0]?.id || ''}
          lockCompany={lockCompany}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}

      {mode === 'qa' ? (
        <QaComposerForm
          key={`qa-${prefillKey}`}
          companyOptions={companyOptions}
          defaultCompanyId={prefillCompanyId || ''}
          lockCompany={lockCompany}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}

      {mode === 'share' ? (
        <ShareJobComposerForm
          key={`share-${prefillKey}`}
          companies={companies}
          anchorZones={anchorZones}
          companyOptions={companyOptions}
          defaultCompanyId={prefillCompanyId || ''}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}
    </Stack>
  );
}

export function PostComposerModal({
  opened,
  onClose,
  companies,
  anchorZones,
  prefillCompanyId,
  lockCompany = false,
  initialMode = 'review',
  onCreated,
}: Readonly<PostComposerModalProps>) {
  return (
    <Modal opened={opened} onClose={onClose} size="lg" title="Đóng góp cho cộng đồng">
      {opened ? (
        <PostComposerBody
          key={`${initialMode}-${prefillCompanyId ?? 'none'}`}
          companies={companies}
          anchorZones={anchorZones}
          prefillCompanyId={prefillCompanyId}
          lockCompany={Boolean(lockCompany && prefillCompanyId)}
          initialMode={initialMode}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}
    </Modal>
  );
}
