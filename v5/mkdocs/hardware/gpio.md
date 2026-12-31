# GPIO: General Purpose Input/Output

A GPIO pin is a pin of a chip that your program can control directly. An
**output** turns something on or off, such as an LED. An **input** reads whether
something is on or off, such as a button.

If terms such as voltage, current and ground are new to you, start with
[Electrical Basics](../foundations/electrical_basics.md).

## ↕️ **Logic Levels:** High and low

A pin has two **logic levels**:

- **Low** is close to 0 V, the same as ground.
- **High** is close to the chip's supply voltage. On many chips, such as
  the STM32F103, that's 3.3 V.

In code, high is `true` and low is `false`.

!!! warning "Check the voltage before you connect something"

    Many chips use 3.3 V, and connecting a voltage of 5 V to one of their pins
    can destroy them. Inside the chip, a pin is often connected to the supply
    voltage by a small diode. If the voltage of the pin is higher than the
    supply voltage, current flows through this diode, and a large current
    destroys it. An even higher voltage breaks down the insulation inside the
    chip's transistors.

    The voltages that a pin supports are listed in the chip's datasheet.

## 💡 **Output Pins:** Turning something on

An output is represented by the [`hal::output_pin`][output_pin] interface. For
example, here is how to blink an LED on pin PC13 of an STM32F103:

```cpp
hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });

while (true) {
  led.level(true);
  hal::sleep_for(500ms);
  led.level(false);
  hal::sleep_for(500ms);
}
```

On another platform, replace `hal::stm32f1::output_pin` with that platform's
output pin driver.

The following circuit shows how the pin controls the LED. An output has [two
transistors](../foundations/electrical_basics.md#output-pins-two-transistors-inside-the-chip)
inside the chip, which act as switches, and only one of them is on at a time.
Red represents a high voltage, and blue represents a low voltage:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-output.svg"
</figure>

- **`level(true)`** connects the pin to 3.3 V. Current flows through the
  resistor and the LED to ground, so the LED turns on.
- **`level(false)`** connects the pin to ground. Both ends of the circuit are
  then at 0 V, so no current flows, and the LED is off.

`led.level()` without a parameter returns the current level of the pin, so
`led.level(not led.level())` toggles the pin.

On many boards, the LED is connected between the pin and the supply voltage
instead:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-active-low.svg"
</figure>

In this circuit, the LED is on when the pin is **low**, because current flows
from the supply through the LED and into the pin. When the pin is high, both
ends of the circuit are at 3.3 V, so no current flows. This is called **active
low**. If an LED turns on when your program sets the pin to `false` (low), it's
connected this way.

### **Current Limits:** What a microcontroller's pin can't do

A `hal::output_pin` can represent anything that can be turned on and off, such
as a pin of your microcontroller, a pin of a chip that provides additional pins,
or an industrial relay board that switches large machines. The limits of each
one are listed in its datasheet.

The pins of a microcontroller can only supply a small current, and the maximum
depends on the chip. For example, the absolute maximum for a pin of an STM32F103
is 25 mA. The current flows through a small transistor inside the chip and heats
it up, so a larger current overheats the transistor and destroys it. The current
should stay well below the maximum.

- **An LED** requires a resistor in series. An LED barely limits the current
  that flows through it, so without a resistor, the current exceeds the maximum
  of the LED and the pin. A 330 Ω resistor is suitable for most LEDs, and [LED
  Resistor](../foundations/electrical_basics.md#led-resistor-calculating-the-current-of-an-led)
  shows how to calculate the current. The LEDs that are built into a board
  already have one.
- **A motor, relay or pump** requires much more current than a pin can supply.
  Use a [driver board](actuators.md#motor-drivers-why-an-mcu-pin-isnt-enough),
  which is controlled by the pin, and has larger transistors that supply the
  current. When a motor or a relay turns off, its coil also generates a short
  spike of high voltage, which driver boards are designed to handle. [Switching
  a Large
  Load](../foundations/electrical_basics.md#switching-a-large-load-controlling-a-pump-with-a-pin)
  explains the circuit.

[Open SparkFun's LED tutorial](https://learn.sparkfun.com/tutorials/light-emitting-diodes-leds/all){ .md-button .md-button--primary target=_blank }

## 🔘 **Input Pins:** Reading a button

An input is represented by the [`hal::input_pin`][input_pin] interface, and is
commonly used to read a button. The following is a typical button circuit with a
pull-up resistor. The resistor fades from red to blue when there is a voltage
drop across it:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-button.svg"
</figure>

- **When the button isn't pressed,** the pin is only connected to the **pull-up
  resistor**, which pulls it up to 3.3 V, so the pin is high.
- **When the button is pressed,** it connects the pin directly to ground. The
  button has a much lower resistance than the pull-up resistor, so the pin goes
  low.

Without a pull resistor, the pin isn't connected to anything while the button
isn't pressed. This is called a **floating** pin. In the following circuit, the
button connects the pin to 3.3 V:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-floating.svg"
</figure>

- **When the button isn't pressed,** the voltage of the pin is undefined. An
  input uses almost no current, so electrical noise from a nearby wire or your
  hand is enough to change its voltage. The pin can be high or low, and can
  change at any time, which the picture shows as static.
- **When the button is pressed,** it connects the pin to 3.3 V, so the pin is
  high.

### **Pull-up and Pull-down:** Using the chip's own resistors

Most microcontrollers have built-in pull-up resistors, so your circuit doesn't
need an external one. Many also have built-in **pull-down** resistors, which
pull the pin low, and are used with buttons that connect the pin to the supply
voltage:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-resistors.svg"
</figure>

When the button is pressed, the pin changes to the opposite level. With a
pull-up resistor, it goes low. With a pull-down resistor, it goes high:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-resistors-pressed.svg"
</figure>

!!! info "What's the triangle?"

    <figure style="width: 100%; max-width: 160px; margin: 0.5em auto">
    --8<-- "assets/schmitt-trigger.svg"
    </figure>

    The triangle is a **Schmitt trigger**, which converts the voltage of the pin
    into a definite high or low level that your program can read. In these
    pictures, the resulting signal is called PB4, which is the name of the pin.

The resistor is selected in the settings of the input pin. For example, here is
how to enable the pull-up resistor of PB4:

```cpp
hal::stm32f1::input_pin button({ .port = 'B', .pin = 4 },
                               { .resistor = hal::pin_resistor::pull_up });

while (true) {
  // The pin is low when the button is pressed
  led.level(not button.level());
}
```

There are three settings:

| Setting | When nothing is connected | Good for |
| --- | --- | --- |
| `pull_up` | The pin is high | A button that connects to ground |
| `pull_down` | The pin is low | A button that connects to the supply voltage |
| `none` | The pin floats | A wire that something else always pulls high or low, such as a sensor's output |

With `none`, the level of PB4 is undefined while the button isn't pressed, so
your program can read either high or low:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-none.svg"
</figure>

For this reason, `none` isn't suitable for a button, unless the circuit has an
external pull resistor.

Not every pin supports all of these settings. If a setting isn't supported, the
constructor throws `hal::operation_not_supported`.

[Open SparkFun's pull-up resistor tutorial](https://learn.sparkfun.com/tutorials/pull-up-resistors/all){ .md-button .md-button--primary target=_blank }

### **Debouncing:** Counting presses

The metal contacts inside a button bounce when they touch, so the pin alternates
between high and low for a few milliseconds. A program that counts each change
would detect several presses instead of one.

Preventing this is called **debouncing**. One way to do it is to read the button
at an interval that's longer than the bouncing:

```cpp
int presses = 0;
bool was_pressed = false;

while (true) {
  bool const pressed = not button.level();
  if (pressed and not was_pressed) {
    presses++;
  }
  was_pressed = pressed;
  hal::sleep_for(20ms);  // Longer than the bouncing
}
```

## 🔔 **Interrupts:** Responding as soon as a pin changes

The code above reads the button 50 times per second, which is sufficient for
some applications. If your program also performs other work, it reads the button
less often and can miss a press. Other signals are too short to be detected at
this rate.

A [`hal::edge_triggered_interrupt`][edge_triggered_interrupt] runs a callback
when the level of a pin changes, even if your program is busy or sleeping. The
trigger determines which change runs the callback:

| Trigger | When | Example |
| --- | --- | --- |
| `falling` | From high to low | Pressing the button in the pull-up circuit |
| `rising` | From low to high | Releasing the button |
| `both` | Any change | Counting every step of a wheel sensor |

```cpp
hal::stm32f1::edge_triggered_interrupt button(
  { .port = 'B', .pin = 4 },
  hal::pin_resistor::pull_up,
  { .trigger = hal::edge_trigger::falling });
```

[Interrupts](../user_guide/interfaces.md#interrupts) shows how to count pulses
with it. [How Waiting Works](../user_guide/waiting.md#wait-for-an-event) shows
how to sleep until the button is pressed.

??? question "Can several pins have an interrupt at the same time?"

    Yes, on most chips. If several pins share one interrupt, the driver reads a
    register to determine which pin changed, and runs the callback of that pin.

    Some chips have limitations, which are described in their reference manual.
    For example, an STM32F103 can only monitor one port for each pin number, so
    PA0 and PB0 can't both have an interrupt, but PA0 and PB1 can.

## 🤝 **Open Drain:** Sharing a wire

Several devices can share the same wire, such as an alarm signal that any of
them can activate. A normal output, like the one for the LED above, is called
**push-pull**. One of its transistors connects the wire to the supply voltage,
and the other connects it to ground.

If one device pulls the wire high while another pulls it low, this creates a
[**short
circuit**](../foundations/electrical_basics.md#short-circuit-a-path-without-resistance):

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-short-circuit.svg"
</figure>

The wire connects the supply voltage of device A to the ground of device B with
almost no resistance in between, so nothing limits the current. The resulting
large current flows through a transistor in each device, which overheats and can
be destroyed.

An **open drain** output prevents this. It only has the transistor to ground, so
it can either pull the wire low or release it. When every device releases the
wire, a pull-up resistor pulls it high:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-open-drain-high.svg"
</figure>

When at least one device pulls the wire low, the wire is low:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-open-drain-low.svg"
</figure>

The current from the supply voltage to ground has to flow through the resistor,
which limits it to a small value, regardless of how many devices pull the wire
low at the same time.

Open drain is enabled in the settings of the output pin:

```cpp
hal::stm32f1::output_pin alarm({ .port = 'B', .pin = 5 },
                               { .resistor = hal::pin_resistor::pull_up,
                                 .open_drain = true });

alarm.level(false);  // Activate the alarm
alarm.level(true);   // Release the wire
```

[I2C](i2c.md) uses open drain outputs, which allow many devices to share two
wires.

## 🛠️ **Using Pins:** Writing a class that needs them

A class can control several pins that are used together. This class controls a
small traffic light with a red, a yellow and a green LED, and turns on one of
them at a time:

```cpp
class traffic_light final
{
public:
  explicit traffic_light(
    hal::ref<hal::output_pin> p_red [[clang::lifetimebound]],
    hal::ref<hal::output_pin> p_yellow [[clang::lifetimebound]],
    hal::ref<hal::output_pin> p_green [[clang::lifetimebound]])
    : m_red(p_red)
    , m_yellow(p_yellow)
    , m_green(p_green)
  {
    stop();
  }

  void stop()
  {
    show(true, false, false);
  }

  void slow_down()
  {
    show(false, true, false);
  }

  void go()
  {
    show(false, false, true);
  }

private:
  void show(bool p_red, bool p_yellow, bool p_green)
  {
    m_red->level(p_red);
    m_yellow->level(p_yellow);
    m_green->level(p_green);
  }

  hal::ref<hal::output_pin> m_red;
  hal::ref<hal::output_pin> m_yellow;
  hal::ref<hal::output_pin> m_green;
};
```

- **[`hal::ref`][ref]** is a reference that can be stored in a class. The class
  uses the pins without owning them, so the pins must outlive the class. Because
  the references are to interfaces, the class works with the pins of any
  platform.
- **`[[clang::lifetimebound]]`** allows the compiler to warn you if a pin is
  destroyed before the class that uses it.

The pins are created first, and then passed to the class:

```cpp
hal::stm32f1::output_pin red({ .port = 'A', .pin = 0 });
hal::stm32f1::output_pin yellow({ .port = 'A', .pin = 1 });
hal::stm32f1::output_pin green({ .port = 'A', .pin = 2 });

traffic_light light(red, yellow, green);

while (true) {
  light.go();
  hal::sleep_for(5s);
  light.slow_down();
  hal::sleep_for(2s);
  light.stop();
  hal::sleep_for(5s);
}
```

To build this circuit, connect each LED between its pin and ground, with a
separate 330 Ω resistor in series.

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for pins that
libhal doesn't support yet, such as the pins of an I/O expander, see [Implement
a pin](../contributor_guide/writing_a_driver.md#implement-a-pin).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The input changes while nothing is connected"

    The pin is likely floating. Enable a pull-up or pull-down resistor, and
    check that the ground of the device is connected to the ground of your
    platform.

??? failure "The constructor throws hal::device_or_resource_busy"

    Another driver is already using the pin. Some drivers use pins that aren't
    named in your code. For example, `hal::stm32f1::dma_spi` always uses PA5,
    PA6 and PA7 for `spi1`.

??? failure "The level of the output changes, but the device doesn't turn on"

    If the voltage of the pin changes between 0 V and 3.3 V when you measure it
    [with a
    multimeter](../foundations/electrical_basics.md#using-a-multimeter-finding-problems),
    your code works. The device may require more current or a higher voltage
    than a pin of a microcontroller can supply.

[edge_triggered_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal24edge_triggered_interruptE
[input_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal9input_pinE
[output_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal10output_pinE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
