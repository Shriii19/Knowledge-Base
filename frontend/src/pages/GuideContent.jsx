import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Info, Terminal, TriangleAlert } from 'lucide-react';
import RichText from '../components/RichText';
import { categoryPath, richTextContent } from '../services/guide-search';

import { fieldLabels } from './guide-labels';
import { guideSteps } from '../services/guide-paths';

function GuideList({ title, items, checks = false, id }) {
  const values = (items || []).filter(Boolean);
  if (!values.length) return null;
  return <section className="guide-list" id={id}>
    <h3>{title}</h3>
    <ul className={checks ? 'guide-checks' : ''}>
      {values.map((item, i) => <li key={i}>{checks ? <label><input type="checkbox" />{item}</label> : item}</li>)}
    </ul>
  </section>;
}

function CodeBlock({ value, isCommand = false }) {
  const [message, setMessage] = useState('');
  if (!value) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(value); setMessage('Copied'); }
    catch { setMessage('Select the command to copy it.'); }
  }
  return <div className="guide-code">
    <div className="guide-code-heading"><span>{isCommand && <Terminal size={15} aria-hidden="true" />}{isCommand ? 'Command' : 'Expected output'}</span>
      {isCommand && <button type="button" onClick={copy} aria-label={`Copy ${value}`}>{message === 'Copied' ? <Check size={15} /> : <Copy size={15} />}Copy</button>}
    </div>
    <pre><code>{value}</code></pre>
    {message && <small role="status">{message}</small>}
  </div>;
}

function StepList({ entries, offset = 0 }) {
  if (!entries.length) return null;
  return <ol className="guide-steps" start={offset + 1}>
    {entries.map(({ step, index }, position) => <li key={index}>
      <h3 className="guide-step-label"><span className="sr-only">Step </span>{offset + position + 1}.</h3>
        <div className="guide-step-body">
        <RichText value={step.content} readOnly label={`Step ${offset + position + 1}`} />
        {step.commands?.map((item, j) => <CodeBlock key={j} value={item} isCommand />)}
        {step.expected_outputs?.map((item, j) => <CodeBlock key={j} value={item} />)}
        {step.warnings?.filter(Boolean).map((item, j) => <p className="guide-callout caution" key={j}><TriangleAlert size={17} aria-label="Warning" />{item}</p>)}
        {step.information?.filter(Boolean).map((item, j) => <p className="guide-callout" key={j}><Info size={17} aria-label="Information" />{item}</p>)}
        <GuideList title="Checklist" items={step.checklist} checks />
        </div>
    </li>)}
  </ol>;
}

export default function GuideContent({ content, categories, articles, showContents = false, answer, onAnswerChange, startSessionUrl }) {
  const decisionId = useId();
  const [previewAnswer, setPreviewAnswer] = useState('');
  const choice = answer ?? previewAnswer;
  const steps = guideSteps(content, choice);
  const category = categories.find((item) => item.id === content.category_id);
  const subcategory = categories.find((item) => item.id === content.subcategory_id);
  const contextFields = ['symptoms', 'causes', 'operating_systems', 'prerequisites', 'tools'];
  const hasContext = contextFields.some((key) => content[key]?.some(Boolean));
  const relatedIds = content.related_article_ids || [];
  const hasProblem = Boolean(richTextContent(content.problem).trim());
  const hasResolution = Boolean(richTextContent(content.resolution).trim());
  const sections = [
    ['overview', 'Problem overview', hasProblem], ['steps', 'Troubleshooting steps', content.steps?.length],
    ['resolution', 'Resolution', hasResolution], ['verification', 'Verification checklist', content.verification?.some(Boolean)],
    ['related', 'Related guides', relatedIds.length]
  ].filter(([, , present]) => present);
  const navigable = showContents && sections.length > 1;
  const sectionId = (key) => navigable ? 'guide-' + key : undefined;
  return <div className={navigable ? 'manual-reader' : undefined}>
    {navigable && <nav className="guide-contents" aria-label="On this page">
      <h2>On this page</h2><ul>{sections.map(([key, label]) => <li key={key}><a href={'#' + sectionId(key)}>{label}</a></li>)}</ul>
    </nav>}
    <div className="guide-content">
    <div className="guide-topic">
      {category && <Link className="link" to={`/articles?category=${encodeURIComponent(category.id)}`}>{category.name}</Link>}
      {!category && content.category_id && <span>{content.category_id} (unavailable category)</span>}
      {subcategory && <Link className="link" to={`/articles?category=${encodeURIComponent(subcategory.id)}`}>/ {categoryPath(subcategory, categories, content.category_id)}</Link>}
      {!subcategory && content.subcategory_id && <span>{content.subcategory_id} (unavailable subcategory)</span>}
      {content.tags?.filter(Boolean).map((tag, i) => <span key={i}>{tag}</span>)}
    </div>
    {content.short_description && <p className="guide-intro">{content.short_description}</p>}
    {hasProblem && <section id={sectionId('overview')}><h2>Problem overview</h2><RichText value={content.problem} readOnly label="Problem overview" /></section>}
    {hasContext && <details className="guide-background"><summary>Symptoms, causes, and prerequisites</summary>
      <div>{contextFields.map((key) => <GuideList key={key} title={fieldLabels[key]} items={content[key]} />)}</div>
    </details>}
    {!!content.steps?.length && <section id={sectionId('steps')}><h2>Troubleshooting steps</h2>
      <StepList entries={steps.before} />
      {content.decision && <>
        <fieldset className="guide-decision">
          <legend>{content.decision.question}</legend>
          <div className="guide-answers">{['yes', 'no'].map((option) => <label key={option}>
            <input type="radio" name={decisionId} value={option} checked={choice === option}
              onChange={() => (onAnswerChange || setPreviewAnswer)(option)} />
            <span><strong>{option === 'yes' ? 'Yes' : 'No'}</strong> · {content.decision[option + '_path']}</span>
          </label>)}</div>
          {choice && startSessionUrl && <Link className="link" to={startSessionUrl}>Start session on this path</Link>}
        </fieldset>
        <StepList key={choice} entries={steps.after} offset={steps.before.length} />
      </>}
    </section>}
    {hasResolution && <section id={sectionId('resolution')}><h2>Resolution</h2><RichText value={content.resolution} readOnly label="Resolution" /></section>}
    <GuideList id={sectionId('verification')} title={fieldLabels.verification} items={content.verification} checks />
    {!!relatedIds.length && <section id={sectionId('related')}><h2>Related guides</h2><ul>{relatedIds.map((id) => {
      const item = articles.find((entry) => entry.id === id);
      return <li key={id}>{item ? <Link className="link" to={`/articles/${id}`}>{item.content.title}</Link> : `${id} (unavailable)`}</li>;
    })}</ul></section>}
    </div>
  </div>;
}
