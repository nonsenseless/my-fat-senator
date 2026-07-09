import { Utilities } from '../services/utlilities';

/**
 * Minimal shape shared by every lookup row. Prisma model rows (Party, Chamber,
 * ResultType, ...) are all structurally assignable to this.
 */
export interface ILookupRow {
	id: number;
	name: string;
}

/**
 * Generic in-memory get-or-create for the small lookup tables (party, state,
 * chamber, category, result-type, ...). Replaces the near-identical
 * findFirst/upsert dance that used to be copy-pasted into each model file, and
 * adds a cache so a full import resolves every lookup from memory after a single
 * table scan instead of one round trip per vote.
 *
 * Rows are keyed by `slugify(name)`, which is the same value the underlying
 * unique `slug`/`shortName` column stores. Keying on the recomputed slug (rather
 * than the persisted one) keeps matching correct even for rows whose stored slug
 * predates the slugify fix — see scripts/fix-slugs.ts, which reconciles the
 * persisted values.
 */
export class LookupCache<TRow extends ILookupRow> {
	private readonly cache = new Map<string, TRow>();
	private loading: Promise<void> | null = null;
	private loaded = false;

	constructor(
		private readonly loader: () => Promise<TRow[]>,
		private readonly creator: (name: string, slug: string) => Promise<TRow>,
	) {}

	/**
	 * Loads every row into memory. Safe to call repeatedly and concurrently — the
	 * first call performs the scan and later callers await the same promise.
	 */
	public async preload(): Promise<void> {
		if (this.loaded) {
			return;
		}
		if (!this.loading) {
			this.loading = this.loader().then((rows) => {
				this.cache.clear();
				for (const row of rows) {
					this.cache.set(Utilities.slugify(row.name), row);
				}
				this.loaded = true;
			});
		}
		await this.loading;
	}

	/**
	 * Returns the cached row for `value`, creating (and caching) it if absent.
	 */
	public async getOrCreate(value: string): Promise<TRow> {
		await this.preload();
		const slug = Utilities.slugify(value);
		const cached = this.cache.get(slug);
		if (cached) {
			return cached;
		}
		const created = await this.creator(value, slug);
		this.cache.set(slug, created);
		return created;
	}
}
