import { useCallback, useEffect, useState } from 'react';
import { Check, CircleAlert, Minus, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import './foundation.css';

const states = {
  ready: { label: 'Connected', icon: Check },
  checking: { label: 'Checking', icon: RefreshCw },
  error: { label: 'Unavailable', icon: CircleAlert },
  skipped: { label: 'Not checked', icon: Minus }
};

function StatusItem({ title, description, state }) {
  const { label, icon: Icon } = states[state];
  return (
    <tr>
      <th scope="row"><span className="foundation-service">{title}</span><span className="foundation-detail">{description}</span></th>
      <td><span className={`foundation-state foundation-state--${state}`}><Icon size={16} aria-hidden="true" />{label}</span></td>
    </tr>
  );
}

export default function Foundation() {
  const [status, setStatus] = useState({ api: 'checking', database: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ api: 'checking', database: 'checking' });
    async function check() {
      try {
        await api.get('/health', { signal: controller.signal });
        if (!controller.signal.aborted) setStatus({ api: 'ready', database: 'checking' });
      } catch {
        if (!controller.signal.aborted) setStatus({ api: 'error', database: 'error' });
        return;
      }
      try {
        const { data } = await api.get('/health/database', { signal: controller.signal });
        if (!controller.signal.aborted) setStatus({ api: 'ready', database: 'ready', storage: data.storage });
      } catch {
        if (!controller.signal.aborted) setStatus({ api: 'ready', database: 'error' });
      }
    }
    check();
    return () => controller.abort();
  }, [attempt]);

  const storageName = { sqlite: 'SQLite database', firestore: 'Cloud Firestore' }[status.storage] || 'Workspace database';
  return (
    <section className="foundation-page" aria-labelledby="foundation-title">
      <header className="foundation-heading">
        <h1 id="foundation-title" className="page-title">System status</h1>
        <button type="button" className="foundation-retry" onClick={retry}>
          <RefreshCw size={16} aria-hidden="true" />Check again
        </button>
      </header>
      <div aria-live="polite">
        <table className="foundation-services">
          <caption className="sr-only">Workspace service connections</caption>
          <thead><tr><th scope="col">Service</th><th scope="col">Connection</th></tr></thead>
          <tbody>
            <StatusItem title="Workspace API" description="Serves guides, cases, and reports" state={status.api} />
            <StatusItem title={storageName} description="Stores guides, commands, and support records" state={status.api === 'error' ? 'skipped' : status.database} />
          </tbody>
        </table>
        {status.api === 'error' && <p className="foundation-recovery">Check that the workspace server is running and reachable, then try again.</p>}
        {status.api === 'ready' && status.database === 'error' && <p className="foundation-recovery">Check the backend configuration and server logs for the database connection error.</p>}
      </div>
    </section>
  );
}
