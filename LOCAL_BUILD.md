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

Use **Actions → Fork release → Run workflow** on the public `llm-workspace-fork` branch. Leave **Publish** unchecked to build and verify only. Check **Publish** to create a draft, verify the three x64 installers (Linux, Windows and Intel macOS) and their checksums, and publish the stable tag at the original commit. Failed runs may leave an unpublished draft. Inspect it before deleting or rerunning. A fresh dispatch reserves the next available revision.

Build Apple silicon separately on the dedicated Mac from that exact published tag and commit. Keep the signing identity off hosted runners and reuse the certificate to preserve Keychain approval. Verify the disk image, architecture and pinned signing certificate on the mounted app.

To make the signed build available to existing Orca updaters, extend the three-installer manifest before uploading the DMG. On a trusted workstation, check out the published tag. Put the original public `fork-release.json`, the signed `orca-macos-arm64.dmg` and its `.sha512` file in a fresh directory. Check all three GitHub digests and confirm the signing run used the same tag and commit. Set `tag` and `assets` to the reviewed tag and directory, then run from the repository root.

```bash
test "$(git rev-parse HEAD)" = "$(git rev-parse "$tag^{commit}")" &&
  ORCA_LOCAL_BUILD_VERSION="${tag#v}" GITHUB_SHA="$(git rev-parse HEAD)" \
  node config/scripts/release/fork/verify.mjs "$assets" supplement
```

Inspect `supplement/fork-release.json` in the assets directory. Only the Apple silicon entry should be new. Keep the original manifest for rollback. Upload the checksum, replace the release manifest with the extended copy and verify its digest, then attach the DMG last. If replacement fails, restore the original manifest before retrying. Verify both uploaded file digests and update the release notes. Leave the x64 `SHA512SUMS` unchanged.

The workflow uses standard public runners and uploads directly to GitHub Releases. Keep inherited workflows in `.github/upstream-workflows/` when merging a tagged upstream release. Check that only `fork-release.yml` is in `.github/workflows/` before pushing. Keep the upstream version in `package.json`. Desktop tags use `vYYYY.M.revision` in UTC.

Fork builds check the latest stable release at [evanq123/orca](https://github.com/evanq123/orca/releases) and default to notifying before downloading. Turn off checks for local experiments you want to keep. AppImage updates use the Linux updater. Windows x64 installers are unsigned. Intel disk images use ad-hoc signing. Apple silicon builds use a persistent self-signed identity. Neither is Apple notarized. For Apple silicon, download the two supplemental files from the release page and run `shasum -a 512 -c orca-macos-arm64.dmg.sha512` before opening the image. Complete macOS and Windows installations manually. Leave OS security warnings enabled. Only enable native updates after trusted signing and platform testing.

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

### Separate Qwen and DeepSeek Chat from terminal commands

In **Settings → Agents**, select the execution host and expand each agent. Leave **Command** at its terminal default. Set **Chat executable** to a dedicated program name on that host's PATH or its full unquoted path, including spaces if needed. Use a stable installation directory outside versioned releases. For example, install the harness binaries under distinct names:

```sh
# Run from the directory containing the downloaded harness executables.
mkdir -p "$HOME/.local/bin"
install -m 755 ./qwencode "$HOME/.local/bin/harness-qwen"
install -m 755 ./dsh "$HOME/.local/bin/harness-dsh"
```

| Agent            | Terminal default | Chat executable             | Chat invocation      |
| ---------------- | ---------------- | --------------------------- | -------------------- |
| Qwen Code        | `qwen`           | `~/.local/bin/harness-qwen` | `harness-qwen --acp` |
| DeepSeek Harness | `dsh-tui .`      | `~/.local/bin/harness-dsh`  | `harness-dsh acp`    |

Do not include arguments in the new field. Orca adds the ACP arguments, including any DeepSeek `--patch` options. Older clients used `dsh --profile acp`. The fork sends `dsh acp` and requires no legacy dispatch script. A missing configured executable fails the chat launch. Reset restores Qwen's existing Command fallback and DeepSeek's independent `dsh acp` default. Older hosts without this setting must be upgraded to display the field.

For the harness picker, start the Orca host with `ORCA_EXTERNAL_CATALOG_AGENTS=qwen-code,dsh` (merge with any other selected agents). Optionally set `ORCA_MODEL_CATALOG_FILE` to watch an existing catalog. If using portable mode, make `LLM_HARNESS_HOME` available to the harnesses in both discovery and Chat. Finder does not read terminal shell startup files. Supply these variables in the launcher's environment or use dedicated executable scripts that set the home and forward every argument unchanged.

**macOS smoke check** — With system and harness CLIs installed, record `command -v qwen dsh dsh-tui` in a terminal. Run each dedicated executable with `--version` and `--orca-models-json`. Refresh Agents, open a new Chat for each, compare the picker to the JSON, then send a short prompt. Check that ordinary shell lookups and Orca's CLI launches still use the original commands. Temporarily enter a nonexistent Chat path and confirm a new Chat fails instead of starting the system agent. Restore the dedicated path. Use a disposable profile for this exercise.
