import type { IDataObject, INodeCredentialTestResult } from 'n8n-workflow';
import { fetch } from 'undici';

import { n8nUrl } from '../support/environment';
import { resetUserManagement } from './n8n';

function generatedOwner() {
	const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
	return {
		email: `e2e-${suffix}@n8n-nodes-ravendb.test`,
		firstName: 'E2E',
		lastName: 'Owner',
		password: `E2e-${suffix}-Aa1`,
	};
}

const baseHeaders = {
	'Content-Type': 'application/json',
	'browser-id': 'n8n-nodes-ravendb-e2e',
};

async function post(path: string, body: unknown, cookie?: string) {
	return await fetch(`${n8nUrl}${path}`, {
		method: 'POST',
		headers: cookie ? { ...baseHeaders, cookie } : baseHeaders,
		body: JSON.stringify(body),
	});
}

async function data<T>(response: Awaited<ReturnType<typeof fetch>>, action: string): Promise<T> {
	const text = await response.text();
	if (!response.ok) throw new Error(`${action} failed with ${response.status}: ${text}`);
	return (JSON.parse(text) as { data: T }).data;
}

export async function signIn() {
	await resetUserManagement();
	const response = await post('/rest/owner/setup', generatedOwner());
	await data(response, 'Setting up the n8n owner');
	const cookie = response.headers
		.getSetCookie()
		.map((value) => value.split(';')[0])
		.join('; ');

	return {
		async testCredential(credentialData: IDataObject): Promise<INodeCredentialTestResult> {
			const credential = {
				name: 'RavenDB credential test',
				type: 'ravenDbApi',
				data: credentialData,
			};
			const created = await data<{ id: string }>(
				await post('/rest/credentials', credential, cookie),
				'Creating the credential',
			);
			return await data<INodeCredentialTestResult>(
				await post(
					'/rest/credentials/test',
					{ credentials: { ...credential, id: created.id } },
					cookie,
				),
				'Testing the credential',
			);
		},
	};
}
