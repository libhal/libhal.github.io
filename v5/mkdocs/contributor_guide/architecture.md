# 🏗️ Design Decisions

This page describes the most important design decisions of libhal 5, and the
reasons for each one. Read it to understand why libhal works the way it does, or
before you propose a change to it.

Several decisions have changed since libhal 4. They're listed in [What changed
since libhal 4](#what-changed-since-libhal-4), and the original reasons are on
the [libhal 4 page](https://libhal.github.io/4/contributor_guide/architecture/).

## 🔗 Interfaces with virtual functions

**Drivers and applications use interfaces, and the actual driver is selected at
run time.**

C++ can also select the driver at compile time, with template classes. We use
virtual functions instead, for these reasons:

- **They need less ROM when a driver is used more than once.** For example,
  consider a sensor driver that requires an I2C driver. With virtual functions,
  the sensor driver is compiled once, and works with every I2C driver. A
  template class is instantiated for each type of I2C driver, and each instance
  takes up space, so a program that uses two types contains the code of the
  sensor driver twice.
- **They cost very little.** Each driver class has a
  [vtable](interface_design.md#how-virtual-functions-work) in ROM, which is a
  list of pointers to its functions. For example, the vtable of the output pin
  driver for the STM32F103 takes 20 bytes, and all output pins share it. Each
  driver object stores a pointer to the vtable, which takes 4 bytes of RAM. Each
  call takes a few more clock cycles, because the processor has to read the
  address of the function from the vtable first. For example, setting a pin on
  an STM32F103 at 72 MHz takes about 34 clock cycles with a virtual function,
  and 30 with a normal function call.
- **The driver can be selected at run time**, and a unit test can replace it
  with a mock, which is simple code that takes the place of the real driver.

??? example "How much ROM does a template class need?"

    We tested a sensor driver that requires an I2C driver. The program has two
    sensors, and each one is connected to a different type of I2C driver.

    With virtual functions, the sensor driver accepts every I2C driver, so both
    sensors use the same code:

    ```cpp
    class my_sensor
    {
    public:
      my_sensor(i2c& p_bus, uint8_t p_address);
      vector3 acceleration();
      // ...
    };

    my_sensor sensor1(p_hardware_i2c, 0x68);
    my_sensor sensor2(p_bit_bang_i2c, 0x69);
    ```

    If the sensor driver is a template class, it's instantiated for each type of
    I2C driver:

    ```cpp
    template<class I2c>
    class my_sensor
    {
    public:
      my_sensor(I2c& p_bus, uint8_t p_address);
      vector3 acceleration();
      // ...
    };

    my_sensor<hardware_i2c> sensor1(p_hardware_i2c, 0x68);
    my_sensor<bit_bang_i2c> sensor2(p_bit_bang_i2c, 0x69);
    ```

    These are the sizes for a Cortex-M3:

    | | Virtual functions | Template class |
    | --- | --- | --- |
    | Code of the sensor driver | 940 bytes | 2 instances of 894 bytes |
    | Vtables of the I2C drivers | 2 vtables of 12 bytes | None |
    | Total | 964 bytes | 1,788 bytes |

    [Compare both versions][template_godbolt] on Compiler Explorer, a website
    that shows what a compiler makes from your code. In the output of the
    template class, every function of the sensor driver appears twice, once for
    each instance.

A template class can be faster if the call is inlined, which means that the
compiler replaces the call with the code of the function. That's why we allow
template classes for small adapters, such as `hal::lambda_output_pin`, which do
little more than pass a call on.

[Interface Guidelines](interface_design.md) explains how virtual functions work,
and how libhal's interfaces are designed.

## 🚨 Exceptions for errors

**libhal reports errors with C++ exceptions, not with return values.**

Almost every operation can fail. For example, a pin can belong to another chip
that's connected over I2C, so even turning on an LED can result in an error. If
every function returned an error code, all of the code between the driver and
the application would have to check for errors and pass them on.

With exceptions, only the code that detects the error and the code that handles
it are involved. The code in between remains simple, and has no additional cost
if there is no error.

Exceptions are often avoided on microcontrollers, because the default
implementations of compilers such as LLVM and GCC are large and slow. libhal has
its own implementation,
[libexcept](https://github.com/libhal/libexcept#performance). On the STM32F103,
it requires about 3.6 kB of ROM and 196 bytes of RAM, and throws an exception
about 14 times faster than LLVM's default implementation.

A program also needs RAM to store the exceptions that it throws. With LLVM 23 on
a 32-bit Arm processor, each exception consists of two parts:

- **A header**, which takes 24 bytes with libexcept, and 128 bytes with LLVM's
  default implementation.
- **The exception object.** Reserve enough space for the largest one that your
  program throws. The largest exception in libhal is `hal::out_of_range`, which
  takes 36 bytes.

We recommend space for at least two exceptions per thread, so that a `catch`
block can throw a different exception while the first one still exists. With
libexcept and libhal's exceptions, this takes 128 bytes per thread. Each
exception needs 60 bytes, which are rounded up to 64 because of the alignment.

[Error Handling Guidelines](error_handling.md) explains how to use them.

## ⏳ Functions wait until they're done

**A libhal function returns when its operation is complete. The application
determines what the processor does in the meantime.**

There are alternatives to this design. A function could register a callback,
which is called when the operation is complete, and return immediately. It could
also be a coroutine, which is a function that can be suspended and resumed. An
early version of libhal 5 used coroutines, but they were removed for two
reasons:

- **Every function that takes part in the suspension has to be a coroutine.** To
  wait for a coroutine, a function uses `co_await`, which makes that function a
  coroutine as well. A normal function can also call a coroutine, but it then
  has to resume the coroutine itself until it's done, and determine what to do
  in the meantime.
- **Each coroutine has a cost.** The compiler makes a coroutine larger than a
  normal function, because it generates additional code to suspend, resume and
  destroy it. A coroutine also needs RAM to store its state while it's
  suspended. For example, the size of our USB demo decreased from 64 kB to 41 kB
  when we removed the coroutines.

In the current design, a driver only specifies what it's waiting for. It calls
`hal::sleep_for()` to wait for an amount of time, and uses a `hal::notifier` to
wait for an event, such as an interrupt. How the program waits is determined by
a **waiter**, which the application selects. For example, a waiter can put the
processor to sleep until the next interrupt, or use an operating system to run
other threads. The code of the driver is the same in both cases.

[How Waiting Works](../user_guide/waiting.md) explains the details.

## 🔔 Callbacks are objects

**To handle an interrupt, an application passes an object with a callback
function to the driver. The driver only stores the address of the object.**

libhal 4 used `hal::callback`, which stores a copy of a function or lambda. Its
size was fixed, to avoid dynamic memory allocation. Every driver had to reserve
enough memory for the largest supported lambda, and a lambda with too many
captures didn't fit, so it wouldn't compile.

A callback object can have any size, and the application determines where it's
stored. In return, it must exist for as long as the interrupt can call it. The
driver returns a `hal::subscription`, which removes the callback when it's
destroyed.

## 🔢 Integers instead of floating point

**Measurements are 64-bit integers in small units, such as microvolts.**

Many microcontrollers don't have floating-point hardware, so floating-point
calculations require a lot of time and memory. On these microcontrollers,
integers are 2 to 5 times faster.

The integers have 64 bits, because the range of 32 bits is too small. For
example, the calculation of the power for 5 V and 100 mA already exceeds it in
these units. The measurements are in the [Driver
Guidelines](driver_guidelines.md#integers).

## 📏 A library for units

**The type of a value includes its unit, which is implemented with
[mp-units](https://github.com/mpusz/mp-units).**

For example, a `hal::hertz` can't be used or passed as a value in volts by
mistake, because the program doesn't compile. This prevents errors that are
otherwise difficult to detect, and has no cost at run time.

libhal 4 didn't use a units library, because the available libraries were too
difficult to use at the time.

## 📦 Drivers without the heap

**A driver is created by calling its constructor, and the application determines
where it's stored. Drivers never allocate memory.**

Many small systems don't have a heap, which is memory that a program can
allocate at run time. Other systems only allow allocations when the program
starts, because later allocations can fail.

This also allows the compiler to analyze the lifetime of the drivers, and to
report a warning if a driver uses an object that has been destroyed.

## 🧩 Helpers outside of interfaces

**An interface only contains the functions that drivers must implement. All
other functionality is provided by free functions in `libhal-util`.**

For example, the only function of `hal::i2c` is `transaction()`. `hal::write()`
and `hal::read()` call this function, and work with every I2C driver. New
helpers can be added without changing the interface, and a program only contains
the helpers that it uses.

## 🗂️ Many small libraries

**The interfaces are in a separate library, `libhal`, which changes as rarely as
possible.**

Every other library depends on it. If the interfaces, helpers and drivers were
in a single library, each new driver would require a new version of the whole
library. With separate libraries, a change only affects the library that
contains it. For example, a change to a sensor driver doesn't require a new
version of the motor drivers.

[Ecosystem Organization](organization.md) lists the libraries.

## 🚚 Conan and compiled packages

**The libraries and the compiler are distributed as precompiled Conan
packages.**

C++ has no standard package manager, and the tools of chip vendors often only
support their own chips. With Conan, every developer uses the same compiler and
the same settings on every computer.

The packages are compiled for each supported processor, so building an
application only compiles the code of the application.

## ✨ Modern C++

**libhal uses new C++ features as soon as its compiler supports them, if they
make libhal safer or easier to use.**

libhal 5 needs C++23, and uses modules (`import hal;`) instead of headers. It
currently only supports LLVM 23, which is the first compiler that supports all
of the required features. The [Style Guide](style.md) explains how these
features are used.

This is possible because the compiler is distributed with Conan, so developers
don't depend on the compiler of their operating system or chip vendor.

## 🧾 Our own register definitions

**`libhal-arm-mcu` defines the registers of each chip itself, instead of using
the files of the vendor.**

The files of different chips define the same names with different contents, so a
program can't use the files of two chips at the same time.

The definitions are based on the public reference manuals, and only contain the
registers that a driver uses.

## 🏷️ The version in the namespace

**The last part of every namespace is the major version of the library, such as
`hal::inline v5`.**

For example, `hal::i2c` is short for `hal::v5::i2c`, and
`hal::usb::control_endpoint` is short for `hal::usb::v5::control_endpoint`. The
namespace is inline, so your code doesn't have to include the `v5`.

Each major version of a class has its own name in the compiled program, so that
one application can contain drivers for libhal 5 and for a later version.
Adapters can then connect the interfaces of the two versions.

libhal 4 doesn't have this, so it can't be combined with libhal 5. The [Style
Guide](style.md#s46-versioned-inline-namespaces) has the rules.

## 🧪 Tests

**Unit tests check our code on a computer, and drivers are also tested on real
hardware.** The unit tests for a driver replace the interfaces that it uses with
mocks. They're written with [Boost.UT](https://github.com/boost-ext/ut), because
it's small, compiles quickly and doesn't use macros. [How is libhal
tested?](../user_guide/policy.md#how-is-libhal-tested) explains how we test each
kind of code.

Most of the libraries use the same automated checks, which are defined in the
[ci](https://github.com/libhal/ci) repository, so an improvement applies to all
of them.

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

To propose a change, open an issue in
[libhal](https://github.com/libhal/libhal/issues). Describe the problem as well
as your solution. If possible, include measurements, such as the size and speed
of both versions on a real chip.

[template_godbolt]: https://godbolt.org/z/9x7fE465M
