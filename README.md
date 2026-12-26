# Codeframe

A fast, minimal code compiler for **C++**, **JavaScript**, **TypeScript**, and **Python** — available as both a **Next.js web app** and an **offline Linux desktop app** (`.deb` & `.rpm`).

Uses a balanced adaptation of [Min Light and Min Dark by Miguel Solorio](https://github.com/miguelsolorio/min-theme) (`lib/themes/`, MIT license).

## Features

- **Fast execution**: Local compilation & execution (`g++` with lazy `<bits/stdc++.h>` precompiled header and 8-entry compiled binary cache, `node`, `python3`, and in-process TypeScript transpilation). Automatically falls back to Judge0 → Wandbox when deployed remotely.
- **Local system fonts**: Detects installed monospace fonts via `fc-list` (`/api/fonts`), with adjustable font size (`11–22 px`), **Font ligatures**, and **Autocomplete** toggles.
- **Minimal UI**:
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
