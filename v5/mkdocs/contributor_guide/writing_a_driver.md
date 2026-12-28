# ✍️ Writing a Driver

This page shows how to add a driver to a libhal library, step by step. The
example is the driver for the TMP102, a temperature sensor that's connected over
I2C.

Read [Fundamentals](../user_guide/fundamentals.md) first. It explains what
interfaces and drivers are, and how an application uses them.

## 📖 Plan it

Start with the device's datasheet, and find out:

- **What it does.** This tells you which
  [interface](../user_guide/interfaces.md) your driver should implement. The
  TMP102 measures temperature, so its driver implements
  [`hal::temperature_sensor`][temperature_sensor].
- **How it's connected.** The TMP102 uses an I2C bus. It has one of four
  addresses, depending on how its ADD0 pin is wired.
- **How to control it.** Look for its registers (the numbered places in a device
  that you read and write), and how long each operation takes.

Then choose the library that your driver belongs in:

| Library | Devices |
| --- | --- |
| [libhal-actuator](https://github.com/libhal/libhal-actuator) | Motors and servos |
| [libhal-display](https://github.com/libhal/libhal-display) | Displays and LEDs |
| [libhal-expander](https://github.com/libhal/libhal-expander) | Chips that add pins, buses or other peripherals |
| [libhal-sensor](https://github.com/libhal/libhal-sensor) | Sensors |

If no interface fits, or you aren't sure which library to use, open an issue in
[libhal](https://github.com/libhal/libhal/issues) and ask.
[Interface Guidelines](interface_design.md) explains how we add new ones.

## 🏷️ Name it

A driver's full name, which is its namespace and class name, says where it
belongs:

| Kind | Name | Example |
| --- | --- | --- |
| **Peripheral** | Chip family, then the peripheral's name in the datasheet | `hal::stm32f1::usart` |
| **Device** | Category, then the part number | `hal::sensor::tmp102` |
| **Adapter** | How it works, then the interface | `hal::bit_bang_i2c` |

## 📁 Add the files

Each driver has its own files. Library code for libhal 5 is in the newest
version folder, which is `v2/` in `libhal-sensor`:

| File | Kind | What it's for |
| --- | --- | --- |
| `v2/modules/tmp102.cppm` | Module file: the API | What the driver can do |
| `v2/src/tmp102.cpp` | Source file: the implementation | How the driver does it |
| `v2/tests/tmp102.test.cpp` | Test file (optional) | Checks the driver on your computer. See [Test it](#test-it). |
| `v2/docs/tmp102.md` | Docs file | The driver's page on the API docs website |

**API** is short for "application programming interface". It's the part of your
driver that other people's code can use. The **implementation** is the code that
makes it work, which they don't need to see.

Every C++ file starts with the license header, a comment that says how people
may use the code. Copy it from another file, and put your name and the current
year in it.

Then add the driver to two files that already exist. In
`v2/modules/hal.sensor.cppm`, export the driver's module, so that applications
get it from `import hal.sensor;`:

```cpp
export import :tmp102;
```

In `v2/CMakeLists.txt`, add each file to its list, so that it gets compiled.
Keep the files that are already there. This only shows the new ones:

```cmake
libhal_add_library(sensor
    MODULES
        modules/tmp102.cppm
    SOURCES
        src/tmp102.cpp
)

# Only if you have a test file
libhal_add_tests(sensor
    TEST_NAMES
        tmp102
)
```

## 📐 Declare it

The module file is the driver's API. It has the class that applications use, and
says what each function does:

```cpp title="v2/modules/tmp102.cppm"
export module hal.sensor:tmp102;

import hal;

namespace hal::sensor::inline v2 {
/**
 * @brief TMP102 driver: digital temperature sensor on I2C
 *
 * Usage:
 *
 * ```cpp
 * hal::sensor::tmp102 tmp(i2c);
 * auto const temperature = tmp.read();  // hal::nanokelvin
 * ```
 *
 * Datasheet: https://www.ti.com/lit/ds/symlink/tmp102.pdf
 */
export class tmp102 final : public hal::temperature_sensor
{
public:
  /// Address with the ADD0 pin tied to ground
  static constexpr hal::byte address_ground = 0b100'1000;
  /// Address with the ADD0 pin tied to V+
  static constexpr hal::byte address_voltage_high = 0b100'1001;

  /**
   * @brief Create a driver for a TMP102 and put it in shutdown mode
   *
   * @param p_i2c - the bus the sensor is on. It must outlive the driver.
   * @param p_address - the 7-bit address set by the ADD0 pin
   * @throws hal::no_such_device - if the sensor doesn't acknowledge its
   * address.
   * @throws hal::io_error - on an I2C bus error.
   * @throws hal::timed_out - if the transaction doesn't finish in time.
   */
  explicit tmp102(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]],
                  hal::byte p_address = address_ground);

private:
  hal::nanokelvin driver_read() override;

  hal::ref<hal::i2c> m_i2c;
  hal::byte m_address;
};
}  // namespace hal::sensor::inline v2
```

- **Its namespace has the library's version.** Applications never write the `v2`.
  They write `hal::sensor::tmp102`, because the version is `inline`. The style
  guide explains
  [what the version is for](style.md#s46-versioned-inline-namespaces).
- **It takes what it needs in its constructor.** The driver stores the I2C bus
  for later, so it takes a [`hal::ref`][ref], which is a reference that can be
  stored. `[[clang::lifetimebound]]` lets the compiler warn when the driver you
  pass in wouldn't live long enough. A function that uses something without
  storing it takes a plain reference instead, such as `hal::i2c&`.
- **It only uses interfaces.** The driver takes any `hal::i2c`, so it works on
  every platform that has an implementation of it.
- **It implements `driver_read()`.** This is a virtual function of the
  interface. Applications call the interface's public `read()` function, which
  calls yours. Make your `driver_` functions private, as the interface does.
- **It's `final`**, so no other class can inherit from it.
- **Its doc comments become the API docs.** These are the comments that start
  with `/**` or `///`. Show how to use the driver, link to the datasheet, and
  list the exceptions that each function can throw.

If your driver needs a buffer (memory for data, such as received bytes), take a
`std::span` in the constructor and mark it `[[clang::lifetimebound]]` too. The
application decides how large the buffer is and where in memory it goes.

## ⚙️ Make it work

The source file is the driver's implementation. It has the code inside each
function, and details such as registers, which applications can't see:

```cpp title="v2/src/tmp102.cpp"
module hal.sensor;

import std;

import hal;
import hal.util;
import scatter_span;

import :tmp102;

namespace hal::sensor::inline v2 {
namespace {
// Register addresses, section 6.5.1 of the datasheet:
// https://www.ti.com/lit/ds/symlink/tmp102.pdf#page=16
constexpr hal::byte temperature_register = 0x00;
constexpr hal::byte configuration_register = 0x01;
// Bits of the configuration register, section 6.5.3
constexpr hal::byte shutdown = 0b0000'0001;
constexpr hal::byte one_shot = 0b1000'0000;
}  // namespace

tmp102::tmp102(hal::ref<hal::i2c> p_i2c, hal::byte p_address)
  : m_i2c(p_i2c)
  , m_address(p_address)
{
  std::array const command{ configuration_register, shutdown };
  hal::write(*m_i2c, m_address, { command });
}

hal::nanokelvin tmp102::driver_read()
{
  std::array<hal::byte, 2> const start{ configuration_register,
                                        one_shot | shutdown };
  hal::write(*m_i2c, m_address, { start });

  // A measurement takes 15 ms at most (section 5.5)
  hal::sleep_for(std::chrono::milliseconds(15));

  std::array const pointer{ temperature_register };
  auto const data = hal::write_then_read<2>(*m_i2c, m_address, { pointer });

  // The top 12 bits are a signed count of 0.0625 °C steps (section 6.5.2)
  auto const word =
    static_cast<hal::u16>((hal::u32{ data[0] } << 8U) | hal::u32{ data[1] });
  hal::i64 const steps = static_cast<hal::i16>(word & 0xFFF0U) / 16;

  constexpr auto sixteenth_celsius =
    mp_units::mag_ratio<1, 16> * mp_units::si::degree_Celsius;
  auto const celsius =
    mp_units::si::ice_point + mp_units::delta<sixteenth_celsius>(steps);
  return celsius.quantity_from(mp_units::si::absolute_zero);
}
}  // namespace hal::sensor::inline v2
```

- **The constructor gets the device ready, or it throws.** If it fails for any
  reason, such as the sensor not being there, it must throw an exception. libhal
  doesn't allow invalid objects to exist. If you have a driver, you know that it
  was set up correctly, so you never have to check before you use it.
- **[`libhal-util`](https://libhal.github.io/api/libhal-util/main/) has
  helpers.** `hal::write()` and `hal::write_then_read()` cover most I2C devices.
  There are also helpers for SPI, serial and CAN, and for changing the bits in a
  register.
- **It waits with [`hal::sleep_for()`][sleep_for]**, so the CPU can run other
  tasks or save power in the meantime. If you have to check the hardware in a
  loop, always give it a timeout (a time limit). Otherwise a broken device could
  freeze the whole application.
- **It uses integers (whole numbers).** Every sensor interface returns integers,
  and the temperature is in nanokelvin. Avoid floating-point numbers (numbers
  with a fraction, such as a `float`), even in the middle of a calculation. Many
  microcontrollers don't have a floating-point unit (FPU), the part of a CPU
  that does this math, so they do it in software, which is slow.
- **Comments say where numbers come from.** Name the section of the datasheet,
  so that a reviewer can check each register, bit and delay.

The [driver guidelines](driver_guidelines.md) give the reason for each of these
rules, and the [style guide](style.md) has the rules for names and code.

## 🚨 Handle errors

Pick the first one that fits:

| When | Do this | Example |
| --- | --- | --- |
| A caller could pass a value that's never valid | Choose a parameter type that can't hold it | An `enum class` of the ranges that a sensor supports |
| A value is out of range, but the closest valid one is what the caller wants | Clamp it: use the closest valid value | 120% motor power becomes 100% |
| Something fails while the program runs | Throw an exception that inherits from [`hal::exception`][exception] | The device doesn't respond |

The TMP102 driver has no `throw` of its own, because `hal::i2c` already throws
when the sensor doesn't respond or the bus fails. If your device has an ID
register, which says what model it is, check it in the constructor. A different
device could have the same address:

```cpp
if (device_id != expected_device_id) {
  throw hal::no_such_device(m_address, this);
}
```

Drivers never print, log or terminate the program. They only throw, and the
application decides what to do about it. See [Error
Handling](../user_guide/error_handling.md) for the types of exceptions.

## 🧩 Implement several interfaces

If a device needs to implement more than one interface, don't inherit from all
of them in one class. That's called multiple inheritance:

```cpp
// ❌ One class that implements every interface
export class icm20948 final
  : public hal::accelerometer
  , public hal::gyroscope
```

It causes three problems:

- **Functions clash.** Both of these interfaces have a `driver_read()` function,
  but with different return types, so this doesn't compile.
- **You only get one of each.** A device with three temperature sensors can't
  inherit from `hal::temperature_sensor` three times.
- **It wastes flash memory.** Every interface's virtual functions end up in the
  program, even if nothing calls them.

Instead, the main class doesn't implement any interface. Each one gets its own
nested class (a class inside a class):

```cpp
// ✅ A nested class for each interface. This only shows the accelerometer.
export class icm20948 final
{
public:
  explicit icm20948(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]]);

  icm20948(icm20948 const&) = delete;
  icm20948& operator=(icm20948 const&) = delete;
  icm20948(icm20948&&) = delete;
  icm20948& operator=(icm20948&&) = delete;

  [[nodiscard]] hal::accelerometer::read_t acceleration();

  class accelerometer final : public hal::accelerometer
  {
  public:
    explicit accelerometer(hal::ref<icm20948> p_imu [[clang::lifetimebound]]);

  private:
    read_t driver_read() override;  // Returns m_imu->acceleration()

    hal::ref<icm20948> m_imu;
  };
};
```

An application then creates an object for each interface it needs. It can create
several from the same nested class, such as one for each of the three
temperature sensors.

The main class also has to:

- **Stay in one place.** The nested objects store a reference to it, so the
  `= delete` lines stop it from being copied or moved.
- **Lock shared state.** If one object can change something that another one
  needs, such as a selected channel, take a `hal::ref<hal::basic_lock>` in the
  constructor, right after the bus. Hold it for each whole operation, so that
  only one thread uses the device at a time.

## ➕ Implement a pin

A pin doesn't have to belong to a microcontroller. If something can be turned on
and off, a class for it can implement `hal::output_pin`. Every driver and
application that uses pins can then use it too.

This is an output pin for one relay of a made-up relay board on I2C. To switch a
relay, you send its number, and then 1 or 0. If you only send its number, the
board answers with 1 or 0:

```cpp
class relay final : public hal::output_pin
{
public:
  explicit relay(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]],
                 hal::byte p_number)
    : m_i2c(p_i2c)
    , m_number(p_number)
  {
  }

private:
  static constexpr hal::byte address = 0x20;

  // Called by configure()
  void driver_configure(hal::pin_settings const& p_settings) override
  {
    // A relay has no resistors and no open drain
    if (p_settings.resistor != hal::pin_resistor::none or
        p_settings.open_drain) {
      throw hal::operation_not_supported(this);
    }
  }

  // Called by level(true) and level(false)
  void driver_level(bool p_high) override
  {
    hal::byte const state = p_high ? 1 : 0;
    hal::write(*m_i2c, address, { m_number, state });
  }

  // Called by level()
  bool driver_level() override
  {
    return hal::write_then_read<1>(*m_i2c, address, { m_number })[0] != 0;
  }

  hal::ref<hal::i2c> m_i2c;
  hal::byte m_number;
};
```

Every `hal::output_pin` has these three private functions. A `hal::input_pin`
only has `driver_configure()` and the `driver_level()` that reads.

These are real ones to learn from:

| Example | What it provides |
| --- | --- |
| [`hal::stm32f1::output_pin`][stm32f1_output_pin] and [`hal::stm32f1::input_pin`][stm32f1_input_pin] | The pins of a microcontroller. They write to the chip's registers directly ([source][stm32f1_gpio_source]). |
| [`hal::expander::tla2528`][tla2528] | A chip on I2C with eight pins. Each one can be an ADC, an input or an output, so it has a nested class for each: `tla2528::adc`, `tla2528::input_pin` and `tla2528::output_pin`. |

<!-- TODO(libhal/libhal-expander#70): Remove this warning once the driver has
     been tested on hardware. -->

!!! warning "Not tested on hardware yet"

    The `tla2528` driver passes its unit tests, but nobody has run it on a real
    chip.
    [libhal-expander#70](https://github.com/libhal/libhal-expander/issues/70)
    tracks this.

## 🧪 Test it

First, build the library on your computer, from the root of the repository:

```bash
conan build v2 -pr:a hal/tc/llvm-23
```

This also runs clang-tidy, a linter (a tool that finds mistakes in code without
running it), and the library's unit tests.

Then test the driver on real hardware. Nothing else shows that it really works.
This command compiles your version of the library for the microcontroller on
your board, and saves it on your computer as version `latest`:

```bash
conan create v2 -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 --version latest \
  --build=missing
```

To use that version in an application from
[Getting Started](../getting_started.md), add this to `requirements()` in its
`conanfile.py`:

```python
self.requires("libhal-sensor/latest")
```

If you don't have the hardware, that's fine. Add a warning to the class's doc
comment, so that people know. Then open an issue for testing it, so that it
isn't forgotten, and put the issue's number in a `TODO` comment:

```cpp
// TODO(#68): Remove the warning below once this is tested on hardware.
/**
 * @brief Driver for your chip
 *
 * @warning Not tested on hardware yet.
 */
```

!!! tip "Don't write unit tests by hand"

    Unit tests are small programs that check your code on your computer. For a
    driver, they need a mock, which is code that takes the place of an interface
    and answers like the real device would. These tests can take days to write.
    They're also hard to get right, because you have to check every assumption
    against the datasheet.

    So we prefer that you have a large language model (LLM) write them. An LLM
    can make mistakes too, but it's less likely to when the driver is already
    written, and it's much faster. Give it the datasheet, and tell it to read
    the [style guide](style.md) and the library's [other
    tests](https://github.com/libhal/libhal-sensor/tree/main/v2/tests) first. A
    test looks like this:

    ```cpp
    "read converts the register to nanokelvin"_test = []() {
      // Setup
      test::fake_i2c i2c;
      hal::sensor::tmp102 sensor(i2c);
      i2c.read_queue = { 0x19, 0x00 };  // 25 °C

      // Exercise
      auto const temperature = sensor.read();

      // Verify
      expect(that % 298'150'000'000 ==
             temperature.numerical_value_in(temperature.unit));
    };
    ```

    Then check what it wrote:

    - **Understand at least one test completely.**
    - **Read a few more**, from the beginning, the middle and the end.
    - **Skim the rest**, to make sure that they look sane.

    Look for anything that seems wrong, or harder than it should be. A test
    that's awkward to write can mean that your driver's API has a problem, and
    the LLM may not tell you.

## 🔌 Peripherals and adapters

These follow the same steps, with a few differences.

A **peripheral driver** goes in a platform library, such as
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu):

- It only runs on its own platform. It controls the hardware by reading and
  writing registers directly, or by calling APIs that only exist on that
  platform, such as an operating system's serial port functions. The
  [style guide](style.md#s11-memory-mapped-io) shows how to describe registers
  in code.
- On a microcontroller, its constructor claims the peripheral and its pins, so
  that no other driver can use them, and then powers the peripheral on. If
  something else has already claimed one of them, it throws
  `hal::device_or_resource_busy`. The destructor powers the peripheral off and
  releases everything.
- It can't be copied or moved, because it controls one specific piece of
  hardware.
- To wait for an interrupt, it uses a [`hal::notifier`][notifier]. When the work
  is done, the interrupt handler clears the interrupt's flag and calls
  `notify()`, which wakes the driver. See
  [How Waiting Works](../user_guide/waiting.md#write-a-driver-that-waits).

These are the interfaces to implement for the most common peripherals:

| Peripheral | Implement | Good to know |
| --- | --- | --- |
| GPIO | `hal::output_pin`, `hal::input_pin` and `hal::edge_triggered_interrupt` | See [Implement a pin](#implement-a-pin) |
| UART | `hal::serial` | Let DMA store the bytes if your hardware can, so that none get lost while the processor is busy |
| I2C | `hal::i2c` | The [STM32F1's driver](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/src/stm32f1/i2c.cpp) is an example to start from |
| SPI | `hal::raw_spi_bus`, not `hal::spi_channel` | It only has to move bytes. `hal::spi_bus_manager` does the rest for every platform. |
| PWM | `hal::pwm16` | Its [API docs][pwm16] list the rules |
| ADC | `hal::adc16` | It returns a percentage. If it has fewer than 16 bits, use `hal::upscale()` to fill all 16. For a 12-bit ADC, that's `hal::upercent16(hal::upscale<hal::u16, 12>(value))`. |
| CAN | `hal::can_transceiver` and the other CAN interfaces | Give each one its own nested class, so that applications only pay for the ones they use |

An **adapter** goes in [libhal-util](https://github.com/libhal/libhal-util). It
takes one or more interfaces in its constructor, and uses them to implement
another interface. For example, `hal::bit_bang_i2c` takes two `hal::output_pin`
objects and a clock, and implements `hal::i2c`.

To see a whole driver of each kind, look at these:

- **Device:** [`hal::sensor::tmp102`](https://github.com/libhal/libhal-sensor/blob/main/v2/src/tmp102.cpp)
- **Device that implements several interfaces:** [`hal::sensor::icm20948`](https://github.com/libhal/libhal-sensor/blob/main/v2/src/icm20948.cpp)
- **Peripheral:** [`hal::stm32f1::polled_i2c`](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/src/stm32f1/i2c.cpp)
- **Adapter:** [`hal::bit_bang_i2c`](https://github.com/libhal/libhal-util/blob/main/v6/src/bit_bang_i2c.cpp)

## 📬 Share it

1. Format the code with `pre-commit run --all-files`.
2. Add the driver to `v2/docs/tmp102.md` and `v2/docs/index.rst`, so that it's
   in the API docs.
3. Open a pull request with only this driver in it. Say what you tested, and if
   you tested it on hardware.

!!! tip "Have an LLM update the docs"

    It's less likely than a person to forget an API that changed. It doesn't
    have to come up with anything new. It only reads your diff (the list of what
    you changed) and puts each change in the right place.

Each repository's `CONTRIBUTING.md` has the rest of the steps.

[exception]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9exceptionE
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
[stm32f1_gpio_source]: https://github.com/libhal/libhal-arm-mcu/blob/main/v2/src/stm32f1/gpio.cpp
[stm32f1_input_pin]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/gpio.html#_CPPv4N3hal7stm32f19input_pinE
[stm32f1_output_pin]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/gpio.html#_CPPv4N3hal7stm32f110output_pinE
[temperature_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal18temperature_sensorE
[tla2528]: https://github.com/libhal/libhal-expander/blob/main/v2/modules/tla2528.cppm
