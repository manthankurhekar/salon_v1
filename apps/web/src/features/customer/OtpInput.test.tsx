import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cleanCode, OtpInput } from './OtpInput';

function Harness({ onComplete }: { onComplete?: (code: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <>
      <OtpInput value={value} onChange={setValue} onComplete={onComplete} />
      <output data-testid="value">{value}</output>
    </>
  );
}

const boxes = () => screen.getAllByRole('textbox');
const value = () => screen.getByTestId('value').textContent;

describe('OtpInput', () => {
  it('has 6 numeric boxes; the first one accepts SMS autofill', () => {
    render(<Harness />);
    expect(boxes()).toHaveLength(6);
    expect(boxes()[0]).toHaveAttribute('autocomplete', 'one-time-code');
    expect(boxes()[0]).toHaveAttribute('inputmode', 'numeric');
  });

  it('typing moves to the next box and ignores letters', () => {
    render(<Harness />);
    fireEvent.change(boxes()[0]!, { target: { value: '4' } });
    expect(value()).toBe('4');
    expect(boxes()[1]).toHaveFocus();
    fireEvent.change(boxes()[1]!, { target: { value: 'x' } });
    expect(value()).toBe('4');
    fireEvent.change(boxes()[1]!, { target: { value: '2' } });
    expect(value()).toBe('42');
    expect(boxes()[2]).toHaveFocus();
  });

  it('pasting a code fills every box and calls onComplete once', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.paste(boxes()[0]!, { clipboardData: { getData: () => ' 12-34 56 ' } });
    expect(value()).toBe('123456');
    expect(boxes().map((b) => (b as HTMLInputElement).value)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('autofill of the whole code into the first box works too', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.change(boxes()[0]!, { target: { value: '987654' } });
    expect(value()).toBe('987654');
    expect(onComplete).toHaveBeenCalledWith('987654');
  });

  it('Backspace on an empty box clears the one before and moves back', () => {
    render(<Harness />);
    fireEvent.change(boxes()[0]!, { target: { value: '1' } });
    fireEvent.change(boxes()[1]!, { target: { value: '2' } });
    expect(boxes()[2]).toHaveFocus();
    fireEvent.keyDown(boxes()[2]!, { key: 'Backspace' });
    expect(value()).toBe('1');
    expect(boxes()[1]).toHaveFocus();
  });

  it('typing the same digit again over a filled box still moves on (key handled directly)', () => {
    render(<Harness />);
    fireEvent.keyDown(boxes()[0]!, { key: '1' });
    fireEvent.keyDown(boxes()[1]!, { key: '1' });
    expect(value()).toBe('11');
    // go back to box 1 (it shows "1") and type "1" again: same code, focus moves on
    fireEvent.keyDown(boxes()[0]!, { key: '1' });
    expect(value()).toBe('11');
    expect(boxes()[1]).toHaveFocus();
    // fix one digit in the middle: the others stay
    fireEvent.keyDown(boxes()[1]!, { key: '7' });
    expect(value()).toBe('17');
  });

  it('cleanCode keeps at most 6 digits', () => {
    expect(cleanCode('12 34 56 78')).toBe('123456');
    expect(cleanCode('abc')).toBe('');
  });
});
