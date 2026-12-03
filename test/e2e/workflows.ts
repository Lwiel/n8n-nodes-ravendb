import type { IConnections, IDataObject, INode, INodeParameters } from 'n8n-workflow';

export interface CredentialFixture {
	id: string;
	name: string;
	type: 'ravenDbApi';
	data: IDataObject;
}

export interface WorkflowFixture {
	id: string;
	name: string;
	active: false;
	nodes: INode[];
	connections: IConnections;
	settings: IDataObject;
}

const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function fixtureId() {
	return Array.from(
		{ length: 16 },
		() => alphabet[Math.floor(Math.random() * alphabet.length)],
	).join('');
}

export function credentialFixture(name: string, data: IDataObject): CredentialFixture {
	return { id: fixtureId(), name, type: 'ravenDbApi', data };
}

export type RavenDbStep = { name: string; parameters: INodeParameters };

export function ravenDbWorkflow(
	name: string,
	credential: CredentialFixture,
	steps: RavenDbStep[],
): WorkflowFixture {
	const trigger: INode = {
		id: fixtureId(),
		name: 'Start',
		type: 'n8n-nodes-base.manualTrigger',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const nodes: INode[] = steps.map((step, index) => ({
		id: fixtureId(),
		name: step.name,
		type: 'n8n-nodes-ravendb.ravenDb',
		typeVersion: 1,
		position: [(index + 1) * 220, 0],
		parameters: step.parameters,
		credentials: { ravenDbApi: { id: credential.id, name: credential.name } },
	}));

	const chain = [trigger, ...nodes];
	const connections: IConnections = {};
	for (let index = 0; index < chain.length - 1; index++) {
		connections[chain[index].name] = {
			main: [[{ node: chain[index + 1].name, type: 'main', index: 0 }]],
		};
	}

	return { id: fixtureId(), name, active: false, nodes: chain, connections, settings: {} };
}
