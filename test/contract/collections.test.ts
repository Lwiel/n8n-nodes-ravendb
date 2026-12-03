import { describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName } from './client';

describe('GET /collections/stats', () => {
	it('maps every collection name to its document count', async () => {
		const collection = uniqueName('Customers');
		await putDocument(`${collection}/1`, collection);
		await putDocument(`${collection}/2`, collection);

		const response = await db<{ CountOfDocuments: number; Collections: Record<string, number> }>(
			'GET',
			'/collections/stats',
		);

		expect(response.status).toBe(200);
		expect(response.body.Collections[collection]).toBe(2);
		expect(response.body.CountOfDocuments).toBeGreaterThanOrEqual(2);
	});
});
