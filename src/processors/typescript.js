import { transformWithEsbuild } from "vite"

export function preprocessTypescript() {
    return {
        name: 'katabatic-vite-typescript',
        async script({ content, attributes, filename }) {
            if (attributes?.lang === 'ts' || attributes?.lang === 'typescript') {
                const { code, map } = await transformWithEsbuild(content, `${filename}.ts`, {
                    loader: 'ts',
                    target: 'esnext'
                })
                return { code, map, attributes: { lang: false } }
            }
        }
    }
}
