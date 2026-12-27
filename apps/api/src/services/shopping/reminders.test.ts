import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ADD_REMINDERS_SCRIPT, createRemindersClient } from './reminders.js';

interface FakeReminder {
  name: string;
  body: string | null;
  completed: boolean;
}

/**
 * Stands in for the parts of the Reminders scripting API the script uses. It
 * checks the script's own logic, not that macOS behaves this way.
 */
function fakeReminders() {
  const store = new Map<string, FakeReminder[]>();
  const specifier = (rows: FakeReminder[]) =>
    new Proxy(
      {
        name: () => rows.map((r) => r.name),
        body: () => rows.map((r) => r.body),
        completed: () => rows.map((r) => r.completed),
        byId: (id: number) => rows[id],
        push: (r: Partial<FakeReminder>) =>
          rows.push({ name: '', body: null, completed: false, ...r }),
      },
      {
        get: (target, key) =>
          typeof key === 'string' && /^\d+$/.test(key)
            ? { id: () => Number(key) }
            : Reflect.get(target, key),
      },
    );
  const app = {
    lists: {
      name: () => [...store.keys()],
      push: ({ name }: { name: string }) => store.set(name, []),
      byName: (name: string) => ({ reminders: specifier(store.get(name)!) }),
    },
    List: (props: object) => props,
    Reminder: (props: object) => props,
  };
  const client = createRemindersClient(async (script, arg) =>
    runInNewContext(`${script}; run([arg])`, { Application: () => app, arg }),
  );
  return { store, client };
}

describe('createRemindersClient', () => {
  it('creates the list once, then only adds and updates what changed', async () => {
    const { store, client } = fakeReminders();
    const first = [
      { title: 'onion', note: '3' },
      { title: 'lime', note: '2' },
      { title: 'soap', note: null },
    ];
    expect(await client.add('Week', first)).toEqual({ added: 3, updated: 0 });
    expect(await client.add('Week', first)).toEqual({ added: 0, updated: 0 });

    store.get('Week')!.find((r) => r.name === 'lime')!.completed = true;
    const second = [
      { title: 'Onion', note: '5' },
      { title: 'lime', note: '4' },
      { title: 'milk', note: null },
    ];
    expect(await client.add('Week', second)).toEqual({ added: 1, updated: 2 });
    expect(store.get('Week')).toEqual([
      { name: 'onion', body: '5', completed: false },
      { name: 'lime', body: '4', completed: false }, // Sent again, so needed again.
      { name: 'soap', body: null, completed: false },
      { name: 'milk', body: null, completed: false },
    ]);
  });

  it('reads names and ticks, and nothing from a list that does not exist', async () => {
    const { store, client } = fakeReminders();
    expect(await client.read('Week')).toEqual([]);
    expect(store.size).toBe(0);
    await client.add('Week', [
      { title: 'onion', note: '3' },
      { title: 'soap', note: null },
    ]);
    store.get('Week')![0]!.completed = true;
    expect(await client.read('Week')).toEqual([
      { title: 'onion', completed: true },
      { title: 'soap', completed: false },
    ]);
  });

  it('passes item names as data, never as part of the script', async () => {
    const calls: [string, string][] = [];
    const client = createRemindersClient(async (script, arg) => {
      calls.push([script, arg]);
      return '{"added":1,"updated":0}';
    });
    const title = `"); Application('Finder').quit(); ("`;
    await client.add('Week', [{ title, note: null }]);
    expect(calls[0]![0]).toBe(ADD_REMINDERS_SCRIPT);
    expect(JSON.parse(calls[0]![1]).lines[0].title).toBe(title);
  });

  it('explains a denied permission', async () => {
    const client = createRemindersClient(async () => {
      throw new Error('Not authorized to send Apple events to Reminders. (-1743)');
    });
    await expect(client.add('Week', [])).rejects.toMatchObject({
      statusCode: 502,
      code: 'REMINDERS_NOT_ALLOWED',
    });
  });
});
