// A throwaway SQLite database with every migration applied, for tests that need
// real Prisma queries. Each call makes its own file, so test files can run in
// parallel.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { PrismaClient } from '@prisma/client';

const REPO_ROOT = path.resolve(__dirname, '../..');
const PRISMA_CLI = path.join(REPO_ROOT, 'node_modules/.bin/prisma');
const SCHEMA = path.join(REPO_ROOT, 'lib/prisma/schema.prisma');

export interface ITestDatabase {
	url: string;
	prisma: PrismaClient;
	directory: string;
	dispose: () => Promise<void>;
}

export const createTestDatabase = (): ITestDatabase => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mfs-test-'));
	const url = `file:${path.join(directory, 'test.db')}`;
	execFileSync(PRISMA_CLI, ['migrate', 'deploy', '--schema', SCHEMA], {
		env: { ...process.env, DATABASE_URL: url },
		stdio: 'ignore',
	});
	const prisma = new PrismaClient({ datasources: { db: { url } } });
	return {
		url,
		prisma,
		directory,
		dispose: async () => {
			await prisma.$disconnect();
			fs.rmSync(directory, { recursive: true, force: true });
		},
	};
};
