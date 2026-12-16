# Dayly

A calm, day-by-day task planner built with React, TypeScript, and Vite.

Styled with the [Catppuccin Mocha palette](https://catppuccin.com/palette/): dark base and mantle backgrounds, soft text, mauve primary accents, and green completed states. Theme tokens are defined in [src/index.css](./src/index.css).

## Run

```sh
npm install
npm run dev
```

## Your daily plan

- Days are stacked in a Monday-to-Sunday week and grow with their tasks.
- Working days use dark Mocha mantle backgrounds. Days off are darker still, with subdued borders and greyed-out labels and task text (Saturday and Sunday by default). Their controls remain usable and important stars retain their golden accent.
- Weekly progress sits above the prominent, full-width task-entry box, without a decorative page heading. Type in the box and press Enter or **Add task** to create a task for the current local day, regardless of the selected week, day, search, or completed view. The field clears and stays ready for the next task.
- Use the **+** beside a specific day for an inline entry there instead. Press Enter or **Add task** to save; Escape or the cancel button discards that entry. No creation popup is needed. Click an existing title to edit it.
- Toggle a task's star to mark it important with a golden accent. Importance is saved and follows tasks when edited, moved, completed, or rolled forward; it does not change your chosen order.
- Drag a task's dotted handle to reorder it or move it to another day. Task actions also provide **Move up**, **Move down**, and a date picker for keyboard and touch use.
- Navigate weeks or use the sidebar calendar to plan any date.
- Add subtasks using a task's branching-arrow button.
- Completing a parent completes its subtasks. Reopening a subtask or adding an unfinished subtask reopens its parent. Finishing all subtasks leaves the parent available for a final check.
- Open **Settings** in the top bar to choose a repeating weekly working-day pattern. The default is Monday–Friday; at least one working day is required. Tasks and settings are saved together in this browser.
- At local midnight, incomplete tasks move to the next working day **after** tasks already scheduled there. Friday's unfinished tasks move straight to Monday when Saturday begins. Completed tasks stay on their date.
- You can deliberately schedule tasks on days off. They stay on that day until it ends, then unfinished ones roll to the next working day. Changing the pattern does not reschedule tasks already planned for today or the future.
- Rollover also runs on startup, window focus, and return from background. Across multiple missed days, tasks follow the same order as successive daily rollovers.
- Incomplete tasks assigned to a past date immediately roll to today if it is a working day, or to the next working day otherwise.
- Search and completed-task filters apply to the displayed week.

Tasks and working-day settings are stored in this browser's local storage. Existing task-only saved data is migrated automatically to the default Monday–Friday pattern. Tasks saved before importance was added default to unstarred without changing their other details. There is no backend, account, or cross-device sync. Clearing browser data removes the saved tasks and settings. Loading and saving errors appear in the app; unreadable saved data is not overwritten without an explicit reset.

## Multiple tabs and backups

- Tabs at the same origin (the same protocol, hostname, and port, in the same browser profile) update live when another tab saves, restores, resets, or clears data.
- Every save, including rollover, uses an exclusive Web Lock and checks that the saved snapshot has not changed. All tabs remain editable, but a stale or simultaneous conflicting save is refused instead of overwriting newer work. The latest data is loaded and an error explains that the action must be reviewed and retried. Task-entry drafts stay in place after failed saves.
- Open task editors and working-pattern drafts also detect changes to the task or pattern they started with. Close and reopen them to edit the latest version after a conflict.
- Safe saving requires Web Locks, supported by current major browsers on HTTPS or localhost. Without it, editing is disabled with an explanation; existing data can still be downloaded. Reload any tabs running an older app version so that all writers use the protection.
- Open **Settings → Backups & restore → Download backup** to download a versioned JSON file containing every task, subtask, date, order, completion state, importance flag, and the saved working-day pattern. Store this file outside the browser, preferably somewhere backed up. Files are not encrypted; treat them as private.
- To restore, choose the JSON file in Settings, review its date, task counts, and working pattern, then select **Replace planner with backup** and confirm. Restore replaces the entire planner; it does not merge tasks. Download a current backup first if you may need it.
- Invalid files are rejected without changing saved data. If another tab saves after the restore preview, replacement is refused: select the file again, review, and confirm again. A valid backup can also recover unreadable saved data.
- After restore, overdue unfinished tasks follow the restored working-day pattern and normal rollover rules; completed tasks stay on their original dates.

Backups are manual downloads, not automatic or cloud backups. Clearing browser data still removes the local planner, but an exported file can restore it, including in another browser or at a different address.

## Validate

```sh
npm run build
npm run lint
npm test
```

The dependency-free tests use Node's built-in TypeScript support (Node 22.18+ or a recent Node 24+ release).

## AD group lookup

The **My Groups** page lists the Active Directory groups (name and description) for a user ID (the AD account name). The dev/preview server (`npm run dev` / `npm run preview`) answers the lookup itself by querying AD through PowerShell's built-in ADSI searcher as the signed-in user, so it needs a domain-joined Windows machine (no extra modules). It tries the default domain, then `USERDNSDOMAIN` and `USERDOMAIN`; set `DAYLY_AD_DOMAIN` (for example `ADMIN`) before `npm run dev` to force a domain. Tick "Include nested groups" to include inherited membership.
