# 🚚 Moving from libhal 4

**libhal 4 won't get any more updates after June 2027.** This page shows how to
move an application from libhal 4 to libhal 5.

An application can't use both versions, so you have to move all of it at once.
Most of the work is in the code that creates your drivers. The code that uses
them often stays the same, or gets shorter.

!!! warning "libhal 5 is in alpha"

    Its APIs can still change. We aim to release it by February 2027. If your
    project can't change much right now, you can wait until then.

## ✅ **Support:** Can your project move yet?

Check that libhal 5 has everything that your project uses:

| Your project uses | Ready for libhal 5 | Not yet |
| --- | --- | --- |
| Microcontroller | STM32F103 | LPC40, STM32F411, RP2040 and RP2350 |
| MicroMod board | STM32F103 | LPC4078 |
| Computer | macOS | Linux |
| Sensor | AS5600, ICM-20948, MPU-6050, TMP102 | BMP180, MPL3115A2 |
| Motor or servo | RC servos, RMD-X motors, Dynamixel MX-64 and RX-64 | |
| Display or LEDs | APA102, WS2812B | |
| Expander | CANUSB, PCA9685, TCA9548A, TLA2528 | |
| Input device | | CH9329, Nunchuck |
| Scheduler | FreeRTOS | |
| Compiler | LLVM 23 | GCC |

If something isn't ready, stay on libhal 4 for now, or [port the
driver](../contributor_guide/writing_a_driver.md) and share it with everyone.

## 🏗️ **New Project:** Start from the template

Don't change your old project step by step, because it won't compile until
everything has moved. Create a new one, and copy your code into it one part at a
time:

1. Get the newest template and build profiles, then create the project:

    ```bash
    conan hal update
    conan new libhal_app -d name=my_project -o my_project
    ```

2. Build it with LLVM instead of GCC, and run it on your board. [Getting
   Started](../getting_started.md) explains how.

    ```bash
    conan build . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8
    ```

3. Add the device libraries that you need to `conanfile.py` and
   `CMakeLists.txt`. Their versions are different for libhal 5. For example,
   `libhal-sensor` goes from version 1 to version 2:

    ```python title="conanfile.py, in requirements()"
    self.requires("libhal-sensor/[>=2.0.0-alpha.4 <3, include_prerelease]")
    ```

    ```cmake title="CMakeLists.txt"
    find_package(libhal-sensor REQUIRED)
    target_link_libraries(my_project PRIVATE libhal::sensor)
    ```

    [Library versions](../index.md#library-versions) lists the version of each
    library.

4. Create your drivers in `platforms/`, and add them to `resource_list.cppm`.
5. Copy the rest of your code. Build after each part, so that you only have a
   few errors to fix at a time.

The new project doesn't use `libhal-bootstrap`. Its `conanfile.py` and
`CMakeLists.txt` do that work, so leave your old ones behind.

## 📦 **Modules:** Import instead of include

libhal 5 uses C++ modules. Instead of a header for each class, you import a
whole library.

```cpp title="libhal 4"
#include <libhal-util/serial.hpp>
#include <libhal-util/steady_clock.hpp>
#include <libhal/output_pin.hpp>

#include <resource_list.hpp>
```

```cpp title="libhal 5"
#include <cinttypes>

import std;

import hal;
import hal.util;
import resource_list;
```

| Headers in libhal 4 | Module in libhal 5 |
| --- | --- |
| `<array>`, `<span>` and the rest of the standard library | `std` |
| `<libhal/...>` | `hal` |
| `<libhal-util/...>` | `hal.util` |
| `<libhal-arm-mcu/stm32f1/...>` | `hal.arm_mcu.stm32f1` |
| `<libhal-arm-mcu/dwt_counter.hpp>` and others without a chip | `hal.arm_mcu.cortex_m` |
| `<libhal-sensor/...>` and the other device libraries | `hal.sensor`, `hal.actuator`, and so on |

- **Put each `#include` before the first `import`.** The other way around can
  cause errors about things that are defined twice.
- **Some headers are still needed.** A module can't contain macros, so include
  `<cinttypes>` for `PRIu32`. Also include `<mutex>` for `std::lock_guard`,
  because `import std;` doesn't have it on a microcontroller.

## 🔌 **Creating Drivers:** Call the constructor

Many libhal 4 applications create their drivers with an allocator, and pass them
around as a `hal::v5::strong_ptr`. Some drivers come from a manager, through a
function such as `hal::acquire_adc()`.

**In libhal 5, you create every driver with its constructor.** It needs no
allocator, and no `acquire` functions:

```cpp title="libhal 4"
hal::v5::strong_ptr<hal::output_pin> status_led()
{
  static auto led = hal::v5::make_strong_ptr<hal::stm32f1::output_pin>(
    driver_allocator(), 'C', 13);
  return led;
}

hal::v5::strong_ptr<hal::adc> knob()
{
  static hal::atomic_spin_lock lock;
  static hal::stm32f1::adc<hal::stm32f1::peripheral::adc1> adc1(lock);
  static auto channel = hal::acquire_adc(
    driver_allocator(), adc1, hal::stm32f1::adc_pins::pb0);
  return channel;
}
```

```cpp title="libhal 5"
hal::static_ref<hal::output_pin> status_led()
{
  static hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });
  return led;
}

hal::static_ref<hal::adc16> knob()
{
  static hal::no_op_lock lock;
  static hal::stm32f1::adc adc1(
    hal::stm32f1::peripheral::adc1, *clock(), lock);
  static hal::stm32f1::adc::channel channel(adc1, hal::stm32f1::adc_pins::pb0);
  return channel;
}
```

A `hal::static_ref` refers to a `static` object, which exists until the program
ends. You use it like the old pointer, such as `led->level(true)`.

**Drivers for devices, such as sensors, all take the same thing now.** In libhal
4, newer drivers take a `strong_ptr`, and older ones take a reference. In libhal
5, you give both the `hal::static_ref`, without a `*`:

```cpp title="libhal 4"
auto i2c = resources::i2c();
hal::sensor::as5600 encoder(i2c);    // Takes a strong_ptr
hal::tmp::tmp102 thermometer(*i2c);  // Older: takes a reference
```

```cpp title="libhal 5"
auto i2c = resources::i2c();
hal::sensor::as5600 encoder(i2c);
hal::sensor::tmp102 thermometer(i2c);
```

The [Hardware pages](../hardware/index.md) show how to create each kind of
driver.

!!! note "`hal::v5` in libhal 4 isn't libhal 5"

    libhal 4 has a few classes in a namespace called `hal::v5`, such as
    `hal::v5::strong_ptr`. They were early versions of ideas for libhal 5, and
    most of them have changed or are gone.

## ⏳ **Waiting and Printing:** No clock or console needed

In libhal 4, you pass a clock to `hal::delay()` and a console to `hal::print()`.
In libhal 5, `initialize_platform()` sets both up once, for the whole program:

```cpp title="libhal 4"
auto clock = resources::clock();
auto console = resources::console();
auto led = resources::status_led();

while (true) {
  led->level(not led->level());
  hal::print(*console, "Blink!\n");
  hal::delay(*clock, 500ms);
}
```

```cpp title="libhal 5"
auto led = resources::status_led();

while (true) {
  led->level(not led->level());
  std::printf("Blink!\n");
  hal::sleep_for(500ms);
}
```

- **The processor sleeps during `hal::sleep_for()`**, which saves power. [How
  Waiting Works](waiting.md) explains how to choose what happens instead, such
  as running another thread.
- **Drivers have their own time limits.** You don't pass a timeout to functions
  such as `transaction()` anymore. If an operation takes too long, the
  driver throws `hal::timed_out`.

## 🔢 **Numbers and Units:** Integers instead of `float`

Most microcontrollers calculate with integers much faster than with `float`. So
libhal 5 uses integers in small units, and the compiler checks that the units
match:

```cpp title="libhal 4"
lamp.frequency(1.0_kHz);
lamp.duty_cycle(0.25f);
lamp.duty_cycle(knob.read());

fan.level(thermometer.read() > 30.0f);
```

```cpp title="libhal 5"
pwm.frequency(1 * kHz);
hal::pwm16_channel lamp = pwm.channels()[0];
lamp.duty_cycle(0.25f);
lamp.duty_cycle(knob.read());

fan.level(thermometer.read() > hal::celsius(30));
```

| Value | libhal 4 | libhal 5 | Example |
| --- | --- | --- | --- |
| ADC reading, PWM duty cycle | 0.0 to 1.0 | [`hal::upercent16`][upercent16] | `lamp.duty_cycle(0.25f)` |
| Motor power | -1.0 to 1.0 | `hal::spercent16` | `wheel.power(-0.5f)` |
| Frequency | Hertz | Hertz | `1 * kHz` |
| Temperature | Degrees Celsius | Nanokelvin | `hal::celsius(30)` |
| Distance | Meters | Micrometers | `200 * mm` |
| Angle | Degrees | Microdegrees | `90 * deg` |
| Speed of rotation | RPM | Microdegrees per second | `hal::to_rpm(speed)` |
| Acceleration | g | Millionths of a g | `hal::to_milli_gravity(x)` |

- **You can still write a percentage as a decimal number**, such as `0.25f`, if
  it's a constant. For a value that changes, use [`hal::scale` or
  `hal::rescale()`](../hardware/adc.md#rescaling-converting-a-reading-to-another-unit).
- **Look for numbers that you multiplied or compared**, such as
  `knob.read() * 3.3f`. They need the most attention.
- **The symbols** `kHz` and `mm` are in `mp_units::si::unit_symbols`, and `deg`
  is in `mp_units::angular::unit_symbols`.

## 🔔 **Callbacks:** An object of a callback class

In libhal 4, you give an interrupt any callable that fits in the size of two
pointers, such as a lambda, a function or a function object. In libhal 5, you
give it an object of a class that has a `callback()` function. The object can be
any size, because the interrupt only refers to it:

```cpp title="libhal 4"
int volatile presses = 0;
button.on_trigger([&presses](bool) { presses = presses + 1; });
```

```cpp title="libhal 5"
class press_counter final : public hal::edge_triggered_callback
{
public:
  void callback(bool) noexcept override
  {
    presses = presses + 1;
  }

  int volatile presses = 0;
};
```

```cpp title="libhal 5"
press_counter counter;
auto const subscription = button.on_trigger(counter);
```

**Keep the subscription for as long as you need the interrupt.** When it's
destroyed, the interrupt stops calling your object. In libhal 4, the interrupt
could still call your callable after the variables it uses were gone.

[Interrupts](interfaces.md#interrupts) lists the callback class of each
interrupt, and the rules for writing one.

## 📥 **Serial Ports:** Reading received bytes

`read()` is gone. The port stores the bytes in a buffer, and you keep track of
which ones you've read:

```cpp title="libhal 4"
std::array<hal::byte, 32> buffer{};
for (hal::byte const value : gps.read(buffer).data) {
  use_byte(value);
}
```

```cpp title="libhal 5"
hal::usize next = gps.receive_count();

while (true) {
  auto const buffer = gps.receive_buffer();
  while (next != gps.receive_count()) {
    use_byte(buffer[next]);
    next++;
  }
  hal::sleep_for(10ms);
}
```

[UART](../hardware/uart.md#receive-rx-reading-data) explains how this works. If
you used `hal::zero_copy_serial`, this is almost the same.

## 🚌 **SPI and I2C:** Where the settings go

- **SPI:** `hal::spi` is now two interfaces:

    - [`hal::raw_spi_bus`][raw_spi_bus] is the whole bus. Like `hal::spi`, it
      has no chip select pin.
    - [`hal::spi_channel`][spi_channel] is one device on the bus. It knows the
      device's chip select pin and settings. Most drivers use this one.

    With a channel, you select the device with a `std::lock_guard`:

    ```cpp title="libhal 4"
    hal::byte read_id(hal::spi& p_spi, hal::output_pin& p_select)
    {
      p_select.level(false);
      hal::byte const id =
        hal::write_then_read<1>(p_spi, std::array<hal::byte, 1>{ 0x9F })[0];
      p_select.level(true);
      return id;
    }
    ```

    ```cpp title="libhal 5"
    hal::byte read_id(hal::spi_channel& p_flash)
    {
      // Locks the channel, which selects the chip until the function ends, even
      // if an exception ends it. If threads share the bus, the channel can also
      // hold a lock, so that only one thread uses the bus at a time.
      std::lock_guard const selected(p_flash);
      return hal::write_then_read<1>(p_flash, { 0x9F })[0];
    }
    ```

    [SPI](../hardware/spi.md) shows how to create a channel.

- **I2C:** `configure()` is gone, because every device on the bus has to use the
  same clock rate. Set it once, when you create the bus. See
  [I2C](../hardware/i2c.md).

## 🛠️ **Your Own Drivers:** What to change

A libhal 4 driver stores what it uses in one of two ways. libhal 4 requires a
`strong_ptr` in new drivers:

```cpp title="libhal 4: with strong_ptr"
class pressure_switch
{
public:
  pressure_switch(hal::v5::strong_ptr<hal::i2c> const& p_i2c,
                  hal::v5::strong_ptr<hal::steady_clock> const& p_clock)
    : m_i2c(p_i2c)
    , m_clock(p_clock)
  {
  }

private:
  hal::v5::strong_ptr<hal::i2c> m_i2c;
  hal::v5::strong_ptr<hal::steady_clock> m_clock;
};
```

Older drivers take references, and store pointers:

```cpp title="libhal 4: older, with references"
class pressure_switch
{
public:
  pressure_switch(hal::i2c& p_i2c, hal::steady_clock& p_clock)
    : m_i2c(&p_i2c)
    , m_clock(&p_clock)
  {
  }

private:
  hal::i2c* m_i2c;
  hal::steady_clock* m_clock;
};
```

**In libhal 5, both become a `hal::ref`:**

```cpp title="libhal 5"
class pressure_switch final
{
public:
  explicit pressure_switch(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]])
    : m_i2c(p_i2c)
  {
  }

private:
  hal::ref<hal::i2c> m_i2c;
};
```

- **Take and store a `hal::ref`** instead of a `strong_ptr`, a reference or a
  pointer.
- **Keep the I2C bus alive for as long as your driver.** A `strong_ptr` did this
  for you, but a `hal::ref` doesn't. The simplest way is to make the bus
  `static`. `[[clang::lifetimebound]]` lets the compiler warn you about some
  mistakes.
- **Remove the clock** if the driver only used it to wait. Call
  `hal::sleep_for()` instead.
- **Return the new units**, such as `hal::nanokelvin` from a temperature sensor.
- **Errors work the same way.** You still throw exceptions such as
  `hal::io_error`.

[Writing a Driver](../contributor_guide/writing_a_driver.md) builds a complete
driver for libhal 5.

## 🏷️ **New Names:** What replaces each class

These classes have a new name, or were split into several. Classes that aren't
in the table, such as `hal::output_pin`, kept their name.

| libhal 4 | libhal 5 |
| --- | --- |
| `hal::adc`, `hal::adc24` | [`hal::adc16`][adc16] |
| `hal::dac` | [`hal::dac16`][dac16] |
| `hal::pwm`, `hal::pwm_group_manager` | [`hal::pwm16`][pwm16], with a [`hal::pwm16_channel`][pwm16_channel] for each output |
| `hal::interrupt_pin` | [`hal::edge_triggered_interrupt`][edge_triggered_interrupt] |
| `hal::timer` | [`hal::timed_interrupt`][timed_interrupt] |
| `hal::zero_copy_serial` | [`hal::serial`][serial] |
| `hal::spi` | [`hal::raw_spi_bus`][raw_spi_bus] for a whole bus, [`hal::spi_channel`][spi_channel] for one device |
| `hal::can` | [`hal::can_transceiver`][can_transceiver], [`hal::can_interrupt`][can_interrupt] and [`hal::can_bus_manager`][can_bus_manager] |
| `hal::servo` | [`hal::basic_servo`][basic_servo] |
| `hal::io_waiter` | [`hal::waiter`][waiter] |
| `hal::delay()` | [`hal::sleep_for()`][sleep_for] |
| `hal::print()` | `std::printf()`, or `hal::write()` for another serial port |
| `hal::v5::strong_ptr` | `hal::static_ref` in an application, `hal::ref` in a driver |
| `hal::tmp::tmp102` | `hal::sensor::tmp102` |

[Interfaces of libhal](interfaces.md) describes all of the interfaces.

If you get stuck, ask in our [Discord](https://discord.gg/p5A6vzv8tm). If
something is missing from this page, please [open an
issue](https://github.com/libhal/libhal.github.io/issues).

[adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc16E
[basic_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal11basic_servoE
[can_bus_manager]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_bus_managerE
[can_interrupt]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal13can_interruptE
[can_transceiver]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_transceiverE
[dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5dac16E
[edge_triggered_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal24edge_triggered_interruptE
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[pwm16_channel]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal13pwm16_channelE
[raw_spi_bus]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal11raw_spi_busE
[serial]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serialE
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
[spi_channel]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal11spi_channelE
[timed_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal15timed_interruptE
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
[waiter]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal6waiterE
