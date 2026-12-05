import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { routes } from '../src/lib/routes.ts';
import { draftAssignmentKey, storage } from '../src/lib/Storage.ts';

const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
      },
    },
  });
});

test('builds nested class and assignment routes', () => {
  assert.equal(routes.classStudents('c1'), '/classes/c1/students');
  assert.equal(routes.assignmentGrade('c1', 'a1'), '/classes/c1/assignments/a1/grade');
  assert.equal(routes.submission('c1', 'a1', 's1'), '/classes/c1/assignments/a1/submissions/s1');
});

test('stores and reads JSON values', () => {
  const key = draftAssignmentKey('c1');
  storage.setJson(key, { title: 'Loops' });
  assert.deepEqual(storage.getJson(key), { title: 'Loops' });
  storage.remove(key);
  assert.equal(storage.get(key), null);
});

test('returns null for corrupt JSON or missing storage', () => {
  storage.set('broken', '{');
  assert.equal(storage.getJson('broken'), null);
  Object.assign(globalThis, { window: undefined });
  assert.equal(storage.get('broken'), null);
});
