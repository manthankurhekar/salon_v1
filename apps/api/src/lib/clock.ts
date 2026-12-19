/** Single source of "now" so tests can freeze time: vi.spyOn(clock, 'now').mockReturnValue(...) */
export const clock = {
  now(): Date {
    return new Date();
  },
};
