import fs from 'node:fs'

/**
 * Use Zod's JSON-value schema for direct `unknown()` fields emitted by Orval.
 *
 * `zod.unknown()` accepts non-JSON JavaScript values and renders as an empty
 * JSON Schema. `zod.json()` accepts every JSON value while advertising explicit
 * scalar, object, and array branches to tool clients. Unknown array items and
 * record values stay unchanged because their containing schema is already typed.
 */
export function replaceUnconstrainedZodSchemas(content) {
    const propertyPattern = /^(\s*(?:[A-Za-z_$][\w$]*|"[^"]+"|'[^']+'):\s*)zod(?:\s*\n\s*)?\.unknown\(\)/gm
    const exportPattern = /^(export const \w+\s*=\s*(?:\/\* @__PURE__ \*\/\s*)?)zod(?:\s*\n\s*)?\.unknown\(\)/gm
    const replaced = content.replace(propertyPattern, '$1jsonValueSchema').replace(exportPattern, '$1jsonValueSchema')
    if (replaced === content) {
        return content
    }

    return replaced.replace(
        /^(import\s+(?:\*\s+as\s+zod|\{\s*z as zod\s*\})\s+from\s+['"]zod['"];?[ \t]*)$/m,
        '$1\n\nconst jsonValueSchema = /* @__PURE__ */ zod.json()'
    )
}

/**
 * Orval emits `export const fooDefault = null` + `.default(fooDefault)` for
 * serializer fields with `default=None`. Zod rejects `.default(null)` on typed
 * schemas. Replace with `.nullish().default(null)`.
 */
export function fixNullDefaults(filePath) {
    let content = fs.readFileSync(filePath, 'utf-8')

    const nullConsts = new Set()
    for (const match of content.matchAll(/export const (\w+Default)\s*=\s*null\s*;/g)) {
        nullConsts.add(match[1])
    }
    if (nullConsts.size === 0) {
        return
    }

    const namesPattern = [...nullConsts].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    const defaultRe = new RegExp('\\.default\\(\\s*(?:' + namesPattern + ')\\s*[,)]', 'g')
    const constRe = new RegExp('export const (?:' + namesPattern + ')\\s*=\\s*null\\s*;', 'g')
    content = content.replace(defaultRe, '.nullish().default(null)')
    content = content.replace(constRe, '')

    fs.writeFileSync(filePath, content)
}

/** Annotate top-level Zod schema exports for tree-shaking. */
export function annotatePureZodExports(filePath) {
    const content = fs.readFileSync(filePath, 'utf-8')
    const annotated = content.replace(/^(export const \w+ =) (zod[.\n])/gm, '$1 /* @__PURE__ */ $2')
    fs.writeFileSync(filePath, annotated)
}
