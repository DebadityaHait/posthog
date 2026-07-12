import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { ApiClient } from '@/api/client'
import { LlmAnalyticsEvaluationReportsCreateBody } from '@/generated/ai_observability/api'
import { ScheduledChangesCreateBody } from '@/generated/feature_flags/api'
import { LogsAttributesRetrieveQueryParams } from '@/generated/logs/api'

describe('Generated arbitrary JSON inputs', () => {
    it.each(['text', 42, true, null])('retains unconstrained JSON scalar support for %j', (value) => {
        expect(ScheduledChangesCreateBody.shape.payload.parse(value)).toEqual(value)
    })

    it.each([
        {
            label: 'object payload',
            schema: ScheduledChangesCreateBody,
            field: 'payload',
            expectedType: 'object',
            input: {
                record_id: '1',
                model_name: 'FeatureFlag',
                payload: { operation: 'update_status', value: false },
                scheduled_at: '2026-07-14T00:00:00Z',
            },
        },
        {
            label: 'array delivery targets',
            schema: LlmAnalyticsEvaluationReportsCreateBody,
            field: 'delivery_targets',
            expectedType: 'array',
            input: {
                evaluation: 'evaluation-id',
                delivery_targets: [{ type: 'email', value: 'user@example.com' }],
            },
        },
    ])('advertises and preserves $label', async ({ schema, field, expectedType, input }) => {
        const parsed = schema.parse(input) as Record<string, unknown>
        const jsonSchema = z.toJSONSchema(schema, { io: 'input', reused: 'inline' }) as {
            properties: Record<string, { $ref?: string; anyOf?: Array<{ type?: string }> }>
            $defs?: Record<string, { anyOf?: Array<{ type?: string }> }>
        }
        const propertySchema = jsonSchema.properties[field]
        const definitionName = propertySchema?.$ref?.replace('#/$defs/', '')
        const resolvedSchema = definitionName ? jsonSchema.$defs?.[definitionName] : propertySchema
        expect(resolvedSchema?.anyOf).toContainEqual(expect.objectContaining({ type: expectedType }))

        const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }))
        vi.stubGlobal('fetch', mockFetch)
        try {
            const client = new ApiClient({ apiToken: 'test-token', baseUrl: 'https://example.com' })
            await client.request({ method: 'POST', path: '/api/test', body: { [field]: parsed[field] } })

            const [, options] = mockFetch.mock.calls[0]!
            expect(JSON.parse(options.body as string)).toEqual({ [field]: input[field as keyof typeof input] })
        } finally {
            vi.unstubAllGlobals()
        }
    })

    it('preserves structured values when encoding generated query parameters', async () => {
        expect.hasAssertions()

        const query = LogsAttributesRetrieveQueryParams.parse({
            filterGroup: [{ key: 'level', type: 'log_attribute', operator: 'exact', value: { severity: 'error' } }],
        })
        const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }))
        vi.stubGlobal('fetch', mockFetch)
        try {
            const client = new ApiClient({ apiToken: 'test-token', baseUrl: 'https://example.com' })
            await client.request({ method: 'GET', path: '/api/test', query })

            const [requestUrl] = mockFetch.mock.calls[0]!
            expect(new URL(requestUrl as string).searchParams.get('filterGroup')).toBe(
                JSON.stringify(query.filterGroup)
            )
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
