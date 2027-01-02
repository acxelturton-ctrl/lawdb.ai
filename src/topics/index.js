// The pages about one kind of case (/truck-accident-lawyers). To add one: study it (tools/topic-study), write its file here, list it below, and add its address to
// src/lib/reserved-paths.js (a test fails until you do).
import truck from './truck-accident.js';
export const TOPICS = { [truck.slug]: truck };
export const topicOfPath = (path) => { const s = String(path || '').slice(1); return Object.hasOwn(TOPICS, s) ? TOPICS[s] : null; };
