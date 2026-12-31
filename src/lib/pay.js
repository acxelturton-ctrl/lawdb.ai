// How a client can pay, in one place: what a firm says it offers (firms.data.pay, a list of these keys) and what a person looking for a lawyer picks ("How would you like to pay?").
// A label is shown only when the firm itself ticked it: LawDB never guesses it from a website.
import { HttpError } from './http.js';

// key: [what the firm's page says, what the person picks, the line under it]
export const PAY = {
  free: ['Free first call', 'Free first call', 'Talk to a lawyer before you pay anything'],
  aid: ['Legal aid', 'Legal aid', 'You have low income and may qualify'],
  win: ['No fee unless you win', 'Only if I win', 'Mostly injury cases. You may still owe court costs'],
  flat: ['Flat fee', 'Flat fee', 'One price, agreed before you start'],
  plan: ['Payment plan', 'Payment plan', 'Spread the cost over a few months'],
};
export const PAY_KEYS = Object.keys(PAY);
export const payLabel = (k) => (PAY[k] ? PAY[k][0] : '');

// what a person can say about paying (the firm's options, or one of these two)
export const WANTS = { ...Object.fromEntries(PAY_KEYS.map((k) => [k, PAY[k][1]])), regular: 'I can pay a regular rate', unsure: 'I’m not sure yet' };

export function cleanPay(v) {
  if (!Array.isArray(v) || v.some((k) => !PAY_KEYS.includes(k))) throw new HttpError(422, `pay must be a list of: ${PAY_KEYS.join(', ')}`);
  return PAY_KEYS.filter((k) => v.includes(k));
}
// the same from stored data: never throws
export const payOf = (v) => PAY_KEYS.filter((k) => Array.isArray(v) && v.includes(k));
