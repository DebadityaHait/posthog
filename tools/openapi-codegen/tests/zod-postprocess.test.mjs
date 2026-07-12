import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

import { replaceUnconstrainedZodSchemas } from '../src/zod-postprocess.mjs'

describe('replaceUnconstrainedZodSchemas', () => {
    it('uses JSON schemas for direct unknown fields without changing typed containers', () => {
        const generated = `import * as zod from 'zod'

export const Root = zod.unknown()
export const Body = zod.object({
    value: zod.unknown().optional(),
    formatted: zod
        .unknown()
        .nullish(),
    "quoted-key": zod.unknown(),
    items: zod.array(zod.unknown()),
    values: zod.record(zod.string(), zod.unknown()),
})`

        expect(replaceUnconstrainedZodSchemas(generated)).toBe(`import * as zod from 'zod'

const jsonValueSchema = /* @__PURE__ */ zod.json()

export const Root = jsonValueSchema
export const Body = zod.object({
    value: jsonValueSchema.optional(),
    formatted: jsonValueSchema
        .nullish(),
    "quoted-key": jsonValueSchema,
    items: zod.array(zod.unknown()),
    values: zod.record(zod.string(), zod.unknown()),
})`)
    })

    it('postprocesses unconstrained fields from the pinned Orval generator', async () => {
        expect.hasAssertions()

        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openapi-json-schema-'))
        const input = path.join(tempDir, 'openapi.json')
        const output = path.join(tempDir, 'api.ts')
        const spec = {
            openapi: '3.1.0',
            info: { title: 'JSON values', version: '1.0.0' },
            paths: {
                '/values/': {
                    post: {
                        operationId: 'values_create',
                        requestBody: {
                            content: {
                                'application/json': {
                                    schema: {
                                        type: 'object',
                                        properties: {
                                            object_value: { description: 'An arbitrary object value.' },
                                            array_value: { description: 'An arbitrary array value.' },
                                            scalar_value: { type: 'string' },
                                            typed_array: { type: 'array', items: {} },
                                        },
                                    },
                                },
                            },
                        },
                        responses: { 200: { description: 'ok' } },
                    },
                },
            },
            components: { schemas: {} },
        }

        try {
            await fs.writeFile(input, JSON.stringify(spec))
            const orvalModule = pathToFileURL(
                path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/orval.mjs')
            ).href
            const runner = `
                import { runOrvalParallel } from ${JSON.stringify(orvalModule)}
                const [result] = await runOrvalParallel([{
                    label: 'json-values',
                    config: {
                        input: ${JSON.stringify(input)},
                        output: {
                            target: ${JSON.stringify(output)},
                            mode: 'split',
                            client: 'zod',
                            prettier: false,
                        },
                    },
                }])
                if (result.status === 'rejected') throw result.reason
            `
            execFileSync(process.execPath, ['--input-type=module', '--eval', runner], { stdio: 'pipe' })

            const generated = replaceUnconstrainedZodSchemas(await fs.readFile(output, 'utf8'))
            expect(generated).toContain('const jsonValueSchema = /* @__PURE__ */ zod.json()')
            expect(generated).toMatch(/"object_value": jsonValueSchema/)
            expect(generated).toMatch(/"array_value": jsonValueSchema/)
            expect(generated).toMatch(/"scalar_value": zod\.string\(\)/)
            expect(generated).toMatch(/"typed_array": zod\.array\(zod\.unknown\(\)\)/)
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true })
        }
    })
})
