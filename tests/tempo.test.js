import { formatarCompleto, formatarMinutos } from '../src/lib/tempo.js';

test('formatarCompleto em Brasília dd/mm/aaaa HH:mm', () => {
  expect(formatarCompleto('2027-01-01T02:30:00Z')).toBe('31/12/2026 23:30');
  expect(formatarCompleto(null)).toBe('');
});
test('formatarMinutos', () => {
  expect(formatarMinutos(130)).toBe('2h10');
  expect(formatarMinutos(45)).toBe('45 min');
  expect(formatarMinutos(null)).toBe('—');
});
