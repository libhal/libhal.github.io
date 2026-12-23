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

## 🪨 Foundation libraries

`libhal` itself is built on these two. They have nothing to do with hardware, so
you can use them in other projects too:

- **[scatter_span](https://github.com/libhal/scatter_span)** lets a function
  take data that's in several pieces of memory, without copying it into one
  piece first. `libhal` uses it in interfaces such as `hal::i2c`.
- **[mp-units](https://github.com/libhal/mp-units)** adds units to numbers, such
  as volts and hertz, so that the compiler can find mistakes with them. `libhal`
  uses it for sensor readings and more. This is our copy of the
  [mp-units](https://mpusz.github.io/mp-units/) project.

## 🧱 Core libraries

Applications and the other libraries share these:

- **[libhal](https://github.com/libhal/libhal)** has the interfaces that every
  driver implements or uses, and the exceptions that drivers throw when
  something goes wrong.
- **[libhal-util](https://github.com/libhal/libhal-util)** has adapters, such as
  `hal::bit_bang_i2c`, and functions that help you write drivers and
  applications, such as `hal::divide()`.
- **[libexcept](https://github.com/libhal/libexcept)** is the code that runs
  when an exception is thrown and caught on a microcontroller. It's built to be
  fast, and an application can choose whether to use it.

## 🧠 Platform libraries

A platform library has the drivers for one kind of hardware or operating system:

| Library | Platform | Ready for libhal 5 |
| --- | --- | --- |
| [libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu) | Microcontrollers with an Arm Cortex-M processor | STM32F1 only |
| [libhal-micromod](https://github.com/libhal/libhal-micromod) | [MicroMod](https://www.sparkfun.com/micromod) boards. It uses the right platform library for your board. | STM32F1 only |
| [libhal-mac](https://github.com/libhal/libhal-mac) | Computers with macOS | In progress |
| [libhal-linux](https://github.com/libhal/libhal-linux) | Computers with Linux | Not yet |
| [libhal-picosdk](https://github.com/libhal/libhal-picosdk) | Raspberry Pi Pico | Not yet |

Platform libraries are sorted by the kind of processor, not by the company that
makes it. `libhal-arm-mcu` is for Arm Cortex-M microcontrollers from every
company, and RISC-V microcontrollers will share one library in the same way.

In rare cases, a platform gets its own library, because it has nothing to share
with the others. The Raspberry Pi Pico has an Arm Cortex-M processor, but its
drivers use Raspberry Pi's own library, the Pico SDK. So they're in
`libhal-picosdk`, not in `libhal-arm-mcu`.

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

## 🔌 USB library

[libhal-usb](https://github.com/libhal/libhal-usb) has drivers that make your
application act as a USB device, such as a serial port that a computer can
connect to. Like a device library, it only uses interfaces, so it works on any
platform that has implementations of libhal's USB interfaces. It's ready for
libhal 5.

## 🧵 Concurrency libraries

Concurrency means that an application works on several things at once, such as
with the threads of an operating system. These libraries make waiting in libhal
work with one way of doing that, so that other threads can run while a driver
waits:

| Library | What it's for | Ready for libhal 5 |
| --- | --- | --- |
| [libhal-freertos](https://github.com/libhal/libhal-freertos) | FreeRTOS, a real-time operating system for microcontrollers | Yes |

Libraries for other real-time operating systems, or for other kinds of threads,
belong here too.

## 📬 Where a new driver goes

- **A device** goes in the library for what it does, not for who makes it. The
  TMP102 is made by Texas Instruments, and its driver is in `libhal-sensor`.
- **A microcontroller with an Arm Cortex-M processor** goes in `libhal-arm-mcu`,
  whichever company makes it. For any other kind of processor, ask first.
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
| Platform, device and concurrency libraries | `v1/` | `v2/` |
| `libhal-usb` | None | `v1/` |

New drivers go in the folder for libhal 5.

## 🛠️ Build tools

You don't need to know how these work to write a driver, but you may see their
names:

- **[llvm-toolchain](https://github.com/libhal/llvm-toolchain)** is the
  toolchain: the compiler and the other tools that turn your code into a
  program, such as the linker and the C++ standard library. It also has the
  tools that format your code and check it for mistakes. Conan downloads it the
  first time you build something.
- **[conan-config2](https://github.com/libhal/conan-config2)** sets up Conan for
  libhal. It has the application template, the `conan hal` command, and the
  build profiles, which tell Conan which chip you have and which compiler to
  use. You installed it in [Getting Started](../getting_started.md).
- **[libhal-cmake-util](https://github.com/libhal/libhal-cmake-util)** has the
  CMake functions that our libraries use, such as `libhal_add_library()`. A
  library only has to list its files.
- **[ci](https://github.com/libhal/ci)** has the scripts that GitHub runs for
  our repos. They build and test every pull request, and publish new versions
  and the API docs.
