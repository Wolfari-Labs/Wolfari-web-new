/** A short code people type or paste: how long it is, and how to read what they entered. */
export interface CodeKind {
  length: number;
  /** Draw a dash after this many characters. */
  split?: number;
  /** Letters as well as digits: decides which keyboard a phone shows. */
  letters: boolean;
  /** Keep only what can be part of the code. */
  clean: (text: string) => string;
  /** The code inside a pasted message or link; '' when there is none. */
  find: (text: string) => string;
}

/** Vietnamese keyboards turn S, F, R, X, J and W into marks; these are the keys behind them. */
const MARKS: Record<string, string> = {
  '\u0301': 'S',
  '\u0300': 'F',
  '\u0309': 'R',
  '\u0303': 'X',
  '\u0323': 'J',
  '\u0306': 'W',
  '\u031b': 'W',
};

/** Codes never contain O, I or L, so the server reads them as 0 and 1. Show that right away. */
const cleanInvite = (text: string) =>
  text
    .toUpperCase()
    .replace(/Đ/g, 'DD')
    .normalize('NFD')
    .replace(/([AEO])\u0302/g, '$1$1')
    .replace(/[\u0300-\u036f]/g, (mark) => MARKS[mark] ?? '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/[^A-Z0-9]/g, '');

function findInvite(text: string) {
  const found =
    /code=([a-z0-9]{4}-?[a-z0-9]{4})(?![a-z0-9])/i.exec(text) ??
    /(?:^|[^a-z0-9])([a-z0-9]{4}-[a-z0-9]{4})(?![a-z0-9])/i.exec(text) ??
    /(?:^|[^A-Za-z0-9])([A-Z0-9]{8})(?![A-Za-z0-9])/.exec(text);
  if (found) return cleanInvite(found[1] ?? '');
  // Nothing but the code, written with spaces or in small letters.
  const whole = cleanInvite(text);
  return text.trim().length < 12 && whole.length === 8 ? whole : '';
}

/** The 8-character code of a trip invitation, shown as ABCD-EFGH. */
export const INVITE_CODE: CodeKind = {
  length: 8,
  split: 4,
  letters: true,
  clean: cleanInvite,
  find: findInvite,
};

/** The 6 digits Wolfari sends by email. */
export const EMAIL_CODE: CodeKind = {
  length: 6,
  letters: false,
  clean: (text) => text.replace(/\D/g, ''),
  find: (text) => {
    const found = /(?:^|\D)(\d{3})[ \u00a0-]?(\d{3})(?!\d)/.exec(text);
    return found ? `${found[1]}${found[2]}` : '';
  },
};

/** How a code is written for people: ABCD-EFGH. */
export const writeCode = (code: string, { split }: CodeKind) =>
  split && code.length > split ? `${code.slice(0, split)}-${code.slice(split)}` : code;
