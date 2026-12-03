import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronRight, Plus, Search, Terminal } from 'lucide-react';
import { api } from '../services/api';
import { findGuides, indexGuide } from '../services/guide-search';
import { caseLabel } from './OperatorUI';

function recentActivity({ articles, sessions, diagnostics }) {
  const cases = sessions.map((item) => ({
    key: 'case-' + item.id, title: item.problem || item.article_title,
    type: item.status === 'completed' ? (item.issue_resolved ? 'Case resolved' : 'Closed unresolved') : 'Case in progress',
    at: item.updated_at || item.created_at, url: '/sessions?case=' + encodeURIComponent(item.id)
  }));
  const findings = diagnostics.map((item) => ({
    key: 'diagnostic-' + item.id, title: item.result, type: 'Diagnostic recorded', at: item.created_at,
    url: '/sessions?case=' + encodeURIComponent(item.session_id)
  }));
  const guides = articles.map((item) => ({
    key: 'guide-' + item.id, title: item.content.title,
    type: item.status === 'published' ? 'Guide updated' : item.status === 'archived' ? 'Guide archived' : 'Draft updated',
    at: item.updated_at || item.created_at, url: '/articles/' + encodeURIComponent(item.id)
  }));
  return [...cases, ...findings, ...guides].filter((item) => item.at)
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);
}

function SectionLink({ to, children }) {
  return <Link className="desk-section-link" to={to}>{children}<ArrowRight size={14} aria-hidden="true" /></Link>;
}

function GuideIndex({ data, error }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const index = useMemo(() => data?.articles.filter((item) => item.status === 'published')
    .map((item) => indexGuide(item, data.categories)) || [], [data]);
  const results = useMemo(() => findGuides(index, { query }), [index, query]);
  const libraryUrl = '/articles' + (query.trim() ? '?status=published&q=' + encodeURIComponent(query.trim()) : '?status=published');
  return <section className="desk-guide-index" aria-labelledby="index-heading">
    <div className="desk-index-head">
      <div className="desk-section-head"><h2 id="index-heading">Troubleshooting guides</h2><span className="desk-edition-count">{data ? index.length + ' published' : '—'}</span></div>
      <form role="search" className="desk-index-search" onSubmit={(event) => { event.preventDefault(); navigate(libraryUrl); }}>
        <Search size={19} aria-hidden="true" />
        <input type="search" aria-label="Search troubleshooting guides" placeholder="Search symptoms or commands" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit" aria-label="Open search results in the knowledge base"><ArrowRight size={18} /></button>
      </form>
    </div>
    <div className="desk-index-body">
      {results.slice(0, 4).map(({ id, content }) => {
        const category = data.categories.find((item) => item.id === content.category_id)?.name || 'General';
        return <Link key={id} to={'/articles/' + encodeURIComponent(id)} className="desk-guide-row">
          <span className="desk-guide-id">{id}</span>
          <span className="desk-guide-entry"><strong>{content.title}</strong><small>{category}<span aria-hidden="true">/</span>{content.decision ? '2 paths' : `${content.steps.length} ${content.steps.length === 1 ? 'step' : 'steps'}`}</small></span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>;
      })}
      {!results.length && <p className="desk-empty" role="status">{error ? 'Guides are unavailable.' : !data ? 'Loading guides…' : query.trim() ? 'No published guides match this search.' : 'No guides have been published yet.'}</p>}
      <div className="desk-index-foot"><SectionLink to={libraryUrl}>{query.trim() ? 'See all search results' : 'Browse the knowledge base'}</SectionLink></div>
    </div>
  </section>;
}

function CaseQueue({ data, error }) {
  const cases = data?.sessions || [];
  const open = cases.filter((item) => item.status === 'active')
    .sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at));
  const resolved = cases.filter((item) => item.status === 'completed' && item.issue_resolved).length;
  return <section className="desk-queue" aria-labelledby="queue-heading">
    <div className="desk-section-head"><h2 id="queue-heading">Case queue</h2><SectionLink to="/sessions">Sessions</SectionLink></div>
    <dl className="desk-tally">{[['In progress', open.length, '/sessions'], ['Resolved', resolved, '/reports']].map(([label, value, route]) => <div key={label}>
      <dt>{label}</dt><dd><Link aria-label={(data ? value : '—') + ' ' + label.toLowerCase() + ' cases'} to={route}>{data ? value : '—'}</Link></dd>
    </div>)}</dl>
    {open.slice(0, 2).map((item) => <Link to={'/sessions?case=' + encodeURIComponent(item.id)} key={item.id} className="desk-open-case">
      <span>{caseLabel(item)}</span><strong>{item.problem || item.article_title}</strong><ChevronRight size={15} aria-hidden="true" />
    </Link>)}
    {!open.length && <p className="desk-queue-note">{data ? 'No cases are currently in progress.' : error ? 'Sessions are unavailable.' : 'Loading sessions…'}</p>}
  </section>;
}

function CommandReference({ data, error }) {
  return <section className="desk-reference" aria-labelledby="commands-heading">
    <div className="desk-section-head"><h2 id="commands-heading">Command reference</h2><SectionLink to="/commands">Library</SectionLink></div>
    {data?.commands.slice(0, 3).map((item) => <Link key={item.id} to={'/commands?q=' + encodeURIComponent(item.command)} className="desk-command-row">
      <Terminal size={15} aria-hidden="true" /><span><code>{item.command}</code><small>{item.name}</small></span><ChevronRight size={15} aria-hidden="true" />
    </Link>)}
    {!data?.commands.length && <p className="desk-empty">{data ? 'No commands saved yet.' : error ? 'Commands are unavailable.' : 'Loading commands…'}</p>}
  </section>;
}

export function Overview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    async function load() {
      const endpoints = ['articles', 'categories', 'sessions', 'commands', 'diagnostics'];
      const values = await Promise.all(endpoints.map(async (key) => {
        const response = await api.get('/' + key, { signal: controller.signal });
        return [key, response.data[key]];
      }));
      if (!controller.signal.aborted) setData(Object.fromEntries(values));
    }
    load().catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  const activity = data ? recentActivity(data) : [];
  return <div className="desk-overview">
    <header className="desk-page-heading"><h1 className="desk-title">Desk overview</h1>
      <Link to="/sessions?new=1" className="button desk-primary"><Plus size={16} aria-hidden="true" />New session</Link>
    </header>
    {error && <div className="desk-load-error error" role="alert">Couldn’t load workspace data. <button className="link" onClick={() => setAttempt((value) => value + 1)}>Try again</button></div>}
    <div className="desk-dashboard-columns">
      <GuideIndex data={data} error={error} />
      <div className="desk-log-column">
        <CaseQueue data={data} error={error} />
        <section className="desk-journal" aria-labelledby="recent-heading">
          <div className="desk-section-head"><h2 id="recent-heading">Recent activity</h2></div>
          <ol>{activity.map(({ key, title, type, at, url }) => <li key={key}><Link to={url} className="desk-feed-entry">
            <span className="desk-feed-meta"><span>{type}</span><time dateTime={at} title={new Date(at).toLocaleString()}>{new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time></span>
            <strong>{title}</strong>
          </Link></li>)}</ol>
          {!activity.length && <p className="desk-empty">{data ? 'No activity recorded yet.' : error ? 'Activity is unavailable.' : 'Loading activity…'}</p>}
        </section>
      </div>
      <CommandReference data={data} error={error} />
    </div>
  </div>;
}
