# Testing & Toolchain (Next.js 16 + Vitest)

Tài liệu này mô tả chuẩn viết test và bộ lệnh kiểm tra chất lượng ở thư mục gốc dự án ([package.json](../../package.json)).

---

## 1. Testing với Vitest & `@test-utils`

Mọi component Mantine đều yêu cầu `<MantineProvider>`. Do đó trong test component **bắt buộc** import `render`, `screen`, `userEvent` từ `@test-utils` ([test-utils/index.ts](../../test-utils/index.ts)), **không** import `render` trực tiếp từ `@testing-library/react`.

File [test-utils/render.tsx](../../test-utils/render.tsx) đã tự bọc `<MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">` (`env="test"` tắt transition/animation để test ổn định và nhanh hơn).

### Ví dụ viết test tương tác chuẩn

```tsx
import { render, screen, userEvent } from '@test-utils';
import { LoginForm } from './LoginForm';

describe('LoginForm', () => {
  it('hiển thị lỗi validation khi submit email không hợp lệ', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<LoginForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText(/email/i), 'invalid-email');
    await user.click(screen.getByRole('button', { name: /đăng nhập/i }));

    expect(screen.getByText('Email không hợp lệ')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
```

### Lưu ý môi trường Test (`vitest.setup.mjs` & `vitest.config.ts`)

- Đã mock sẵn `window.matchMedia`, `ResizeObserver`, `HTMLElement.prototype.scrollIntoView`, `window.getComputedStyle` và `server-only` trong [vitest.setup.mjs](../../vitest.setup.mjs).
- Khi test `Modal`, `Drawer`, `Menu`, `Popover`, hoặc `Select` (dùng Portal render vào `document.body`), dùng `screen.getBy...` hoặc `within(document.body)` thay vì query giới hạn trong `container`.
- Tham khảo thêm hướng dẫn test của Mantine tại [`https://mantine.dev/guides/vitest/`](https://mantine.dev/guides/vitest/).

---

## 2. Toolchain & Scripts trong `package.json`

Chạy các lệnh sau từ thư mục gốc repository (hoặc thay `yarn` bằng `node .yarn/releases/yarn-4.18.1.cjs`):

| Lệnh | Tác dụng |
|---|---|
| `yarn dev` | Khởi động Next.js dev server với Turbopack (`next dev --turbopack`) |
| `yarn build` | Build production Next.js (`next build`) — chạy được offline không cần `.env.local` |
| `yarn start` | Chạy bản build production (`next start`) |
| `yarn typecheck` | Kiểm tra kiểu TypeScript toàn dự án (`tsc --noEmit`) |
| `yarn lint` | Kiểm tra ESLint theo [eslint.config.mjs](../../eslint.config.mjs) (`eslint-config-next`) |
| `yarn stylelint` | Kiểm tra toàn bộ `src/**/*.css` theo [.stylelintrc.json](../../.stylelintrc.json) (cấm hex/`rgb()`/`hsl()`) |
| `yarn ui:lint` | Chạy [scripts/check-ui-rules.mjs](../../scripts/check-ui-rules.mjs) kiểm tra Semantic Colors, cấm `bd`/`bdrs`/`style={{}}`, cấm raw HTML và non-semantic `onClick` |
| `yarn format:check` | Kiểm tra định dạng Prettier trên `src/**/*.{ts,tsx,css}` |
| `yarn format:write` | Tự động định dạng lại code với Prettier |
| `yarn vitest` | Chạy toàn bộ unit, DAL, Server Action, Route Handler & UI tests (`vitest run`) |
| `yarn db:generate` | Sinh SQL migration mới từ Drizzle schema (`drizzle-kit generate`) |
| `yarn db:migrate` | Áp dụng migrations trong `drizzle/` lên Supabase PostgreSQL (`DIRECT_URL`) |
| `yarn db:seed` | Chạy idempotent seed dữ liệu mẫu và tài khoản demo (`tsx src/server/db/seed.ts`) |
| `yarn test` | Pipeline kiểm tra đầy đủ: `typecheck` -> `lint` -> `stylelint` -> `ui:lint` -> `vitest` -> `build` |
