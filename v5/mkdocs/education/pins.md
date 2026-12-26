# Finding Your Pins

Before you connect something to your chip, you need to know two things: which of
its pins can do the job, and where those pins are on your board.

## 🔎 **Peripheral Pins:** Which pins can I use?

A **peripheral** is a part of the chip that does a certain job, such as
measuring a voltage. Inside the chip, most peripherals are only connected to a
few of the pins. So it depends on what you want to use:

| Peripheral | Which pins you can use |
| --- | --- |
| [GPIO](gpio.md) | Any pin |
| [ADC](adc.md), [PWM](pwm.md), [CAN](canbus.md) | You choose from a list |
| UART, [SPI](spi.md), [I2C](i2c.md) | Each one usually has its own fixed pins |

You can see this in your code. For example, this is how it looks on an
STM32F103:

```cpp
// GPIO: any pin
hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });

// ADC: a pin from the list
hal::stm32f1::adc::channel knob(adc1, hal::stm32f1::adc_pins::pb0);

// SPI: spi1 always uses the same pins, so you don't name them
hal::stm32f1::spi spi(hal::stm32f1::peripheral::spi1);
```

**Look up the pins of your chip in the API docs.** Each family of chips has a
page that lists the pins of every peripheral:

- [STM32F1](https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/peripheral_pins.html)

??? question "Why not look in the chip's datasheet?"

    A datasheet lists every pin that the chip can use. Our drivers don't support
    all of them, so your code could use other pins than the ones that you
    connected. The page in the API docs only lists the pins that the drivers
    support.

    If you need a pin that isn't there, open an issue in the library that has
    the driver.

## 🗺️ **Pinout:** Where is that pin on my board?

PB4 is the chip's name for a pin: pin 4 of port B. Boards often have another
name printed next to it, such as D2. A **pinout** is a picture of the board that
shows both names. This is the pinout of a made-up board:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/board-pinout.svg"
</figure>

So if your code uses PB4, you connect your wire to the pin that says D2.

To find the pinout of your board, search for the board's name and "pinout". Use
the one from the company that makes the board if you can. Boards that look the
same can have different pins.

The pinout often shows which pins are already connected to something on the
board, such as its LED. Choose other pins if you can.

## 📦 **Board Libraries:** Using the names on the board

If there's a libhal library for your board, you don't have to look up any pins.
Its functions have the names that are printed on the board. For example,
`libhal-micromod` is for SparkFun's MicroMod boards:

```cpp
hal::micromod::initialize_platform();

auto led = hal::micromod::led();
auto knob = hal::micromod::a0();
```

[Ecosystem Organization](../contributor_guide/organization.md) lists all of the
libraries.

## 🚦 **Claimed Pins:** When two drivers want the same pin

A pin can only do one job at a time. The first driver that uses a pin claims it.
If another driver needs the same one, its constructor throws
`hal::device_or_resource_busy`.

This can be surprising if you didn't name the pin yourself, because it's one of
a driver's fixed pins. Look up the pins of both drivers, and then use another
pin or another peripheral.
