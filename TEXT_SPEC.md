# Text spec

Voice: dry, specific, a bit mean, never cringe. No memes, no emoji, no exclamation marks. No paragraphs.
Every line is caused by a real sim event. Players are referred to by handle; avoid gendered pronouns for players
(use the handle, "they", or rephrase). Examples of the level wanted:
- "kozmo is first in. Again."
- "Your shot-caller says 'play slow'. Nobody plays slow."
- Scout note: "Aims like a cheat report. Has never thrown a smoke on purpose."

## Captions (`src/engine/text/captionTemplates.ts`)
One line under the live map, at most ~60 characters after filling. `us` = the user's team, `them` = the opponent.
Templates are filled with `{slot}`; a template whose slot is missing is skipped. The picker never repeats an
exact rendered line while it is in memory (20,000 lines), so many variants per key matter.

| key | when | slots |
|---|---|---|
| buy.pistol | pistol round starts | half (first/second), score |
| buy.eco.us / buy.eco.them | a side saves | score, tag |
| buy.force.us / buy.force.them | a side force-buys | score, tag |
| buy.bonus.us | we play the bonus round | score, tag |
| call.timeout.us / call.timeout.them | a timeout was just called | tag, score |
| call.slow / call.fast | user live call changed pace | (none) |
| open.rush.us / open.rush.them | rush opening | site, tag |
| open.exec.us / open.exec.them | full execute | site, lane, tag |
| open.split.us / open.split.them | split | site |
| open.fake.us / open.fake.them | fake one site, hit the other | fake, site |
| open.default.us / open.default.them | slow default | site |
| open.any.us / open.any.them | fallback opening | site, score |
| kill.first.us / kill.first.them | first kill of the round | killer, victim, zone |
| gag.firstIn | same player of ours opens for the 3rd+ time this map | killer, n, nth |
| kill.trade.us / kill.trade.them | a trade | killer, victim, zone |
| kill.multi.us / kill.multi.them | 3rd or 4th kill for one player | killer, n, victim, zone |
| kill.ace.us / kill.ace.them | five kills | killer |
| kill.plain.us / kill.plain.them | an ordinary kill | killer, victim, zone |
| state.numbers | numbers update | a (ours alive), b (theirs alive) |
| clutch.start.us / clutch.start.them | one left vs n | name, n |
| plant.us / plant.them | spike planted | site, planter |
| defuse.us / defuse.them | defused | name |
| call.save.us / call.save.them | a side gives up the round to save | (none) |
| call.rotate.us | our caller rotates the attack | site |
| util.trap.us / util.trap.them | a trap catches someone (us = our trap caught them) | victim |
| util.mollyKill.us / util.mollyKill.them | a molly finishes someone | killer, victim, zone |
| end.win.elim / end.loss.elim | round over by eliminations | score, tag |
| end.win.spike / end.loss.spike | spike detonated | score, tag, site |
| end.win.defuse / end.loss.defuse | defused | score, tag |
| end.win.time / end.loss.time | clock ran out | score, tag |
| end.flawless.us / end.flawless.them | won with all five alive | score |
| end.clutch.us / end.clutch.them | clutch won | name, n (players beaten), score |
| end.eco.us / end.eco.them | eco round won | score, tag |
| gag.pistolTilt | our pistol-tilt player just lost a pistol | name, count, score |
| streak.us / streak.them | 4+ rounds in a row | n, score |
| match.point.us / match.point.them | 12 rounds | score, tag |
| fact.start | fallback opening line when flavour lines are used up | n, map, score, tag, mybuy, theirbuy |
| fact.end | fallback end line | n, map, score, winner, firstname, kills, secs |

## Feed (`src/engine/text/feedTemplates.ts`)
One line, at most 90 characters after filling. Three are visible on Home.

| key | slots |
|---|---|
| userWin / userLoss | opp, score, comp, maps |
| rivalWin / rivalLoss | rival, opp, comp |
| rivalSigns | rival, player, out |
| promoted / relegated | org, tier |
| champion | org, event |
| qualified | org, event, pay |
| qualifierWon | org, event |
| eventStart | event, teams |
| invited | event |
| partnerGained / partnerLost | org |
| chQualified | org |
| inviteWon | org |
| notEligible | org |
| pointsLost | org, pts |
| patch | season, buffs, nerfs |
| transfer | player, from, to, fee |
| playerRetires | player |
| scoutFound / scoutRare | scout, player, region |
| scoutAgain | scout, player |
| rivalWatching | org, player |
| prospectLost | org, player |
| sponsorMet | sponsor, bonus |
| sponsorFailed | sponsor |
| broke | money |
| rankedWin / rankedLoss | rr, rank, k, d, a, map |
| rankUp / rankDown | rank |
| placementDone | rank |
| immortal3 | (none) |
| trainDone | stat, gain |
| contactAdded | player |
| pugPlayed | player, result |
| tryoutDone | org, player |
| teamFormed | org |
| retired | player |
| coachHired | player |
| skinDrop | skin, set |
| staffHired | name, role |
| facilityBuilt | facility, level |
| signed | player, wage |
| released | player |
| absent | player |
| backerSigned | org, name |
| backerMet | name, pay |
| backerMissed / backerDrops | name |
| windowOpens / windowShuts | n (weeks) |
| tooYoung | player, event, n (days) |
| starterWalks | player |
| dropSoldOut / dropLeft | n, bonus |

## Drama cards (`src/engine/events/*.ts`)
A card is a portrait monogram, one sentence, two or three buttons. Each button shows its effects as chips
(`chip('morale', -4)` renders "morale −4") and the chips are applied exactly as shown.
Supported chip kinds: morale, teamMorale, form, fatigue, fame, wage, chem, money, fans, rep, energy, rr, stat.
Supported actions: none, release, resign, sell, raise, refusePoach, signSponsor, bench, friend, unfriend,
addContact, reveal, skipCups, joinCups, bootcamp, and for the business (round 6): backerSign, backerDecline, goalTime,
dropClause. A `terms` chip only states a condition; the action applies it.
