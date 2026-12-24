// Feed templates. Keys and slots are documented in TEXT_SPEC.md.
// One line, at most 90 characters after filling. Slot notes:
// - rankedWin/rankedLoss {rr} is the absolute RR change (solo.ts passes Math.abs(delta)).
// - pugPlayed {result} is 'won' or 'lost'; tryoutDone {player} is the contact made there (or 'nobody').
// - trainDone {stat} is the drill name ("Aim trainer"), {gain} a decimal.
// - broke {money} is the (negative) balance; patch {buffs}/{nerfs} are comma-separated agent names.
export const FEED: Record<string, string[]> = {
  // ------------------------------------------------------------------ your matches
  userWin: [
    'Beat {opp} {score} in {comp}. Maps: {maps}.',
    '{opp} beaten {score} ({maps}). {comp} goes on.',
    'Win over {opp}, {score}, in {comp}.',
    '{score} over {opp} in {comp}. {maps}.',
  ],
  userLoss: [
    'Lost {score} to {opp} in {comp}. Maps: {maps}.',
    '{opp} win {score} ({maps}). Review at ten.',
    'Beaten by {opp}, {score}, in {comp}.',
    '{score} to {opp} in {comp}. The bus home is quiet.',
  ],
  // ------------------------------------------------------------------ the rival
  rivalWin: [
    '{rival} beat {opp}. Ilse Brandt will mention it.',
    '{rival} win again, this time over {opp}.',
    '{rival} get past {opp} in {comp}.',
  ],
  rivalLoss: [
    '{rival} lose to {opp}. Somebody in your chat has screenshots.',
    '{opp} beat {rival}. Quietly satisfying.',
    '{rival} drop one to {opp} in {comp}.',
  ],
  rivalSigns: [
    '{rival} sign {player} and drop {out}. Keeping pace, as usual.',
    '{player} joins {rival}. {out} finds out from the announcement.',
    '{rival} swap {out} for {player}.',
  ],
  // ------------------------------------------------------------------ ladder and circuit
  promoted: [
    '{org} go up to {tier}.',
    '{org} promoted to {tier}.',
    '{org} climb into {tier}. New opponents, same problems.',
  ],
  relegated: [
    '{org} drop to {tier}.',
    '{org} relegated to {tier}.',
    '{org} go down to {tier}. Nobody wants to talk about it.',
  ],
  champion: [
    '{org} win {event}.',
    '{event} goes to {org}.',
    '{org} lift the {event} trophy.',
  ],
  qualified: [
    '{org} qualify for {event}. ${pay} for turning up.',
    '{org} are into {event}, and ${pay} richer.',
    '{event}: {org} make it. Appearance money: ${pay}.',
  ],
  qualifierWon: [
    '{org} come through {event}.',
    '{org} qualify out of {event}.',
    '{event} done. {org} are through.',
  ],
  eventStart: [
    '{event} starts. {teams} teams, one trophy.',
    '{event} is on. {teams} teams in the draw.',
    '{teams} teams, {event}, and a lot of travel.',
  ],
  invited: [
    'Invited to {event}. Somebody noticed.',
    'The {event} invite arrives. Pack the mice.',
    '{event} wants you. The invitation is real.',
  ],
  partnerGained: [
    '{org} become a circuit partner. Guaranteed seats, guaranteed stipend.',
    '{org} get partnership. The stipend starts next week.',
    '{org} are a partner org now. The scene is slightly smaller at the top.',
  ],
  partnerLost: [
    '{org} lose partnership. Back to the open qualifiers.',
    '{org} drop out of the partner group.',
    'Partnership gone for {org}. The stipend stops.',
  ],
  chQualified: [
    '{org} finish top three in Challengers and earn open qualifier spots.',
    '{org} qualify from Challengers for the circuit qualifiers.',
    'Challengers top three: {org} make the cut.',
  ],
  inviteWon: [
    '{org} win Invite and go up to Challengers.',
    'Invite goes to {org}. Challengers next.',
    '{org} take the Invite title. A real league now.',
  ],
  notEligible: [
    '{org} won the spot but cannot take it: nobody has the rank for Contender.',
    '{org} are blocked from going up. Admins want peaked Immortal 3s.',
    'Eligibility says no to {org}. Rank requirements are not a suggestion.',
  ],
  pointsLost: [
    '{org} lose {pts} circuit points. Fewer than three of the core remain.',
    '{pts} circuit points gone for {org} after the roster change.',
    '{org} kept too few of the core. {pts} points wiped.',
  ],
  patch: [
    'Season {season} patch. Up: {buffs}. Down: {nerfs}.',
    'New patch for season {season}. Buffed {buffs}, nerfed {nerfs}.',
    'Season {season} patch notes: {nerfs} weaker, {buffs} stronger.',
  ],
  // ------------------------------------------------------------------ players and transfers
  transfer: [
    '{player} moves from {from} to {to} for ${fee}.',
    '{to} buy {player} from {from}. Fee: ${fee}.',
    '{from} sell {player} to {to} for ${fee}.',
  ],
  playerRetires: [
    '{player} retires. The mouse goes in a drawer.',
    '{player} calls it a career.',
    '{player} retires from competitive play.',
  ],
  signed: [
    '{player} signs for ${wage} a week.',
    '{player} is on the roster. ${wage} a week.',
    'Contract done: {player}, ${wage} a week.',
  ],
  released: [
    '{player} is released.',
    '{player} leaves the roster. The group chat gets smaller.',
    'Released: {player}.',
  ],
  // ------------------------------------------------------------------ scouting
  scoutFound: [
    '{scout} is back from {region} with a report on {player}.',
    '{scout} found {player} in {region}.',
    '{region} trip done. {scout} likes {player}.',
  ],
  scoutRare: [
    '{scout} found something rare in {region}: {player}.',
    '{scout} is back from {region} and will not stop talking about {player}.',
    'A rare one. {scout} found {player} in {region}.',
  ],
  scoutAgain: [
    '{scout} had a second look at {player}. The report is sharper.',
    '{scout} watched {player} again. Fewer question marks.',
    'Second report on {player} from {scout}.',
  ],
  rivalWatching: [
    '{org} have been watching {player} too.',
    '{player} has another admirer: {org}.',
    '{org} scouts were at {player}\'s last match.',
  ],
  prospectLost: [
    '{org} sign {player} first. The report goes in the bin.',
    '{player} signs for {org}. You waited too long.',
    '{org} get {player}. Slower is not safer.',
  ],
  // ------------------------------------------------------------------ money
  sponsorMet: [
    '{sponsor} target hit. ${bonus} bonus paid.',
    '{sponsor} pay the ${bonus} bonus. Target met.',
    'Target met for {sponsor}. ${bonus} lands.',
  ],
  sponsorFailed: [
    '{sponsor} target missed. They are not renewing.',
    '{sponsor} are disappointed, in writing.',
    'Missed the {sponsor} target. Reputation takes a dent.',
  ],
  broke: [
    'The account is at {money}. The bank has noticed.',
    'Overdrawn: {money}. Twelve weeks to fix it or the org folds.',
    'Balance {money}. Wages are due regardless.',
  ],
  // ------------------------------------------------------------------ solo stage
  rankedWin: [
    'Won on {map}, {k}/{d}/{a}. +{rr} RR, {rank}.',
    '{map} win. {k}/{d}/{a}, {rr} RR up. {rank}.',
    'Ranked win on {map}: {k} kills, {rr} RR. Now {rank}.',
    '{rank}, {rr} RR better off. {map}, {k}/{d}/{a}.',
  ],
  rankedLoss: [
    'Lost on {map}, {k}/{d}/{a}. {rr} RR gone. {rank}.',
    '{map} loss. {k}/{d}/{a}, minus {rr}. {rank}.',
    'Ranked loss on {map}. {rr} RR down, still {rank}.',
    '{k}/{d}/{a} on {map} and a loss. {rr} RR off. {rank}.',
  ],
  rankUp: [
    'Ranked up: {rank}.',
    '{rank}. The lobbies get harder from here.',
    'Up to {rank}. Nobody in the lobby congratulates you.',
  ],
  rankDown: [
    'Down to {rank}.',
    'Deranked to {rank}. It happens.',
    'Back in {rank}. Temporary, hopefully.',
  ],
  placementDone: [
    'Placed in {rank}.',
    'Placements done: {rank}. A start.',
    'The system says {rank}. The system has been wrong before.',
  ],
  immortal3: [
    'Immortal 3. Contender and Invite will take your calls now.',
    'Immortal 3 reached. The top divisions are open.',
    'Immortal 3. Every team in the ladder can see the rank now.',
  ],
  trainDone: [
    '{stat} session done. +{gain}.',
    '{stat} finished. It moved {gain}.',
    'Drill over: {stat}, +{gain}. Boring, effective.',
  ],
  contactAdded: [
    '{player} added you after the game.',
    'New contact: {player}.',
    '{player} sent a friend request. Accepted.',
  ],
  pugPlayed: [
    'Pick-up game with {player}: {result}.',
    'PUG {result}. {player} did most of the talking.',
    'Played a PUG and {result}. {player} was in it.',
  ],
  tryoutDone: [
    'Tryout at {org}. No spot, but {player} has your number now.',
    '{org} tryout done. They kept their five. You kept {player}.',
    'No offer from {org}. {player} from the tryout wants to play again.',
  ],
  teamFormed: [
    '{org} exists. Five players, one Discord, no money.',
    'You formed {org}. The Open ladder awaits.',
    '{org} is registered. Player-captain: you.',
  ],
  retired: [
    '{player} retires. The org is yours to run.',
    '{player} hangs up the mouse.',
    '{player} stops playing. The reactions agreed first.',
  ],
  coachHired: [
    '{player} is the coach now. Same voice, no mouse.',
    '{player} takes the clipboard.',
    'New coach: {player}. The team already knows the speeches.',
  ],
  // ------------------------------------------------------------------ org
  skinDrop: [
    'New skin: {skin}, from the {set} set.',
    '{skin} drops. One more piece of {set}.',
    '{skin} arrives. The {set} collection grows.',
  ],
  staffHired: [
    '{name} joins as {role}.',
    'New {role}: {name}.',
    '{name} signs on as {role}. Desk by the window.',
  ],
  facilityBuilt: [
    'Facility upgrade: {facility}, now level {level}.',
    'Level {level} {facility} done. The builders left a mess.',
    'The {facility} reaches level {level}.',
  ],
  absent: [
    '{player} is ill and misses the match. The bench gets a game.',
    '{player} calls in sick. Fatigue, the physio says, in a tone.',
    '{player} sits this one out. Burnt out, apparently.',
  ],
  scrim: [
    'Scrim with {opp}: {won} {score}. Nobody will remember the score.',
    'Scrimmed {opp}, {won} {score}. Both sides took notes.',
    '{opp} scrim, {won} {score}. It does not count, which is the point.',
  ],
  trialStart: [
    '{player} is in for a trial. Three sessions to show what the report missed.',
    'Trial starts for {player}. The scout report is about to be tested.',
  ],
  trialSession: [
    'Trial session {n} for {player}: rated {rating}. Learnt: {trait}.',
    '{player}, trial session {n}, {rating}. What it showed: {trait}.',
  ],
  trialPoached: [
    '{org} sign {player} in the middle of the trial. Should have been quicker.',
    '{player} takes an offer from {org} before the trial ends.',
  ],
  milestone: [
    'Milestone: {name}. {reward}.',
    '{name}. Someone in the office notices: {reward}.',
  ],
  styleShift: [
    '{org} have changed how they play. Old reviews are out of date.',
    '{org} look different lately. Someone rewrote the playbook.',
  ],
  poolNext: [
    'Next season the map pool changes: {oldmap} leaves, {newmap} comes in.',
    'Announced: {newmap} replaces {oldmap} in the pool next season.',
  ],
  poolNow: [
    '{newmap} is in the pool, {oldmap} is out. Every book on {newmap} starts thin.',
    'New season, new pool: {newmap} in, {oldmap} out.',
  ],
  loadAsk: [
    '{player} asks for a break. The load is showing.',
    '{player} is running on empty and says so.',
  ],
  loadBurnout: [
    '{player} is burnt out and steps away for {n} weeks.',
    'Burnout: {player} is out for {n} weeks.',
  ],
  loadWristWarn: [
    '{player} is icing a wrist after practice. Worth watching.',
    '{player} mentions a sore wrist. Rest would help.',
  ],
  loadWrist: [
    '{player} hurts a wrist and is out for {n} weeks.',
    'Wrist injury: {player} misses {n} weeks.',
  ],
  loadBack: [
    '{player} is back in the server.',
    '{player} is fit again.',
  ],
  playLearned: [
    '{who} brings a new play: {play}. Unfamiliar for now.',
    'New in the book from {who}: {play}.',
    '{who} draws up {play}. Nobody has run it yet.',
  ],
  // ------------------------------------------------------------------ round 6: the business
  backerSigned: [
    '{name} backs {org}. There is a budget now, and someone who reads it.',
    '{org} sign with {name}. Wages get paid. Questions get asked.',
    '{name} puts money into {org}, and a date next to it.',
  ],
  backerMet: [
    '{name} got what they asked for. ${pay} bonus paid.',
    'Target met. {name} pay ${pay} and set the next one.',
    '{name} are pleased, briefly. ${pay} lands.',
  ],
  backerMissed: [
    'Target missed. {name} say they are not angry, and list why.',
    '{name} wanted more by now. The next target is not optional.',
    'Missed what {name} asked for. Trust takes a dent.',
  ],
  backerDrops: [
    '{name} pull out. The team is on its own again.',
    'Two misses were enough for {name}. No more weekly money.',
    '{name} end the deal. The office plants go with them.',
  ],
  windowOpens: [
    'The transfer window opens. {n} weeks to buy, sell and be bought.',
    'Transfer window open for {n} weeks. Phones start ringing.',
    'Orgs can trade players again, for {n} weeks.',
  ],
  windowShuts: [
    'The transfer window shuts for {n} weeks. Free agents only.',
    'Window shut. No player changes org for {n} weeks.',
    'That is the window. The next one is {n} weeks away.',
  ],
  tooYoung: [
    '{player} is under 18 and sits out {event}. {n} days to go.',
    'Too young for {event}: {player} waits {n} more days.',
    '{event} checks birthdays. {player} is {n} days short.',
  ],
  starterWalks: [
    '{player} was promised a starting place, and leaves for nothing.',
    'The starter clause bites: {player} walks out for free.',
    '{player} reads the contract out loud, then goes.',
  ],
  dropSoldOut: [
    'The jersey drop sold out: {n} shirts, ${bonus} after costs.',
    'All {n} jerseys gone. ${bonus} once the printer is paid.',
    '{n} shirts, none left. ${bonus} over the bill.',
  ],
  dropLeft: [
    'The jersey drop ends with {n} shirts in boxes. ${bonus} after costs.',
    '{n} jerseys nobody wanted. The drop made ${bonus}.',
    'Drop over, {n} shirts unsold. Balance: ${bonus}.',
  ],
};
