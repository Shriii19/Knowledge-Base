import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { findSimilarCases } from '../services/similar-cases';
import { caseLabel } from './OperatorUI';

export default function SimilarResolvedCases({ problem, requested }) {
  const [candidates, setCandidates] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    api.get('/sessions/resolved-fixes', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setCandidates(data.cases);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [requested, attempt]);

  const query = problem.trim();
  const matches = useMemo(() => query && candidates ? findSimilarCases(query, candidates) : [], [query, candidates]);
  let status = '';
  if (!query) status = 'Describe the client problem to see earlier fixes.';
  else if (failed) status = 'Earlier fixes could not be loaded.';
  else if (!candidates) status = 'Checking earlier cases…';
  else if (!candidates.length) status = 'Suggestions appear after you resolve a case and record its fix.';
  else if (!matches.length) status = 'No similar resolved cases found.';

  return <aside className="operator-similar" aria-labelledby="similar-cases-heading">
    <h2 id="similar-cases-heading" tabIndex={-1}>Similar resolved cases</h2>
    <p role="status" className={status ? 'operator-muted' : 'sr-only'}>
      {status || `${matches.length} similar resolved ${matches.length === 1 ? 'case' : 'cases'}.`}
    </p>
    {failed && query && <button type="button" className="link" onClick={() => {
      setFailed(false); setAttempt((value) => value + 1);
    }}>Try again</button>}
    {matches.length > 0 && <ol className="operator-matches">
      {matches.map((record) => <li key={record.id}>
        <div className="operator-match-reference"><span className="operator-id">{caseLabel(record)}</span>
          {record.completed_at && <time dateTime={record.completed_at}>{new Date(record.completed_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>}
        </div>
        <h3>{record.problem || record.article_title}</h3>
        <dl><dt>Recorded fix</dt><dd>{record.resolution}</dd></dl>
        <Link className="link" to={`/sessions?case=${encodeURIComponent(record.id)}`} target="_blank" rel="noopener noreferrer"
          aria-label={`Open ${caseLabel(record)} in a new tab`}>Open case in a new tab</Link>
      </li>)}
    </ol>}
  </aside>;
}
