import 'dotenv/config';
import { buildImporter } from '@my-fat-senator/lib';
import { buildTermImportService, downloadUpstream, termSourceDirectory } from '@my-fat-senator/lib/services/term-import';
import { PrismaClient } from '@prisma/client';
import minimist from 'minimist';

import { buildLegislatorImportService } from './services/legislator-import.service';

const args = minimist(process.argv.slice(2));
console.log("Starting importer");
console.log("Args: ", args);

const config = {
	TargetDirectory: args["source"] || "/Users/nym/code/congress/data",
	// `--no-download` re-reads the legislator files already in the source directory.
	Download: args["download"] !== false,
}

const importTerms = async () => {
	const directory = termSourceDirectory(config.TargetDirectory);
	if (config.Download) {
		await downloadUpstream(directory);
	}
	const result = await buildTermImportService(prisma).importTerms(directory, config.TargetDirectory);
	const { version, failed, ...counts } = result;
	console.log(`congress-legislators version read: ${JSON.stringify(version)}`);
	console.log("Term import:", counts);
	console.log(`${failed.length} senators failed:`);
	failed.forEach(({ name, error }) => console.log(`  ${name}: ${error}`));
};

const prisma = new PrismaClient({
	log: ['query', 'info', 'warn', 'error']
});
prisma.$connect();


switch (args["command"]) {
	case "votes":
		buildImporter(prisma).import(config["TargetDirectory"]);
		break;
	case "terms":
		importTerms().catch(console.error);
		break;
	case "legislators":
		buildLegislatorImportService(prisma).importLegislators(118).catch(console.error);
		break;
	case "process-depictions":
		buildLegislatorImportService(prisma).processCongressionalLegislatorRecords().catch(console.error);
		break;
	default:
		console.error("Unrecognized command.");
		break;
}


