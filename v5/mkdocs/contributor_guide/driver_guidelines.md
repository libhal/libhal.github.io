# 📐 Driver Guidelines

These are the rules for designing a libhal driver, and the reason for each one.
[Writing a Driver](writing_a_driver.md) shows how to put them into practice,
step by step.

## ✅ Ready when created

**A driver must work as soon as its constructor returns. If the constructor
fails for any reason, it must throw an exception.**

An invalid object must never exist. If one could, every function that takes a
driver would have to check whether it works, and code like that is hard to
reason about.

```cpp
// ❌ This driver can exist without working
my_sensor sensor(i2c);
if (not sensor.initialize()) {
  // ...
}

// ✅ If the program gets past this line, the driver works
my_sensor sensor(i2c);
```

- Don't add functions such as `initialize()` or `is_valid()`.
- Contact the device in the constructor, so that a missing one is found there.
- Take the starting settings as constructor parameters, with defaults that work
  for most people.

## 📦 Created directly

**Applications create a driver by calling its constructor. Don't add factory
functions (functions that create the object for you), and don't use the heap.**

This lets the application decide where the driver is stored and how long it
exists. Drivers also work on systems that have no heap, and the compiler can
check that they aren't used for too long.

If a driver needs a buffer, take it from the application as a `std::span`.

## 🌍 Works with any platform

**A device driver or adapter only uses interfaces, never a platform's own
drivers.**

A driver that takes a `hal::i2c` works on every platform that has one. A driver
that takes a `hal::stm32f1::polled_i2c` only works on the STM32F1.

## 🔗 References

**Store a reference to an object that the driver doesn't own as a `hal::ref`.
Store everything else directly.**

Several drivers often share one bus, so the application owns it. A `hal::ref` is
never null, and it lets the compiler warn when the bus wouldn't live long
enough. The style guide has the [details](style.md#s62-storing-references).

## 🧩 Several interfaces

**If a device implements more than one interface, give each one its own nested
class. The main class doesn't implement any of them.**

Creating an object adds all of its class's virtual functions to the program,
even if nothing calls them. With one nested class for each interface, an
application only pays for the ones it uses.

The STM32F103 CAN driver implements three interfaces. We measured the size of
two programs, with the driver written both ways:

| Driver | Program that uses one interface | Program that uses all three |
| --- | --- | --- |
| Nested classes | 12,704 bytes | 14,544 bytes |
| Multiple inheritance | 13,284 bytes | 14,368 bytes |

Nested classes save 580 bytes when an application uses one interface, and cost
176 bytes when it uses all three. Most applications don't use them all. The
[full measurements](https://github.com/libhal/libhal.github.io/issues/106)
include other ways to write it.

[Implement several interfaces](writing_a_driver.md#implement-several-interfaces)
has an example, and more reasons to avoid multiple inheritance.

## 🔒 Shared state

**If a driver's objects share state, take a `hal::ref<hal::basic_lock>` right
after the bus, and hold the lock for each whole operation.**

State is anything the driver or device remembers. For example, the TCA9548A
connects one I2C bus to eight others, and remembers which one is selected. Using
it takes two steps: select a bus, then talk to the device on it. If another
thread selects a different bus between those steps, the message goes to the
wrong device, and nothing reports an error.

```cpp
void my_mux::i2c::driver_transaction(/* ... */)
{
  std::lock_guard const hold(*m_mux->m_lock);
  // 1. Select the bus
  // 2. Talk to the device
}
```

- An application with one thread passes a `hal::no_op_lock`, which does nothing.
- The lock must not be the one that protects the bus itself. The driver would
  wait for a lock that it already holds, and freeze.

A driver with only one object doesn't need a lock. If several threads use that
object, the application protects it.

## 🚩 Claimed hardware

**A peripheral driver claims its peripheral and pins when it's created, and
releases them when it's destroyed. If something else has claimed one of them, it
throws `hal::device_or_resource_busy`.**

Two drivers that control the same pin would break each other, and it's hard to
find out why. An exception shows the problem right away.

## 🪞 No stale copies

**Read the hardware's settings from the hardware. Don't store a copy of them in
the driver.**

A copy goes stale (out of date) when something else changes the hardware. That
could be a reset, a short loss of power, or another chip on the same bus.

```cpp
// ❌ This is what was asked for, and it may not be true anymore
hal::hertz driver_frequency() override
{
  return m_last_frequency;
}

// ✅ This is what the hardware is doing now
hal::hertz driver_frequency() override
{
  return frequency_from(m_registers->prescaler);
}
```

Store a value only if the hardware can't give it back, or if working it out
again costs too much. For example, the STM32F1 PWM driver stores its duty
cycles. That takes 20 bytes of RAM, but it saves 120 bytes of flash memory and
keeps them exact when the frequency changes.

## ⚡ Let the hardware work

**Use what the hardware can do by itself, such as DMA (direct memory access,
which moves data without the CPU), and don't copy or convert data more than
needed.**

Microcontrollers have little speed and memory to spare. Each thing the hardware
does by itself is time that the CPU can spend on the application, or asleep.

- **Interrupt handlers only store data.** Convert it later, outside of the
  handler, because the code that was interrupted waits until the handler
  returns.
- **Convert a value when someone asks for it.** If a device sends seven values
  and the application reads one, only that one needs converting.

## ⏳ Time limits

**Every wait has a timeout (a time limit). Wait with `hal::sleep_for()` or a
`hal::notifier`, so that other tasks can run.**

Hardware breaks and wires come loose. A driver that waits forever for a broken
device freezes the whole application, even the parts that could have made it
safe.

```cpp
// ❌ Freezes if the device never answers
while (not is_ready()) {
}

// ✅ Gives up after 100 ms
for (int tries = 0; not is_ready(); tries++) {
  if (tries == 10) {
    throw hal::timed_out(this);
  }
  hal::sleep_for(10ms);
}
```

A `hal::i2c` already has a time limit for each transaction, so an I2C driver
only needs its own when it waits for the device between them.

## 🔢 Integers

**Use integers (whole numbers) in small units, not floating-point numbers
(numbers with a fraction, such as a `float`).**

Many microcontrollers have no hardware for floating-point math, so they do it in
software. On an STM32F103, adding a reading to a running total takes about 24
clock cycles with a 64-bit integer, and 127 with a `float`. Floating-point math
also adds up to 1,000 bytes of code to the program.

Avoid dividing 64-bit integers too. That's also slow, unless you divide by a
power of two.

## 🚨 Errors

**Drivers report errors by throwing. They never print, log or stop the
program.**

A driver doesn't know what it's part of. An error that doesn't matter in a
weather station could be dangerous in an oven, so only the application can
decide what to do.

Before you throw, check whether the error can be avoided. In this order:

1. **Make it impossible.** Choose a parameter type that can't hold a bad value.
2. **Clamp it.** Use the closest valid value, but only if that's still what the
   caller wants. That works for a motor's power, but not for choosing a device.
3. **Throw it.** Use the `hal::exception` type that fits best, and document it
   with `@throws`.

[Error Handling Philosophy](error_handling.md) explains these in depth.

## 🏷️ Familiar names

**If the C++ standard library has a name for something, use that name.**

People who know C++ then already know what it does.

- **A getter and a setter share one name.** `frequency(1 * kHz)` sets the
  frequency, and `frequency()` returns it. Don't add `get_` or `set_`.
- **Settings and enums go inside the driver's class**, such as
  `hal::stm32f1::usb::packet_size`, so that it's clear which driver they're for.
- **Names mean the same thing everywhere.** The TCA9548A driver calls each of
  its buses an `i2c`, not a `channel`, because a channel already means something
  else for an ADC.
