import type { AutofillProfile } from '../lib/types';

type TextField = HTMLInputElement | HTMLTextAreaElement;

interface FieldRule {
  keywords: string[];
  /** Words that mean the field asks for something else, e.g. "company name" for a person's name. */
  exclude?: string[];
  value?: string;
  textareaOnly?: boolean;
}

/** Setting `value` on other types either throws (file) or makes no sense (password, date). */
const FILLABLE_TYPES = new Set(['text', 'email', 'tel', 'url', 'search']);

/** "firstName", "first_name" and "First-Name*" all become " first name ". */
function normalize(value: string) {
  const words = value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}]+/gu, ' ')
    .trim();
  return ` ${words} `;
}

function fieldKey(field: TextField) {
  const labelledBy = (field.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => (id ? document.getElementById(id)?.textContent : ''));
  return normalize(
    [
      field.id,
      field.name,
      field.placeholder,
      field.getAttribute('aria-label'),
      field.getAttribute('autocomplete'),
      ...Array.from(field.labels ?? [], (label) => label.textContent),
      ...labelledBy,
    ].join(' '),
  );
}

const hasWord = (key: string, words: string[] = []) =>
  words.some((word) => key.includes(` ${word} `));

/** Only visible, empty fields: hidden ones could collect details the user never sees being sent. */
function isFillable(field: TextField) {
  if (field.tagName === 'INPUT' && !FILLABLE_TYPES.has(field.type)) return false;
  if (field.disabled || field.readOnly || field.value.trim()) return false;
  return field.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
}

function setFieldValue(field: TextField, value: string) {
  const prototype =
    field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  field.focus();
  // React replaces `value` on the element and ignores changes made through it.
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

function buildRules(profile: AutofillProfile): FieldRule[] {
  return [
    { keywords: ['email', 'e mail'], value: profile.email },
    { keywords: ['first name', 'firstname', 'fname', 'given name'], value: profile.firstName },
    {
      keywords: ['last name', 'lastname', 'lname', 'family name', 'surname'],
      value: profile.lastName,
    },
    {
      keywords: ['full name', 'fullname', 'name'],
      exclude: [
        ...['first', 'last', 'middle', 'given', 'family', 'maiden', 'nick', 'preferred', 'user'],
        ...['company', 'employer', 'organization', 'school', 'university', 'college', 'project'],
        ...['reference', 'referrer', 'manager', 'recruiter', 'contact', 'file', 'job'],
      ],
      value: profile.fullName,
    },
    { keywords: ['phone', 'mobile', 'telephone', 'tel'], value: profile.phone },
    { keywords: ['linkedin', 'linked in'], value: profile.linkedIn },
    { keywords: ['github', 'git hub'], value: profile.github },
    {
      keywords: ['portfolio', 'personal site', 'website', 'homepage'],
      exclude: ['company'],
      value: profile.website,
    },
    {
      keywords: ['location', 'city', 'address'],
      exclude: ['email', 'mail', 'job', 'company', 'preferred', 'desired'],
      value: profile.location,
    },
    { keywords: ['current title', 'job title', 'position title'], value: profile.currentTitle },
    { keywords: ['current company', 'employer', 'company name'], value: profile.currentCompany },
    { keywords: ['skills', 'skill'], value: profile.skills },
    { keywords: ['education', 'school', 'university', 'degree'], value: profile.education },
    {
      keywords: [
        'cover letter',
        'coverletter',
        'why do you',
        'about you',
        'summary',
        'introduction',
      ],
      value: profile.summary,
      textareaOnly: true,
    },
    {
      keywords: ['experience', 'employment', 'work history', 'background'],
      value: profile.workHistory,
      textareaOnly: true,
    },
  ];
}

export function autofillForm(profile: AutofillProfile) {
  const fields = Array.from(document.querySelectorAll<TextField>('input, textarea'))
    .filter(isFillable)
    .map((field) => ({ field, key: fieldKey(field) }));

  let filled = 0;
  for (const rule of buildRules(profile)) {
    const value = rule.value?.trim();
    if (!value) continue;

    const index = fields.findIndex(
      ({ field, key }) =>
        (!rule.textareaOnly || field.tagName === 'TEXTAREA') &&
        hasWord(key, rule.keywords) &&
        !hasWord(key, rule.exclude),
    );
    if (index === -1) continue;

    const [target] = fields.splice(index, 1);
    setFieldValue(target!.field, value);
    filled += 1;
  }

  return filled;
}

export function isLikelyApplicationPage() {
  const haystack = (document.body.innerText ?? '').toLowerCase();
  const keywords = [
    'apply now',
    'submit application',
    'upload resume',
    'cover letter',
    'work authorization',
  ];
  return keywords.some((keyword) => haystack.includes(keyword));
}

function injectAutofillButton(onClick: (event: MouseEvent) => void) {
  if (document.getElementById('jobos-autofill-btn')) return;

  const button = document.createElement('button');
  button.id = 'jobos-autofill-btn';
  button.type = 'button';
  button.textContent = 'Auto-fill with JobOS';
  button.style.cssText = [
    'position:fixed',
    'bottom:24px',
    'right:24px',
    'z-index:2147483647',
    'padding:12px 16px',
    'border:none',
    'border-radius:999px',
    'background:#34d399',
    'color:#052e1f',
    'font:600 13px system-ui,sans-serif',
    'cursor:pointer',
    'box-shadow:0 10px 30px rgba(0,0,0,.25)',
  ].join(';');
  button.addEventListener('click', (event) => onClick(event));
  document.body.appendChild(button);
}

export function setupAutofillUi(runAutofill: () => Promise<{ filled: number; error?: string }>) {
  if (!isLikelyApplicationPage()) return;

  injectAutofillButton(async (event) => {
    // The button lives in the page, so the page can click it from a script or cover it with
    // something else. Only a real click counts, and the user confirms who gets the details.
    if (!event.isTrusted) return;
    if (!window.confirm(`Fill this form on ${location.hostname} with your JobOS details?`)) return;

    const { filled, error } = await runAutofill();
    const button = document.getElementById('jobos-autofill-btn');
    if (button) {
      button.textContent =
        error ?? (filled > 0 ? `Filled ${filled} fields` : 'No matching fields found');
    }
  });
}
