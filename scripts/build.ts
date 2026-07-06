import { cp, mkdir, rm } from 'node:fs/promises'
import { basename } from 'node:path'

const outdir = 'dist'
const staticFiles = [
  'manifest.json',
  'popup.html',
  'sidepanel.html',
  'styles.css',
  'okpick-48.png',
  'okpick-128.png',
  'okpick.svg'
]
const entrypoints = ['src/background.ts', 'src/content.ts', 'src/popup.ts', 'src/sidepanel.ts']
const rootOutputFiles = entrypoints.flatMap((entrypoint) => {
  const filename = basename(entrypoint).replace(/\.ts$/, '.js')
  return [filename, `${filename}.map`]
})

await rm(outdir, { force: true, recursive: true })
await mkdir(outdir, { recursive: true })
await Promise.all(rootOutputFiles.map((file) => rm(file, { force: true })))

await Promise.all(staticFiles.map((file) => cp(file, `${outdir}/${basename(file)}`)))

await buildExtension(outdir)
await buildExtension('.')

console.log(`Built ${outdir}/ and root extension scripts`)

async function buildExtension(buildOutdir: string): Promise<void> {
  const result = await Bun.build({
    entrypoints,
    outdir: buildOutdir,
    target: 'browser',
    format: 'esm',
    sourcemap: 'external'
  })

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log)
    }
    process.exit(1)
  }
}
