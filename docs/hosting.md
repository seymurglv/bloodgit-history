# Hosting

There are two ways: a server, or plain files with the program in the visitor's browser.

## With the server

Build it as the [README](../README.md#run-it) says.

A repository nobody asked for before takes a few seconds, because its whole history is read from GitHub. After that it is served from memory and kept in `data/`, one JSON file each, and read again when somebody asks for it after six hours, or once a day when nobody does. Posts are read from Hacker News at the same time, through its public search, and `./bloodgit-history posts` reads only them, for the repositories that are in `data/` already. To fill the top list first, run `./bloodgit-history sync`: it reads the 189 repositories of the random button and prints for each whether its days add up to GitHub's own count.

Without a token GitHub answers 60 requests an hour, which is enough for a few repositories, and doesn't show releases. `serve --offline` never asks GitHub and shows what is in `data/`.

The server speaks plain HTTP on 127.0.0.1. On the internet, put a proxy that handles TLS and compression, such as Caddy, in front of it, and pass the site's address with `--origin https://example.com`.

## Without a server

The site also works as plain files. The program is then WebAssembly in the visitor's browser: it asks GitHub from there, works everything out and draws the pictures.

```sh
node static/build.mjs dist                     # dist/site, from the repositories in data/; needs only Node.js 22
```

`vercel.json` holds the addresses and headers for Vercel, and shows what another host has to do. Keep its content policy: a visitor's token is in the page's storage, so no foreign script may run there.

Without a token GitHub answers a browser 60 requests an hour, which is enough for about five repositories. A visitor can add their own token once, behind the key at the top. It stays in that browser and goes only to `api.github.com`; it needs no scopes. Repositories that were read stay in the browser too.

Two things need the server: a picture in a README that keeps itself up to date, and a link picture for a repository that isn't in `data/`.

After a change in `src/`, compile the program again with `static/engine.sh static/engine.wasm`. This takes about two minutes and needs npm for [Binaryen](https://github.com/WebAssembly/binaryen).
