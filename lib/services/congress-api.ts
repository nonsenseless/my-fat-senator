import { ICongressMember, ICongressMembersResponse, ICongressRequestParameters } from "../interfaces";

import { HttpService } from "./http.service";

export class CongressionalAPIService {
	private http: HttpService;
	private apiKey: string;

	defaultOffset = 0;
	maxResponseCount = 250;
	format = `format=json`;

	constructor() {
		if (!process.env.CONGRESS_API_KEY) {
			throw new Error("No Congress API key found.");
		}
		this.apiKey = process.env.CONGRESS_API_KEY;
		this.http = new HttpService("https://api.congress.gov/v3");
	}

	buildQueryParams = (parameters: ICongressRequestParameters): string => {
		const apiKey = `api_key=${this.apiKey}`;
		const format = parameters.format ? `format=${parameters.format}` : this.format;
		const offset = parameters.offset ? `offset=${parameters.offset}` : `offset=${this.defaultOffset}`;
		const limit = parameters.limit ? `limit=${parameters.limit}` : `limit=${this.maxResponseCount}`;

		return "?" + [apiKey, format, offset, limit].join("&");
	}

	/**
	 * Rebuilds a pagination `next` URL with exactly one api_key. The Congress.gov
	 * API echoes the api_key back inside `next`, so blindly appending our key
	 * produced a duplicate `api_key` param; here we drop whatever is present and
	 * set ours once. Returns an absolute URL (axios leaves the client base URL
	 * untouched for absolute URLs, avoiding a doubled `/v3` path segment).
	 */
	private buildNextUrl = (next?: string): string | null => {
		if (!next) {
			return null;
		}
		const url = new URL(next);
		url.searchParams.set("api_key", this.apiKey);
		return url.toString();
	}

	/**
	 * Retrieves the list of members of a given congressional session. If no limit is supplied, will attempt to fetch entire data set in chunks of 250.
	 * - from https://api.congress.gov/#/member/congress_list2
	 * @param parameters
	 */
	getMembersOfCongress = async (parameters: ICongressRequestParameters): Promise<ICongressMember[]> => {
		const congressNumber = parameters.congressNumber;
		const identifier = `congress-${congressNumber}`;

		const members: ICongressMember[] = [];
		let next: string | null = `/member/congress/${congressNumber}${this.buildQueryParams(parameters)}`;

		while (next) {
			const response = await this.http.get<ICongressMembersResponse>(next, { identifier });

			if (response?.members?.length) {
				members.push(...response.members);
			}

			next = this.buildNextUrl(response?.pagination?.next);
		}

		console.log(`Record Count: ${members.length}`);

		return members;
	}
}
