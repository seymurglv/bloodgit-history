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

`web/` is the interface: plain JavaScript modules and one stylesheet, no build step. The page arrives with its chart inside, so it can be read before any script has run.

`static/` is the site without a server. `engine` is the same program for the browser, `worker.js` asks GitHub for it, and `build.mjs` draws the pages. `join.mjs` puts the modules of the interface into one file, so that a visitor loads 14 files and not 41.

`liquid/` is a second Blood package, and it runs in two places. In the visitor's browser, compiled to 94 KB of WebAssembly, it moves the ink under a chart, below the falling stars of the front page and in the drops of the biggest days, and the drops one can spill, with SIMD instructions, and the thick blood on blocks, in the curtain, on the map, in the puddles and between the edge and your hand. It also grows the vessels from the chart to the blocks (`vein`): each new place is joined to the nearest vessel, and where one divides, the cubes of the branches' widths add up to the cube of the stem's (Murray's law). On the server the same functions draw the ink on the pictures. For the ink, water is kept from being squeezed on a grid of cells, the ink pulls it down because it is heavier, small whirls are kept alive, and the ink itself lies on a grid three times as fine, so its threads stay thin. The browser's build, `web/liquid.wasm`, is tracked, so nobody needs to build it to run the site. After a change in `liquid/src`, run `liquid/build.sh` (Clang with `wasm32` and `wasm-ld`) and commit the result; `scripts/ci.sh` fails when it is older than its source.

Every chart is drawn when it is asked for. The pictures with ink take 45 to 85 ms, so the server keeps the last 400 of them until their repository is read again. On one core of a 2.1 GHz Xeon, with 459 repositories in memory, the server drew 10,800 charts a second and used 16 MB.

## Which part is in which language

GitHub's language bar says JavaScript. It doesn't know Blood yet, so it leaves those files out and shares the bar among the rest. By lines, without tests, a little under half of the code is Blood:

- **In Blood, 6,200 lines:** the server and its reader of GitHub; everything that is found out about a repository, from jumps and overtakes to the answers under its chart; the pictures for READMEs and links down to their letters and PNG bytes; and the liquid, some 1,700 lines that run in the browser as WebAssembly and on the server as they are.
- **In JavaScript, 7,700 lines:** what a browser gives only to scripts, which is the page, the pointer, the canvas and WebGL. Scales, zooming and the positions in the race are worked out there as well, because they follow a finger.
