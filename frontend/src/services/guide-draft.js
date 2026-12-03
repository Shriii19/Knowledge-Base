export function editableGuideStep(step) {
  return { ...step, editorKey: crypto.randomUUID() };
}

export function guidePayload(form) {
  const steps = form.steps.map(({ editorKey: _editorKey, path, ...step }) => path ? { ...step, path } : step);
  return { ...form, steps };
}

export function moveGuideStep(steps, index, offset) {
  const destination = index + offset;
  if (destination < 0 || destination >= steps.length) return steps;
  const next = [...steps];
  const [step] = next.splice(index, 1);
  next.splice(destination, 0, step);
  return next;
}
