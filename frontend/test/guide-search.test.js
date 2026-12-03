import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryPath, findGuides, indexGuide, richTextContent } from '../src/services/guide-search.js';

const categories = [{ id: 'networking', name: 'Networking' }, { id: 'wireless', name: 'Wireless adapters' }];
const articles = [
  { id: 'KB-0001', status: 'published', content: {
    title: 'Wi-Fi not connecting', category_id: 'networking', subcategory_id: 'wireless',
    symptoms: ['The connection drops after waking from sleep'],
    steps: [{ commands: ['ipconfig /all'], expected_outputs: ['Default gateway'] }]
  } },
  { id: 'KB-0002', status: 'draft', content: { title: 'Slow Windows PC' } },
  { id: 'KB-0003', status: 'published', content: { title: 'Printer offline', tags: ['Spooler'] } },
  { id: 'KB-0004', status: 'published', content: { title: 'Windows Update error' } }
];
const index = articles.map((article) => indexGuide(article, categories));
const ids = (filters) => findGuides(index, filters).map((article) => article.id);

test('the client’s two reported symptoms find the two relevant guides', () => {
  assert.deepEqual(ids({ query: 'My computer is very slow, and I cannot connect to Wi-Fi.' }), ['KB-0001', 'KB-0002']);
  assert.deepEqual(ids({ query: 'My wi‑fi isn’t working' }), ['KB-0001']);
  assert.deepEqual(ids({ query: 'My printer doesn’t work' }), ['KB-0003']);
  assert.deepEqual(ids({ query: 'Windows errors' }), ['KB-0004']);
  assert.deepEqual(ids({ query: 'purple cassette' }), []);
});

test('searches cover IDs, symptoms, category names, commands and expected output', () => {
  for (const query of ['KB-0001', 'waking from sleep', 'wireless adapters', 'ipconfig /all', 'default gateway']) {
    assert.deepEqual(ids({ query }), ['KB-0001'], query);
  }
  assert.deepEqual(ids({ query: 'Spooler' }), ['KB-0003']);
  assert.deepEqual(ids({ query: 'Windows', status: 'published' }), ['KB-0004']);
  assert.deepEqual(ids({ category: 'wireless', status: 'published' }), ['KB-0001']);
  assert.deepEqual(ids({ category: 'networking', status: 'archived' }), []);
  assert.deepEqual(ids({}), articles.map((article) => article.id));
});

test('formatted words remain searchable across legacy inline marks and nested blocks', () => {
  const problem = { type: 'doc', content: [
    { type: 'heading', content: [{ type: 'text', text: 'DNS' }] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'ip', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'config' }, { type: 'hardBreak' }, { type: 'text', text: 'gateway' }
    ] }] }
  ] };
  assert.equal(richTextContent(problem), 'DNS\nipconfig\ngateway');
  const article = { id: 'KB-0005', status: 'archived', content: { title: 'Network notes', problem } };
  const result = findGuides([indexGuide(article, [])], { query: 'ipconfig gateway', status: 'archived' });
  assert.deepEqual(result, [article]);
});

test('identically named subcategories remain distinguishable in guide selectors and searches', () => {
  const hierarchy = [
    { id: 'windows', name: 'Windows OS' },
    { id: 'laptops', name: 'Notebooks', parent_id: 'windows' },
    { id: 'desktops', name: 'Desktops', parent_id: 'windows' },
    { id: 'laptop-drivers', name: 'Drivers', parent_id: 'laptops' },
    { id: 'desktop-drivers', name: 'Drivers', parent_id: 'desktops' }
  ];
  const article = (subcategory) => ({
    id: subcategory.id, status: 'published',
    content: { title: 'Install a driver', category_id: 'windows', subcategory_id: subcategory.id }
  });
  const branches = hierarchy.slice(3);
  const records = branches.map((item) => indexGuide(article(item), hierarchy));
  assert.deepEqual(branches.map((item) => categoryPath(item, hierarchy, 'windows')), ['Notebooks / Drivers', 'Desktops / Drivers']);
  assert.deepEqual(findGuides(records, { query: 'Windows OS / Notebooks / Drivers' }).map((item) => item.id), ['laptop-drivers']);
});
