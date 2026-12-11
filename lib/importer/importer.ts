import * as fs from 'node:fs';

import { BallotService } from "@my-fat-senator/lib/models/ballot";
import { BallotChoiceTypeService } from "@my-fat-senator/lib/models/ballot-choice-type";
import { CategoryTypeService } from "@my-fat-senator/lib/models/category-type";
import { CensusService } from "@my-fat-senator/lib/models/census";
import { ChamberService } from "@my-fat-senator/lib/models/chamber";
import { CongressionalSessionService } from "@my-fat-senator/lib/models/congressional-session";
import { LegislatorService } from "@my-fat-senator/lib/models/legislator";
import { PartyService } from "@my-fat-senator/lib/models/party";
import { RequiresTypeService } from "@my-fat-senator/lib/models/requires-type";
import { ResultTypeService } from "@my-fat-senator/lib/models/result-type";
import { StateService } from "@my-fat-senator/lib/models/state";
import { TermService } from "@my-fat-senator/lib/models/term";
import { VoteService } from "@my-fat-senator/lib/models/vote";
import { VoteTypeService } from "@my-fat-senator/lib/models/vote-type";
import { PrismaClient } from '@prisma/client';

import { IImportError } from '../interfaces/import-error.interface';
import { FileService } from '../services/file';

export const buildImporter = (prisma: PrismaClient) : Importer => new Importer(buildVoteService(prisma));

export const buildVoteService = (prisma: PrismaClient): VoteService => {
	const ballotChoiceTypeService = new BallotChoiceTypeService(prisma);
	const categoryTypeService = new CategoryTypeService(prisma);
	const chamberService = new ChamberService(prisma);
	const congressionalSessionService = new CongressionalSessionService(prisma, new CensusService(prisma));
	const requiresTypeService = new RequiresTypeService(prisma);
	const resultTypeService = new ResultTypeService(prisma);
	const voteTypeService = new VoteTypeService(prisma);
	const stateService = new StateService(prisma);
	const partyService = new PartyService(prisma);
	const legislatorService = new LegislatorService(prisma, partyService, stateService);
	const ballotService = new BallotService(prisma, ballotChoiceTypeService, legislatorService);

	return new VoteService(
		prisma,
		ballotService, categoryTypeService, chamberService, congressionalSessionService,
		requiresTypeService, resultTypeService, voteTypeService, new TermService(prisma));
}

export class Importer {
	files: string[] = [];
	folders: string[] = [];
	errors: IImportError[] = []

	constructor(
		private voteService: VoteService
	){
	}

	private logError(path: string, error: unknown) {
		console.error(`Import error for ${path}:`, error);
		this.errors.push({
			path,
			error
		} as IImportError)
	}

	private readDir(path: string) : Promise<string[]>{
		return new Promise((resolve, reject) => {
			fs.readdir(path, null, (error, files: string[]) => {
				if (error) {
					return reject(error);
				}

				return resolve(files);
			})
		})
	}

	async import(directory: string): Promise<IImportError[]> {
		await this.walk(directory);

		this.status();
		const { created, votedAtBackfilled } = this.voteService.counts;
		console.log(`${created} votes created, ${votedAtBackfilled} existing votes given votedAt.`);
		const mismatches = [...this.voteService.mismatches.values()];
		console.log(`${mismatches.length} party/state mismatches between ballots and terms:`);
		for (const mismatch of mismatches) {
			console.log(
				`  legislator ${mismatch.legislatorId}: ballot ${mismatch.ballot}, term ${mismatch.term}, ` +
					`${mismatch.votes} votes (first ${mismatch.firstVoteId})`,
			);
		}
		console.log(`Encountered ${this.errors.length} errors:`);
		if (this.errors.length > 0) {
			console.log(this.errors.map((error) => error.path).join("\n"));
		}

		return this.errors;
	}

	private async walk(directory: string): Promise<void> {
		let entries: string[];
		try {
			entries = await this.readDir(directory);
		} catch (error) {
			this.logError(directory, error);
			return;
		}

		for (const entry of entries) {
			const path = directory + "/" + entry;

			try {
				if (FileService.isFile(path)) {
					this.files.push(path);
					await this.voteService.importVote(path);
					continue;
				}

				this.folders.push(path);
				await this.walk(path);
			} catch (error) {
				// Record the failure and keep going so one bad file/vote doesn't
				// abort the entire import.
				this.logError(path, error);
			}
		}
	}

	status() {
		console.log(`${this.files.length} files read\t\t${this.folders.length} folders read. ${this.errors.length} errors.`);
	}

}
