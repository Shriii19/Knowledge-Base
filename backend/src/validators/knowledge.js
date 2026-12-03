import { z } from 'zod';

const text = (max = 2000) => z.string().trim().max(max);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const richNodes = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule']);
const richMarks = new Set(['bold', 'italic', 'strike', 'code']);
const blocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'codeBlock', 'horizontalRule']);
function allowedChild(parent, child) {
  if (parent === 'doc' || parent === 'blockquote' || parent === 'listItem') return blocks.has(child);
  if (parent === 'bulletList' || parent === 'orderedList') return child === 'listItem';
  if (parent === 'paragraph' || parent === 'heading') return child === 'text' || child === 'hardBreak';
  return parent === 'codeBlock' && child === 'text';
}
function validRich(value, depth = 0) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 12 ||
      !richNodes.has(value.type) || Object.keys(value).some((key) => !['type', 'content', 'text', 'marks', 'attrs'].includes(key))) return false;
  if (value.type === 'text' ? typeof value.text !== 'string' || !value.text.length || value.text.length > 10000 : value.text !== undefined) return false;
  if (value.marks !== undefined && (!Array.isArray(value.marks) || value.marks.some((mark) =>
    !mark || value.type !== 'text' || Object.keys(mark).some((key) => key !== 'type') || !richMarks.has(mark.type)))) return false;
  if (value.attrs !== undefined) {
    if (!value.attrs || typeof value.attrs !== 'object' || Array.isArray(value.attrs)) return false;
    if (value.type === 'heading') {
      if (Object.keys(value.attrs).some((key) => key !== 'level') || ![1, 2, 3].includes(value.attrs.level)) return false;
    } else if (value.type === 'orderedList') {
      if (Object.keys(value.attrs).some((key) => !['start', 'type'].includes(key)) ||
        !Number.isInteger(value.attrs.start) || value.attrs.start < 1 ||
        (value.attrs.type !== null && value.attrs.type !== undefined)) return false;
    } else if (value.type === 'codeBlock') {
      if (Object.keys(value.attrs).some((key) => key !== 'language') || value.attrs.language !== null) return false;
    } else return false;
  }
  if (value.content === undefined) return !['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(value.type);
  return Array.isArray(value.content) && value.content.length <= 100 &&
    (!['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(value.type) || value.content.length > 0) &&
    (value.type !== 'listItem' || value.content[0]?.type === 'paragraph') &&
    value.content.every((node) => allowedChild(value.type, node?.type) && validRich(node, depth + 1) &&
      (value.type !== 'codeBlock' || node.marks === undefined));
}
const rich = z.unknown().refine((value) => value?.type === 'doc' && validRich(value), 'Invalid rich text');
const list = z.array(text(500)).max(50);
export const categorySchema = z.object({
  name: text(100).min(1), description: text(1000), icon: text(50),
  parent_id: id.nullable()
}).strict();
export const articleSchema = z.object({
  title: text(200).min(1),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(200),
  short_description: text(500),
  category_id: id, subcategory_id: id.nullable(),
  problem: rich, symptoms: list, causes: list, operating_systems: list,
  prerequisites: list, tools: list,
  decision: z.object({
    question: text(500).min(1), yes_path: text(500).min(1), no_path: text(500).min(1)
  }).strict().optional(),
  steps: z.array(z.object({
    path: z.enum(['yes', 'no']).optional(),
    content: rich, commands: z.array(z.string().max(4000)).max(20),
    expected_outputs: z.array(z.string().max(4000)).max(20),
    warnings: list, information: list, checklist: list
  }).strict()).max(50),
  resolution: rich, verification: list, tags: list,
  related_article_ids: z.array(id).max(30)
}).strict().superRefine(({ steps, decision }, ctx) => {
  const paths = new Set(steps.map((step) => step.path).filter(Boolean));
  if (!decision && paths.size) {
    ctx.addIssue({ code: 'custom', path: ['decision'], message: 'Add a decision to use path-specific steps.' });
  } else if (decision && (!paths.has('yes') || !paths.has('no'))) {
    ctx.addIssue({ code: 'custom', path: ['steps'], message: 'Assign at least one step to each decision path.' });
  }
});
export const noteSchema = z.object({ note: text(2000) }).strict();
export const documentId = id;
