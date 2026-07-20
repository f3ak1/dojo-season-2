import { describe, it, expect } from 'vitest';
import { formatJPY, formatLocalCurrency, formatNumber } from './format';

describe('format utilities', () => {
  describe('formatJPY', () => {
    it('formats numbers correctly as JPY currency', () => {
      // In node/jsdom environment JPY formatted string might contain non-breaking spaces or differ slightly, 
      // but usually contains '¥' or '￥' and standard comma separation.
      expect(formatJPY(123456)).toContain('123,456');
      expect(formatJPY(123456)).toMatch(/[¥￥]/);
    });

    it('returns ¥0 for null or undefined values', () => {
      expect(formatJPY(null)).toBe('¥0');
      expect(formatJPY(undefined)).toBe('¥0');
    });
  });

  describe('formatLocalCurrency', () => {
    it('formats USD correctly', () => {
      const usdVal = formatLocalCurrency(1234.56, 'USD');
      expect(usdVal).toContain('1,234.56');
      expect(usdVal).toContain('$');
    });

    it('formats JPY correctly', () => {
      const jpyVal = formatLocalCurrency(123456, 'JPY');
      expect(jpyVal).toContain('123,456');
      expect(jpyVal).toMatch(/[¥￥]/);
    });

    it('returns default for null or undefined', () => {
      expect(formatLocalCurrency(null, 'USD')).toBe('0.00');
    });
  });

  describe('formatNumber', () => {
    it('formats numbers with default decimals', () => {
      expect(formatNumber(12345.67)).toBe('12,346');
    });

    it('formats numbers with custom decimals', () => {
      expect(formatNumber(12345.6789, 2)).toBe('12,345.68');
    });

    it('returns 0 for null or undefined', () => {
      expect(formatNumber(null)).toBe('0');
      expect(formatNumber(undefined)).toBe('0');
    });
  });
});
