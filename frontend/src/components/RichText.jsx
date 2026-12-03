import { createElement, lazy, Suspense } from 'react';

const RichTextEditor = lazy(() => import('./RichTextEditor'));
export const blankRich = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const tags = { paragraph: 'p', bulletList: 'ul', orderedList: 'ol', listItem: 'li', blockquote: 'blockquote' };
const markTags = { bold: 'strong', italic: 'em', strike: 's', code: 'code' };

function renderNode(node, key) {
  if (!node) return null;
  if (node.type === 'text') {
    return (node.marks || []).reduce((child, mark) => markTags[mark.type]
      ? createElement(markTags[mark.type], { key }, child) : child, node.text);
  }
  if (node.type === 'hardBreak') return <br key={key} />;
  if (node.type === 'horizontalRule') return <hr key={key} />;
  const children = node.content?.map(renderNode);
  if (node.type === 'doc') return children;
  if (node.type === 'codeBlock') return <pre key={key}><code>{children}</code></pre>;
  if (node.type === 'heading') return createElement(`h${[1, 2, 3].includes(node.attrs?.level) ? node.attrs.level : 2}`, { key }, children);
  if (!tags[node.type]) return null;
  const props = node.type === 'orderedList' ? { key, start: node.attrs?.start } : { key };
  return createElement(tags[node.type], props, children);
}

export default function RichText({ value, onChange, label, readOnly = false }) {
  if (readOnly) return <div className="rich-content">{renderNode(value, 0)}</div>;
  return <Suspense fallback={<p className="text-sm text-slate-500">Loading {label.toLowerCase()} editor…</p>}>
    <RichTextEditor value={value} onChange={onChange} label={label} />
  </Suspense>;
}
