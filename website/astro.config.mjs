import starlight from '@astrojs/starlight'
import { defineConfig } from 'astro/config'
import mermaid from 'astro-mermaid'
import starlightTypeDoc, {
  createStarlightTypeDocPlugin,
  typeDocSidebarGroup,
} from 'starlight-typedoc'

// The main entry keeps its pages under /api/; the other entries get their own instance so
// that adding them leaves every existing /api/ URL as it was.
const [entriesTypeDoc, entriesTypeDocSidebarGroup] = createStarlightTypeDocPlugin()

export default defineConfig({
  site: 'https://ash-r1.github.io',
  base: '/type-git',
  integrations: [
    mermaid(), // Must come before starlight
    starlight({
      title: 'type-git',
      description:
        'Type-safe Git wrapper library with LFS support for Node.js/Deno/Bun',

      social: {
        github: 'https://github.com/ash-r1/type-git',
      },

      defaultLocale: 'root',
      locales: {
        root: {
          label: 'English',
          lang: 'en',
        },
        ja: {
          label: '日本語',
          lang: 'ja',
        },
      },

      sidebar: [
        {
          label: 'Getting Started',
          translations: { ja: 'はじめに' },
          items: [
            {
              label: 'Introduction',
              link: '/',
              translations: { ja: 'イントロダクション' },
            },
            {
              label: 'Quick Start',
              link: '/getting-started/',
              translations: { ja: 'クイックスタート' },
            },
            {
              label: 'Core Concepts',
              link: '/core-concepts/',
              translations: { ja: 'コアコンセプト' },
            },
          ],
        },
        {
          label: 'Guides',
          translations: { ja: 'ガイド' },
          autogenerate: { directory: 'guides' },
        },
        typeDocSidebarGroup,
        entriesTypeDocSidebarGroup,
      ],

      editLink: {
        baseUrl: 'https://github.com/ash-r1/type-git/edit/main/website/',
      },

      plugins: [
        starlightTypeDoc({
          entryPoints: ['../src/index.ts'],
          tsconfig: '../tsconfig.json',
          output: 'api',
          sidebar: {
            label: 'API Reference',
            collapsed: false,
          },
          typeDoc: {
            excludePrivate: true,
            excludeProtected: true,
            excludeInternal: true,
            skipErrorChecking: true,
            readme: 'none',
          },
        }),
        entriesTypeDoc({
          entryPoints: [
            '../src/lfs/index.ts',
            '../src/plumbing/index.ts',
            '../src/legacy/index.ts',
            '../src/strict/index.ts',
            '../src/adapters/node/index.ts',
            '../src/adapters/bun/index.ts',
            '../src/adapters/deno/index.ts',
          ],
          tsconfig: '../tsconfig.json',
          output: 'api-entries',
          sidebar: {
            label: 'API Reference: other entries',
            collapsed: true,
          },
          typeDoc: {
            excludePrivate: true,
            excludeProtected: true,
            excludeInternal: true,
            skipErrorChecking: true,
            readme: 'none',
          },
        }),
      ],

      customCss: ['./src/styles/custom.css'],
    }),
  ],
})
