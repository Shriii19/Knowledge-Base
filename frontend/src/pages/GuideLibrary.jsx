import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Plus, Search } from 'lucide-react';
import { api } from '../services/api';
import { categoryPath, findGuides, indexGuide } from '../services/guide-search';
import './knowledge.css';

import { statusLabels } from './guide-labels';
export function GuideStatus({ status }) {
  return <span className={`guide-status guide-status--${status}`}>{statusLabels[status] || status?.replaceAll('_', ' ')}</span>;
}

export function Articles() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const category = params.get('category') || '';
  const status = params.get('status') || '';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    Promise.all([api.get('/articles'), api.get('/categories')])
      .then(([articles, categories]) => {
        if (current) setData({ articles: articles.data.articles, categories: categories.data.categories });
      })
      .catch((failure) => { if (current) setError(failure.response?.data?.error || 'Could not load troubleshooting guides.'); });
    return () => { current = false; };
  }, []);
  const index = useMemo(() => data?.articles.map((article) => indexGuide(article, data.categories)) || [], [data]);
  const shown = useMemo(() => findGuides(index, { query, category, status }), [index, query, category, status]);
  function updateFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  return <div className="manual-page guide-library">
    <header className="guide-heading">
      <h1 className="page-title">Knowledge Base</h1>
      <Link className="button guide-action" to="/articles/new"><Plus size={17} aria-hidden="true" />Create guide</Link>
    </header>
    {error && <p className="error mt-5" role="alert">{error}</p>}
    <section className="manual-section">
      <div className="guide-filters">
        <label className="field">Search guides<span className="guide-search"><Search size={17} aria-hidden="true" /><input type="search" value={query} onChange={(e) => updateFilter('q', e.target.value)} placeholder="Try Wi-Fi, slow PC, or a Windows error" /></span></label>
        <label className="field">Category<select value={category} onChange={(e) => updateFilter('category', e.target.value)}>
          <option value="">All categories</option>
          {data && category && !data.categories.some((item) => item.id === category) && <option value={category} disabled>{category} (unavailable)</option>}
          {data?.categories.map((item) => <option key={item.id} value={item.id}>{categoryPath(item, data.categories)}</option>)}
        </select></label>
        <label className="field">Status<select value={status} onChange={(e) => updateFilter('status', e.target.value)}>
          <option value="">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      {data && <div className="guide-results-head"><span role="status">{shown.length} {shown.length === 1 ? 'guide' : 'guides'}</span>
        {(query || category || status) && <button className="link" onClick={() => setParams({}, { replace: true })}>Clear filters</button>}
      </div>}
      {!data && !error && <p className="py-6 text-sm text-slate-500" role="status">Loading guides…</p>}
      {data && !shown.length && <div className="guide-empty"><BookOpen size={25} aria-hidden="true" /><p>{data.articles.length ? 'No guides match these filters.' : 'Your library is empty.'}</p>
        {!data.articles.length && <Link className="link" to="/articles/new">Create your first guide</Link>}</div>}
      <ul className="guide-results">
        {shown.map((item) => {
          const topic = data.categories.find((entry) => entry.id === item.content.category_id);
          const steps = item.content.steps?.length || 0;
          return <li key={item.id}><Link className="guide-result" to={`/articles/${item.id}`}>
            <span className="guide-reference">{item.id}</span>
            <div className="guide-result-content"><h2>{item.content.title}</h2><p>{item.content.short_description}</p>
              <div className="guide-meta"><span>{topic?.name || 'Uncategorized'}</span><span>{item.content.decision ? '2 paths' : `${steps} ${steps === 1 ? 'step' : 'steps'}`}</span></div>
            </div><GuideStatus status={item.status} />
          </Link></li>;
        })}
      </ul>
    </section>
  </div>;
}
