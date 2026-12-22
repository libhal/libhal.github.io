# 🚀 Getting Started

By the end of this page you'll have your own libhal application, running on a
microcontroller, that blinks an LED and prints to your computer.

You don't need a board to begin. Everything up to
[Put it on a board](#put-it-on-a-board) only needs your computer.

!!! warning "libhal 5 is in alpha"

    Its APIs can still change between releases. For a stable release, use the
    [libhal 4 docs](https://libhal.github.io/4/getting_started/).

## 🧰 Install the tools

You need `git`, and `pipx` to install Conan. libhal uses
[Conan](https://conan.io/), a C++ package manager, to download everything else,
including the compiler.

=== "Ubuntu"

    Use Ubuntu 24.04 or newer.

    ```bash
    sudo apt update
    sudo apt install git pipx
    pipx ensurepath
    ```

=== "macOS"

    Install [Homebrew](https://brew.sh/) if you don't have it, then:

    ```bash
    brew install git pipx
    pipx ensurepath
    ```

=== "Windows"

    libhal 5 isn't tested on Windows yet, so use Ubuntu through the Windows
    Subsystem for Linux (WSL). In PowerShell:

    ```powershell
    wsl --install -d Ubuntu-24.04
    ```

    Open Ubuntu from the Start menu, then follow the steps in the **Ubuntu**
    tab. Run the commands on the rest of this page in Ubuntu too, unless a step
    says otherwise.

Open a new terminal so that it finds `pipx`'s programs, then install Conan:

```bash
pipx install conan
```

If you already have Conan, update it with `pipx upgrade conan`.

## 🔧 Set up Conan for libhal

```bash
conan config install https://github.com/libhal/conan-config2.git
conan hal setup
```

The first command adds libhal's build profiles, its application template and the
`conan hal` command. The second tells Conan where to download libhal's packages.

You only do this once. To get newer profiles and templates later, run
`conan hal update`.

## ✨ Create an application

Make a folder for the application and fill it from the template:

```bash
mkdir blinky
cd blinky
conan new libhal_app -d name=blinky
```

| File | What it holds |
| --- | --- |
| `main.cpp` | Your application, starting at `main()`. |
| `resource_list.cppm` | The drivers your application uses. |
| `platforms/stm32f103c8.cpp` | How the board makes those drivers. |
| `runtime.cpp` | What happens when the program crashes. |
| `exception_allocation.cpp` | Memory for exceptions. |
| `conanfile.py`, `CMakeLists.txt` | How to build it, and the libraries it needs. |

## 🛠️ Build it

```bash
conan build . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8
```

- `-pr:a hal/tc/llvm-23` picks the compiler, LLVM 23.
- `-pr hal/mcu/stm32f103c8` picks the microcontroller, the STM32F103C8.

The first build downloads the compiler and libraries, which take about 3 GB of
disk space. Later builds only take a few seconds.

The build ends with the size of the program, in bytes. `text` is roughly how
much flash memory it uses:

```text
   text    data     bss     dec     hex filename
  18744      24    2692   21460    53d4 .../MinSizeRel/blinky
```

The files are in `build/stm32f103c8-clang-23/MinSizeRel/`:

| File | What it's for |
| --- | --- |
| `blinky.hex`, `blinky.bin` | Putting the program on a board. |
| `blinky` | Debugging. |
| `blinky.S`, `blinky.demangled.S` | Reading the assembly code. |

## 👀 How it works

This is all of `main()`:

```cpp
int main()
{
  // Set first, so that a failure while initializing the platform blinks the
  // status LED too
  std::set_terminate(terminate_handler);
  initialize_platform();

  using namespace std::chrono_literals;

  auto led = resources::status_led();

  std::printf("Starting blinky...\n");

  // Toggle the status LED and print a count every half second
  for (hal::u32 count = 0; true; count++) {
    led->level(not led->level());
    std::printf("count = %" PRIu32 "\n", count);
    hal::sleep_for(500ms);
  }
}
```

`main()` never mentions the STM32. It asks for `resources::status_led()`, and
gets something that works like an output pin. Which pin that is gets decided in
`platforms/stm32f103c8.cpp`:

```cpp
hal::static_ref<hal::output_pin> status_led()
{
  static hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });
  return led;
}
```

That's the main idea of libhal. Your application uses interfaces, such as
`hal::output_pin`, and each board decides which driver is behind them. To
support another board, you add a file to `platforms/` and leave `main.cpp`
alone.

## 💾 Put it on a board

The template is for boards with an STM32F103C8 and an 8 MHz crystal, such as
the **Blue Pill**. It blinks the LED on pin PC13 and prints on pin PA9.

You can load the program in two ways. A debug probe is easier, and also lets you
[debug your program](user_guide/debugging.md).

=== "Debug probe"

    You need a probe such as an ST-Link V2. Connect it to the board's `SWDIO`,
    `SWCLK`, `GND` and `3V3` pins.

    Install [pyOCD](https://pyocd.io/) and its support for this chip:

    ```bash
    pipx install pyocd
    pyocd pack install stm32f103c8
    ```

    Then load the program, which starts right away:

    ```bash
    pyocd flash -t stm32f103c8 build/stm32f103c8-clang-23/MinSizeRel/blinky.hex
    ```

=== "USB to serial adapter"

    You need an adapter that uses **3.3 V** signals. Connect it like this:

    | Adapter | Board |
    | --- | --- |
    | `TX` | `PA10` |
    | `RX` | `PA9` |
    | `GND` | `GND` |
    | `3V3` | `3V3` |

    Leave `3V3` unconnected if the board gets its power from its own USB port.

    1. Move the `BOOT0` jumper to `1` and press the reset button. The chip now
       waits for a program instead of running one.
    2. Install [stm32loader](https://pypi.org/project/stm32loader/) and load the
       program. Replace `<port>` with
       [your adapter's port](#which-serial-port-do-i-use).

        ```bash
        pipx install stm32loader
        stm32loader -e -w -v -p <port> build/stm32f103c8-clang-23/MinSizeRel/blinky.bin
        ```

    3. Move the `BOOT0` jumper back to `0` and press the reset button.

!!! tip "On Windows"

    Ubuntu can't reach USB devices by default. Install the loading tool in
    Windows instead, and run it there on the file that Ubuntu built. Running
    `explorer.exe .` in Ubuntu opens the current folder in Windows.

The LED now changes every half second. 🎉

## 💬 See what it prints

The program prints at 115200 baud on pin PA9, so this needs the USB to serial
adapter, connected as above.

Open [Web Serial](https://libhal.github.io/web-serial/) in Chrome or Edge,
choose 115200 baud and connect to your adapter. Press the board's reset button,
and you'll see:

```text
Starting blinky...
count = 0
count = 1
count = 2
```

## ✏️ Change something

In `main.cpp`, change `500ms` to `100ms`. Build and load the program again, and
the LED blinks faster.

## ⚡️ Build types

libhal builds the smallest program it can by default. For another build type,
add `-s build_type=<type>` and `--build=missing`:

```bash
conan build . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 -s build_type=Debug --build=missing
```

| Build type | Use it for |
| --- | --- |
| `MinSizeRel` | The smallest program. This is the default. |
| `Release` | The fastest program. |
| `Debug` | Stepping through your code. The program is much bigger. |

`--build=missing` builds the libraries on your computer, since libhal only
provides them ready-made for `MinSizeRel`. Each build type gets its own folder,
such as `build/stm32f103c8-clang-23/Debug/`.

## 🩹 If something goes wrong

### Conan says a prebuilt package is missing

```text
ERROR: Missing prebuilt package for 'libhal/5.0.0-alpha.42'
```

First check that the command has both `-pr:a hal/tc/llvm-23` and
`-pr hal/mcu/stm32f103c8`. If it does, add `--build=missing` to build the
package on your computer.

### CMake says the compiler isn't a full path

```text
The CMAKE_CXX_COMPILER: ... is not a full path to an existing compiler tool.
```

The compiler this folder was built with is gone. Delete the `build` folder and
build again.

### The LED blinks twice, then pauses

The program crashed. `terminate_handler()` in `runtime.cpp` blinks the LED this
way when an exception isn't caught.

### Which serial port do I use?

=== "Linux"

    Run this with the adapter unplugged and again with it plugged in. The new
    entry is your port, such as `/dev/ttyUSB0` or `/dev/ttyACM0`.

    ```bash
    ls /dev/ttyUSB* /dev/ttyACM*
    ```

=== "macOS"

    Run this with the adapter unplugged and again with it plugged in. The new
    entry is your port, such as `/dev/tty.usbserial-14240`.

    ```bash
    ls /dev/tty.usb*
    ```

=== "Windows"

    Open Device Manager and expand **Ports (COM & LPT)**. The entry that appears
    when you plug the adapter in is your port, such as `COM3`.

    ![Device Manager with a serial adapter on COM3](./assets/device-manager.png)

### I don't have permission to open the port

On Linux, add yourself to the group that can use serial ports, then log out and
back in:

```bash
sudo usermod -a -G dialout $USER
```

## 🧭 Where to go next

- [Set up VS Code](user_guide/setup_vscode.md) to get code completion.
- [Debug your program](user_guide/debugging.md) while it runs on the board.
- [Browse the APIs](https://libhal.github.io/api/) of every libhal library.
