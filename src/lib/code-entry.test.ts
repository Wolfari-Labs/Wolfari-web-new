import { describe, expect, it } from 'vitest';
import { EMAIL_CODE, INVITE_CODE, writeCode } from './code-entry';

describe('invite codes', () => {
  it('reads what people type the way the server does', () => {
    expect(INVITE_CODE.clean('k7pq-4m2x')).toBe('K7PQ4M2X');
    // Codes have no O, I or L: they are the digits 0 and 1.
    expect(INVITE_CODE.clean('O1IL-ABCD')).toBe('0111ABCD');
  });

  it('undoes the marks a Vietnamese keyboard puts on letters', () => {
    // Typed A S, D D, A A, A W, E F.
    expect(INVITE_CODE.clean('á')).toBe('AS');
    expect(INVITE_CODE.clean('đ')).toBe('DD');
    expect(INVITE_CODE.clean('â')).toBe('AA');
    expect(INVITE_CODE.clean('ă')).toBe('AW');
    expect(INVITE_CODE.clean('è')).toBe('EF');
  });

  it.each([
    ['https://wolfari.app/invitations#code=K7PQ-4M2X', 'K7PQ4M2X'],
    ['Vào chuyến Đà Lạt nhé, mã là K7PQ-4M2X, trước tối nay', 'K7PQ4M2X'],
    ['Mã: K7PQ4M2X', 'K7PQ4M2X'],
    [' k7pq 4m2x ', 'K7PQ4M2X'],
    ['Tối nay mình gửi mã sau', ''],
    ['K7PQ-4M', ''],
  ])('finds the code in "%s"', (text, code) => {
    expect(INVITE_CODE.find(text)).toBe(code);
  });

  it('writes the code with its dash', () => {
    expect(writeCode('K7PQ4M2X', INVITE_CODE)).toBe('K7PQ-4M2X');
    expect(writeCode('K7P', INVITE_CODE)).toBe('K7P');
    expect(writeCode('482913', EMAIL_CODE)).toBe('482913');
  });
});

describe('email codes', () => {
  it('keeps digits only and finds the six in a message', () => {
    expect(EMAIL_CODE.clean('12a3')).toBe('123');
    expect(EMAIL_CODE.find('Mã xác minh Wolfari của bạn là 482913.')).toBe('482913');
    expect(EMAIL_CODE.find('482 913')).toBe('482913');
    expect(EMAIL_CODE.find('Gửi ngày 24/12/2026, lúc 09:15')).toBe('');
    expect(EMAIL_CODE.find('Đơn 1234567890')).toBe('');
  });
});
