// Fails if the local-development identity has reached the build, or if write-only Markdown
// serializers or deferred core screens/dialogs leak back into the initial client entry bundle.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SERIALIZER_MARKERS = [
  ['mdast-util-to-markdown', 'Cannot handle unknown node'],
  ['mdast-util-to-markdown (bulletOther)', 'bulletOther'],
  ['mdast-util-gfm-table / markdown-table', 'tablePipeAlign'],
]

const DEFERRED_ENTRY_MARKERS = [
  ['HistoryScreen', 'trash_list'],
  ['SettingsScreen', 'A new day starts at'],
  ['ExportData', 'Download my data'],
  ['ThemeDialog', 'themes_list'],
  ['AddWidgetDialog / WidgetGallery', 'Search widgets'],
  ['DeleteDialog', 'This is your only dashboard'],
  ['Palette', 'Search, or type something to add'],
  ['ImagesScreen', 'Upload a picture'],
  ['CalendarScreen', 'Add an event on this day'],
]

export function checkBundle(distDir = 'dist') {
  const files = readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
  const containing = (text) => files.filter((file) => readFileSync(file, 'utf8').includes(text))

  // Prove the Worker bundle was really scanned before trusting a clean result.
  if (containing('Cf-Access-Jwt-Assertion').length === 0) {
    throw new Error('No Worker with an Access check was found in dist. Run `npm run build` first.')
  }
  const leaked = [...containing('pobdeck-local-dev'), ...containing('worker/dev.ts')]
  if (leaked.length > 0) {
    throw new Error(`The local-development identity is in the build:\n${leaked.join('\n')}`)
  }

  // Check the initial client chunks referenced by dist/client/index.html.
  const indexHtml = readFileSync(join(distDir, 'client', 'index.html'), 'utf8')
  const initialAssets = [...indexHtml.matchAll(/["']\/assets\/([^"']+\.js)["']/g)].map(([, name]) =>
    join(distDir, 'client', 'assets', name),
  )
  const entryFile = initialAssets.find((file) => /\/assets\/index-[^/]+\.js$/.test(file))
  if (!entryFile) {
    throw new Error('No client index entry chunk was found in dist/client/index.html.')
  }
  const initialTexts = initialAssets.map((file) => ({ file, text: readFileSync(file, 'utf8') }))
  if (!initialTexts.some(({ text }) => text.includes('deck_overview'))) {
    throw new Error('The client entry chunk did not contain expected app code.')
  }

  const failures = []
  for (const { file, text } of initialTexts) {
    for (const [label, marker] of [...SERIALIZER_MARKERS, ...DEFERRED_ENTRY_MARKERS]) {
      if (text.includes(marker)) failures.push(`${file} contains ${label} (${marker})`)
    }
  }

  // Read-only Markdown chunks must never pull in write-only serializers either.
  for (const file of files.filter((path) => /\/assets\/markdown-tree-[^/]+\.js$/.test(path))) {
    const text = readFileSync(file, 'utf8')
    for (const [label, marker] of SERIALIZER_MARKERS) {
      if (text.includes(marker)) failures.push(`${file} contains ${label} (${marker})`)
    }
  }

  if (failures.length > 0) {
    throw new Error(`Bundle isolation check failed:\n${failures.join('\n')}`)
  }

  return files.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const count = checkBundle()
    console.log(
      `Checked ${count} built files: no local-development identity, no serializers or deferred screens in initial bundle.`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
