# 📜 Design Philosophy

People use libhal on many kinds of hardware, from small microcontrollers to
computers. These are the goals that we have for every interface, driver and
library. When you have to choose between two designs, pick the one that fits
these goals better.

[Driver Guidelines](driver_guidelines.md) turns these goals into rules for
writing drivers.

## D.1 Multi Targeted

**The same driver should work on every platform that has what it needs.**

Suppose that you write a driver for a temperature sensor and use it with an
STM32F103. Later, someone wants to use the same sensor with a different
microcontroller, or with a computer. They shouldn't have to write the driver
again.

That's why device drivers and adapters only use interfaces, such as `hal::i2c`.
They work on any platform that has implementations of those interfaces.

Platform libraries are different, because each one controls the hardware of a
single platform. But they should still compile on a computer, so that we can
test the parts that don't need the hardware.

## D.2 General

**An interface should only have what most hardware can do.**

Many microcontrollers have special features that others don't. If an interface
had a setting for one of those features, most of its implementations couldn't
support it. An application that used the setting would then only work on some
platforms, even though it only uses interfaces.

So a setting that's special to one platform belongs in that platform's driver.
For example, the STM32F1 only has 512 bytes of memory for USB packets, so its
driver lets the application choose a packet size for each endpoint. The USB
interfaces don't have that setting.

## D.3 Safe & Reliable

**Every design decision should make mistakes harder to make and easier to
find.**

People use libhal to build things that can hurt someone when they go wrong, such
as robots with strong motors. The best API is one where an invalid input is
impossible. For example, a motor's power is a `hal::spercent16`, which can only
hold values from -100% to 100%, so nobody can ask for 500%.

In the long term, we want libhal to be ready for functional safety
certification. That's an official check that a system stays safe when something
in it fails. The standards are IEC 61508 for industrial machines and ISO 26262
for cars. Consider whether your design helps with that goal or gets in its way.

## D.4 Tested & Testable

**Test code where it will be used, and design it so that it's easy to test.**

A driver can follow its datasheet exactly and still not work. Datasheets have
mistakes, and it's easy to misunderstand them. So the most important test for a
driver is to run it on real hardware.

Unit tests are small programs that check code on your computer. To test a driver
this way, you replace the interfaces that it uses with mocks, which is code that
answers like the real hardware would. These tests can take days to write by
hand, so we prefer to have a large language model (LLM) write them. [Writing a
Driver](writing_a_driver.md#test-it) explains how.

Unit tests are also the first code that uses a new API, so read them to find out
whether it's easy to use. If something is hard to test, its API may have a
problem. Look at the design again before you work around it.

We also plan to test on real hardware automatically, whenever code changes.

## D.5 Fast Builds

**Building an application shouldn't take longer than it has to.**

When a build takes several minutes, people test their changes less often, and
mistakes are harder to find. So we publish our libraries already compiled for
the toolchains that we support, and most of the time, an application only has to
compile its own code.

## D.6 Portable

**Only platform libraries may have code for one operating system or one kind of
processor.**

The same code has to work on microcontrollers with no operating system, and on
computers with Linux, macOS or Windows. If a sensor driver used a Linux function
to wait, it wouldn't compile for a microcontroller at all.

When you need something that an operating system usually provides, use libhal's
version of it. For example, use `hal::sleep_for()` to wait, and
`hal::basic_lock` to protect something that several threads use. The application
or platform provides the code behind them.

Our unit tests don't run on Windows yet. See
[ci#95](https://github.com/libhal/ci/issues/95).

## D.7 Explicit Over Implicit

**Everything that an object uses should be visible where the object is
created.**

When you read an application, you should be able to see how its parts are
connected:

```cpp
hal::stm32f1::dma_i2c i2c(hal::stm32f1::peripheral::i2c1, clock);
hal::sensor::tmp102 sensor(i2c);
```

These two lines tell you that the sensor is on the `i2c1` bus. The alternative
is that the driver has to discover which bus its sensor is on. That would make
the driver much more complex. It would also mean more global variables and less
local state, which is harder to reason about.

Waiting is the one exception. An application chooses how to wait once, when it
starts, and `hal::sleep_for()` uses that choice everywhere. If it had to be a
parameter, then every driver that uses another driver would have to pass it
along, even if it never waits itself.

## D.8 Memory Safety Through Ownership

**It should always be clear which part of the program owns an object, and
nothing should use an object after it's destroyed.**

Suppose that a driver keeps using an I2C bus that was already destroyed. That
part of memory may now hold something completely different, so the program can
crash, or it can keep running and do the wrong thing. This is one of the hardest
kinds of mistakes to find.

To prevent it, every object has one owner, which decides when it's created and
destroyed:

- **The application owns the drivers.** It creates them directly, and they don't
  use the heap.
- **A driver owns its members**, such as its settings, and stores them directly.
- **A driver that uses an object it doesn't own**, such as a bus, stores it as a
  `hal::ref`. The driver must be destroyed before that object is.

The compiler can find many of these mistakes when parameters are marked with
`[[clang::lifetimebound]]`, but not all of them. The style guide shows
[how to store references](style.md#s62-storing-references).

## D.9 Fast & Compact

**An application should only pay for what it uses.**

Microcontrollers don't have much memory or speed. An STM32F103C8 has 64 KB of
flash memory for the whole program and 20 KB of RAM. Every byte that a driver
takes is one that the application can't use.

So let the hardware do as much of the work as it can, and make sure that a
feature nobody uses doesn't end up in the program. Measure the size and speed of
your code instead of guessing. The results are often surprising, and the
[Driver Guidelines](driver_guidelines.md#division) have some examples.

## D.10 Minimalist

**Only add something when a real driver or application needs it.**

It's tempting to add a function because someone may need it one day. But each
one has to be documented, tested and maintained, and people have to learn what
it does. Once they use it, it's also hard to remove or change.

It's easy to add something later, when there's a real example of how it will be
used. That example also makes the design better.
