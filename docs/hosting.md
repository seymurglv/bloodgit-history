# Hosting

There are two ways: a server, or plain files with the program in the visitor's browser.

## With the server

Build it as the [README](../README.md#run-it) says.

A repository nobody asked for before takes a few seconds, because its whole history is read from GitHub. After that it is served from memory and kept in `data/`, one JSON file each, and read again when somebody asks for it after six hours, or once a day when nobody does. Posts are read from Hacker News at the same time, through its public search, and `./bloodgit-history posts` reads only them, for the repositories that are in `data/` already. To fill the top list first, run `./bloodgit-history sync`: it reads the 189 repositories of the random button and prints for each whether its days add up to GitHub's own count.

Without a token GitHub answers 60 requests an hour, which is enough for a few repositories, and doesn't show releases. `serve --offline` never asks GitHub and shows what is in `data/`.

The server speaks plain HTTP on 127.0.0.1. On the internet, put a proxy that handles TLS and compression, such as Caddy, in front of it, and pass the site's address with `--origin https://example.com`.

## Without a server

The site also works as plain files. Every page, picture and answer about the repositories in `data/` is then a file, 460 repositories in 15 seconds. Any other repository is read from GitHub by the visitor's own browser, with the same code as WebAssembly.

```sh
./bloodgit-history build dist/site --origin https://example.com   # from the repositories in data/
```

`vercel.json` holds the addresses and headers for Vercel, and shows what another host has to do. Vercel has no Blood compiler, so build here and send the result: `vercel build`, then `vercel deploy --prebuilt --archive=tgz`. Keep its content policy: a visitor's token is in the page's storage, so no foreign script may run there.

Without a token GitHub answers a browser 60 requests an hour, which is enough for about five repositories. A visitor can add their own token once, behind the key at the top. It stays in that browser and goes only to `api.github.com`; it needs no scopes. Repositories that were read stay in the browser too.

Two things need the server: a picture in a README that keeps itself up to date, and a link picture for a repository that isn't in `data/`.

The two programs for the browser, `web/page.wasm` and `web/engine.wasm`, are tracked. After a change in Blood compile them again with `scripts/web.sh`, in about 15 seconds. Apple's Clang cannot do it: on a Mac run `brew install llvm lld` first, and the compiler says how to use it.
