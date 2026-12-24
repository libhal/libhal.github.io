# 🔗 Interface Guidelines

An interface is a contract (an agreement that both sides have to follow). It
tells an application what a kind of hardware can do, and every driver that
implements it has to do exactly that. These are the rules for designing one for
libhal, and the reason for each rule.

Read [Fundamentals](../user_guide/fundamentals.md) first if you haven't used
interfaces before. If you want to add support for a device, you probably need
[Writing a Driver](writing_a_driver.md) instead.

## 🗂️ How virtual functions work

An interface is a class with virtual functions, which are functions that each
driver writes its own version of. Several rules on this page come from what the
compiler does with them, so it helps to see that first.

For each driver class, the compiler makes a list with the address of each of its
virtual functions. This list is called a **vtable**. The first thing in every
object of that class is a pointer to it. These are two objects of
`hal::stm32f1::output_pin`, the STM32F1's driver for `hal::output_pin`. One
turns on an LED, and the other turns on a water pump:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/vtable.svg"
</figure>

All objects of a class share one vtable. Its layout comes from the
[Itanium C++ ABI][itanium_vtable], a set of rules that GCC and Clang follow.
They put two entries before the functions, and the pointer in each object skips
them:

- **Offset to top** is how far this part of the object is from its start. It's 0
  unless a class inherits from more than one class with virtual functions, which
  libhal's drivers avoid.
- **The RTTI pointer** is for run-time type information, which describes the
  class. It's always `nullptr` in libhal, because we turn that feature off with
  `-fno-rtti` to save space. Exception types still have type information,
  because `catch` needs it, but `throw` passes it along directly instead of
  through the vtable.

When your code calls `led.level(true)`, it doesn't know which driver it has. It
follows the pointer to the vtable, and calls the function at position 2.

??? example "What the compiler writes for you"

    A virtual function is a function pointer that the compiler manages for you.
    If you write the pointers yourself, the driver in the picture looks like
    this:

    ```cpp
    struct output_pin;

    // The virtual functions: each one is a pointer
    struct output_pin_functions
    {
      void (*configure)(output_pin& p_self, pin_settings const& p_settings);
      bool (*get_level)(output_pin& p_self);
      void (*set_level)(output_pin& p_self, bool p_high);
    };

    // The vtable: two entries, then the functions
    struct output_pin_vtable
    {
      std::ptrdiff_t offset_to_top;
      void const* rtti;
      output_pin_functions functions;
    };

    // The interface: only a pointer to the functions
    struct output_pin
    {
      output_pin_functions const* vtable;
    };

    // The driver: the interface comes first
    struct stm32f1_output_pin
    {
      output_pin base;
      pin m_pin;
      output_speed m_speed;
    };

    // The driver's vtable
    constexpr output_pin_vtable stm32f1_vtable = {
      .offset_to_top = 0,
      .rtti = nullptr,
      .functions = {
        .configure = stm32f1_configure,
        .get_level = stm32f1_get_level,
        .set_level = stm32f1_set_level,
      },
    };

    // An object, which its constructor sets up
    stm32f1_output_pin led = {
      .base = { .vtable = &stm32f1_vtable.functions },
      .m_pin = { .port = 'C', .number = 13 },
      .m_speed = output_speed::max_50_mhz,
    };
    ```

    Calling `level(true)` on any output pin then becomes:

    ```cpp
    void turn_on(output_pin& p_pin)
    {
      p_pin.vtable->set_level(p_pin, true);
    }
    ```

    [Compare this with real virtual functions][vtable_godbolt] on Compiler
    Explorer, a website that shows what a compiler makes from your code. For a
    Cortex-M3, both versions have the same vtable layout, and `turn_on()` has
    exactly the same instructions.

    Other languages work in a similar way. Rust's `dyn` traits and Zig's
    `std.mem.Allocator` use a table of function pointers too. The difference is
    that they keep the pointer to the table next to the pointer to the object,
    instead of inside the object.

## 🤔 Do you need a new one?

**Look for an existing interface first. Add a new one only when several devices
need it and nothing fits.**

An interface is much harder to change than a driver. If a driver's API changes,
that only affects the applications that use the driver. If an interface changes,
it affects every driver that implements it, in every library, and all of the
code that uses those drivers.

So before you write one:

1. Check the [list of interfaces](../user_guide/interfaces.md).
2. Open an issue in [libhal](https://github.com/libhal/libhal/issues), and
   describe what you want to do. Someone may know an interface that fits.
3. Read the datasheets of many devices from different companies, and write down
   what they have in common.

!!! tip "Let an AI agent help with the research"

    Comparing many devices by hand can take days. An LLM agent, such as Claude,
    ChatGPT or DeepSeek, can do much of that work. Use its research mode if it
    has one, or turn on web search, so that it reads the datasheets for you. Ask
    it for a table of the devices with the features and limits that matter for
    your interface, and a link to the datasheet for each value.

    You can also use a local model, which runs on your own computer. For
    example, [Unsloth Studio](https://unsloth.ai/docs/new/studio) is an
    open-source app for running them, with web search and deep research built
    in.

    Agents make mistakes, so check the values that your design depends on in the
    datasheets yourself.

We compared 43 sensors before we added
[`hal::pressure_sensor`][pressure_sensor]. The [design
document][pressure_sensor_design] has the results, and explains each decision.

## 🌍 Only what most devices can do

**An interface only has the features that almost every device of its kind has.**

An accelerometer measures how something moves. Some of them can also count your
steps by themselves, like the one in a fitness watch. Suppose that we added a
`steps()` function to [`hal::accelerometer`][accelerometer]. Many accelerometers
can't count steps, so their drivers could only throw an exception. An
application that calls it would then work with some of them and fail with
others, even though the code compiles with all of them.

There are better places for a feature like that:

- **If only a few devices have it,** add it to their driver classes, as a public
  function that isn't virtual. For example, the driver for an accelerometer that
  counts steps can have its own `steps()` function. An application that needs it
  uses that driver directly, instead of the interface.
- **If many devices have it, but not most,** make a second interface for it. For
  example, any serial port can be a [`hal::serial`][serial]. One that can also
  run your code when data arrives implements
  [`hal::serial_interrupt`][serial_interrupt] too.
- **If another interface already fits,** use that one. For example, many
  temperature sensors have an alarm pin, which changes when it gets too hot. The
  sensor's interface doesn't need an alarm, because an application can connect
  that pin to a [`hal::edge_triggered_interrupt`][edge_triggered_interrupt].

## 🔁 One meaning

**An application must be able to replace one implementation with any other, and
still work.**

It's not enough that the functions have the same types. They also have to mean
the same thing. Pressure sensors are a good example, because there are two
common kinds:

| Kind | What it measures from | Reading in open air |
| --- | --- | --- |
| Absolute | A vacuum | About 101,325 Pa |
| Gauge | The air around it | 0 Pa |

A drone can use an absolute sensor to work out how high it is. If both kinds
used the same interface, you could give it a gauge sensor instead, and the code
would compile. But the reading would stay close to 0 Pa at any height.

So `hal::pressure_sensor` is only for absolute sensors, and its documentation
says so. A gauge sensor needs its own interface, and then the compiler finds the
mistake.

## 🪶 Few virtual functions

**Use as few virtual functions as you can. If one function can do the work of
several, combine them.**

Suppose that we added a `toggle()` function to `hal::output_pin`, which turns an
LED off if it's on, and on if it's off. Every driver would pay for it:

- **Its [vtable](#how-virtual-functions-work) gets a new row.** On a 32-bit
  processor, that's 4 bytes for each driver class that the program uses.
- **The function itself takes up space.** The vtable refers to it, so it becomes
  part of the program even if nothing calls it. That's usually much more than 4
  bytes.
- **Someone has to write and test it**, for every driver.

It isn't worth it, because `led.level(not led.level())` already does the same
thing.

Here are two more examples:

| Instead of | Use | Because |
| --- | --- | --- |
| `high()` and `low()` | `level(bool)` | They only differ by a value |
| `write()`, `read()` and `write_then_read()` | `transaction(address, out, in)` | An empty buffer says which one you want |

The second one is [`hal::i2c`][i2c]. It has a single virtual function. The
easier functions, such as `hal::write()` and `hal::read()`, are normal functions
in `libhal-util` that call it. They work with every I2C driver, and a program
only contains the ones it uses.

## 🔒 Private virtual functions

**Make the virtual functions private, and start their names with `driver_`. Add
a public function that calls each one.**

```cpp
export class pressure_sensor
{
public:
  // Applications call this one
  [[nodiscard]] micropascals read()
  {
    return driver_read();
  }

protected:
  ~pressure_sensor() = default;

private:
  // Drivers implement this one
  virtual micropascals driver_read() = 0;
};
```

This separates what applications call from what drivers implement, so one can
change without the other. For example, [`hal::timed_interrupt`][timed_interrupt]
has two public `on_expire()` functions. One subscribes a callback for the rest
of the program, and the other until its subscription is destroyed. Both call the
same virtual function, so a driver only has to implement one.

The **destructor**, the function that runs when an object is destroyed, is
`protected` and isn't virtual. Code that only has a reference to the interface
can't destroy the driver, because the application owns it. It also keeps the
destructor out of the vtable.

## ⚪ No default behavior

**Make every virtual function pure virtual, by ending it with `= 0`. Then a
driver doesn't compile until it implements all of them.**

A default would usually have to do nothing, or throw an exception. If someone
forgot to implement that function, their driver would still compile, and the
mistake would only show up when an application calls it.

There are two good reasons to have a default:

- **It's correct for every driver, only slower.** [`hal::pwm16`][pwm16] has a
  function that sets several channels together. By default, it sets them one at
  a time. A driver can replace it if its hardware can do better.
- **You're adding a function to an interface that's already released.** The
  drivers that exist don't have it yet, so a default lets them keep working. See
  [Don't break drivers](#dont-break-drivers).

## 🚫 No data members

**An interface only has functions. It never stores anything.**

An interface says what a driver does, not how. A data member would decide part
of the "how" for every driver, and each one would pay for it with memory, even
if it doesn't need it.

For example, suppose that `hal::pwm16` stored the last frequency that was set.
Drivers that can read the frequency from the hardware would have a second copy
of it, and that copy could be wrong.

## 🎯 Every input is valid

**A function must do something sensible for every value that its parameters can
hold.**

This is called a **wide contract**. The opposite is a **narrow contract**, where
some values aren't allowed, and nobody knows what happens if you use one.

Our first motor interface had a narrow contract. A motor's power was a `float`
from -1.0 to 1.0, but a `float` can also hold 5.0. So every application had to
check the value before each call, and it was easy to forget.

Try these in order:

1. **Choose a type that can't hold a bad value.** In libhal 5, the power of a
   [`hal::motor`][motor] is a [`hal::spercent16`][spercent16]. It stores an
   `i16` (a 16-bit integer), where -32,767 means -100% and 32,767 means 100%.
   The only other value that an `i16` can hold is -32,768, and that becomes
   -100% too. So the power is always in range, and no code has to check it.
2. **Clamp it.** Use the closest valid value, if that's still what the caller
   wants. Do this in the public function, so that no driver has to.
3. **Throw an exception.** Use this when only the driver knows what its hardware
   can do. For example, a pin that has no pull-up resistor throws
   `hal::operation_not_supported` if you ask for one.

## 📏 Types with units

**Use a type that includes the unit, such as `hal::hertz` or
`hal::micropascals`, instead of a plain number.**

If a function takes an `int`, you have to read its documentation to find out
whether 100 means hertz or kilohertz. If it takes a `hal::hertz`, the code says
so, and the compiler converts it or reports a mistake:

```cpp
pwm.frequency(25 * kHz);  // ✅ 25,000 Hz
pwm.frequency(25);        // ❌ Doesn't compile
```

Use integers in small units for measurements. The driver guidelines
[explain why](driver_guidelines.md#integers).

## 🧠 No big buffers

**Let the caller choose how much memory to use.**

A display with 320 × 240 pixels needs 153,600 bytes for one full picture, at 2
bytes for each pixel. An STM32F103C8 has 20,480 bytes of RAM. If an interface
only accepted full pictures, that chip could never use it, even to draw one
letter.

So take a `std::span` or a `mem::scatter_span`, which can have any length, and
let the caller send the data in pieces. [`hal::stream_adc16`][stream_adc16]
records audio for as long as you want this way. The application gives it small
blocks of memory to fill, one after another, and can use the same few blocks
again and again.

## 🧩 Independent interfaces

**An interface doesn't return another interface, or take one as a parameter.**

Imagine a `wifi` interface with a function that returns a `socket`, another
interface, for sending data over the network. Every `wifi` driver would then
also need a `socket` driver. It would have to decide how many sockets there can
be, where to store them, and what happens to them when the connection is lost.
An application that brings its own network code couldn't use the `wifi` driver
without all of that.

Keep the interfaces separate, and let a normal class connect them. That class
can take both in its constructor.

These are fine:

- **Inheritance, when it's always true.** Every
  [`hal::timed_lock`][timed_lock] is also a `hal::basic_lock`, so it inherits
  from it.
- **Callbacks.** An interrupt interface takes an object with a function to call,
  such as a `hal::timed_callback`. That object only exists for the interface
  that calls it.
- **Small helper objects that aren't interfaces.** `hal::pwm16` returns
  `hal::pwm16_channel` objects. They only store which PWM and which channel they
  are, and call the PWM's functions.

## 📝 Document the contract

**Write down everything that an application can rely on, and that a driver has
to do.**

The compiler only checks that the types match. Everything else that a driver
author and an application developer have to agree on must be in the
documentation. Answer these questions in the doc comments:

- **What does each value mean?** Include its unit, its range and what it's
  measured from.
- **What can go wrong?** List every exception with `@throws`, and say what it
  tells the caller. Every driver must throw the same one for the same problem.
- **How long can it take?** Say if the function can wait, and what limits that
  time. Every wait needs a limit.
- **What must not happen at the same time?** Say if it can be called from an
  interrupt, or from several threads.

[`hal::i2c`][i2c] is a good example to follow. It explains how long a
transaction may take, down to how to calculate it, and what a driver has to do
when another controller is using the bus.

## 🧱 Don't break drivers

**After an interface is released, don't change its virtual functions.**

libhal's libraries are published already compiled, so that applications build
quickly. Compiled code doesn't know the names of virtual functions, only their
[positions in the vtable](#how-virtual-functions-work). For example, setting a
pin means "call the function at position 2".

Suppose that someone adds `toggle()` at the start of `hal::output_pin` instead
of the end. Every other function moves down by one, so position 2 is now the
function that reads the pin. Code that was compiled earlier still calls position
2 to turn on an LED. The LED stays off, and nothing reports an error.

These details that compiled code depends on are called the **ABI**, short for
"application binary interface".

| Change | Allowed? |
| --- | --- |
| Add a public function that isn't virtual | ✅ Yes |
| Improve the documentation, without changing the contract | ✅ Yes |
| Add a virtual function at the end, with a default | ⚠️ Only if there's no other way |
| Add, remove or reorder virtual functions anywhere else | ❌ No |
| Change a virtual function's parameters or what it returns | ❌ No |
| Change the members of a `struct` that the functions use | ❌ No |

The third one needs care. A driver that was compiled before the change doesn't
have the new function at all, so calling it is a serious mistake. Drivers have
to be released again before anything uses it.

If you need a change that isn't allowed, make a new interface, or save it for
the next major version of libhal.

!!! note "libhal 5 is still in alpha"

    Its interfaces can still change until 5.0.0 is released. But the libraries
    that are already published can break in the same way, so discuss a change
    like this in an issue first.

## 📁 Add it to libhal

These are the files for an interface called `my_interface`:

| File | What to do |
| --- | --- |
| `v5/modules/my_interface.cppm` | Write the interface here |
| `v5/modules/hal.cppm` | Add `export import :my_interface;` |
| `v5/tests/my_interface.test.cpp` | Check that each public function passes its values on to the driver, and returns the result |
| `v5/docs/my_interface.md` | Add its page on the API docs website |
| `v5/docs/index.rst` | Add that page to the list |
| `v5/CMakeLists.txt` | Add the module and the test to their lists |

If it's similar to one that exists, add it to that one's files instead. For
example, every sensor is in `sensors.cppm`. The
[pull request for `hal::pressure_sensor`][pressure_sensor_pr] is a good example
to follow. It adds the interface, its tests, its docs, and a new unit for
pressure.

Write at least one driver before you ask for a review, and use it on real
hardware. That's the best way to find out what the interface is missing. Two
drivers for very different devices are even better.

Then explain your decisions in the pull request. If there were many, write a
document like the [one for the pressure sensor][pressure_sensor_design], and put
it in `v5/design/`.

## 🔓 Breaking a rule

!!! note "You can break most of these rules, if you have a good reason"

    Explain the reason in a comment next to the code, and in the description of
    your pull request. For example, the functions of
    [`hal::usb::interface`][usb_interface] take a `hal::usb::endpoint_io`, which
    is another interface. They use it to answer the computer while it waits.

    The exception is [Don't break drivers](#dont-break-drivers). Programs that
    already exist depend on that one.

[accelerometer]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal13accelerometerE
[edge_triggered_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal24edge_triggered_interruptE
[i2c]: https://libhal.github.io/api/libhal/main/i2c.html#_CPPv4N3hal3i2cE
[itanium_vtable]: https://itanium-cxx-abi.github.io/cxx-abi/abi.html#vtable
[motor]: https://libhal.github.io/api/libhal/main/motor.html#_CPPv4N3hal5motorE
[pressure_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15pressure_sensorE
[pressure_sensor_design]: https://github.com/libhal/libhal/blob/main/v5/design/pressure_sensor.md
[pressure_sensor_pr]: https://github.com/libhal/libhal/pull/310
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[serial]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serialE
[serial_interrupt]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal16serial_interruptE
[spercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10spercent16E
[stream_adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_adc16E
[timed_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal15timed_interruptE
[timed_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10timed_lockE
[usb_interface]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb9interfaceE
[vtable_godbolt]: https://godbolt.org/z/ohWM8s5jo
