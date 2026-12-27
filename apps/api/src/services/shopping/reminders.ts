import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { ShoppingExportLine } from '@meal-planner/shared';
import { AppError } from '../../errors.js';

/** Adds lines to the named Reminders list, creating it if needed (DESIGN §4.9). */
export type RemindersExporter = (
  listName: string,
  lines: ShoppingExportLine[],
) => Promise<{ added: number; updated: number }>;

/** Runs a JavaScript-for-Automation script and returns what it printed. */
export type ScriptRunner = (script: string, arg: string) => Promise<string>;

/**
 * JavaScript for Automation, run by macOS rather than Node. Matches existing
 * reminders by title, ticked ones included, so exporting again never duplicates
 * an item or brings back one that's already been bought.
 */
export const ADD_REMINDERS_SCRIPT = `
function run(argv) {
  const { listName, lines } = JSON.parse(argv[0]);
  const app = Application('Reminders');
  if (!app.lists.name().includes(listName)) app.lists.push(app.List({ name: listName }));
  const list = app.lists.byName(listName);

  const names = list.reminders.name();
  const notes = list.reminders.body();
  const done = list.reminders.completed();
  const indexByTitle = new Map(names.map((name, i) => [name.toLowerCase(), i]));

  const toAdd = [];
  const toUpdate = [];
  for (const line of lines) {
    const i = indexByTitle.get(line.title.toLowerCase());
    if (i === undefined) toAdd.push(line);
    else if (!done[i] && (notes[i] || '') !== (line.note || '')) {
      toUpdate.push({ reminder: list.reminders.byId(list.reminders[i].id()), note: line.note });
    }
  }
  for (const { reminder, note } of toUpdate) reminder.body = note || '';
  for (const { title, note } of toAdd) {
    list.reminders.push(app.Reminder(note ? { name: title, body: note } : { name: title }));
  }
  return JSON.stringify({ added: toAdd.length, updated: toUpdate.length });
}
`;

const ResultSchema = z.object({ added: z.number().int(), updated: z.number().int() });

const execFileAsync = promisify(execFile);

/** Long timeout: the first run waits while macOS asks the person for permission. */
const runOsascript: ScriptRunner = async (script, arg) => {
  // execFile starts osascript directly, with no shell to interpret item names.
  const { stdout } = await execFileAsync(
    '/usr/bin/osascript',
    ['-l', 'JavaScript', '-e', script, arg],
    { timeout: 120_000 },
  );
  return stdout;
};

export function createRemindersExporter(runScript: ScriptRunner = runOsascript): RemindersExporter {
  return async (listName, lines) => {
    let output: string;
    try {
      output = await runScript(ADD_REMINDERS_SCRIPT, JSON.stringify({ listName, lines }));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // -1743 is macOS's errAEEventNotPermitted.
      if (reason.includes('-1743')) {
        throw new AppError(
          502,
          'REMINDERS_NOT_ALLOWED',
          'macOS blocked access to Reminders. On the Mac running the app, turn it on in System Settings → Privacy & Security → Automation.',
        );
      }
      throw new AppError(
        502,
        'REMINDERS_FAILED',
        'Couldn’t add to Reminders. Check the Mac running the app for a permission prompt, then try again.',
        reason,
      );
    }
    return ResultSchema.parse(JSON.parse(output));
  };
}
