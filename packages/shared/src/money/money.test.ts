import { describe, it, expect } from 'vitest';
import {
  toMinor,
  fromMinor,
  add,
  sub,
  format,
  assertMinorUnit,
} from './index.js';

describe('money utilities', () => {
  describe('toMinor', () => {
    it('converts 10.5 to 1050', () => {
      expect(toMinor(10.5)).toBe(1050);
    });

    it('converts 0 to 0', () => {
      expect(toMinor(0)).toBe(0);
    });

    it('converts 100 to 10000', () => {
      expect(toMinor(100)).toBe(10000);
    });

    it('handles floating point imprecision gracefully (0.1 + 0.2)', () => {
      // 0.1 + 0.2 = 0.30000000000000004 in JS, should round to 30
      expect(toMinor(0.1 + 0.2)).toBe(30);
    });

    it('converts 999.99 to 99999', () => {
      expect(toMinor(999.99)).toBe(99999);
    });

    it('supports custom decimals', () => {
      expect(toMinor(10, 0)).toBe(10);
      expect(toMinor(10, 3)).toBe(10000);
    });

    it('throws on non-finite input', () => {
      expect(() => toMinor(Infinity)).toThrow();
      expect(() => toMinor(NaN)).toThrow();
    });
  });

  describe('fromMinor', () => {
    it('converts 1050 to 10.5', () => {
      expect(fromMinor(1050)).toBe(10.5);
    });

    it('converts 0 to 0', () => {
      expect(fromMinor(0)).toBe(0);
    });

    it('throws on non-integer', () => {
      expect(() => fromMinor(10.5)).toThrow();
    });
  });

  describe('add', () => {
    it('adds 1050 + 500 = 1550', () => {
      expect(add(1050, 500)).toBe(1550);
    });

    it('adds 0 + 0 = 0', () => {
      expect(add(0, 0)).toBe(0);
    });

    it('throws on non-integer input', () => {
      expect(() => add(10.5, 500)).toThrow();
    });
  });

  describe('sub', () => {
    it('subtracts 1050 - 500 = 550', () => {
      expect(sub(1050, 500)).toBe(550);
    });

    it('throws on non-integer input', () => {
      expect(() => sub(1050, 0.5)).toThrow();
    });
  });

  describe('assertMinorUnit', () => {
    it('passes for valid minor unit 1050', () => {
      expect(() => assertMinorUnit(1050)).not.toThrow();
    });

    it('passes for 0', () => {
      expect(() => assertMinorUnit(0)).not.toThrow();
    });

    it('throws for float 10.5', () => {
      expect(() => assertMinorUnit(10.5)).toThrow(/integer/);
    });

    it('throws for negative -1', () => {
      expect(() => assertMinorUnit(-1)).toThrow(/>= 0/);
    });

    it('throws for NaN', () => {
      expect(() => assertMinorUnit(NaN)).toThrow();
    });

    it('includes field name in error', () => {
      expect(() => assertMinorUnit(10.5, 'amount')).toThrow(/amount/);
    });
  });

  describe('format', () => {
    it('returns a formatted currency string for 50000', () => {
      const result = format(50000);
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
      // Should contain the amount "500"
      expect(result).toMatch(/500/);
    });

    it('formats 0 as currency', () => {
      const result = format(0);
      expect(typeof result).toBe('string');
    });

    it('throws for non-integer', () => {
      expect(() => format(10.5)).toThrow();
    });
  });
});
