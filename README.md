# Outlast for Herdr

Will your limits outlast the week? A one-line usage bar along the bottom of the [Herdr](https://herdr.dev) window shows how much of each coding agent's limit you have left. Click it to see whether each one will last until it resets.

![The bar and its popup](docs/bar-and-popup.png)

*Example numbers.*

- **One percentage per agent**, for its tightest limit. Red means 10% or less is left. Dimmed means it hasn't updated for 30 minutes. Hover for the rest.
- **Click the bar** for a popup with every agent, the time to its next reset, and all its limits one click deeper.
- **Pace:** if an agent will run out before its limit resets at the rate you're using it, the popup says when, such as "runs out Fri". Click the agent to see the pace of each limit.
- **Low limit alerts:** a notification in Herdr when a limit has 10% or less left, once until it resets.
- **Usage details**, in the popup: a dialog with every limit as a bar, plus tokens and estimated API cost per agent over the last 24 hours, 3, 7 or 30 days.
- **A year at a glance:** under the chart, a square for each day of the past year, stronger the more you used compared with your other days. Hover over a day, or pick one with the arrow keys, for its total and each agent's share.
- **Left or Used:** switch the percentages at the top of the popup.
- **Settings**, in the popup: which of the agents you use to show, low limit alerts, and whether to check limits online.

![Usage details, showing tokens per agent over 30 days and a square for each day of the year](docs/usage-details.png)

It works with Claude Code, Codex, GitHub Copilot CLI and Antigravity CLI. OpenCode has no limits to show, but its tokens and cost are in Usage details.

## Install

You need macOS, Linux or Windows, [Node.js](https://nodejs.org) 22.13 or later, [Git](https://git-scm.com), and Herdr open. Then run:

```sh
npx github:sbauer/herdr-outlast
```

If PowerShell says running scripts is disabled, use `npx.cmd` instead of `npx`.

That's all. There's nothing to set up for each agent: if you're signed in to its CLI, its limits show up. Run it again to update.

The installer copies the mod to `~/.config/herdr-app/mods/outlast` and adds the bar to the bottom of your layout. Herdr's built-in layouts can't be changed, so if you use one, it makes a copy, such as `main-usage`, and switches to that. If the layout is your own, it saves the old version beside it first.

**To remove it,** switch to another layout, then delete the copied layout from `~/.config/herdr-app/layouts`, the mod folder, and `~/.local/state/herdr-outlast`.

## What it runs and reads

- **Every five minutes, and when you open the popup:** the `claude`, `codex` and `agy` CLIs, which ask for your current limits with their own sign-in. This uses no tokens. Turn it off with "Check limits online" in Settings, but then Claude's and Antigravity's limits stop updating.
- **Every minute:** limits that Codex and Copilot saved on this computer.
- **Once a day, and when you open Usage details:** your agents' session files, for token counts. Hourly totals are kept in `~/.local/state/herdr-outlast`, so usage stays known after an agent deletes old sessions. Days from before you installed Outlast show up if the agent still has their sessions. Claude Code keeps 30 days by default.

It never reads your sign-in tokens, and it sends nothing anywhere itself.

## About the cost

It is an estimate of what the same tokens would cost through the API, not what your plan charges. Copilot logs a price with every call. The others use the vendors' list prices in [`prices.mjs`](mods/outlast/prices.mjs), checked on 2026-12-23. Models with no known price are left out, and the dialog says so. Requests an agent doesn't log can't be counted.

## Limits

- Pace assumes you keep using an agent at the same average rate, nights and weekends included. It shows once a tenth of the limit's time has passed. If a limit is reset early, it measures again from there, as long as the bar was running to see it before and after.
- This computer only.
- Tested on macOS and Windows with Herdr 0.1.21. Agents that run inside WSL aren't read yet.

## Credit

Started from the Agent Usage mod in [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools) by Stefano Ginella, and since rewritten. The one-line style is inspired by [Orca](https://orca.dev). Not affiliated with Herdr or either project.

## License

[Apache-2.0](LICENSE)
