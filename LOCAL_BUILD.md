# Local Builds & External Harness Contract

## Building Locally

Install Node 24+ and pnpm matching `packageManager` in `package.json`, then run:

- **Linux (x86_64 AppImage):**
  ```bash
  pnpm install --frozen-lockfile
  pnpm -C mobile install --frozen-lockfile
  pnpm run build:desktop && pnpm run ensure:electron-runtime
  pnpm exec electron-builder --config config/electron-builder.config.cjs --linux AppImage --x64
  # Or `pnpm run build:linux` if `rpmbuild` is installed for AppImage + deb + rpm.
  ```
- **macOS (Apple Silicon / Intel):**
  ```bash
  pnpm install --frozen-lockfile
  pnpm -C mobile install --frozen-lockfile
  pnpm run build:mac
  ```
- **Windows:**
  ```bash
  pnpm install --frozen-lockfile
  pnpm -C mobile install --frozen-lockfile
  pnpm run build:win
  ```

Keep **Settings → Automatic Updates** off so upstream releases do not overwrite your local fork build.

## External Harness & Model Catalog Contract

Orca supports custom isolated harness wrappers without hardcoding any specific gateway tool:

- **`openclaude` and `opencodex`**:
  - Model discovery: `<cmd> --orca-models-json` returning `{ selected?: string, models: [{ id, name?, context_window?, available?, kind?, reasoning?: { default?, options? } }] }`.
  - Native ACP chat: `<cmd> --acp [--model <id>]`.
  - Config/home env vars: `OPENCLAUDE_HOME` (default `~/.openclaude`), `OPENCODEX_HOME` (default `~/.opencodex`), `OPENCLAUDE_PLUGINS` (platform path-delimiter-separated local plugin directories), `OPENCODEX_INSTRUCTIONS`.
- **Mistral Vibe**:
  - Uses native `vibe-acp` and `VIBE_HOME` (default `~/.vibe`).
- **Optional external catalog override for ACP harnesses** (`opencode`, `opencode2`, `qwen-code`, `hermes`, `dsh`, `mistral-vibe`):
  - Set `ORCA_MODEL_CATALOG_FILE=/path/to/catalog.json` (and optionally `ORCA_EXTERNAL_CATALOG_AGENTS=opencode,dsh,...` to scope to specific agents) to probe those wrappers with `--orca-models-json` and watch the catalog file for refreshes.
