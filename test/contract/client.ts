import { afterAll, inject } from 'vitest';

import { createRavenDbHttp, type RavenDbRequest } from '../support/ravenDbHttp';

export type { RavenDbError } from '../support/ravenDbHttp';

const http = createRavenDbHttp(inject('ravendb'));

afterAll(async () => await http.close());

export const database = inject('database');

export const server = http.send;

export async function db<T = unknown>(method: string, path: string, request?: RavenDbRequest) {
	return await http.send<T>(method, `/databases/${encodeURIComponent(database)}${path}`, request);
}

export function uniqueName(prefix: string) {
	return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export interface Metadata {
	'@collection'?: string;
	'@change-vector': string;
	'@id': string;
	'@last-modified': string;
}

export type StoredDocument = Record<string, unknown> & { '@metadata': Metadata };

export async function putDocument(
	id: string,
	collection: string,
	data: Record<string, unknown> = {},
) {
	const response = await db<{ Id: string; ChangeVector: string }>('PUT', '/docs', {
		qs: { id },
		body: { ...data, '@metadata': { '@collection': collection } },
	});
	if (response.status !== 201)
		throw new Error(`PUT ${id} failed with ${response.status}: ${response.text}`);
	return response.body;
}
