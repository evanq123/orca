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

## Publishing the fork

Use **Actions → Fork release → Run workflow** on the public `llm-workspace-fork` branch. Leave **Publish** unchecked to build and verify only. Check **Publish** to create a draft, verify the four installers and checksums, and publish the stable tag at the original commit. Failed runs may leave an unpublished draft. Inspect it before deleting or rerunning. A fresh dispatch reserves the next available revision.

The workflow uses standard public runners and uploads directly to GitHub Releases. Keep inherited workflows in `.github/upstream-workflows/` when merging a tagged upstream release. Check that only `fork-release.yml` is in `.github/workflows/` before pushing. Keep the upstream version in `package.json`. Desktop tags use `vYYYY.M.revision` in UTC.

Fork builds check the latest stable release at [evanq123/orca](https://github.com/evanq123/orca/releases) and default to notifying before downloading. Turn off checks for local experiments you want to keep. AppImage updates use the Linux updater. Windows x64 installers are unsigned. Intel and Apple silicon disk images use ad-hoc signing without notarization. On those platforms a user can download, verify and open the installer from Orca and complete installation manually. Leave OS security warnings enabled. Only enable native updates after trusted signing and platform testing.

## External Harness & Model Catalog Contract

Orca supports custom isolated harness wrappers without hardcoding any specific gateway tool:

- **`openclaude` and `opencodex`**:
  - Model discovery: `<cmd> --orca-models-json` returning `{ selected?: string, models: [{ id, name?, context_window?, available?, kind?, reasoning?: { default?, options? } }] }`.
  - Native ACP chat: `<cmd> --acp [--model <id>]`.
  - Config/home env vars: `OPENCLAUDE_HOME` (default `~/.openclaude`), `OPENCODEX_HOME` (default `~/.opencodex`), `OPENCLAUDE_PLUGINS` (platform path-delimiter-separated local plugin directories), `OPENCODEX_INSTRUCTIONS`.
- **DeepSeek Harness** uses `dsh acp` for native chat. Local wrappers must forward trailing `--patch` arguments to the ACP profile.
- **Mistral Vibe**:
  - Uses native `vibe-acp` and `VIBE_HOME` (default `~/.vibe`).
- **Optional external catalog override for ACP harnesses** (`opencode`, `opencode2`, `qwen-code`, `hermes`, `dsh`, `mistral-vibe`):
  - Set `ORCA_MODEL_CATALOG_FILE=/path/to/catalog.json` (and optionally `ORCA_EXTERNAL_CATALOG_AGENTS=opencode,dsh,...` to scope to specific agents) to probe those wrappers with `--orca-models-json` and watch the catalog file for refreshes.
