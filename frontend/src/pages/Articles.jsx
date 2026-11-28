import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import RichText, { blankRich } from '../components/RichText';

const emptyStep = () => ({ content: blankRich(), commands: [], expected_outputs: [], warnings: [], information: [], checklist: [] });
const emptyArticle = () => ({ title: '', slug: '', short_description: '', category_id: '', subcategory_id: null, problem: blankRich(), symptoms: [], causes: [], operating_systems: [], prerequisites: [], tools: [], steps: [], resolution: blankRich(), verification: [], tags: [], related_article_ids: [] });
const labels = { symptoms: 'Symptoms', causes: 'Possible causes', operating_systems: 'Affected operating systems', prerequisites: 'Prerequisites', tools: 'Required tools', verification: 'Verification checklist', tags: 'Tags' };
const errorText = (failure) => [failure.response?.data?.error || 'Request failed. Please try again.', ...(failure.response?.data?.details || [])].join(' ');
const lines = (value) => value.split('\n');
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 200);

function ListField({ label, value, onChange }) {
  return <label className="field">{label}<span className="text-xs font-normal text-slate-500">One item per line</span><textarea rows={3} value={value.join('\n')} onChange={(e) => onChange(lines(e.target.value))} /></label>;
}
function BlockField({ label, value, onChange }) {
  return <div className="space-y-2"><p className="text-sm font-semibold text-slate-700">{label}</p>{value.map((block, index) => <div key={index} className="flex items-start gap-2"><label className="field flex-1"><span className="sr-only">{label} {index + 1}</span><textarea rows={3} value={block} onChange={(e) => onChange(value.map((item, i) => i === index ? e.target.value : item))} /></label><button type="button" className="link" onClick={() => onChange(value.filter((_, i) => i !== index))}>Remove</button></div>)}<button type="button" className="link" onClick={() => onChange([...value, ''])}>Add {label.toLowerCase()} block</button></div>;
}
function List({ title, items, checks = false }) {
  const values = (items || []).filter(Boolean);
  if (!values.length) return null;
  return <section><h2 className="text-lg font-semibold">{title}</h2><ul className={`${checks ? '' : 'list-disc pl-5'} mt-2 space-y-1 text-sm leading-6 text-slate-700`}>{values.map((item, index) => <li key={index}>{checks ? <label><input type="checkbox" className="mr-2" />{item}</label> : item}</li>)}</ul></section>;
}
function CodeBlock({ value, label }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(value); setMessage('Copied'); }
    catch { setMessage('Copy failed; select the text to copy it.'); }
  }
  if (!value) return null;
  return <div className="mt-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold uppercase text-slate-500">{label}</span>{label === 'Command' && <button className="link" onClick={copy}>Copy</button>}</div><pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-sm text-slate-100"><code>{value}</code></pre>{message && <span role="status" className="text-xs text-slate-500">{message}</span>}</div>;
}
function ArticleContent({ content, categories, articles }) {
  const category = categories.find((item) => item.id === content.category_id);
  const subcategory = categories.find((item) => item.id === content.subcategory_id);
  return <div className="space-y-7">
    <p className="text-sm text-slate-500">{category?.name || content.category_id}{subcategory && ` / ${subcategory.name}`} {content.tags.filter(Boolean).map((tag) => <span key={tag} className="ml-2 inline-block rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{tag}</span>)}</p>
    <p className="text-slate-600">{content.short_description}</p>
    <section><h2 className="text-lg font-semibold">Problem overview</h2><RichText value={content.problem} readOnly label="Problem overview" /></section>
    {['symptoms', 'causes', 'operating_systems', 'prerequisites', 'tools'].map((key) => <List key={key} title={labels[key]} items={content[key]} />)}
    <section><h2 className="text-lg font-semibold">Troubleshooting steps</h2><ol className="mt-3 space-y-5">{content.steps.map((step, index) => <li key={index} className="rounded-xl border border-slate-200 p-4"><h3 className="mb-2 font-semibold">Step {index + 1}</h3><RichText value={step.content} readOnly label={`Step ${index + 1}`} />{step.commands.map((item, i) => <CodeBlock key={i} label="Command" value={item} />)}{step.expected_outputs.map((item, i) => <CodeBlock key={i} label="Expected output" value={item} />)}{step.warnings.filter(Boolean).map((item, i) => <p key={i} className="mt-3 rounded bg-amber-50 p-3 text-sm text-amber-900"><strong>Warning:</strong> {item}</p>)}{step.information.filter(Boolean).map((item, i) => <p key={i} className="mt-3 rounded bg-blue-50 p-3 text-sm text-blue-900"><strong>Information:</strong> {item}</p>)}<List title="Checklist" items={step.checklist} checks /></li>)}</ol></section>
    <section><h2 className="text-lg font-semibold">Resolution</h2><RichText value={content.resolution} readOnly label="Resolution" /></section>
    <List title="Verification checklist" items={content.verification} checks />
    {!!content.related_article_ids.length && <section><h2 className="text-lg font-semibold">Related articles</h2><ul className="mt-2 space-y-1">{content.related_article_ids.map((id) => { const related = articles.find((item) => item.id === id); return related ? <li key={id}><Link className="link" to={`/articles/${id}`}>{id} – {related.content.title}</Link></li> : null; })}</ul></section>}
  </div>;
}

export function Articles() {
  const { user } = useAuth();
  const [articles, setArticles] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api.get('/articles').then(({ data }) => setArticles(data.articles)).catch((failure) => setError(errorText(failure))); }, []);
  const shown = articles.filter((item) => (!status || item.status === status) && `${item.id} ${item.content.title} ${item.content.short_description} ${item.content.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  return <><div className="flex flex-wrap justify-between gap-4"><div><p className="eyebrow">Knowledge workspace</p><h1 className="page-title">Articles</h1></div>{user.role !== 'TECHNICIAN' && <Link className="button" to="/articles/new">Create article</Link>}</div>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    <section className="card mt-6"><div className="grid gap-3 sm:grid-cols-2"><label className="field">Search<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Title, ID or tag" /></label>{user.role !== 'TECHNICIAN' && <label className="field">Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['draft', 'pending_review', 'published', 'changes_requested', 'archived'].map((item) => <option key={item}>{item}</option>)}</select></label>}</div>
      <div className="mt-5 divide-y divide-slate-100">{shown.length === 0 && <p className="py-4 text-sm text-slate-500">No articles found.</p>}{shown.map((item) => <Link key={item.id} className="block py-4 hover:bg-slate-50" to={`/articles/${item.id}`}><p className="font-semibold">{item.id} · {item.content.title}</p><p className="mt-1 text-sm text-slate-500">{item.content.short_description}</p><p className="mt-1 text-xs text-slate-500">{item.status.replaceAll('_', ' ')} · Version {item.version}</p></Link>)}</div>
    </section>
  </>;
}

export function ArticleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyArticle);
  const [categories, setCategories] = useState([]);
  const [articles, setArticles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    Promise.all([api.get('/categories'), api.get('/articles'), ...(id ? [api.get(`/articles/${id}`)] : [])])
      .then(([cats, items, existing]) => { setCategories(cats.data.categories); setArticles(items.data.articles); if (existing) setForm(existing.data.article.content); setLoaded(true); })
      .catch((failure) => setError(errorText(failure)));
  }, [id]);
  function change(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function changeStep(index, key, value) { setForm((current) => ({ ...current, steps: current.steps.map((step, i) => i === index ? { ...step, [key]: value } : step) })); }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const { data } = id ? await api.put(`/articles/${id}`, form) : await api.post('/articles', form);
      navigate(`/articles/${data.article.id}`);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  function isDescendant(item) {
    let parent = item.parent_id;
    while (parent) { if (parent === form.category_id) return true; parent = categories.find((cat) => cat.id === parent)?.parent_id; }
    return false;
  }
  if (!loaded) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading editor...</p>;
  return <><p className="eyebrow">Documentation</p><h1 className="page-title">{id ? `Edit ${id}` : 'Create article'}</h1><p className="mt-2 text-sm text-slate-500">Save a draft before submitting it for review. Published versions remain visible during revisions.</p>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    <form className="card mt-6 space-y-6" onSubmit={save}>
      <div className="grid gap-4 md:grid-cols-2"><label className="field">Title<input required maxLength={200} value={form.title} onChange={(e) => { const title = e.target.value; setForm((current) => ({ ...current, title, slug: !id && (!current.slug || current.slug === slugify(current.title)) ? slugify(title) : current.slug })); }} /></label><label className="field">Slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={200} value={form.slug} onChange={(e) => change('slug', e.target.value)} /></label>
      <label className="field md:col-span-2">Short description<textarea maxLength={500} value={form.short_description} onChange={(e) => change('short_description', e.target.value)} /></label>
      <label className="field">Category<select required value={form.category_id} onChange={(e) => setForm((current) => ({ ...current, category_id: e.target.value, subcategory_id: null }))}><option value="">Select category</option>{categories.filter((item) => !item.parent_id && !item.archived).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Subcategory<select value={form.subcategory_id || ''} onChange={(e) => change('subcategory_id', e.target.value || null)}><option value="">None</option>{categories.filter((item) => !item.archived && isDescendant(item)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
      <RichText label="Problem description" value={form.problem} onChange={(value) => change('problem', value)} />
      <div className="grid gap-4 md:grid-cols-2">{['symptoms', 'causes', 'operating_systems', 'prerequisites', 'tools', 'tags'].map((key) => <ListField key={key} label={labels[key]} value={form[key]} onChange={(value) => change(key, value)} />)}</div>
      <section><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Troubleshooting steps</h2><button type="button" className="link" onClick={() => change('steps', [...form.steps, emptyStep()])}>Add step</button></div><div className="mt-3 space-y-4">{form.steps.map((step, index) => <div key={index} className="space-y-4 rounded-xl border border-slate-200 p-4"><div className="flex justify-between"><h3 className="font-semibold">Step {index + 1}</h3><button type="button" className="link" onClick={() => change('steps', form.steps.filter((_, i) => i !== index))}>Remove step</button></div><RichText label="Step instructions" value={step.content} onChange={(value) => changeStep(index, 'content', value)} /><div className="grid gap-4 md:grid-cols-2">{[['commands', 'Command'], ['expected_outputs', 'Expected output']].map(([key, label]) => <BlockField key={key} label={label} value={step[key]} onChange={(value) => changeStep(index, key, value)} />)}{[['warnings', 'Warnings'], ['information', 'Information callouts'], ['checklist', 'Checklist']].map(([key, label]) => <ListField key={key} label={label} value={step[key]} onChange={(value) => changeStep(index, key, value)} />)}</div></div>)}</div></section>
      <RichText label="Resolution" value={form.resolution} onChange={(value) => change('resolution', value)} />
      <ListField label={labels.verification} value={form.verification} onChange={(value) => change('verification', value)} />
      <fieldset><legend className="text-sm font-semibold">Related articles</legend><div className="mt-2 max-h-40 space-y-1 overflow-auto">{articles.filter((item) => item.id !== id && item.status !== 'archived').map((item) => <label key={item.id} className="block text-sm"><input type="checkbox" checked={form.related_article_ids.includes(item.id)} onChange={(e) => change('related_article_ids', e.target.checked ? [...form.related_article_ids, item.id] : form.related_article_ids.filter((value) => value !== item.id))} /> {item.id} · {item.content.title}</label>)}</div></fieldset>
      <div className="flex flex-wrap gap-4"><button className="button" disabled={busy}>{busy ? 'Saving...' : 'Save as draft'}</button><button type="button" className="link" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview'}</button><Link className="link" to={id ? `/articles/${id}` : '/articles'}>Cancel</Link></div>
    </form>
    {preview && <section className="card mt-6"><p className="eyebrow">Preview</p><h2 className="mb-6 mt-2 text-2xl font-semibold">{form.title || 'Untitled article'}</h2><ArticleContent content={form} categories={categories} articles={articles} /></section>}
  </>;
}

export function ArticleViewer() {
  const { id } = useParams();
  const { user } = useAuth();
  const [article, setArticle] = useState(null);
  const [categories, setCategories] = useState([]);
  const [articles, setArticles] = useState([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setArticle(null); setError('');
    Promise.all([api.get(`/articles/${id}`), api.get('/categories'), api.get('/articles')]).then(([item, cats, items]) => { setArticle(item.data.article); setCategories(cats.data.categories); setArticles(items.data.articles); }).catch((failure) => setError(errorText(failure)));
  }, [id]);
  async function transition(action) {
    setBusy(true); setError('');
    try { const { data } = await api.post(`/articles/${id}/${action}`, { note }); setArticle(data.article); setNote(''); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  if (!article) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading article...</p>;
  const canEdit = user.role !== 'TECHNICIAN' && ['draft', 'changes_requested', 'published'].includes(article.status);
  return <><Link className="link" to="/articles">← Articles</Link><div className="mt-4 flex flex-wrap items-start justify-between gap-4"><div><p className="eyebrow">{article.id} · {article.status.replaceAll('_', ' ')}</p><h1 className="page-title">{article.content.title}</h1><p className="mt-2 text-sm text-slate-500">Author: {article.author_id} · Last updated: {new Date(article.updated_at).toLocaleString()} · Version {article.version}</p></div>{canEdit && <Link className="button" to={`/articles/${id}/edit`}>Edit article</Link>}</div>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    {user.role !== 'TECHNICIAN' && <section className="card mt-6 space-y-3"><h2 className="font-semibold">Workflow</h2>{article.published && article.status !== 'published' && <p className="text-sm text-slate-500">The last approved version remains available to technicians.</p>}{article.approval_note && <p className="text-sm"><strong>Review note:</strong> {article.approval_note}</p>}{article.submitted_at && <p className="text-sm text-slate-500">Submitted {new Date(article.submitted_at).toLocaleString()}{article.reviewer_id && ` · Reviewer: ${article.reviewer_id}`}</p>}
      {['draft', 'changes_requested'].includes(article.status) && <button className="button" disabled={busy} onClick={() => transition('submit')}>Submit for review</button>}
      {user.role === 'ADMIN' && article.status === 'pending_review' && <><label className="field">Approval note or reason for changes<textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label><div className="flex flex-wrap gap-3"><button className="button" disabled={busy} onClick={() => transition('approve')}>Approve and publish</button><button className="link" disabled={busy} onClick={() => transition('request_changes')}>Request changes</button></div></>}
      {user.role === 'ADMIN' && article.status !== 'archived' && <button className="link" disabled={busy} onClick={() => { if (window.confirm('Archive this article? It will no longer be visible to technicians.')) transition('archive'); }}>Archive article</button>}
      <details className="text-sm"><summary className="cursor-pointer font-semibold">Status history</summary><ul className="mt-2 space-y-1">{article.status_history.map((item, index) => <li key={index}>{item.status.replaceAll('_', ' ')} · {item.actor_id} · {new Date(item.at).toLocaleString()}{item.note && ` · ${item.note}`}</li>)}</ul></details>
    </section>}
    <article className="card mt-6"><ArticleContent content={article.content} categories={categories} articles={articles} /></article>
  </>;
}
