# ✍️ Writing a Driver

This page shows how to add a driver to a libhal library, step by step. The
example is the driver for the TMP102, a temperature sensor that's connected over
I2C.

Read [Fundamentals](../user_guide/fundamentals.md) first. It explains what
interfaces and drivers are, and how an application uses them.

## 📖 Plan it

Start with the device's datasheet, and find out:

- **What it does.** This tells you which
  [interface](../user_guide/interfaces.md) to use. The TMP102 measures
  temperature, so it's a [`hal::temperature_sensor`][temperature_sensor].
- **How it's connected.** The TMP102 uses I2C, and has one of four addresses.
- **How to use it.** Look for the registers to read and write, and how long to
  wait between steps.

Then choose the library that your driver belongs in:

| Library | Devices |
| --- | --- |
| [libhal-actuator](https://github.com/libhal/libhal-actuator) | Motors and servos |
| [libhal-display](https://github.com/libhal/libhal-display) | Displays and LEDs |
| [libhal-expander](https://github.com/libhal/libhal-expander) | Chips that add pins, buses or other peripherals |
| [libhal-sensor](https://github.com/libhal/libhal-sensor) | Sensors |

If no interface fits, or you aren't sure which library to use, open an issue in
[libhal](https://github.com/libhal/libhal/issues) and ask.

## 🏷️ Name it

The name of a driver says where it belongs:

| Kind | Name | Example |
| --- | --- | --- |
| **Peripheral** | Chip family, then the name in its datasheet | `hal::stm32f1::usart` |
| **Device** | Category, then the part number | `hal::sensor::tmp102` |
| **Adapter** | How it works, then the interface | `hal::bit_bang_i2c` |

## 📁 Add the files

Each driver has its own files. Library code for libhal 5 is in the newest
version folder, which is `v2/` in `libhal-sensor`:

| File | What's in it |
| --- | --- |
| `v2/modules/tmp102.cppm` | What an application can use |
| `v2/src/tmp102.cpp` | How it works |
| `v2/tests/tmp102.test.cpp` | Its tests |
| `v2/docs/tmp102.md` | Its page in the API docs |

Every C++ file starts with the license comment. Copy it from another file, and
put your name and the current year in it.

Then add the driver to two files that already exist. In
`v2/modules/hal.sensor.cppm`, export it with the others:

```cpp
export import :tmp102;
```

In `v2/CMakeLists.txt`, add each file to its list:

```cmake
libhal_add_library(sensor
    MODULES
        modules/tmp102.cppm
    SOURCES
        src/tmp102.cpp
)

libhal_add_tests(sensor
    TEST_NAMES
        tmp102
)
```

## 📐 Declare it

The `.cppm` file has the class that applications use:

```cpp title="v2/modules/tmp102.cppm"
export module hal.sensor:tmp102;

import hal;

namespace hal::sensor {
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
}  // namespace hal::sensor
```

- **It takes what it needs in its constructor.** The driver keeps the I2C bus,
  so it takes a [`hal::ref`][ref]. `[[clang::lifetimebound]]` lets the compiler
  warn when the bus wouldn't live long enough. A function that uses something
  without keeping it takes a plain reference instead.
- **It only uses interfaces.** `hal::i2c` works on every platform, so the driver
  does too.
- **It implements `driver_read()`.** Applications call `read()`, which is part
  of the interface and calls your function. Each interface's `driver_` functions
  are private, and yours should be too.
- **It's `final`**, because nothing should inherit from it.
- **Its comments become the API docs.** Show how to use the driver, link to the
  datasheet, and list what each function can throw.

If your driver needs a buffer, take a `std::span` in the constructor and mark it
`[[clang::lifetimebound]]` too. The application decides how large it is and
where it goes.

## ⚙️ Make it work

The `.cpp` file has the code. Registers and other details go here, where
applications can't see them:

```cpp title="v2/src/tmp102.cpp"
module hal.sensor;

import std;

import hal;
import hal.util;
import scatter_span;

import :tmp102;

namespace hal::sensor {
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
}  // namespace hal::sensor
```

- **The constructor gets the device ready.** Once it returns, the driver works.
  If the sensor isn't there, the constructor throws.
- **[`libhal-util`](https://libhal.github.io/api/libhal-util/main/) has
  helpers.** `hal::write()` and `hal::write_then_read()` cover most I2C devices,
  and there are more for SPI, serial, CAN and bits.
- **It waits with [`hal::sleep_for()`][sleep_for]**, so other tasks can run in
  the meantime. Never wait in a loop without a time limit.
- **It returns the interface's unit.** The whole conversion uses whole numbers,
  because many microcontrollers are slow with fractions.
- **Comments say where numbers come from.** Name the datasheet's section, so
  that a reviewer can check it.

The [style guide](style.md) has the rest of the rules for names and code.

## 🚨 Handle errors

Pick the first one that fits:

| When | Do this | Example |
| --- | --- | --- |
| A caller could pass something that never makes sense | Use a type that doesn't allow it | An `enum class` of the ranges that a sensor supports |
| A value is too high or low, but the closest one is what the caller wants | Use the closest one | 120% motor power becomes 100% |
| Something goes wrong while the program runs | Throw a [`hal::exception`][exception] | The device was unplugged |

The TMP102 driver never throws by itself, because `hal::i2c` already does. If
your device has an ID register, check it in the constructor, in case a different
device has the same address:

```cpp
if (device_id != expected_device_id) {
  throw hal::no_such_device(m_address, this);
}
```

Drivers never print, log or stop the program. The application decides what to do
about an error. See [Error Handling](../user_guide/error_handling.md) for the
types of exceptions.

## 🧩 Offer several interfaces

If a device does more than one thing, its own class doesn't implement an
interface. Instead, it has a small class inside it for each one:

```cpp
export class icm20948 final
{
public:
  explicit icm20948(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]]);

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

An application only pays for the interfaces that it creates. The other objects
refer to the main one, so delete its copy and move constructors and assignment
operators.

If those objects share something, such as a setting that one of them changes and
another needs, take a `hal::ref<hal::basic_lock>` right after the bus. Hold it
for each whole operation, so that threads can't get in each other's way.

## 🧪 Test it

Tests run on your computer, with a fake bus in place of the real one. Each test
sets something up, uses the driver, and checks what happened:

```cpp title="v2/tests/tmp102.test.cpp"
#include <boost/ut.hpp>

import std;

import hal;
import hal.sensor;
import test_sensor;

int main()
{
  using namespace boost::ut;
  test::waiter_guard const waiter;

  "constructor throws when no sensor answers"_test = []() {
    // Setup
    test::fake_i2c i2c;
    i2c.missing_address = hal::sensor::tmp102::address_ground;

    // Exercise + Verify
    expect(throws<hal::no_such_device>(
      [&i2c]() { hal::sensor::tmp102 sensor(i2c); }));
  };

  "read converts the register to nanokelvin"_test = []() {
    // Setup
    test::fake_i2c i2c;
    hal::sensor::tmp102 sensor(i2c);
    // 25 °C, from the datasheet's examples
    i2c.read_queue = { 0x19, 0x00 };

    // Exercise
    auto const temperature = sensor.read();

    // Verify
    expect(that % 298'150'000'000 ==
           temperature.numerical_value_in(temperature.unit));
  };
}
```

`test::fake_i2c` and `test::waiter_guard` come from the library's
`v2/tests/fake_i2c.cppm`. Test what your driver sends too, and use the
datasheet's own examples when it has them.

Build the library and run all of its tests from the root of the repository:

```bash
conan build v2 -pr:a hal/tc/llvm-23
```

This also runs clang-tidy, which checks the code for common mistakes.

Then try it on real hardware, if you have it. Package your version of the
library for your board:

```bash
conan create v2 -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 --version latest \
  --build=missing
```

In an application from [Getting Started](../getting_started.md), use that
version in `conanfile.py`:

```python
self.requires("libhal-sensor/latest")
```

If you don't have the hardware, that's fine. Add a warning to the class comment,
so that people know:

```cpp
 * @warning Not tested on hardware yet.
```

## 🔌 Peripherals and adapters

These follow the same steps, with a few differences.

A **peripheral driver** goes in a platform library, such as
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu):

- It uses registers instead of an interface. The
  [style guide](style.md#s11-memory-mapped-io) shows how to describe them.
- Its constructor claims the peripheral and its pins, and turns it on. If
  another driver already has them, it throws `hal::device_or_resource_busy`. The
  destructor turns the peripheral off and releases them.
- It can't be copied or moved.
- It waits for the hardware with a [`hal::notifier`][notifier]. When the work is
  done, the interrupt handler clears the interrupt's flag and calls `notify()`,
  which wakes the driver.

An **adapter** goes in [libhal-util](https://github.com/libhal/libhal-util). It
takes interfaces in its constructor, and implements another one.

To see a whole driver of each kind, look at these:

- **Device:** [`hal::sensor::tmp102`](https://github.com/libhal/libhal-sensor/blob/main/v2/src/tmp102.cpp)
- **Device with several interfaces:** [`hal::sensor::icm20948`](https://github.com/libhal/libhal-sensor/blob/main/v2/src/icm20948.cpp)
- **Peripheral:** [`hal::stm32f1::polled_i2c`](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/src/stm32f1/i2c.cpp)
- **Adapter:** [`hal::bit_bang_i2c`](https://github.com/libhal/libhal-util/blob/main/v6/src/bit_bang_i2c.cpp)

## 📬 Share it

1. Format the code with `pre-commit run --all-files`.
2. Add the driver to `v2/docs/tmp102.md` and `v2/docs/index.rst`, so that it's
   in the API docs.
3. Open a pull request with only this driver in it. Say what you tested, and if
   you tested it on hardware.

Each repository's `CONTRIBUTING.md` has the rest of the steps.

[exception]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9exceptionE
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
[temperature_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal18temperature_sensorE
