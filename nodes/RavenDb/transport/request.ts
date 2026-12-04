import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IN8nHttpFullResponse,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { buildAgentOptions, parseServerUrls, type RavenDbApiCredentials } from './credentials';
import {
	connectionErrorCodes,
	errorCode,
	explainConnectionError,
	explainHttpError,
	ravenDbErrorBody,
} from './errors';

export type RavenDbContext = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export interface RavenDbRequest {
	method: IHttpRequestMethods;
	path: string;
	database?: string;
	qs?: IDataObject;
	body?: IDataObject;
}

export type RavenDbResponseBody = IDataObject | IDataObject[] | undefined;

const lastReachableUrl = new WeakMap<object, string>();

function urlsInTryOrder(urls: string[], preferred: string | undefined) {
	return preferred && urls.includes(preferred)
		? [preferred, ...urls.filter((url) => url !== preferred)]
		: urls;
}

function parseBody(body: unknown): RavenDbResponseBody {
	if (body === undefined || body === null || body === '') return undefined;
	if (typeof body === 'string') {
		try {
			return JSON.parse(body) as IDataObject | IDataObject[];
		} catch {
			return body as unknown as IDataObject;
		}
	}
	return body as IDataObject | IDataObject[];
}

export async function ravenDbRequest(
	this: RavenDbContext,
	request: RavenDbRequest,
): Promise<RavenDbResponseBody> {
	const credentials = (await this.getCredentials('ravenDbApi')) as unknown as RavenDbApiCredentials;
	const urls = urlsInTryOrder(parseServerUrls(credentials.serverUrl), lastReachableUrl.get(this));
	if (urls.length === 0) {
		throw new NodeOperationError(this.getNode(), 'The RavenDB credential has no server URL');
	}

	const agentOptions = buildAgentOptions(credentials);
	const path = request.database
		? `/databases/${encodeURIComponent(request.database)}${request.path}`
		: request.path;
	const unreachable: string[] = [];

	for (const baseURL of urls) {
		let response: IN8nHttpFullResponse;
		try {
			response = (await this.helpers.httpRequestWithAuthentication.call(this, 'ravenDbApi', {
				method: request.method,
				baseURL,
				url: path,
				qs: request.qs,
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
				},
				body: request.body !== undefined ? JSON.stringify(request.body) : undefined,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
				...(agentOptions ? { agentOptions } : {}),
			})) as IN8nHttpFullResponse;
		} catch (error) {
			const code = errorCode(error);
			if (code !== undefined && connectionErrorCodes.has(code)) {
				unreachable.push(`${baseURL} (${code})`);
				continue;
			}
			const explanation = explainConnectionError(code, credentials, 'node');
			if (explanation === undefined) {
				throw new NodeApiError(this.getNode(), error as JsonObject);
			}
			throw new NodeApiError(
				this.getNode(),
				{ code, message: (error as Error).message } as JsonObject,
				{ httpCode: code, ...explanation },
			);
		}

		if (response.statusCode === 503) {
			const message = ravenDbErrorBody(response.body).Message?.split('\n')[0];
			unreachable.push(`${baseURL} (HTTP 503${message ? `: ${message}` : ''})`);
			continue;
		}

		lastReachableUrl.set(this, baseURL);

		if (response.statusCode >= 400) {
			throw new NodeApiError(this.getNode(), { ...ravenDbErrorBody(response.body) } as JsonObject, {
				httpCode: String(response.statusCode),
				...explainHttpError(response.statusCode, response.body, credentials, 'node'),
			});
		}

		return parseBody(response.body);
	}

	throw new NodeApiError(this.getNode(), { unreachable } as JsonObject, {
		message: 'Could not reach any RavenDB server',
		description: `Tried ${unreachable.join(', ')}`,
	});
}
