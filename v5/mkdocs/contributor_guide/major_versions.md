# 🏷️ Major Versions

Every libhal library follows [semantic versioning](https://semver.org). A new
major version, such as going from 5 to 6, tells users that their code may have
to change. This page explains when a library gets one, and how maintainers start
and release it.

## 🤔 When a new major version is needed

**Only if a change breaks existing code, and there's no other way to make it.**
A change breaks existing code if it does one of these:

- **It changes the API**, so that code that uses it doesn't compile anymore.
- **It changes the ABI**, so that code that's already compiled doesn't work
  anymore. The [Interface
  Guidelines](interface_guidelines.md#dont-break-drivers) list the changes that
  do this.
- **It changes the behavior** that an API promises in its documentation.

Each new major version means work for everyone who uses the library, so they
should be rare. If you can add a new API next to the old one instead, do that.

If a release breaks something by accident, we don't make a new major version for
it. We undo the change, and publish the fix.

!!! note "A new `libhal` affects every library"

    A new major version of `libhal` also means a new major version of all of the
    other libraries, because they use its interfaces. [Version
    folders](ecosystem.md#version-folders) shows which versions belong together.

## 🧪 Alpha versions

A new major version starts with alpha versions, such as `6.0.0-alpha.1`. Every
release increases the last number.

**Anything can change between two alphas**, including the interfaces. This lets
us try the new version in real drivers and applications before we have to keep
it stable.

Conan only uses an alpha if a recipe allows it with `include_prerelease`:

```python
self.requires("libhal/[>=6.0.0-alpha.1 <7, include_prerelease]")
```

If your code needs something from a newer alpha, increase the minimum.

**The alphas end when every library has been ported** and works with the new
version. We then publish `6.0.0`, and from then on, a change that breaks
existing code has to wait for version 7.

## 🩹 The old version

The old version stays in its own folder, so it can still get fixes while the new
one is in alpha. New drivers and features go in the new version.

**libhal 4 won't get any more updates after June 2027.** We aim to release
libhal 5 by February 2027, so there are a few months to switch.

## 🚀 Starting a new major version

These steps are for maintainers. They use version 6 of `libhal` as an example.
Begin with `libhal`, then do the same for `libhal-util`, the platform libraries,
and finally the device libraries, because each of them needs the ones before it.

1. **Copy the folder of the newest version**, such as `v5/` to `v6/`. Don't
   change anything else in this pull request, so that the later ones show what's
   different from version 5.
2. **Change the version in the namespaces**, from `hal::inline v5` to
   `hal::inline v6`. See [Versioned inline
   namespaces](style.md#s46-versioned-inline-namespaces).
3. **Add the folder to the workflows** in `.github/workflows/`:

    | File | What to add |
    | --- | --- |
    | `ci.yml` | A filter and a job that build and test `v6/` |
    | `semantic-release.yml` | `{"major": 6, "dir": "v6"}` in `lines` |
    | `deploy-version.yml`, or `deploy.yml` | A job that uploads the package for tags that start with `6.` |
    | `api.yml` | The folder with the API docs for each version |

4. **Publish the first alpha by hand.** Create a release on GitHub with the tag
   `6.0.0-alpha.1`, and mark it as a pre-release. Commits can't start a major
   version: `(major)` in the first line of a commit makes the release fail.
5. **Let the commits publish the next ones.** `(patch)` or `(minor)` in the
   first line of a commit that changes `v6/` publishes the next alpha.

When all of the libraries are ported, publish `6.0.0` by hand too. After that,
`(patch)` publishes `6.0.1`, and `(minor)` publishes `6.1.0`.

Then update the [front page of the
organization](https://github.com/libhal/.github/blob/main/profile/README.md):
move the libraries for the new version above the old ones, and say when the old
version stops getting updates.

The docs also need a folder for the new version. The [README of the docs
repo](https://github.com/libhal/libhal.github.io#docs-versions) has the steps.
