# Mall Navigation Prototypes (CS 6750 Team Project)

Static site: plain HTML/CSS/JS, no build step, no external resources. Works on GitHub Pages.

## Final prototype (iteration 2)
Open `final.html` (on GitHub Pages: `https://<user>.github.io/final.html`). On a phone it fills the screen; on a computer it shows in a phone frame.

Built on Prototype C (floor-aware routing), plus product search from A (no reservations or pickup codes) and a simplified tracker from B:
- Search a product (e.g. "phone charger", "running shoes") to see which stores have it in stock, or search a store or category. Out-of-stock stores are flagged, with a suggested in-stock store instead.
- **Go now** to a single place, or **+ Add to trip** for a multi-stop trip.
- One **recommended route** with walking time, floor changes, and distance. Preferences: Fewer floor changes, Less walking, Elevators only. **Compare routes** shows all three side by side.
- Navigation shows one **next action** at a time in a large card, the current floor, landmarks, and a floor map with your location and the next target highlighted.
- A compact progress strip shows stops done and the next stop. During a trip you can add a stop, mark one done, skip one, and restore skipped stops. Each change shows an **Undo** toast.
- Location is simulated: tap **Next step** as you walk and **I'm at …** when you arrive.

Files: `final.html`, `assets/js/final.js`, `assets/css/final.css` (it reuses `mall-data.js`, `core.js`, `facilitator.js`, and `wire.css`). Screenshots are in `screenshots/final/`.

## Iteration 1 prototypes
- `a-reserve-ahead.html`: Prototype A (#41 Reserve-ahead stops)
- `b-progress-tracker.html`: Prototype B (#47 Shopping progress tracker)
- `c-floor-aware.html`: Prototype C (#40 Floor-aware stop ordering)

## Shared code
- `index.html`: landing page
- `assets/js/mall-data.js`: shared fictional mall (3 floors, 17 places, 2 escalators, 1 elevator, inventory)
- `assets/js/core.js`: routing math, SVG floor maps, screen router
- `assets/js/facilitator.js`: facilitator/test panel (logging, timer, notes, ratings, CSV/JSON export)

## Facilitator mode
Open any prototype with `?facilitator=1`, click the small ≡ button (bottom right), or press Shift+F.
The final prototype's tasks match the final evaluation script (Section 12.2 and Appendix G), with the exact wording to read aloud:
- **T1:** Find a store that has a phone charger in stock and start directions to it. (auto-detected)
- **T2:** Go back to the home screen. Plan a trip to a pharmacy, a coffee shop, and a clothing store using the route with the fewest floor changes. (auto-detected)
- **T3:** Compare the route options and tell me which one walks less and how many floor changes it has. (verbal; answer key in the panel)
- **T4:** Start the trip and tell me which escalator or elevator you would take to reach the next floor. (verbal; answer key in the panel)
- **T5:** Skip the coffee shop, then add it back and finish the trip. (auto-detected)
- **F0:** Free exploration (think aloud)

Tasks 1 and 2 start on a fresh Home screen. Tasks 3 to 5 continue from the previous task when the trip is already set up, or set up the 3-stop trip (CarePlus Pharmacy, Bean & Leaf Coffee, Threadline Clothing) when started directly. Each run records success/partial/fail, time on task, the 1 to 7 ease rating, notes, milestones, and auto-detection; the three final questions are saved per participant. The tasks CSV and JSON exports include all of these.

All data is stored in localStorage under `mallNavProto.v1` and only leaves the browser when exported.

## Deploy
Copy everything in this folder (including `.nojekyll`) to the root of your `<user>.github.io` repository and push.
