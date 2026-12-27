import path from 'path'
import { compile, preprocess } from '@katabatic/compiler'
import { preprocessTypescript } from './processors/typescript.js'

/**
 * @import {Plugin} from 'vite'
 * @import { PreprocessorGroup } from '@katabatic/compiler'
 */

/**
 * Context metadata passed to a file extension converter during transformation.
 *
 * @typedef {Object} ExtensionContext
 * @property {string} customElementClassName - PascalCase class name derived from the file name (e.g. `'BlogPost'` for `'blog-post.md'`).
 */

/**
 * Function that converts a non-`.ktb` source file (such as Markdown) into a valid `.ktb` component string
 * (`<script type="module">` + `<template>`).
 *
 * @typedef {(source: string, context: ExtensionContext) => string} ExtensionConverter
 */

/**
 * Configuration options for the Katabatic Vite plugin.
 *
 * @typedef {Object} KatabaticPluginOptions
 * @property {Record<string, ExtensionConverter>} [extensions] - Map of file extensions (including leading dot, e.g. `'.md'`) to converter functions.
 * @property {PreprocessorGroup | PreprocessorGroup[]} [preprocess] - Preprocessor group(s) to run before compilation. Defaults to `preprocessTypescript()`.
 */

/**
 * Vite plugin that compiles `.ktb` single-file Web Components—and any custom file extensions
 * configured via `options.extensions`—with Hot Module Replacement (HMR) support.
 *
 * @param {KatabaticPluginOptions} [options={}] - Plugin configuration options.
 * @returns {Plugin} The configured Vite plugin instance.
 * @example
 * import { defineConfig } from 'vite'
 * import { katabatic } from 'vite-plugin-katabatic'
 * import { markdownExtension } from '@katabatic/preprocessors'
 *
 * export default defineConfig({
 *   plugins: [
 *     katabatic({
 *       extensions: {
 *         '.md': markdownExtension()
 *       }
 *     })
 *   ]
 * })
 */
export function katabatic(options = {}) {
    const extensions = options.extensions ?? {}
    let preprocessors = options.preprocess ?? []
    preprocessors = Array.isArray(preprocessors) ? preprocessors : [preprocessors]
    preprocessors.unshift(preprocessTypescript())

    return {
        name: 'vite-plugin-katabatic',
        async transform(src, id) {
            const filename = id.split('?')[0]
            let ext = path.extname(filename)
            const name = path.basename(filename, ext)

            if (extensions[ext]) {
                const convert = extensions[ext]
                src = convert(src, { customElementClassName: pascalCase(name) })
                ext = '.ktb'
            }

            if (ext === '.ktb') {
                const moduleHash = hash(filename)

                const processed = await preprocess(src, preprocessors, { filename })
                const compiled = compile(processed.code, {
                    customElementName: `${name}-${moduleHash}`,
                    customElementClassName: pascalCase(name),
                    hash: moduleHash,
                    hot: true
                })

                return withHMR(compiled)
            }
        }
    }
}

function withHMR({ code, ...rest }) {
    code = code.replace(
        /customElements\.define\('([^']+)', ([^)]+)\)/,
        `
if (import.meta.hot) {
    let HotElement = customElements.get('$1')

    if (!HotElement) {
        HotElement = class extends HTMLElement {
            constructor() {
                super()
                this.$hot()
            }
            connectedCallback() {
                super.connectedCallback()
            }
            disconnectedCallback() {
                super.disconnectedCallback()
            }
        }

        $2.prototype.$hot = $hot
        Object.setPrototypeOf(HotElement.prototype, $2.prototype)

        customElements.define('$1', HotElement)
    }

    import.meta.hot.accept((newModule) => {
        if (newModule) {
            if (newModule.$name !== '$1') {
                return
            }
            if (newModule.$shadowRootMode !== $shadowRootMode) {
                newModule.$class.prototype.$hot = newModule.$hot
                Object.setPrototypeOf(HotElement.prototype, newModule.$class.prototype)

                import.meta.hot.invalidate()
                return
            }
        
            document.querySelectorAll('$1').forEach((node) => {
                node.$hot(true)
                node.disconnectedCallback()
            })

            queueMicrotask(() => {
                newModule.$class.prototype.$hot = newModule.$hot
                Object.setPrototypeOf(HotElement.prototype, newModule.$class.prototype)

                document.querySelectorAll('$1').forEach((node) => {
                    node.$hot()
                    node.connectedCallback()
                })
            })
        }
    })
} else {
    customElements.define('$1', $2)
}`
    )

    return { code, ...rest }
}

function hash(str) {
    let hash = 5381
    let i = str.length

    while (i--) hash = ((hash << 5) - hash) ^ str.charCodeAt(i)
    return (hash >>> 0).toString(36)
}

function pascalCase(str) {
    const result = str.replace(/-([a-zA-Z0-9])/g, (g) => g[1].toUpperCase())
    return result.charAt(0).toUpperCase() + result.slice(1)
}
