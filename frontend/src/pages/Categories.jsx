import { useEffect, useState } from 'react';
import { AppWindow, Cloud, Cpu, Headset, Monitor, Network, Printer, Shield, UserRound, Folder } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const icons = { 'app-window': AppWindow, cloud: Cloud, cpu: Cpu, headset: Headset, monitor: Monitor, network: Network, printer: Printer, shield: Shield, user: UserRound, folder: Folder };
const empty = { name: '', description: '', icon: 'folder', parent_id: null };
export function Categories() {
  const { user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try { setCategories((await api.get('/categories')).data.categories); }
    catch (failure) { setError(failure.response?.data?.error || 'Could not load categories.'); }
  }
  useEffect(() => { load(); }, []);
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (editing) await api.put(`/categories/${editing}`, form);
      else await api.post('/categories', form);
      setEditing(''); setForm(empty); await load();
    } catch (failure) { setError(failure.response?.data?.error || 'Could not save category.'); }
    finally { setBusy(false); }
  }
  async function remove(category, mode) {
    if (!window.confirm(`${mode === 'archive' ? 'Archive' : 'Delete'} ${category.name}?`)) return;
    setBusy(true); setError('');
    try { await api.delete(`/categories/${category.id}`, { params: { mode } }); await load(); }
    catch (failure) { setError(failure.response?.data?.error || 'Could not update category.'); }
    finally { setBusy(false); }
  }
  const shown = categories.filter((item) => (filter === 'all' || (filter === 'archived' ? item.archived : !item.archived)) &&
    `${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase()));
  return <><p className="eyebrow">Knowledge workspace</p><h1 className="page-title">Categories</h1>
    <p className="mt-2 text-sm text-slate-500">Organize articles by topic and subcategory.</p>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    {user.role === 'ADMIN' && <form className="card mt-6 grid gap-4 md:grid-cols-2" onSubmit={save}>
      <h2 className="font-semibold md:col-span-2">{editing ? 'Edit category' : 'Create category'}</h2>
      <label className="field">Name<input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="field">Parent category<select disabled={!!editing} value={form.parent_id || ''} onChange={(e) => setForm({ ...form, parent_id: e.target.value || null })}><option value="">Top-level category</option>{categories.filter((item) => !item.archived).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Description<input maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="field">Icon<select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}>{Object.keys(icons).map((icon) => <option key={icon}>{icon}</option>)}</select></label>
      <div className="flex gap-4 md:col-span-2"><button className="button" disabled={busy}>{editing ? 'Save changes' : 'Create category'}</button>{editing && <button type="button" className="link" onClick={() => { setEditing(''); setForm(empty); }}>Cancel</button>}</div>
    </form>}
    <section className="card mt-6"><div className="grid gap-3 sm:grid-cols-2"><label className="field">Search<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or description" /></label><label className="field">Status<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select></label></div>
      <div className="mt-5 divide-y divide-slate-100">{shown.length === 0 && <p className="py-4 text-sm text-slate-500">No categories found.</p>}{shown.map((item) => { const Icon = icons[item.icon] || Folder; const parent = categories.find((cat) => cat.id === item.parent_id); return <div key={item.id} className="flex flex-wrap items-center gap-4 py-4"><Icon size={20} className="text-[#43816e]" /><div className="min-w-0 flex-1"><p className="font-semibold">{item.name} {item.archived && <span className="text-xs text-slate-500">(archived)</span>}</p><p className="text-sm text-slate-500">{parent ? `${parent.name} / ` : ''}{item.description}</p><p className="text-xs text-slate-500">{item.article_count} articles</p></div>{user.role === 'ADMIN' && <div className="flex gap-3"><button className="link" onClick={() => { setEditing(item.id); setForm({ name: item.name, description: item.description, icon: item.icon, parent_id: item.parent_id }); }}>Edit</button>{!item.archived && <button className="link" disabled={busy} onClick={() => remove(item, 'archive')}>Archive</button>}<button className="link" disabled={busy} onClick={() => remove(item, 'delete')}>Delete</button></div>}</div>; })}</div>
    </section>
  </>;
}
