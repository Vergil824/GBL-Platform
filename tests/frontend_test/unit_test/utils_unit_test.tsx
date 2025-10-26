import { cn } from '@/lib/utils';

describe('cn utility', () => {
  it('merges conditional class names while removing duplicates', () => {
    const result = cn('btn', null, undefined, 'px-2', 'px-4', { hidden: false, 'text-base': true });
    expect(result).toBe('btn px-4 text-base');
  });

  it('returns empty string when all inputs are falsy', () => {
    expect(cn(null, false, undefined, '')).toBe('');
  });
});
