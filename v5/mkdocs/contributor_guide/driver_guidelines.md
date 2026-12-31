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
functions, and don't use the heap.**

This lets the application decide where the driver is stored, and its lifetime.
Drivers also work on systems that have no heap.

A driver's lifetime must end before the lifetime of anything it uses, such as
its bus. When the application creates both directly, the compiler can see both
lifetimes, and warn when the driver would outlive the bus.

If a driver needs a buffer, take it from the application as a `std::span` marked
`[[clang::lifetimebound]]`. The compiler can then warn when the driver would
outlive the buffer:

```cpp
explicit my_driver(std::span<hal::byte> p_buffer [[clang::lifetimebound]]);
```

## 🌍 Works with any platform

**A device driver or adapter only uses interfaces, never a platform's own
drivers.**

A driver that takes a `hal::i2c` works on every platform that has an
implementation of it. A driver that takes a `hal::stm32f1::polled_i2c` only
works on the STM32F1.

## 🔗 References

**Store a reference to an object that the driver doesn't own as a `hal::ref`.
Store everything else directly.**

Several drivers often share one bus, so the application owns it. A `hal::ref` is
never null. Mark its constructor parameter with `[[clang::lifetimebound]]` too,
so that the compiler can warn when the driver would outlive the bus. The style
guide has the [details](style.md#s62-storing-references).

Some devices have a pin that isn't connected on every board, such as a reset
pin. The driver still takes a `hal::output_pin`. If the pin isn't connected, the
application passes a [`hal::inert_output_pin`][inert_output_pin], which does
nothing. The driver then doesn't have to check if there is a pin.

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

Some devices need a driver with several objects. For example, the TCA9548A
connects one I2C bus to eight others, so its driver has an `i2c` object for each
of those buses. An application can then use two of those objects from two
threads at the same time.

That causes problems if the objects share state, which is anything that the
driver or the device remembers. The TCA9548A remembers which bus is selected, so
using it takes two steps: select a bus, then talk to the device on it. If
another thread selects a different bus between those steps, the message goes to
the wrong device, and nothing reports an error.

A lock prevents this. Take one in your constructor, and hold it until both steps
are done:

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
  try to acquire a lock that it already holds, and deadlock.

A driver with only one object doesn't need a lock. If several threads use that
object, it's the application's responsibility to protect it, such as by holding
its own lock during each call.

## 🚩 Claimed hardware

**A peripheral driver claims its peripheral and pins when it's created, and
releases them when it's destroyed. If something else has claimed one of them, it
throws `hal::device_or_resource_busy`.**

Imagine an application that uses pin PA2 for a serial port. Later, someone adds
a motor, and uses the same pin to control it. The code compiles, but both
drivers now try to control PA2, and the serial port stops working. Nothing says
why, so it can take hours to find the mistake.

Your driver can prevent this by claiming its hardware, which means marking it as
in use. When a second driver tries to claim the same pin, its constructor throws
an exception, and the mistake shows up the first time the program runs.

## 🪞 No stale copies

**Read the hardware's settings from the hardware. Don't store a copy of them in
the driver.**

A copy goes stale when something else changes the hardware. That could be a
reset, a short loss of power, or another chip on the same bus.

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
cycles. That takes 20 bytes of RAM, but it saves 120 bytes of ROM and
keeps them exact when the frequency changes.

## ⚡ Let the hardware work

**Use what the hardware can do by itself, such as DMA and FIFOs, and don't copy
data more than needed.**

Microcontrollers have little speed and memory to spare. Each thing the hardware
does by itself is time that the CPU can spend on the application, or asleep.

Our STM32F1 drivers do this:

- **Serial:** DMA puts each received byte into the buffer.
- **Encoder:** a timer counts the pulses.
- **CAN:** filters drop the messages that the application doesn't want.

There are separate rules for [drivers that use DMA](#drivers-that-use-dma), and
for [drivers that don't](#drivers-that-dont-use-dma).

## 🔔 When you have to wait

**When your driver has to wait, use `hal::sleep_for()` or a `hal::notifier`.
They let the application choose what the CPU does in the meantime.**

At some point, your driver will have to wait for something. A temperature sensor
needs a few milliseconds to take a measurement, and an SPI peripheral needs time
to send its data. libhal's functions are blocking operations, so yours can't
return until the wait is over.

There are many ways to wait. The CPU could busy-wait, sleep to save power, or
run another thread. Your driver can't know which one is best, because that
depends on the application. So the application chooses, and your driver only
says what it's waiting for.

**If you're waiting for an amount of time**, use
[`hal::sleep_for()`][sleep_for]. For example, a sensor's datasheet may say that
a measurement takes up to 15 ms:

```cpp
start_measurement();
hal::sleep_for(15ms);
return read_measurement();
```

**If you're waiting for an interrupt**, use a [`hal::notifier`][notifier]. This
is common in peripheral drivers, because most peripherals can trigger an
interrupt when they finish their work. There are two sides to it:

1. Your driver's function starts the work, and then waits on the notifier.
2. When the work is done, the interrupt handler calls `notify()`. That wakes up
   the function, so that it can return.

```cpp
void my_spi::driver_transfer(/* ... */)
{
  // Disarms the operation when this object is destroyed
  hal::notifier::scope operation(m_notifier, [this]() noexcept {
    disable_interrupt();
  });

  start_transfer();
  // Wait until the transfer is finished, but give up after 10 ms
  if (not operation.wait_for(10ms, [this]() { return is_finished(); })) {
    throw hal::timed_out(this);
  }
}

void my_spi::interrupt_handler()
{
  clear_flag();
  m_notifier.notify();  // Wakes up driver_transfer()
}
```

The `operation` object shows that an operation is armed (its interrupt can wake
up the function). When the object is destroyed, it calls the lambda to disarm
the operation, which here means turning off the interrupt. That happens if the
function returns and also if it throws an exception, so the interrupt is never
left on by accident.

A notification can arrive before the work is done. So `wait_for()` checks
`is_finished()` after each one, and keeps waiting if it returns `false`. The
time limit covers the whole wait, however many notifications arrive. [How
Waiting Works](../user_guide/waiting.md) explains each part of this example.

**If the device can't tell you when it's done**, check it in a loop, and call
`hal::sleep_for()` between the checks. The next section has an example.

## ⏳ Time limits

**Every wait has a timeout.**

A device can stop answering at any time, because it was damaged by too much
voltage, for example, or because one of its wires was pulled out. If your driver
waits forever for that device, the whole application freezes, including the
parts that could have dealt with the problem safely.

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

### I2C devices that stretch the clock

Some I2C devices hold the clock signal low until they're ready, which is called
[clock stretching](../hardware/i2c.md#clock-stretching-devices-that-need-more-time).
Until then, no other device can use the bus. If it takes too long, the
transaction also exceeds its time limit, and throws `hal::timed_out`.

- **Use a mode without clock stretching**, if the device has one. For example,
  start a measurement, call `hal::sleep_for()`, and then read the result.
- **Otherwise, declare how long the device can stretch the clock.** Add this
  constant to your driver:

```cpp
class my_sensor final : public hal::temperature_sensor
{
public:
  // From the datasheet: a measurement takes up to 85 ms
  static constexpr hal::time_duration max_clock_stretch = 85ms;
  // ...
};
```

Only the application knows every device on the bus, so it sets the time limit.
[`hal::i2c_bus_slack()`][i2c_bus_slack] calculates it from the constants of the
drivers:

```cpp
hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1,
  clock,
  { .slack = hal::i2c_bus_slack<my_sensor, my_display>() });
```

This only compiles if each driver in the list has the constant. If a device
never stretches the clock, set it to `0ms`.

### Implementing hal::i2c

An implementation of `hal::i2c` has to enforce the time limit:

- **Take a `hal::i2c_settings` in the constructor.** It contains the clock rate
  and the **slack**, which is the additional time for clock stretching.
- **Allow twice the time that the bytes take at the clock rate, plus the
  slack.** A long transaction then never fails only because of its length.
  [`hal::i2c_transaction_clocks()`][i2c_transaction_clocks] returns the number
  of clock cycles.
- **Never give up too early.** If your timer can't measure the exact time, round
  up.
- **Throw `hal::timed_out` when the time is over.** Its `progress` is the number
  of bytes that were definitely transferred. Count the written bytes first, and
  then the ones that were read.

## 🚚 Drivers that use DMA

**Claim the DMA channels in the constructor, and keep them until the driver is
destroyed.**

A channel has one owner. If it's already in use, the constructor throws
`hal::device_or_resource_busy`, so a conflict is detected when the application
starts.

For example, here is how a driver for the STM32F1 transmits a buffer of any
length. It uses [`hal::stm32f1::dma_channel`][dma_channel], which claims a
channel in its constructor and releases it in its destructor:

```cpp
my_driver::my_driver()
  // Claims the channel, or throws hal::device_or_resource_busy
  : m_dma(hal::stm32f1::dma_request::spi1_tx)
{
  // ...
}

void my_driver::send(std::span<hal::byte const> p_data)
{
  hal::notifier::scope operation(
    // Wakes this thread when the DMA interrupt calls its notify() function
    m_notifier,
    // Called at the end of the scope, even if an exception is thrown
    [this]() noexcept { m_dma.stop(); });

  while (not p_data.empty()) {
    // One transfer can move up to 65,535 bytes
    auto const part = p_data.first(
      std::min<std::size_t>(p_data.size(), hal::stm32f1::max_dma_length));

    m_dma.transmit(
      // Destination: the data register, which every byte is written to
      m_registers->data,
      // Source: the bytes to transmit
      part,
      // Notified when the transfer is completed or has failed
      m_notifier);

    // The expected duration at the current clock rate, with some margin
    auto const time_limit = 2 * transfer_time(part.size());

    // Blocks until the transfer is completed or has failed. This checks after
    // each notification, because one can also be from an earlier operation.
    auto const is_over = [this]() {
      return m_dma.remaining() == 0 or m_dma.failed();
    };
    if (not operation.wait_for(time_limit, is_over)) {
      throw hal::timed_out(this);
    }
    if (m_dma.failed()) {
      throw hal::io_error(this);
    }

    p_data = p_data.subspan(part.size());
  }
}
```

`transmit()` takes the register by reference, because a register always exists.
A pointer could be null.

- **The memory must remain valid until the transfer is complete.** The DMA
  controller continues to access the memory even if the buffer has been
  destroyed, which can corrupt other data. In this example, the `scope` stops
  the transfer if an exception is thrown, which prevents this.
- **Support any length.** The caller doesn't have to know the limit of the DMA
  controller, so divide the data into several transfers, as in the example. With
  a limit of 65,535 bytes, 1 MB takes 16 transfers.

??? question "What if two drivers need the same channel?"

    The application can only use one of them. To resolve the conflict, it can
    use a different peripheral, which is connected to another channel.

    If a chip has many of these conflicts, also provide a [driver that doesn't
    use DMA](#drivers-that-dont-use-dma). For example, the STM32F1 has `dma_spi`
    and `polled_spi`. The application then chooses which peripheral uses the
    channel.

??? question "What if a long transfer blocks other threads?"

    A driver transmits exactly what the application asks for. If an application
    transmits 1 MB at once, other threads that use the same driver have to wait
    until all of it has been transmitted. For example, this affects several
    devices on the same SPI bus.

    The application can solve this by dividing the data into smaller parts, and
    calling the driver once for each part. Other threads can use the driver
    between these calls. The driver and the scheduler can therefore remain
    simple.

??? question "Does DMA work with the processor's cache?"

    Many small microcontrollers, such as the STM32F1, have no cache, so this
    isn't an issue. Larger processors, such as the Cortex-M7, have a data cache
    that isn't coherent with the DMA controller. A driver for these processors
    has to clean the cache before it transmits, and invalidate it after it
    receives.

## 📤 Drivers that don't use DMA

**If the peripheral has a FIFO, use it.**

Without one, the processor has to transfer each value separately, so it's
usually busy until the transfer is complete. With a FIFO, the driver writes
several values at once, and blocks until an interrupt reports that the FIFO is
empty. Meanwhile, the processor can run other threads, or sleep.

The depth of the FIFO is in the datasheet or the reference manual. For example,
the MSPM0G3519 has 4 entries for UART and SPI, and 8 for I2C. The SPI and I2C
peripherals of the STM32F1 have no FIFO, which is why its drivers without DMA
are called `polled_spi` and `polled_i2c`.

For example, here is how a driver transmits a buffer of any length with a FIFO:

```cpp
void my_driver::send(std::span<hal::byte const> p_data)
{
  hal::notifier::scope operation(
    m_notifier, [this]() noexcept { disable_fifo_interrupt(); });

  while (not p_data.empty()) {
    while (not p_data.empty() and not is_fifo_full()) {
      m_registers->data = p_data.front();
      p_data = p_data.subspan(1);
    }

    // Blocks until the interrupt reports that the FIFO is empty
    enable_fifo_interrupt();
    if (not operation.wait_for(m_fifo_time_limit,
                               [this]() { return is_fifo_empty(); })) {
      throw hal::timed_out(this);
    }
  }
  // The peripheral is still transmitting the last value at this point
  wait_until_idle();
}

void my_driver::interrupt_handler()
{
  // The FIFO remains empty until send() continues, so without this line, the
  // interrupt would fire again immediately
  disable_fifo_interrupt();
  m_notifier.notify();
}
```

- **When receiving, use an interrupt that fires before the FIFO is full**, such
  as at half of its depth. The remaining entries store the values that arrive
  until the driver reads the FIFO. If it's full, the next value is lost.
- **SPI receives a value for every value that it transmits.** Never transmit
  more values than the receive FIFO has space for.
- **Poll if the FIFO empties faster than a thread can wake up.** At 8 MHz, SPI
  transmits 4 bytes in 4 µs. Blocking for such a short time can take longer than
  the transfer itself. Measure both on your chip.

## 🛞 Drivers for encoders

**Let a timer count the edges, and never write to its counter. Use two of its
compare channels to extend the count to 64 bits.**

Many timers can [count the edges of an
encoder](../hardware/timers_and_counters.md#encoders-counting-rotation) by
themselves. A 16-bit counter overflows after 65,536 counts, but a
`hal::rotation_sensor` returns a 64-bit count, so the driver has to keep track
of the overflows.

To do this, the driver stores a **checkpoint**, which is the value that the
counter had at the last interrupt. The two compare channels generate the next
interrupt when the counter is 16,384 counts above or below the checkpoint, which
is a quarter of its range:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/encoder-checkpoint.svg"
</figure>

The interrupt handler adds the counts since the checkpoint to a 64-bit position,
and then moves the checkpoint:

```cpp
void my_encoder::interrupt_handler()
{
  // A more important interrupt must not read the position in the middle of this
  hal::cortex_m::interrupt_mask_guard const mask;
  hal::u16 const counter = m_registers->counter;
  m_position += counts_since_checkpoint(counter);
  m_checkpoint = counter;
  set_compare_channels(counter + 16'384, counter - 16'384);
  // Last, because the old compare values can set the flags again until here
  clear_compare_flags();
}

hal::i64 my_encoder::driver_read()
{
  // The interrupt must not change the position in the middle of this
  hal::cortex_m::interrupt_mask_guard const mask;
  return m_position + counts_since_checkpoint(m_registers->counter);
}

hal::i64 my_encoder::counts_since_checkpoint(hal::u16 p_counter)
{
  // As a signed number, the difference is also correct after an overflow
  return static_cast<hal::i16>(p_counter - m_checkpoint);
}
```

This has several advantages over an interrupt at each overflow:

- **It doesn't lose counts.** If a driver writes to the counter while the shaft
  turns, it loses the edges between reading and writing.
- **It needs few interrupts.** After each one, the shaft has to move 16,384
  counts until the next one. With an interrupt at each overflow, a shaft that
  vibrates at that point generates one interrupt after another.
- **It can't mistake the direction.** If the shaft crosses the overflow and
  moves back before the handler runs, there's only one flag for both, and the
  position would be wrong by 65,536.

**The handler has to run before the shaft moves another 16,384 counts.** At 1
million counts per second, that's about 16 ms. State this limit in your driver's
docs, because an application must not turn off the interrupts for longer.

The [driver for STM32 timers][quadrature_encoder] works this way.

??? question "What if the timer doesn't have two free compare channels?"

    We don't have a recommended solution for this yet. Your driver can count
    differently, but its docs have to describe the limits. A platform library
    can also leave out encoders for these timers.

## 🏃 Short interrupt handlers

**An interrupt handler clears the interrupt's flag, then notifies the code
that's waiting or calls a callback. Do everything else outside of the handler.**

An interrupt preempts the code that's running, which can't continue until your
handler returns. If that takes too long, the application can miss something
important, such as the next interrupt.

So your handler should only do what can't wait. For most peripherals, that's
very little. This is the handler that runs when the STM32F1 has sent a CAN
message:

```cpp
void can::transmit_isr()
{
  // Clear the flags, so that the interrupt stops firing
  can1_reg->tsr = transmit_status::requests_completed;
  // Wake up the code that's waiting to send
  s_can->m_transmit_notifier.notify();
}
```

Only copy data in a handler if it could be lost otherwise. The CAN driver copies
each message it receives into a circular buffer, because the hardware only has
room for a few.

## 📥 Convert when asked

**Keep data as the device sent it, and convert a value when the application asks
for it.**

Store the raw bytes, and give each value a function that converts it. This is a
short version of `hal::usb::setup_packet`, the request that a computer sends to
a USB device:

```cpp
class setup_packet
{
public:
  // Nothing is converted until one of these is called
  hal::u8 request() const
  {
    return m_bytes[1];
  }
  hal::u16 value() const
  {
    return static_cast<hal::u16>((m_bytes[3] << 8U) | m_bytes[2]);
  }
  // index() and length() work the same way

private:
  std::array<hal::byte, 8> m_bytes;  // Exactly what the computer sent
};
```

The application only pays for the values it asks for. The packet also stays
small: it's 8 bytes, and a struct with every value already converted would be
10.

## 🔢 Integers

**Use integers in small units, not floating-point numbers.**

Many microcontrollers don't have an FPU, so floating-point operations are
implemented in software. We measured how many clock cycles each reading takes on
an STM32F103:

| Work | 64-bit integer | `float` |
| --- | --- | --- |
| Multiply current by voltage to get power | 32 | 58 |
| Multiply by time and add to a total | 24 | 127 |
| Square and add to a total | 22 | 117 |
| Add up readings for an average | 18 | 69 |

Floating-point math also adds up to 1,000 bytes of code to the program.

Our sensor readings are 64-bit, because 32-bit integers overflow too easily. In
microvolts and microamperes, 5 V times 100 mA is 500 billion. A 32-bit integer
only goes up to about 2 billion.

[More measurements](https://github.com/libhal/libhal/pull/290)

## 🧮 Division

**Divide a 64-bit integer by a constant, with [`hal::divide()`][divide]. Don't
divide it with `/`, or by a value that's only known at run time.**

A 32-bit CPU can't divide a 64-bit integer by itself, so `/` runs a slow
function, even if you divide by a constant. `hal::divide()` replaces the
division with multiplication, which is much faster. It also lets you choose how
to round:

```cpp
// ❌ Runs the slow function
auto const steps = microdegrees / 10'000;

// ✅ Multiplies instead, and rounds to the nearest step
auto const steps = hal::divide<hal::rounding::round, 10'000>(microdegrees);
```

These are the clock cycles it takes to divide by 10,000 on an STM32F103:

| Division | Value fits in 32 bits | Larger value |
| --- | --- | --- |
| 64-bit, with `/` | 149 | 1,117 |
| 64-bit, with `hal::divide()` | 80 | 126 |
| 32-bit, with `hal::divide()` | 38 | Not possible |

There are two ways to make it even faster:

- **Divide by a power of two, if you can choose.** `hal::divide()` then only has
  to shift the bits. For example, average 8 readings instead of 10.
- **Convert the value to 32 bits first, if it always fits.** The STM32F103 can
  divide those by itself, in about 20 cycles, even if the divisor isn't a
  constant.

[More measurements](https://github.com/libhal/libhal-util/pull/147)

## 🚨 Errors

**Drivers report errors by throwing. They never print, log or stop the
program.**

A driver doesn't know what it's part of, so only the application can decide what
to do about an error. For example, imagine that an IMU stops working. On a
phone, the screen doesn't rotate anymore. That's annoying, but you can still use
the phone. A quadcopter needs its IMU to stay level, so it has to switch to a
backup plan right away, such as a second IMU. The driver throws the same
exception in both.

Before you throw an exception, see if you can avoid the error. Try these in
order:

1. **Make it impossible.** Choose a parameter type that can't hold a bad value.
2. **Clamp it.** Use the closest valid value, but only if that's still what the
   caller wants. That works for a motor's power, but not for choosing a device.

If you can't avoid the error, throw the `hal::exception` type that fits it best,
and document it with `@throws`.

[Error Handling Guidelines](error_handling_guidelines.md) explains these in
depth.

## 🏷️ Familiar names

**If the C++ standard library has a name for something, use that name.**

People who know C++ then already know what it does. Our locks are a good
example. The standard describes a `BasicLockable` type, which has `lock()` and
`unlock()`, and a `TimedLockable` type, which adds `try_lock()` and
`try_lock_for()`. [`hal::basic_lock`][basic_lock] and
[`hal::timed_lock`][timed_lock] have the same names and the same functions, so
the standard's own tools work with them:

```cpp
void update(hal::timed_lock& p_lock)
{
  // Waits up to 10 ms for the lock, and unlocks it at the end of the function
  std::unique_lock const hold(p_lock, 10ms);
  if (not hold.owns_lock()) {
    return;  // Something else still has the lock
  }
  // ...
}
```

These names come from the standard too:

| libhal | Standard | What the name tells you |
| --- | --- | --- |
| `mem::scatter_span` | `std::span` | It refers to memory that it doesn't own. "Scatter" means the memory can be in several pieces. |
| `hal::ref` | `std::ref` | It refers to an object that it doesn't own. |
| `hal::sleep_for()` | `std::this_thread::sleep_for()` | It waits for an amount of time. |
| `hal::timed_out` | `std::errc::timed_out` | It's the same error, as an exception. |

There are a few more rules for names:

- **A getter and a setter share one name.** `frequency(1 * kHz)` sets the
  frequency, and `frequency()` returns it. Don't add `get_` or `set_`.
- **Settings and enums go inside the driver's class**, such as
  `hal::stm32f1::usb::packet_size`, so that it's clear which driver they're for.
- **Names mean the same thing everywhere.** The TCA9548A driver calls each of
  its buses an `i2c`, not a `channel`, because a channel already means something
  else for an ADC.

## 🔓 Breaking a rule

!!! note "You can break any of these rules, if you have a good reason"

    Sometimes a rule doesn't fit your driver, and that's OK. But you must have a
    reason, and you must explain it. Write it in a comment next to the code, and
    in the description of your pull request, so that everyone knows you did it
    on purpose.

    For example, the STM32F1 PWM driver breaks the rule about
    [stale copies](#no-stale-copies), because storing the duty cycles makes the
    program smaller and keeps them exact.

[quadrature_encoder]:
https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/stm32_generic/quadrature_encoder.cppm
[inert_output_pin]:
https://libhal.github.io/api/libhal-util/main/inert.html#_CPPv4N3hal16inert_output_pinE
[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[basic_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10basic_lockE
[timed_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10timed_lockE
[divide]: https://libhal.github.io/api/libhal-util/main/math.html#_CPPv4I_8rounding_Da_NSt8integralEEN3hal6divideE1T1T
[i2c_bus_slack]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I_Dp21i2c_stretching_deviceEN3hal13i2c_bus_slackEN3hal13time_durationEN3hal13time_durationE
[i2c_transaction_clocks]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I_NSt17unsigned_integralEEN3hal22i2c_transaction_clocksE5CountN3hal5usizeEN3hal5usizeE
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
