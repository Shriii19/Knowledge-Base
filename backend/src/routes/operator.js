import { Router } from 'express';
import {
  commandSchema, diagnosticSchema, sessionSchema, sessionUpdateSchema, settingsSchema
} from '../validators/operator.js';

const errors = {
  NOT_FOUND: [404, 'Not found.'],
  INVALID_ARTICLE: [400, 'Choose an existing, non-archived article.'],
  SESSION_COMPLETED: [409, 'This case has already been completed.'],
  INVALID_STEP: [400, 'One or more steps do not belong to this guide.'],
  INVALID_BRANCH: [400, 'This guide does not offer that diagnostic path.'],
  STEP_OUTSIDE_PATH: [400, 'Choose a diagnostic path before checking its steps.'],
  STALE_SESSION: [409, 'This case was updated in another window. Reload the case before saving.']
};
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;

function handleError(error, _req, res, next) {
  if (!errors[error.code]) return next(error);
  const [status, message] = errors[error.code];
  return res.status(status).json({ error: message });
}

export function operatorRoutes({ operator }) {
  const router = Router();

  router.get('/commands', async (req, res) => {
    return res.json({ commands: await operator.listCommands(req.query.include_archived === 'true') });
  });
  router.post('/commands', async (req, res) => {
    const input = commandSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Invalid command fields.' });
    return res.status(201).json({ command: await operator.saveCommand(null, input.data) });
  });
  router.put('/commands/:id', async (req, res) => {
    const input = commandSchema.safeParse(req.body);
    if (!idPattern.test(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid command fields.' });
    return res.json({ command: await operator.saveCommand(req.params.id, input.data) });
  });
  router.post('/commands/:id/archive', async (req, res) => {
    if (!idPattern.test(req.params.id)) return res.status(400).json({ error: 'Invalid command ID.' });
    await operator.archiveCommand(req.params.id);
    return res.sendStatus(204);
  });

  router.get('/sessions', async (_req, res) => res.json({ sessions: await operator.listSessions() }));
  router.get('/sessions/resolved-fixes', async (_req, res) => res.json({ cases: await operator.listResolvedFixes() }));
  router.post('/sessions', async (req, res) => {
    const input = sessionSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Select an article and enter a valid client reference.' });
    return res.status(201).json({ session: await operator.createSession(input.data) });
  });
  router.get('/sessions/:id', async (req, res) => {
    if (!idPattern.test(req.params.id)) return res.status(400).json({ error: 'Invalid session ID.' });
    const session = await operator.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found.' });
    return res.json({ session });
  });
  router.put('/sessions/:id', async (req, res) => {
    const input = sessionUpdateSchema.safeParse(req.body);
    if (!idPattern.test(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid session fields.' });
    return res.json({ session: await operator.updateSession(req.params.id, input.data) });
  });
  router.post('/sessions/:id/diagnostics', async (req, res) => {
    const input = diagnosticSchema.safeParse(req.body);
    if (!idPattern.test(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid diagnostic result.' });
    return res.status(201).json({ diagnostic: await operator.addDiagnostic(req.params.id, input.data) });
  });
  router.post('/sessions/:id/complete', async (req, res) => {
    const input = sessionUpdateSchema.safeParse(req.body ?? {});
    if (!idPattern.test(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid session fields.' });
    return res.json({ session: await operator.completeSession(req.params.id, input.data) });
  });

  router.get('/diagnostics', async (_req, res) => res.json({ diagnostics: await operator.listDiagnostics() }));
  router.get('/reports', async (_req, res) => res.json({ reports: await operator.getReports() }));
  router.get('/settings', async (_req, res) => res.json({ settings: await operator.getSettings() }));
  router.put('/settings', async (req, res) => {
    const input = settingsSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Invalid settings.' });
    return res.json({ settings: await operator.saveSettings(input.data) });
  });

  router.use(handleError);
  return router;
}
