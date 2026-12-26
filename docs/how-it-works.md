# How it works

One thread answers visitors from memory and never waits for GitHub. A second one reads GitHub in the background, six pages at a time, and hands over finished histories.

| In `src/` | |
|---|---|
| `github`, `news`, `curl` | the questions to GitHub and to Hacker News, and the way there |
| `history`, `insight`, `release`, `overtake`, `pulse` | days added up; jumps, the releases near them, overtakes; whether a project is alive, and what a release does to its stars |
| `habits` | the answers under a chart: its pace, the next round number, its best days, what a jump left behind |
| `plot`, `axis`, `note`, `chart`, `card` | from days and stars to SVG |
| `flood` | the ink on a picture, from the same program as on the page |
| `font`, `canvas`, `poster` | from days and stars to pixels |
| `shelf`, `library`, `store`, `reader` | what is held in memory, what is being read, what is on disk |
| `top`, `place`, `eras`, `search`, `picks` | the rankings of today and of every month before, where one repository stands in them, the names suggested while typing, the random button |
| `query`, `api`, `page`, `site` | what visitors ask for and what they get |
| `relay` | the way to GitHub and back in a browser, where nothing can wait for an answer |
| `main` | the command line |
| `still` | the site as files, for a host without a server |

The page arrives with its chart and its first answers inside, so it can be read before any program has run.

`browser/` is the interface, in Blood as well.

| In `browser/src/` | |
|---|---|
| `web` | what a browser can do, as a service: each function names the member it stands for, and `web/start.js` finds it by that name |
| `app` | what happens and what follows: addresses, answers, events, frames |
| `pages`, `board`, `visits`, `seek`, `still` | the pages, what stands around a chart, whom you follow, the field that finds a repository, the site without a server and your token |
| `chart`, `ink`, `days` | the chart, the ink under it, every day as a calendar |
| `blocks`, `slab`, `drip`, `wet` | what can be opened and dragged, and the thick blood on it |
| `top`, `map`, `race`, `pool` | the curtain, the map of all, the race and its video, what drips right now |
| `answers`, `life`, `glance`, `words` | answers read; a repository's days; one answer to a block; numbers, dates and names |

`page/` starts it, and `engine/` is a second program that reads GitHub in a worker when no file holds a repository. A program in a browser can't wait for an answer, so it is run again until none is missing (`relay`).

`web/start.js` is all the JavaScript: 63 lines. A browser starts WebAssembly only from a script, and gives its functions only to scripts. This one compiles the program, looks at the names of what it imports, such as `call_setProperty_ss_v`, and makes each from the browser's own function of that name.

`liquid/` is a package of its own, and it runs in two places. In the visitor's browser it moves the ink under a chart, below the falling stars of the front page and in the drops of the biggest days, and the drops one can spill, with SIMD instructions, and the thick blood on blocks, in the curtain, on the map, in the puddles and between the edge and your hand. It also grows the vessels from the chart to the blocks (`vein`): each new place is joined to the nearest vessel, and where one divides, the cubes of the branches' widths add up to the cube of the stem's (Murray's law). On the server the same functions draw the ink on the pictures. For the ink, water is kept from being squeezed on a grid of cells, the ink pulls it down because it is heavier, small whirls are kept alive, and the ink itself lies on a grid three times as fine, so its threads stay thin. What runs in the browser, `web/page.wasm` and `web/engine.wasm`, is tracked, so nobody needs to build it to run the site. After a change run `scripts/web.sh` (Clang with `wasm32` and `wasm-ld`) and commit the result; `scripts/ci.sh` fails when it is older than its source.

Every chart is drawn when it is asked for. The pictures with ink take 45 to 85 ms, so the server keeps the last 400 of them until their repository is read again. On one core of a 2.1 GHz Xeon, with 459 repositories in memory, the server drew 10,800 charts a second and used 16 MB.

## Work on it

```sh
./scripts/ci.sh          # what CI runs: packages, check, lint, tests, build, what runs in the browser
blood test -k jump       # some of the tests
```

The tests need no network: they talk to a made-up GitHub and to the site itself, without a socket.

## Which part is in which language

GitHub doesn't know Blood yet, so its language bar leaves those files out and shares the bar among the rest. By lines, without tests and empty lines:

- **Blood, 12,900:** 4,200 for the server and everything that is found out about a repository, down to the letters and PNG bytes of a picture; 1,600 for the liquid; 7,100 for the interface.
- **CSS, 870, and HTML, 40.**
- **JavaScript, 63:** `web/start.js`.
