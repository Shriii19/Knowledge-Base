import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { History, NotebookPen, Pencil } from 'lucide-react';
import { api } from '../services/api';
import { sessionForGuide } from '../services/guide-paths';
import GuideContent from './GuideContent';
import { GuideStatus } from './GuideLibrary';
import { statusLabels } from './guide-labels';

function GuideHistory({ article, categories, articles }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState('');
  useEffect(() => {
    let current = true;
    api.get(`/articles/${article.id}/history`)
      .then(({ data }) => { if (current) setHistory(data.history); })
      .catch((failure) => { if (current) setError(failure.response?.data?.error || 'Could not load revision history.'); });
    return () => { current = false; };
  }, [article.id, article.updated_at]);
  const archivedCopy = revision !== '' && history?.[revision]?.snapshot;
  return <div className="guide-history">
    {error && <p role="alert" className="error">{error}</p>}
    {!history && !error && <p role="status">Loading revisions…</p>}
    {!!history?.length && <label className="field">Saved revision<select value={revision} onChange={(e) => setRevision(e.target.value)}>
      <option value="">Choose a revision</option>
      {history.map((entry, i) => <option value={i} key={i}>{new Date(entry.at).toLocaleString()} · {entry.action} · {entry.snapshot?.content?.title}</option>)}
    </select></label>}
    {history?.length === 0 && <p>No saved revisions.</p>}
    {archivedCopy?.content && <div className="guide-history-copy"><h2>{archivedCopy.content.title}</h2><GuideContent key={revision} content={archivedCopy.content} categories={categories} articles={articles} /></div>}
    {!!article.status_history?.length && <div><h3>Status history</h3><ul>{article.status_history.slice().reverse().map((entry, i) => <li key={i}>
      {statusLabels[entry.status] || entry.status?.replaceAll('_', ' ')} · {new Date(entry.at).toLocaleString()} · {entry.actor_id}{entry.note && ` · ${entry.note}`}
    </li>)}</ul></div>}
  </div>;
}

export function ArticleViewer() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [answer, setAnswer] = useState('');
  useEffect(() => {
    let current = true;
    setData(null);
    setError('');
    setShowHistory(false);
    setAnswer('');
    Promise.all([api.get(`/articles/${id}`), api.get('/categories'), api.get('/articles')])
      .then(([item, cats, items]) => {
        if (current) setData({ article: item.data.article, categories: cats.data.categories, articles: items.data.articles });
      })
      .catch((failure) => { if (current) setError(failure.response?.data?.error || 'Could not load this guide.'); });
    return () => { current = false; };
  }, [id]);
  async function transition(action) {
    if (action === 'archive' && !window.confirm('Archive this guide?')) return;
    setBusy(true);
    setError('');
    try {
      const response = await api.post(`/articles/${id}/${action}`);
      setData((value) => value?.article.id === id ? { ...value, article: response.data.article } : value);
    } catch (failure) { setError(failure.response?.data?.error || 'Could not change guide status.'); }
    finally { setBusy(false); }
  }
  if (!data) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading guide…</p>;
  const { article, categories, articles } = data;
  const startSessionUrl = article.status !== 'archived' ? sessionForGuide(id, article.content.decision && answer) : null;
  return <div className="manual-page guide-viewer">
    <header className="guide-heading">
      <div><h1 className="page-title">{article.content.title}</h1>
        <div className="guide-byline"><GuideStatus status={article.status} /><span>Version {article.version || 0}</span><span>Updated {new Date(article.updated_at).toLocaleDateString()}</span></div>
      </div>
      {startSessionUrl && <Link className="button guide-action" to={startSessionUrl}><NotebookPen size={17} aria-hidden="true" />Start session</Link>}
    </header>
    {error && <p className="error mt-4" role="alert">{error}</p>}
    <article key={id} className="manual-section"><GuideContent content={article.content} categories={categories} articles={articles} showContents
      answer={answer} onAnswerChange={setAnswer} startSessionUrl={startSessionUrl} /></article>
    <section className="guide-management">
      <div className="guide-manage"><h2>Manage guide</h2><div>
        <Link className="link guide-action" to={`/articles/${id}/edit`}><Pencil size={15} aria-hidden="true" />Edit guide</Link>
        {article.status === 'draft' && <button className="link" disabled={busy} onClick={() => transition('publish')}>Publish guide</button>}
        {article.status !== 'draft' && <button className="link" disabled={busy} onClick={() => transition('draft')}>Move to draft</button>}
        {article.status !== 'archived' && <button className="link" disabled={busy} onClick={() => transition('archive')}>Archive guide</button>}
        <button type="button" className="link guide-action" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}><History size={15} aria-hidden="true" />Revision history</button>
      </div></div>
      {showHistory && <GuideHistory key={article.updated_at} article={article} categories={categories} articles={articles} />}
    </section>
  </div>;
}
