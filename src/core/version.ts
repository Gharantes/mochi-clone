export interface Release {
  tag_name: string
  prerelease: boolean
  assets: { name: string }[]
}

export const isVersion = (version: string) => /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(version)

export function compareVersions(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** The highest released version that includes this file. */
export const newestWith = (releases: Release[], file: string) =>
  releases
    .filter((r) => !r.prerelease && r.assets.some((a) => a.name === file))
    .map((r) => r.tag_name.replace(/^v/, ''))
    .filter(isVersion)
    .sort(compareVersions)
    .at(-1)
