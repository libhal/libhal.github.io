# Timers & Counters

A timer is a counter inside the chip that increases at a constant rate, without
any help from the CPU. It's used to measure time, to run code at a certain time,
to generate PWM signals, and to count the pulses of a sensor.

## ⏱️ **Counting:** How a timer works

A timer's count increases by one on each **tick** of a clock signal. When it
reaches a maximum, it returns to 0 and starts again. This is called an
**overflow**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/timer-count.svg"
</figure>

Two settings determine how long it takes:

- The **prescaler** divides the clock signal, so the timer counts more slowly.
  For example, a 72 MHz clock with a prescaler of 72 results in 1 million ticks
  per second, so each tick takes 1 µs.
- The **reload value** is the maximum of the count. For example, with a tick of
  1 µs and a reload value of 999, the count returns to 0 every 1,000 ticks,
  which is 1 ms.

The largest reload value depends on the size of the counter. A 16-bit timer can
count up to 65,535. A larger prescaler allows it to measure a longer time, but
the ticks are further apart. For example, with a 72 MHz clock:

| Prescaler | One tick | Time until a 16-bit timer overflows |
| --- | --- | --- |
| 1 | 13.9 ns | 910 µs |
| 72 | 1 µs | 65.5 ms |
| 7,200 | 100 µs | 6.55 s |

libhal's drivers calculate these settings for you.

### **Compare Channels:** How a timer generates PWM

Most timers have several **compare channels**, and each one can control a pin.
The timer continuously compares its count with the channel's value. While the
count is lower, the pin is high, and otherwise it's low. The reload value
determines the period, and the channel's value determines the duty cycle. The
[PWM](pwm.md) page explains how to use this.

!!! example "Try it: the Hardware Timer Simulator"

    Watch a timer count, and see how its settings change the outputs of three
    channels. The simulator runs in your browser, so you don't need any
    hardware.

    [🎛️ Open the simulator](../visualizations/hardware_timer.html){ .md-button .md-button--primary target=_blank }

    Try these:

    1. Press **Start**, and watch when each channel's output changes.
    2. Move **Load Register**. A higher value results in a longer period.
    3. Move **Compare 1**. Only the duty cycle of channel 1 changes.

## 🕰️ **Steady Clock:** Measuring time

A [`hal::steady_clock`][steady_clock] counts the ticks since it was created:

- **`uptime()`** returns the number of ticks. It has 64 bits, so it doesn't
  overflow in practice. At 72 million ticks per second, this takes about 8,000
  years.
- **`frequency()`** returns the number of ticks per second.

For example, a Cortex-M3 has a counter that increases on every cycle of the CPU,
which is represented by [`hal::cortex_m::dwt_counter`][dwt_counter]. Here is how
to measure how long a function takes:

```cpp
hal::cortex_m::dwt_counter clock(
  hal::stm32f1::frequency(hal::stm32f1::peripheral::cpu));

hal::u64 const start = clock.uptime();
read_sensors();
hal::u64 const cycles = clock.uptime() - start;

hal::time_duration const elapsed =
  hal::duration_from_cycles(clock.frequency(), cycles);
```

[`hal::duration_from_cycles()`][duration_from_cycles] converts ticks to a
duration. `elapsed.count()` returns the duration in nanoseconds.

To pause your program for a certain time, use `hal::sleep_for()` instead of
reading a clock in a loop. The CPU can then sleep, or run other threads. See
[How Waiting Works](../user_guide/waiting.md).

### **Long Measurements:** Using a timer as the clock

The hardware counter behind `dwt_counter` only has 32 bits, so it overflows
every 59.6 s at 72 MHz. The driver extends it to 64 bits, but it only notices an
overflow when `uptime()` is called. If the code that you measure takes longer
than that, the result is too short.

For a long measurement, use a timer as the clock.
[`timer_clock_16bit`][timer_clock_16bit] counts each overflow with an interrupt,
so the result is correct, regardless of how long the code takes. You can also
choose a longer tick, which is less precise, but results in fewer overflows:

```cpp
using mp_units::si::unit_symbols::Hz;

hal::stm32f1::timer_clock_16bit clock(hal::stm32f1::peripheral::timer4,
                                      { .max_interrupt_rate = 1 * Hz });
```

`max_interrupt_rate` is the highest number of overflows per second that you
accept, because each one interrupts your program. The driver then chooses the
shortest possible tick. With a 72 MHz clock:

| Overflows per second | One tick |
| --- | --- |
| 1 | 15.3 µs |
| 20 (default) | 0.76 µs |
| 1,099 | 13.9 ns |

For code that takes minutes, a tick of 15.3 µs is still very precise.

## ⏰ **Timed Interrupts:** Running code at a certain time

A [`hal::timed_interrupt`][timed_interrupt] runs a callback after a delay, even
if your program is busy with something else. There are two modes:

| Mode | When the callback runs | Example |
| --- | --- | --- |
| `one_shot` (default) | Once, after the delay | Stopping a motor if no command arrives |
| `periodic` | Repeatedly, with the delay in between | Blinking a status light |

The callback is a class that derives from [`hal::timed_callback`][timed_callback]:

```cpp
class blinker final : public hal::timed_callback
{
public:
  explicit blinker(hal::ref<hal::output_pin> p_led [[clang::lifetimebound]])
    : m_led(p_led)
  {
  }

  void callback() noexcept override
  {
    m_led->level(not m_led->level());
  }

private:
  hal::ref<hal::output_pin> m_led;
};
```

This code blinks an LED while the program calibrates its sensors:

```cpp
hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });
hal::stm32f1::timer timer(hal::stm32f1::peripheral::timer2);

blinker status(led);
auto const subscription = timer.on_expire(status);
timer.schedule(250ms, hal::timer_mode::periodic);

calibrate();  // The LED blinks while this function runs
timer.cancel();
```

On another platform, replace `hal::stm32f1::timer` with that platform's timer
driver.

- **`on_expire()`** registers the callback. It stays registered until
  `subscription` is destroyed, which also stops the timer.
- **`schedule()`** starts the timer. The driver rounds the delay up to a whole
  number of ticks, so the callback never runs early.
- **`cancel()`** stops the timer. `scheduled()` returns whether it's running.

The callback runs inside an interrupt, so it has to be short, can't wait for
anything, and must not throw an exception. For example, `blinker` is only
suitable for a pin of the microcontroller. Changing the level of such a pin
takes a few instructions, and most drivers never throw an exception when they do
it. A pin of a chip that's connected over I2C takes much longer and can throw
one. [Interrupts](../user_guide/interfaces.md#interrupts) lists all of the rules.

??? question "Why not blink in a loop with hal::sleep_for()?"

    A loop works well if the program does nothing else. A timed interrupt has
    two advantages:

    - **It runs while your program does other work.** In the example above,
      `calibrate()` doesn't need any code for the LED.
    - **Its period is exact.** The time between two runs of a loop is the time
      that it sleeps plus the time that its code takes. For example, a loop that
      reads a sensor for 2 ms and then sleeps for 10 ms runs every 12 ms. A
      periodic timer isn't affected by this.

### **Timeouts:** Restarting the delay

If the timer is already running, `schedule()` restarts it with the new delay.
This can be used to detect that something hasn't happened for a while. For
example, a robot with a remote control should stop if it loses the connection.
This callback disables the motors:

```cpp
class motor_stop final : public hal::timed_callback
{
public:
  explicit motor_stop(hal::ref<hal::output_pin> p_enable [[clang::lifetimebound]])
    : m_enable(p_enable)
  {
  }

  void callback() noexcept override
  {
    m_enable->level(false);
  }

private:
  hal::ref<hal::output_pin> m_enable;
};
```

Each command from the remote control restarts the delay, so the callback only
runs if no command arrives for 500 ms:

```cpp
motor_stop safety(motor_enable);
auto const subscription = timer.on_expire(safety);

while (true) {
  if (command_arrived()) {  // Your own function
    timer.schedule(500ms);  // Restarts the delay
    motor_enable.level(true);
  }
}
```

The motors also stop if the program gets stuck somewhere else in the loop,
because the timer doesn't depend on it. [Stopping
Safely](actuators.md#stopping-safely-when-your-program-fails) explains what else
a machine needs to be safe.

## 🛞 **Encoders:** Counting rotation

A timer can also count the pulses of a sensor instead of a clock signal. An
**encoder** is a sensor on the shaft of a motor or a knob, which measures how
far it has turned. A **quadrature encoder** has two outputs, A and B, that
alternate between high and low as the shaft turns. The direction determines
which one changes first:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/timer-encoder.svg"
</figure>

The timer increases or decreases its count on each edge of both signals. No code
runs for the individual edges, so the timer can follow a fast motor without
slowing down your program.

An encoder is represented by the [`hal::rotation_sensor`][rotation_sensor]
interface. This code measures how far a robot has moved, with an encoder that
has 1,000 pulses per revolution on pins PA6 and PA7:

```cpp
using hal::stm32f1::timer3;

hal::stm32f1::quadrature_encoder<timer3::pa6, timer3::pa7> wheel(1'000);

hal::i64 const counts = wheel.read();

// The robot moves 200 mm for each turn of the wheel
auto const scale = wheel.scale();
hal::i64 const millimeters =
  (counts * 200 * scale.revolutions) / scale.counts;
```

`scale()` returns how many counts make up how many revolutions. Each pulse has
two edges on A and two on B, so an encoder with 1,000 pulses per revolution has
4,000 counts per revolution. The count starts at 0 when the driver is created,
and has 64 bits, so it isn't limited to a certain number of turns.

??? tip "Recommended: give the distance a unit"

    A plain number doesn't show that it's a distance in millimeters. With a
    [unit](../user_guide/fundamentals.md#units), the compiler knows:

    ```cpp
    using mp_units::si::unit_symbols::mm;

    constexpr auto distance_per_turn = 200 * mm;

    auto const distance =
      (counts * distance_per_turn * scale.revolutions) / scale.counts;
    ```

    Passing `distance` to a function that expects an angle doesn't compile. If a
    function expects a length in another unit, such as `hal::micrometers`, the
    compiler converts it. This is just as fast and precise as the plain number,
    because the calculation still uses integers.

## 🤝 **Sharing Timers:** One driver per timer

A chip only has a few timers, and each one can only be used by one driver at a
time, because it has a single counter. For example, a timer that generates PWM
can't also run a callback or count an encoder. If a timer is already in use, the
constructor of the second driver throws `hal::device_or_resource_busy`.

Assign the timers before you connect anything:

1. **Encoders and PWM outputs** come first, because they need a timer that's
   connected to the right pins. [Finding Your Pins](pins.md) explains how to look
   them up.
2. **Timed interrupts** can use any of the remaining timers.
3. **Clocks** often don't need one, because many processors have a separate
   counter for this, such as the `dwt_counter` above. Only use a timer for [long
   measurements](#long-measurements-using-a-timer-as-the-clock).

## 🛠️ **Using a Clock:** Writing a class that needs one

This class is a stopwatch:

```cpp
class stopwatch final
{
public:
  explicit stopwatch(
    hal::ref<hal::steady_clock> p_clock [[clang::lifetimebound]])
    : m_clock(p_clock)
    , m_start(p_clock->uptime())
  {
  }

  void restart()
  {
    m_start = m_clock->uptime();
  }

  hal::time_duration elapsed()
  {
    hal::u64 const cycles = m_clock->uptime() - m_start;
    return hal::duration_from_cycles(m_clock->frequency(), cycles);
  }

private:
  hal::ref<hal::steady_clock> m_clock;
  hal::u64 m_start;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the clock without owning it, so the clock must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

The class works with any clock, and several stopwatches can use the same one,
because reading a clock doesn't change it:

```cpp
stopwatch lap(clock);
drive_one_lap();
auto const lap_time = lap.elapsed();
```

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The callback never runs"

    - **Check that the subscription is stored in a variable.** `on_expire()`
      returns a `hal::subscription`, which removes the callback and stops the
      timer when it's destroyed. If you don't store it, or if the function that
      stores it returns, the callback is removed.
    - **Check that `schedule()` is called.** `on_expire()` only registers the
      callback, and doesn't start the timer.

??? failure "The constructor throws hal::device_or_resource_busy"

    Another driver is already using the timer. See [Sharing
    Timers](#sharing-timers-one-driver-per-timer).

??? failure "schedule() throws hal::argument_out_of_domain"

    The timer doesn't support this delay. For example, a timer that can't count
    for a whole hour throws this exception if you pass `1h`. Use a shorter
    periodic delay, and count how often the callback runs.

??? failure "on_expire() throws hal::subscription_busy"

    The timer already has a callback, and it only supports one. Use a second
    timer, or call both functions from the same callback.

??? failure "The program stops when the timer expires"

    An exception probably left the callback. The function is `noexcept`, so C++
    calls `std::terminate()`, which ends your program. Avoid calling functions
    that can throw in a callback.

??? failure "The measured time is too short"

    The clock's hardware counter has probably overflowed more than once between
    two calls to `uptime()`. Call it more often, or use a timer as the clock.
    See [Long Measurements](#long-measurements-using-a-timer-as-the-clock).

[duration_from_cycles]: https://libhal.github.io/api/libhal-util/main/units.html#_CPPv4N3hal20duration_from_cyclesE5hertzN3hal3u64E
[dwt_counter]: https://libhal.github.io/api/libhal-arm-mcu/main/cortex_m/dwt_counter.html#_CPPv4N3hal8cortex_m11dwt_counterE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[rotation_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15rotation_sensorE
[steady_clock]: https://libhal.github.io/api/libhal/main/steady_clock.html#_CPPv4N3hal12steady_clockE
[timed_callback]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal14timed_callbackE
[timed_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal15timed_interruptE
[timer_clock_16bit]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/timer.html#_CPPv4N3hal7stm32f117timer_clock_16bitE
