import { Agent, fetch } from 'undici';

import type { RavenDbTestEnvironment } from './environment';

export type Identity = 'trusted' | 'untrusted' | 'none';

export type QueryString = Record<string, string | number | boolean | string[]>;

export interface RavenDbRequest {
	qs?: QueryString;
	body?: unknown;
	headers?: Record<string, string>;
	identity?: Identity;
}

export interface RavenDbResponse<T> {
	status: number;
	text: string;
	body: T;
}

export interface RavenDbError {
	Type: string;
	Message: string;
}

export function createRavenDbHttp(environment: RavenDbTestEnvironment) {
	const agents: Record<Identity, Agent> = {
		trusted: new Agent({
			connect: {
				ca: environment.ca,
				cert: environment.clientCertificate,
				key: environment.clientKey,
			},
		}),
		untrusted: new Agent({
			connect: {
				ca: environment.ca,
				cert: environment.untrustedCertificate,
				key: environment.untrustedKey,
			},
		}),
		none: new Agent({ connect: { ca: environment.ca } }),
	};

	async function send<T = unknown>(
		method: string,
		path: string,
		request: RavenDbRequest = {},
	): Promise<RavenDbResponse<T>> {
		const url = new URL(path, environment.url);
		for (const [name, value] of Object.entries(request.qs ?? {})) {
			for (const entry of Array.isArray(value) ? value : [value]) {
				url.searchParams.append(name, String(entry));
			}
		}

		const response = await fetch(url, {
			method,
			dispatcher: agents[request.identity ?? 'trusted'],
			headers: { 'Content-Type': 'application/json', ...request.headers },
			body: request.body === undefined ? undefined : JSON.stringify(request.body),
		});
		const text = await response.text();

		return { status: response.status, text, body: parseBody(text) as T };
	}

	async function close() {
		await Promise.all(Object.values(agents).map(async (agent) => await agent.close()));
	}

	return { send, close };
}

function parseBody(text: string): unknown {
	if (text === '') return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

export async function createDatabase(environment: RavenDbTestEnvironment, name: string) {
	const http = createRavenDbHttp(environment);
	try {
		const response = await http.send('PUT', '/admin/databases', {
			qs: { name, replicationFactor: 1 },
			body: { DatabaseName: name, Settings: {}, Disabled: false },
		});
		if (response.status !== 200 && response.status !== 201) {
			throw new Error(
				`Creating database "${name}" failed with ${response.status}: ${response.text}`,
			);
		}
	} finally {
		await http.close();
	}
}

export async function deleteDatabase(environment: RavenDbTestEnvironment, name: string) {
	const http = createRavenDbHttp(environment);
	try {
		await http.send('DELETE', '/admin/databases', {
			body: { DatabaseNames: [name], HardDelete: true },
		});
	} finally {
		await http.close();
	}
}
