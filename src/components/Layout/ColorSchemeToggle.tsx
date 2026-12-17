'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { ActionIcon, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { useMounted } from '@mantine/hooks';
import classes from './ColorSchemeToggle.module.css';

const NEUTRAL_LABEL = 'Đổi chế độ màu sáng tối';

export function ColorSchemeToggle() {
  const { toggleColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme('light', { getInitialValueInEffect: true });
  const mounted = useMounted();

  const tooltipLabel = mounted
    ? computedColorScheme === 'dark'
      ? 'Chuyển giao diện sáng'
      : 'Chuyển giao diện tối'
    : NEUTRAL_LABEL;

  return (
    <Tooltip label={tooltipLabel}>
      <ActionIcon
        variant="default"
        size="md"
        aria-label={NEUTRAL_LABEL}
        onClick={() => toggleColorScheme()}
      >
        <IconSun size={17} aria-hidden="true" className={classes.sunIcon} />
        <IconMoon size={17} aria-hidden="true" className={classes.moonIcon} />
      </ActionIcon>
    </Tooltip>
  );
}
