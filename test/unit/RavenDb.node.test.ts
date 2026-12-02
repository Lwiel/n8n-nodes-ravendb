import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { RavenDb } from '../../nodes/RavenDb/RavenDb.node';
import {
	createExecuteFunctions,
	httpResponse,
	type ExecuteFunctionsOptions,
} from './helpers/executeFunctions';

const node = new RavenDb();

async function execute(options: ExecuteFunctionsOptions) {
	const { context, requests } = createExecuteFunctions(options);
	const [output] = await node.execute.call(context);
	return { output, requests };
}

const order = {
	Company: 'companies/1-A',
	'@metadata': { '@id': 'orders/1-A', '@collection': 'Orders' },
};

describe('RavenDB node', () => {
	describe('document get', () => {
		it('requests the document by ID and unwraps the Results envelope', async () => {
			const { output, requests } = await execute({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: 'Northwind',
					documentId: 'orders/1-A',
				},
				credentials: { serverUrls: 'https://a.ravendb.example:8080//' },
				respond: () => ({ Results: [order], Includes: {} }),
			});

			expect(requests).toHaveLength(1);
			expect(requests[0].credentialsType).toBe('ravenDbApi');
			expect(requests[0].options).toMatchObject({
				method: 'GET',
				baseURL: 'https://a.ravendb.example:8080',
				url: '/databases/Northwind/docs',
				qs: { id: 'orders/1-A' },
			});
			expect(output).toEqual([{ json: order, pairedItem: { item: 0 } }]);
		});

		it('URL-encodes the database name and trims parameters', async () => {
			const { requests } = await execute({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: '  My DB/1 ',
					documentId: ' orders/1-A ',
				},
				respond: () => ({ Results: [order] }),
			});

			expect(requests[0].options.url).toBe('/databases/My%20DB%2F1/docs');
			expect(requests[0].options.qs).toEqual({ id: 'orders/1-A' });
		});

		it('parses a JSON string response', async () => {
			const { output } = await execute({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: 'Northwind',
					documentId: 'orders/1-A',
				},
				respond: () => JSON.stringify({ Results: [order] }),
			});

			expect(output[0].json).toEqual(order);
		});
	});

	describe('document create or update', () => {
		it('sends the document as a JSON body with PUT', async () => {
			const { output, requests } = await execute({
				parameters: {
					resource: 'document',
					operation: 'put',
					database: 'Northwind',
					documentId: 'orders/1-A',
					documentData: order,
				},
				respond: () => ({ Id: 'orders/1-A', ChangeVector: 'A:1-abc' }),
			});

			expect(requests[0].options).toMatchObject({
				method: 'PUT',
				url: '/databases/Northwind/docs',
				qs: { id: 'orders/1-A' },
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			});
			expect(JSON.parse(requests[0].options.body as string)).toEqual(order);
			expect(output[0].json).toEqual({ Id: 'orders/1-A', ChangeVector: 'A:1-abc' });
		});

		it('accepts document data given as a JSON string', async () => {
			const { requests } = await execute({
				parameters: {
					resource: 'document',
					operation: 'put',
					database: 'Northwind',
					documentId: 'orders/1-A',
					documentData: JSON.stringify(order),
				},
				respond: () => ({}),
			});

			expect(JSON.parse(requests[0].options.body as string)).toEqual(order);
		});

		it.each([
			['invalid JSON', '{not json', '"Document Data" is not valid JSON'],
			['a JSON array', '[1, 2]', '"Document Data" must be a JSON object'],
			['a JSON scalar', '42', '"Document Data" must be a JSON object'],
		])('rejects %s without calling RavenDB', async (_label, documentData, message) => {
			const { context, requests } = createExecuteFunctions({
				parameters: {
					resource: 'document',
					operation: 'put',
					database: 'Northwind',
					documentId: 'orders/1-A',
					documentData,
				},
			});

			const run = node.execute.call(context);

			await expect(run).rejects.toBeInstanceOf(NodeOperationError);
			await expect(run).rejects.toThrow(message);
			expect(requests).toHaveLength(0);
		});
	});

	describe('document delete', () => {
		it('sends DELETE and reports success when RavenDB returns no body', async () => {
			const { output, requests } = await execute({
				parameters: {
					resource: 'document',
					operation: 'delete',
					database: 'Northwind',
					documentId: 'orders/1-A',
				},
				respond: () => '',
			});

			expect(requests[0].options).toMatchObject({ method: 'DELETE', qs: { id: 'orders/1-A' } });
			expect(output).toEqual([
				{ json: { success: true, id: 'orders/1-A' }, pairedItem: { item: 0 } },
			]);
		});
	});

	describe('query run', () => {
		it('posts the RQL with parameters and emits one item per result', async () => {
			const results = [order, { ...order, Company: 'companies/2-A' }];
			const { output, requests } = await execute({
				parameters: {
					resource: 'query',
					operation: 'run',
					database: 'Northwind',
					query: 'from "Orders" where Company = $company',
					queryParameters: '{"company": "companies/1-A"}',
				},
				respond: () => ({ Results: results, TotalResults: 2 }),
			});

			expect(requests[0].options).toMatchObject({
				method: 'POST',
				url: '/databases/Northwind/queries',
			});
			expect(JSON.parse(requests[0].options.body as string)).toEqual({
				Query: 'from "Orders" where Company = $company',
				QueryParameters: { company: 'companies/1-A' },
			});
			expect(output).toEqual(results.map((json) => ({ json, pairedItem: { item: 0 } })));
		});

		it('pairs results with their input item', async () => {
			const { output } = await execute({
				parameters: [
					{
						resource: 'query',
						operation: 'run',
						database: 'Northwind',
						query: 'from Orders',
						queryParameters: {},
					},
					{
						resource: 'query',
						operation: 'run',
						database: 'Northwind',
						query: 'from Orders',
						queryParameters: {},
					},
				],
				respond: () => ({ Results: [order] }),
			});

			expect(output.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
		});
	});

	describe('validation and errors', () => {
		it('rejects an empty database name', async () => {
			const { context } = createExecuteFunctions({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: '   ',
					documentId: 'orders/1-A',
				},
			});

			await expect(node.execute.call(context)).rejects.toThrow('Database Name is required');
		});

		it('rejects an empty document ID', async () => {
			const { context } = createExecuteFunctions({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: 'Northwind',
					documentId: ' ',
				},
			});

			await expect(node.execute.call(context)).rejects.toThrow('Document ID is required');
		});

		it('wraps request failures in NodeApiError', async () => {
			const { context } = createExecuteFunctions({
				parameters: {
					resource: 'document',
					operation: 'get',
					database: 'Northwind',
					documentId: 'orders/1-A',
				},
				respond: () => {
					throw new Error('Request failed with status code 404');
				},
			});

			await expect(node.execute.call(context)).rejects.toBeInstanceOf(NodeApiError);
		});

		it('reports a RavenDB error with its HTTP code, message and failing item', async () => {
			const { context } = createExecuteFunctions({
				parameters: [
					{ resource: 'query', operation: 'run', database: 'Northwind', query: 'from Orders' },
					{
						resource: 'query',
						operation: 'run',
						database: 'Northwind',
						query: 'from Orders where (',
					},
				],
				respond: (request) =>
					JSON.parse(request.body as string).Query === 'from Orders'
						? { Results: [] }
						: httpResponse(500, {
								Type: 'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
								Message: `1:20 Unable to parse WHERE clause${'\n'}Query: from Orders where (`,
							}),
			});

			const error = await node.execute.call(context).catch((thrown: unknown) => thrown);

			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({
				httpCode: '500',
				message: '1:20 Unable to parse WHERE clause',
				description: 'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
				context: { itemIndex: 1 },
			});
		});

		it('emits an error item per failed input when Continue On Fail is set', async () => {
			const { output } = await execute({
				parameters: [
					{
						resource: 'document',
						operation: 'get',
						database: 'Northwind',
						documentId: 'orders/1-A',
					},
					{ resource: 'document', operation: 'get', database: '', documentId: 'orders/2-A' },
					{
						resource: 'document',
						operation: 'get',
						database: 'Northwind',
						documentId: 'orders/3-A',
					},
				],
				continueOnFail: true,
				respond: (request) =>
					request.qs?.id === 'orders/3-A'
						? httpResponse(403, {
								Type: 'InvalidAuth',
								Message: "The supplied client certificate 'CN=x' is unknown to the server.",
							})
						: { Results: [order] },
			});

			expect(output).toEqual([
				{ json: order, pairedItem: { item: 0 } },
				{ json: { error: 'Database Name is required' }, pairedItem: { item: 1 } },
				{
					json: { error: 'RavenDB does not recognize the client certificate' },
					pairedItem: { item: 2 },
				},
			]);
		});
	});

	describe('mutual TLS', () => {
		const parameters = {
			resource: 'document',
			operation: 'get',
			database: 'Northwind',
			documentId: 'orders/1-A',
		};

		it('attaches the client certificate as agentOptions when mTLS is enabled', async () => {
			const { requests } = await execute({
				parameters,
				credentials: {
					useMtls: true,
					caCertificate: 'CA PEM',
					clientCertificate: 'CERT PEM',
					clientPrivateKey: 'KEY PEM',
					privateKeyPassphrase: '',
				},
				respond: () => ({ Results: [order] }),
			});

			expect(requests[0].options.agentOptions).toEqual({
				ca: 'CA PEM',
				cert: 'CERT PEM',
				key: 'KEY PEM',
				passphrase: undefined,
			});
		});

		it('sends no agentOptions when mTLS is disabled', async () => {
			const { requests } = await execute({ parameters, respond: () => ({ Results: [order] }) });

			expect(requests[0].options).not.toHaveProperty('agentOptions');
		});
	});
});
