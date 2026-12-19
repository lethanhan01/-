'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@mantine/core';
import type { AnchorPointPickerMapProps } from './AnchorPointPickerMap';

export type { AnchorPointPickerMapProps } from './AnchorPointPickerMap';

const DynamicAnchorPointPickerMap = dynamic(
  () => import('./AnchorPointPickerMap').then((m) => m.AnchorPointPickerMap),
  {
    ssr: false,
    loading: () => <Skeleton h={280} radius="md" />,
  }
);

export function AnchorPointPickerMapDynamic(props: Readonly<AnchorPointPickerMapProps>) {
  return <DynamicAnchorPointPickerMap {...props} />;
}
