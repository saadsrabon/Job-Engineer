// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { autofillForm, setupAutofillUi } from './autofill';

const profile = {
  firstName: 'Rahim',
  lastName: 'Uddin',
  fullName: 'Rahim Uddin',
  email: 'rahim@example.com',
  phone: '01700000000',
  location: 'Dhaka',
  currentCompany: 'Acme',
  summary: 'Backend engineer',
  workHistory: 'Acme, 2020 to now',
};

const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;

describe('autofillForm', () => {
  it('finds fields by label, name and autocomplete', () => {
    document.body.innerHTML = `
      <label for="q1">First name *</label><input id="q1">
      <input id="lastName">
      <input id="c" name="candidate[full_name]">
      <input id="d" type="email">
      <label>Email <input id="e"></label>
      <input id="f" autocomplete="tel">
      <textarea id="g" name="cover_letter"></textarea>`;
    expect(autofillForm(profile)).toBe(6);
    expect(value('q1')).toBe('Rahim');
    expect(value('lastName')).toBe('Uddin');
    expect(value('c')).toBe('Rahim Uddin');
    expect(value('e')).toBe('rahim@example.com');
    expect(value('f')).toBe('01700000000');
    expect(value('g')).toBe('Backend engineer');
  });

  it('does not put details into unrelated fields', () => {
    document.body.innerHTML = `
      <input id="company_name"><input id="username"><input id="hotel"><input id="capacity">
      <input name="years_of_experience" id="years"><input id="middle_name">`;
    autofillForm(profile);
    expect(value('company_name')).toBe('Acme');
    for (const id of ['username', 'hotel', 'capacity', 'years', 'middle_name']) {
      expect([id, value(id)]).toEqual([id, '']);
    }
  });

  it('keeps what the user typed and survives file and password inputs', () => {
    document.body.innerHTML = `
      <input id="email" value="mine@example.com">
      <input type="file" id="cover_letter"><input type="password" name="name" id="pw">
      <input type="hidden" name="phone" id="hidden"><input id="city">`;
    expect(autofillForm(profile)).toBe(1);
    expect(value('email')).toBe('mine@example.com');
    expect(value('pw')).toBe('');
    expect(value('hidden')).toBe('');
    expect(value('city')).toBe('Dhaka');
  });

  it('writes through the native setter so React notices', () => {
    document.body.innerHTML = '<input id="email">';
    const input = document.getElementById('email') as HTMLInputElement;
    const intercepted = vi.fn();
    Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: intercepted });
    autofillForm(profile);
    expect(intercepted).not.toHaveBeenCalled();
    delete (input as { value?: string }).value;
    expect(input.value).toBe('rahim@example.com');
  });
});

describe('the in-page button', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>Submit application</p>';
    Object.defineProperty(document.body, 'innerText', {
      configurable: true,
      value: 'Submit application',
    });
  });

  it('ignores clicks made by scripts on the page', () => {
    const run = vi.fn().mockResolvedValue({ filled: 1 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    setupAutofillUi(run);
    document.getElementById('jobos-autofill-btn')!.click();
    expect(confirm).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
