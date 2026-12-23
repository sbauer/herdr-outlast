# Outlast

A single 30px line across the bottom of the window that says how much of each coding agent's limit is left. Clicking it opens a compact popup that also says whether each limit will last until it resets.

![Outlast](preview.png)

## What you see

- **Bar:** full window width, 30px high, 16px side padding, a 1px `border` line on top, 12px text. "Remaining" (or "Used") in `dim`, then per agent a 14px icon and a medium-weight percentage, 16px apart, then a refresh button.
- **Popup:** 420px wide, on top of the bar's left end, and the same height on every page: enough for the agent list and for Settings without scrolling. A header with "Usage", a Left / Used switch and refresh. A 44px row per agent: icon, name, time to reset, model group, a 36px meter, the percentage, a chevron. If a limit runs out before its reset at the current pace, "runs out Fri" in `working` takes the place of the time to reset. Then "Usage details" and "Settings".
- **Agent page:** each of its limits with the time to reset, the percentage, a full-width meter and a sentence on its pace. A 2px mark on the meter is where even use would be now, explained in a line at the end.
- **Settings page:** a switch per agent that has sessions on this computer or a limit to show, one for low limit alerts and one for online checks.
- **Usage details:** a 760 by 540px dialog with three tabs. Limits has a section per agent and a line per limit: name, 8px meter, percentage, time to reset. Usage and Cost each have a total, a 24h / 3d / 7d / 30d switch, a chart with a 2px line per agent, and each agent's total under it. Below a 1px rule, on both tabs: "Past year" with its total and active days, a Less / More key, and a 10px square per day, 13px apart, in columns of weeks from Sunday. The squares don't move when the span or the tab changes.

## How it behaves

- The percentage is the agent's tightest limit, left by default. The least left comes first. Antigravity's model groups share one entry.
- An unlimited Copilot plan has no percentage and counts as 100% left.
- In the bar, a percentage is `foreground`, or `blocked` with 10% or less left. A dash means the limit has reset and there is no new reading. A reading older than 30 minutes is `dim` everywhere, and the tooltip says when it was last updated. The tooltip lists every limit.
- Pace is the average since the window began, or since an early reset: use that fell 5 points or more while the reset time stayed. It says nothing until a tenth of the window is measured, or when the reading is older than 30 minutes. The bar itself never shows it.
- When a limit has 10% or less left, `notify` says so: "Claude: 8% left", "Weekly limit, resets in 1d 4h". A click opens Usage details. It comes once per limit until that resets, never for a hidden agent, and can be turned off in Settings.
- Left / Used changes the bar and the popup, and is kept in shared `outlast.used`.
- Escape or the back arrow leaves an inner page. Escape on the main page closes the popup. R refreshes.
- In a chart, the pointer picks a point (an hour, 6 hours or a day): a hairline, a dot on each line and a box with every agent's value. A color belongs to an agent and never moves to another.
- A day's square has one of four purple shades, by quarter of your own active days, or `hover` for no use. Days before the first use are outlined. The pointer's day has a ring, and a box above the graph with its total and each agent's part. The arrow keys pick a day too: up and down by a day, left and right by a week, starting from today. The graph and the picked day are labeled for screen readers.
- The line chart is at least 150px high. In a short window, Usage and Cost scroll.
- 1, 2 and 3 pick a tab. R refreshes. An agent hidden in Settings is hidden in every tab.
- Agent status (working, blocked, done, idle) isn't shown.

## Built from

- Layout: a root `column` holding the old root's children in a `row`, then an `outlast` block of 30px.
- `main.js`: the bar, and which view a copy of the mod draws (`props.role`).
- `usage.js`: the agents, settings and readings. Only the bar reads limits, into shared `outlast.limits`, which redraws everything.
- `pace.js` works out the pace, and notes early resets on each reading. It imports nothing, so the tests run it in Node.
- `popup.js` for the popup, `details.js` for the dialog, `page.js` for what they share.
- `history.js` sums hourly rows by agent for each span, on the local calendar. `chart.js` draws the lines with `PathBuilder`, `calendar.js` the year. `days.js` places and grades the days, and imports nothing, so the tests run it in Node.
- The bar has the history saved once a day (`keepHistory`), since agents delete old sessions.
- `collect.mjs` runs in Node: `limits [--online]` and `history [--days N]`. `prices.mjs` has the API prices.

## Watch out

- A task started in the popup dies with it. Let the bar do the reading.
- Claude's limits come from the text of `claude -p "/usage"`. If its wording changes, `claudeAsk` needs the same change.
- Claude Code writes an answer several times, and forked sessions repeat old ones. Count each message id once.
- Codex and Copilot count cached tokens as input. Take them out before pricing.
- Say "no known price" instead of drawing $0.
- Shipped layouts are restored on every start. Clone one first.

## Done when

- `herdr-app check mods/outlast` passes.
- The percentages match what each agent's own usage screen says.
- Folding or hiding the sidebar leaves the bar in place.
- Clicking the bar opens the popup, flush with the bar on every page, and "Usage details" opens the dialog.
