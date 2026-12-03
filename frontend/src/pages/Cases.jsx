import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, Plus } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { richTextContent } from '../services/guide-search';
import { guideSteps } from '../services/guide-paths';
import { caseDraft, caseFieldLabels, changedCaseFields, refreshCaseDraft } from '../services/case-draft';
import { CaseBadge, CaseFilters, CaseList, Notice, PageHeading, caseReference, dateLabel, errorMessage } from './OperatorUI';
import SimilarResolvedCases from './SimilarResolvedCases';

const caseUrl = (id) => `/sessions?case=${encodeURIComponent(id)}`;
const isBranchAnswer = (value) => value === 'yes' || value === 'no';
const answerLabel = (answer) => answer === 'yes' ? 'Yes' : 'No';

function BackToCases() {
  return <Link className="operator-back" to="/sessions"><ChevronLeft size={16} /> All sessions</Link>;
}

function NewCase({ guideId, answer }) {
  const navigate = useNavigate();
  const [articles, setArticles] = useState(null);
  const [articleId, setArticleId] = useState(guideId || '');
  const [problem, setProblem] = useState('');
  const [historyRequested, setHistoryRequested] = useState(false);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const selectedGuide = articles?.find((item) => item.id === articleId);
  const decision = selectedGuide?.content.decision;
  const selectedAnswer = articleId === guideId && decision && isBranchAnswer(answer) ? answer : null;
  useEffect(() => {
    let current = true;
    mounted.current = true;
    api.get('/articles').then(({ data }) => {
      if (current) setArticles(data.articles.filter((item) => item.status !== 'archived'));
    }).catch((failure) => { if (current) setError(errorMessage(failure)); });
    return () => { current = false; mounted.current = false; };
  }, []);
  async function start(event) {
    event.preventDefault();
    if (busy || !problem.trim() || !selectedGuide) return;
    setBusy(true); setError('');
    try {
      const fields = { article_id: articleId, client_ref: reference, problem: problem.trim() };
      if (selectedAnswer) fields.branch_answer = selectedAnswer;
      const { data } = await api.post('/sessions', fields);
      if (mounted.current) navigate(caseUrl(data.session.id), { replace: true });
    } catch (failure) { setError(errorMessage(failure)); setBusy(false); }
  }
  return <><BackToCases /><PageHeading title="New support case" />
    <Notice error={error} />
    <div className="operator-case-intake">
      <form className="operator-intake-details operator-form" onSubmit={start}>
        <label className="field">Client problem<textarea required disabled={busy} rows={4} maxLength={4000} placeholder="What did the client report?" value={problem} onChange={(event) => {
          setProblem(event.target.value);
          if (event.target.value.trim()) setHistoryRequested(true);
        }} /></label>
        {problem.trim() && <a className="link operator-similar-jump" href="#similar-cases-heading">See similar resolved cases</a>}
        <label className="field"><span>Client or incident reference <span className="operator-optional">(optional)</span></span>
          <input disabled={busy} maxLength={200} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Client name, device, or ticket number" /></label>
        <label className="field">Troubleshooting guide<select required disabled={busy} value={articleId} onChange={(event) => setArticleId(event.target.value)}>
          <option value="">Select a guide</option>{articles?.map((item) => <option key={item.id} value={item.id}>{item.content.title} · {item.id}{item.status === 'draft' ? ' (draft)' : ''}</option>)}
        </select></label>
        {selectedAnswer && <div className="operator-branch-preview"><strong>{decision.question}</strong><p>{answerLabel(selectedAnswer)} · {decision[selectedAnswer + '_path']}</p></div>}
        {articles?.length === 0 && <p>Create a <Link className="link" to="/articles/new">troubleshooting guide</Link> to start a case.</p>}
        <div className="operator-actions"><button className="button" disabled={busy || !selectedGuide || !problem.trim()}>{busy ? 'Starting…' : 'Start session'}</button><Link className="link" to="/sessions">Cancel</Link></div>
      </form>
      <SimilarResolvedCases problem={problem} requested={historyRequested} />
    </div></>;
}

function ChecklistSteps({ entries, start = 1, checked, disabled, toggleStep }) {
  if (!entries.length) return null;
  return <ol className="operator-steps" start={start}>{entries.map(({ step, index }, offset) =>
      <li key={index}><label className="operator-step">
        <input type="checkbox" checked={checked.includes(index)} disabled={disabled} onChange={() => toggleStep(index)} />
        <span><span className="operator-step-number">Step {start + offset}</span><span className="operator-step-text">{richTextContent(step.content) || `Follow step ${start + offset} in the guide.`}</span></span>
      </label>
      <div className="operator-step-details">
        {(step.warnings || []).filter(Boolean).map((item, i) => <p key={i} className="operator-warning"><strong>Caution</strong> {item}</p>)}
        {(step.commands || []).filter(Boolean).map((cmd, i) => <pre key={i}><code>{cmd}</code></pre>)}
        {(step.expected_outputs || []).filter(Boolean).map((item, i) => <p key={i}><strong>Expected result</strong> {item}</p>)}
        {(step.information || []).filter(Boolean).map((item, i) => <p key={i}>{item}</p>)}
        {!!step.checklist?.filter(Boolean).length && <ul>{step.checklist.filter(Boolean).map((item, i) => <li key={i}>{item}</li>)}</ul>}
      </div></li>)}</ol>;
}

function GuideChecklist({ record, busy, toggleStep, selectAnswer }) {
  const decision = record.guide_decision;
  const answer = isBranchAnswer(record.branch_answer) ? record.branch_answer : null;
  const checked = record.completed_steps || [];
  const closed = record.status === 'completed';
  const steps = record.guide_steps || [];
  const { before: initial, after: following } = guideSteps({ steps, decision }, answer);
  const visible = [...initial, ...following];
  const completed = visible.filter(({ index }) => checked.includes(index)).length;
  const checklist = { checked, disabled: busy || closed, toggleStep };
  const hasCheckedBranch = answer && following.some(({ step, index }) => step.path === answer && checked.includes(index));

  return <section className="operator-panel"><div className="operator-section-head"><h2>Guide checklist</h2><span className="operator-meta">{completed} of {visible.length} checked</span></div>
    <Link className="operator-guide-link" to={`/articles/${record.article_id}`}><BookOpen size={16} /> {record.article_title}</Link>
    <ChecklistSteps entries={initial} {...checklist} />
    {decision && <section className="operator-branch" aria-label="Guide decision">
      <h3>{decision.question}</h3>
      {!closed && <div className="operator-branch-options" role="group" aria-label={decision.question}>
        {['yes', 'no'].map((value) => <button key={value} type="button" disabled={busy} aria-pressed={answer === value}
          onClick={() => { if (value !== answer) selectAnswer(value); }}>{answerLabel(value)}</button>)}
      </div>}
      {closed && <p><strong>Answer</strong> {answer ? answerLabel(answer) : 'Not assessed'}</p>}
      {answer && <p><strong>Selected path</strong> {decision[answer + '_path']}</p>}
      {!closed && hasCheckedBranch && <p className="operator-meta">Changing the answer clears checks specific to this path.</p>}
    </section>}
    <ChecklistSteps entries={following} start={initial.length + 1} {...checklist} />
    {!steps.length && <p className="operator-muted">This guide has no listed steps. Record the checks you perform in the case notes.</p>}
  </section>;
}

function CaseDetail({ id }) {
  const [record, setRecord] = useState(null);
  const [draft, setDraft] = useState(null);
  const [closing, setClosing] = useState(false);
  const [result, setResult] = useState('');
  const [diagnosticNotes, setDiagnosticNotes] = useState('');
  const [diagnosticResolved, setDiagnosticResolved] = useState(false);
  const [diagnosing, setDiagnosing] = useState(false);
  const [outcome, setOutcome] = useState('');
  const [resolution, setResolution] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState([]);
  const [recovery, setRecovery] = useState('');
  useEffect(() => {
    let current = true;
    api.get(`/sessions/${id}`).then(({ data: { session } }) => {
      if (!current) return;
      setRecord(session);
      setDraft(caseDraft(session));
    }).catch((failure) => { if (current) setError(errorMessage(failure)); });
    return () => { current = false; };
  }, [id]);

  async function changeCase(work) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await work(); }
    catch (failure) {
      if (failure.response?.status !== 409) { setError(errorMessage(failure)); return; }
      try {
        const { data: { session } } = await api.get(`/sessions/${id}`);
        const merged = refreshCaseDraft(record, draft, session);
        setRecord(session); setDraft(merged.draft); setConflicts(merged.conflicts);
        if (session.status === 'completed') {
          const fields = Object.entries(changedCaseFields(session, merged.draft)).map(([key, value]) => [caseFieldLabels[key], value || '(cleared)']);
          if (diagnosing) fields.push(['Diagnostic result', result], ['Action taken or notes', diagnosticNotes]);
          if (closing) fields.push(['Outcome', outcome], ['Resolution summary', resolution]);
          setRecovery(fields.filter(([, value]) => value.trim()).map(([label, value]) => `${label}\n${value}`).join('\n\n'));
          setError('Another window completed this case. The final record is shown below.');
        } else {
          setError('Another window updated this case. Your edits are still here. Review the refreshed record before saving again.');
        }
      } catch (refreshFailure) {
        setError(`Your edits are still here. The latest case could not be loaded. ${errorMessage(refreshFailure)}`);
      }
    }
    finally { setBusy(false); }
  }
  function save(fields, text, complete = false) {
    return changeCase(async () => {
      const path = `/sessions/${id}`;
      const body = { ...fields, expected_revision: record.revision || 0 };
      const { data } = complete ? await api.post(`${path}/complete`, body) : await api.put(path, body);
      setRecord((previous) => ({ ...previous, ...data.session }));
      if (complete || Object.keys(caseFieldLabels).some((key) => Object.hasOwn(fields, key))) {
        setDraft(caseDraft(data.session)); setConflicts([]);
      }
      setMessage(text);
    });
  }
  function toggleStep(index) {
    const previous = record.completed_steps || [];
    const checked = previous.includes(index) ? previous.filter((value) => value !== index) : [...previous, index];
    return save({ completed_steps: checked }, 'Checklist saved.');
  }
  function startDiagnostic() {
    setResult(''); setDiagnosticNotes('');
    setDiagnosticResolved(Boolean(record.issue_resolved));
    setDiagnosing(true);
  }
  function startResolution() {
    setOutcome(record.issue_resolved ? 'resolved' : '');
    setResolution(record.resolution || '');
    setClosing(true);
  }
  async function addDiagnostic(event) {
    event.preventDefault();
    await changeCase(async () => {
      const { data } = await api.post(`/sessions/${id}/diagnostics`, {
        result, notes: diagnosticNotes, issue_resolved: diagnosticResolved, expected_revision: record.revision || 0
      });
      setRecord((previous) => ({ ...previous, diagnostics: [...previous.diagnostics, data.diagnostic],
        revision: (previous.revision || 0) + 1, issue_resolved: diagnosticResolved, updated_at: data.diagnostic.created_at }));
      setResult(''); setDiagnosticNotes(''); setDiagnosing(false); setMessage('Diagnostic result recorded.');
    });
  }
  function finish(event) {
    event.preventDefault();
    if (diagnosing || !outcome || !resolution.trim() || (record.problem && !draft.problem.trim())) return;
    save({ ...changedCaseFields(record, draft), issue_resolved: outcome === 'resolved', resolution: resolution.trim() }, 'Case completed.', true);
  }
  if (!record) return <><BackToCases />{error ? <Notice error={error} /> : <p role="status">Loading case…</p>}</>;
  const active = record.status !== 'completed';
  const changes = changedCaseFields(record, draft);
  const dirty = Object.keys(changes).length > 0;
  const missingProblem = Boolean(record.problem) && !draft.problem.trim();
  const update = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  return <><BackToCases /><PageHeading title={<>Case <span className="operator-heading-id">{caseReference(record)}</span></>} description={`Opened ${dateLabel(record.created_at)}`} action={<CaseBadge record={record} />} />
    <Notice error={error} message={message} />
    {recovery && <section className="operator-panel"><h2>Your unsaved entries</h2><p className="operator-muted">Copy these entries if you need them for follow-up.</p><pre className="whitespace-pre-wrap break-words">{recovery}</pre></section>}
    <div className="operator-case-layout"><div className="operator-case-file">
      <section className="operator-panel"><h2>Client report</h2>
        {active ? <form className="operator-form" onSubmit={(event) => { event.preventDefault(); if (dirty && !missingProblem) save(changes, 'Case details saved.'); }}>
          <label className="field">Client problem<textarea required={Boolean(record.problem)} disabled={busy} maxLength={4000} rows={2} value={draft.problem} onChange={(event) => update('problem', event.target.value)} /></label>
          {missingProblem && <p className="error">Enter the reported problem before saving or completing this case.</p>}
          <label className="field">Client or incident reference<input disabled={busy} maxLength={200} value={draft.client_ref} onChange={(event) => update('client_ref', event.target.value)} /></label>
          <label className="field">Case notes<textarea disabled={busy} maxLength={4000} rows={3} value={draft.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Actions taken, observations, and client feedback" /></label>
          {!!conflicts.length && <div className="operator-warning"><strong>Saved in the other window</strong><dl className="operator-record">{conflicts.map((key) => <div key={key}><dt>{caseFieldLabels[key]}</dt><dd>{record[key] || '(cleared)'}</dd></div>)}</dl><p>Review your entries above or <button type="button" className="link" disabled={busy} onClick={() => { setDraft((previous) => ({ ...previous, ...Object.fromEntries(conflicts.map((key) => [key, record[key] || ''])) })); setConflicts([]); }}>use the saved values</button>.</p></div>}
          <div className="operator-actions"><button className="button" disabled={busy || !dirty || missingProblem}>Save details</button>{dirty && <span className="operator-meta">Unsaved changes</span>}</div>
        </form> : <dl className="operator-record"><dt>Client problem</dt><dd>{record.problem || record.article_title}</dd>{record.client_ref && <><dt>Client or incident reference</dt><dd>{record.client_ref}</dd></>}{record.notes && <><dt>Case notes</dt><dd>{record.notes}</dd></>}</dl>}
      </section>
    </div><div>
      <GuideChecklist record={record} busy={busy} toggleStep={toggleStep} selectAnswer={(answer) => save({ branch_answer: answer }, 'Guide answer saved.')} />
      <section className="operator-panel"><div className="operator-section-head"><h2>Diagnostic log</h2>
        {active && !diagnosing && <button className="link operator-inline" disabled={busy || closing} onClick={startDiagnostic}><Plus size={15} /> Add result</button>}</div>
        {record.diagnostics.length ? <ol className="operator-log">{record.diagnostics.map((item) => <li key={item.id}><time>{dateLabel(item.created_at)}</time><p>{item.result}</p>{item.notes && <p className="operator-muted">{item.notes}</p>}<small>{item.issue_resolved ? 'Issue resolved at this check' : 'Issue remained at this check'}</small></li>)}</ol> : <p className="operator-muted">No diagnostic results recorded.</p>}
        {active && diagnosing && <form className="operator-form" onSubmit={addDiagnostic}>
          <label className="field">Diagnostic result<textarea required disabled={busy} maxLength={4000} rows={2} value={result} onChange={(event) => setResult(event.target.value)} placeholder="What did the check show?" /></label>
          <label className="field">Action taken or notes<textarea disabled={busy} maxLength={4000} rows={2} value={diagnosticNotes} onChange={(event) => setDiagnosticNotes(event.target.value)} /></label>
          <label className="operator-check"><input type="checkbox" disabled={busy} checked={diagnosticResolved} onChange={(event) => setDiagnosticResolved(event.target.checked)} /> Issue resolved at this check</label>
          <div className="operator-actions"><button className="button" disabled={busy || !result.trim()}>Save result</button><button type="button" className="link" disabled={busy} onClick={() => setDiagnosing(false)}>Cancel</button></div>
        </form>}
      </section>
      <section className="operator-panel"><div className="operator-section-head"><h2>Resolution</h2></div>
        {active ? closing ? <form className="operator-form" onSubmit={finish}>
          <label className="field">Outcome<select required disabled={busy} value={outcome} onChange={(event) => setOutcome(event.target.value)}><option value="">Select an outcome</option><option value="resolved">Resolved</option><option value="unresolved">Unresolved</option></select></label>
          <label className="field">Resolution summary<textarea required disabled={busy} rows={3} maxLength={4000} placeholder="Record the fix or the next troubleshooting step." value={resolution} onChange={(event) => setResolution(event.target.value)} /></label>
          <p className="operator-muted">Completing this case saves your case details and closes it for editing.</p>
          <div className="operator-actions"><button className="button" disabled={busy || diagnosing || missingProblem || !outcome || !resolution.trim()}>Complete case</button><button type="button" className="link" disabled={busy} onClick={() => setClosing(false)}>Cancel</button></div>
        </form> : <button className="button mt-4" disabled={busy || diagnosing} onClick={startResolution}>Finish case</button> :
        <dl className="operator-record"><dt>Outcome</dt><dd>{record.issue_resolved ? 'Resolved' : 'Unresolved'}</dd><dt>Resolution summary</dt><dd>{record.resolution || 'No summary recorded.'}</dd><dt>Completed</dt><dd>{dateLabel(record.completed_at)}</dd></dl>}
      </section>
    </div></div></>;
}

function SessionsIndex() {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  useEffect(() => {
    api.get('/sessions').then(({ data }) => setSessions(data.sessions)).catch((failure) => setError(errorMessage(failure)));
  }, []);
  const open = sessions?.filter((item) => item.status === 'active').length;
  return <><PageHeading title="Troubleshooting sessions" description={sessions && `${open} in progress · ${sessions.length - open} completed`} action={<Link className="button operator-inline" to="/sessions?new=1"><Plus size={16} /> New case</Link>} />
    <Notice error={error} /><section className="operator-register" aria-label="Support cases">
      <CaseFilters {...{ query, setQuery, filter, setFilter }} />
      {sessions ? <CaseList cases={sessions} query={query} filter={filter} empty="No cases recorded yet." /> : !error && <p role="status">Loading sessions…</p>}
    </section></>;
}

export function TroubleshootingSessions() {
  const [params] = useSearchParams();
  const id = params.get('case');
  let page = <SessionsIndex />;
  if (id) page = <CaseDetail key={id} id={id} />;
  else if (params.has('new') || params.has('article')) page = <NewCase key={params.get('article')} guideId={params.get('article')} answer={params.get('answer')} />;
  return <div className="operator-page">{page}</div>;
}
