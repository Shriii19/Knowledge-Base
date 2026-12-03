import test from 'node:test';
import assert from 'node:assert/strict';
import { guideSteps, sessionForGuide } from '../src/services/guide-paths.js';
import { editableGuideStep, guidePayload, moveGuideStep } from '../src/services/guide-draft.js';
import { findGuides, indexGuide } from '../src/services/guide-search.js';

const decision = {
  question: 'Does another device have internet access?',
  yes_path: 'Client PC checks', no_path: 'Shared network checks'
};
const content = { decision, steps: [
  { content: 'Check Wi-Fi' }, { path: 'yes', content: 'Inspect the PC' },
  { path: 'no', content: 'Inspect the router' }, { content: 'Verify access' }
] };

test('only the chosen path and common checks appear, with their original record indices', () => {
  for (const unanswered of ['', null, 'unknown']) {
    const { before, after } = guideSteps(content, unanswered);
    assert.deepEqual(before.map(({ index }) => index), [0]);
    assert.deepEqual(after, []);
  }
  assert.deepEqual(guideSteps(content, 'yes').after.map(({ index }) => index), [1, 3]);
  assert.deepEqual(guideSteps(content, 'no').after.map(({ index }) => index), [2, 3]);
  const legacy = { steps: [content.steps[0], content.steps[3]] };
  assert.deepEqual(guideSteps(legacy, 'yes').before.map(({ step }) => step), legacy.steps);
  assert.deepEqual(guideSteps(legacy, 'yes').after, []);
});

test('session intake receives only a valid yes or no choice', () => {
  assert.equal(sessionForGuide('KB-0001', 'yes'), '/sessions?article=KB-0001&answer=yes');
  assert.equal(sessionForGuide('KB-0001', 'no'), '/sessions?article=KB-0001&answer=no');
  assert.equal(sessionForGuide('KB-0001', 'unknown'), '/sessions?article=KB-0001');
  assert.equal(sessionForGuide('KB-0002'), '/sessions?article=KB-0002');
});

test('editing and moving steps preserves path labels and omits editor metadata from saved articles', () => {
  const drafts = content.steps.map(editableGuideStep);
  assert.deepEqual(guidePayload({ decision, steps: drafts }), content);
  assert.equal(new Set(drafts.map((step) => step.editorKey)).size, drafts.length);
  const moved = moveGuideStep(drafts, 2, -1);
  assert.equal(moved[1].editorKey, drafts[2].editorKey);
  const added = editableGuideStep({ content: 'Retest', path: '' });
  const saved = guidePayload({ decision, steps: [...moved.slice(0, 3), added] });
  assert.deepEqual(saved.steps, [content.steps[0], content.steps[2], content.steps[1], { content: 'Retest' }]);
  assert.deepEqual(content.steps[1], { path: 'yes', content: 'Inspect the PC' });
});

test('search covers the decision question and both path labels', () => {
  const article = { id: 'KB-0001', status: 'published', content: { ...content, title: 'Wi-Fi' } };
  const index = [indexGuide(article, [])];
  for (const query of ['another device', 'client PC checks', 'shared network checks']) {
    assert.deepEqual(findGuides(index, { query }), [article]);
  }
});
