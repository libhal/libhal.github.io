# libhal.github.io

Organization wide repo for docs, assets, and tools any other static information.

## Updating the docs

libhal uses [mkdocs-material](https://squidfunk.github.io/mkdocs-material/) for
our static documentation and [sphinx](https://www.sphinx-doc.org/en/master/)
for our API documentation

If you'd like to contribute to the libhal website and documentation you can do
so by quickly setting up the environment by running the following commands.
Please note that the build script is designed for a bash environment and is
intended to be used on unix-based operating systems. The documentation is fully
compatible with Windows, however you will need to write your own `.bat` install
script or run the commands individually (as well as switch from bash's commands
to powershell or command prompt's variants of them).

Please first install python 3.10 or later. Then run the following to install
the required packages for running the documentation.

```bash
pip install -r requirements.txt
```

Now to actually build the documentation.

```bash
./build.sh
```

> [!NOTE]
> You may need to run `chmod +x build.sh` to run it.

Finally to serve the documentation:

```bash
mkdocs serve -f v5/mkdocs.yml
```

The page should be available on this address `http://127.0.0.1:8000`.

Now whenever you update the markdown in the `v5/mkdocs` directory, the page will
auto-reload with your changes, *however* if you are making changes to the API documentation, you must rebuild the documentation.
If you changed just `rst` or `md` files in the `sphinx` directory you can simply run the command inside the `sphinx` directory.

```bash
sphinx-build -b html -Dbreathe_projects.libhal=../doxygen_output/xml . output
```

If things changed in the actual code for the documentation, you will need to build the doxygen files as well.
Run the following starting in the root of this repo.

```bash
doxygen Doxyfile.in
cd sphinx
sphinx-build -b html -Dbreathe_projects.libhal=../doxygen_output/xml . output
```

Checkout [mkdocs-material](https://squidfunk.github.io/mkdocs-material/) for
more details on the features that can be used for the static side of this site.

Checkout [sphinx](https://www.sphinx-doc.org/en/master/) for how to use sphinx
at a basic level, [breathe](https://breathe.readthedocs.io/en/latest/) on how
to use doxygen directives on how to organize your code inside of sphinx `rst`
or `md` files, and finally the
[theme](https://pydata-sphinx-theme.readthedocs.io/en/stable/) for theme
specific uses for the API documentation.

## Docs versions

The site has one version of the docs for each major version of libhal. Each
version has its own folder, and
[`static.yml`](.github/workflows/static.yml) publishes all of them with
[mike](https://github.com/jimporter/mike):

| Folder | Docs | Published at |
| --- | --- | --- |
| `v5/` | libhal 5, the newest version | `libhal.github.io/5/` and `/latest/` |
| `v4/` | libhal 4, fixes only | `libhal.github.io/4/` |

- A minor release of libhal doesn't get its own docs. When a page needs a
  newer release, say so on the page, such as "Added in libhal 5.2".
- Versions 0.1 to 4.5 were published before the folders existed. Only their
  published pages are left, on the `gh-pages` branch.

[`404.html`](404.html) is the "page not found" page of the whole site. It sends
addresses without a version, such as `libhal.github.io/getting_started/`, to
`/latest/`. If you add a folder to the docs, add it to the list in that file.

To start the docs of a new major version, such as libhal 6:

1. Copy `v5/` to `v6/`.
2. In `static.yml`, add a `mike deploy` line for `v6/`, and move the `latest`
   alias and `mike set-default` to it.
3. In `v5/overrides/main.html`, replace the alpha announcement with an
   `outdated` notice, as `v4/overrides/main.html` does. Update the announcement
   in `v6/overrides/main.html`.

## Blog

The [blog](https://libhal.github.io/blog/) is in `blog/`. It has its own site,
because it isn't about one version of libhal. To add a post:

1. Create a Markdown file in `blog/docs/posts/`:

   ```markdown
   ---
   date: 2026-12-31
   authors:
     - libhal
   categories:
     - Releases
   ---

   # The title of the post

   The introduction, which is also shown in the list of posts.

   <!-- more -->

   The rest of the post.
   ```

2. If you're a new author, add yourself to `blog/docs/.authors.yml`. The allowed
   categories are in `blog/mkdocs.yml`.
3. Look at it with `mkdocs serve -f blog/mkdocs.yml`.

Links to the docs need the full address, such as
`https://libhal.github.io/5/getting_started/`.

## Contributing

See the [contributing rules](https://github.com/libhal/.github/blob/main/CONTRIBUTING.md)
that all libhal repos share.

## License

Apache 2.0; see [`LICENSE`](LICENSE) for details.
