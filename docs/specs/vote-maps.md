# Vote maps, legislator pages and territories

Status: draft, 2026-12-10.

Goal: every vote links to the legislators who cast it and to their voting history. Users build,
save and share their own Senate vote maps. A box beside the scale shows the people Congress does
not represent.

## Scope

In scope: the Senate. Out of scope: custom House maps (state-population weighting misstates House
members, and House turnover is too irregular to model now), and the www landing page with its
click-through to the app subdomain (deferred).

## Decisions

| Topic | Decision |
| --- | --- |
| Chamber | Senate only for custom maps. |
| Legislature | One token per seat, held by the member serving on a chosen date. |
| Seat holders | In the editor, the token's popup shows a flip icon on the portrait that cycles through everyone who held the seat during that congress. |
| Choices | Yea, nay, present, not voting. A token left in the dock counts as not voting. |
| Territories | Every populated jurisdiction without voting senators (list below). Shown on real votes and custom maps alike. |
| Sharing | Custom maps and real votes. |
| Auth | Email magic link sent through Resend, valid one hour, single use. |
| Anonymous maps | Live 24 hours behind a short link, then purged. Signing up claims them. |

## Territories

DC and the inhabited territories. The nine uninhabited Minor Outlying Islands have no permanent
population and so no token.

| Jurisdiction | Code | 2010 | 2020 |
| --- | --- | ---: | ---: |
| District of Columbia | DC | (in data) | (in data) |
| Puerto Rico | PR | 3,725,789 | 3,285,874 |
| Guam | GU | 159,358 | 153,836 |
| U.S. Virgin Islands | VI | 106,405 | 87,146 |
| American Samoa | AS | 55,519 | 49,710 |
| Northern Mariana Islands | MP | 53,883 | 47,329 |

Check the figures against census.gov (Island Areas counts) before seeding. Territory tokens use
the same radius scale as senators so sizes compare across the scale and the box. They never tilt
the beam.

## Data model

- `State.kind`: `state | district | territory`. The territory box shows every row that is not a
  `state`. Territory populations go in `StateCensus` like any state.
- `SenateSeat { id, stateId, class (1|2|3) }`, unique on `(stateId, class)`.
- `Term { legislatorId, chamberId, stateId, partyId, senateSeatId?, startDate, endDate }`.
  Party and state move onto the term, which settles the TODO on `Legislator`.
- `Vote.votedAt`: the vote JSON's `date`, now dropped by the importer.
- `VoteMap { id, code (unique), name, description, congressionalSessionId, asOfDate,
  sourceVoteId?, ownerId?, editTokenHash, expiresAt?, createdAt, updatedAt }`.
- `VoteMapBallot { voteMapId, senateSeatId, legislatorId?, ballotChoiceTypeId }`, unique on
  `(voteMapId, senateSeatId)`. A choice belongs to the seat, so flipping the holder keeps it. A
  null `legislatorId` marks a vacant seat.
- `User { id, email (unique), createdAt }`.
- `MagicLinkToken { tokenHash, email, expiresAt, usedAt? }`.

Term data source: congress.gov terms carry only start and end years and no Senate class, which
cannot answer "who held this seat on this date". Import terms from the public-domain
`unitedstates/congress-legislators` dataset, which has exact dates, state, class and party per
term, keyed by bioguide id.

Census: every congress in scope needs a census link. Rule: a congress uses the latest decennial
census whose apportionment had taken effect when it convened (113th–117th use 2010; 118th onward
use 2020). Today only two sessions are linked.

## How data reaches the animation

```
loader ──► VoteScene {
             legislature: { congressionalSessionId, asOfDate, censusId }
             tokens: SeatToken[]           // one per seat; choiceSlug may be 'unassigned'
             territories: TerritoryView[]
             totalPopulation               // states + DC + territories
             mode: 'replay' | 'edit'
           }
        ──► <VoteStage scene onChange?>
              ├─ Dock          (edit only, left of the scale)
              ├─ NayYeaScale
              ├─ Piles         (present, not voting)
              └─ TerritoryBox  (right of the scale)
                    └─ physics engine: a projection of state, never its owner
```

`SeatToken` extends today's `BallotView` with `seatId` and `holders` (every legislator who held
the seat that congress, for the flip control). Replay mode leaves `holders` empty. A vacant seat's
token has no legislator.

Three loaders build a scene, through one service in `lib/services/vote-scene.ts` that takes over
`toView` and the census lookup from `votes.$id.tsx`:

- `votes.$id`: the vote's ballots, as of `votedAt`.
- `maps.$code`: the saved map's seat rows.
- `maps.new?session=&date=&from=voteId`: seat holders on `date`, every choice `unassigned`, or
  copied from the source vote.

A saved map stores only seats, holders and choices. Portraits and populations are always rebuilt,
never frozen into saved data.

In edit mode a reducer, `Record<seatId, { legislatorId, choice }>`, is the source of truth. A drop
sends `setChoice`, a flip sends `setHolder`, and the engine syncs only the changed body instead of
reseeding the scene.

## Phases

Estimates come from the task list where it gave them.

1. **Term data.** Import terms, build `SenateSeat`, add `Vote.votedAt`, link every in-scope
   congress to its census. Unlocks phases 3, 4 and 8.
2. **Territory data.** Add `State.kind`, seed territory rows and populations.
3. **Legislator history page** (`legislators.$id`). Seats held, ballots cast (paginated), and a
   bio if congress.gov has one. Votes link here from every token and list row.
4. **Popup v2** (4–6 h). Click pins the popup (hover alone cannot hold a link, and fails on
   touch). Links to the profile. Recent votes load with `useFetcher` from a resource route that
   reuses phase 3's query. In edit mode it adds the flip control.
5. **Scene refactor and territory box.** Introduce `VoteScene` and `VoteStage`. Generalize the
   token from `BallotView` to anything with a weight, an image and a label. Render territories with
   the pile engine. Lay them out simply; phase 6 owns layout.
6. **Stage layout.** Placeholder: dock, scale, piles and territory box at every width. Needs its
   own design pass.
7. **Scaling v2.** Read the scaling references first, then evaluate matter.js: a hinged beam with
   real torque, stacking bodies, and drag through `MouseConstraint`. The editor needs bodies that
   change sides, get picked up, and resettle when the beam moves. The current engine freezes
   landed bodies and reseeds on every change.
8. **Choose Your Own Ballot** (8–16 h). Pick a congress and a date, optionally load a real vote,
   drag seat tokens from the dock onto yea, nay or present, flip holders, name and describe the
   map.
9. **Sharing** (4–8 h). Custom maps: save to a 7-character code at `/m/:code`. Anonymous maps get
   `expiresAt = now + 24h` and an edit token in a cookie. Real votes: a copy-link control and Open
   Graph tags carrying the tally. Both get the same share UI.
10. **Auth** (8–16 h). Magic link by email. Store only the token hash; the link works once and
    expires in one hour. A cookie session follows. Signing in claims every map whose edit token the
    browser holds: sets `ownerId`, clears `expiresAt`.
11. **My Ballots** (4 h). List, rename, edit and delete your maps.

Dependencies: 3 needs 1; 4 needs 3; 5 needs 2; 7 needs 5; 8 needs 1, 4 and 7; 9's custom-map half
needs 8, its real-vote half needs nothing; 10 stands alone; 11 needs 9 and 10.

## Purge

Every read filters on `expiresAt > now`, so a map expires exactly on time whatever the job does.
The job deletes expired maps and their ballots, at server start and hourly in process. That suits
a single Fly machine on SQLite. If the app ever runs more than one machine, move the job to a
scheduled Fly machine.

## Settled details

- **Vacant seats.** A seat empty on the chosen date gets a placeholder token: a vacant-seat image
  carrying the state's weight. It starts in the dock and takes a vote like any token. The flip
  control still cycles through that congress's holders.
- **Default date.** The day the congress convened.
- **Email provider.** Resend.
- **Share image.** Phase 9 ships title and tally text in the Open Graph tags. A rendered image of
  the scale is a later phase.
- **Edits after sharing.** One code per map. The short link always shows the latest version, so
  there is no version table.
