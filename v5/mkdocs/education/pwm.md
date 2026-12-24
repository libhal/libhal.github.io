# PWM: Pulse Width Modulation

PWM turns a pin on and off very quickly, which can simulate an average between
the two. The longer the pin is on each time, the higher the average. You can use
it to dim an LED, change the speed of a motor, or move a servo.

## ⚙️ **Duty Cycle:** How PWM works

A digital pin only has two states: low (0 V) and high, such as 3.3 V. PWM
switches between them over and over:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/pwm-duty-cycle.svg"
</figure>

Two numbers describe the signal:

- The **frequency** is how often it repeats each second. The time for one
  repetition is called the **period**. At 1 kHz (1,000 times each second), the
  period is 1 ms.
- The **duty cycle** is how much of each period the pin is high, as a
  percentage.

At a duty cycle of 25%, a 3.3 V pin is high for a quarter of the time, so its
average voltage is about 0.8 V. A motor or your eyes can't follow the fast
changes, and only notice the average.

The pin itself never outputs 0.8 V. If a chip needs a steady voltage, use a DAC,
such as a [`hal::dac16`][dac16].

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

In libhal, a [`hal::pwm16`][pwm16] is a group of outputs that share one
frequency. Each output is a [`hal::pwm16_channel`][pwm16_channel] with its own
duty cycle.

For example, this uses timer 3 of an STM32F103 to control two LEDs, on pins PB4
and PB5. On another chip, only the driver changes:

```cpp
using hal::stm32f1::timer3;

hal::stm32f1::pwm<timer3::pb4, timer3::pb5> pwm({ .frequency = 1 * kHz });

hal::pwm16_channel red = pwm.channel<timer3::pb4>();
hal::pwm16_channel green = pwm.channel<timer3::pb5>();
```

On many chips, only some pins can do PWM, because each one is connected to a
certain timer. Your chip's datasheet lists them. The STM32F1's driver checks
this for you: if you list a pin that the timer can't use, your program doesn't
compile.

The outputs can be pins of your microcontroller, or of a chip that adds more of
them. For example:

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

A duty cycle is a [`hal::upercent16`][upercent16], a percentage from 0% to 100%.
You can make one in different ways, depending on the numbers that you have:

```cpp
red.duty_cycle(hal::upercent16(knob.read()));  // An ADC's reading
red.duty_cycle(0.25f);                         // A constant, 0.0 to 1.0
red.duty_cycle(hal::scale{ 25, 100 });         // 25 out of 100
```

- **[`hal::upercent16`][upercent16]** takes a number from 0 to 65,535, where
  65,535 is 100%. A `hal::adc16` returns numbers in the same range.
- **A decimal number**, such as `0.25f`, is the easiest to read. Only use it as
  a constant, which is a number that you write in your code. The compiler
  converts it, so it costs nothing when your program runs.
- **[`hal::scale`][scale]** works with whole numbers, so it's fast. It says
  which value means 100%. Use it for numbers that change while your program
  runs.

!!! warning "Don't calculate with decimal numbers while your program runs"

    Decimal numbers (`float` and `double`) are called **floating-point**
    numbers. Many microcontrollers have no hardware to calculate with them, so
    the compiler adds functions that do it in software. Those are slow, and make
    your program larger. Use whole numbers and `hal::scale` instead.

A value that's too large becomes 100%, and one that's too small becomes 0%.

This makes an LED slowly brighter:

```cpp
for (hal::u16 percent = 0; percent <= 100; percent++) {
  red.duty_cycle(hal::scale{ percent, 100 });
  hal::sleep_for(20ms);
}
```

After `duty_cycle()` returns, the pin's signal keeps that duty cycle until you
set another one. Your program can do something else in the meantime.

### **Synchronized Outputs:** Changing several together

If you set three outputs one after another, they can change in different
periods. That matters for some things, such as the three wires of some motors.
`duty_cycles()` changes them all at once:

```cpp
pwm.channels().duty_cycles(std::array<hal::upercent16, 3>{ 0.1f, 0.5f, 0.9f });
```

## 🎚️ **Frequency:** Choosing the right one

The best frequency depends on what you connect:

| Device | Frequency | Why |
| --- | --- | --- |
| LED | 1 kHz or more | Below about 100 Hz, you can see it flicker |
| Motor | About 20 kHz | People can't hear it. Lower frequencies make the motor whine. |
| RC servo | 50 Hz | It's what servos expect. See [RC Servo](#rc-servo-moving-to-an-angle). |

```cpp
pwm.frequency(20 * kHz);
```

The hardware can't make every frequency exactly, so it uses the closest one that
it can. `frequency()` without a value tells you what you got.

### **Resolution:** Why a higher frequency has fewer steps

A PWM can't make every duty cycle, only a certain number of steps. This is its
**resolution**. It depends on how often the timer counts in one period, and at a
higher frequency, each period is shorter. For example, the timer of an STM32F103
counts 72 million times each second. At 20 kHz, that's 3,600 counts for each
period, so there are 3,600 different duty cycles. At 1 kHz, there are more than
65,000.

### **Shared Frequency:** Why all channels have the same one

All channels of a `hal::pwm16` use the same timer, so they have the same
frequency. If you need two frequencies, such as for an LED and a servo, use two
timers.

## 🦾 **RC Servo:** Moving to an angle

An RC servo is a motor that turns to an angle and stays there. It measures how
long each pulse is: 1 ms means one end of its range, and 2 ms means the other.
Anything in between is an angle in between:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/pwm-servo.svg"
</figure>

You don't have to calculate the length of the pulse. `hal::actuator::rc_servo`,
from `libhal-actuator`, does it for you:

```cpp
hal::stm32f1::pwm<hal::stm32f1::timer3::pb4> pwm({ .frequency = 50 * Hz });
hal::actuator::rc_servo servo(pwm.channels()[0],
                              { .max_position = 180 * deg });

servo.position(90 * deg);  // The middle
```

Servos aren't all the same. Some only turn 90°, which is what the driver expects
if you don't set `max_position`. Others need shorter or longer pulses. Look up
the range and the pulse widths in your servo's datasheet, and pass them as
[settings][rc_servo].

## 🛠️ **Using a Channel:** Writing a class that needs one

Your eyes notice small changes much better when it's dark. So an LED at 50%
looks almost as bright as at 100%. This class hides that, by multiplying the
brightness by itself. 50% becomes 25%, which looks about half as bright:

```cpp
class lamp final
{
public:
  explicit lamp(hal::ref<hal::pwm16_channel> p_led [[clang::lifetimebound]])
    : m_led(p_led)
  {
    brightness(0);
  }

  /// From 0 to 100. Looks evenly spaced to your eyes.
  void brightness(hal::u16 p_percent)
  {
    hal::u16 const squared = p_percent * p_percent;
    m_led->duty_cycle(hal::scale{ squared, 100 * 100 });
  }

private:
  hal::ref<hal::pwm16_channel> m_led;
};
```

[`hal::ref`][ref] is a reference that a class can store. The class doesn't own
the channel, it only uses it. `[[clang::lifetimebound]]` lets the compiler warn
you if the channel is destroyed before the class.

Pass any channel to it:

```cpp
lamp desk_lamp(red);
desk_lamp.brightness(50);
```

If your device needs a certain frequency, say so in the class's comments,
because the other channels share it.

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). If you want to support new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The motor doesn't turn, or the pin gets hot"

    A pin can only supply a very small current, enough for an LED. A motor needs
    much more. If you connect one directly, its current flows through the tiny
    transistors inside the chip, which overheat and can be destroyed.

    Use a motor driver, and connect the PWM pin to that. It has larger
    transistors, which carry the motor's current instead.

??? failure "The motor hums, but doesn't turn"

    A motor needs a certain amount of power before it starts to move. Try a
    higher duty cycle. For most motors, 10% isn't enough.

??? failure "The LED looks almost as bright at 50% as at 100%"

    That's how eyes work. They notice small changes much better when it's dark.
    The [`lamp` class](#using-a-channel-writing-a-class-that-needs-one) makes
    the steps look even.

??? failure "The constructor throws hal::device_or_resource_busy"

    Something else already uses that timer or one of the pins. A timer usually
    has only one job at a time. For example, one that `hal::stm32f1::pwm` uses
    can't also be a `hal::stm32f1::timer` or an encoder.

[dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5dac16E
[pca9685]: https://github.com/libhal/libhal-expander/blob/main/v2/modules/pca9685.cppm
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[pwm16_channel]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal13pwm16_channelE
[rc_servo]: https://github.com/libhal/libhal-actuator/blob/main/v2/modules/rc_servo.cppm
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[scale]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4I0EN3hal5scaleE
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
