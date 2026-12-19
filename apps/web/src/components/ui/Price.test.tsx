import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Price } from './Price';

describe('Price', () => {
  it('renders 845000 paise as ₹8,450', () => {
    render(<Price paise={845000} />);
    expect(screen.getByText('₹8,450')).toBeInTheDocument();
  });

  it('uses Indian digit grouping for lakhs', () => {
    render(<Price paise={12345600} />);
    expect(screen.getByText('₹1,23,456')).toBeInTheDocument();
  });

  it('shows paise only when there are some', () => {
    render(<Price paise={59950} />);
    expect(screen.getByText('₹599.50')).toBeInTheDocument();
  });
});
