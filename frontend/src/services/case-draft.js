export const caseFieldLabels = { problem: 'Client problem', client_ref: 'Client or incident reference', notes: 'Case notes' };

export function caseDraft(record) {
  return Object.fromEntries(Object.keys(caseFieldLabels).map((key) => [key, record[key] || '']));
}

export function changedCaseFields(record, draft) {
  const changes = {};
  for (const key of Object.keys(caseFieldLabels)) {
    const value = draft[key].trim();
    if (value !== (record[key] || '').trim()) changes[key] = value;
  }
  return changes;
}

export function refreshCaseDraft(original, draft, latest) {
  const changes = changedCaseFields(original, draft);
  const next = caseDraft(latest);
  const conflicts = [];
  for (const [key, value] of Object.entries(changes)) {
    if (value === next[key].trim()) continue;
    if (next[key] !== (original[key] || '')) conflicts.push(key);
    next[key] = draft[key];
  }
  return { draft: next, conflicts };
}
