import { render, screen, userEvent } from '@test-utils';
import { describe, expect, it, vi } from 'vitest';
import GlobalError from './error';

describe('GlobalError (src/app/error.tsx)', () => {
  it('masks raw SQL / database timeout errors and triggers reset when clicking retry', async () => {
    const user = userEvent.setup();
    const reset = vi.fn();
    const dbError = Object.assign(
      new Error(
        'Failed query: select "id" from "profiles" where "profiles"."id" = $1 limit $2 params: abc,1 (canceling statement due to statement timeout)'
      ),
      { digest: '4190420357' }
    );

    render(<GlobalError error={dbError} reset={reset} />);

    expect(screen.queryByText(/Failed query/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/select "id"/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Hệ thống đang bận hoặc kết nối cơ sở dữ liệu bị gián đoạn/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thử lại/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('shows generic friendly fallback for unexpected internal errors without leaking raw text', () => {
    const internalError = new Error('TypeError: Cannot read properties of undefined (reading foo)');

    render(<GlobalError error={internalError} reset={vi.fn()} />);

    expect(screen.queryByText(/Cannot read properties/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Hệ thống gặp lỗi khi tải trang\. Vui lòng thử lại sau giây lát\./i)
    ).toBeInTheDocument();
  });
});
