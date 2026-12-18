import { compile, VERSION } from 'svelte/compiler'
import { exports as resolveExports } from 'resolve.exports'
import commonjs from './commonjs.js'
export { collectionContext, collectionQuery, remapCollections, collectionSlug } from '../collections.js'
export { get_content_with_static } from '../field-content.js'
export { prepareCollectionPreview, buildPage, buildSite } from './site-build.js'

/** @param {(raw: string) => Promise<string>} compileStyle */
export function cacheStyles(compileStyle) {
  const styles = new Map()
  return (raw = '') => {
    if (!styles.has(raw)) {
      styles.set(raw, compileStyle(raw).catch((error) => {
        styles.delete(raw)
        throw error
      }))
    }
    return styles.get(raw)
  }
}

export const npmOrigin = 'https://cdn.jsdelivr.net'
const npmRoot = npmOrigin + '/npm/'
const sveltePackage = npmRoot + `svelte@${VERSION}/`
const moduleId = (index) => `primo:Block${index}.svelte`

export function componentProps(component) {
  if (!Array.isArray(component)) return component.data || {}
  return Object.fromEntries(component.map(({ data }, index) => [`block${index}`, data || {}]))
}

function componentSource({ html = '', css = '', js = '', data = {} }) {
  const props = Object.keys(data).filter((key) => /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(key))
  const window = /<svelte:window\b[^>]*\/>/.exec(html)?.[0]
  if (window) html = html.replace(window, '') + window
  return `<script>${props.map((name) => `export let ${name};`).join('\n')}\n${js}</script>
    ${css ? `<style>${css}</style>` : ''}${html}`
}

async function fetchModule(address) {
  const response = await fetch(address)
  if (!response.ok) throw Object.assign(new Error(`Could not load ${address} (${response.status})`), { status: response.status })
  return response.text()
}

export async function compileBlocks({ component, buildStatic = true, hydrated = false, format = 'esm' }, {
  rollup,
  loadModule = fetchModule,
  allowRemoteUrls = true,
  plugins = []
}) {
  const sources = new Map()
  const scopes = new Map()
  const parts = Array.isArray(component) ? component : [component]
  parts.forEach((part, index) => {
    const id = moduleId(index)
    sources.set(id, componentSource(part))
    scopes.set(id, part.scope)
  })

  const root = Array.isArray(component) ? 'primo:Page.svelte' : moduleId(0)
  if (Array.isArray(component)) {
    const imports = parts.map((_, i) => `import Block${i} from '${moduleId(i)}'; export let block${i};`)
    const children = parts.map((_, i) => `<Block${i} {...block${i}} />`)
    sources.set(root, `<script>${imports.join('\n')}</script>${children.join('\n')}`)
  }

  async function bundle(generate) {
    const entry = 'primo:entry.js'
    const styles = new Map()
    const modules = new Map()
    const server = generate === 'server'
    const entrySource = server
      ? `import Component from '${root}'; import { render } from 'svelte/server';
         export const renderBlock = (props) => render(Component, { props });`
      : `import Component from '${root}'; import { createClassComponent } from 'svelte/legacy';
         export default class {
           constructor(options) { return createClassComponent({ ...options, component: Component }); }
         }`

    function load(address) {
      if (!modules.has(address)) modules.set(address, loadModule(address))
      return modules.get(address)
    }

    async function resolveRelative(address) {
      if (address.pathname.split('/').at(-1).includes('.')) return address.href
      const path = address.pathname
      for (const suffix of ['', '.mjs', '.js', '/index.js']) {
        address.pathname = path + suffix
        try {
          await load(address.href)
          return address.href
        } catch (error) {
          if (error.status !== 404 && error.code !== 'ENOENT') throw error
        }
      }
      address.pathname = path
      return address.href
    }

    const build = await rollup({
      input: entry,
      onwarn(warning, report) {
        if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message)
        if (warning.code !== 'CIRCULAR_DEPENDENCY') report(warning)
      },
      plugins: [...plugins, commonjs, {
        name: 'primo-blocks',
        async resolveId(id, importer) {
          if (id === entry || sources.has(id)) return id
          if (id === 'esm-env') return 'primo:environment.js'
          // svelte-scrollto 0.2 imports three helpers removed from Svelte's legacy internal entry point.
          if (id === 'svelte/internal' && /^https:\/\/cdn\.jsdelivr\.net\/npm\/svelte-scrollto(?:@0\.2\.0)?\/src\/index\.js$/.test(importer || '')) {
            return 'primo:scrollto-runtime.js'
          }
          if (importer?.startsWith(sveltePackage)) {
            if (id === '#client/constants') return sveltePackage + 'src/internal/client/constants.js'
            if (id === 'node:async_hooks') return allowRemoteUrls
              ? 'primo:async-context.js'
              : { id, external: true }
          }
          if (id.startsWith('.') && /^https?:/.test(importer || '')) {
            const address = new URL(id, importer)
            if (allowRemoteUrls || address.origin === npmOrigin) return resolveRelative(address)
            throw new Error('Package imports must use the configured npm registry')
          }
          if (/^https?:/.test(id)) {
            if (allowRemoteUrls || new URL(id).origin === npmOrigin) return id
            throw new Error('Package imports must use the configured npm registry')
          }
          const match = /^((?:@[a-z\d_.-]+\/)?[a-z\d_.-]+)(?:@([a-z\d_.-]+))?(?:\/([\w./-]+))?$/i.exec(id)
          if (!match || match[3]?.split('/').includes('..')) throw new Error(`Unsupported import "${id}"`)
          const [, name, version, path] = match
          // Primo v2 exports commonly used this file from Iconify's Svelte 2 package.
          if (name === '@iconify/svelte' && !version && path === 'dist/Icon.svelte') {
            return npmRoot + '@iconify/svelte@2.2.1/dist/Icon.svelte'
          }
          const address = npmRoot + (name === 'svelte' ? `svelte@${VERSION}` : name + (version ? '@' + version : ''))
          const pkg = JSON.parse(await load(address + '/package.json'))
          const subpath = path ? './' + path : '.'
          const resolved = !path && typeof pkg.svelte === 'string' ? pkg.svelte : pkg.exports
            ? resolveExports(pkg, subpath, { browser: !server, conditions: ['svelte', 'production'] })?.[0]
            : path || pkg.svelte || pkg.module || pkg.main || 'index.js'
          if (!resolved) throw new Error(`Could not resolve import "${id}"`)
          return new URL(resolved, address + '/').href
        },
        async load(id) {
          if (id === entry) return entrySource
          if (id === 'primo:environment.js') {
            return `export const BROWSER = ${!server}; export const DEV = false; export const NODE = false;`
          }
          if (id === 'primo:scrollto-runtime.js') {
            return `export { noop } from '${sveltePackage}src/internal/shared/utils.js';
              export { loop } from '${sveltePackage}src/internal/client/loop.js';
              import { raf } from '${sveltePackage}src/internal/client/timing.js';
              export const now = raf.now;`
          }
          if (id === 'primo:async-context.js') return `export class AsyncLocalStorage {
            async run(value, fn) { this.value = value; try { return await fn(); } finally { this.value = undefined; } }
            getStore() { return this.value; }
          }`
          if (sources.has(id)) return sources.get(id)
          if (id.endsWith('.json')) return 'export default ' + JSON.stringify(JSON.parse(await load(id)))
          if (/\.(?:glsl|vert|frag)$/.test(id)) return 'export default ' + JSON.stringify(await load(id))
          return load(id)
        },
        transform(source, id) {
          if (!id.endsWith('.svelte')) return
          const filename = id.replace('primo:', '')
          const options = { filename, generate, css: 'external' }
          if (scopes.has(id)) {
            const scope = scopes.get(id) ?? filename
            options.cssHash = ({ css, hash }) => 'svelte-' + hash(JSON.stringify([scope, css]))
          }
          const result = compile(source, options)
          if (result.css?.code) styles.set(id, result.css.code)
          return result.js.code
        }
      }]
    })
    try {
      const { output } = await build.generate({ format, inlineDynamicImports: true })
      const css = [...styles.values()].join('\n')
      const code = output[0].code
      return {
        code: server || !css ? code : `${code}\nif (typeof document !== 'undefined') {
          const css = ${JSON.stringify(css)};
          if (![...document.querySelectorAll('style')].some((style) => style.textContent.includes(css))) {
            const style = document.createElement('style'); style.textContent = css; document.head.append(style);
          }
        }`,
        css
      }
    } finally {
      await build.close()
    }
  }

  const server = buildStatic ? await bundle('server') : null
  const client = (!buildStatic || hydrated) ? await bundle('client') : null
  return { ssr: server?.code, css: server?.css || '', dom: client?.code }
}
