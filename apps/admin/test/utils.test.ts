import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classNames, conditionalClass, mergeClasses } from '../src/utils/classNames.ts';
import { capitalize, formatCurrency, formatKBM, formatNumber, truncateText } from '../src/utils/formatters.ts';

test('formats money and numbers', () => {
  assert.equal(formatCurrency(1234.5), '$1,234.50');
  assert.equal(formatNumber(1234567), '1,234,567');
});

test('shortens large numbers to K and M', () => {
  assert.equal(formatKBM(999), '999');
  assert.equal(formatKBM(1500), '1.5K');
  assert.equal(formatKBM(2_000_000), '2.0M');
});

test('formats text', () => {
  assert.equal(capitalize('domrov'), 'Domrov');
  assert.equal(truncateText('domrov', 3), 'dom...');
  assert.equal(truncateText('dom', 3), 'dom');
});

test('builds class names', () => {
  assert.equal(classNames('a', false, undefined, null, 'b'), 'a b');
  assert.equal(conditionalClass(false, 'on'), '');
  assert.equal(mergeClasses('base', 'extra'), 'base extra');
});
