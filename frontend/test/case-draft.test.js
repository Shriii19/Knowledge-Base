import assert from 'node:assert/strict';
import test from 'node:test';
import { caseDraft, changedCaseFields, refreshCaseDraft } from '../src/services/case-draft.js';

const initial = { problem: 'Cannot connect to Wi-Fi', client_ref: 'Laptop 4', notes: 'Wi-Fi enabled' };

test('saving sends only edited fields and matches the server’s whitespace normalization', () => {
  const draft = { ...caseDraft(initial), notes: '  Verified the adapter.\nTested again.  ' };
  assert.deepEqual(changedCaseFields(initial, draft), { notes: 'Verified the adapter.\nTested again.' });
  const saved = { ...initial, notes: 'Verified the adapter.\nTested again.' };
  assert.deepEqual(changedCaseFields(saved, draft), {});
});

test('different edits in two windows retain both changes when the second writer refreshes', () => {
  const local = { ...caseDraft(initial), notes: 'DHCP lease renewed' };
  const latest = { ...initial, client_ref: 'INC-001', revision: 1 };
  const merged = refreshCaseDraft(initial, local, latest);
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(merged.draft, { ...local, client_ref: 'INC-001' });
  assert.deepEqual(changedCaseFields(latest, merged.draft), { notes: local.notes });
});

test('overlapping changes keep the local text and identify the field whose saved value must be reviewed', () => {
  const local = { ...caseDraft(initial), notes: 'Retest required', client_ref: '' };
  const latest = { ...initial, notes: 'Retest passed', client_ref: 'INC-002', problem: 'Printer offline' };
  const merged = refreshCaseDraft(initial, local, latest);
  assert.deepEqual(merged.conflicts.sort(), ['client_ref', 'notes']);
  assert.equal(merged.draft.problem, latest.problem);
  assert.equal(merged.draft.client_ref, '');
  assert.equal(merged.draft.notes, local.notes);
  assert.deepEqual(changedCaseFields(latest, merged.draft), { client_ref: '', notes: 'Retest required' });
});

test('a retried save after a lost response accepts matching saved values and legacy empty fields', () => {
  const local = { ...caseDraft({}), notes: ' All checks passed. ' };
  const latest = { notes: 'All checks passed.', revision: 1 };
  const merged = refreshCaseDraft({}, local, latest);
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(changedCaseFields(latest, merged.draft), {});
  assert.equal(merged.draft.notes, latest.notes);
});
