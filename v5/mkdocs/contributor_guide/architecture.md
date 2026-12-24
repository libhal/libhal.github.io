# 🏗️ Design Decisions

These are the big decisions behind libhal 5, and the reason for each one. Read
this if you wonder why libhal works the way it does, or before you suggest
changing it.

Several of them changed since libhal 4. [What
changed](#what-changed-since-libhal-4) lists those, and the [libhal 4
page](https://libhal.github.io/4/contributor_guide/architecture/) has the
original reasons.

## 🔗 Interfaces with virtual functions

**Drivers and applications only know interfaces, and find out which driver they
have when the program runs.**

C++ can also decide this when the program is compiled, with templates. That
saves the cost of a virtual function call, but almost everything that uses a
driver has to become a template too. Then it takes longer to compile, the error
messages are harder to read, and you can't choose a driver while the program
runs.

The cost is small. On an STM32F103 at 72 MHz, setting a pin takes about 30 clock
cycles with a normal function call, and 34 with a virtual one.

[Interface Guidelines](interface_design.md) explains how virtual functions work,
and how we design interfaces.

## 🚨 Exceptions for errors

**libhal reports errors with C++ exceptions, not with return values.**

Almost anything can fail. A pin may be on another chip that's connected over
I2C, so even turning on an LED can go wrong. If every function returned an
error, all of the code between the driver and the application would have to
check for it and pass it on, even if it can't do anything about it.

With exceptions, only two places need to care: the one that finds the problem,
and the one that solves it. Everything in between stays simple, and pays nothing
when nothing goes wrong.

People often avoid exceptions on microcontrollers, because they used to be slow
and large. We measured them, and wrote our own library for them,
[libexcept](https://github.com/libhal/libexcept#performance). On an STM32F103,
it needs about 3.6 kB, and throws about 14 times faster than the compiler's own
version.

[Error Handling Guidelines](error_handling.md) explains how to use them.

## ⏳ Functions wait until they're done

**A libhal function returns when its work is finished. The application chooses
what happens while it waits.**

There are other ways to do this. A function could return right away and call you
back later, or it could be a coroutine, a function that can pause. We built an
early version of libhal 5 with coroutines, and removed them again:

- **They spread everywhere.** If a driver uses a coroutine, everything that
  calls it has to be one too.
- **They make programs larger.** Our USB demo went from 64 kB to 41 kB without
  them.

Now a driver simply calls `hal::sleep_for()` or waits on a `hal::notifier`. On a
small microcontroller, that puts the processor to sleep. With an operating
system, it lets other threads run. The driver is the same for both.

[How Waiting Works](../user_guide/waiting.md) explains the details.

## 🔔 Callbacks are objects

**To react to an interrupt, you pass an object with a function for the interrupt
to call. The driver only keeps its address.**

libhal 4 used `hal::callback`, which stores a copy of any function or lambda.
That has a fixed size, so every driver needed room for the largest one, and a
lambda that captured too much didn't compile.

An object can hold as much as it needs, and your application decides where it
lives. In return, it must exist for as long as the interrupt can call it. The
`hal::subscription` that you get back takes care of that: when it's destroyed,
the callback is removed.

## 🔢 Integers instead of floating point

**Measurements are 64-bit integers in small units, such as microvolts.**

Many microcontrollers can't calculate with floating-point numbers in hardware,
so it takes a lot of time and memory. Integers are 2 to 5 times faster on those.

We chose 64 bits because 32 are too few. The power of 5 V at 100 mA, in the
small units that we use, is already too large for them. The [Driver
Guidelines](driver_guidelines.md#integers) have the measurements.

## 📏 A library for units

**Values have their unit in their type, with
[mp-units](https://github.com/mpusz/mp-units).**

A `hal::hertz` can't be confused with a number of kilohertz or volts, because
that doesn't compile. This finds mistakes that are otherwise hard to notice, and
it costs nothing when the program runs.

libhal 4 didn't use a units library, because none of them were easy enough to
use at the time.

## 📦 Drivers without the heap

**You create a driver by calling its constructor, and choose where it's stored.
No driver allocates memory by itself.**

Many small systems don't have a heap, which is memory that a program can ask for
while it runs. Others only allow it when the program starts, because asking for
memory later can fail.

Creating drivers directly also lets the compiler check how long they exist, and
warn you if one uses something that's already gone.

## 🧩 Helpers outside of interfaces

**An interface only has what drivers must implement. Everything else is a normal
function in `libhal-util`.**

For example, `hal::i2c` only has `transaction()`. `hal::write()` and
`hal::read()` call it, and work with every I2C driver. We can add helpers
without touching the interface, and a program only contains the ones it uses.

## 🗂️ Many small libraries

**The interfaces are in their own library, `libhal`, which should change as
little as possible.**

Every other library depends on it. If the interfaces, helpers and drivers were
in one library, each new driver would be a new version of everything. Now a
sensor driver can change without anyone else noticing.

[Ecosystem Organization](organization.md) lists the libraries.

## 🚚 Conan and compiled packages

**You get our libraries, and even the compiler, with Conan. They're already
compiled.**

C++ has no standard way to add a library, and tools from chip vendors often only
work with their own chips. With Conan, everybody gets the same compiler and the
same settings on every computer.

Our packages are compiled for each processor that we support, so building an
application only takes as long as its own code. libhal 4 started without that,
and compiled everything each time.

## ✨ Modern C++

**We use new C++ features as soon as our compiler supports them, if they make
libhal safer or easier to use.**

libhal 5 needs C++23, and uses modules (`import hal;`) instead of headers. For
now, it only works with LLVM 23, because it's the first compiler that has
everything we need. The [Style Guide](style.md) explains how we use these
features.

We can do this because the compiler comes with Conan. Nobody has to wait until
their computer or their chip vendor gets a new one.

## 🧾 Our own register definitions

**We write down the registers of a chip ourselves, instead of using the vendor's
files.**

Vendor files use the same names for different things. If a program used the
files of two chips, they wouldn't work together. Many also have licenses that
only allow them for the vendor's own chips.

We take the information from the public reference manuals, and only write down
the registers that a driver uses.

## 🏷️ The version in the namespace

**Everything is in a namespace with its major version, such as
`hal::inline v5`.**

You never have to write the `v5`. It's there so that code for libhal 4 and
libhal 5 can't be mixed up when a program is linked. The
[Style Guide](style.md#s46-versioned-inline-namespaces) has the rules.

## 🧪 Tests

**The most important test of a driver is on real hardware.** Unit tests are for
code that doesn't need any, such as math. We write them with
[Boost.UT](https://github.com/boost-ext/ut), because it's small, compiles
quickly and has no macros.

All of our libraries share the same automatic checks, which are in the
[ci](https://github.com/libhal/ci) repository. When we improve them, every
library benefits.

## 🔄 What changed since libhal 4

| Topic | libhal 4 | libhal 5 |
| --- | --- | --- |
| Numbers | `float` | Integers in small units |
| Units | Plain numbers | Types with units |
| Callbacks | `hal::callback` | Callback objects and subscriptions |
| Code | Headers | Modules |
| Creating drivers | Often from a manager, such as `acquire_channel()` | By calling their constructor |
| Waiting | A clock, or a function that the driver takes | `hal::sleep_for()` and `hal::notifier` |
| Compilers | GCC and Clang | LLVM 23 for now |

## 💡 Suggest a change

Open an issue in [libhal](https://github.com/libhal/libhal/issues). Explain what
problem you have, not only what you'd change. The best arguments are numbers,
such as the size and speed of both versions on a real chip.
