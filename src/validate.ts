// The field rules of a CV request (spec §4). The result never echoes a value: only the
// names of the fields that break a rule.

export const reasons = ['open-position', 'consulting', 'talent-search', 'other'] as const;
export const languages = ['it', 'en'] as const;

export type Reason = (typeof reasons)[number];
export type Language = (typeof languages)[number];

export interface CvRequest {
  name: string;
  email: string;
  reason: Reason;
  message: string;
  company: string | null;
  role: string | null;
  link: string | null;
  lang: Language;
}

export type Validation = { ok: true; value: CvRequest } | { ok: false; invalid: string[] };

// Control characters: none in a one-line field; a message may hold line breaks and tabs.
const controlCharacters = /\p{Cc}/u;
const controlCharactersButBreaks = /[^\P{Cc}\t\n\r]/u;
// The embedding, override and isolate controls turn text around where it is shown: a name
// could read differently in the notice's subject and on the admin page. The joiners that
// emoji and some scripts need stay allowed.
const bidiControls = /[\u202A-\u202E\u2066-\u2069]/u;

const graphemes = new Intl.Segmenter();

/** Length in characters as a person counts them, not in UTF-16 code units. */
function length(value: string): number {
  return Array.from(graphemes.segment(value)).length;
}

function oneLine(value: unknown, min: number, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  const size = length(trimmed);
  if (size < min || size > max || controlCharacters.test(trimmed) || bidiControls.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/** An optional one-line field: absent, null or blank all mean "not given". */
function optional(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return oneLine(value, 1, max);
}

// Characters that quote, group or separate addresses: a plain address needs none of them,
// and the notice's Reply-To must hold exactly one address.
const addressSyntax = /[\s<>()[\]\\,;:"]/u;

function email(value: unknown): string | undefined {
  const address = oneLine(value, 3, 254);
  if (address === undefined || addressSyntax.test(address)) return undefined;
  const parts = address.split('@');
  if (parts.length !== 2) return undefined;
  const [local = '', domain = ''] = parts;
  const dot = domain.indexOf('.');
  if (local === '' || dot <= 0 || domain.endsWith('.')) return undefined;
  return address;
}

function message(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  const size = length(trimmed);
  if (
    size < 20 ||
    size > 2000 ||
    controlCharactersButBreaks.test(trimmed) ||
    bidiControls.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}

function link(value: unknown): string | null | undefined {
  const url = optional(value, 500);
  if (url === null || url === undefined) return url;
  return URL.parse(url)?.protocol === 'https:' ? url : undefined;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.find((option) => option === value);
}

export function validateRequest(body: Record<string, unknown>): Validation {
  const fields = {
    name: oneLine(body['name'], 2, 100),
    email: email(body['email']),
    reason: oneOf(body['reason'], reasons),
    message: message(body['message']),
    company: optional(body['company'], 100),
    role: optional(body['role'], 100),
    link: link(body['link']),
    consent: body['consent'] === true ? true : undefined,
    lang: oneOf(body['lang'], languages)
  };
  const invalid = Object.entries(fields)
    .filter(([, value]) => value === undefined)
    .map(([field]) => field);
  const { name, email: address, reason, message: text, company, role, link: url, lang } = fields;
  if (
    invalid.length > 0 ||
    name === undefined ||
    address === undefined ||
    reason === undefined ||
    text === undefined ||
    company === undefined ||
    role === undefined ||
    url === undefined ||
    lang === undefined
  ) {
    return { ok: false, invalid };
  }
  return {
    ok: true,
    value: { name, email: address, reason, message: text, company, role, link: url, lang }
  };
}
