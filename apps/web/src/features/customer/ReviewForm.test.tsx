import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/auth/sessionStore';
import { ReviewForm } from './ReviewForm';

function renderForm() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ReviewForm bookingId="b1" />
    </QueryClientProvider>,
  );
}

function mockFetch(status = 201) {
  const fn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    new Response(JSON.stringify({ id: 'r1', rating: 4, text: 'Nice', authorName: 'A', createdAt: '2026-12-19T10:00:00.000Z' }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('ReviewForm', () => {
  afterEach(() => {
    sessionStore.reset();
  });

  it('asks for a star before sending', () => {
    const fetchMock = mockFetch();
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Tap a star');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('marks the chosen star and posts rating + trimmed text', async () => {
    const fetchMock = mockFetch();
    renderForm();

    const four = screen.getByRole('button', { name: '4 stars' });
    fireEvent.click(four);
    expect(four).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '5 stars' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Nice cut  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send review' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/me/bookings/b1/review');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ rating: 4, text: 'Nice cut' });
  });

  it('leaves out empty text', async () => {
    const fetchMock = mockFetch();
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: '1 star' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ rating: 1 });
  });
});
