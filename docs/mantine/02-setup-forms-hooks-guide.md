# Hướng dẫn Setup, Theme, Forms & Hooks (`v9.8` + Next.js 16)

Tài liệu này tóm tắt cấu hình nền tảng Next.js 16 App Router với Mantine v9, pattern chuẩn cho **Form (`@mantine/form`)**, **Hooks (`@mantine/hooks`)**, và trạng thái các package mở rộng trong [`package.json`](../../package.json).

---

## 1. Setup Next.js App Router, CSS Import Order & Theme

### Thứ tự import CSS & `ColorSchemeScript` (`src/app/layout.tsx`)

`@mantine/core/styles.css` **luôn phải đứng đầu tiên** trong [src/app/layout.tsx](../../src/app/layout.tsx), trước CSS của package mở rộng và trước `src/styles/global.css`. Đồng thời gắn `mantineHtmlProps` lên `<html>` và `<ColorSchemeScript defaultColorScheme="auto" />` trong `<head>` để tránh hydration mismatch / flash sáng-tối khi SSR:

```tsx
import '@mantine/core/styles.css';
import '@mantine/dropzone/styles.css';
import '@mantine/notifications/styles.css';
import '@openmapvn/openmapvn-gl/dist/maplibre-gl.css';
import '@/styles/global.css';

import type { ReactNode } from 'react';
import { ColorSchemeScript, mantineHtmlProps } from '@mantine/core';
import { AppProviders } from '@/components/Providers/AppProviders';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" {...mantineHtmlProps}>
      <head>
        <ColorSchemeScript defaultColorScheme="auto" />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
```

`<MantineProvider>`, `<ModalsProvider>` và `<Notifications />` là Client Components nên được tách vào [src/components/Providers/AppProviders.tsx](../../src/components/Providers/AppProviders.tsx) (`'use client'`). Ngoài ra, [next.config.ts](../../next.config.ts) đã cấu hình `experimental.optimizePackageImports` cho toàn bộ các package `@mantine/*` và `@tabler/icons-react`.

### Theme tập trung & Semantic Tokens (`src/theme.ts`)

Đưa cấu hình lặp lại nhiều nơi (màu chủ đạo, radius mặc định, font `Be Vietnam Pro` qua `next/font/google`, `defaultProps` của component, và `virtualColor` cho vai trò màu semantic) vào `createTheme` tại [src/theme.ts](../../src/theme.ts):

```ts
import { Button, createTheme, CSSVariablesResolver, virtualColor } from '@mantine/core';

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: { light: 6, dark: 5 },
  defaultRadius: 'md',
  colors: {
    brand,
    amber,
    success: virtualColor({ name: 'success', light: 'teal', dark: 'teal' }),
    warning: virtualColor({ name: 'warning', light: 'amber', dark: 'amber' }),
    danger: virtualColor({ name: 'danger', light: 'red', dark: 'red' }),
    neutral: virtualColor({ name: 'neutral', light: 'gray', dark: 'gray' }),
  },
  components: {
    Button: Button.extend({
      defaultProps: { fw: 600, radius: 'md' },
    }),
  },
});

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: { '--app-bottom-nav-h': '4.25rem' },
  light: { '--app-bg-subtle': 'var(--mantine-color-gray-0)' },
  dark: { '--app-bg-subtle': 'var(--mantine-color-dark-7)' },
});
```

### Color Scheme (Light / Dark / Auto)

- Sử dụng `useMantineColorScheme()` để đổi chế độ sáng/tối (xem mẫu chuẩn SSR-safe tại [ColorSchemeToggle.tsx](../../src/components/Layout/ColorSchemeToggle.tsx) và [ColorSchemeToggle.module.css](../../src/components/Layout/ColorSchemeToggle.module.css)).
- **Tránh Hydration Mismatch khi render theo color scheme (Mantine v9 + SSR)**: `MantineProvider` đọc `localStorage` đồng bộ trong lần render đầu trên client (ngay cả khi dùng `useComputedColorScheme('light', { getInitialValueInEffect: true })`, tùy chọn đó chỉ trì hoãn `matchMedia`, không trì hoãn giá trị đã lưu trong `localStorage`). Do đó, **không** rẽ nhánh JSX theo `colorScheme` hoặc `computedColorScheme` trong lần render đầu:
  - Với icon hoặc phần tử hiển thị khác nhau giữa Light/Dark: render cả 2 phần tử giống nhau trên server và client, sau đó ẩn/hiện thuần CSS bằng `@mixin dark` / `@mixin light` trong `*.module.css` (hoặc prop `lightHidden` / `darkHidden` của Mantine).
  - Với chuỗi văn bản động chỉ đọc được phía client (như nhãn `Tooltip` đổi theo trạng thái sáng/tối thực tế): dùng nhãn trung lập khi chưa mount và chỉ đổi theo `useComputedColorScheme('light', { getInitialValueInEffect: true })` sau khi `useMounted()` trả về `true`.
- Trong CSS Modules, dùng các biến semantic tự thích ứng Light/Dark của Mantine (`--mantine-color-body`, `--mantine-color-default`, `--mantine-color-default-border`, `--mantine-color-text`, `--mantine-color-dimmed`, `--app-bg-subtle`), hoặc `light-dark(var(--mantine-color-...), var(--mantine-color-...))` không chứa mã hex hay shade số trực tiếp.
- Tham khảo thêm hướng dẫn Next.js & Color Scheme tại [`https://mantine.dev/guides/next/`](https://mantine.dev/guides/next/) và [`https://mantine.dev/theming/color-schemes/`](https://mantine.dev/theming/color-schemes/).
- Khi dùng `@mantine/dropzone`, đặt `pointer-events: none;` vào class `.dropzoneInner` trong `*.module.css` thay vì `style={{ pointerEvents: 'none' }}`.

---

## 2. Hướng dẫn sử dụng Forms (`@mantine/form`)

> **NOTE**: `@mantine/form` đã được cài sẵn trong [package.json](../../package.json). Tài liệu gốc đầy đủ: [`https://mantine.dev/form/use-form/`](https://mantine.dev/form/use-form/).

### Chuẩn Mantine v9: `mode: 'uncontrolled'` + `form.key()`

- Ưu tiên `mode: 'uncontrolled'` để tránh re-render toàn form mỗi lần gõ phím.
- Mỗi input gắn `key={form.key('path')}` và `{...form.getInputProps('path')}`.
- Wrapper form luôn dùng `<Box component="form" onSubmit={form.onSubmit(...)}>` (tuân thủ rule không dùng raw HTML `<form>`).

```tsx
import { Box, Button, Checkbox, Group, PasswordInput, Stack, TextInput } from '@mantine/core';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';

interface LoginValues {
  email: string;
  password: string;
  rememberMe: boolean;
}

export function LoginForm({ onSubmit }: { onSubmit: (values: LoginValues) => Promise<void> }) {
  const form = useForm<LoginValues>({
    mode: 'uncontrolled',
    initialValues: {
      email: '',
      password: '',
      rememberMe: false,
    },
    validate: {
      email: isEmail('Email không hợp lệ'),
      password: isNotEmpty('Vui lòng nhập mật khẩu'),
    },
  });

  return (
    <Box component="form" onSubmit={form.onSubmit(onSubmit)} noValidate>
      <Stack gap="md">
        <TextInput
          withAsterisk
          label="Email"
          placeholder="you@example.com"
          key={form.key('email')}
          {...form.getInputProps('email')}
        />

        <PasswordInput
          withAsterisk
          label="Mật khẩu"
          key={form.key('password')}
          {...form.getInputProps('password')}
        />

        <Checkbox
          label="Ghi nhớ đăng nhập"
          key={form.key('rememberMe')}
          {...form.getInputProps('rememberMe', { type: 'checkbox' })}
        />

        <Group justify="flex-end" mt="xs">
          <Button type="submit" loading={form.submitting}>
            Đăng nhập
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}
```

### Các tính năng Form hay dùng & Nơi tra cứu trên `mantine.dev`

| Tính năng | API chính | Tài liệu `mantine.dev` |
|---|---|---|
| Built-in validators | `isNotEmpty`, `isEmail`, `hasLength`, `isInRange`, `matches` | [`/form/validators/`](https://mantine.dev/form/validators/) |
| Schema validation (Zod / Valibot) | `schemaResolver(schema, { sync: true })` | [`/form/schema-validation/`](https://mantine.dev/form/schema-validation/) |
| Lỗi từ Server Action / API | `form.setFieldError`, `form.setErrors`, `form.isDirty()`, `form.reset()` | [`/form/errors/`](https://mantine.dev/form/errors/) |
| Dynamic lists / Nested fields | `form.insertListItem`, `form.removeListItem`, `form.reorderListItem` | [`/form/nested/`](https://mantine.dev/form/nested/) |
| Chia nhỏ form nhiều tầng | `createFormContext<Values>()` (`FormProvider`, `useFormContext`) | [`/form/create-form-context/`](https://mantine.dev/form/create-form-context/) |
| Theo dõi giá trị ở uncontrolled mode | `form.watch('field', ({ value }) => ...)` hoặc `form.getValues()` | [`/form/values/`](https://mantine.dev/form/values/) |

---

## 3. Hướng dẫn sử dụng Hooks (`@mantine/hooks` `9.8.0`)

Package `@mantine/hooks` đã cài sẵn. Trước khi tự viết state helper hoặc `useEffect` lắng nghe DOM/window, kiểm tra bảng dưới đây hoặc tra [`https://mantine.dev/hooks/package/`](https://mantine.dev/hooks/package/):

| Nhóm | Hook tiêu biểu | Dùng khi nào |
|---|---|---|
| **State & UI** | `useDisclosure`, `useToggle`, `useListState`, `usePagination`, `useCounter` | Đóng/mở `Modal`/`Drawer`/`Popover`, quản lý mảng item, phân trang |
| **Responsive & DOM** | `useMediaQuery`, `useMatches` *(từ `@mantine/core`)*, `useClickOutside`, `useElementSize`, `useIntersection`, `useFocusTrap` | Kiểm tra breakpoint, click ngoài dropdown, đo kích thước/scroll vào viewport |
| **Timing** | `useDebouncedValue`, `useDebouncedCallback`, `useThrottledValue`, `useInterval` | Search input debounce, throttle scroll/resize |
| **Browser & Storage** | `useLocalStorage`, `useClipboard`, `useHotkeys`, `useDocumentTitle`, `useNetwork` | Lưu preference, nút copy, phím tắt bàn phím |

### 3 Pattern thực chiến hay dùng nhất

```tsx
// 1. Modal / Drawer với useDisclosure
import { Button, Modal, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';

function ModalExample() {
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <>
      <Modal opened={opened} onClose={close} title="Xác nhận">
        <Text size="sm">Nội dung hộp thoại</Text>
      </Modal>
      <Button onClick={open}>Mở hộp thoại</Button>
    </>
  );
}
```

```tsx
// 2. Search input với useDebouncedValue
import { useState } from 'react';
import { TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';

function SearchBox() {
  const [value, setValue] = useState('');
  const [debounced] = useDebouncedValue(value, 300);
  // Dùng `debounced` để gọi API / lọc danh sách
  return (
    <TextInput
      label="Tìm kiếm"
      value={value}
      onChange={(e) => setValue(e.currentTarget.value)}
    />
  );
}
```

```tsx
// 3. Responsive prop/giá trị theo breakpoint với useMatches
import { useMatches } from '@mantine/core'; // hoặc useMediaQuery từ @mantine/hooks

const columns = useMatches({ base: 1, sm: 2, lg: 4 });
```

---

## 4. Trạng thái Package mở rộng trong `package.json`

Các package đã cài sẵn: `@mantine/form`, `@mantine/dropzone`, `@mantine/modals`, `@mantine/notifications`, `@tabler/icons-react`, `@openmapvn/openmapvn-gl`. Chỉ chạy `yarn add` ở thư mục gốc khi tính năng thực sự cần package chưa có:

| Nhu cầu | Trạng thái / Lệnh cài đặt | Tích hợp bắt buộc | Tài liệu |
|---|---|---|---|
| **Icons** | Đã cài `@tabler/icons-react` | Thống nhất 1 thư viện icon toàn dự án; chỉnh size theo theme/rem | [`/guides/icons/`](https://mantine.dev/guides/icons/) |
| **Toast Notifications** | Đã cài `@mantine/notifications` | Đã import CSS trong `src/app/layout.tsx` và gắn `<Notifications />` trong `AppProviders` | [`/x/notifications/`](https://mantine.dev/x/notifications/) |
| **Confirm / Promise Modals** | Đã cài `@mantine/modals` | Đã bọc `<ModalsProvider>` trong `AppProviders`; gọi `modals.openConfirmModal` | [`/x/modals/`](https://mantine.dev/x/modals/) |
| **File Dropzone** | Đã cài `@mantine/dropzone` | Đã import `@mantine/dropzone/styles.css` trong `src/app/layout.tsx` | [`/x/dropzone/`](https://mantine.dev/x/dropzone/) |
| **Date / Time Pickers** | `yarn add @mantine/dates dayjs` | Import `@mantine/dates/styles.css` sau core CSS; bọc `<DatesProvider>` nếu cấu hình locale | [`/dates/getting-started/`](https://mantine.dev/dates/getting-started/) |
| **Charts** | `yarn add @mantine/charts recharts` | Import `@mantine/charts/styles.css` | [`/charts/getting-started/`](https://mantine.dev/charts/getting-started/) |
| **Command Palette (`Ctrl+K`)** | `yarn add @mantine/spotlight` | Import `@mantine/spotlight/styles.css` | [`/x/spotlight/`](https://mantine.dev/x/spotlight/) |
