import { beforeAll, describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName, type RavenDbError, type StoredDocument } from './client';

interface QueryResult {
	TotalResults: number;
	CappedMaxResults?: number;
	IsStale: boolean;
	IndexName: string;
	Results: StoredDocument[];
}

const collection = uniqueName('Orders');

async function query(body: Record<string, unknown>, qs?: Record<string, string | number>) {
	return await db<QueryResult & RavenDbError>('POST', '/queries', {
		qs,
		body: { WaitForNonStaleResults: true, ...body },
	});
}

const ids = (result: QueryResult) => result.Results.map((document) => document['@metadata']['@id']);

beforeAll(async () => {
	for (const [index, company] of ['companies/1', 'companies/2', 'companies/1'].entries()) {
		await putDocument(`${collection}/${index + 1}`, collection, {
			Company: company,
			Total: (index + 1) * 10,
		});
	}
});

describe('POST /queries', () => {
	it('returns matching documents with their metadata and a total count', async () => {
		const response = await query({
			Query: `from "${collection}" where Company = $company order by id()`,
			QueryParameters: { company: 'companies/1' },
		});

		expect(response.status).toBe(200);
		expect(response.body.TotalResults).toBe(2);
		expect(response.body.IsStale).toBe(false);
		expect(ids(response.body)).toEqual([`${collection}/1`, `${collection}/3`]);
	});

	it('pages with an RQL limit clause', async () => {
		const response = await query({
			Query: `from "${collection}" order by id() limit $skip, $take`,
			QueryParameters: { skip: 1, take: 1 },
		});

		expect(response.body.TotalResults).toBe(3);
		expect(response.body.CappedMaxResults).toBe(1);
		expect(ids(response.body)).toEqual([`${collection}/2`]);
	});

	it('ignores start and pageSize in the query string, so paging must go through RQL', async () => {
		const response = await query(
			{ Query: `from "${collection}" order by id()` },
			{ start: 1, pageSize: 1 },
		);

		expect(ids(response.body)).toEqual([`${collection}/1`, `${collection}/2`, `${collection}/3`]);
	});

	it('reports an RQL syntax error as a 500 ParseException whose message locates the error', async () => {
		const response = await query({ Query: `from "${collection}" where (` });

		expect(response.status).toBe(500);
		expect(response.body.Type).toBe(
			'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
		);
		expect(response.body.Message).toMatch(/^1:\d+ /);
	});

	it('filters and orders by @metadata.@last-modified through an auto index', async () => {
		const all = await query({ Query: `from "${collection}" order by @metadata.@last-modified` });
		const since = all.body.Results[1]['@metadata']['@last-modified'];

		const response = await query({
			Query: `from "${collection}" where @metadata.@last-modified >= $since order by @metadata.@last-modified desc`,
			QueryParameters: { since },
		});

		expect(ids(all.body)).toEqual([`${collection}/1`, `${collection}/2`, `${collection}/3`]);
		expect(response.status).toBe(200);
		expect(response.body.IndexName).toMatch(
			new RegExp(`^Auto/${collection}/By.*@metadata\\.@last-modified`),
		);
		expect(ids(response.body)).toEqual([`${collection}/3`, `${collection}/2`]);
	});
});
