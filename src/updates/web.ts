import { parseRelease } from './feed'
import type { ReleaseInfo, UpdateProvider } from './types'

/**
 * The hosted editor's delivery mechanism. A new deployment is "installed" by
 * reloading the page, which loads the new build. There is nothing to download
 * or verify separately: release.json and the code come from the same origin,
 * so a signature on the feed would add no protection the origin doesn't
 * already have. Signed artifacts matter for the desktop app, which installs code.
 */
export function webProvider(beforeReload: () => Promise<void>, feedUrl = `${import.meta.env.BASE_URL}release.json`): UpdateProvider {
  return {
    kind: 'web',
    async fetchRelease(signal): Promise<ReleaseInfo | null> {
      const res = await fetch(feedUrl, { cache: 'no-store', signal, credentials: 'omit' })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`The update feed answered ${res.status}.`)
      const type = res.headers.get('content-type') ?? ''
      if (!type.includes('json')) throw new Error('The update feed did not return JSON.')
      return parseRelease(await res.json())
    },
    async install() {
      await beforeReload()
      location.reload()
    },
  }
}
