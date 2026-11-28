import { Router } from 'express';
import { requireRoles } from '../middleware/auth.js';
import { articleSchema, categorySchema, documentId, noteSchema } from '../validators/knowledge.js';

const errors = {
  FORBIDDEN: [403, 'Access denied.'],
  NOT_FOUND: [404, 'Not found.'],
  INVALID_CATEGORY: [400, 'Choose an active category and a valid subcategory.'],
  INVALID_RELATED: [400, 'A related article is invalid or archived.'],
  DUPLICATE_SLUG: [409, 'This slug is already in use.'],
  DUPLICATE_CATEGORY: [409, 'A category with this name already exists here.'],
  CATEGORY_MOVE: [409, 'Existing categories cannot be moved; create a new category and reassign articles.'],
  CATEGORY_CHILDREN: [409, 'Remove or archive child categories first.'],
  CATEGORY_IN_USE: [409, 'Reassign or archive articles before removing this category.'],
  INVALID_TRANSITION: [409, 'This action is not available in the current status.'],
  SELF_APPROVAL: [403, 'Authors and revision editors cannot review their own articles.'],
  NOTE_REQUIRED: [400, 'A reason is required when requesting changes.']
};
const validId = (id) => documentId.safeParse(id).success;
function errorHandler(error, _req, res, next) {
  if (errors[error.code]) {
    const [status, message] = errors[error.code];
    return res.status(status).json({ error: message });
  }
  return next(error);
}

export function knowledgeRoutes({ knowledge, authenticate }) {
  const router = Router();
  router.use(['/categories', '/articles'], authenticate);
  router.get('/categories', async (req, res) => res.json({ categories: await knowledge.listCategories(req.user.role) }));
  router.post('/categories', requireRoles('ADMIN'), async (req, res) => {
    const input = categorySchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Invalid category.' });
    return res.status(201).json({ category: await knowledge.saveCategory(req.user.id, null, input.data) });
  });
  router.put('/categories/:id', requireRoles('ADMIN'), async (req, res) => {
    const input = categorySchema.safeParse(req.body);
    if (!validId(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid category.' });
    return res.json({ category: await knowledge.saveCategory(req.user.id, req.params.id, input.data) });
  });
  router.delete('/categories/:id', requireRoles('ADMIN'), async (req, res) => {
    if (!validId(req.params.id) || !['archive', 'delete'].includes(req.query.mode)) return res.status(400).json({ error: 'Invalid category action.' });
    await knowledge.removeCategory(req.user.id, req.params.id, req.query.mode === 'archive');
    return res.sendStatus(204);
  });
  router.get('/articles', async (req, res) => res.json({ articles: await knowledge.listArticles(req.user) }));
  router.get('/articles/:id', async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid article ID.' });
    const article = await knowledge.getArticle(req.params.id, req.user);
    if (!article) return res.status(404).json({ error: 'Article not found.' });
    return res.json({ article });
  });
  router.get('/articles/:id/history', requireRoles('ADMIN', 'EDITOR'), async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid article ID.' });
    if (!await knowledge.getArticle(req.params.id, req.user)) return res.status(404).json({ error: 'Article not found.' });
    return res.json({ history: await knowledge.getHistory(req.params.id) });
  });
  router.post('/articles', requireRoles('ADMIN', 'EDITOR'), async (req, res) => {
    const input = articleSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Invalid article fields.', details: input.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) });
    return res.status(201).json({ article: await knowledge.saveArticle(req.user.id, null, input.data) });
  });
  router.put('/articles/:id', requireRoles('ADMIN', 'EDITOR'), async (req, res) => {
    const input = articleSchema.safeParse(req.body);
    if (!validId(req.params.id) || !input.success) return res.status(400).json({ error: 'Invalid article fields.', details: input.success ? [] : input.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) });
    return res.json({ article: await knowledge.saveArticle(req.user.id, req.params.id, input.data) });
  });
  router.post('/articles/:id/:action', requireRoles('ADMIN', 'EDITOR'), async (req, res) => {
    const input = noteSchema.safeParse(req.body);
    if (!validId(req.params.id) || !input.success ||
      !['submit', 'approve', 'request_changes', 'archive'].includes(req.params.action)) return res.status(400).json({ error: 'Invalid action.' });
    if (req.params.action !== 'submit' && req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Access denied.' });
    return res.json({ article: await knowledge.transition(req.user.id, req.params.id, req.params.action, input.data.note) });
  });
  router.use(errorHandler);
  return router;
}
