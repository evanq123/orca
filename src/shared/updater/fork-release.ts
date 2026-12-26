export const FORK_REPO = 'evanq123/orca'
export const FORK_RELEASES = `https://github.com/${FORK_REPO}/releases`
export const FORK_VERSION = /^20\d\d\.(?:[1-9]|1[0-2])\.[1-9]\d{0,3}$/

export function forkAssetName(platform: string, arch: string): string | null {
  if (platform === 'linux' && arch === 'x64') {
    return 'orca-linux.AppImage'
  }
  if (platform === 'win32' && arch === 'x64') {
    return 'orca-windows-unsigned-x64.exe'
  }
  if (platform === 'darwin' && (arch === 'x64' || arch === 'arm64')) {
    return `orca-macos-${arch}.dmg`
  }
  return null
}
