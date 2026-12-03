import { describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName, type StoredDocument } from './client';

interface DocumentsPage {
	Results: StoredDocument[];
}

async function documentsFrom(etag: number, prefix: string) {
	const response = await db<DocumentsPage>('GET', '/docs', { qs: { etag, pageSize: 1024 } });
	expect(response.status).toBe(200);
	return response.body.Results.filter((document) =>
		document['@metadata']['@id'].startsWith(`${prefix}/`),
	);
}

function etagOfChangeVector(changeVector: string) {
	return Number(/^A:(\d+)-/.exec(changeVector)?.[1]);
}

describe('GET /docs?etag=', () => {
	it('returns documents from every collection in ascending etag order, starting at the given etag', async () => {
		const prefix = uniqueName('etag');
		const first = await putDocument(`${prefix}/1`, 'Orders');
		await putDocument(`${prefix}/2`, 'Invoices');
		await putDocument(`${prefix}/3`, 'Orders');
		const start = etagOfChangeVector(first.ChangeVector);

		const documents = await documentsFrom(start, prefix);

		expect(documents.map((document) => document['@metadata']['@id'])).toEqual([
			`${prefix}/1`,
			`${prefix}/2`,
			`${prefix}/3`,
		]);
		const etags = documents.map((document) =>
			etagOfChangeVector(document['@metadata']['@change-vector']),
		);
		expect(etags).toEqual([...etags].sort((a, b) => a - b));
		expect(etags[0]).toBe(start);
	});

	it('moves a modified document to the end of the etag order', async () => {
		const prefix = uniqueName('etag');
		const first = await putDocument(`${prefix}/1`, 'Orders');
		await putDocument(`${prefix}/2`, 'Orders');
		await putDocument(`${prefix}/1`, 'Orders', { Modified: true });

		const documents = await documentsFrom(etagOfChangeVector(first.ChangeVector), prefix);

		expect(documents.map((document) => document['@metadata']['@id'])).toEqual([
			`${prefix}/2`,
			`${prefix}/1`,
		]);
	});
});
