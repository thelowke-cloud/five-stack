# Progress

Status at the end of the night. "Verified" means I ran it and saw it work.

| Phase | State | Verified |
|---|---|---|
| 1. Engine | Done | `tests/maps.test.ts` (map validator, spawn exposure) passes on all 5 maps; ablation and fit scripts run |
| 2. Map viewer | Done | 2,000-round invariants per map pass (`tests/viewer-invariants.test.ts`); variety test passes; contact sheets in `screenshots/viewer/` inspected (VIEWER_NOTES.md) |
| 3. Competitions | Done | Ladder (6 divisions, playoffs, promotion/relegation, Contender eligibility), Challengers (table across splits, relegation), circuit (qualifiers, triple-elim Kickoff, Cups, Masters, Champions, partner review), third-party cups and invitationals, bot orgs, rival org. Exercised by 8,000 bot careers |
| 4. Scouting, contracts, transfers, ageing | Done | Scouts, uncertain reports that narrow, hidden traits, rarity, rivals watching and signing prospects away, contracts, wage asks, buyouts, poaching cards, youth intake, retirement, absences. Exercised in bot careers and e2e (scout report screenshot) |
| 5. Balance bot | Done | Final config: 4 policies × 2,000 careers × 35 days (fast model) plus 25 × 4 with the full spatial sim; every experiment refitted and rerun on the final config. One target not met (ladder speed); details in BALANCE.md |
| 6. UI | Done | Home, Squad, Scout, Compete, Org, live match, result, player page, solo screens, full-screen moments, drama cards; captions, feed, cards; caption repeat test passes |
| 7. Career stages | Done | Solo prologue → player-captain → retirement card → owner (old player can become coach). Retirement verified in bot careers (engine); not driven through the UI by Playwright |
| 8. Skins, sponsors, staff, facilities | Done, basic | Skin drops and equip with 5% cap and set bonus (cap verified by `scripts/trait-impact.ts`), sponsors with targets, staff market, three facilities |
| 9. Verification | Done | Playwright e2e passes at 390×844 and 360×640 with zero console errors; screenshots in `screenshots/phone-390/` and `screenshots/phone-360/`; 8-hours-away reopen verified |
| 10. Packaging | PWA done; APK via CI | `npm run build` produces an offline PWA (manifest, icons, service worker precaching everything). No Android SDK here, so `.github/workflows/android-apk.yml` builds the debug APK on push. It ran green after the push; the APK is a run artifact. Not yet installed on a device |
