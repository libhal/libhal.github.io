# 🗃️ Ecosystem Organization

libhal isn't one big library. It's split into many small ones, so that an
application only has to download the parts that it uses. Each library has its
own repo (short for repository, a project's folder on GitHub) in the
[libhal organization](https://github.com/libhal).

This page helps you find the right one, whether you're looking for a driver or
want to add your own.

## 🗺️ How it fits together

An application uses a platform library for the hardware it runs on, and device
libraries for the parts that are connected to it:

```mermaid
flowchart TD
  app["Your application"]
  platform["Platform library<br>libhal-arm-mcu"]
  device["Device libraries<br>libhal-sensor, libhal-display"]
  core["libhal<br>The interfaces"]
  app --> platform & device
  platform --> core
  device --> core
```

Both kinds use `libhal`, which has the interfaces, but they don't use each
other. The application connects them, so any device driver works with any
platform that has the implementations it needs.

## 🧱 Core libraries

| Library | What it has |
| --- | --- |
| [libhal](https://github.com/libhal/libhal) | The interfaces, exceptions and units |
| [libhal-util](https://github.com/libhal/libhal-util) | Adapters, and functions that help you write drivers and applications |
| [libhal-usb](https://github.com/libhal/libhal-usb) | What a USB device needs, such as a serial port over USB |
| [libhal-freertos](https://github.com/libhal/libhal-freertos) | Makes waiting and printing work with threads, for applications that use the FreeRTOS operating system |
| [libexcept](https://github.com/libhal/libexcept) | Handles C++ exceptions on microcontrollers, and is built to do it fast |

## 🧠 Platform libraries

A platform library has the drivers for one kind of hardware or operating system:

| Library | Platform | Ready for libhal 5 |
| --- | --- | --- |
| [libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu) | Microcontrollers with an Arm Cortex-M processor | STM32F1 only |
| [libhal-micromod](https://github.com/libhal/libhal-micromod) | [MicroMod](https://www.sparkfun.com/micromod) boards. It uses the right platform library for your board. | STM32F1 only |
| [libhal-mac](https://github.com/libhal/libhal-mac) | Computers with macOS | In progress |
| [libhal-linux](https://github.com/libhal/libhal-linux) | Computers with Linux | Not yet |
| [libhal-picosdk](https://github.com/libhal/libhal-picosdk) | Raspberry Pi Pico | Not yet |

## 🎛️ Device libraries

Device libraries are sorted by what the device does:

| Library | Devices | Ready for libhal 5 |
| --- | --- | --- |
| [libhal-actuator](https://github.com/libhal/libhal-actuator) | Motors and servos | Yes |
| [libhal-display](https://github.com/libhal/libhal-display) | Displays and LEDs | Yes |
| [libhal-expander](https://github.com/libhal/libhal-expander) | Chips that add pins, buses or other peripherals | Yes |
| [libhal-sensor](https://github.com/libhal/libhal-sensor) | Sensors | Yes |
| [libhal-input](https://github.com/libhal/libhal-input) | Buttons, game controllers and other things that people control | Not yet |
| [libhal-iot](https://github.com/libhal/libhal-iot) | Wi-Fi and other network devices | Not yet |
| [libhal-storage](https://github.com/libhal/libhal-storage) | SD cards and memory chips | Not yet |

"Yes" doesn't mean that every driver from libhal 4 is there. The
[API docs](https://libhal.github.io/api/) list the drivers that each library
has.

## 📬 Where a new driver goes

- **A device** goes in the library for what it does, not for who makes it. The
  TMP102 is made by Texas Instruments, and its driver is in `libhal-sensor`.
- **A microcontroller with an Arm Cortex-M processor** goes in `libhal-arm-mcu`,
  whichever company makes it.
- **An adapter** goes in `libhal-util`.

If nothing fits, open an [issue](https://github.com/libhal/libhal/issues) and
ask before you start. [Writing a Driver](writing_a_driver.md) shows what to do
next.

## 📁 Version folders

Most repos have a folder for each major version, such as `v1/` and `v2/`. That
way, we can still fix the old version while we work on the new one.

Each library counts its own versions, so the folder for libhal 5 has a different
number in each repo:

| Library | libhal 4 | libhal 5 |
| --- | --- | --- |
| `libhal` | `v4/` | `v5/` |
| `libhal-util` | `v5/` | `v6/` |
| Platform and device libraries | `v1/` | `v2/` |
| `libhal-usb` | None | `v1/` |

New drivers go in the folder for libhal 5.

## 🛠️ Build tools

You don't need to know these to write a driver, but you may see their names:

| Repo | What it's for |
| --- | --- |
| [conan-config2](https://github.com/libhal/conan-config2) | The build profiles, the application template and the `conan hal` command. You installed it in [Getting Started](../getting_started.md). |
| [llvm-toolchain](https://github.com/libhal/llvm-toolchain) | The compiler. Conan downloads it for you. |
| [libhal-cmake-util](https://github.com/libhal/libhal-cmake-util) | The CMake functions that our libraries use, such as `libhal_add_library()` |
| [ci](https://github.com/libhal/ci) | The scripts that build, test and publish every library |
