# Codeframe

A fast, minimal code compiler for **C++**, **JavaScript**, **TypeScript**, and **Python** — available as both a **Next.js web app** and an **offline Linux desktop app** (`.deb` & `.rpm`).

Uses a balanced adaptation of [Min Light and Min Dark by Miguel Solorio](https://github.com/miguelsolorio/min-theme) (`lib/themes/`, MIT license).

## Features

- **Fast execution & startup warm-up**:
  - Local compilation & execution (`g++`, `node`, `python3`, and in-process TypeScript transpilation)
  - Desktop app warms up all four languages behind a splash screen before opening the editor, so the very first **Run** is already fast
  - Persistent cache in `~/.cache/codeframe` stores the `<bits/stdc++.h>` precompiled header and an 8-entry LRU compiled C++ binary cache across reboots and reinstalls (automatically invalidated if `g++ --version` changes)
  - Automatically falls back to Judge0 → Wandbox when deployed remotely (`OFFLINE_MODE` unset)
- **Local system fonts**: Detects installed monospace fonts via `fc-list` (`/api/fonts`), defaults to `Cascadia Code` for the editor and `Inter Variable` / system sans for the UI, with adjustable font size (`11–22 px`), **Font ligatures**, and **Autocomplete** toggles.
- **Minimal UI**:
  - Multi-tab editor (`+` new tab, `×` close, double-click to rename) with automatic starter template switching on language change
  - Balanced Min Light & Min Dark themes across all four languages
  - **Console** & **I/O Format** modes with draggable splitters (both Editor/Output and Input/Output)
  - **Download**, **Copy**, **Reset**, **Clear**, and **Fullscreen** (expands editor & output to 100% viewport, `Esc` to exit)
  - Local draft/settings persistence in `localStorage`

## Linux Desktop Install

Download the latest `.deb` or `.rpm` from the [Releases](https://github.com/YashSoni080/codeframe/releases) page:

```sh
# Debian / Ubuntu
sudo apt install ./codeframe_1.0.0_amd64.deb

# Fedora / RHEL / openSUSE
sudo dnf install ./codeframe-1.0.0.x86_64.rpm
```

Required runtime dependencies (declared in the packages): `g++` (`gcc-c++` on RPM), `python3`, `nodejs`, and `fontconfig`.

## Build from Source

```sh
npm ci
npm run dev          # web dev server
npm run desktop      # run Electron app locally
npm run build:deb    # build dist/*.deb
npm run build:rpm    # build dist/*.rpm (requires rpmbuild: sudo apt-get install rpm)
npm run build:desktop
```

## Run Locally (Web)

```sh
npm run build
npm run prepare:desktop
node .next/standalone/server.js
```

Open `http://localhost:3000`. Press **Ctrl+Enter** (**Cmd+Enter** on macOS) or click **Run**.
