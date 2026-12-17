'use client';

import { useState } from 'react';
import {
  IconAlertCircle,
  IconArrowRight,
  IconLock,
  IconMail,
  IconMailCheck,
  IconPhone,
  IconSchool,
  IconUser,
  IconUserPlus,
} from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  PasswordInput,
  Select,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { HUST_UNIVERSITY_NAME } from '@/domain/constants';
import { signInAction, signUpAction } from '@/server/actions/auth';
import classes from './AuthView.module.css';

export type AuthTabMode = 'login' | 'register';

export interface AuthViewProps {
  defaultTab?: AuthTabMode;
  returnTo?: string;
  authError?: string;
}

interface LoginFormValues {
  email: string;
  password: string;
  rememberMe: boolean;
}

interface RegisterFormValues {
  fullName: string;
  email: string;
  phone: string;
  university: string;
  major: string;
  yearLabel: string;
  password: string;
  confirmPassword: string;
  agreeTerms: boolean;
}

interface PendingEmailConfirmation {
  email: string;
  message: string;
}

const UNIVERSITY_OPTIONS = [HUST_UNIVERSITY_NAME];
const YEAR_LABEL_OPTIONS = ['Năm 1', 'Năm 2', 'Năm 3', 'Năm 4', 'Năm 5', 'Sinh viên mới'];

function resolveAuthErrorMessage(authError?: string): string | null {
  if (!authError) {
    return null;
  }
  if (authError === 'auth_callback_failed') {
    return 'Liên kết xác nhận email không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại hoặc tạo yêu cầu mới.';
  }
  return 'Không thể hoàn tất xác thực tài khoản. Vui lòng thử lại.';
}

export function AuthView({ defaultTab = 'login', returnTo, authError }: AuthViewProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AuthTabMode>(defaultTab);
  const [authBannerError, setAuthBannerError] = useState<string | null>(() =>
    resolveAuthErrorMessage(authError)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingEmailConfirmation | null>(
    null
  );

  const loginForm = useForm<LoginFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      email: '',
      password: '',
      rememberMe: true,
    },
    validate: {
      email: isEmail('Vui lòng nhập đúng định dạng email'),
      password: (value) => (value.trim().length < 6 ? 'Mật khẩu cần tối thiểu 6 ký tự' : null),
    },
  });

  const registerForm = useForm<RegisterFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      fullName: '',
      email: '',
      phone: '',
      university: HUST_UNIVERSITY_NAME,
      major: '',
      yearLabel: 'Năm 1',
      password: '',
      confirmPassword: '',
      agreeTerms: false,
    },
    validate: {
      fullName: (value) => (value.trim().length < 2 ? 'Vui lòng nhập họ và tên' : null),
      email: isEmail('Email sinh viên không đúng định dạng'),
      phone: (value) =>
        /^0\d{9,10}$/.test(value.trim()) ? null : 'Số điện thoại cần 10-11 chữ số bắt đầu bằng 0',
      university: isNotEmpty('Vui lòng chọn trường đại học'),
      password: (value) => (value.length < 6 ? 'Mật khẩu phải có ít nhất 6 ký tự' : null),
      confirmPassword: (value, values) =>
        value !== values.password ? 'Mật khẩu nhập lại không khớp' : null,
      agreeTerms: (value) => (value ? null : 'Bạn cần đồng ý điều khoản cộng đồng sinh viên'),
    },
  });

  const handleTabChange = (value: string | null) => {
    if (value === 'login' || value === 'register') {
      setActiveTab(value);
      setAuthBannerError(null);
      if (value === 'login') {
        setPendingConfirmation(null);
      }
    }
  };

  const handleBackToLogin = () => {
    if (pendingConfirmation) {
      loginForm.setFieldValue('email', pendingConfirmation.email);
    }
    setPendingConfirmation(null);
    setAuthBannerError(null);
    setActiveTab('login');
  };

  const handleLoginSubmit = async (values: LoginFormValues) => {
    setAuthBannerError(null);
    setIsSubmitting(true);

    try {
      const result = await signInAction({
        email: values.email.trim(),
        password: values.password,
        ...(returnTo ? { returnTo } : {}),
      });

      if (!result.ok) {
        if (result.fieldErrors?.email?.[0]) {
          loginForm.setFieldError('email', result.fieldErrors.email[0]);
        }
        if (result.fieldErrors?.password?.[0]) {
          loginForm.setFieldError('password', result.fieldErrors.password[0]);
        }
        setAuthBannerError(result.error);
        return;
      }

      notifications.show({
        title: 'Đăng nhập thành công',
        message: 'Chào mừng bạn quay trở lại PartTime Tin Cậy!',
        color: 'success',
      });
      router.replace(result.data.redirectTo);
      router.refresh();
    } catch {
      setAuthBannerError('Không thể đăng nhập lúc này. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (values: RegisterFormValues) => {
    setAuthBannerError(null);
    setPendingConfirmation(null);
    setIsSubmitting(true);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      const result = await signUpAction({
        fullName: values.fullName.trim(),
        email: normalizedEmail,
        phone: values.phone.trim(),
        major: values.major.trim() || 'Chưa cập nhật',
        yearLabel: values.yearLabel.trim() || 'Năm 1',
        password: values.password,
      });

      if (!result.ok) {
        if (result.fieldErrors) {
          const mapField = (field: keyof RegisterFormValues) => {
            const firstMessage = result.fieldErrors?.[field]?.[0];
            if (firstMessage) {
              registerForm.setFieldError(field, firstMessage);
            }
          };
          mapField('fullName');
          mapField('email');
          mapField('phone');
          mapField('major');
          mapField('yearLabel');
          mapField('password');
        }
        setAuthBannerError(result.error);
        return;
      }

      if (result.data.requiresEmailConfirmation) {
        setPendingConfirmation({
          email: normalizedEmail,
          message:
            result.message ??
            'Vui lòng kiểm tra hộp thư email để xác nhận tài khoản trước khi đăng nhập.',
        });
        return;
      }

      notifications.show({
        title: 'Tạo tài khoản thành công',
        message: 'Hãy thiết lập lịch học để hệ thống tính giờ rảnh cho bạn.',
        color: 'success',
      });
      router.replace(result.data.redirectTo ?? '/schedule/setup');
      router.refresh();
    } catch {
      setAuthBannerError('Không thể đăng ký tài khoản lúc này. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Box component="main">
      <Stack className={classes.pageRoot} gap="md">
        <Stack gap={4} align="center">
          <Title order={1} size="h3">
            PartTime Tin Cậy
          </Title>
          <Text size="sm" c="dimmed" ta="center">
            Đăng nhập hoặc tạo tài khoản để tiếp tục
          </Text>
        </Stack>

        <Card p="lg" radius="lg" withBorder>
          <Stack gap="md">
            <Tabs value={activeTab} onChange={handleTabChange} keepMounted={false}>
              <Tabs.List grow>
                <Tabs.Tab value="login" leftSection={<IconUser size={16} />}>
                  Đăng nhập
                </Tabs.Tab>
                <Tabs.Tab value="register" leftSection={<IconUserPlus size={16} />}>
                  Đăng ký tài khoản
                </Tabs.Tab>
              </Tabs.List>

              {authBannerError ? (
                <Alert
                  mt="md"
                  color="danger"
                  icon={<IconAlertCircle size={16} />}
                  title="Kiểm tra lại thông tin"
                >
                  {authBannerError}
                </Alert>
              ) : null}

              <Tabs.Panel value="login" pt="md">
                <Box component="form" onSubmit={loginForm.onSubmit(handleLoginSubmit)} noValidate>
                  <Stack gap="sm">
                    <TextInput
                      withAsterisk
                      type="email"
                      autoComplete="email"
                      label="Email sinh viên"
                      placeholder="email@sis.hust.edu.vn"
                      leftSection={<IconMail size={16} />}
                      key={loginForm.key('email')}
                      {...loginForm.getInputProps('email')}
                    />

                    <PasswordInput
                      withAsterisk
                      autoComplete="current-password"
                      label="Mật khẩu"
                      placeholder="Nhập mật khẩu"
                      leftSection={<IconLock size={16} />}
                      key={loginForm.key('password')}
                      {...loginForm.getInputProps('password')}
                    />

                    <Group justify="space-between" wrap="wrap">
                      <Checkbox
                        label="Ghi nhớ phiên đăng nhập"
                        key={loginForm.key('rememberMe')}
                        {...loginForm.getInputProps('rememberMe', { type: 'checkbox' })}
                      />
                      <Anchor
                        component="button"
                        type="button"
                        size="xs"
                        onClick={() => handleTabChange('register')}
                      >
                        Chưa có tài khoản? Đăng ký ngay
                      </Anchor>
                    </Group>

                    <Button
                      type="submit"
                      fullWidth
                      mt="xs"
                      loading={isSubmitting}
                      rightSection={<IconArrowRight size={16} />}
                    >
                      Đăng nhập
                    </Button>
                  </Stack>
                </Box>
              </Tabs.Panel>

              <Tabs.Panel value="register" pt="md">
                {pendingConfirmation ? (
                  <Stack gap="md">
                    <Alert
                      color="success"
                      icon={<IconMailCheck size={18} />}
                      title="Kiểm tra hộp thư email để xác nhận tài khoản"
                    >
                      <Stack gap="xs">
                        <Text size="sm">{pendingConfirmation.message}</Text>
                        <Text size="sm" fw={600}>
                          Email đã đăng ký: {pendingConfirmation.email}
                        </Text>
                      </Stack>
                    </Alert>
                    <Button variant="light" fullWidth onClick={handleBackToLogin}>
                      Quay lại đăng nhập
                    </Button>
                  </Stack>
                ) : (
                  <Box
                    component="form"
                    onSubmit={registerForm.onSubmit(handleRegisterSubmit)}
                    noValidate
                  >
                    <Stack gap="sm">
                      <TextInput
                        withAsterisk
                        autoComplete="name"
                        label="Họ và tên"
                        placeholder="VD: Lê Minh Tuấn"
                        leftSection={<IconUser size={16} />}
                        key={registerForm.key('fullName')}
                        {...registerForm.getInputProps('fullName')}
                      />

                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <TextInput
                          withAsterisk
                          type="email"
                          autoComplete="email"
                          label="Email"
                          placeholder="tuan@sis.hust.edu.vn"
                          leftSection={<IconMail size={16} />}
                          key={registerForm.key('email')}
                          {...registerForm.getInputProps('email')}
                        />
                        <TextInput
                          withAsterisk
                          autoComplete="tel"
                          label="Số điện thoại"
                          placeholder="0901234567"
                          leftSection={<IconPhone size={16} />}
                          key={registerForm.key('phone')}
                          {...registerForm.getInputProps('phone')}
                        />
                      </SimpleGrid>

                      <Select
                        withAsterisk
                        readOnly
                        allowDeselect={false}
                        label="Trường đại học"
                        leftSection={<IconSchool size={16} />}
                        data={UNIVERSITY_OPTIONS}
                        key={registerForm.key('university')}
                        {...registerForm.getInputProps('university')}
                      />

                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <TextInput
                          label="Ngành học"
                          placeholder="VD: Công nghệ thông tin"
                          key={registerForm.key('major')}
                          {...registerForm.getInputProps('major')}
                        />
                        <Select
                          allowDeselect={false}
                          label="Năm học"
                          data={YEAR_LABEL_OPTIONS}
                          key={registerForm.key('yearLabel')}
                          {...registerForm.getInputProps('yearLabel')}
                        />
                      </SimpleGrid>

                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <PasswordInput
                          withAsterisk
                          autoComplete="new-password"
                          label="Mật khẩu"
                          placeholder="Tối thiểu 6 ký tự"
                          leftSection={<IconLock size={16} />}
                          key={registerForm.key('password')}
                          {...registerForm.getInputProps('password')}
                        />
                        <PasswordInput
                          withAsterisk
                          autoComplete="new-password"
                          label="Nhập lại mật khẩu"
                          placeholder="Nhập lại mật khẩu"
                          leftSection={<IconLock size={16} />}
                          key={registerForm.key('confirmPassword')}
                          {...registerForm.getInputProps('confirmPassword')}
                        />
                      </SimpleGrid>

                      <Checkbox
                        label="Tôi cam kết đánh giá trung thực và tuân thủ quy định cộng đồng sinh viên"
                        key={registerForm.key('agreeTerms')}
                        {...registerForm.getInputProps('agreeTerms', { type: 'checkbox' })}
                      />

                      <Button
                        type="submit"
                        color="success"
                        fullWidth
                        mt="xs"
                        loading={isSubmitting}
                        leftSection={<IconUserPlus size={16} />}
                      >
                        Tạo tài khoản
                      </Button>

                      <Group justify="center">
                        <Anchor
                          component="button"
                          type="button"
                          size="xs"
                          onClick={() => handleTabChange('login')}
                        >
                          Đã có tài khoản? Quay lại Đăng nhập
                        </Anchor>
                      </Group>
                    </Stack>
                  </Box>
                )}
              </Tabs.Panel>
            </Tabs>
          </Stack>
        </Card>
      </Stack>
    </Box>
  );
}
