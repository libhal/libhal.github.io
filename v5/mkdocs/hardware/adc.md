# ADC: Analog to Digital Converter

An ADC converts an analog voltage into a number. It's used to read sensors with
an analog output, such as knobs, light sensors and microphones, and to measure
the voltage of a battery.

## ⚙️ **Samples and Resolution:** How an ADC works

A digital pin can only read a high or a low level, but the voltage of an analog
signal can be anything in between. An ADC measures this voltage at a certain
moment and converts it into a number. Each measurement is called a **sample**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/adc-sampling.svg"
</figure>

The ADC measures the voltage of the pin relative to a **reference voltage**,
which is often the chip's supply voltage, such as 3.3 V. A reading of 0 means 0
V, and the maximum reading means that the voltage of the pin is equal to the
reference voltage.

The **resolution** is the number of different values that the ADC can return. A
12-bit ADC has 4,096 values. With a 3.3 V reference, they're about 800 µV
(microvolts) apart.

!!! warning "Don't go above the reference voltage"

    A higher voltage causes current to flow into the chip through parts of the
    pin that aren't designed for it, which can overheat and destroy them. Check
    the limits in your chip's datasheet, because analog pins can be more
    sensitive than digital ones. For example, some digital pins of an STM32F103
    survive 5 V, but its analog pins don't. See [Voltage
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

In libhal, an analog input is represented by the [`hal::adc16`][adc16]
interface. For example, it can read the position of a knob.

A knob is often a **potentiometer**. Inside, a contact moves along a curved
resistor when you turn the knob. One end of the resistor is connected to the
reference voltage and the other end to ground. The contact is connected to the
pin, so the voltage of the pin depends on the position of the knob:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/adc-potentiometer.svg"
</figure>

Here is how to read a knob on pin PB0 of an STM32F103:

```cpp
hal::no_op_lock lock;
hal::stm32f1::adc adc1(hal::stm32f1::peripheral::adc1, clock, lock);
hal::stm32f1::adc::channel knob(adc1, hal::stm32f1::adc_pins::pb0);

hal::upercent16 const reading = knob.read();
```

On another platform, replace `hal::stm32f1::adc` with that platform's ADC
driver.

A chip usually has only a few ADCs, but each one can measure many pins. The ADC
is created once, and a **channel** is created for each pin. The lock protects
the ADC if several threads use its channels. If your program has a single
thread, use a `hal::no_op_lock`.

**A reading is a percentage of the reference voltage.** A
[`hal::upercent16`][upercent16] stores it as a number from 0 to 65,535, and
`reading.value()` returns this number. The range is the same for every ADC, even
if it has a lower resolution. For example, the ADC of an STM32F103 has 12 bits,
and its driver scales each reading to 16 bits. This allows your code to work
with any ADC, regardless of its resolution.

??? question "Why doesn't the interface provide the resolution?"

    Every program and driver would then have to read the resolution and use it
    in its calculations. This would be slower, require more code, and be a
    common source of bugs. With a fixed range, 65,535 always means 100%.

    The resolution still affects the readings. A 12-bit ADC has 4,096 different
    values, so they're about 16 apart.

## 🔢 **Rescaling:** Converting a reading to another unit

`hal::rescale()` converts a percentage to a value in another range. Its
parameters are the percentage, and the values for 0% and 100%:

```cpp
using mp_units::angular::unit_symbols::deg;
using mp_units::si::unit_symbols::mV;

hal::upercent16 const reading = knob.read();

// An angle: the knob turns 270 degrees
auto const angle = hal::rescale(reading, { 0, 270 }) * deg;

// A voltage, with a 3.3 V reference
auto const voltage = hal::rescale(reading, { 0, 3'300 }) * mV;
```

`hal::rescale()` returns a plain number, and multiplying it by `deg` or `mV`
gives it a [unit](../user_guide/fundamentals.md#units). You can pass `angle`
directly to a servo's `position()` function, but passing `voltage` to it doesn't
compile.

The conversion only uses integer math, so it's also fast on processors without
floating-point hardware.

The brightness of an LED is also a percentage, so it doesn't require a
conversion:

```cpp
led.duty_cycle(knob.read());
```

### **Voltage Divider:** Measuring a higher voltage

A battery often has a higher voltage than the ADC allows. For example, four AA
batteries in series have a voltage of 6 V. This circuit is called a **voltage
divider**. It reduces the voltage with two resistors:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/adc-voltage-divider.svg"
</figure>

The same current flows through both resistors, so the voltage across each one is
proportional to its resistance. The lower resistor has 10 kΩ of the 20 kΩ in
total, so the voltage of the pin is half of the batteries' voltage. In the
picture, the color fades from red at 6 V to blue at 0 V. [Electrical
Basics](../foundations/electrical_basics.md#voltage-divider-two-resistors-in-series)
has an example with two different resistors.

??? info "The voltage divider equation"

    The voltage of the pin depends on the battery's voltage and the resistance
    of both resistors:

    <div>
    <math display="block"><msub><mi>V</mi><mtext>pin</mtext></msub><mo>=</mo><msub><mi>V</mi><mtext>battery</mtext></msub><mo>×</mo><mfrac><msub><mi>R</mi><mtext>lower</mtext></msub><mrow><msub><mi>R</mi><mtext>upper</mtext></msub><mo>+</mo><msub><mi>R</mi><mtext>lower</mtext></msub></mrow></mfrac></math>
    </div>

    For the circuit above:

    <div>
    <math display="block"><mn>6</mn><mtext>&nbsp;V</mtext><mo>×</mo><mfrac><mrow><mn>10</mn><mtext>&nbsp;kΩ</mtext></mrow><mrow><mn>10</mn><mtext>&nbsp;kΩ</mtext><mo>+</mo><mn>10</mn><mtext>&nbsp;kΩ</mtext></mrow></mfrac><mo>=</mo><mn>3</mn><mtext>&nbsp;V</mtext></math>
    </div>

    The highest voltage that a voltage divider can measure is the one that puts
    the pin at the reference voltage:

    <div>
    <math display="block"><msub><mi>V</mi><mtext>max</mtext></msub><mo>=</mo><msub><mi>V</mi><mtext>reference</mtext></msub><mo>×</mo><mfrac><mrow><msub><mi>R</mi><mtext>upper</mtext></msub><mo>+</mo><msub><mi>R</mi><mtext>lower</mtext></msub></mrow><msub><mi>R</mi><mtext>lower</mtext></msub></mfrac></math>
    </div>

    With a 3.3 V reference, the limit of the circuit above is 6.6 V. If the
    upper resistor has 30 kΩ, the limit is 13.2 V.

!!! info "What's the diode?"

    <figure style="width: 100%; max-width: 160px; margin: 0.5em auto">
    --8<-- "assets/schottky-diode.svg"
    </figure>

    A **diode** only allows current to flow in one direction. This one protects
    the pin if the battery's voltage is too high, for example if someone
    connects a 12 V battery.

    Normally the voltage of the pin is below 3.3 V, so no current flows through
    the diode. If the voltage of the pin rises to about 3.6 V, the diode
    conducts the current to the 3.3 V supply, which prevents the voltage from
    rising further. With a 12 V battery, the upper resistor limits this current
    to less than 1 mA.

    Use a **Schottky diode**, such as a BAT54. It conducts at a lower voltage
    than the diodes inside most chips, so the current flows through it and not
    through the chip.

With a 3.3 V reference, this circuit can measure up to 6.6 V, which is the
voltage that a reading of 100% represents:

```cpp
auto const reading = battery_pin.read();
auto const battery_voltage = hal::rescale(reading, { 0, 6'600 }) * mV;
```

Choose the resistors for the highest voltage that the battery can have. New
alkaline AA batteries have about 1.6 V each, so four of them have 6.4 V, which
is below the limit of 6.6 V. For a higher voltage, use an upper resistor with a
higher resistance, and change the range in the code to match.

### **Averaging:** Reducing noise

Electrical noise causes small variations between readings, even if the voltage
is constant. The average of several readings reduces this noise:

```cpp
hal::u32 sum = 0;
for (int i = 0; i < 16; i++) {
  sum += knob.read().value();
}
auto const average = hal::upercent16(sum / 16);
```

Prefer a power of two for the number of readings, such as 8, 16 or 32, because
the processor can divide by those the fastest.

??? question "Why is a power of two faster?"

    Dividing by 16 is the same as shifting the bits of a positive number 4
    places to the right, because 16 is 2⁴. Processors can shift in a single
    instruction. Other divisions take longer, and small processors such as the
    Cortex-M0+ have no division instruction, so they call a function instead.

    Prefer to write `sum / 16` instead of `sum >> 4`. The compiler replaces the
    division with a shift for you, and the code still shows that it calculates
    an average. Use an unsigned type for the sum, because signed numbers need
    extra instructions to round negative values correctly.

    [Compare the instructions][divide_godbolt] on Compiler Explorer.

## 🎙️ **Sample Rate:** Sampling at a constant rate

Audio and vibration measurements require a constant time between samples. If
your program reads the ADC in a loop, this time varies with the other work that
the program does.

With the [`hal::stream_adc16`][stream_adc16] interface, the hardware controls
the timing of the samples. It fills a block of memory with samples while your
program sleeps:

```cpp
hal::stm32f1::adc::stream microphone(
  adc1, hal::stm32f1::adc_pins::pb0, 16 * kHz);

std::array<hal::u16, 512> samples{};
microphone.read(samples);  // Takes 32 ms
```

To record more samples than fit in memory, use `read_blocks()`. It fills one
block while your program processes another, without losing any samples in
between:

```cpp
std::array<std::array<hal::u16, 512>, 2> blocks{};
std::size_t next = 0;

microphone.read_blocks([&](std::span<hal::u16> p_full) -> std::span<hal::u16> {
  // The block that the ADC just filled. It's empty the first two times.
  if (not p_full.empty()) {
    write_to_sd_card(p_full);  // Your own function that uses the samples
  }
  if (finished) {
    return {};  // Stops the recording
  }
  // Alternate between the two blocks
  next = (next + 1) % blocks.size();
  return blocks[next];
});
```

Your program must finish processing a block before the next one is full, which
takes 32 ms in this example. Otherwise, samples are lost and `read_blocks()`
throws `hal::io_error`. Larger blocks allow more time.

Each sample is a number from 0 to 65,535, where 65,535 is 100%. The bits below
the ADC's resolution can have any value. For a 12-bit ADC, ignore the lowest 4
bits.

!!! tip "Choosing the sample rate"

    The highest frequency that you can measure is half of the sample rate. This
    is called the [**Nyquist frequency**][nyquist], or Nyquist limit. The sample
    rate must therefore be more than twice the highest frequency in the signal.
    For example, clear speech needs frequencies up to about 7 kHz, so 16 kHz is
    a suitable rate. At a lower rate, high frequencies appear as incorrect low
    frequencies in the samples. This is called **aliasing**.

## 🛠️ **Using an ADC:** Writing a class that needs one

A class can perform the conversion, so that the rest of your program only uses
the result. This class measures four AA batteries through the voltage divider
from above:

```cpp
using mp_units::si::unit_symbols::mV;

class battery final
{
public:
  explicit battery(hal::ref<hal::adc16> p_pin [[clang::lifetimebound]])
    : m_pin(p_pin)
  {
  }

  hal::microvolts voltage()
  {
    return hal::rescale(m_pin->read(), { 0, 6'600 }) * mV;
  }

  /// Returns true below 1.1 V per AA battery
  bool is_low()
  {
    return voltage() < 4'400 * mV;
  }

private:
  hal::ref<hal::adc16> m_pin;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the ADC without owning it, so the ADC must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

The class works with any `hal::adc16`:

```cpp
hal::stm32f1::adc::channel battery_pin(adc1, hal::stm32f1::adc_pins::pb1);
battery robot_battery(battery_pin);

if (robot_battery.is_low()) {
  stop_motors();
}
```

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The reading changes while nothing is connected"

    This is normal, and it doesn't damage the chip. A pin that isn't connected
    is floating, so its voltage is affected by electrical noise. Connect it to
    ground, and the reading should be close to 0%.

??? failure "The reading is always 0% or 100%"

    The voltage is outside of the ADC's range, or the wrong pin is connected.
    Measure the voltage of the pin [with a
    multimeter](../foundations/electrical_basics.md#using-a-multimeter-finding-problems).

??? failure "The reading is always slightly too low"

    The **impedance** of the signal is likely too high. The impedance is the
    resistance between the source of the signal and the pin, and it limits how
    much current the signal can provide. For a voltage divider, it's the
    resistance of both resistors in parallel, such as 5 kΩ for two 10 kΩ
    resistors.

    To take a sample, the ADC connects a very small capacitor to the pin for a
    short time, and then measures the capacitor's voltage. If the impedance is
    high, the current is too small to charge the capacitor in time:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/adc-impedance.svg"
    </figure>

    The chip's datasheet lists the highest impedance that its ADC allows. There
    are three ways to reduce the impedance of a signal:

    - **Use smaller resistors.** More current flows through them, so they drain
      a battery faster.
    - **Connect a 100 nF capacitor** between the pin and ground. It stores
      enough charge to fill the ADC's capacitor immediately. It also smooths the
      signal, so only use it for a voltage that changes slowly, such as a
      battery's.
    - **Add a buffer amplifier.** Some sensors can only provide a very small
      current, and their voltage changes if you connect a load to them. A buffer
      amplifier copies the voltage of the sensor, but draws almost no current
      from it.

    A buffer amplifier is an operational amplifier (op-amp) with its output
    connected to its negative input:

    <figure style="width: 100%; max-width: 340px">
    --8<-- "assets/adc-buffer-amplifier.svg"
    </figure>

    Choose a **rail-to-rail** op-amp, such as an MCP6001. The output of other
    op-amps can't get close to 0 V or to their supply voltage, so the lowest and
    highest readings would be wrong.

[adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc16E
[divide_godbolt]: https://godbolt.org/z/5c4Kscvaj
[nyquist]: https://en.wikipedia.org/wiki/Nyquist_frequency
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[stream_adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_adc16E
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
