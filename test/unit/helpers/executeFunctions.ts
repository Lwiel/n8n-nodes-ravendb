import type { IDataObject, IExecuteFunctions, IHttpRequestOptions, INode } from 'n8n-workflow';

export interface ExecuteFunctionsOptions {
	parameters: IDataObject | IDataObject[];
	credentials?: IDataObject;
	continueOnFail?: boolean;
	respond?: (request: IHttpRequestOptions) => unknown;
}

export interface RecordedRequest {
	credentialsType: string;
	options: IHttpRequestOptions;
}

export const testNode: INode = {
	id: 'ravendb-node',
	name: 'RavenDB',
	type: 'n8n-nodes-ravendb.ravenDb',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

export function createExecuteFunctions(options: ExecuteFunctionsOptions) {
	const items = Array.isArray(options.parameters) ? options.parameters : [options.parameters];
	const requests: RecordedRequest[] = [];
	const respond = options.respond ?? (() => undefined);

	const context = {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, itemIndex: number, fallback?: unknown) => {
			const value = items[itemIndex]?.[name];
			if (value !== undefined) return value;
			if (fallback !== undefined) return fallback;
			throw new Error(`Parameter "${name}" is not set for item ${itemIndex}`);
		},
		getNode: () => testNode,
		continueOnFail: () => options.continueOnFail ?? false,
		getCredentials: async () => ({
			serverUrl: 'http://localhost:8080',
			useMtls: false,
			...options.credentials,
		}),
		helpers: {
			httpRequestWithAuthentication: async (
				credentialsType: string,
				request: IHttpRequestOptions,
			) => {
				requests.push({ credentialsType, options: request });
				return await respond(request);
			},
		},
	};

	return { context: context as unknown as IExecuteFunctions, requests };
}
