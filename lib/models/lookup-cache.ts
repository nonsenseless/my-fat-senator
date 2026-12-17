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
 *
 * Party and State are the exception: their `slug`/`shortName` hold the letters
 * the vote files use ("R", "WI") while `name` holds the full name, so they pass
 * a `key` that matches on the stored abbreviation instead.
 */
export interface ILookupKey<TRow> {
	/** The key a stored row is cached under. */
	ofRow: (row: TRow) => string;
	/** The key an incoming value looks up, and the slug a new row is created with. */
	ofValue: (value: string) => string;
}

/**
 * Vote files hyphenate some values ("veto-override") whose stored rows are
 * spaced ("Veto Override"), so a hyphen keys like a space.
 */
const lookupSlug = (value: string) => Utilities.slugify(value.replace(/-/g, ' '));

const slugKey: ILookupKey<ILookupRow> = {
	ofRow: (row) => lookupSlug(row.name),
	ofValue: lookupSlug,
};

export class LookupCache<TRow extends ILookupRow> {
	private readonly cache = new Map<string, TRow>();
	private loading: Promise<void> | null = null;
	private loaded = false;

	constructor(
		private readonly loader: () => Promise<TRow[]>,
		private readonly creator: (name: string, slug: string) => Promise<TRow>,
		private readonly key: ILookupKey<TRow> = slugKey,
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
					this.cache.set(this.key.ofRow(row), row);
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
		const slug = this.key.ofValue(value);
		const cached = this.cache.get(slug);
		if (cached) {
			return cached;
		}
		const created = await this.creator(value, slug);
		this.cache.set(slug, created);
		return created;
	}
}
