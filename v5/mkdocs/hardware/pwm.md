# PWM: Pulse Width Modulation

PWM turns a pin on and off very quickly, which can simulate an average between
the two levels. The longer the pin is on each time, the higher the average. It's
used to dim LEDs, control the speed of motors, and move servos.

## ⚙️ **Duty Cycle:** How PWM works

A digital pin only has two levels: low (0 V) and high, such as 3.3 V. PWM
alternates between them repeatedly:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/pwm-duty-cycle.svg"
</figure>

The signal has two properties:

- The **frequency** is the number of repetitions per second. The duration of one
  repetition is called the **period**. At 1 kHz (1,000 repetitions per second),
  the period is 1 ms.
- The **duty cycle** is the percentage of each period during which the pin is
  high.

At a duty cycle of 25%, a 3.3 V pin is high for a quarter of the time, so its
average voltage is about 0.8 V. Motors and the human eye can't follow these fast
changes, and only respond to the average.

The pin itself never outputs 0.8 V. If a device requires a constant voltage, use
a DAC, which is represented by the [`hal::dac16`][dac16] interface.

!!! example "Try it: the PWM Simulator"

    See how the duty cycle changes the average voltage, an LED and a motor. The
    simulator runs in your browser, so you don't need any hardware.

    [🎛️ Open the simulator](../visualizations/pwm.html){ .md-button .md-button--primary target=_blank }

    Try these:

    1. Press **Play**, then press **25%**, **50%** and **75%**. Watch the LED
       and the motor.
    2. Move the **Frequency** slider. The period changes, but the average
       voltage stays the same.

### Learn more about PWM

**🎥 Watch:** this 13 minute video by Rohde & Schwarz explains how PWM works and
what it's used for.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/nXFoVSN3u-E" title="Understanding Pulse Width Modulation, a video by Rohde &amp; Schwarz" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial has more examples.

[Open SparkFun's PWM tutorial](https://learn.sparkfun.com/tutorials/pulse-width-modulation/all){ .md-button .md-button--primary target=_blank }

## 🧱 **Channels:** Creating a PWM

In libhal, the [`hal::pwm16`][pwm16] interface represents a group of outputs
that share one frequency. Each output is a
[`hal::pwm16_channel`][pwm16_channel], which has its own duty cycle.

For example, here is how to control two LEDs with timer 3 of an STM32F103, on
pins PB4 and PB5:

```cpp
using hal::stm32f1::timer3;

hal::stm32f1::pwm<timer3::pb4, timer3::pb5> pwm({ .frequency = 10 * kHz });

hal::pwm16_channel red = pwm.channel<timer3::pb4>();
hal::pwm16_channel green = pwm.channel<timer3::pb5>();
```

On another platform, replace `hal::stm32f1::pwm` with that platform's PWM
driver.

On many chips, only some of the pins support PWM, because each one is connected
to a certain timer. [Finding Your Pins](pins.md) explains how to look up the
supported pins. The STM32F1's driver verifies the pins
when your program is compiled, so a pin that the timer doesn't support results
in a compile error.

The outputs can belong to your microcontroller, or to a separate chip that
provides additional PWM outputs. For example:

| Driver | Outputs | Frequency |
| --- | --- | --- |
| `hal::stm32f1::pwm` | Up to 4 for each timer | Up to half of the timer's clock |
| [`hal::expander::pca9685`][pca9685] | 16, over I2C | 24 Hz to 1,526 Hz |

<!-- TODO(libhal/libhal-expander#69): Remove this warning once the driver has
     been tested on hardware. -->

!!! warning "Not tested on hardware yet"

    The `pca9685` driver passes its unit tests, but nobody has run it on a real
    chip.
    [libhal-expander#69](https://github.com/libhal/libhal-expander/issues/69)
    tracks this.

## 💡 **Percentages:** Setting the duty cycle

A duty cycle is represented by a [`hal::upercent16`][upercent16], which is a
percentage from 0% to 100%. It can be created in several ways:

```cpp
red.duty_cycle(knob.read());            // An ADC's reading
red.duty_cycle(0.25f);                  // A constant, 0.0 to 1.0
red.duty_cycle(hal::scale{ 25, 100 });  // 25 out of 100
```

- **A `hal::upercent16`** can be used directly, such as the reading of a
  [`hal::adc16`](adc.md).
- **A decimal number**, such as `0.25f`, is the easiest to read. It should only
  be used as a constant, which is a number that's written directly in your code.
  The compiler converts it, so there is no cost at run time.
- **[`hal::scale`][scale]** uses integer math, which is fast. Its second
  parameter is the value that represents 100%. Use it for values that change at
  run time.

!!! warning "Avoid floating-point calculations at run time"

    Decimal numbers (`float` and `double`) are called **floating-point**
    numbers. Many microcontrollers have no hardware for floating-point
    calculations, so the compiler adds functions that perform them in software.
    These functions are slow, and increase the size of your program. Prefer to
    use integers and `hal::scale` instead.

Values above the range are limited to 100%, and values below it are limited to
0%.

This code gradually increases the brightness of an LED:

```cpp
for (hal::u16 percent = 0; percent <= 100; percent++) {
  red.duty_cycle(hal::scale{ percent, 100 });
  hal::sleep_for(20ms);
}
```

After `duty_cycle()` returns, the pin's signal keeps that duty cycle until you
set another one. Your program can perform other work in the meantime.

### **Synchronized Outputs:** Changing several together

If several outputs are set one after another, they can change in different
periods. This is a problem for some applications, such as motors that are
controlled with three wires. `duty_cycles()` changes all of the outputs at the
same time:

```cpp
pwm.channels().duty_cycles(
  std::to_array<hal::upercent16>({ 0.1f, 0.5f, 0.9f }));
```

## 🎚️ **Frequency:** Choosing the right one

The ideal frequency depends on the device:

| Device | Frequency | Why |
| --- | --- | --- |
| LED | About 10 kHz | At lower frequencies, even at 1 kHz, flickering can be visible when the LED or your eyes move |
| Motor | About 20 kHz | Lower frequencies cause an audible whine |
| RC servo | 50 Hz | The standard frequency for servos. See [RC Servo](#rc-servo-moving-to-an-angle). |

```cpp
pwm.frequency(20 * kHz);
```

The hardware can't generate every frequency exactly, so the driver uses the
closest one that's possible. `frequency()` without a parameter returns the
actual frequency.

### **Resolution:** Why a higher frequency has fewer steps

A PWM output only supports a limited number of different duty cycles, which is
called its **resolution**. It's determined by how many times the timer counts
during one period. A higher frequency has a shorter period, and therefore fewer
counts. For example, the timer of an STM32F103 counts 72 million times per
second. At 20 kHz, there are 3,600 counts per period, which allows 3,600
different duty cycles. At 1 kHz, there are more than 65,000.

### **Shared Frequency:** Why all channels have the same one

All channels of a `hal::pwm16` use the same timer, so they have the same
frequency. If your application requires two frequencies, such as for an LED and
a servo, use two timers.

## 🦾 **RC Servo:** Moving to an angle

An RC servo is a motor that moves to a certain angle and holds it. The angle is
determined by the length of each pulse. A pulse of 1 ms moves the servo to one
end of its range, and a pulse of 2 ms moves it to the other end:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/pwm-servo.svg"
</figure>

The `hal::actuator::rc_servo` driver, from `libhal-actuator`, calculates the
length of the pulse for each angle:

```cpp
hal::stm32f1::pwm<hal::stm32f1::timer3::pb4> pwm({ .frequency = 50 * Hz });
hal::actuator::rc_servo servo(pwm.channels()[0],
                              { .max_position = 180 * deg });

servo.position(90 * deg);  // The middle
```

The range and the pulse widths vary between servos. Some servos only turn 90°,
which is the driver's default for `max_position`, and others require shorter or
longer pulses. Look up these values in your servo's datasheet, and pass them as
[settings][rc_servo].

[Actuators](actuators.md#servos-moving-to-a-position) shows how to move a servo
slowly, and compares it to the other kinds of servos.

## 🛠️ **Using a Channel:** Writing a class that needs one

The human eye is more sensitive to changes at a low brightness, so an LED with a
duty cycle of 50% looks almost as bright as one at 100%. This class compensates
for this by squaring the brightness. For example, a brightness of 50% results in
a duty cycle of 25%, which looks about half as bright:

```cpp
class lamp final
{
public:
  explicit lamp(hal::ref<hal::pwm16_channel> p_led [[clang::lifetimebound]])
    : m_led(p_led)
  {
    brightness(0);
  }

  /// Sets the perceived brightness, from 0 to 100
  void brightness(hal::u16 p_percent)
  {
    hal::u16 const squared = p_percent * p_percent;
    m_led->duty_cycle(hal::scale{ squared, 100 * 100 });
  }

private:
  hal::ref<hal::pwm16_channel> m_led;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the channel without owning it, so the channel must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

The class works with any channel:

```cpp
lamp desk_lamp(red);
desk_lamp.brightness(50);
```

If a device requires a certain frequency, state this in the documentation of the
class, because the other channels share the same frequency.

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "Motor doesn't turn when connected directly to an MCU pin"

    **Disconnect the pin from the terminals of the motor.** Never connect a
    motor directly to a pin. Use a [motor
    driver](actuators.md#motor-drivers-why-an-mcu-pin-isnt-enough) instead.

    A pin can only supply a very small current, which is enough for an LED, but
    not for a motor. The current of the motor flows through the small
    transistors inside the chip, which overheat and can be destroyed. A motor
    driver has [larger
    transistors](../foundations/electrical_basics.md#switching-a-large-load-controlling-a-pump-with-a-pin),
    which supply this current, and is controlled by the PWM pin.

??? failure "The motor hums, but doesn't turn"

    At a low duty cycle, the torque of the motor is too small to overcome
    **static friction**, which holds the motor and its load in place while
    they're at rest. Increase the duty cycle until the motor starts to move. For
    most motors, 10% isn't enough.

    Once the motor is moving, there is less friction, so a lower duty cycle can
    be enough to keep it moving.

??? failure "The LED looks almost as bright at 50% as at 100%"

    The human eye is more sensitive to changes at a low brightness. The
    [`lamp` class](#using-a-channel-writing-a-class-that-needs-one) compensates
    for this.

??? failure "The constructor throws hal::device_or_resource_busy"

    Another driver is already using the timer or one of the pins. A timer can
    usually only be used by one driver at a time. For example, a timer that's
    used by `hal::stm32f1::pwm` can't also be used by `hal::stm32f1::timer` or
    an encoder.

[dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5dac16E
[pca9685]: https://github.com/libhal/libhal-expander/blob/main/v2/modules/pca9685.cppm
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[pwm16_channel]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal13pwm16_channelE
[rc_servo]: https://github.com/libhal/libhal-actuator/blob/main/v2/modules/rc_servo.cppm
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[scale]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4I0EN3hal5scaleE
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
