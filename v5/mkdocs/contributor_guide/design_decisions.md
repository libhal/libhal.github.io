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

- **They need less ROM, because each class is only compiled once.** For example,
  consider a sensor driver that requires an I2C driver. With virtual functions,
  the sensor driver works with every type of I2C driver. A template class is
  instantiated for each type of I2C driver, and each instance takes up space.
- **The instances of template classes add up.** Each instance of the sensor
  driver is a different type. If a template class uses the sensor driver, it's
  instantiated for each of these types too, and so is every template class above
  it. With virtual functions, a new type of I2C driver only adds its own code
  and its own vtable. Everything that uses the interface stays the same.
- **Virtual functions cost very little.** Each class that implements an
  interface has a [vtable](interface_guidelines.md#how-virtual-functions-work)
  in ROM, which all objects of that class share. The vtables of different
  classes that implement the same interface have the same structure and size.
  For example, the vtable of an output pin driver takes 20 bytes. Each driver
  object stores a pointer to the vtable of its class, which takes 4 bytes of
  RAM. Each call is an indirect call through the vtable, which takes a few more
  clock cycles. For example, setting a pin on an STM32F103 at 72 MHz takes about
  34 clock cycles with a virtual function, and 30 with a normal function call.
- **The driver can be selected at run time**, and a unit test can replace it
  with a mock.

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

    [Compare both versions][template_godbolt] on Compiler Explorer. In the
    output of the template class, every function of the sensor driver appears
    twice, once for each instance.

A template class can be faster if the call is inlined. That's why we allow
template classes for small adapters, such as `hal::lambda_output_pin`, which do
little more than pass a call on.

[Interface Guidelines](interface_guidelines.md) explains how virtual functions
work, and how libhal's interfaces are designed.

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
it requires about 3.6 kB of ROM, and throws an exception about 14 times faster
than LLVM's default implementation.

With LLVM 23 on an Arm Cortex-M processor without an FPU, exceptions need this
much RAM:

| Contents | Size | Needed | Explanation |
| --- | --- | --- | --- |
| Cached unwind instructions | 32 bytes | Once per application | Make each throw faster |
| Control block | 164 bytes | Per thread | Tracks the exception that's being thrown |
| Two exception objects of 48 bytes | 96 bytes | Per thread | Store the exceptions that the code throws |

- **The unwind instructions** describe how to restore the registers that a
  function has saved on the stack. Each throw starts by unwinding one of
  libexcept's own functions, such as `__cxa_throw()`. libexcept looks up the
  instructions of these four functions when the program starts, and caches them
  in RAM. This makes each throw faster, because it doesn't have to search for
  them again. All threads share the cache.
- **The control block** contains everything that libexcept needs to find the
  right `catch` block and to continue there: a copy of the processor's registers
  (64 bytes), the types that a `catch` block can use to catch the exception (68
  bytes), and the current state of the search (32 bytes). Each thread has its
  own, because several threads can throw an exception at the same time.
- **The exception objects** are what the code throws, such as a
  `hal::timed_out`. Each one needs up to 48 bytes, which consist of a header of
  24 bytes and the object itself. The largest one in libhal is
  `hal::out_of_range`, which takes 20 bytes. The sum is rounded up for 8-byte
  alignment. With LLVM's default implementation, the header alone takes 128
  bytes. Each thread needs memory for two, so that a `catch` block can throw a
  different exception while the first one still exists.

With an FPU, each control block needs another 64 bytes for the floating-point
registers `d8` to `d15`.

For example, an STM32F103C8 has 64 kB of ROM and 20 kB of RAM. libexcept takes
about 5.5% of its ROM, regardless of the number of threads. The RAM depends on
the number of threads:

| Threads | RAM for exceptions | Share of the 20 kB |
| --- | --- | --- |
| 1 | 292 bytes | 1.4% |
| 3 | 812 bytes | 4.0% |

**We consider this an acceptable minimum for every application that uses
libhal.**

[Error Handling Guidelines](error_handling_guidelines.md) explains how to use
them.

## ⏳ Functions are blocking operations

**libhal's functions are blocking operations. The application determines what
the processor does while a call blocks.**

There are non-blocking alternatives to this design. A function could register a
completion callback and return immediately. It could also be a coroutine. An
early version of libhal 5 used coroutines, but they were removed for two
reasons:

- **Every function that takes part in the suspension has to be a coroutine.** A
  function that uses `co_await` to wait for a coroutine becomes a coroutine as
  well. A normal function can also call a coroutine, but it then has to resume
  the coroutine itself until it's done, and determine what to do in the
  meantime.
- **Each coroutine has a cost.** The compiler generates additional code to
  suspend, resume and destroy it. The coroutine frame, which stores its state
  while it's suspended, takes up RAM. For example, the size of our USB demo
  decreased from 64 kB to 41 kB when we removed the coroutines.

In the current design, a driver only specifies what it blocks on. It calls
`hal::sleep_for()` to block for a duration, and uses a `hal::notifier` to block
until an event occurs, such as an interrupt. How the call blocks is determined
by a **waiter**, which the application selects. For example, a waiter can put
the processor to sleep until the next interrupt, or let an RTOS run other
threads. The code of the driver is the same in both cases.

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

Many microcontrollers don't have an FPU, so floating-point operations are
implemented in software, which requires a lot of time and memory. On these
microcontrollers, integers are 2 to 5 times faster.

The integers have 64 bits, because the range of 32 bits is too small. For
example, calculating the power for 5 V and 100 mA in these units already
overflows a 32-bit integer. The measurements are in the [Driver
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

Many small systems don't have a heap. Other systems only allow allocations when
the program starts, because later allocations can fail.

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

[Ecosystem Organization](ecosystem.md) lists the libraries.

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

The major version is part of every mangled name, so that one application can
contain drivers for libhal 5 and for a later version. Adapters can then connect
the interfaces of the two versions.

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

[Moving from libhal 4](../user_guide/moving_from_libhal_4.md) shows how to
change existing code.

## 💡 Suggest a change

To propose a change, open an issue in
[libhal](https://github.com/libhal/libhal/issues). Describe the problem as well
as your solution. If possible, include measurements, such as the size and speed
of both versions on a real chip.

[template_godbolt]: https://godbolt.org/z/9x7fE465M
