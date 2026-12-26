<div align="center">

<img src="web/favicon.svg" alt="" width="72" height="72">

# BloodGit History

**The star history of any GitHub repository, written in [Blood](https://blood-lang.org/).**

See the days that made a project, the release beside each jump, and who overtook whom.

[Open the site](https://bloodgit-history.vercel.app) · [Run it](#run-it) · [How it works](docs/how-it-works.md) · [What a number means](docs/numbers.md)

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/home-dark.webp"><img alt="The front page: the star histories of five frontend frameworks, with blood running from the lit line and six smaller blocks around the chart" src="docs/pictures/home-light.webp"></picture>

</div>

## What it does

- **Explains the jumps.** Each one is marked on the chart with the release and the Hacker News posts of those days. They are close in time, which is no proof that they caused it, and the site says so.
- **Compares up to five repositories** by date or from their first star: sixteen measures side by side, every overtake, and who may pass whom next.
- **Answers questions about a project.** Whether it still grows, when the next round number may come, its best days, and whether anybody works on it.
- **Turns history into a race**, which can be saved as a video.
- **Ranks and maps** the repositories it keeps, today or in any month since December 2012, and opens a good random one.
- **Draws a chart for your own project's page**, as a picture for its README.

The blood is data too: the more stars the last 30 days brought, the more of it drips, and the vessels under the page beat in the pace of the stars. You can stir the blood, pull it and spill it.

| | |
|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/repository-dark.webp"><img alt="The page of oven-sh/bun: a chart with its jumps named, and six blocks with one answer each" src="docs/pictures/repository-light.webp"></picture><br>**A repository** as one screen of blocks. Click one to open it, drag it to move it. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/compare-dark.webp"><img alt="Deno, Bun and Node.js compared, a colour for each" src="docs/pictures/compare-light.webp"></picture><br>**Compare**, with a colour for each. |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/top-dark.webp"><img alt="The ten repositories with the most stars as strands of a curtain" src="docs/pictures/top-light.webp"></picture><br>**Top**, a curtain whose strands are as long as the numbers are big. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/race-dark.webp"><img alt="The race of five frameworks in September 2018, just after Vue passed React" src="docs/pictures/race-light.webp"></picture><br>**Race**, which slows down when somebody passes. |

[Every page in detail](docs/pages.md)

## Written in Blood

[Blood](https://blood-lang.org/) is a new systems language: memory-safe without a garbage collector, and compiled to native code and WebAssembly. It is an early pre-alpha, and this site is a way to see what it can do already. In Blood are:

- **the server**, which reads GitHub in the background and answers from memory;
- **everything that is worked out**: jumps, overtakes, rankings and estimates;
- **every picture**, down to its own font reader and PNG writer;
- **the liquid**, a simulation of ink, thick blood and branching vessels that runs in your browser as WebAssembly, and on the server for the pictures;
- **the page itself**: charts, blocks, search, the race and its video, 7,000 lines that draw, listen and answer in the browser.

A browser starts WebAssembly only from JavaScript, so there is one script of 63 lines, [`web/start.js`](web/start.js). It starts the program and hands it the browser's own functions by name; it knows nothing about this site. GitHub doesn't know Blood yet, so its language bar leaves the rest out.

## Run it

You need macOS 15+ on Apple Silicon with the Xcode command line tools (`xcode-select --install`), or Linux x86-64 with glibc 2.27+, Clang 16+ and curl 8.3+.

```sh
./scripts/install-blood.sh                     # the pinned compiler, into ~/.blood
export PATH="$HOME/.blood/bin:$PATH"
blood pkg fetch                                # Blood's own HTTP package
blood build bloodgit.main -o ./bloodgit-history
export GITHUB_TOKEN=...                        # a token without any scopes is enough
./bloodgit-history serve                       # http://127.0.0.1:8080
```

It also works [without a token and without a server](docs/hosting.md), as plain files on any static host.

## A chart on your project's page

With a server of your own, one line in your README is enough, and the chart keeps itself up to date:

```md
[![Star history](https://YOUR-SITE/OWNER/NAME.svg)](https://YOUR-SITE/OWNER/NAME)
```

Add `?theme=light` for the light one. The hosted site has no server, so there you save the picture and put it beside your README.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/bun-dark.svg">
  <img alt="Star history of oven-sh/bun, with its two biggest jumps named" src="docs/pictures/bun-light.svg">
</picture>

## Work on it

```sh
./scripts/ci.sh          # what CI runs: packages, check, lint, tests, build, what runs in the browser
blood test -k jump       # some of the tests
```

The tests need no network: they talk to a made-up GitHub and to the site itself, without a socket. [How it works](docs/how-it-works.md) says what each module does.

## Licence

[MIT](LICENSE). The fonts and Blood's own library have [their notices](NOTICES.md).
