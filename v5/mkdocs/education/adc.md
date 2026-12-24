# ADC: Analog to Digital Converter

An ADC measures a voltage and gives your program a number. That's how it can
read a knob, a light sensor, a microphone, or how full a battery is.

## ⚙️ **Samples and Resolution:** How an ADC works

A digital pin only sees high or low. An analog signal can be anything in
between. An ADC looks at it for a moment, and turns the voltage into a number.
That's called a **sample**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/adc-sampling.svg"
</figure>

An ADC can't measure volts by itself. It compares the pin to a **reference
voltage**, which is often the chip's supply voltage, such as 3.3 V. So a reading
tells you how much of the reference it is: 0 is none of it, and the largest
number is all of it.

The **resolution** is how many steps there are in between. A 12-bit ADC has
4,096 steps. With a 3.3 V reference, each one is about 0.8 mV.

!!! warning "Don't go above the reference voltage"

    A higher voltage pushes current into the chip through parts of the pin that
    aren't made for it, which can overheat and destroy them. Check the limits in
    your chip's datasheet, because analog pins can be more sensitive than
    digital ones. For example, some digital pins of an STM32F103 survive 5 V,
    but its analog pins don't. See [Voltage
    Divider](#voltage-divider-measuring-a-higher-voltage).

### Learn more about ADCs

**🎥 Watch:** this 10 minute video by element14 shows the different kinds of
ADCs, and how each one works.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/g4BvbAKNQ90" title="How Do ADCs Work?, a video by element14" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial is short and easy to follow.

[Open SparkFun's ADC tutorial](https://learn.sparkfun.com/tutorials/analog-to-digital-conversion/all){ .md-button .md-button--primary target=_blank }

## 🧱 **Channels:** Reading a voltage

In libhal, an input that you can measure is a [`hal::adc16`][adc16]. For
example, this reads a knob on pin PB0 of an STM32F103. On another chip, only the
drivers change:

```cpp
hal::no_op_lock lock;
hal::stm32f1::adc adc1(hal::stm32f1::peripheral::adc1, clock, lock);
hal::stm32f1::adc::channel knob(adc1, hal::stm32f1::adc_pins::pb0);

hal::u16 const reading = knob.read();
```

A chip usually has only a few ADCs, but can connect them to many pins. So you
create the ADC once, and a **channel** for each pin. The lock is for programs
with several threads. If you have one thread, a `hal::no_op_lock` is right.

**A `hal::adc16` always reads from 0 to 65,535**, even if the ADC has fewer
bits. For example, the STM32F103's has 12, and its driver stretches the reading.
So your code works with any ADC, and never has to ask how many bits there are.

??? question "Why doesn't it tell me how many bits it has?"

    Then every program and driver would have to ask for the number of bits, and
    calculate with it. That's slower, takes more code, and is easy to get wrong.
    With a fixed range, 65,535 always means 100%.

    You can still see the ADC's steps. A 12-bit ADC has 4,096 different
    readings, so they're about 16 apart.

For very precise ADCs, such as the ones in weighing scales, there's also
[`hal::adc24`][adc24]. It works the same way, from 0 to 16,777,215.

## 🔢 **Rescaling:** Turning a reading into something useful

`hal::rescale()` converts a reading to the range that you need. It says what the
number is now, and what it should become:

```cpp
// An angle: the knob turns 270 degrees
auto const degrees = hal::rescale(hal::scale{ knob.read(), 65'535 }, { 0, 270 });

// A voltage in millivolts, with a 3.3 V reference
auto const millivolts =
  hal::rescale(hal::scale{ knob.read(), 65'535 }, { 0, 3'300 });
```

It only uses whole numbers, so it's fast.

If you want a percentage, such as for the brightness of an LED, you don't have
to convert anything:

```cpp
led.duty_cycle(hal::upercent16(knob.read()));
```

### **Voltage Divider:** Measuring a higher voltage

A battery often has a higher voltage than the ADC allows. This circuit is called
a **voltage divider**. It makes the voltage smaller with two resistors:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/adc-voltage-divider.svg"
</figure>

The same current flows through both resistors, so each one gets a part of the
voltage that matches its resistance. The lower one has 10 kΩ of the 40 kΩ in
total, so the pin gets a quarter of the battery's voltage. In the picture, the
color fades from red at 12 V to blue at 0 V.

If the ADC's reference is 3.3 V, you can measure up to 13.2 V this way. In your
code, that's what the largest reading stands for:

```cpp
auto const battery =
  hal::rescale(hal::scale{ battery_pin.read(), 65'535 }, { 0, 13'200 });
```

### **Averaging:** Getting a steady reading

Readings always change a little, even if the voltage doesn't. The average of
several is steadier:

```cpp
hal::u32 sum = 0;
for (int i = 0; i < 16; i++) {
  sum += knob.read();
}
auto const average = sum / 16;
```

Use 8, 16 or 32 readings, because the processor can divide by those the fastest.

## 🎙️ **Sample Rate:** Measuring at a steady speed

For audio or vibrations, the time between two samples must always be the same.
If your program reads in a loop, that time changes with everything else it does.

A [`hal::stream_adc16`][stream_adc16] lets the hardware keep the time. It fills
a whole block of memory, while your program sleeps:

```cpp
hal::stm32f1::adc::stream microphone(
  adc1, hal::stm32f1::adc_pins::pb0, 16 * kHz);

std::array<hal::u16, 512> samples{};
microphone.read(samples);  // Takes 32 ms
```

To record longer than your memory allows, use `read_blocks()`. It fills one
block while you work on another, without losing a sample in between:

```cpp
std::array<std::array<hal::u16, 512>, 2> blocks{};
int next = 0;

microphone.read_blocks([&](std::span<hal::u16> p_full) -> std::span<hal::u16> {
  // The first two times, no block is full yet
  if (not p_full.empty()) {
    save(p_full);
  }
  if (finished) {
    return {};  // Stops the recording
  }
  next = 1 - next;
  return blocks[next];
});
```

You have as much time as it takes to fill one block, which is 32 ms here. If you
take longer, samples would get lost, so it throws `hal::io_error`. Larger blocks
give you more time.

Its samples also go from 0 to 65,535, but the lowest bits may be anything. For a
12-bit ADC, ignore the last 4 bits.

!!! tip "How fast should it be?"

    Use at least twice the highest frequency that you want to hear or see.
    Speech needs about 8 kHz, so 16 kHz is a good rate for it. A slower rate
    doesn't only lose the high sounds, it turns them into wrong low ones. This
    is called **aliasing**.

## 🛠️ **Using an ADC:** Writing a class that needs one

If you put the math in a class, the rest of your program doesn't have to know
about readings or resistors. This one measures a 12 V battery through the
voltage divider from above:

```cpp
class battery final
{
public:
  explicit battery(hal::ref<hal::adc16> p_pin [[clang::lifetimebound]])
    : m_pin(p_pin)
  {
  }

  /// The battery's voltage in millivolts
  hal::u32 millivolts()
  {
    return hal::rescale(hal::scale{ m_pin->read(), 65'535 }, { 0, 13'200 });
  }

  bool is_low()
  {
    return millivolts() < 10'500;
  }

private:
  hal::ref<hal::adc16> m_pin;
};
```

[`hal::ref`][ref] is a reference that a class can store. The class doesn't own
the ADC, it only uses it. `[[clang::lifetimebound]]` lets the compiler warn you
if the ADC is destroyed before the class.

It works with every `hal::adc16`:

```cpp
hal::stm32f1::adc::channel battery_pin(adc1, hal::stm32f1::adc_pins::pb1);
battery robot_battery(battery_pin);

if (robot_battery.is_low()) {
  stop_motors();
}
```

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). If you want to support new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The reading changes even though nothing is connected"

    That's normal. A pin with nothing on it picks up electrical noise from the
    air. Connect it to ground, and the reading should be close to 0.

??? failure "The reading is always 0 or 65,535"

    The voltage is outside of the ADC's range, or the pin is wrong. Measure it
    with a multimeter.

??? failure "The reading is always a bit too low"

    To measure, the ADC connects a very small capacitor to the pin for a moment,
    and waits until it's charged to the pin's voltage. If your signal goes
    through large resistors, too little current flows to charge it in time. The
    ADC then measures a voltage that's still rising.

    Use smaller resistors, or put a 100 nF capacitor between the pin and ground.
    It stores enough charge to fill the small one right away.

??? failure "The constructor throws hal::operation_not_supported"

    The clock of the ADC is probably too fast. Each chip has its own limit. For
    example, the ADC of an STM32F103 can't run faster than 14 MHz. Change the
    ADC's divider where your application sets up its clocks.

[adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc16E
[adc24]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc24E
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[stream_adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_adc16E
