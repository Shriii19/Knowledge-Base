const initialCategories = [
  ['windows-os', 'Windows OS', 'monitor'], ['networking', 'Networking', 'network'],
  ['hardware', 'Hardware', 'cpu'], ['printers', 'Printers', 'printer'],
  ['software', 'Software', 'app-window'], ['microsoft-365', 'Microsoft 365', 'cloud'],
  ['account-access', 'Account & Access', 'user'], ['security', 'Security', 'shield'],
  ['remote-support', 'Remote Support', 'headset']
];

export class KnowledgeError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = (code) => { throw new KnowledgeError(code); };
const active = (user, roles) => user?.is_active === true && roles.includes(user.role);
const now = () => new Date().toISOString();
const usesCategory = (content, id) => content && (content.category_id === id || content.subcategory_id === id);

export function createKnowledgeStore(db) {
  const categories = db.collection('categories');
  const articles = db.collection('articles');
  const history = db.collection('article_history');
  const users = db.collection('users');
  const control = db.collection('_internal').doc('knowledge');
  const snapshotData = (snap) => snap.docs.map((doc) => doc.data());
  const authorize = (snap, roles) => { if (!active(snap.data(), roles)) fail('FORBIDDEN'); };

  async function mutate(actorId, roles, callback) {
    return db.runTransaction(async (tx) => {
      const [actor, state] = await Promise.all([tx.get(users.doc(actorId)), tx.get(control)]);
      authorize(actor, roles);
      if (!state.exists) fail('NOT_INITIALIZED');
      return callback(tx, state.data());
    });
  }
  function record(tx, article, actorId, action, note = '') {
    tx.create(history.doc(), { article_id: article.id, actor_id: actorId, action, note, at: now(), snapshot: article });
  }
  async function checkContent(tx, content, articleId) {
    const [category, subcategory, allArticles, allCategories] = await Promise.all([
      tx.get(categories.doc(content.category_id)),
      content.subcategory_id ? tx.get(categories.doc(content.subcategory_id)) : Promise.resolve(null),
      tx.get(articles), tx.get(categories)
    ]);
    if (!category.exists || category.data().archived || category.data().parent_id) fail('INVALID_CATEGORY');
    if (subcategory) {
      if (!subcategory.exists || subcategory.data().archived || subcategory.id === category.id) fail('INVALID_CATEGORY');
      const cats = snapshotData(allCategories);
      let ancestor = subcategory.data();
      while (ancestor && ancestor.id !== category.id && !ancestor.archived) {
        ancestor = cats.find((item) => item.id === ancestor.parent_id);
      }
      if (!ancestor || ancestor.id !== category.id) fail('INVALID_CATEGORY');
    }
    if (snapshotData(allArticles).some((item) => item.id !== articleId &&
      (item.content.slug === content.slug || item.published?.content.slug === content.slug))) fail('DUPLICATE_SLUG');
    const available = new Set(snapshotData(allArticles).filter((item) => item.id !== articleId && item.status !== 'archived').map((item) => item.id));
    if (content.related_article_ids.some((id) => !available.has(id))) fail('INVALID_RELATED');
  }
  return {
    async initialize() {
      await db.runTransaction(async (tx) => {
        const state = await tx.get(control);
        if (state.exists) return;
        const refs = initialCategories.map(([id]) => categories.doc(id));
        const existing = await Promise.all(refs.map((ref) => tx.get(ref)));
        tx.create(control, { next_id: 1, revision: 0 });
        initialCategories.forEach(([id, name, icon], index) => {
          if (!existing[index].exists) tx.create(refs[index], { id, name, icon, description: '', parent_id: null, archived: false });
        });
      });
    },
    async listCategories(role) {
      const [cats, all] = await Promise.all([categories.get(), articles.get()]);
      const items = snapshotData(all).filter((item) => role === 'TECHNICIAN' ? item.published && item.status !== 'archived' : item.status !== 'archived');
      return snapshotData(cats).filter((cat) => role !== 'TECHNICIAN' || !cat.archived).map((cat) => ({
        ...cat, article_count: items.filter((item) => role === 'TECHNICIAN'
          ? usesCategory(item.published.content, cat.id)
          : usesCategory(item.content, cat.id) || usesCategory(item.published?.content, cat.id)).length
      }));
    },
    async saveCategory(actorId, id, input) {
      return mutate(actorId, ['ADMIN'], async (tx, state) => {
        const ref = id ? categories.doc(id) : categories.doc();
        const [current, all] = await Promise.all([tx.get(ref), tx.get(categories)]);
        if (id && !current.exists) fail('NOT_FOUND');
        const cats = snapshotData(all);
        if (cats.some((cat) => cat.id !== ref.id && cat.parent_id === input.parent_id &&
          cat.name.toLowerCase() === input.name.toLowerCase())) fail('DUPLICATE_CATEGORY');
        if (input.parent_id) {
          const parent = cats.find((cat) => cat.id === input.parent_id);
          if (!parent || parent.archived || parent.id === ref.id) fail('INVALID_CATEGORY');
          let ancestor = parent;
          while (ancestor) {
            if (ancestor.id === ref.id) fail('INVALID_CATEGORY');
            ancestor = cats.find((cat) => cat.id === ancestor.parent_id);
          }
        }
        // Moving an established category can invalidate article assignments.
        if (current.exists && current.data().parent_id !== input.parent_id) fail('CATEGORY_MOVE');
        const category = { id: ref.id, ...input, archived: current.exists ? current.data().archived : false };
        tx.set(ref, category);
        tx.update(control, { revision: state.revision + 1 });
        return category;
      });
    },
    async removeCategory(actorId, id, archive) {
      return mutate(actorId, ['ADMIN'], async (tx, state) => {
        const ref = categories.doc(id);
        const [cat, cats, all] = await Promise.all([tx.get(ref), tx.get(categories), tx.get(articles)]);
        if (!cat.exists) fail('NOT_FOUND');
        if (snapshotData(cats).some((item) => item.parent_id === id && (!archive || !item.archived))) fail('CATEGORY_CHILDREN');
        if (snapshotData(all).some((item) => item.status !== 'archived' &&
          (usesCategory(item.content, id) || usesCategory(item.published?.content, id)))) fail('CATEGORY_IN_USE');
        if (archive) tx.update(ref, { archived: true }); else tx.delete(ref);
        tx.update(control, { revision: state.revision + 1 });
      });
    },
    async listArticles(user) {
      const all = snapshotData(await articles.get());
      return all.map((item) => visible(item, user)).filter(Boolean);
    },
    async getArticle(id, user) {
      const doc = await articles.doc(id).get();
      return doc.exists ? visible(doc.data(), user) : null;
    },
    async getHistory(id) {
      const docs = await history.where('article_id', '==', id).get();
      return snapshotData(docs).sort((a, b) => b.at.localeCompare(a.at));
    },
    async saveArticle(actorId, id, content) {
      return mutate(actorId, ['ADMIN', 'EDITOR'], async (tx, state) => {
        const ref = id ? articles.doc(id) : articles.doc(`KB-${String(state.next_id).padStart(4, '0')}`);
        const current = await tx.get(ref);
        if (id && !current.exists) fail('NOT_FOUND');
        if (current.exists && !['draft', 'changes_requested', 'published'].includes(current.data().status)) fail('INVALID_TRANSITION');
        await checkContent(tx, content, ref.id);
        const previous = current.exists ? current.data() : null;
        const timestamp = now();
        const article = {
          id: ref.id, content, author_id: previous?.author_id || actorId,
          revision_author_id: actorId, created_at: previous?.created_at || timestamp,
          updated_at: timestamp, version: previous?.version || 0, status: 'draft',
          published: previous?.published || null,
          submitted_at: null, reviewer_id: null, reviewed_at: null, approval_note: '',
          status_history: [...(previous?.status_history || []), { status: 'draft', actor_id: actorId, at: timestamp }]
        };
        tx.set(ref, article);
        record(tx, article, actorId, previous ? 'edited' : 'created');
        tx.update(control, { revision: state.revision + 1, next_id: state.next_id + Number(!previous) });
        return article;
      });
    },
    async transition(actorId, id, action, note) {
      return mutate(actorId, action === 'submit' ? ['ADMIN', 'EDITOR'] : ['ADMIN'], async (tx, state) => {
        const ref = articles.doc(id);
        const doc = await tx.get(ref);
        if (!doc.exists) fail('NOT_FOUND');
        const article = doc.data();
        const timestamp = now();
        if (action === 'submit') {
          if (!['draft', 'changes_requested'].includes(article.status)) fail('INVALID_TRANSITION');
          await checkContent(tx, article.content, id);
          article.status = 'pending_review';
          article.submitted_at = timestamp;
        } else if (action === 'approve' || action === 'request_changes') {
          if (article.status !== 'pending_review') fail('INVALID_TRANSITION');
          if (article.author_id === actorId || article.revision_author_id === actorId) fail('SELF_APPROVAL');
          if (action === 'request_changes' && !note) fail('NOTE_REQUIRED');
          if (action === 'approve') await checkContent(tx, article.content, id);
          article.status = action === 'approve' ? 'published' : 'changes_requested';
          article.reviewer_id = actorId;
          article.reviewed_at = timestamp;
          article.approval_note = note;
          if (action === 'approve') {
            article.version += 1;
            article.published = { content: article.content, author_id: article.author_id, updated_at: timestamp, version: article.version };
          }
        } else if (action === 'archive') {
          if (article.status === 'archived') fail('INVALID_TRANSITION');
          article.status = 'archived';
        } else fail('INVALID_TRANSITION');
        article.updated_at = timestamp;
        article.status_history.push({ status: article.status, actor_id: actorId, at: timestamp, note });
        tx.set(ref, article);
        record(tx, article, actorId, action, note);
        tx.update(control, { revision: state.revision + 1 });
        return article;
      });
    }
  };
}

function visible(article, user) {
  if (user.role !== 'TECHNICIAN') return article;
  if (!article.published || article.status === 'archived') return null;
  return { id: article.id, status: 'published', ...article.published };
}
