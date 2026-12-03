import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { categoryPath } from '../services/guide-search';
import { editableGuideStep, guidePayload, moveGuideStep } from '../services/guide-draft';
import RichText, { blankRich } from '../components/RichText';
import ArticleContent from './GuideContent';
import { fieldLabels as labels } from './guide-labels';

export { Articles } from './GuideLibrary';
export { ArticleViewer } from './GuideViewer';

const emptyStep = () => ({ content: blankRich(), commands: [], expected_outputs: [], warnings: [], information: [], checklist: [] });
const emptyArticle = () => ({ title: '', slug: '', short_description: '', category_id: '', subcategory_id: null, problem: blankRich(), symptoms: [], causes: [], operating_systems: [], prerequisites: [], tools: [], steps: [], resolution: blankRich(), verification: [], tags: [], related_article_ids: [] });
const errorText = (failure) => [failure.response?.data?.error || 'Request failed. Please try again.', ...(failure.response?.data?.details || [])].join(' ');
const lines = (value) => value.split('\n');
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 200);

function ListField({ label, value, onChange }) {
  return <label className="field">{label}<span className="text-xs font-normal text-slate-500">One item per line</span><textarea rows={3} value={value.join('\n')} onChange={(e) => onChange(lines(e.target.value))} /></label>;
}
function BlockField({ label, value, onChange }) {
  return <div className="space-y-2"><p className="text-sm font-semibold text-slate-700">{label}</p>{value.map((block, index) => <div key={index} className="flex items-start gap-2"><label className="field flex-1"><span className="sr-only">{label} {index + 1}</span><textarea rows={3} value={block} onChange={(e) => onChange(value.map((item, i) => i === index ? e.target.value : item))} /></label><button type="button" className="link" onClick={() => onChange(value.filter((_, i) => i !== index))}>Remove</button></div>)}<button type="button" className="link" onClick={() => onChange([...value, ''])}>Add {label.toLowerCase()} block</button></div>;
}

function RelatedGuides({ id, articles, selected, onChange }) {
  const active = articles.filter((item) => item.id !== id && item.status !== 'archived');
  const unavailable = selected.filter((value) => !active.some((item) => item.id === value));
  function toggle(value) {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  }
  return <fieldset><legend className="text-sm font-semibold">Related guides</legend>
    <div className="mt-2 max-h-40 space-y-1 overflow-auto">
      {unavailable.length > 0 && <p className="text-sm text-amber-800">Uncheck unavailable guides to save this revision.</p>}
      {unavailable.map((value) => <label key={value} className="block text-sm">
        <input type="checkbox" checked onChange={() => toggle(value)} /> {value} · {articles.find((item) => item.id === value)?.content.title || 'Unknown guide'} (unavailable)
      </label>)}
      {active.map((item) => <label key={item.id} className="block text-sm">
        <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} /> {item.id} · {item.content.title}
      </label>)}
    </div>
  </fieldset>;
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
    let current = true;
    setLoaded(false);
    setError('');
    setPreview(false);
    Promise.all([api.get('/categories'), api.get('/articles'), ...(id ? [api.get(`/articles/${id}`)] : [])])
      .then(([cats, items, existing]) => {
        if (!current) return;
        setCategories(cats.data.categories);
        setArticles(items.data.articles);
        const content = existing?.data.article.content;
        setForm({ ...emptyArticle(), ...content, steps: (content?.steps || []).map((step) => editableGuideStep({ ...emptyStep(), ...step })) });
        setLoaded(true);
      })
      .catch((failure) => { if (current) setError(errorText(failure)); });
    return () => { current = false; };
  }, [id]);
  function change(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function changeStep(index, key, value) { setForm((current) => ({ ...current, steps: current.steps.map((step, i) => i === index ? { ...step, [key]: value } : step) })); }
  function changeDecision(key, value) {
    setForm((current) => ({ ...current, decision: { ...current.decision, [key]: value } }));
  }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const payload = guidePayload(form);
      const { data } = id ? await api.put(`/articles/${id}`, payload) : await api.post('/articles', payload);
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
  const topCategories = categories.filter((item) => !item.parent_id && !item.archived);
  const subcategories = categories.filter((item) => !item.archived && isDescendant(item));
  function unavailableOption(value, available) {
    if (!value || available.some((item) => item.id === value)) return null;
    const name = categories.find((item) => item.id === value)?.name || value;
    return <option value={value} disabled>{name} (unavailable)</option>;
  }
  return <div className="manual-page guide-editor">
    <header className="guide-heading"><div><h1 className="page-title">{id ? `Edit ${id}` : 'Create guide'}</h1>
      <p className="guide-subtitle">Save your changes as a draft, then publish the guide when it is ready.</p></div></header>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    <form className="manual-section guide-edit-form" onSubmit={save} inert={busy || undefined} aria-busy={busy}>
      <div className="grid gap-4 md:grid-cols-2"><label className="field">Title<input required maxLength={200} value={form.title} onChange={(e) => { const title = e.target.value; setForm((current) => ({ ...current, title, slug: !id && (!current.slug || current.slug === slugify(current.title)) ? slugify(title) : current.slug })); }} /></label><label className="field">Slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={200} value={form.slug} onChange={(e) => change('slug', e.target.value)} /></label>
      <label className="field md:col-span-2">Short description<textarea maxLength={500} value={form.short_description} onChange={(e) => change('short_description', e.target.value)} /></label>
      <label className="field">Category<select required value={form.category_id} onChange={(e) => setForm((current) => ({ ...current, category_id: e.target.value, subcategory_id: null }))}><option value="">Select category</option>{unavailableOption(form.category_id, topCategories)}{topCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Subcategory<select value={form.subcategory_id || ''} onChange={(e) => change('subcategory_id', e.target.value || null)}><option value="">None</option>{unavailableOption(form.subcategory_id, subcategories)}{subcategories.map((item) => <option key={item.id} value={item.id}>{categoryPath(item, categories, form.category_id)}</option>)}</select></label></div>
      <RichText label="Problem description" value={form.problem} onChange={(value) => change('problem', value)} />
      <div className="grid gap-4 md:grid-cols-2">{['symptoms', 'causes', 'operating_systems', 'prerequisites', 'tools', 'tags'].map((key) => <ListField key={key} label={labels[key]} value={form[key]} onChange={(value) => change(key, value)} />)}</div>
      <section>
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Troubleshooting steps</h2>
          <button type="button" className="link" onClick={() => change('steps', [...form.steps, editableGuideStep(emptyStep())])}>Add step</button>
        </div>
        {form.decision && <fieldset className="guide-decision-fields">
          <legend>Decision</legend>
          <label className="field">Question<input required maxLength={500} value={form.decision.question} onChange={(event) => changeDecision('question', event.target.value)} /></label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="field">Yes path label<input required maxLength={500} value={form.decision.yes_path} onChange={(event) => changeDecision('yes_path', event.target.value)} /></label>
            <label className="field">No path label<input required maxLength={500} value={form.decision.no_path} onChange={(event) => changeDecision('no_path', event.target.value)} /></label>
          </div>
        </fieldset>}
        <div className="mt-3 space-y-4">{form.steps.map((step, index) => <div key={step.editorKey} className="guide-edit-step space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Step {index + 1}</h3>
            <div className="flex flex-wrap items-center gap-4">
              {form.decision && <>
                <button type="button" className="link" disabled={index === 0} aria-label={`Move step ${index + 1} up`}
                  onClick={() => change('steps', moveGuideStep(form.steps, index, -1))}>Move up</button>
                <button type="button" className="link" disabled={index === form.steps.length - 1} aria-label={`Move step ${index + 1} down`}
                  onClick={() => change('steps', moveGuideStep(form.steps, index, 1))}>Move down</button>
              </>}
              <button type="button" className="link" aria-label={`Remove step ${index + 1}`} onClick={() => change('steps', form.steps.filter((_, i) => i !== index))}>Remove step</button>
            </div>
          </div>
          {form.decision && <label className="field">Path for step {index + 1}
            <select value={step.path || ''} onChange={(event) => changeStep(index, 'path', event.target.value)}>
              <option value="">Both paths</option><option value="yes">Yes · {form.decision.yes_path}</option><option value="no">No · {form.decision.no_path}</option>
            </select>
          </label>}
          <RichText label="Step instructions" value={step.content} onChange={(value) => changeStep(index, 'content', value)} />
          <div className="grid gap-4 md:grid-cols-2">
            {[['commands', 'Command'], ['expected_outputs', 'Expected output']].map(([key, label]) => <BlockField key={key} label={label} value={step[key]} onChange={(value) => changeStep(index, key, value)} />)}
            {[['warnings', 'Warnings'], ['information', 'Information callouts'], ['checklist', 'Checklist']].map(([key, label]) => <ListField key={key} label={label} value={step[key]} onChange={(value) => changeStep(index, key, value)} />)}
          </div>
        </div>)}</div>
      </section>
      <RichText label="Resolution" value={form.resolution} onChange={(value) => change('resolution', value)} />
      <ListField label={labels.verification} value={form.verification} onChange={(value) => change('verification', value)} />
      <RelatedGuides id={id} articles={articles} selected={form.related_article_ids} onChange={(value) => change('related_article_ids', value)} />
      <div className="flex flex-wrap gap-4"><button className="button" disabled={busy}>{busy ? 'Saving...' : 'Save as draft'}</button><button type="button" className="link" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview'}</button><Link className="link" to={id ? `/articles/${id}` : '/articles'}>Cancel</Link></div>
    </form>
    {preview && <section className="guide-preview"><p className="guide-meta">Preview</p><h2 className="mb-6 mt-2 text-2xl font-semibold">{form.title || 'Untitled guide'}</h2><ArticleContent content={form} categories={categories} articles={articles} /></section>}
  </div>;
}
