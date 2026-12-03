import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// The two stores share this small document interface with their Firestore implementation.
export function openSqliteDocuments(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const connection = new DatabaseSync(filename);
  connection.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS documents (
      collection TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY (collection, id)
    )`);
  const readOne = connection.prepare('SELECT id, body FROM documents WHERE collection = ? AND id = ?');
  const readMany = connection.prepare('SELECT id, body FROM documents WHERE collection = ?');
  const readMatching = connection.prepare('SELECT id, body FROM documents WHERE collection = ? AND json_extract(body, ?) = ?');
  const insert = connection.prepare('INSERT INTO documents (collection, id, body) VALUES (?, ?, ?)');
  const upsert = connection.prepare(`INSERT INTO documents (collection, id, body) VALUES (?, ?, ?)
    ON CONFLICT (collection, id) DO UPDATE SET body = excluded.body`);
  const remove = connection.prepare('DELETE FROM documents WHERE collection = ? AND id = ?');

  const snapshot = (id, row) => ({ id, exists: Boolean(row), data: () => row && JSON.parse(row.body) });
  function read(ref) {
    if (ref.id !== undefined) return snapshot(ref.id, readOne.get(ref.name, ref.id));
    const rows = ref.filter
      ? readMatching.all(ref.name, '$.' + ref.filter.field, ref.filter.value)
      : readMany.all(ref.name);
    return { docs: rows.map((row) => snapshot(row.id, row)), size: rows.length };
  }
  const tx = {
    get: read,
    create(ref, data) { insert.run(ref.name, ref.id, JSON.stringify(data)); },
    set(ref, data, options) {
      const value = options?.merge ? { ...read(ref).data(), ...data } : data;
      upsert.run(ref.name, ref.id, JSON.stringify(value));
    },
    update(ref, fields) {
      const current = read(ref);
      if (!current.exists) throw new Error('Document does not exist');
      tx.set(ref, { ...current.data(), ...fields });
    },
    delete(ref) { remove.run(ref.name, ref.id); }
  };

  // Store callbacks are asynchronous. Keep outside reads and writes behind the
  // active transaction so requests cannot observe or join its uncommitted work.
  let pending = Promise.resolve();
  function enqueue(operation) {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }
  function runTransaction(operation) {
    return enqueue(async () => {
      connection.exec('BEGIN IMMEDIATE');
      try {
        const result = await operation(tx);
        connection.exec('COMMIT');
        return result;
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    });
  }
  function query(name, filter) {
    return { name, filter, get() { return enqueue(() => read(this)); } };
  }
  return {
    collection(name) {
      return {
        ...query(name),
        doc(id = randomUUID()) {
          return {
            name, id,
            get() { return enqueue(() => read(this)); },
            set(value, options) { return runTransaction((writer) => writer.set(this, value, options)); },
            update(value) { return runTransaction((writer) => writer.update(this, value)); }
          };
        },
        where(field, operator, value) {
          if (operator !== '==') throw new Error('Unsupported query operator');
          return query(name, { field, value });
        }
      };
    },
    runTransaction,
    close() { return enqueue(() => connection.close()); }
  };
}
