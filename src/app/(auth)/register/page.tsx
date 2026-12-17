import type { Metadata } from 'next';
import { AuthView } from '@/features/auth/AuthView';

export const metadata: Metadata = {
  title: 'Đăng ký tài khoản — PartTime Tin Cậy',
};

interface RegisterPageProps {
  searchParams: Promise<{ returnTo?: string | string[]; error?: string | string[] }>;
}

function readSingleParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] : undefined;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;

  return (
    <AuthView
      defaultTab="register"
      returnTo={readSingleParam(params.returnTo)}
      authError={readSingleParam(params.error)}
    />
  );
}
