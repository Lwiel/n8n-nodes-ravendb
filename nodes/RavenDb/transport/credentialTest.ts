import type {
	ICredentialsDecrypted,
	ICredentialTestFunctions,
	INodeCredentialTestResult,
} from 'n8n-workflow';

import { buildAgentOptions, parseServerUrls, type RavenDbApiCredentials } from './credentials';
import {
	errorCode,
	explainConnectionError,
	explainHttpError,
	type ErrorExplanation,
} from './errors';

interface FullResponse {
	statusCode: number;
	body: unknown;
}

function describe({ message, description }: ErrorExplanation) {
	return description ? `${message}. ${description}` : message;
}

export async function ravenDbApiTest(
	this: ICredentialTestFunctions,
	credential: ICredentialsDecrypted,
): Promise<INodeCredentialTestResult> {
	const credentials = (credential.data ?? {}) as unknown as RavenDbApiCredentials;
	const urls = parseServerUrls(credentials.serverUrl);
	if (urls.length === 0) {
		return { status: 'Error', message: 'Add at least one server URL' };
	}

	const agentOptions = buildAgentOptions(credentials);
	const problems: string[] = [];

	for (const url of urls) {
		try {
			// eslint-disable-next-line @n8n/community-nodes/no-deprecated-workflow-functions -- ICredentialTestFunctions offers no other request helper
			const response = (await this.helpers.request({
				method: 'GET',
				uri: `${url}/databases`,
				qs: { namesOnly: true },
				json: true,
				simple: false,
				resolveWithFullResponse: true,
				...(agentOptions ? { agentOptions } : {}),
			})) as FullResponse;

			if (response.statusCode !== 200) {
				problems.push(
					`${url}: ${describe(explainHttpError(response.statusCode, response.body, credentials, 'credentialTest'))}`,
				);
			}
		} catch (error) {
			const explanation = explainConnectionError(errorCode(error), credentials, 'credentialTest');
			problems.push(`${url}: ${explanation ? describe(explanation) : (error as Error).message}`);
		}
	}

	return problems.length === 0
		? { status: 'OK', message: 'Connection successful' }
		: { status: 'Error', message: problems.join(' | ') };
}
