import type { Verdict } from './report.ts'

// What `compare.test.ts` holds each figure to. Change one only after reading why it changed.
export const claims: Record<string, Verdict> = {
  'install.installMB': 'synreact',
  'install.installSharpMB': 'tie',
  'install.packages': 'synreact',

  'build.smallSeconds': 'synreact',
  'build.smallPeakMB': 'synreact',
  'build.largeSeconds': 'synreact',
  'build.largePeakMB': 'synreact',
  'build.renderedSeconds': 'synreact',
  'build.renderedPeakMB': 'synreact',

  'output.outputMB': 'synreact',
  'output.outputOwnMB': 'synreact',

  'server.readyMs': 'synreact',
  'server.idleMB': 'synreact',
  'server.peakMB': 'synreact',
  'server.afterMB': 'synreact',
  'server.staticPerSecond': 'synreact',
  'server.dynamicPerSecond': 'synreact',

  'browser.homeJsKB': 'synreact',
  'browser.homeJsUnpackedKB': 'synreact',
  'browser.homeTotalKB': 'synreact',
  'browser.homeRequests': 'synreact',
  'browser.homeHeapMB': 'synreact',
  'browser.listJsKB': 'synreact',
  'browser.listJsUnpackedKB': 'synreact',
  'browser.listTotalKB': 'synreact',
  'browser.listRequests': 'synreact',
  'browser.listHeapMB': 'synreact',
  'browser.productJsKB': 'synreact',
  'browser.productJsUnpackedKB': 'synreact',
  'browser.productTotalKB': 'synreact',
  'browser.productRequests': 'synreact',
  'browser.productHeapMB': 'synreact',
  'browser.movedHeapMB': 'synreact',

  'dev.readyMs': 'synreact',
  'dev.firstPageMs': 'synreact',
  'dev.idleMB': 'synreact',
  'dev.firstPageMB': 'synreact',
  'dev.visitedMB': 'synreact',
  'dev.afterEditsMB': 'synreact',
  'dev.peakMB': 'synreact',
  'dev.editMs': 'synreact',
}
