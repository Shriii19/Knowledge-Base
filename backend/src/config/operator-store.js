const now = () => new Date().toISOString();
const items = (snapshot) => snapshot.docs.map((doc) => doc.data());

export class OperatorError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const fail = (code) => { throw new OperatorError(code); };

function checkBranchAnswer(decision, answer) {
  if (answer !== undefined && (!decision || !['yes', 'no'].includes(answer))) fail('INVALID_BRANCH');
}

export function createOperatorStore(db) {
  const commands = db.collection('commands');
  const sessions = db.collection('troubleshooting_sessions');
  const diagnostics = db.collection('diagnostic_records');
  const articles = db.collection('articles');
  const categories = db.collection('categories');
  const settings = db.collection('app_settings').doc('workspace');
  const caseCounter = db.collection('_internal').doc('operator_cases');

  async function withGuide(session, tx) {
    if (Array.isArray(session.guide_steps)) return session;
    // Older sessions reference a live article. Capture its steps on their next edit.
    const ref = articles.doc(session.article_id);
    const article = tx ? await tx.get(ref) : await ref.get();
    let content = article.data()?.content;
    if (content?.decision) {
      // A case without a snapshot may predate the branching edition of the guide.
      const query = db.collection('article_history').where('article_id', '==', session.article_id);
      const history = items(tx ? await tx.get(query) : await query.get())
        .sort((a, b) => b.at.localeCompare(a.at));
      const previous = history.find((entry) => entry.at <= session.created_at) ||
        history.find((entry) => !entry.snapshot?.content?.decision);
      content = previous?.snapshot?.content || content;
    }
    return { ...session, guide_steps: content?.steps || [],
      ...(content?.decision && { guide_decision: content.decision, branch_answer: session.branch_answer ?? null }) };
  }

  async function saveSession(id, input, complete = false) {
    return db.runTransaction(async (tx) => {
      const ref = sessions.doc(id);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) fail('NOT_FOUND');
      const current = snapshot.data();
      if (current.status === 'completed') fail('SESSION_COMPLETED');
      const { expected_revision, ...updates } = input;
      const revision = current.revision || 0;
      if (expected_revision !== undefined && expected_revision !== revision) fail('STALE_SESSION');
      const session = await withGuide(current, tx);
      checkBranchAnswer(session.guide_decision, updates.branch_answer);
      const answer = updates.branch_answer ?? session.branch_answer;
      const firstPathStep = session.guide_decision ? session.guide_steps.findIndex((step) => step.path) : -1;
      function stepOnPath(index) {
        if (!session.guide_steps[index]) return false;
        if (firstPathStep < 0 || index < firstPathStep) return true;
        const path = session.guide_steps[index].path;
        return Boolean(answer) && (!path || path === answer);
      }
      if (updates.completed_steps) {
        if (updates.completed_steps.some((index) => !Number.isInteger(index) || index < 0 || index >= session.guide_steps.length)) fail('INVALID_STEP');
        if (!updates.completed_steps.every(stepOnPath)) fail('STEP_OUTSIDE_PATH');
        updates.completed_steps = [...new Set(updates.completed_steps)].sort((a, b) => a - b);
      } else if (updates.branch_answer && updates.branch_answer !== session.branch_answer) {
        updates.completed_steps = (session.completed_steps || []).filter(stepOnPath);
      }
      const timestamp = now();
      const next = { ...session, ...updates, updated_at: timestamp, revision: revision + 1 };
      if (complete) Object.assign(next, { status: 'completed', completed_at: timestamp });
      tx.set(ref, next);
      return next;
    });
  }

  return {
    async checkConnection() {
      await settings.get();
    },
    async listCommands(includeArchived = false) {
      const all = items(await commands.get());
      return all.filter((item) => includeArchived || !item.archived)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveCommand(id, input) {
      const ref = id ? commands.doc(id) : commands.doc();
      return db.runTransaction(async (tx) => {
        const existing = id ? await tx.get(ref) : null;
        if (id && !existing.exists) fail('NOT_FOUND');
        const previous = existing?.data();
        const timestamp = now();
        const command = {
          ...previous, ...input, id: ref.id, archived: previous?.archived ?? false,
          created_at: previous?.created_at || timestamp, updated_at: timestamp
        };
        tx.set(ref, command);
        return command;
      });
    },
    async archiveCommand(id) {
      const ref = commands.doc(id);
      const existing = await ref.get();
      if (!existing.exists) fail('NOT_FOUND');
      await ref.update({ archived: true, updated_at: now() });
    },
    async listSessions() {
      return items(await sessions.get()).map(({ guide_steps, ...caseSummary }) => caseSummary)
        .sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at));
    },
    async listResolvedFixes() {
      const { docs } = await sessions.where('status', '==', 'completed').get();
      const text = (value) => typeof value === 'string' ? value.trim() : '';
      const fixes = [];
      for (const doc of docs) {
        const session = doc.data();
        const resolution = text(session.resolution);
        if (session.issue_resolved !== true || !resolution) continue;
        const articleTitle = text(session.article_title);
        fixes.push({
          id: doc.id,
          case_number: Number.isSafeInteger(session.case_number) && session.case_number > 0 ? session.case_number : null,
          problem: text(session.problem) || articleTitle,
          article_title: articleTitle,
          resolution,
          completed_at: text(session.completed_at) || null
        });
      }
      return fixes.sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '') || a.id.localeCompare(b.id));
    },
    async getSession(id) {
      const [session, records] = await Promise.all([
        sessions.doc(id).get(),
        diagnostics.where('session_id', '==', id).get()
      ]);
      if (!session.exists) return null;
      const current = await withGuide(session.data());
      const entryOrder = new Map((current.diagnostic_ids || []).map((entryId, index) => [entryId, index]));
      const entries = items(records).sort((a, b) => a.created_at.localeCompare(b.created_at) ||
        (entryOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (entryOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER));
      return { ...current, diagnostics: entries };
    },
    async createSession(input) {
      const ref = sessions.doc();
      return db.runTransaction(async (tx) => {
        const [article, counter] = await Promise.all([tx.get(articles.doc(input.article_id)), tx.get(caseCounter)]);
        if (!article.exists || article.data().status === 'archived') fail('INVALID_ARTICLE');
        const content = article.data().content;
        checkBranchAnswer(content.decision, input.branch_answer);
        const timestamp = now();
        const caseNumber = counter.data()?.next_number || 1;
        const session = {
          id: ref.id, case_number: caseNumber, article_id: input.article_id, article_title: content.title,
          guide_steps: content.steps || [], completed_steps: [], problem: input.problem || '',
          ...(content.decision && { guide_decision: content.decision, branch_answer: input.branch_answer ?? null }),
          client_ref: input.client_ref, notes: '', resolution: '', issue_resolved: false,
          status: 'active', diagnostic_ids: [], revision: 0,
          created_at: timestamp, updated_at: timestamp, completed_at: null
        };
        tx.create(ref, session);
        tx.set(caseCounter, { next_number: caseNumber + 1 });
        return session;
      });
    },
    updateSession(id, input) {
      return saveSession(id, input);
    },
    async addDiagnostic(id, input) {
      return db.runTransaction(async (tx) => {
        const sessionRef = sessions.doc(id);
        const sessionSnapshot = await tx.get(sessionRef);
        if (!sessionSnapshot.exists) fail('NOT_FOUND');
        const session = sessionSnapshot.data();
        if (session.status === 'completed') fail('SESSION_COMPLETED');
        const { expected_revision, ...fields } = input;
        if (expected_revision !== undefined && expected_revision !== (session.revision || 0)) fail('STALE_SESSION');
        const diagnosticRef = diagnostics.doc();
        const timestamp = now();
        const diagnostic = {
          id: diagnosticRef.id,
          session_id: id,
          article_id: session.article_id,
          client_ref: session.client_ref,
          ...fields,
          created_at: timestamp
        };
        tx.create(diagnosticRef, diagnostic);
        tx.update(sessionRef, {
          diagnostic_ids: [...(session.diagnostic_ids || []), diagnostic.id],
          issue_resolved: input.issue_resolved,
          revision: (session.revision || 0) + 1,
          updated_at: timestamp
        });
        return diagnostic;
      });
    },
    completeSession(id, input = {}) {
      return saveSession(id, input, true);
    },
    async listDiagnostics() {
      const all = items(await diagnostics.get());
      const sessionIds = [...new Set(all.map((item) => item.session_id))];
      const sessionDocs = await Promise.all(sessionIds.map((id) => sessions.doc(id).get()));
      const byId = new Map(sessionDocs.filter((doc) => doc.exists).map((doc) => [doc.id, doc.data()]));
      return all.map((item) => ({ ...item, session_status: byId.get(item.session_id)?.status || 'unknown' }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async getReports() {
      const [articleSnapshot, categorySnapshot, sessionSnapshot, diagnosticSnapshot] = await Promise.all([
        articles.get(), categories.get(), sessions.get(), diagnostics.get()
      ]);
      const articleList = items(articleSnapshot);
      const sessionList = items(sessionSnapshot);
      return {
        articles: articleList.length,
        article_statuses: ['draft', 'published', 'archived'].reduce((counts, status) => ({
          ...counts, [status]: articleList.filter((item) => item.status === status).length
        }), {}),
        categories: items(categorySnapshot).filter((item) => !item.archived).length,
        sessions: sessionList.length,
        active_sessions: sessionList.filter((item) => item.status === 'active').length,
        completed_sessions: sessionList.filter((item) => item.status === 'completed').length,
        resolved_sessions: sessionList.filter((item) => item.issue_resolved).length,
        closed_resolved: sessionList.filter((item) => item.status === 'completed' && item.issue_resolved).length,
        closed_unresolved: sessionList.filter((item) => item.status === 'completed' && !item.issue_resolved).length,
        diagnostic_records: diagnosticSnapshot.size
      };
    },
    async getSettings() {
      const stored = (await settings.get()).data() || {};
      const workspaceName = typeof stored.workspace_name === 'string' && stored.workspace_name
        ? stored.workspace_name : 'Service Desk';
      const result = { workspace_name: workspaceName };
      if (typeof stored.updated_at === 'string') result.updated_at = stored.updated_at;
      return result;
    },
    async saveSettings({ workspace_name }) {
      const value = { workspace_name, updated_at: now() };
      await settings.set(value, { merge: true });
      return value;
    }
  };
}
