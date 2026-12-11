// End-to-end coverage for the votes list filters and the vote-detail view
// toggle. Cypress fails a test on any uncaught application exception by default,
// so the repeated list/scale toggling below doubles as a cheap regression signal
// for the animation-cleanup (memory-leak) fixes.

const readVoteIds = ($cells: JQuery<HTMLElement>): string[] =>
	Cypress._.map($cells.toArray(), (el) => el.innerText.trim());

describe("votes list and detail", () => {
	it("renders vote rows and changes the result set when a category filter is applied", () => {
		cy.visit("/votes");
		cy.get('[data-test="vote-row"]').should("have.length.greaterThan", 0);

		// The filter form must expose the category field under the exact name the
		// loader reads (`categoryId`) — this name mismatch was the original
		// silently-unfiltered bug.
		cy.get('#VoteSearchForm select[name="categoryId"]').should("exist");

		cy.get('[data-test="vote-id"]').then(($before) => {
			const before = readVoteIds($before);

			// This <select> is a React-controlled component that reverts values set
			// by Cypress's async command chain before the form can be submitted. So
			// we set the value and submit synchronously in one tick: pick the
			// Senate-only "Nomination" category (its filtered set is non-empty and
			// differs from the mixed-category default listing), set the value via
			// the prototype's native setter, then submit the real form button.
			cy.get("#VoteSearchForm").then(($form) => {
				const form = $form[0] as HTMLFormElement;
				const select = form.querySelector<HTMLSelectElement>('select[name="categoryId"]');
				const option = [...(select?.options ?? [])].find((o) => o.text === "Nomination");
				expect(select, "categoryId select").to.exist;
				expect(option, "Nomination option").to.exist;
				const view = form.ownerDocument.defaultView as Window & typeof globalThis;
				const setter = Object.getOwnPropertyDescriptor(
					view.HTMLSelectElement.prototype,
					"value",
				)?.set;
				setter?.call(select, option?.value);
				form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
			});

			// A non-empty numeric categoryId proves the filter field was submitted —
			// this is the regression lock for the silently-empty category filter.
			cy.location("search").should("match", /categoryId=\d+/);
			cy.get('[data-test="vote-row"]').should("have.length.greaterThan", 0);
			cy.get('[data-test="vote-id"]').then(($after) => {
				expect(readVoteIds($after)).to.not.deep.equal(before);
			});
		});
	});

	it("narrows the list with a partial bill-name search", () => {
		cy.visit("/votes");

		cy.get('[data-test="vote-row"]').then(($rows) => {
			const beforeCount = $rows.length;
			expect(beforeCount).to.be.greaterThan(0);

			cy.get('input[name="congressional_vote_id_LIKE"]').type("s100");
			cy.get('input[name="congressional_vote_id_LIKE"]').should("have.value", "s100");
			cy.get("#VoteSearchForm button[type=submit]").click();

			cy.location("search").should("contain", "congressional_vote_id_LIKE=s100");
			// The partial search must genuinely narrow the set...
			cy.get('[data-test="vote-row"]').should("have.length.lessThan", beforeCount);
			// ...and every remaining row must match the searched fragment.
			cy.get('[data-test="vote-id"]').each(($cell) => {
				expect($cell.text().toLowerCase()).to.contain("s100");
			});
		});
	});

	it("opens a vote detail via client-side link and toggles the list view without errors", () => {
		cy.visit("/votes");
		cy.get('[data-test="vote-row"]').should("have.length.greaterThan", 0);

		// Client-side navigation through the Remix <Link>.
		cy.get('[data-test="vote-link"]').first().click();
		cy.location("pathname").should("match", /\/votes\/\d+$/);

		// The scale view renders one or more animated canvases.
		cy.get("canvas").should("have.length.greaterThan", 0);

		// Party and state come from each senator's term on the vote's date.
		cy.get('[data-test="show-as-list"]').check();
		cy.get(".ballots-list").contains("td", /^D$/).should("exist");
		cy.get(".ballots-list").contains("td", /^CA$/).should("exist");
		cy.get('[data-test="show-as-list"]').uncheck();

		// Toggle list <-> scale repeatedly; the canvases must return each cycle and
		// no uncaught exception may escape (Cypress fails the test if one does).
		for (let i = 0; i < 3; i++) {
			cy.get('[data-test="show-as-list"]').check();
			cy.get(".ballots-list").should("exist");
			cy.get("canvas").should("not.exist");

			cy.get('[data-test="show-as-list"]').uncheck();
			cy.get(".ballots-list").should("not.exist");
			cy.get("canvas").should("have.length.greaterThan", 0);
		}

		// Navigate back to the list.
		cy.go("back");
		cy.location("pathname").should("eq", "/votes");
		cy.get('[data-test="vote-row"]').should("have.length.greaterThan", 0);
	});
});
