/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/no-restricted-globals, @n8n/community-nodes/require-node-api-error */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { IDataObject, IRun } from 'n8n-workflow';

import { dockerDirectory, repositoryRoot } from '../support/environment';
import type { CredentialFixture, WorkflowFixture } from './workflows';

const execFileAsync = promisify(execFile);

const workDirectory = join(repositoryRoot, 'test', 'e2e', '.work');

async function compose(args: string[]) {
	const { stdout } = await execFileAsync(
		'docker',
		['compose', '-f', 'docker-compose.yml', '--profile', 'e2e', ...args],
		{
			cwd: dockerDirectory,
			maxBuffer: 64 * 1024 * 1024,
		},
	);
	return stdout;
}

async function n8nCli(args: string[]) {
	return await compose(['exec', '-T', '-e', 'N8N_RUNNERS_BROKER_PORT=5690', 'n8n', 'n8n', ...args]);
}

export async function restartN8nWithCurrentBuild() {
	await compose(['restart', 'n8n']);
	for (let attempt = 0; attempt < 60; attempt++) {
		try {
			await compose([
				'exec',
				'-T',
				'n8n',
				'wget',
				'-q',
				'-O',
				'/dev/null',
				'http://localhost:5678/healthz/readiness',
			]);
			return;
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 2000));
		}
	}
	throw new Error('n8n did not become ready after restarting');
}

function writeWorkFile(name: string, content: unknown) {
	mkdirSync(workDirectory, { recursive: true });
	writeFileSync(join(workDirectory, name), JSON.stringify(content));
	return `/work/${name}`;
}

export async function resetUserManagement() {
	await n8nCli(['user-management:reset']);
}

export async function n8nVersion() {
	const output = await n8nCli(['--version']);
	const version = /^(\d+\.\d+\.\d+)\s*$/m.exec(output)?.[1];
	if (!version) throw new Error(`Could not read the n8n version from:\n${output}`);
	return version;
}

export async function importCredential(credential: CredentialFixture) {
	await n8nCli([
		'import:credentials',
		`--input=${writeWorkFile(`credential-${credential.id}.json`, [credential])}`,
	]);
}

export async function importWorkflow(workflow: WorkflowFixture) {
	await n8nCli([
		'import:workflow',
		`--input=${writeWorkFile(`workflow-${workflow.id}.json`, [workflow])}`,
	]);
}

export async function executeWorkflow(workflow: WorkflowFixture): Promise<IRun> {
	await importWorkflow(workflow);

	let stdout: string;
	try {
		stdout = await n8nCli(['execute', `--id=${workflow.id}`, '--rawOutput']);
	} catch (error) {
		stdout = (error as { stdout?: string }).stdout ?? '';
		if (!/^\{/m.test(stdout)) throw error;
	}

	const start = stdout.search(/^\{/m);
	const end = stdout.indexOf('\n}', start) + 2;
	return JSON.parse(stdout.slice(start, end)) as IRun;
}

export function nodeOutput(run: IRun, nodeName: string): IDataObject[] {
	const items = run.data.resultData.runData[nodeName]?.[0]?.data?.main[0] ?? [];
	return items.map((item) => item.json);
}

export function nodeError(run: IRun, nodeName: string) {
	return run.data.resultData.runData[nodeName]?.[0]?.error;
}
