import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import CategoryIcon, { categoryIcons } from '../components/CategoryIcon';
import { api } from '../services/api';
import { categoryPath } from '../services/guide-search';
import './knowledge.css';

const empty = { name: '', description: '', icon: 'folder', parent_id: null };
export function Categories() {
  const [categories, setCategories] = useState([]);
  const nameInput = useRef(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try { setCategories((await api.get('/categories')).data.categories); }
    catch (failure) { setError(failure.response?.data?.error || 'Could not load categories.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (showForm) nameInput.current?.focus();
  }, [showForm, editing]);
  function openForm(category) {
    setEditing(category?.id || '');
    setForm(category ? { name: category.name, description: category.description, icon: category.icon, parent_id: category.parent_id } : empty);
    setShowForm(true);
    setError('');
  }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (editing) await api.put(`/categories/${editing}`, form);
      else await api.post('/categories', form);
      setShowForm(false); setEditing(''); setForm(empty); await load();
    } catch (failure) { setError(failure.response?.data?.error || 'Could not save category.'); }
    finally { setBusy(false); }
  }
  async function remove(category, mode) {
    if (!window.confirm(`${mode === 'archive' ? 'Archive' : 'Delete'} ${category.name}?`)) return;
    setBusy(true); setError('');
    try {
      await api.delete(`/categories/${category.id}`, { params: { mode } });
      if (editing === category.id) setShowForm(false);
      await load();
    }
    catch (failure) { setError(failure.response?.data?.error || 'Could not update category.'); }
    finally { setBusy(false); }
  }
  const shown = categories.filter((item) => (filter === 'all' || (filter === 'archived' ? item.archived : !item.archived)) &&
    `${categoryPath(item, categories)} ${item.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="manual-page guide-categories"><header className="guide-heading"><h1 className="page-title">Categories</h1>
    <button className="button guide-action" onClick={() => openForm()}><Plus size={17} aria-hidden="true" />Create category</button></header>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    {showForm && <form className="guide-category-form manual-section grid gap-4 md:grid-cols-2" onSubmit={save}>
      <h2 className="font-semibold md:col-span-2">{editing ? 'Edit category' : 'Create category'}</h2>
      <label className="field">Name<input ref={nameInput} required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="field">Parent category<select disabled={!!editing} value={form.parent_id || ''} onChange={(e) => setForm({ ...form, parent_id: e.target.value || null })}><option value="">Top-level category</option>{categories.filter((item) => !item.archived || item.id === form.parent_id).map((item) => <option key={item.id} value={item.id}>{categoryPath(item, categories)}</option>)}</select></label>
      <label className="field">Description<input maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="field">Icon<select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}>{Object.keys(categoryIcons).map((icon) => <option key={icon}>{icon}</option>)}</select></label>
      <div className="flex gap-4 md:col-span-2"><button className="button" disabled={busy}>{editing ? 'Save changes' : 'Create category'}</button><button type="button" className="link" disabled={busy} onClick={() => setShowForm(false)}>Cancel</button></div>
    </form>}
    <section className="manual-section"><div className="guide-filters category-filters"><label className="field">Search<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or description" /></label><label className="field">Status<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select></label></div>
      <div className="category-index">
        {loading && <p className="py-4 text-sm text-slate-500" role="status">Loading categories…</p>}
        {!loading && !error && !shown.length && <p className="py-4 text-sm text-slate-500">No categories found.</p>}
        {shown.map((item) => {
          const parent = categories.find((cat) => cat.id === item.parent_id);
          return <div key={item.id} className="category-row">
            <CategoryIcon name={item.icon} />
            <div className="min-w-0 flex-1">
              <h2>{parent && <span>{categoryPath(parent, categories)} / </span>}{item.name} {item.archived && <span className="guide-status">Archived</span>}</h2>
              {item.description && <p className="text-sm text-slate-500">{item.description}</p>}
              <Link className="link" to={`/articles?category=${encodeURIComponent(item.id)}`}>Browse guides</Link>
              <span className="category-count">{item.article_count} active</span>
            </div>
            <div className="category-actions">
              <button className="link" disabled={busy} onClick={() => openForm(item)}>Edit</button>
              {!item.archived && <button className="link" disabled={busy} onClick={() => remove(item, 'archive')}>Archive</button>}
              <button className="link" disabled={busy} onClick={() => remove(item, 'delete')}>Delete</button>
            </div>
          </div>;
        })}
      </div>
    </section>
  </div>;
}
