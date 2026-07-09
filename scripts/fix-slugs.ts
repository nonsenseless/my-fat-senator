// One-off, idempotent repair for lookup-table slugs.
//
// The old Utilities.slugify only replaced the *first* space in a name, so
// multi-word values were stored with embedded spaces (e.g. "Motion Agreed to"
// -> "motion_agreed to"). Now that slugify replaces every whitespace run, this
// script re-slugs the affected rows so the persisted slug matches
// slugify(name) again — the invariant the get-or-create dedupe relies on.
//
// Collisions (two names that slugify to the same value) are MERGED loudly: the
// lowest-id row is kept, referencing rows are repointed to it, and the duplicate
// is deleted. Everything runs in a single transaction, so the DB is left
// untouched if anything throws.
//
// Party and State are deliberately excluded: their `slug`/`shortName` columns
// hold display abbreviations ("R", "WI") that the Remix app renders directly
// (party.slug.toUpperCase(), state.shortName), NOT slugify(name). Re-slugging
// them to slugify("Republican")/slugify("Tennessee") would corrupt the UI.
//
// Run with ts-node; reads DATABASE_URL from the environment.
import { Prisma, PrismaClient } from '@prisma/client';

import { Utilities } from '../lib/services/utlilities';

const prisma = new PrismaClient();

interface LookupRow {
	id: number;
	name: string;
	slug: string;
}

interface LookupTableConfig {
	label: string;
	load: (tx: Prisma.TransactionClient) => Promise<LookupRow[]>;
	/** Repoints referencing rows from one lookup id to another; returns the count moved. */
	repoint: (tx: Prisma.TransactionClient, fromId: number, toId: number) => Promise<number>;
	remove: (tx: Prisma.TransactionClient, id: number) => Promise<void>;
	setSlug: (tx: Prisma.TransactionClient, id: number, slug: string) => Promise<void>;
}

const TABLES: LookupTableConfig[] = [
	{
		label: 'BallotChoiceType',
		load: (tx) => tx.ballotChoiceType.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.ballot.updateMany({ where: { ballotChoiceTypeId: from }, data: { ballotChoiceTypeId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.ballotChoiceType.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.ballotChoiceType.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'CategoryType',
		load: (tx) => tx.categoryType.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { categoryId: from }, data: { categoryId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.categoryType.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.categoryType.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'Chamber',
		load: (tx) => tx.chamber.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { chamberId: from }, data: { chamberId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.chamber.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.chamber.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'CongressionalSession',
		load: (tx) => tx.congressionalSession.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { congressionalSessionId: from }, data: { congressionalSessionId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.congressionalSession.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.congressionalSession.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'RequiresType',
		load: (tx) => tx.requiresType.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { requiresTypeId: from }, data: { requiresTypeId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.requiresType.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.requiresType.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'ResultType',
		load: (tx) => tx.resultType.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { resultTypeId: from }, data: { resultTypeId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.resultType.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.resultType.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
	{
		label: 'VoteType',
		load: (tx) => tx.voteType.findMany({ select: { id: true, name: true, slug: true } }),
		repoint: (tx, from, to) =>
			tx.vote.updateMany({ where: { voteTypeId: from }, data: { voteTypeId: to } }).then((r) => r.count),
		remove: (tx, id) => tx.voteType.delete({ where: { id } }).then(() => undefined),
		setSlug: (tx, id, slug) => tx.voteType.update({ where: { id }, data: { slug } }).then(() => undefined),
	},
];

interface TableResult {
	table: string;
	total: number;
	merged: number;
	reslugged: number;
}

async function fixTable(tx: Prisma.TransactionClient, config: LookupTableConfig): Promise<TableResult> {
	const rows = await config.load(tx);

	// Group rows by the slug they *should* have.
	const groups = new Map<string, LookupRow[]>();
	for (const row of rows) {
		const desired = Utilities.slugify(row.name);
		const group = groups.get(desired) ?? [];
		group.push(row);
		groups.set(desired, group);
	}

	let merged = 0;
	const survivors: { id: number; desired: string; current: string }[] = [];

	for (const [desired, group] of groups) {
		group.sort((a, b) => a.id - b.id);
		const keeper = group[0];

		for (const loser of group.slice(1)) {
			const moved = await config.repoint(tx, loser.id, keeper.id);
			await config.remove(tx, loser.id);
			merged += 1;
			console.log(
				`[${config.label}] MERGED #${loser.id} "${loser.name}" (slug "${loser.slug}") ` +
					`into #${keeper.id} "${keeper.name}"; repointed ${moved} referencing row(s).`,
			);
		}

		survivors.push({ id: keeper.id, desired, current: keeper.slug });
	}

	// Two-pass update (temp slug then final) so we never transiently collide on
	// the unique slug index while shifting values around.
	const toChange = survivors.filter((s) => s.current !== s.desired);
	for (const change of toChange) {
		await config.setSlug(tx, change.id, `__fixslugs_tmp_${change.id}__`);
	}
	for (const change of toChange) {
		await config.setSlug(tx, change.id, change.desired);
		console.log(`[${config.label}] re-slugged #${change.id} -> "${change.desired}" (was "${change.current}").`);
	}

	return { table: config.label, total: rows.length, merged, reslugged: toChange.length };
}

async function main() {
	const results = await prisma.$transaction(
		async (tx) => {
			const out: TableResult[] = [];
			for (const config of TABLES) {
				out.push(await fixTable(tx, config));
			}
			return out;
		},
		{ maxWait: 10000, timeout: 60000 },
	);

	console.log('\n=== fix-slugs summary ===');
	let totalMerged = 0;
	let totalReslugged = 0;
	for (const result of results) {
		console.log(
			`${result.table}: ${result.total} rows, ${result.reslugged} re-slugged, ${result.merged} merged.`,
		);
		totalMerged += result.merged;
		totalReslugged += result.reslugged;
	}
	console.log(`TOTAL: ${totalReslugged} re-slugged, ${totalMerged} merged.`);
	console.log('Note: Party and State intentionally skipped (their slug/shortName are display abbreviations).');
}

main()
	.catch((error) => {
		console.error(error);
		process.exit(1);
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
