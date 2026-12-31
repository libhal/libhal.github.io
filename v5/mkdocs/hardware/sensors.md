# Basics of Sensors

A sensor measures something in the real world, such as a temperature, a distance
or a rotation, and turns it into a signal that your program can read. Sensors
let a robot detect a wall, a phone rotate its screen, and an oven stay at the
right temperature.

## 📡 **Kinds of Sensors:** How a measurement reaches your program

Every sensor has a **sensing element**, which is a part whose electrical
properties change with the thing that it measures. For example, a **thermistor**
is a resistor whose resistance changes with its temperature. Sensors differ in
how much of the remaining work they do themselves:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/sensors-kinds.svg"
</figure>

- **On/off sensors** only have two states, such as a button, or a limit switch
  that detects the end of a rail. Read them with an [input pin](gpio.md).
- **Analog sensors** output a voltage that depends on the measurement. The
  microcontroller converts it to a number with its [ADC](adc.md), and your
  program calculates the measurement from that number.
- **Digital sensors** usually contain an ADC, and some have a small processor.
  They store the measurement as a number in a register, which the
  microcontroller reads over a bus such as [I2C](i2c.md) or [SPI](spi.md).

A digital sensor needs a **driver**, which is a class that knows its registers.
[libhal-sensor](https://github.com/libhal/libhal-sensor) has drivers for several
of them.

## 📏 **Sensor Interfaces:** Reading a measurement

This code reads the temperature from a TMP102, a digital sensor that's connected
over I2C:

```cpp
hal::sensor::tmp102 thermometer(i2c);

hal::nanokelvin const temperature = thermometer.read();
```

`read()` starts a measurement and returns when it's done. If the sensor doesn't
answer, it throws an [exception](../user_guide/error_handling.md), so your
program never continues with an invalid temperature.

libhal has an interface for each kind of measurement. The TMP102's driver
implements `hal::temperature_sensor`, so a function that takes a
`hal::temperature_sensor` works with every temperature sensor that has a driver:

```cpp
void check_temperature(hal::temperature_sensor& p_sensor)
{
  if (p_sensor.read() > hal::celsius(30)) {
    std::printf("Too hot!\n");
  }
}
```

These are the interfaces, and the unit of their readings:

| Interface | Measures | Unit |
| --- | --- | --- |
| [`hal::temperature_sensor`][temperature_sensor] | Temperature | Nanokelvin (nK) |
| [`hal::distance_sensor`][distance_sensor] | Distance to an object | Micrometers (µm) |
| [`hal::rotation_sensor`][rotation_sensor] | How far something has turned | Counts. See [Relative and Absolute](#relative-and-absolute-where-zero-is). |
| [`hal::angular_velocity_sensor`][angular_velocity_sensor] | How fast something turns | Microdegrees per second (µ°/s) |
| [`hal::accelerometer`][accelerometer] | Acceleration, including gravity, on three axes | Micro-g (µg). 1 g is the gravity on Earth. |
| [`hal::gyroscope`][gyroscope] | Speed of rotation around three axes | Microdegrees per second (µ°/s) |
| [`hal::magnetometer`][magnetometer] | Magnetic field on three axes | Nanoteslas (nT) |
| [`hal::pressure_sensor`][pressure_sensor] | Pressure of a gas or a liquid | Micropascals (µPa) |
| [`hal::current_sensor`][current_sensor] | Electric current | Microamperes (µA) |
| [`hal::volt_sensor`][volt_sensor] | Voltage | Microvolts (µV) |

### **Units:** Converting a reading

The units are very small, so a reading can be stored as a whole number without
losing precision. Most microcontrollers calculate much faster with whole numbers
than with floating-point numbers (numbers with a fraction).

To print a reading, convert it to a larger unit. `hal::to_celsius()` rounds to
whole degrees, and `<hal::i32>` makes the result a 32-bit number, which is large
enough for any temperature here:

```cpp
hal::i32 const celsius = hal::to_celsius<hal::i32>(thermometer.read())
                           .quantity_from_zero()
                           .numerical_value_in(deg_C);
std::printf("%" PRId32 " °C\n", celsius);
```

There is a function for each unit, such as `hal::to_millimeters()`,
`hal::to_milli_gravity()` and `hal::to_degrees_per_second()`. You only need them
for people, because your program can compare and calculate with the readings
directly. The compiler checks that the units match, as `check_temperature()`
above does.

## 🎯 **Accuracy:** How good a reading is

A reading is rarely exactly the real value. The datasheet of a sensor describes
the difference with several terms:

- **Range:** the smallest and the largest value that the sensor can measure.
- **Resolution:** the smallest change that it can detect, which is the size of
  one step of its ADC.
- **Accuracy:** how far a reading can be from the real value.
- **Noise:** how much the readings vary while the real value stays the same.

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/sensors-accuracy.svg"
</figure>

A high resolution doesn't mean that a sensor is accurate. For example, a TMP102
has a resolution of 0.0625 °C, but its readings can be up to 2 °C away from the
real temperature. It can detect that a room gets slightly warmer, but it can't
tell whether the room is at 20 °C or 21 °C.

The errors in the picture have different solutions:

- **An offset** shifts every reading by the same amount, so you can measure it
  and subtract it. This is one form of
  [calibration](#calibration-correcting-errors).
- **Noise** is random, so the average of several readings is closer to the real
  value. The [ADC page](adc.md#averaging-reducing-noise) shows how to calculate
  it.

### **Calibration:** Correcting errors

**Calibration** means measuring the errors of a sensor, so that your program can
correct them or allow for them. There are several forms, and a sensor may need
more than one:

- **Offset:** measure a value that you know, such as 0, and subtract the
  difference from every reading.
- **Scale:** measure two values that you know, such as an empty scale and a 1 kg
  weight. This also corrects readings that are too large or too small by a
  percentage.
- **Noise:** measure how much the readings vary while nothing changes. Your
  program can then ignore changes that are smaller than that.

For example, the offset of a gyroscope is easy to measure. A gyroscope measures
how fast something rotates. When it isn't moving, it should read 0, but most
gyroscopes read a small rotation instead. This class measures the offset while
the gyroscope is still, and subtracts it from every later reading:

```cpp
class turn_sensor final
{
public:
  explicit turn_sensor(
    hal::ref<hal::gyroscope> p_gyroscope [[clang::lifetimebound]])
    : m_gyroscope(p_gyroscope)
  {
  }

  /// Measures the offset. The gyroscope must not move for one second.
  void calibrate()
  {
    constexpr hal::i64 samples = 100;

    hal::microdegrees_per_second sum{};
    for (hal::i64 i = 0; i < samples; i++) {
      sum += m_gyroscope->read().z;
      hal::sleep_for(10ms);
    }
    m_offset = sum / samples;
  }

  [[nodiscard]] hal::microdegrees_per_second read()
  {
    return m_gyroscope->read().z - m_offset;
  }

private:
  hal::ref<hal::gyroscope> m_gyroscope;
  hal::microdegrees_per_second m_offset{};
};
```

The offset of some sensors can change, for example with their temperature. For
those, measure it each time that your program starts. If the offset stays the
same, you can measure it once and store it.

### **Full Scale:** Choosing a range

Some sensors have several ranges to choose from. The largest value of a range is
called its **full scale**. The number of steps usually stays the same, so a
larger range has larger steps.

For example, this sensor measures the speed of a motor and sends it as a 4-bit
number, which has 16 values from 0 to 15. The motor turns at 70 rpm (revolutions
per minute) in both pictures, but the range is different:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/sensors-full-scale.svg"
</figure>

With twice the range, each step is twice as large. The number 11 on the left
means that the speed is between 68.75 and 75 rpm. The number 5 on the right only
tells you that it's between 62.5 and 75 rpm.

Datasheets often call the size of a step the value of an **LSB**, the least
significant bit. That's the lowest bit of the number, so the number changes by 1
when only this bit changes.

Real sensors have many more steps. The accelerometer of an ICM-20948 sends
16-bit numbers, so it has 65,536 steps:

| Full scale | One step | Suitable for |
| --- | --- | --- |
| ±2 g | 61 µg | Measuring which way is down |
| ±4 g | 122 µg | A robot that drives |
| ±8 g | 244 µg | A person who runs |
| ±16 g | 488 µg | Collisions |

```cpp
hal::sensor::icm20948 imu(i2c);

imu.accelerometer_full_scale(hal::sensor::icm20948::max_acceleration::g8);
```

Choose the smallest range that contains every value you expect. If the
acceleration is higher than the full scale, the sensor returns the largest value
that it can. This is called **saturation**. A saturated reading only tells you
that the real value is at least that high.

## 🧭 **Relative and Absolute:** Where zero is

Rotation sensors differ in what they know when your program starts:

- **An absolute sensor** knows its position immediately. For example, the AS5600
  detects the direction of a magnet on the end of a shaft, so it returns the
  same angle before and after a restart.
- **A relative sensor** only measures how far it has moved since your program
  started. For example, a [quadrature
  encoder](timers_and_counters.md#encoders-counting-rotation) always starts at
  0. To find out its real position, a machine with a relative sensor first moves
  to a known one, such as a limit switch. This is called **homing**.

A `hal::rotation_sensor` returns its position in **counts**, which are the steps
of the sensor. `scale()` returns how many counts are in a turn, and
`hal::to_microdegrees()` converts them to an angle:

```cpp
hal::sensor::as5600 encoder(i2c);

hal::microdegrees const angle =
  hal::to_microdegrees(encoder.read(), encoder.scale());
```

An absolute sensor may only measure within one turn. The AS5600 returns 0 to
4,095, and starts again at 0 after a full turn.

## ⏱️ **Sample Rate:** How often to read

Each sensor needs some time for a measurement, which is stated in its datasheet:

- Some drivers start a measurement in `read()` and
  [wait](../user_guide/waiting.md) until it's done. For a TMP102, this takes
  about 15 ms.
- Some sensors measure continuously, and `read()` returns the latest
  measurement. The magnetometer of an ICM-20948 measures 100 times per second,
  so reading it more often returns the same measurement again.

Choose the rate by how fast the real value changes. The temperature of a room
changes slowly, so one reading per second is more than enough. A robot that
balances on two wheels falls over within a fraction of a second, so it needs
hundreds of readings per second.

## 🛠️ **Using a Sensor:** Writing a class that needs one

This class turns on a fan when a device gets too hot:

```cpp
class fan_controller final
{
public:
  fan_controller(
    hal::ref<hal::temperature_sensor> p_sensor [[clang::lifetimebound]],
    hal::ref<hal::output_pin> p_fan [[clang::lifetimebound]])
    : m_sensor(p_sensor)
    , m_fan(p_fan)
  {
  }

  /// Turns the fan on or off. Call this about once per second.
  void update()
  {
    constexpr hal::nanokelvin turn_on = hal::celsius(40);
    constexpr hal::nanokelvin turn_off = hal::celsius(35);

    try {
      hal::nanokelvin const temperature = m_sensor->read();
      if (temperature >= turn_on) {
        m_fan->level(true);
      } else if (temperature <= turn_off) {
        m_fan->level(false);
      }
    } catch (hal::exception const&) {
      // The temperature is unknown, so cool the device to be safe
      m_fan->level(true);
    }
  }

private:
  hal::ref<hal::temperature_sensor> m_sensor;
  hal::ref<hal::output_pin> m_fan;
};
```

It works with any temperature sensor, and any pin:

```cpp
hal::sensor::tmp102 thermometer(i2c);
fan_controller fan(thermometer, fan_pin);

while (true) {
  fan.update();
  hal::sleep_for(1s);
}
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the sensor without owning it, so the sensor must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

### **Hysteresis:** Why there are two temperatures

This code only has one limit. Whenever the temperature is close to 40 °C, the
noise of the sensor switches the fan on and off repeatedly:

```cpp
fan_pin.level(thermometer.read() >= hal::celsius(40));
```

With two limits, the temperature has to fall by 5 °C before the fan turns off.
Between the limits, neither condition is true, so the fan stays as it is:

```cpp
hal::nanokelvin const temperature = thermometer.read();

if (temperature >= hal::celsius(40)) {
  fan_pin.level(true);
} else if (temperature <= hal::celsius(35)) {
  fan_pin.level(false);
}
```

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/sensors-hysteresis.svg"
</figure>

This is called **hysteresis**. Use it whenever a reading turns something on or
off.

To contribute a driver for a sensor to libhal, see [Writing a
Driver](../contributor_guide/writing_a_driver.md).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The driver throws hal::no_such_device"

    No device answered at that address. Check the wires, and whether the address
    in your code matches the address pins of the sensor. [`hal::probe()`][probe]
    checks whether a device responds at an address.

??? failure "The temperature is always a few degrees too high"

    The sensor measures its own temperature, and nearby parts can heat it, such
    as the microcontroller or a voltage regulator. Move the sensor away from
    them. Some sensors also heat themselves while they measure, so try reading
    them less often.

??? failure "The accelerometer reads 1 g, but nothing is moving"

    This is correct. An accelerometer can't distinguish gravity from other
    accelerations, so it reads 1 g in the direction that points up. You can use
    this to calculate how far a device is tilted.

??? failure "The angle from the gyroscope slowly drifts away"

    A gyroscope measures the speed of a rotation, so your program has to add up
    the readings to get an angle. A small error in each reading adds up too.
    [Calibrate](#calibration-correcting-errors) the offset to slow this down.
    To stop it, combine the gyroscope with a sensor that measures the angle
    directly, such as an accelerometer. This is called **sensor fusion**.

??? failure "The compass direction is wrong"

    Motors, magnets, batteries and wires with a large current have a magnetic
    field that's often stronger than the one of the Earth. Move the magnetometer
    away from them.

??? failure "The readings jump when a motor turns on"

    A motor draws a large current when it starts, which can lower the supply
    voltage for a short time. Power the motor and the sensor from separate
    supplies, and connect their grounds. Keep the wires of the sensor away from
    the wires of the motor.

[accelerometer]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal13accelerometerE
[angular_velocity_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal23angular_velocity_sensorE
[current_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal14current_sensorE
[distance_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15distance_sensorE
[gyroscope]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal9gyroscopeE
[magnetometer]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal12magnetometerE
[pressure_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15pressure_sensorE
[probe]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal5probeERN3hal3i2cEN3hal4byteE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[rotation_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15rotation_sensorE
[temperature_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal18temperature_sensorE
[volt_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal11volt_sensorE
