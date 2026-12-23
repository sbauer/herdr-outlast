#!/usr/bin/env node
// Usage Bar for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// Copies the mod into Herdr and adds the bar to the bottom of the current layout.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const SHELL = process.platform === "win32";
const HOME = process.env.HERDR_APP_HOME || path.join(os.homedir(), ".config", "herdr-app");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const stop = (message) => { console.error(message); process.exit(1); };
const layoutFile = (name) => path.join(HOME, "layouts", `${name}.json`);

function app(...args) {
  const r = spawnSync("herdr-app", args, { encoding: "utf8", windowsHide: true, shell: SHELL });
  if (r.error || (SHELL && r.status === 9009)) stop("Can't find the herdr-app command. Install Herdr first: https://herdr.dev");
  if (r.status !== 0) stop(`herdr-app ${args.slice(0, 2).join(" ")} failed. Is Herdr open?\n${(r.stderr || r.stdout).trim()}`);
}

// On Windows a .cmd needs a shell, and an .exe is happy with one. The arguments are layout names
// and one path, quoted for it.
const quoted = (text) => (SHELL ? `"${text}"` : text);

const hasBar = (node) => node?.content?.mod === "usage-bar" || (node?.children ?? []).some(hasBar);

// A bar under everything else. A column takes it as its last child, a row goes inside a column.
function addBar(root) {
  const bar = { id: "usage-bar", type: "block", size: { px: 30 }, content: { mod: "usage-bar" } };
  if (root.type === "column") return { ...root, children: [...root.children, bar] };
  return { ...root, type: "column", resizable: false, children: [{ id: "usage-bar-body", type: "row", children: root.children }, bar] };
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) stop(`Usage Bar needs Node.js 22.13 or later. This is ${process.versions.node}.`);
if (!fs.existsSync(path.join(HOME, "layouts"))) stop(`Can't find Herdr's folder at ${HOME}. Open Herdr once, then try again.`);

let name = "main";
try { name = readJson(path.join(HOME, "shared.json")).layout ?? name; } catch {}
const layout = readJson(layoutFile(name));
if (!hasBar(layout) && !["row", "column"].includes(layout.type)) stop(`The layout "${name}" isn't a row or a column, so the bar can't be added. Switch to another layout, then try again.`);

const mod = path.join(HOME, "mods", "usage-bar");
fs.rmSync(mod, { recursive: true, force: true });
fs.cpSync(path.join(import.meta.dirname, "mods", "usage-bar"), mod, { recursive: true });
app("check", quoted(mod));
console.log("Installed the mod.");

if (hasBar(layout)) {
  console.log(`The bar is already in your layout "${name}".`);
} else {
  let shipped = ["main", "terminals", "win98"].includes(name);
  try { shipped = Object.hasOwn(readJson(path.join(HOME, "installed.json")), `layout:${name}`); } catch {}
  if (shipped) {
    // Herdr puts its own layouts back on every start.
    const copy = `${name}-usage`;
    if (fs.existsSync(layoutFile(copy))) app("do", "layout.switch", "--name", quoted(copy));
    else app("do", "layout.clone", "--name", quoted(name), "--as", quoted(copy));
    name = copy;
  } else {
    fs.copyFileSync(layoutFile(name), `${layoutFile(name)}.before-usage-bar`);
  }
  const current = readJson(layoutFile(name));
  if (!hasBar(current)) {
    const temp = `${layoutFile(name)}.new`;
    fs.writeFileSync(temp, `${JSON.stringify(addBar(current), null, 2)}\n`);
    fs.renameSync(temp, layoutFile(name));
  }
  console.log(`Added the bar to the layout "${name}".`);
}
console.log("Done. The bar is at the bottom of Herdr. Click it for details.");
