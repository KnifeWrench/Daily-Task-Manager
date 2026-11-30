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
- **New task** opens an inline entry on today, regardless of the week or day selected. Use the **+** beside a specific day to add there instead. Type a title and press Enter or **Add task** to save; Escape or the cancel button discards the entry. No creation popup is needed. Click an existing title to edit it.
- Drag a task's dotted handle to reorder it or move it to another day. Task actions also provide **Move up**, **Move down**, and a date picker for keyboard and touch use.
- Navigate weeks or use the sidebar calendar to plan any date.
- Add subtasks using a task's branching-arrow button.
- Completing a parent completes its subtasks. Reopening a subtask or adding an unfinished subtask reopens its parent. Finishing all subtasks leaves the parent available for a final check.
- At local midnight, incomplete tasks move to the new day **after** tasks already scheduled there, preserving their order. Completed tasks stay on their date.
- Rollover also runs on startup, window focus, and return from background. Across multiple missed days, tasks follow the same order as successive daily rollovers.
- Incomplete tasks assigned to a past date immediately roll into today.
- Search and completed-task filters apply to the displayed week.

Tasks are stored in this browser's local storage. There is no backend, account, or cross-device sync. Clearing browser data removes the saved tasks. Loading and saving errors appear in the app; unreadable saved data is not overwritten without an explicit reset.

## Validate

```sh
npm run build
npm run lint
npm test
```

The dependency-free tests use Node's built-in TypeScript support (Node 22.18+ or a recent Node 24+ release).
