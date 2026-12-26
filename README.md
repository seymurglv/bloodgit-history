<div align="center">

<a href="https://bloodgit-history.vercel.app"><img src="docs/pictures/bleeding.webp" alt="The star history of oven-sh/bun plays from its first day, and blood runs from the line"></a>

# BloodGit History

**The star history of any GitHub repository. It bleeds.**

[**Open the site**](https://bloodgit-history.vercel.app)

<br>

**Jumps get names.** The releases and Hacker News posts of those days stand beside them.<br>
Close in time, which proves nothing, and the site says so.

**The blood is data.** The more stars the last 30 days brought, the more of it drips.<br>
Where they stopped coming, it dries.

**You can touch it.** Stir it, pull it until it tears, spill it into jars.

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures/top-dark.webp"><img width="100%" alt="The ten repositories with the most stars as strands of a curtain of blood" src="docs/pictures/top-light.webp"></picture>

Compare five repositories, race them, or see who led in any month since 2012.

</div>

## Written in Blood

All of it, in [Blood](https://blood-lang.org/): the server, the charts, the liquid and the page itself. 12,900 lines, and [63 of JavaScript](web/start.js), because a browser starts WebAssembly no other way.

## Run it

```sh
./scripts/install-blood.sh && export PATH="$HOME/.blood/bin:$PATH"
blood pkg fetch && blood build bloodgit.main -o ./bloodgit-history
GITHUB_TOKEN=... ./bloodgit-history serve     # http://127.0.0.1:8080
```

[What it needs, and how to host it](docs/hosting.md)

## Let your README bleed

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/bun-dark.svg">
  <img width="100%" alt="Star history of oven-sh/bun, with its two biggest jumps named" src="docs/pictures/bun-light.svg">
</picture>

Find your project on [the site](https://bloodgit-history.vercel.app), press **Share** and save the picture. With a server of your own [it renews itself](docs/hosting.md#a-chart-that-renews-itself).

<br>

<div align="center">

[Every page](docs/pages.md) · [What a number means](docs/numbers.md) · [How it works](docs/how-it-works.md) · [MIT](LICENSE) · [Notices](NOTICES.md)

</div>
