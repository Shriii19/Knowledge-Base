import { Search } from 'lucide-react';
import { Link } from 'react-router-dom';

export const errorMessage = (failure) => failure.response?.data?.error || 'The workspace could not be reached. Please try again.';
export const dateLabel = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const caseReference = (record) => record.case_number ? `#${String(record.case_number).padStart(3, '0')}` : record.id;
export const caseLabel = (record) => `Case ${caseReference(record)}`;
export const caseOutcome = (record) => record.status === 'active' ? 'In progress' : record.issue_resolved ? 'Resolved' : 'Unresolved';

export function PageHeading({ title, description, action }) {
  return <header className="operator-page-head">
    <div><h1 className="page-title">{title}</h1>{description && <p>{description}</p>}</div>
    {action}
  </header>;
}

export function SearchField({ label, value, onChange }) {
  return <label className="operator-search"><Search size={17} aria-hidden="true" /><input aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

export function Notice({ error, message }) {
  return <>{error && <p className="error mt-4" role="alert">{error}</p>}{message && <p className="operator-notice" role="status">{message}</p>}</>;
}

export function CaseBadge({ record }) {
  const tone = record.status === 'active' ? 'open' : record.issue_resolved ? 'resolved' : 'unresolved';
  return <span className={`case-badge case-badge--${tone}`}>{caseOutcome(record)}</span>;
}

function diagnosticDecision(record) {
  if (!record.guide_decision) return '';
  const { question, yes_path, no_path } = record.guide_decision;
  if (record.branch_answer === 'yes') return `${question} Yes · ${yes_path}`;
  if (record.branch_answer === 'no') return `${question} No · ${no_path}`;
  return `${question} Not assessed`;
}

export function CaseList({ cases, query, filter, empty, showResolution = false }) {
  const search = query.trim().toLowerCase();
  const visible = cases.filter((record) =>
    (!filter || caseOutcome(record) === filter) &&
    [caseLabel(record), record.problem, record.client_ref, record.article_title, record.notes, record.resolution,
      showResolution ? diagnosticDecision(record) : ''].filter(Boolean).join(' ').toLowerCase().includes(search));
  return <div className="case-list">
    <div className="case-columns" aria-hidden="true"><span>Case</span><span>Client problem</span><span>Status</span><span>Last update</span></div>
    {visible.length ? <ul>{visible.map((record) => {
      const secondary = showResolution && record.resolution ? record.resolution : record.client_ref;
      const decision = showResolution && diagnosticDecision(record);
      return <li key={record.id}><Link to={`/sessions?case=${encodeURIComponent(record.id)}`} className="case-result">
        <span className="operator-id">{caseLabel(record)}</span>
        <div className="case-list-main"><strong>{record.problem || record.article_title}</strong>{secondary && <p>{secondary}</p>}{decision && <p>{decision}</p>}</div>
        <CaseBadge record={record} />
        <time className="operator-meta" dateTime={record.updated_at || record.created_at}>{dateLabel(record.updated_at || record.created_at)}</time>
      </Link></li>;
    })}</ul> : <p className="operator-empty">{cases.length ? 'No cases match these filters.' : empty}</p>}
  </div>;
}

export function CaseFilters({ query, setQuery, filter, setFilter }) {
  return <div className="operator-toolbar"><SearchField label="Search cases" value={query} onChange={setQuery} />
    <select aria-label="Case status" value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="">All statuses</option>{['In progress', 'Resolved', 'Unresolved'].map((label) => <option key={label}>{label}</option>)}
    </select></div>;
}
