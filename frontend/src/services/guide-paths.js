export function guideSteps(content, answer) {
  const steps = (content.steps || []).map((step, index) => ({ step, index }));
  const isConditional = (step) => step.path === 'yes' || step.path === 'no';
  const firstBranch = content.decision ? steps.findIndex(({ step }) => isConditional(step)) : -1;
  if (firstBranch === -1) return { before: steps, after: [] };
  return {
    before: steps.slice(0, firstBranch),
    after: ['yes', 'no'].includes(answer)
      ? steps.slice(firstBranch).filter(({ step }) => !isConditional(step) || step.path === answer)
      : []
  };
}

export function sessionForGuide(articleId, answer) {
  const params = new URLSearchParams({ article: articleId });
  if (['yes', 'no'].includes(answer)) params.set('answer', answer);
  return '/sessions?' + params;
}
