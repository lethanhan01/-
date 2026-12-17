import type { Metadata } from 'next';
import { AuthView } from '@/features/auth/AuthView';

export const metadata: Metadata = {
  title: 'Đăng nhập & Đăng ký — PartTime Tin Cậy',
};

interface AuthPageProps {
  searchParams: Promise<{ returnTo?: string | string[]; error?: string | string[] }>;
}

function readSingleParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] : undefined;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;

  return (
    <AuthView
      defaultTab="login"
      returnTo={readSingleParam(params.returnTo)}
      authError={readSingleParam(params.error)}
    />
  );
}
