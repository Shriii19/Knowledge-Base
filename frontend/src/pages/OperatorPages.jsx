import { useEffect, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { CaseFilters, CaseList, Notice, PageHeading, SearchField, caseOutcome, dateLabel, errorMessage } from './OperatorUI';
import './operator.css';

export { TroubleshootingSessions } from './Cases';

const blankCommand = { name: '', command: '', description: '', platform: '', tags: '' };

export function CommandLibrary() {
  const [commands, setCommands] = useState(null);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const [platform, setPlatform] = useState('');
  const [form, setForm] = useState(blankCommand);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data } = await api.get('/commands');
    setCommands(data.commands);
    setPlatform((current) => data.commands.some((item) => item.platform === current) ? current : '');
  }
  useEffect(() => { load().catch((failure) => setError(errorMessage(failure))); }, []);
  function setQuery(value) {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  }
  function openForm(item) {
    setError(''); setMessage('');
    setEditing(item?.id || 'new');
    setForm(item ? { name: item.name, command: item.command, description: item.description || '', platform: item.platform || '', tags: (item.tags || []).join('\n') } : blankCommand);
    window.scrollTo({ top: 0 });
  }
  async function save(event) {
    event.preventDefault();
    if (busy || !form.name.trim() || !form.command.trim()) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const input = { ...form, tags: form.tags.split('\n').map((tag) => tag.trim()).filter(Boolean) };
      if (editing === 'new') await api.post('/commands', input);
      else await api.put(`/commands/${editing}`, input);
      setEditing(null); setMessage('Command saved.'); await load();
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function archive(item) {
    if (!window.confirm(`Archive “${item.name}”?`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await api.post(`/commands/${item.id}/archive`);
      if (editing === item.id) setEditing(null);
      await load(); setMessage('Command archived.');
    }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function copy(value) {
    setError(''); setMessage('');
    try { await navigator.clipboard.writeText(value); setMessage('Command copied.'); }
    catch { setError('Clipboard access failed. Select the command text to copy it.'); }
  }
  const change = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));
  const visible = (commands || []).filter((item) => (!platform || platform === item.platform) &&
    [item.name, item.command, item.description, item.platform, ...(item.tags || [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const platforms = [...new Set((commands || []).map((item) => item.platform).filter(Boolean))].sort();
  return <div className="operator-page"><PageHeading title="Command library" description={commands && `${commands.length} saved ${commands.length === 1 ? 'command' : 'commands'}`} action={editing === null && <button className="button operator-inline" disabled={busy || !commands} onClick={() => openForm()}><Plus size={16} /> Add command</button>} />
    <Notice error={error} message={message} />
    {editing !== null && <form className="operator-panel operator-intake operator-form" onSubmit={save}>
      <h2>{editing === 'new' ? 'New command' : 'Edit command'}</h2>
      <div className="operator-fields"><label className="field">Name<input required disabled={busy} maxLength={120} value={form.name} onChange={(e) => change('name', e.target.value)} /></label>
        <label className="field">Platform or shell<input disabled={busy} maxLength={80} value={form.platform} onChange={(e) => change('platform', e.target.value)} placeholder="Command Prompt or PowerShell" /></label></div>
      <label className="field">Command<textarea className="operator-mono" required disabled={busy} rows={2} maxLength={4000} value={form.command} onChange={(e) => change('command', e.target.value)} /></label>
      <label className="field">Description<textarea disabled={busy} rows={2} maxLength={1000} value={form.description} onChange={(e) => change('description', e.target.value)} /></label>
      <label className="field"><span>Tags <span className="operator-optional">(one per line)</span></span><textarea disabled={busy} rows={2} value={form.tags} onChange={(e) => change('tags', e.target.value)} /></label>
      <div className="operator-actions"><button className="button" disabled={busy || !form.name.trim() || !form.command.trim()}>{busy ? 'Saving…' : 'Save command'}</button><button type="button" className="link" disabled={busy} onClick={() => setEditing(null)}>Cancel</button></div>
    </form>}
    <section className="operator-register" aria-label="Saved commands">
      <div className="operator-toolbar"><SearchField label="Search commands" value={query} onChange={setQuery} />
        <select aria-label="Filter by platform or shell" value={platform} onChange={(event) => setPlatform(event.target.value)}><option value="">All platforms</option>{platforms.map((name) => <option key={name}>{name}</option>)}</select></div>
      {!commands ? !error && <p role="status">Loading commands…</p> : !visible.length ? <p className="operator-empty">{commands.length ? 'No commands match your search.' : 'No commands saved yet.'}</p> : <div className="operator-commands">
        <div className="operator-command-columns" aria-hidden="true"><span>Command and purpose</span><span>Terminal syntax</span></div>
        {visible.map((item) => <article className="operator-command" key={item.id}>
          <div><h2>{item.name}</h2>{item.description && <p>{item.description}</p>}
            {item.tags?.length > 0 && <span className="operator-meta">{item.tags.join(' · ')}</span>}
          </div>
          <div className="operator-syntax"><div className="operator-syntax-head"><span>{item.platform || 'Any platform'}</span>
            <button className="operator-copy" onClick={() => copy(item.command)} aria-label={`Copy ${item.name}`}><Copy size={14} /> Copy</button></div>
            <pre><code>{item.command}</code></pre>
            <div className="operator-command-actions"><button className="link" disabled={busy} onClick={() => openForm(item)}>Edit</button><button className="link" disabled={busy} onClick={() => archive(item)}>Archive</button></div>
          </div>
        </article>)}</div>}
    </section></div>;
}

export function DiagnosticHistory() {
  const [diagnostics, setDiagnostics] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { api.get('/diagnostics').then(({ data }) => setDiagnostics(data.diagnostics)).catch((failure) => setError(errorMessage(failure))); }, []);
  const visible = (diagnostics || []).filter((item) => [item.client_ref, item.article_id, item.session_id, item.result, item.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="operator-page"><PageHeading title="Diagnostic history" /><Notice error={error} />
    <section className="operator-register" aria-label="Diagnostic entries"><div className="operator-toolbar"><SearchField label="Search diagnostic entries" value={query} onChange={setQuery} /></div>
      {!diagnostics ? !error && <p role="status">Loading diagnostics…</p> : !visible.length ? <p className="operator-empty">{diagnostics.length ? 'No diagnostic entries match your search.' : 'No diagnostic results recorded yet.'}</p> :
        <ol className="operator-history">{visible.map((item) => <li key={item.id}>
          <div><time dateTime={item.created_at}>{dateLabel(item.created_at)}</time><span className="operator-id">{item.client_ref || item.article_id}</span></div>
          <div><p className="operator-result">{item.result}</p>{item.notes && <p className="operator-muted">{item.notes}</p>}<small>{item.issue_resolved ? 'Resolved at this check' : 'Unresolved at this check'}</small>
            <div className="operator-actions"><Link className="link" to={`/sessions?case=${encodeURIComponent(item.session_id)}`}>View case</Link><Link className="link" to={`/articles/${item.article_id}`}>View guide</Link></div></div>
        </li>)}</ol>}
    </section></div>;
}

export function Reports() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  useEffect(() => {
    Promise.all([api.get('/reports'), api.get('/sessions')]).then(([summary, cases]) => setData({ reports: summary.data.reports, cases: cases.data.sessions })).catch((failure) => setError(errorMessage(failure)));
  }, []);
  const reports = data?.reports;
  // The aggregate and case history are loaded separately. Count the same case snapshot shown below.
  const counts = { 'In progress': 0, Resolved: 0, Unresolved: 0 };
  for (const record of data?.cases || []) counts[caseOutcome(record)]++;
  return <div className="operator-page"><PageHeading title="Reports" /><Notice error={error} />
    {!reports ? !error && <p role="status">Loading reports…</p> : <>
      <dl className="operator-stats" aria-label="Case totals">{[['Support cases', data.cases.length], ...Object.entries(counts)].map(([name, count]) => <div key={name}><dt>{name}</dt><dd>{count}</dd></div>)}</dl>
      <section className="operator-panel"><div className="operator-section-head"><h2>Case history</h2><span className="operator-meta">{counts.Resolved + counts.Unresolved} completed</span></div>
        <CaseFilters {...{ query, setQuery, filter, setFilter }} /><CaseList cases={data.cases} query={query} filter={filter} showResolution empty="No cases recorded yet." />
      </section>
      <section className="operator-panel"><h2>Knowledge base activity</h2><dl className="operator-totals">{[['Total guides', reports.articles], ['Published', reports.article_statuses.published], ['Draft', reports.article_statuses.draft], ['Archived', reports.article_statuses.archived], ['Active categories', reports.categories], ['Diagnostic records', reports.diagnostic_records]].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl></section>
    </>}
  </div>;
}

export function Settings() {
  const [workspaceName, setWorkspaceName] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.get('/settings', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setWorkspaceName(data.settings.workspace_name);
    }).catch((failure) => { if (!controller.signal.aborted) setError(errorMessage(failure)); });
    return () => controller.abort();
  }, []);
  async function save(event) {
    event.preventDefault();
    if (busy || !workspaceName?.trim()) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const { data } = await api.put('/settings', { workspace_name: workspaceName });
      setWorkspaceName(data.settings.workspace_name); setMessage('Workspace settings saved.');
      window.dispatchEvent(new CustomEvent('workspace-settings-updated', { detail: data.settings.workspace_name }));
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <div className="operator-page"><PageHeading title="Settings" /><Notice error={error} message={message} />
    <section className="operator-setting"><h2>Workspace</h2><form className="operator-form" onSubmit={save}>
      <label className="field">Workspace name<input required disabled={busy || workspaceName === null} maxLength={120} value={workspaceName ?? ''} onChange={(e) => setWorkspaceName(e.target.value)} /></label>
      <div><button className="button" disabled={busy || !workspaceName?.trim()}>{busy ? 'Saving…' : 'Save settings'}</button></div></form></section>
    <section className="operator-setting"><h2>Data storage</h2><div><p>Records are stored locally in SQLite by default. Firebase installations use Firestore.</p><Link className="link mt-3 inline-block" to="/system-status">View system status</Link></div></section>
  </div>;
}
