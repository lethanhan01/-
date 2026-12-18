'use client';

import { useEffect, useState } from 'react';
import { IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react';
import { ActionIcon, Badge, Box, Image, Modal } from '@mantine/core';
import { PHOTO_FALLBACK } from '@/domain/constants';
import classes from './ImageLightboxModal.module.css';

interface ImageLightboxModalProps {
  opened: boolean;
  images: string[];
  initialIndex?: number;
  altPrefix?: string;
  onClose: () => void;
}

export function ImageLightboxModal({
  opened,
  images,
  initialIndex = 0,
  altPrefix = 'Ảnh minh chứng',
  onClose,
}: Readonly<ImageLightboxModalProps>) {
  const [prevKey, setPrevKey] = useState(`${opened}-${initialIndex}-${images.length}`);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  const syncKey = `${opened}-${initialIndex}-${images.length}`;
  if (syncKey !== prevKey) {
    setPrevKey(syncKey);
    const bounded = Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)));
    setCurrentIndex(bounded);
  }

  const hasMultiple = images.length > 1;
  const activeUrl = images[currentIndex] ?? null;

  useEffect(() => {
    if (!opened || !hasMultiple) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setCurrentIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [opened, hasMultiple, images.length]);

  const handlePrev = () => {
    if (images.length === 0) {
      return;
    }
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = () => {
    if (images.length === 0) {
      return;
    }
    setCurrentIndex((prev) => (prev + 1) % images.length);
  };

  return (
    <Modal
      opened={opened && Boolean(activeUrl)}
      onClose={onClose}
      size="auto"
      centered
      withCloseButton={false}
      closeOnEscape
      closeOnClickOutside
      overlayProps={{ backgroundOpacity: 0.85, blur: 3 }}
      classNames={{
        content: classes.modalContent,
        body: classes.modalBody,
      }}
    >
      {activeUrl ? (
        <Box className={classes.lightboxFrame}>
          <ActionIcon
            variant="default"
            radius="xl"
            size="lg"
            aria-label="Đóng xem ảnh"
            className={classes.closeButton}
            onClick={onClose}
          >
            <IconX size={18} />
          </ActionIcon>

          {hasMultiple ? (
            <ActionIcon
              variant="default"
              radius="xl"
              size="lg"
              aria-label="Ảnh trước"
              className={classes.navPrev}
              onClick={handlePrev}
            >
              <IconChevronLeft size={20} />
            </ActionIcon>
          ) : null}

          <Image
            src={activeUrl}
            fallbackSrc={PHOTO_FALLBACK}
            alt={`${altPrefix} ${currentIndex + 1}`}
            className={classes.lightboxImage}
          />

          {hasMultiple ? (
            <ActionIcon
              variant="default"
              radius="xl"
              size="lg"
              aria-label="Ảnh tiếp theo"
              className={classes.navNext}
              onClick={handleNext}
            >
              <IconChevronRight size={20} />
            </ActionIcon>
          ) : null}

          {hasMultiple ? (
            <Badge variant="filled" color="neutral" size="sm" className={classes.counterBadge}>
              {currentIndex + 1} / {images.length}
            </Badge>
          ) : null}
        </Box>
      ) : null}
    </Modal>
  );
}
