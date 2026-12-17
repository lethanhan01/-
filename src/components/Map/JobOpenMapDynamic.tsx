'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@mantine/core';
import type { JobOpenMapProps } from './JobOpenMap';

export type { JobOpenMapProps, MapJobItem } from './JobOpenMap';

const DynamicJobOpenMap = dynamic(() => import('./JobOpenMap').then((m) => m.JobOpenMap), {
  ssr: false,
  loading: () => <Skeleton h={520} radius="md" />,
});

export function JobOpenMapDynamic(props: Readonly<JobOpenMapProps>) {
  return <DynamicJobOpenMap {...props} />;
}
