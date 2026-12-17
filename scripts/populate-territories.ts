// One-off data-population script for the jurisdictions without voting senators:
// marks DC as a district and creates the five inhabited territories with their
// 2010 and 2020 census populations. Idempotent: rerunning it upserts the same
// rows and rewrites the same figures. Run after populate-census-data.ts, which
// creates the 2010/2020 Census rows and DC's population:
//
//   DATABASE_URL=file:/path/to/data.db npx ts-node scripts/populate-territories.ts
//
// Sources (U.S. Census Bureau, checked December 2026):
// - Puerto Rico, Table 2 of the apportionment results:
//   https://www2.census.gov/programs-surveys/decennial/tables/2010/2010-apportionment/apport2010-table2.pdf
//   https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/apportionment-2020-table02.pdf
// - Island Areas, the 2020 count press releases, which also give the 2010 count:
//   https://www.census.gov/newsroom/press-releases/2021/2020-census-guam.html
//   https://www.census.gov/newsroom/press-releases/2021/2020-census-us-virgin-islands.html
//   https://www.census.gov/newsroom/press-releases/2021/2020-census-american-samoa.html
//   https://www.census.gov/newsroom/press-releases/2021/2020-census-cnmi.html
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// Values of State.kind other than the "state" default.
const DISTRICT = 'district'
const TERRITORY = 'territory'

const territories = [
	{ name: 'Puerto Rico', shortName: 'PR', populations: { 2010: 3725789, 2020: 3285874 } },
	{ name: 'Guam', shortName: 'GU', populations: { 2010: 159358, 2020: 153836 } },
	{ name: 'U.S. Virgin Islands', shortName: 'VI', populations: { 2010: 106405, 2020: 87146 } },
	{ name: 'American Samoa', shortName: 'AS', populations: { 2010: 55519, 2020: 49710 } },
	{ name: 'Northern Mariana Islands', shortName: 'MP', populations: { 2010: 53883, 2020: 47329 } },
]

const censusYears = [2010, 2020] as const

async function main() {
	await prisma.$transaction(async (tx) => {
		const censuses = await tx.census.findMany({ where: { year: { in: [...censusYears] } } })
		const censusIdByYear = new Map(censuses.map((census) => [census.year, census.id]))
		const missingYears = censusYears.filter((year) => !censusIdByYear.has(year))
		if (missingYears.length > 0) {
			throw new Error(`Census rows missing for ${missingYears.join(', ')}; run populate-census-data.ts first`)
		}

		// Throws if DC is absent: its population comes from populate-census-data.ts.
		await tx.state.update({ where: { shortName: 'DC' }, data: { kind: DISTRICT } })

		for (const territory of territories) {
			const state = await tx.state.upsert({
				where: { shortName: territory.shortName },
				update: { name: territory.name, kind: TERRITORY },
				create: { name: territory.name, shortName: territory.shortName, kind: TERRITORY },
			})
			for (const year of censusYears) {
				const censusId = censusIdByYear.get(year) as number
				const population = territory.populations[year]
				await tx.stateCensus.upsert({
					where: { censusId_stateId: { censusId, stateId: state.id } },
					update: { population },
					create: { censusId, stateId: state.id, population },
				})
			}
		}
	})
}

main()
	.catch((e) => {
		console.error(e)
		process.exit(1)
	})
	.finally(async () => await prisma.$disconnect())
