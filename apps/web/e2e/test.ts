import { join } from 'node:path'

import { type BrowserContext, type Page, test as base, type TestInfo } from '@playwright/test'

// WebKit on Linux won't start with a profile path beyond ASCII, which a test's own folder, named from its title, can be
const profilePathOf = (testInfo: TestInfo, name: string) =>
  join(testInfo.project.outputDir, 'profiles', `${testInfo.testId}-${String(testInfo.retry)}`, name)

type Fixtures = {
  // A page for a second person, in a browser profile of their own
  openOtherPerson: () => Promise<Page>
}

/**
 * Playwright's test, with WebKit in a profile kept on disk. Its throwaway profiles act like Safari's private windows,
 * which keep no files, so the app couldn't keep its database in one (see privateWindow.spec.ts).
 */
export const test = base.extend<Fixtures>({
  context: async (
    { browserName, context, playwright, baseURL, colorScheme, viewport, userAgent, deviceScaleFactor, locale },
    use,
    testInfo,
  ) => {
    if (browserName !== 'webkit') {
      await use(context)
      return
    }
    const kept = await playwright.webkit.launchPersistentContext(profilePathOf(testInfo, 'profile'), {
      baseURL,
      colorScheme,
      viewport,
      userAgent,
      deviceScaleFactor,
      locale,
    })
    await use(kept)
    await kept.close()
  },

  openOtherPerson: async ({ browser, browserName, playwright, baseURL }, use, testInfo) => {
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context =
        browserName === 'webkit'
          ? await playwright.webkit.launchPersistentContext(profilePathOf(testInfo, `profile-${contexts.length + 1}`), {
              baseURL,
            })
          : await browser.newContext({ baseURL })
      contexts.push(context)
      return context.newPage()
    })
    for (const context of contexts) await context.close()
  },
})

export { expect } from '@playwright/test'
