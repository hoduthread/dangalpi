import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { guideEntries, guides } from './guides'

// Keep the offline cache tied to this Pages subdirectory and these exact build bytes.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: [
        'index.html',
        'about.html',
        ...guideEntries,
        'privacy.html',
        'tools/gauge/index.html',
        'tools/shaping/index.html',
        'tools/units/index.html',
        'tools/profile/index.html',
      ],
    },
  },
  plugins: [
    guides(),
    react(),
    {
      name: 'local-assets',
      apply: 'build',
      closeBundle() {
        const out = 'dist'
        for (const part of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE'])
          cpSync('node_modules/pdfjs-dist/' + part, join(out, 'pdf', part), { recursive: true })
        copyFileSync('node_modules/pretendard/dist/LICENSE.txt', join(out, 'pretendard-license.txt'))
        const packages = [
          'lucide-react',
          'fflate',
          'react',
          'react-dom',
          'idb',
          'scheduler',
          '@pdf-lib/upng',
          'pako',
          'pdf-lib',
          '@pdf-lib/standard-fonts',
          'tslib',
        ]
        writeFileSync(
          join(out, 'third-party.txt'),
          packages
            .map(
              (n) =>
                n +
                '\n' +
                readFileSync(
                  'node_modules/' +
                    n +
                    '/LICENSE' +
                    (n === 'tslib'
                      ? '.txt'
                      : n === 'pdf-lib' || n === '@pdf-lib/standard-fonts'
                        ? '.md'
                        : ''),
                  'utf8',
                ),
            )
            .join('\n\n'),
        )
        const paths = readdirSync(out, { recursive: true, withFileTypes: true })
          // The full optional fonts have their own persistent, on-demand cache.
          .filter((f) => f.isFile() && f.name !== 'sw.js')
          .map((f) =>
            join(f.parentPath, f.name)
              .slice(out.length + 1)
              .replaceAll('\\', '/'),
          )
          .filter(
            (path) => !/^assets\/.*\.woff2?$/.test(path) || path.startsWith('assets/PretendardVariable-'),
          )
          .sort()
        const hash = createHash('sha256')
        paths.forEach((file) => hash.update(file).update(readFileSync(join(out, file))))
        const template = readFileSync('offline.js', 'utf8')
        const sw = template
          .replace('__BUILD__', hash.update(template).digest('hex').slice(0, 16))
          .replace('__ASSETS__', JSON.stringify(paths))
        writeFileSync(join(out, 'sw.js'), sw)
      },
    },
  ],
})
