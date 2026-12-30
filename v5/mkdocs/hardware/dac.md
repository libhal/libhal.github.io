# DAC: Digital to Analog Converter

A DAC converts a number into a voltage, which is the opposite of an
[ADC](adc.md). It's used to play sound, to move the needle of an analog gauge,
and to control devices that expect a certain voltage.

## ⚙️ **Levels and Resolution:** How a DAC works

A digital pin can only output a low or a high level. A DAC can also output the
voltages in between. The pin holds each voltage until your program writes the
next number, so a changing signal consists of small steps:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/dac-levels.svg"
</figure>

Two properties determine how closely the output follows the ideal signal:

- The **resolution** is the number of different voltages that the DAC can
  output. A 12-bit DAC has 4,096 levels. With a 3.3 V reference, they're about
  800 µV (microvolts) apart.
- The **sample rate** is how many numbers are written per second. A higher rate
  results in shorter steps.

The highest voltage is the **reference voltage**, which is often the chip's
supply voltage, such as 3.3 V.

Many microcontrollers don't have a DAC, such as the STM32F103C8. There are two
alternatives. A separate DAC chip can be connected over I2C or SPI, or a [PWM
pin can be used with a filter](#pwm-as-a-dac-using-a-resistor-and-a-capacitor).

!!! warning "There is no DAC driver for libhal 5 yet"

    libhal 5 defines the interfaces on this page, but none of its libraries
    includes a driver for a DAC so far. To add one, see [Peripherals and
    adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

[Open SparkFun's analog and digital tutorial](https://learn.sparkfun.com/tutorials/analog-vs-digital/all){ .md-button .md-button--primary target=_blank }

## 🎚️ **Writing a Level:** Setting the voltage

In libhal, an analog output is represented by the [`hal::dac16`][dac16]
interface. Its `write()` function sets the voltage as a percentage of the
reference voltage, which is a [`hal::upercent16`][upercent16]:

```cpp
dac.write(knob.read());               // An ADC's reading
dac.write(0.25f);                     // A constant, 0.0 to 1.0
dac.write(hal::scale{ 445, 1'000 });  // 445 out of 1,000
```

With a 3.3 V reference, `0.25f` results in 0.825 V. Decimal numbers should only
be used as constants. For values that change at run time, use
[`hal::scale`][scale], which uses integer math. The [PWM](pwm.md) page explains
why.

To output a certain voltage, use the reference voltage as the second parameter
of `hal::scale`:

```cpp
hal::u16 millivolts = 1'200;
dac.write(hal::scale{ millivolts, 3'300 });  // 1.2 V
```

The percentage has 16 bits, regardless of the DAC's resolution. A DAC with fewer
bits uses the highest ones. This allows your code to work with any DAC.

### **Output Current:** What a DAC can't do

The output of a DAC can only supply a very small current, which is usually a few
milliamperes or less. A larger current reduces the voltage, so the output is no
longer correct. A speaker or a motor can't be connected directly.

Connect an amplifier between the DAC and the device. It uses almost no current
from the DAC, and supplies the current of the device from the power supply. For
a speaker, use an audio amplifier board. For a device that needs a steady
voltage, use an operational amplifier (op-amp) as a **buffer amplifier**, which
outputs the same voltage with a larger current.

## 🌊 **PWM as a DAC:** Using a resistor and a capacitor

A [PWM](pwm.md) pin alternates between low and high, and its average voltage
depends on the duty cycle. A resistor and a
[capacitor](../foundations/electrical_basics.md#capacitors-storing-a-small-charge)
can turn this signal into a nearly constant voltage. This circuit is called a
**low-pass filter**, because it removes the fast changes and keeps the slow
ones:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/dac-pwm-filter.svg"
</figure>

The capacitor charges through the resistor while the pin is high, and discharges
while it's low. It charges too slowly to follow the individual pulses, so its
voltage stays close to the average.

The size of both parts is a compromise. A larger resistor or capacitor results
in a smoother voltage, but it also takes longer to change. With a 20 kHz PWM
signal, 1 kΩ and 10 µF, the voltage still varies by about 4 mV, and takes about
50 ms to reach a new level. This is suitable for a gauge, but too slow for
sound.

The resistor also limits the output current. A device that uses 1 mA causes a
voltage drop of 1 V across a 1 kΩ resistor, so the output needs a buffer
amplifier for anything but a very small current.

## 🎵 **Waveforms:** Playing sound

Sound is a voltage that changes thousands of times per second. To play it
correctly, the time between two samples has to be constant. If your program
calls `write()` in a loop, this time varies with the other work that the program
does.

With the [`hal::stream_dac16`][stream_dac16] interface, the hardware controls
the timing. It outputs a block of samples while your program prepares the next
one. Each sample is a number from 0 to 65,535, where 65,535 is the reference
voltage.

`write_blocks()` calls your function whenever it needs another block. This code
plays a tone by repeating the same 32 samples. At 16,000 samples per second,
they repeat 500 times per second, which results in a tone of 500 Hz:

```cpp
// The voltage increases in 32 steps, then starts again
std::array<hal::u16, 32> ramp{};
for (std::size_t i = 0; i < ramp.size(); i++) {
  ramp[i] = static_cast<hal::u16>(i * 2'048);
}

speaker.rate(16 * kHz);
speaker.write_blocks(
  [&](std::span<hal::u16 const>) -> std::span<hal::u16 const> {
    if (finished()) {  // Your own function
      return {};       // Stops the tone
    }
    return ramp;
  });
```

### **Longer Recordings:** Playing a file

A song doesn't fit in the memory of a microcontroller, so it's read from an SD
card in small blocks. Two blocks are used, so your program can fill one while
the DAC plays the other:

```cpp
std::array<std::array<hal::u16, 512>, 2> blocks{};
std::size_t next = 0;

speaker.write_blocks(
  [&](std::span<hal::u16 const>) -> std::span<hal::u16 const> {
    if (finished()) {
      return {};  // Stops the playback
    }
    // Alternate between the two blocks
    next = (next + 1) % blocks.size();
    read_from_sd_card(blocks[next]);  // Your own function
    return blocks[next];
  });
```

Your function has to return the next block before the current one ends. At 16
kHz, a block of 512 samples takes 32 ms. If your function takes longer, the
sound is interrupted and `write_blocks()` throws `hal::io_error`. Larger blocks
allow more time.

??? info "Playing a WAV file"

    The samples of a 16-bit WAV file are signed numbers from -32,768 to 32,767,
    where 0 is silence. The DAC expects numbers from 0 to 65,535, so silence is
    in the middle. To convert a sample, add 32,768:

    ```cpp
    hal::u16 to_dac(hal::i16 p_sample)
    {
      return static_cast<hal::u16>(p_sample + 32'768);
    }
    ```

!!! warning "The output holds its last level"

    When the stream ends, the pin stays at the voltage of the last sample. In a
    speaker without an amplifier or a capacitor in series, this causes a
    constant current that can overheat its coil. Most audio amplifier boards
    have a capacitor at their input that blocks a constant voltage.

## 🛠️ **Using a DAC:** Writing a class that needs one

An analog voltmeter has a needle that moves with the voltage. With a new scale
behind the needle, it can show anything, such as a speed. This class controls a
speedometer with a scale from 0 to 200 km/h:

```cpp
class speedometer final
{
public:
  explicit speedometer(hal::ref<hal::dac16> p_needle [[clang::lifetimebound]])
    : m_needle(p_needle)
  {
    speed(0);
  }

  /// Moves the needle to a speed, from 0 to 200 km/h
  void speed(hal::u16 p_kilometers_per_hour)
  {
    m_needle->write(hal::scale{ p_kilometers_per_hour, 200 });
  }

private:
  hal::ref<hal::dac16> m_needle;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the DAC without owning it, so the DAC must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

The class works with any `hal::dac16`:

```cpp
speedometer dashboard(dac);
dashboard.speed(90);
```

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The voltage is lower than expected"

    The connected device probably uses more current than the DAC can supply.
    Disconnect the device and measure the voltage again. If it's correct now,
    add an amplifier. See [Output Current](#output-current-what-a-dac-cant-do).

??? failure "The sound is distorted, too quiet, or has the wrong pitch"

    - **Check the sample rate.** It has to match the rate of the recording.
      Otherwise, the pitch is too high or too low.
    - **Check that signed samples are converted.** Without adding 32,768, the
      quiet parts of a WAV file jump between the lowest and the highest voltage,
      which sounds like loud noise.
    - **Check that there is an amplifier.** A DAC can't supply enough current for
      a speaker.

??? failure "write_blocks() throws hal::io_error"

    Your function returned the next block too late. Use larger blocks, or do
    less work in the function.

[dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5dac16E
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[scale]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4I0EN3hal5scaleE
[stream_dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_dac16E
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
