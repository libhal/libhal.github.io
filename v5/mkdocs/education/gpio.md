# GPIO: General Purpose Input/Output

A GPIO pin is a pin of a chip that your program controls. As an **output**, it
can turn something on or off, such as an LED. As an **input**, it can tell you
if something is on or off, such as a button.

## ↕️ **Logic Levels:** High and low

A pin has two **logic levels**:

- **Low** is close to 0 V, the same as ground.
- **High** is close to the chip's supply voltage. On many chips, such as
  the STM32F103, that's 3.3 V.

In code, high is `true` and low is `false`.

!!! warning "Check the voltage before you connect something"

    Many chips use 3.3 V, and 5 V on one of their pins can destroy them. Inside
    the chip, a pin is often connected to the supply voltage by a small diode.
    If the pin's voltage is higher than the supply, current flows through that
    diode, and too much of it burns the diode out. An even higher voltage breaks
    through the thin insulation inside the chip's transistors.

    Look up which voltages your chip allows in its datasheet.

## 💡 **Output Pins:** Turning something on

An output is a [`hal::output_pin`][output_pin]. For example, this blinks an LED
on pin PC13 of an STM32F103. On another chip, only the first line changes:

```cpp
hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });

while (true) {
  led.level(true);
  hal::sleep_for(500ms);
  led.level(false);
  hal::sleep_for(500ms);
}
```

This is the circuit. Inside the chip, an output has two transistors, which work
like switches. Only one of them is on at a time. Red is a high voltage, and blue
is a low one:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-output.svg"
</figure>

- **`level(true)`** connects the pin to 3.3 V. Current flows through the
  resistor and the LED to ground, so the LED turns on.
- **`level(false)`** connects the pin to ground. Now both ends of the circuit
  are at 0 V, so no current flows, and the LED is off.

`led.level()` without a value tells you the pin's level. So
`led.level(not led.level())` changes it to the opposite.

Many boards do it the other way around, and connect their LED between the pin
and the supply voltage:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-active-low.svg"
</figure>

Now the LED is on when the pin is **low**, because the current flows through the
LED and into the pin. When the pin is high, both ends of the circuit are at 3.3
V, so no current flows. This is called **active low**. If your LED does the
opposite of what you expect, this is probably why.

### **Current Limits:** What a microcontroller's pin can't do

A `hal::output_pin` can be anything that turns on and off. It could be a pin of
your microcontroller, a pin of a chip that adds more pins, or an industrial
relay board that switches large machines. What you can connect to it depends on
which one it is, so look up its limits in its datasheet.

A microcontroller's own pins only supply a small current. How much is different
for each chip. For example, a pin of an STM32F103 can survive 25 mA at most. The
current flows through a tiny transistor inside the chip, which heats up. With
too much current, it gets so hot that it's destroyed. So stay well below the
limit.

- **An LED** needs a resistor in series. Once an LED is on, it hardly limits the
  current itself, so without a resistor, it takes more than the LED and the pin
  can survive. 330 Ω works for most LEDs. An LED that's already on your board
  has one.
- **A motor, relay or pump** needs much more current than these pins can supply.
  Use a driver board, and let the pin switch that. Its larger transistors carry
  the current instead of the pin. When a motor or a relay turns off, its coil
  also creates a short spike of high voltage, which driver boards are made to
  handle.

[Open SparkFun's LED tutorial](https://learn.sparkfun.com/tutorials/light-emitting-diodes-leds/all){ .md-button .md-button--primary target=_blank }

## 🔘 **Input Pins:** Reading a button

An input is a [`hal::input_pin`][input_pin], and one of the most common things
to connect to it is a button. This is a typical button circuit with a pull-up
resistor. The resistor fades from red to blue when the voltage drops across it:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-button.svg"
</figure>

- **When you don't press the button,** the pin is only connected to the
  **pull-up resistor**. The resistor gently pulls the pin up to 3.3 V, so the
  pin is high.
- **When you press the button,** it connects the pin straight to ground. That's
  much stronger than the resistor, so the pin goes low.

Without a resistor, the pin isn't connected to anything until you press the
button. This is called a **floating** pin. Here, the button connects the pin to
3.3 V:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-floating.svg"
</figure>

- **When you don't press the button,** nothing sets the pin's voltage. An input
  uses almost no current, so even a little electrical noise from a nearby wire
  or your hand can change it. The pin can be high or low, and change by itself.
  The picture shows that as static.
- **When you press the button,** it connects the pin to 3.3 V, so the pin is
  high.

### **Pull-up and Pull-down:** Using the chip's own resistors

Most microcontrollers have pull-up resistors built in, so you don't have to add
one to your circuit. You only connect the button. Many also have **pull-down**
resistors, which do the opposite. They pull the pin low, for a button that
connects to the supply voltage:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-resistors.svg"
</figure>

When you press the button, the pin changes to the opposite level. With a
pull-up, it goes low. With a pull-down, it goes high:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-resistors-pressed.svg"
</figure>

!!! info "What's the triangle?"

    The triangle is a **Schmitt trigger**. It turns the voltage on the pin into
    a clear high or low, which your program can read. Here, that signal is
    called PB4, which is the name of the pin.

In your code, you ask for the resistor that you want. This turns on the pull-up
of PB4:

```cpp
hal::stm32f1::input_pin button({ .port = 'B', .pin = 4 },
                               { .resistor = hal::pin_resistor::pull_up });

while (true) {
  // The pin is low when the button is pressed
  led.level(not button.level());
}
```

You can choose from three settings:

| Setting | When nothing is connected | Good for |
| --- | --- | --- |
| `pull_up` | The pin is high | A button that connects to ground |
| `pull_down` | The pin is low | A button that connects to the supply voltage |
| `none` | The pin floats | A wire that something else always pulls high or low, such as a sensor's output |

With `none`, nothing sets the level of PB4 until you press the button. Your
program could read high or low:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-built-in-none.svg"
</figure>

So don't use `none` for a button, unless your circuit has a resistor of its own.

Not every pin can do all of these. If yours can't, you get a
`hal::operation_not_supported` exception.

[Open SparkFun's pull-up resistor tutorial](https://learn.sparkfun.com/tutorials/pull-up-resistors/all){ .md-button .md-button--primary target=_blank }

### **Debouncing:** Counting presses

The metal parts inside a button bounce when they touch, like a ball on the
floor. For a few milliseconds, the pin changes between high and low many times.
If you count each change, one press becomes several.

So wait until it has settled. This is called **debouncing**:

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

## 🔔 **Interrupts:** Reacting right away

The code above looks at the button 50 times each second. That's fine for some
applications, but not for all of them. If your program is also busy with other
work, it looks at the button less often and could miss a press. Other signals
are so short that even 50 times each second isn't enough.

A [`hal::edge_triggered_interrupt`][edge_triggered_interrupt] tells you when a
pin changes, even if your program is busy or asleep. You choose which change
matters:

| Trigger | When | Example |
| --- | --- | --- |
| `falling` | From high to low | Pressing the button from the picture |
| `rising` | From low to high | Letting go of it |
| `both` | Any change | Counting every step of a wheel sensor |

```cpp
hal::stm32f1::edge_triggered_interrupt button(
  { .port = 'B', .pin = 4 },
  hal::pin_resistor::pull_up,
  { .trigger = hal::edge_trigger::falling });
```

[Interrupts](../user_guide/interfaces.md#interrupts) shows how to count pulses
with it. [How Waiting Works](../user_guide/waiting.md#wait-for-an-event) shows
how to sleep until somebody presses the button.

??? question "Can several pins have an interrupt at the same time?"

    Yes, on most chips. Often several pins even share one interrupt. When it
    runs, the driver reads a register that says which pin changed, and calls the
    callback of that pin. You don't have to do anything for this.

    Some chips do have limits, so check your chip's reference manual. For
    example, an STM32F103 can only watch one port for each pin number. So PA0
    and PB0 can't both have an interrupt, but PA0 and PB1 can.

## 🤝 **Open Drain:** Sharing a wire

Sometimes several devices use the same wire, such as an alarm that any of them
can set off. A normal output, like the one for the LED above, is called
**push-pull**. One of its transistors connects the wire to the supply voltage,
and the other connects it to ground.

If one device pulls the wire high while another pulls it low, that's a **short
circuit**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-short-circuit.svg"
</figure>

The wire connects
the supply voltage of device A to the ground of device B, with almost no
resistance in between. Resistance is what limits a current, so a very large one
flows. It goes through a transistor in each device, which overheats and can be
destroyed.

An **open drain** output prevents this. It only has the transistor to ground, so
it can pull the wire low, or let it go. When every device lets go, a pull-up
resistor pulls the wire high:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-open-drain-high.svg"
</figure>

When any of them pulls the wire low, the wire is low:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/gpio-open-drain-low.svg"
</figure>

The only way from the supply voltage to ground is through the resistor, so the
current is always small. It doesn't matter how many devices pull the wire low at
the same time.

In your code, you ask for an open drain output in the pin's settings:

```cpp
hal::stm32f1::output_pin alarm({ .port = 'B', .pin = 5 },
                               { .resistor = hal::pin_resistor::pull_up,
                                 .open_drain = true });

alarm.level(false);  // Set off the alarm
alarm.level(true);   // Let go
```

[I2C](i2c.md) works this way, so that many devices can share two wires.

## 🛠️ **Using Pins:** Writing a class that needs them

If several pins belong together, put them in a class. This one controls a small
traffic light. It has a red, a yellow and a green LED, and only one of them is
on at a time:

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

- **[`hal::ref`][ref]** is a reference that a class can store. The class doesn't
  own the pins, it only uses them. It takes interfaces, so it works with the
  pins of any platform.
- **`[[clang::lifetimebound]]`** lets the compiler warn you if a pin is
  destroyed before the class that uses it.

Create the pins first, and then pass them in:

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

You can try this yourself. Connect each LED between its pin and ground, with its
own 330 Ω resistor in series.

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md).

Do your pins come from something that libhal doesn't support yet, such as a chip
that adds more pins? See [Implement a
pin](../contributor_guide/writing_a_driver.md#implement-a-pin).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The input changes by itself"

    It's probably floating. Turn on a pull-up or pull-down resistor, and check
    that your ground is connected to the device's ground.

??? failure "The constructor throws hal::device_or_resource_busy"

    Another driver already uses that pin. Check your other drivers, because some
    of them use pins that you don't name. For example, `hal::stm32f1::spi`
    always uses PA5, PA6 and PA7 for `spi1`.

??? failure "The output works, but the device doesn't turn on"

    Measure the pin with a multimeter. If it changes between 0 V and 3.3 V, your
    code works. The device may need more current or a higher voltage than a
    microcontroller's pin can supply.

[edge_triggered_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal24edge_triggered_interruptE
[input_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal9input_pinE
[output_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal10output_pinE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
