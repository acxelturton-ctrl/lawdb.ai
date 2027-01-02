// The pages about one kind of case (/truck-accident-lawyers): one page each for the whole country, never one per state (near-copies help nobody). To add one: study it (tools/topic-study), write its file here, list it below, and add its address to
// src/lib/reserved-paths.js (a test fails until you do).
import truck from './truck-accident.js';
import car from './car-accident.js';
import dui from './dui.js';
import { SLUG_STATE } from '../lib/us.js';

export const TOPICS = Object.fromEntries([truck, car, dui].map((t) => [t.slug, t]));
// with a state: the same page, opened at that state's firms
export const topicPath = (t, state) => `/${t.slug}${state ? `?in=${state}#firms` : ''}`;
// "/truck-accident-lawyers", or the address a state's page had for a day in January 2027 ("/truck-accident-lawyers/texas"): { topic, state }, or null
export const parseTopicPath = (path) => {
  const [slug, place, more] = String(path || '').split('/').filter(Boolean);
  if (!slug || more || !Object.hasOwn(TOPICS, slug) || (place && !Object.hasOwn(SLUG_STATE, place))) return null;
  return { topic: TOPICS[slug], state: place ? SLUG_STATE[place] : '' };
};
// the topic a headline belongs to, if any
export const topicOfTitle = (title) => Object.values(TOPICS).find((t) => t.firms.is.test(title) && !t.firms.not.test(title)) || null;
