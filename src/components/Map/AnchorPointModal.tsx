'use client';

import { Modal } from '@mantine/core';
import type { StudentAnchorPoint } from '@/domain/types';
import { AnchorPointPicker } from './AnchorPointPicker';

export interface AnchorPointModalProps {
  opened: boolean;
  onClose: () => void;
  initialValue: StudentAnchorPoint | null;
  saving?: boolean;
  onSave: (next: StudentAnchorPoint) => Promise<boolean> | boolean;
  onClear?: () => Promise<boolean> | boolean;
}

export function AnchorPointModal({
  opened,
  onClose,
  initialValue,
  saving = false,
  onSave,
  onClear,
}: Readonly<AnchorPointModalProps>) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={initialValue ? 'Đổi điểm neo tìm việc' : 'Thiết lập điểm neo tìm việc'}
      size="lg"
      centered
    >
      {opened ? (
        <AnchorPointPicker
          initialValue={initialValue}
          saving={saving}
          onSave={onSave}
          onClear={onClear}
          onCancel={onClose}
        />
      ) : null}
    </Modal>
  );
}
