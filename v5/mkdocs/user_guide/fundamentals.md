# 🧱 Fundamentals of libhal

This page explains the ideas behind every libhal application. By the end, you'll
be able to read one and connect a driver yourself. It helps to do
[Getting Started](../getting_started.md) first.

The example is a fan that turns on when it gets hot. It reads the temperature
from a TMP102 sensor and controls the fan with one pin. (A pin can't power a
real fan, so the pin would switch a transistor or relay that does.)

## 💡 The big idea

libhal separates **what** hardware does from **how** it does it:

- An **interface** says what a kind of hardware can do. A
  `hal::temperature_sensor` can be read.
- A **driver** knows how one piece of hardware does it. `hal::sensor::tmp102`
  knows how to read a TMP102.

Your application uses interfaces, and drivers sit behind them:

```mermaid
flowchart TD
  app["Your application"]
  sensor(["hal::temperature_sensor"])
  fan(["hal::output_pin"])
  i2c(["hal::i2c"])
  tmp102["hal::sensor::tmp102"]
  pin["hal::stm32f1::output_pin"]
  bus["hal::stm32f1::polled_i2c"]
  app --> sensor & fan
  sensor -.- tmp102
  tmp102 --> i2c
  i2c -.- bus
  fan -.- pin
```

The rounded boxes are interfaces, and the square ones are code that uses them or
sits behind them. If you change the sensor or the microcontroller, only the
drivers change. The application stays the same.

## 🔌 Interfaces

This is the whole fan controller:

```cpp
void run_fan(hal::temperature_sensor& p_sensor, hal::output_pin& p_fan)
{
  using namespace std::chrono_literals;
  using namespace mp_units::si::unit_symbols;

  // 30 °C
  constexpr hal::nanokelvin hot =
    hal::zero_celsius + mp_units::delta<deg_C>(30);

  while (true) {
    p_fan.level(p_sensor.read() > hot);
    hal::sleep_for(1s);
  }
}
```

It takes two interfaces, so it works with any temperature sensor and any pin,
even ones that don't exist yet.

That also means you can try it without a sensor. This one always reads 35 °C,
so the fan should turn on:

```cpp
hal::lambda_temperature_sensor sensor([] -> hal::nanokelvin {
  return hal::zero_celsius + mp_units::delta<deg_C>(35);
});

run_fan(sensor, fan);
```

[Interfaces of libhal](interfaces.md) describes what each kind of interface is
for.

??? question "Are interfaces slow?"

    Interfaces use C++ virtual functions. Setting a pin through one takes about
    34 clock cycles on a 72 MHz STM32F103, compared to 30 for calling the same
    driver function directly. They don't need a heap, and each driver object
    only stores one extra pointer.

## ⚙️ Drivers

You create a driver like any other C++ object, and give it what it needs. A
TMP102 is connected over I2C, so its driver takes a `hal::i2c`:

```cpp
hal::stm32f1::polled_i2c i2c(hal::stm32f1::peripheral::i2c1, clock);
hal::sensor::tmp102 sensor(i2c);
```

There are three kinds of driver:

| Kind | What it controls | Example |
| --- | --- | --- |
| **Peripheral** | A part of the microcontroller | `hal::stm32f1::polled_i2c` |
| **Device** | A chip you connect to it | `hal::sensor::tmp102` |
| **Adapter** | Other drivers, to act as a new one | `hal::bit_bang_i2c` |

Peripheral drivers only work on their own microcontroller. Device drivers and
adapters only use interfaces, so they work on all of them.

An adapter helps when you have the wrong hardware for the job. If your
microcontroller has no I2C left, `hal::bit_bang_i2c` makes one from two pins:

```cpp
hal::bit_bang_i2c i2c(scl_pin, sda_pin, clock);
hal::sensor::tmp102 sensor(i2c);
```

The `tmp102` driver can't tell the difference.

## 🧩 Chips with several jobs

Some chips do more than one thing. An MPU-6050 measures both acceleration and
rotation, so one interface can't describe it.

Create the driver for the chip first, then create an object for each interface
you need from it:

```cpp
hal::sensor::mpu6050 imu(i2c);
hal::sensor::mpu6050::accelerometer accelerometer(imu);
hal::sensor::mpu6050::gyroscope gyroscope(imu);
```

`accelerometer` is a `hal::accelerometer` and `gyroscope` is a `hal::gyroscope`.
Both use the same chip through `imu`. Many peripherals work this way too, such
as an ADC and its channels.

## 🔗 Keeping drivers alive

`sensor` doesn't copy `i2c`. It remembers where it is, so `i2c` has to exist for
as long as `sensor` does. In a driver's constructor, `hal::ref` marks what the
driver keeps:

```cpp
explicit tmp102(hal::ref<hal::i2c> p_i2c [[clang::lifetimebound]],
                hal::byte p_address = address_ground);
```

The simplest way to get this right is to make drivers `static`, so they exist
until the program ends. That's what the files in `platforms/` do:

```cpp
hal::static_ref<hal::temperature_sensor> sensor()
{
  static hal::sensor::tmp102 tmp102(i2c());
  return tmp102;
}
```

`hal::static_ref` only accepts a `static` object. If you forget `static`, the
code doesn't compile.

The compiler also stops you from giving a driver something temporary, or
returning a `hal::ref` to a local variable. It can't catch every mistake, so
when you aren't sure, use `static`.

libhal's drivers don't use the heap. A driver that needs memory, such as a
buffer for received data, takes it from you when you create it.

## 📏 Units

Values from drivers carry their unit. A temperature is a `hal::nanokelvin` and a
voltage is a `hal::microvolts`, so mixing them up doesn't compile:

```cpp
if (temperature_sensor.read() > volt_sensor.read()) {  // ❌ Doesn't compile
```

Readings are whole numbers in small units, because many microcontrollers are
slow with fractions. Convert them when you want to show them to someone:

```cpp
auto const celsius = hal::to_celsius(sensor.read())
                       .quantity_from(mp_units::si::ice_point)
                       .numerical_value_in(mp_units::si::degree_Celsius);
std::printf("It's %" PRId64 " C\n", celsius);
```

You give drivers units too, such as a clock rate:

```cpp
using namespace mp_units::si::unit_symbols;

hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1, clock, { .clock_rate = 400 * kHz });
```

The units come from the [mp-units](https://mpusz.github.io/mp-units/) library.

## ⏳ Waiting

A driver function returns when its work is done. `sensor.read()` starts a
measurement, waits for the TMP102 to finish it, and returns the temperature.

To wait in your own code, use `hal::sleep_for()`:

```cpp
hal::sleep_for(1s);
```

What happens during the wait is up to the platform. In the application from
Getting Started, the processor sleeps to save power. With an operating system
such as FreeRTOS, other tasks can run. Your code is the same either way.

When you need to react right away instead of checking in a loop, use an
interrupt interface, such as `hal::edge_triggered_interrupt` for a pin or
`hal::timed_interrupt` for a timer.

## 🚨 Errors

A driver that can't do its job throws an exception. If the TMP102 is unplugged,
for example, `sensor.read()` throws `hal::no_such_device`.

Catch an exception where you can do something about it:

```cpp
hal::nanokelvin read_or_keep(hal::temperature_sensor& p_sensor,
                             hal::nanokelvin p_last)
{
  try {
    return p_sensor.read();
  } catch (hal::timed_out const&) {
    return p_last;
  }
}
```

Every libhal exception is a `hal::exception`. If nothing catches it, the program
stops in `terminate_handler()`. See [Error Handling](error_handling.md).

## 📚 Libraries

libhal is split into libraries, so you only add what you use:

| Kind | What it has | Example |
| --- | --- | --- |
| **Core** | The interfaces | `libhal` |
| **Utility** | Adapters and helpers | `libhal-util` |
| **Platform** | Peripheral drivers for a family of chips | `libhal-arm-mcu` |
| **Device** | Drivers for chips you connect | `libhal-sensor` |
| **Board** | Ready-made drivers for a whole board | `libhal-micromod` |

libhal 5 supports the STM32F1 family today. More are being moved over from
libhal 4.

To use a library, add it in three places. This adds `libhal-sensor`:

=== "conanfile.py"

    Add this to `requirements()`:

    ```python
    self.requires("libhal-sensor/[>=2.0.0-alpha.1 <3, include_prerelease]")
    ```

=== "CMakeLists.txt"

    Add this next to the other `find_package()` lines:

    ```cmake
    find_package(libhal-sensor REQUIRED)
    ```

    Then add `libhal::sensor` to the list in `target_link_libraries()`.

=== "Your code"

    Add this next to the other imports:

    ```cpp
    import hal.sensor;
    ```

The [home page](../index.md#library-versions) lists which versions work
together, and the [API docs](https://libhal.github.io/api/) list every driver.
