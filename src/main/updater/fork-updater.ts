import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { app } from 'electron'
import { rememberManagedUpdate, matchesLinuxAsset } from './releases/fork-linux'
import { z } from 'zod'
import { parse } from 'yaml'
import {
  FORK_RELEASES,
  FORK_REPO,
  FORK_VERSION,
  forkAssetName
} from '../../shared/updater/fork-release'
import type { ReleaseBuild, ReleaseChannel } from '../../shared/updater/release-channel'
import type { UpdateCheckOptions } from '../../shared/updater/update-status-types'
import { PROTOCOL_VERSION } from '../daemon/protocol/daemon-protocol-version'
import { getMainHttpClient } from '../network/http-client'
import { UpdaterSetup } from './lifecycle/updater-setup'
import type { ReleaseBuildListOptions } from './releases/updater-release-build-cache'
import { AUTO_UPDATE_CHECK_INTERVAL_MS, ReleaseFeedPreflightError } from './lifecycle/updater-state'
import { compareVersions } from './releases/updater-fallback'
import { releaseSelectionPolicy } from './releases/updater-release-policy'
import { toDelayedUpdate } from './releases/updater-release-delay'
import { parseForkManifest, type ForkManifest } from './releases/fork-manifest'
import { downloadForkInstaller } from './releases/fork-download'

const releaseSchema = lazyZodSchema(() =>
  z.object({
    tag_name: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    published_at: z.string().nullable(),
    name: z.string().nullable(),
    assets: z.array(z.object({ name: z.string() }))
  })
)
const api = `https://api.github.com/repos/${FORK_REPO}/releases`
const native = process.platform === 'linux'

async function load(url: string): Promise<Response> {
  const response = await getMainHttpClient().fetch(url, { signal: AbortSignal.timeout(12_000) })
  if (!response.ok) {
    throw new ReleaseFeedPreflightError(
      'manifest-unavailable',
      'default',
      'Cannot read fork release'
    )
  }
  return response
}

function buildForHost(release: z.infer<typeof releaseSchema>): ReleaseBuild | null {
  const { tag_name: tag, published_at: publishedAt, name } = release
  const version = tag.slice(1)
  const asset = forkAssetName(process.platform, process.arch)
  if (
    !asset ||
    !tag.startsWith('v') ||
    !FORK_VERSION.test(version) ||
    release.draft ||
    release.prerelease ||
    !publishedAt ||
    !Number.isFinite(Date.parse(publishedAt))
  ) {
    return null
  }
  const required = [asset, 'fork-release.json', ...(native ? ['latest-linux.yml'] : [])]
  if (!required.every((file) => release.assets.some((item) => item.name === file))) {
    return null
  }
  return {
    tag,
    version,
    channel: 'stable',
    publishedAt,
    name,
    releaseUrl: `${FORK_RELEASES}/tag/${tag}`,
    installerUrl: `${FORK_RELEASES}/download/${tag}/${asset}`
  }
}

export class ForkUpdater extends UpdaterSetup {
  private offer: ForkManifest | null = null
  private checkedVersion: string | null = null

  protected override async checkForUpdateNudge(): Promise<void> {
    // Upstream campaigns target the official builds only.
  }
  protected override scheduleUpdateNudgeCheck(): void {
    // Only the normal daily timer is used.
  }
  override getRemoteServerUpdateSupport(): ReturnType<
    UpdaterSetup['getRemoteServerUpdateSupport']
  > {
    return {
      installMode: this.updateInstallMode,
      automatic: false,
      reason: 'manual-service-update-required'
    }
  }

  override checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
    if (
      options?.targetTag ||
      options?.localBuild ||
      (options?.channel && options.channel !== 'stable')
    ) {
      this.sendStatus({
        state: 'error',
        userInitiated: true,
        message: 'Only the latest stable fork release is supported.'
      })
      return
    }
    super.checkForUpdatesFromMenu({ ignoreUpdateDelay: options?.ignoreUpdateDelay })
  }

  override async listAvailableReleaseBuilds(
    channel: ReleaseChannel,
    _options?: ReleaseBuildListOptions
  ): Promise<ReleaseBuild[]> {
    if (channel !== 'stable') {
      return []
    }
    const releases = releaseSchema.array().parse(await (await load(api)).json())
    return releases.map(buildForHost).filter((b): b is ReleaseBuild => b !== null)
  }

  protected override async pinDefaultReleaseFeed(): Promise<'ready' | 'not-available'> {
    const attempt = this.checkAttempts.activeId
    const team = this.getTeamUpdatePolicy?.()
    const current = app.getVersion()
    const { delayDays, minimumVersion } = releaseSelectionPolicy({
      version: current,
      team,
      variant: 'default',
      includePrerelease: false,
      memberChannel: null,
      ignoreDelay: this.ignoreUpdateDelayOnce,
      getUpdateDelayDays: this.getUpdateDelayDays
    })
    this.ignoreUpdateDelayOnce = false
    this.delayedUpdate = null
    const build = buildForHost(releaseSchema.parse(await (await load(`${api}/latest`)).json()))
    if (
      !build ||
      !build.publishedAt ||
      compareVersions(build.version, current) <= 0 ||
      (minimumVersion && compareVersions(build.version, minimumVersion) < 0) ||
      attempt === null ||
      !this.checkAttempts.isActive(attempt)
    ) {
      return 'not-available'
    }
    const { version, tag } = build
    const delay = toDelayedUpdate(
      { tag, version, releasedAt: Date.parse(build.publishedAt) },
      delayDays
    )
    if (delay && delayDays > 0 && Date.parse(delay.availableAt) > Date.now()) {
      this.delayedUpdate = delay
      return 'not-available'
    }
    const feed = `${FORK_RELEASES}/download/${tag}`
    const manifest = parseForkManifest(
      await (await load(`${feed}/fork-release.json`)).json(),
      tag,
      process.platform,
      process.arch
    )
    if (manifest.daemonProtocolVersion < PROTOCOL_VERSION) {
      return 'not-available'
    }
    if (native) {
      if (!process.env.APPIMAGE) {
        return 'not-available'
      }
      const doc = parse(await (await load(`${feed}/latest-linux.yml`)).text(), { maxAliasCount: 0 })
      if (!matchesLinuxAsset(doc, manifest)) {
        throw new Error('Linux update metadata does not match the fork release.')
      }
    }
    if (!this.checkAttempts.isActive(attempt)) {
      return 'not-available'
    }
    this.offer = manifest
    this.pinTeamApprovedReleaseFeed(feed, team, [tag])
    return 'ready'
  }

  protected override async launchUpdateCheck(attempt: number): Promise<unknown> {
    if (native) {
      const updater = this.getAutoUpdater()
      this.checkedVersion = null
      const validate = (info: unknown): void => {
        if (this.offer && matchesLinuxAsset(info, this.offer)) {
          this.checkedVersion = this.offer.version
        }
      }
      updater.on('update-available', validate)
      try {
        return await super.launchUpdateCheck(attempt)
      } finally {
        updater.removeListener('update-available', validate)
      }
    }
    if (!this.offer || !this.checkAttempts.isActive(attempt)) {
      return undefined
    }
    const { version, upstream } = this.offer
    this.clearBackgroundCheckLaunchPending()
    this.userInitiatedCheck = false
    this.backgroundCheckPromotedToUserInitiated = false
    this.recordCompletedUpdateCheck()
    this.scheduleAutomaticUpdateCheck(AUTO_UPDATE_CHECK_INTERVAL_MS)
    if (this.holdUpdateForTeamPolicy(version)) {
      return undefined
    }
    this.availableVersion = version
    const releaseUrl = `${FORK_RELEASES}/tag/v${version}`
    this.availableReleaseUrl = releaseUrl
    this.sendStatus({
      state: 'available',
      version,
      releaseUrl,
      changelog: {
        releasesBehind: null,
        release: {
          title: `Orca fork ${version}`,
          description: `Based on Orca ${upstream}. ${process.platform === 'win32' ? 'Unsigned Windows installer' : 'Unnotarized macOS disk image'}. Manual installation required.`,
          releaseNotesUrl: releaseUrl
        }
      }
    })
    return undefined
  }

  override downloadUpdate(automatic = false): void {
    if (native) {
      if (this.downloadInFlight || !this.offer) {
        return
      }
      const offer = this.offer
      this.downloadInFlight = true
      void rememberManagedUpdate(offer).then((recorded) => {
        this.downloadInFlight = false
        if (this.offer !== offer || this.checkedVersion !== offer.version || !recorded) {
          this.sendStatus({
            state: 'error',
            userInitiated: !automatic,
            message: 'Cannot verify the fork update or save its receipt.'
          })
          return
        }
        super.downloadUpdate(automatic)
      })
      return
    }
    const offer = this.offer
    if (
      automatic ||
      this.downloadInFlight ||
      !offer ||
      this.currentStatus.state !== 'available' ||
      this.currentStatus.version !== offer.version ||
      this.holdUpdateForTeamPolicy(offer.version)
    ) {
      return
    }
    const status = this.currentStatus
    const { version } = offer
    this.downloadInFlight = true
    const progress = (percent: number): void =>
      this.sendStatus({ state: 'downloading', version, percent })
    progress(0)
    void downloadForkInstaller(offer, progress, () => this.allowsCurrentTeamUpdate(version))
      .then(() => this.sendStatus(status))
      .catch(() =>
        this.sendStatus({
          state: 'error',
          version,
          userInitiated: true,
          message:
            'Could not download, verify or open the fork installer. Check for updates to retry.',
          retryable: true
        })
      )
      .finally(() => {
        this.downloadInFlight = false
      })
  }
}
