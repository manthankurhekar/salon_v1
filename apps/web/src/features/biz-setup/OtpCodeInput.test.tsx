import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OtpCodeInput } from './OtpCodeInput';

function Harness({ onComplete }: { onComplete: (code: string) => void }) {
  const [code, setCode] = useState('');
  return <OtpCodeInput value={code} onChange={setCode} onComplete={onComplete} />;
}

describe('OtpCodeInput (single input)', () => {
  it('adds digits one by one and calls onComplete once at 6', () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement;
    let typed = '';
    for (const d of '72191') {
      typed += d;
      fireEvent.change(input, { target: { value: typed } });
    }
    expect(input.value).toBe('72191');
    expect(done).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '721911' } });
    expect(done).toHaveBeenCalledWith('721911');
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('keeps only digits and at most 6 of them (paste "721 911x")', () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '721 911x99' } });
    expect(input.value).toBe('721911');
    expect(done).toHaveBeenCalledWith('721911');
  });

  it('Backspace (shorter value) removes the last digit', () => {
    render(<Harness onComplete={() => {}} />);
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.change(input, { target: { value: '12' } });
    expect(input.value).toBe('12');
  });
});
