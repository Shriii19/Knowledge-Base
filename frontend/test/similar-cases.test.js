import test from 'node:test';
import assert from 'node:assert/strict';
import { findSimilarCases } from '../src/services/similar-cases.js';

function pastCase(id, problem, overrides) {
  return { id, problem, case_number: 8, completed_at: '2026-01-02T12:00:00Z',
    article_title: 'Wi-Fi not connecting', resolution: 'Reconnected to Wi-Fi.', ...overrides };
}
const ids = (problem, records) => findSimilarCases(problem, records).map((item) => item.id);

test('wireless and Wi-Fi connectivity symptoms match across different wording', () => {
  const wifi = pastCase('wifi', 'The wireless connection keeps dropping.');
  const slow = pastCase('slow', 'Wireless is unusually sluggish.');
  const printer = pastCase('printer', 'Wi-Fi works, but the wireless printer is offline.');
  const unrelated = pastCase('other', 'Printing jams after the first page.');
  const records = [slow, printer, unrelated, wifi];
  assert.deepEqual(ids('Laptop cannot connect to Wi‑Fi', records), ['wifi']);
  assert.deepEqual(ids('Wi-Fi is slow', records), ['slow']);
  assert.deepEqual(ids('My Wi-Fi works but my printer is offline', records), ['printer']);
  const afterSleep = pastCase('sleep', 'Wi-Fi disconnects after sleep');
  assert.deepEqual(ids('Wi-Fi is working but the printer is offline', [afterSleep]), []);
  assert.deepEqual(ids('Wi-Fi', [afterSleep]), ['sleep']);
});

test('printer and printing match, with the specific queued-job problem ranked first', () => {
  const queue = pastCase('queue', 'Printing jobs are stuck in the queue.');
  const vague = pastCase('basic', 'The printer is not working.', { completed_at: '2026-06-01' });
  const mismatch = pastCase('monitor', 'My monitor is stuck on a blank screen.');
  assert.deepEqual(ids('Printer queue stuck', [vague, mismatch, queue]), ['queue', 'basic']);
  assert.deepEqual(ids('I cannot print', [vague]), ['basic']);
});

test('exact Windows error codes distinguish incidents that otherwise read alike', () => {
  const access = pastCase('access', 'Windows Update failed with 80070005.');
  const download = pastCase('download', 'Windows Update failed with 0x80070002.');
  const driver = pastCase('driver', 'Device Manager reports code 43.');
  const other = pastCase('other', 'Error code 431 on startup.');
  assert.deepEqual(ids('Cannot update Windows. Error 0X80070005', [download, access]), ['access']);
  assert.deepEqual(ids('Error code 43', [other, driver]), ['driver']);
  assert.deepEqual(ids('Error 0x80070003', [access, download]), []);
});

test('device terms, filler, guide titles, and resolution text are insufficient evidence', () => {
  const records = [
    pastCase('printer', 'My laptop printer is offline.'),
    pastCase('printer-use', 'I cannot use my printer.'),
    pastCase('slow', 'My laptop is sluggish.'),
    pastCase('blank', ''),
    pastCase('context', 'Client needs help in our finance office.')
  ];
  for (const query of ['', ' ', 'please help the client', 'laptop', 'my Windows computer is not working', 'I cannot use my laptop',
    'client in the finance office', 'Wi-Fi not connecting']) {
    assert.deepEqual(ids(query, records), [], query);
  }
  assert.deepEqual(ids('My computer is very slow', records), ['slow']);
});

test('the best three original records are returned with recency and ID breaking ties', () => {
  const report = 'Wi-Fi disconnected.';
  const records = [
    pastCase('z', report), pastCase('b', report), pastCase('old', report, { completed_at: null }),
    pastCase('recent', report, { completed_at: '2026-04-05T08:00:00Z' }), pastCase('a', report)
  ];
  assert.deepEqual(ids(report, records), ['recent', 'a', 'b']);
  assert.deepEqual(ids(report, [...records].reverse()), ['recent', 'a', 'b']);
  assert.strictEqual(findSimilarCases(report, records)[0], records[3]);
  assert.equal(records[0].id, 'z');
});

test('distinctive unfamiliar symptoms match closely worded reports without broad partial matches', () => {
  const records = [
    pastCase('webcam', 'The webcam shows a purple image.'),
    pastCase('hinge', 'Cracked laptop hinge.'),
    pastCase('unrelated', 'A webcam image appears in the login banner during startup and obscures the account name.')
  ];
  assert.deepEqual(ids('Webcam shows a purple image', records), ['webcam']);
  assert.deepEqual(ids('My laptop hinge is cracked', records), ['hinge']);
  assert.deepEqual(ids('The webcam image sometimes flickers during Teams calls', records), []);
});
