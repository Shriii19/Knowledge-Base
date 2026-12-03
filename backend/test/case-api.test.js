import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openWorkspace } from '../src/config/workspace.js';

async function openCaseApi(t) {
  const workspace = await openWorkspace({ filename: ':memory:' });
  const server = createApp(workspace).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await workspace.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = (path, method = 'GET', data) => fetch(base + path, {
    method, headers: data && { 'Content-Type': 'application/json' }, body: data && JSON.stringify(data)
  });
  const start = async () => {
    const response = await request('/sessions', 'POST', {
      article_id: 'KB-0001', client_ref: 'Test device', problem: 'Wi-Fi does not connect.'
    });
    assert.equal(response.status, 201);
    return (await response.json()).session;
  };
  return { base, request, start };
}

test('concurrent browser requests allocate unique cases and reject stale, invalid and post-closure edits', async (t) => {
  const { request, start } = await openCaseApi(t);
  const cases = await Promise.all(Array.from({ length: 8 }, start));
  assert.deepEqual(cases.map((item) => item.case_number).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
  const path = '/sessions/' + cases[0].id;
  const read = async () => (await (await request(path)).json()).session;
  const diagnostic = { result: 'Wireless is enabled.', notes: '', issue_resolved: false };

  assert.equal((await request(path, 'PUT', { completed_steps: [49] })).status, 400);
  assert.equal((await request(path, 'PUT', { status: 'completed' })).status, 400);
  assert.equal((await read()).revision, 0);
  const edits = await Promise.all(['Found adapter', 'Reconnected'].map((notes) =>
    request(path, 'PUT', { notes, expected_revision: 0 })));
  assert.deepEqual(edits.map((response) => response.status).sort(), [200, 409]);
  const saved = await read();
  assert.equal(saved.revision, 1);
  assert.equal((await request(path + '/diagnostics', 'POST', { ...diagnostic, expected_revision: 0 })).status, 409);
  assert.equal((await request(path + '/complete', 'POST', { expected_revision: 0 })).status, 409);
  assert.equal((await read()).diagnostics.length, 0);

  const writes = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    request(path + '/diagnostics', 'POST', { ...diagnostic, result: 'Check ' + i })));
  assert.ok(writes.every((response) => response.status === 201));
  const checked = await read();
  assert.equal(checked.diagnostic_ids.length, 12);
  assert.equal(checked.diagnostics.length, 12);
  assert.equal(checked.revision, 13);
  const outcome = { expected_revision: 13, issue_resolved: true, resolution: 'Browser opens the client site.' };
  assert.equal((await request(path + '/complete', 'POST', outcome)).status, 200);
  assert.equal((await request(path + '/complete', 'POST', outcome)).status, 409);
  assert.equal((await request(path + '/diagnostics', 'POST', diagnostic)).status, 409);
  assert.equal((await request(path, 'PUT', { notes: 'Late edit' })).status, 409);
  const closed = await read();
  assert.equal(closed.notes, saved.notes);
  assert.equal(closed.revision, 14);
  assert.equal(closed.resolution, outcome.resolution);
  const { reports } = await (await request('/reports')).json();
  assert.equal(reports.sessions, 8);
  assert.equal(reports.active_sessions, 7);
  assert.equal(reports.closed_resolved, 1);
  assert.equal(reports.diagnostic_records, 12);
});

test('a rejected final case submission leaves the record open with its original revision', async (t) => {
  const { base, request, start } = await openCaseApi(t);
  const { id } = await start();
  const path = '/sessions/' + id;
  const response = await fetch(base + path + '/complete', {
    method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ issue_resolved: true, resolution: 'Client confirmed.' })
  });
  assert.equal(response.status, 415);
  const { session } = await (await request(path)).json();
  assert.equal(session.status, 'active');
  assert.equal(session.revision, 0);
  assert.equal((await request(path + '/complete', 'POST')).status, 200);
});

test('resolved-fixes intake returns only confirmed fixes and their display fields', async (t) => {
  const { request, start } = await openCaseApi(t);
  const intake = async () => {
    const response = await request('/sessions/resolved-fixes');
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.deepEqual(await intake(), { cases: [] });
  const [active, unresolved, blank, fixed] = await Promise.all([start(), start(), start(), start()]);
  const save = (id, method, suffix, body) => request('/sessions/' + id + suffix, method, body);
  assert.equal((await save(active.id, 'PUT', '', { issue_resolved: true, resolution: 'Awaiting verification.' })).status, 200);
  assert.equal((await save(unresolved.id, 'POST', '/complete', { issue_resolved: false, resolution: 'Escalated.' })).status, 200);
  assert.equal((await save(blank.id, 'POST', '/complete', { issue_resolved: true, resolution: '   ' })).status, 200);
  assert.deepEqual(await intake(), { cases: [] });

  const resolution = 'Selected the correct Wi-Fi network and verified access.';
  const closed = await save(fixed.id, 'POST', '/complete', { issue_resolved: true, resolution, notes: 'Fixture-only detail.' });
  assert.equal(closed.status, 200);
  const { session } = await closed.json();
  assert.deepEqual(await intake(), { cases: [{
    id: fixed.id, case_number: fixed.case_number, problem: fixed.problem,
    article_title: fixed.article_title, resolution, completed_at: session.completed_at
  }] });
});

test('Wi-Fi path selection, correction and reporting use the same case snapshot', async (t) => {
  const { request, start } = await openCaseApi(t);
  const session = await start();
  const path = '/sessions/' + session.id;
  const yesStep = session.guide_steps.findIndex((step) => step.path === 'yes');
  const noStep = session.guide_steps.findIndex((step) => step.path === 'no');
  const verifyStep = session.guide_steps.length - 1;
  assert.ok(yesStep > 0 && noStep > 0 && !session.guide_steps[verifyStep].path);
  assert.equal(session.branch_answer, null);
  assert.equal((await request(path, 'PUT', { completed_steps: [yesStep] })).status, 400);
  assert.equal((await request(path, 'PUT', { completed_steps: [verifyStep] })).status, 400);
  assert.equal((await request(path, 'PUT', { completed_steps: [0, yesStep], branch_answer: 'yes', expected_revision: 0 })).status, 200);
  assert.equal((await request(path, 'PUT', { completed_steps: [noStep], expected_revision: 1 })).status, 400);
  assert.equal((await request(path, 'PUT', { branch_answer: 'no', expected_revision: 0 })).status, 409);
  const switched = await request(path, 'PUT', { branch_answer: 'no', expected_revision: 1 });
  assert.equal(switched.status, 200);
  assert.deepEqual((await switched.json()).session.completed_steps, [0]);
  const closed = await request(path + '/complete', 'POST', {
    completed_steps: [0, noStep, verifyStep], issue_resolved: true, resolution: 'Shared network restored.', expected_revision: 2
  });
  assert.equal(closed.status, 200);
  const { session: saved } = await (await request(path)).json();
  assert.deepEqual(saved.completed_steps, [0, noStep, verifyStep]);
  assert.equal(saved.branch_answer, 'no');
  assert.equal((await request(path, 'PUT', { branch_answer: 'yes' })).status, 409);
  const { sessions: [report] } = await (await request('/sessions')).json();
  assert.deepEqual(report.guide_decision, session.guide_decision);
  assert.equal(report.branch_answer, 'no');
  assert.equal(report.status, 'completed');

  const preset = await request('/sessions', 'POST', { article_id: session.article_id, client_ref: '', branch_answer: 'yes' });
  assert.equal(preset.status, 201);
  assert.equal((await preset.json()).session.branch_answer, 'yes');
  const linear = { article_id: 'KB-0002', client_ref: '' };
  assert.equal((await request('/sessions', 'POST', { ...linear, branch_answer: 'yes' })).status, 400);
  const plain = await (await request('/sessions', 'POST', linear)).json();
  assert.equal((await request('/sessions/' + plain.session.id, 'PUT', { branch_answer: 'no' })).status, 400);
});

test('malformed path parameters and unsupported encodings return client errors', async (t) => {
  const { base, request } = await openCaseApi(t);
  const malformedId = await request('/sessions/%E0%A4');
  assert.equal(malformedId.status, 400);
  const unsupported = await fetch(base + '/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=iso-8859-1' }, body: '{}'
  });
  assert.equal(unsupported.status, 415);
  assert.deepEqual((await (await request('/sessions')).json()).sessions, []);
});
