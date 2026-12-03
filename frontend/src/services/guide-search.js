export function richTextContent(node) {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (node.type === 'hardBreak') return '\n';
  const inline = ['paragraph', 'heading', 'codeBlock'].includes(node.type);
  return (node.content || []).map(richTextContent).join(inline ? '' : '\n');
}

const commonWords = new Set('a am an are arent at be can cannot cant do does doesnt dont for from have how i in is isnt issue issues it my no not of on or problem problems the to very with wont work working'.split(' '));

export function searchWords(value) {
  return String(value).toLowerCase()
    .replace(/wi[\s\-‐‑–]*fi\b/g, 'wifi')
    .replace(/['’]/g, '')
    .replace(/\b(?:wireless|wlan)\b/g, 'wifi')
    .replace(/\b(?:computers?|pcs?)\b/g, 'pc')
    .replace(/\bconnect(?:ed|ing|ions?)?\b/g, 'connect')
    .replace(/\b(?:print(?:ers?|ing|ed)?|prints)\b/g, 'print')
    .replace(/\b(errors|updates)\b/g, (word) => word.slice(0, -1))
    .match(/[\p{L}\p{N}]+/gu) || [];
}

export function categoryPath(category, categories, stopAt = null) {
  const names = [];
  const visited = new Set();
  let current = category;
  while (current && current.id !== stopAt && !visited.has(current.id)) {
    visited.add(current.id);
    names.unshift(current.name);
    current = current.parent_id && categories.find((item) => item.id === current.parent_id);
  }
  return names.join(' / ');
}

export function indexGuide(article, categories) {
  const content = article.content;
  const names = categories.filter((item) => [content.category_id, content.subcategory_id].includes(item.id));
  const title = searchWords([article.id, content.title, ...(content.tags || [])].join(' '));
  const symptoms = searchWords([content.short_description, richTextContent(content.problem), ...(content.symptoms || []), ...names.map((item) => categoryPath(item, categories))].join(' '));
  const details = [richTextContent(content.resolution), ...(content.causes || []), ...(content.operating_systems || []),
    ...(content.prerequisites || []), ...(content.tools || []), ...(content.verification || [])];
  if (content.decision) details.push(content.decision.question, content.decision.yes_path, content.decision.no_path);
  for (const step of content.steps || []) {
    details.push(richTextContent(step.content), ...(step.commands || []), ...(step.expected_outputs || []),
      ...(step.information || []), ...(step.warnings || []), ...(step.checklist || []));
  }
  return { article, title, symptoms, details: searchWords(details.join(' ')) };
}

export function findGuides(index, { query = '', category = '', status = '' } = {}) {
  const groups = query.split(/\band\b|[,;]/i).map((part) => {
    const terms = searchWords(part);
    const meaningful = terms.filter((term) => !commonWords.has(term));
    return [...new Set(meaningful.length ? meaningful : terms)];
  }).filter((group) => group.length);

  const matches = [];
  for (const record of index) {
    const { article } = record;
    if (status && article.status !== status) continue;
    if (category && ![article.content.category_id, article.content.subcategory_id].includes(category)) continue;
    let best = 0;
    for (const group of groups) {
      const weights = group.map((term) => {
        const matchesTerm = (token) => token.startsWith(term);
        if (record.title.some(matchesTerm)) return 5;
        if (record.symptoms.some(matchesTerm)) return 3;
        return record.details.some(matchesTerm) ? 1 : 0;
      });
      if (weights.every(Boolean)) best = Math.max(best, weights.reduce((total, score) => total + score, 0) / weights.length);
    }
    if (!groups.length || best) matches.push({ article, score: best });
  }
  return matches.sort((a, b) => b.score - a.score || a.article.id.localeCompare(b.article.id)).map(({ article }) => article);
}
