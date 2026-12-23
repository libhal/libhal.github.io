# 🎯 Debugging Firmware

A debugger lets you pause your program while it runs on the board, go through it
line by line and look at its variables. This page uses two programs:

- [pyOCD](https://pyocd.io/) talks to the board through a debug probe. It works
  with Arm Cortex-M chips.
- [GDB](https://www.gnu.org/software/gdb/) is the debugger you type commands
  into.

The examples use `blink_led` from [Getting Started](../getting_started.md) on an
STM32F103C8.

## 🧰 What you need

**A debugger**, which connects your computer to the chip:

- The [HALbORD](https://oshwlab.com/libhal/halbord) carrier board for MicroMod
  has one built in, so there's nothing to wire. Plug the board into your
  computer.
- For other boards, such as the Blue Pill, use a debug probe such as an
  ST-Link V2. Connect it to the board's `SWDIO`, `SWCLK`, `GND` and `3V3` pins.

!!! important

    If you wire up a probe, check the wiring before you plug it in. Wrong
    wiring can damage the board, the probe or your computer.

**pyOCD** and its support for your chip:

```bash
pipx install pyocd
pyocd pack install stm32f103c8
```

On Linux, pyOCD also needs
[permission to use the probe](https://github.com/pyocd/pyOCD/tree/main/udev).

**GDB** with support for Arm chips:

=== "Ubuntu"

    ```bash
    sudo apt install gdb-multiarch
    ```

    Use `gdb-multiarch` wherever this page says `gdb`.

=== "macOS"

    ```bash
    brew install gdb
    ```

=== "Windows"

    ```powershell
    winget install -e --id Arm.GnuArmEmbeddedToolchain
    ```

    Use `arm-none-eabi-gdb` wherever this page says `gdb`. If PowerShell can't
    find it, add the toolchain's `bin` folder to your `PATH`.

## 🛠️ Build for debugging

By default, the compiler rearranges your code to make it smaller, which makes it
hard to follow in a debugger. Build your own code for debugging instead:

```bash
conan build . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 -s "&:build_type=Debug"
```

`&` means only your application. The libraries stay small, so the program still
fits on the chip.

To step through the libraries too, build everything for debugging. This makes a
much bigger program, about 48 KB for `blink_led`, and the chip only has 64 KB:

```bash
conan build . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 -s build_type=Debug
```

## 🔌 Start debugging

Start pyOCD and leave it running:

```bash
pyocd gdbserver -t stm32f103c8 --persist
```

In a second terminal, open the program in GDB and connect to pyOCD:

```bash
gdb -tui -ex "target remote :3333" build/stm32f103c8-clang-23/Debug/blink_led
```

`-tui` shows your code above the prompt. Then type these commands:

```text
load
monitor reset halt
break main
continue
```

They put the program on the board, restart the chip, and run until `main()`
starts.

!!! tip

    Don't use GDB's `run` command. The program is already on the chip, so use
    `continue`.

After you change your code, build it in another terminal, then type these in
GDB:

```text
load
monitor reset halt
continue
```

## ⌨️ Commands

Most commands have a short form, shown second.

| Command | What it does |
| --- | --- |
| `continue`, `c` | Run until the next breakpoint. |
| `Ctrl+C` | Pause the program. |
| `next`, `n` | Run one line, without going into functions. |
| `step`, `s` | Run one line, going into functions. |
| `finish` | Run until the current function returns. |
| `backtrace`, `bt` | Show which functions led here. |
| `print count`, `p count` | Show a variable. |
| `info locals` | Show all variables in the current function. |
| `info breakpoints` | List the breakpoints. |
| `delete 1` | Remove breakpoint 1. |
| `monitor reset halt` | Restart the chip and pause it. |

## 📍 Breakpoints

Set one by file and line, which always works:

```text
break main.cpp:25
```

Or set one by the function's name. If the function is in a module, add the
module's name after an `@`:

```text
break resources::status_led@resource_list
```

Without `@resource_list`, GDB says the function isn't defined. To find a
function's full name, search for part of it:

```text
info functions status_led
```

## 🔬 Peripheral registers

Peripheral registers are at fixed memory addresses, which the chip's reference
manual lists. This shows the first four registers of GPIO port C:

```text
x/4xw 0x40011000
```

If GDB refuses to read the address, run `set mem inaccessible-by-default off`
first.

## 💥 Crashes

If the status LED blinks twice and then pauses, over and over, the program
crashed. Stop at the moment it happens:

```text
break terminate_handler
monitor reset halt
continue
backtrace
```

`backtrace` lists the functions that led to the crash, newest first.

## 🩹 Troubleshooting

??? failure "pyOCD says 'No cores were discovered'"

    The program on the chip may be sleeping or using the debug pins. Connect
    while the chip is held in reset:

    ```bash
    pyocd gdbserver -t stm32f103c8 --persist -M under-reset -f 1000000
    ```

    With a separate probe, this needs its reset pin connected to the board's
    reset pin.

??? failure "pyOCD doesn't know my chip"

    Search for it, then install the result with `pyocd pack install`:

    ```bash
    pyocd pack find stm32f411
    ```

??? failure "GDB doesn't show my code"

    Check that you opened the file from the `Debug` folder, and that you ran
    `load` after the last build.
