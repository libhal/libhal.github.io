# 🧑🏿‍💻 Setting up VS Code

On this page, you'll set up a **language server** for your libhal application in
VS Code.

A language server is a program that reads your code while you edit it and tells
the editor what it means. It's what lets the editor complete your code,
underline mistakes and jump to where something is defined. Editors talk to it
using the Language Server Protocol, so people often just call it an **LSP**.

The language server for C++ used here is [clangd](https://clangd.llvm.org/). It
needs files that the build makes, so start with an application you have already
built, such as `blink_led` from [Getting Started](../getting_started.md).

!!! important "Use the clangd that comes with the compiler"

    libhal is made of C++ modules, and clangd can only read modules made by the
    same compiler. The clangd that VS Code, Homebrew or `apt` installs doesn't
    match, and reports errors such as `'cinttypes' file not found`. The steps
    below use the one that comes with libhal's compiler.

## 1. Install the extension

Install [VS Code](https://code.visualstudio.com/), then the
[clangd extension](https://marketplace.visualstudio.com/items?itemName=llvm-vs-code-extensions.vscode-clangd).
If VS Code offers to download clangd, say no.

## 2. Find the compiler's clangd

Run this in your application's folder:

=== "Linux and macOS"

    ```bash
    ( . build/stm32f103c8-clang-23/MinSizeRel/generators/conanbuild.sh; which clangd )
    ```

=== "Windows"

    ```powershell
    cmd /c "build\stm32f103c8-clang-23\MinSizeRel\generators\conanbuild.bat && where clangd"
    ```

This loads the build's settings in a temporary shell, so your terminal doesn't
change, and prints where its `clangd` is. The path ends in `/bin/clangd`, or
`\bin\clangd.exe` on Windows. If it prints more than one, use the first.

## 3. Tell VS Code to use it

Create the file `.vscode/settings.json` in your application's folder, with the
path from the last step:

```json
{
  "clangd.path": "/path/from/the/last/step/clangd",
  "C_Cpp.intelliSenseEngine": "disabled"
}
```

On Windows, write each `\` in the path as `\\`.

The second setting turns off the same features in Microsoft's C/C++ extension,
if you have it, so that you don't see every message twice.

The path only works on your computer, so the template's `.gitignore` leaves this
file out of Git.

## 4. Restart clangd

Open the command palette with `Ctrl+Shift+P`, or `⌘+Shift+P` on a Mac, and run
**clangd: Restart language server**.

Open `main.cpp` and hover over `status_led`. If you see its type, it works. 🎉

## 🔄 When to build again

clangd uses the files from your last build. Build again, then restart clangd,
after you:

- change a module, which is a `.cppm` file, such as `resource_list.cppm`;
- add a file or a library;
- switch to another board or build type.

## 🖊️ Other editors

Any editor that supports clangd works. Set its clangd path to the one from
step 2.

## 🩹 Troubleshooting

??? failure "clangd can't find a header or a module"

    Check these in order:

    1. The application builds without errors.
    2. The folder open in VS Code is the application's own folder. That's where
       the build puts `compile_commands.json`, which tells clangd how each file
       is compiled.
    3. The path in `.vscode/settings.json` still exists. It changes when the
       compiler is updated, so repeat steps 2 to 4.
