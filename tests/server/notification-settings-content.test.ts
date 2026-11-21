// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  checkContent,
  interpolate,
  variablesIn,
} from '../../server/notification-settings/content.js';

const names = new Set(['type', 'number', 'submitter']);
const reasons = (title: string, body: string) =>
  checkContent({ title, body }, names).map(
    (item) => `${item.field}:${item.reason}`,
  );

describe('the words of a notification', () => {
  it('accepts plain text with known variables', () => {
    expect(
      reasons('Cần duyệt: {{type}} {{number}}', '{{submitter}} gửi {{type}}.'),
    ).toEqual([]);
  });

  it('refuses what cannot be sent as written', () => {
    expect(reasons('', ' ')).toEqual(['title:EMPTY', 'body:EMPTY']);
    expect(reasons('x'.repeat(121), 'y'.repeat(1001))).toEqual([
      'title:TOO_LONG',
      'body:TOO_LONG',
    ]);
    expect(reasons('a\nb', 'a\nb')).toEqual(['title:MULTILINE']);
    expect(reasons('{{numbr}}', '{{ type }}')).toEqual([
      'title:UNKNOWN_VARIABLE',
      'body:BROKEN_BRACES',
    ]);
    expect(reasons('{{type', 'type}}')).toEqual([
      'title:BROKEN_BRACES',
      'body:BROKEN_BRACES',
    ]);
    expect(reasons('<b>x</b>', 'a &amp; b')).toEqual([
      'title:HTML_NOT_ALLOWED',
      'body:HTML_NOT_ALLOWED',
    ]);
    expect(reasons('Xem www.example.vn', 'Mở https://x.test')).toEqual([
      'title:LINK_NOT_ALLOWED',
      'body:LINK_NOT_ALLOWED',
    ]);
  });

  it('counts characters, not UTF-16 units', () => {
    expect(reasons('ữ'.repeat(120), 'ok')).toEqual([]);
  });

  it('fills variables without running anything', () => {
    expect(
      interpolate('{{type}} {{number}} {{missing}}', {
        type: 'Phiếu',
        number: '<b>1</b>',
      }),
    ).toBe('Phiếu <b>1</b> ');
    expect(variablesIn('{{a}} {{b}} {{a}}')).toEqual(['a', 'b']);
  });
});
