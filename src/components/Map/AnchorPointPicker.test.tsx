import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, userEvent, waitFor } from '@test-utils';

vi.mock('./AnchorPointPickerMapDynamic', () => ({
  AnchorPointPickerMapDynamic: ({
    selectedPoint,
    onPickCoordinates,
  }: {
    selectedPoint: { lat: number; lng: number } | null;
    onPickCoordinates: (coords: { lat: number; lng: number }) => void;
  }) => (
    <div data-testid="mock-anchor-picker-map">
      <span data-testid="mock-map-coords">
        {selectedPoint
          ? `${selectedPoint.lat.toFixed(4)},${selectedPoint.lng.toFixed(4)}`
          : 'empty'}
      </span>
      <button type="button" onClick={() => onPickCoordinates({ lat: 21.0001, lng: 105.8425 })}>
        Chấm điểm Hà Nội
      </button>
      <button type="button" onClick={() => onPickCoordinates({ lat: 16.0544, lng: 108.2022 })}>
        Chấm điểm Đà Nẵng
      </button>
    </div>
  ),
}));

import { AnchorPointPicker } from './AnchorPointPicker';

describe('AnchorPointPicker', () => {
  const originalFetch = global.fetch;
  const originalGeolocation = navigator.geolocation;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
  });

  it('searches address via /api/geocode, selects a result, and saves the configured anchor point', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);

    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              label: 'Đại học Kinh tế Quốc dân, Hai Bà Trưng',
              displayName: 'Đại học Kinh tế Quốc dân, 207 Giải Phóng, Hai Bà Trưng, Hà Nội',
              lat: 21.00012,
              lng: 105.84251,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    render(<AnchorPointPicker initialValue={null} onSave={onSave} />);

    const searchInput = screen.getByLabelText(/Tìm địa chỉ hoặc tên trường/i);
    await user.type(searchInput, 'Kinh tế Quốc dân');
    await user.click(screen.getByRole('button', { name: /Tìm địa chỉ/i }));

    const resultButton = await screen.findByRole('button', {
      name: /Đại học Kinh tế Quốc dân, Hai Bà Trưng/i,
    });
    await user.click(resultButton);

    expect(screen.getByTestId('mock-map-coords')).toHaveTextContent('21.0001,105.8425');
    const labelInput = screen.getByLabelText(/Tên hiển thị điểm neo/i) as HTMLInputElement;
    expect(labelInput.value).toBe('Đại học Kinh tế Quốc dân, Hai Bà Trưng');

    await user.click(screen.getByRole('button', { name: /Lưu điểm neo/i }));

    expect(onSave).toHaveBeenCalledWith({
      label: 'Đại học Kinh tế Quốc dân, Hai Bà Trưng',
      lat: 21.00012,
      lng: 105.84251,
    });
  });

  it('falls back smoothly when /api/geocode fails so user can still pin on map and enter label manually', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);

    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Dịch vụ tìm địa chỉ đang quá tải.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;

    render(<AnchorPointPicker initialValue={null} onSave={onSave} />);

    await user.type(screen.getByLabelText(/Tìm địa chỉ hoặc tên trường/i), 'Cầu Giấy');
    await user.click(screen.getByRole('button', { name: /Tìm địa chỉ/i }));

    expect(await screen.findByText(/Dịch vụ tìm địa chỉ đang quá tải/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chấm điểm Hà Nội' }));
    const labelInput = screen.getByLabelText(/Tên hiển thị điểm neo/i);
    await user.type(labelInput, 'Phòng trọ Ngõ Tự Do');
    await user.click(screen.getByRole('button', { name: /Lưu điểm neo/i }));

    expect(onSave).toHaveBeenCalledWith({
      label: 'Phòng trọ Ngõ Tự Do',
      lat: 21.0001,
      lng: 105.8425,
    });
  });

  it('auto-fills label from reverse geocoding on map pick, but does not overwrite a user-edited label when reverse response resolves late', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);

    let resolveReverse!: (res: Response) => void;
    const reversePromise = new Promise<Response>((resolve) => {
      resolveReverse = resolve;
    });

    global.fetch = vi.fn().mockReturnValue(reversePromise) as unknown as typeof fetch;

    render(<AnchorPointPicker initialValue={null} onSave={onSave} />);

    await user.click(screen.getByRole('button', { name: 'Chấm điểm Hà Nội' }));

    const labelInput = screen.getByLabelText(/Tên hiển thị điểm neo/i) as HTMLInputElement;
    await user.type(labelInput, 'Phòng trọ của mình');

    resolveReverse(
      new Response(
        JSON.stringify({
          result: {
            label: '207 Giải Phóng, Hai Bà Trưng',
            displayName: '207 Giải Phóng, Hai Bà Trưng, Hà Nội',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
    expect(labelInput.value).toBe('Phòng trọ của mình');
  });

  it('auto-fills reverse geocoded label when user has not edited label, shows soft warning outside Hanoi, and supports GPS + clear', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(true);
    const onClear = vi.fn().mockResolvedValue(true);

    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          result: {
            label: 'Hải Châu, Đà Nẵng',
            displayName: 'Hải Châu, Đà Nẵng, Việt Nam',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 21.0368,
              longitude: 105.7825,
              accuracy: 25,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition);
        }),
      },
    });

    render(
      <AnchorPointPicker
        initialValue={{ label: 'Điểm neo cũ', lat: 21.0056, lng: 105.8431 }}
        onSave={onSave}
        onClear={onClear}
      />
    );

    // Clear label to test auto-fill from reverse geocoding on pin pick outside Hanoi
    const labelInput = screen.getByLabelText(/Tên hiển thị điểm neo/i) as HTMLInputElement;
    await user.clear(labelInput);
    await user.click(screen.getByRole('button', { name: 'Chấm điểm Đà Nẵng' }));

    await waitFor(() => {
      expect(labelInput.value).toBe('Hải Châu, Đà Nẵng');
    });
    expect(screen.getByText(/nằm ngoài khu vực Hà Nội/i)).toBeInTheDocument();

    // Still allows saving outside Hanoi (soft warning only)
    await user.click(screen.getByRole('button', { name: /Lưu điểm neo/i }));
    expect(onSave).toHaveBeenCalledWith({
      label: 'Hải Châu, Đà Nẵng',
      lat: 16.0544,
      lng: 108.2022,
    });

    // Supports GPS pick
    await user.click(screen.getByRole('button', { name: /Lấy vị trí GPS hiện tại/i }));
    expect(screen.getByTestId('mock-map-coords')).toHaveTextContent('21.0368,105.7825');

    // Supports clearing anchor
    await user.click(screen.getByRole('button', { name: /Xóa điểm neo/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
