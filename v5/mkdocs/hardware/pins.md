# Finding Your Pins

To connect a device to your chip, you need to know which pins the peripheral
supports, and where those pins are located on your board. This page explains how
to find both.

## 🔎 **Peripheral Pins:** Finding the pins that a peripheral supports

A **peripheral** is a part of the chip that performs a certain function, such as
measuring a voltage. Most peripherals are only connected to a few of the chip's
pins, so the available pins depend on the peripheral:

| Peripheral | Available pins |
| --- | --- |
| [GPIO](gpio.md) | Usually all pins |
| [ADC](adc.md), [PWM](pwm.md), [CAN](can.md) | Selected from a list of supported pins |
| [UART](uart.md), [SPI](spi.md), [I2C](i2c.md) | Usually fixed for each peripheral |

For example, here is how the pins are specified for the drivers of an STM32F103:

```cpp
// GPIO: usually supports every pin
hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });

// ADC: selected from a list of pins
hal::stm32f1::adc::channel knob(adc1, hal::stm32f1::adc_pins::pb0);

// SPI: spi1 has fixed pins, so they aren't specified
hal::stm32f1::dma_spi spi(hal::stm32f1::peripheral::spi1);
```

The pins that each driver supports are listed in the API docs. Each family of
chips has a page for them:

- [STM32F1](https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/peripheral_pins.html)

??? question "Why not use the datasheet of the chip?"

    A datasheet lists every pin that the chip supports, but the drivers don't
    support all of them. If a device is connected to a pin that the driver
    doesn't use, it doesn't work. The page in the API docs only lists the pins
    that the drivers support.

    If your project requires a pin that isn't listed, open an issue in the
    library that provides the driver.

## 🗺️ **Pinout:** Locating a pin on your board

Every pin has a name on the chip, such as PB4, which is pin 4 of port B. Boards
often have a different name printed next to the pin, such as D2. A **pinout** is
a diagram of the board that shows both names. For example, this is the pinout of
a fictional board:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/board-pinout.svg"
</figure>

If your code uses PB4, the wire is connected to the pin labeled D2 on this
board.

To find the pinout of your board, search for the name of the board and "pinout".
If possible, use the pinout from the manufacturer of the board, because boards
that look the same can have different pins.

The pinout often also shows which pins are already connected to a component of
the board, such as an LED. Avoid using these pins for other purposes.

## 📦 **Board Libraries:** Using the pin names of the board

If libhal has a library for your board, you don't need to look up the pins,
because the functions of the library use the names of the board. For example,
`libhal-micromod` supports SparkFun's MicroMod boards:

```cpp
hal::micromod::initialize_platform();

auto led = hal::micromod::led();
auto knob = hal::micromod::a0();
```

All of the libraries are listed in [Ecosystem
Organization](../contributor_guide/ecosystem.md). If there isn't one for your
board, you can [create one](../contributor_guide/board_library.md).

## 🚦 **Claimed Pins:** When two drivers use the same pin

A pin can only be used by one driver at a time. The constructor of a driver
claims its pins. If a pin is already claimed by another driver, the constructor
throws `hal::device_or_resource_busy`.

This can also happen with a pin that isn't specified in your code, because some
drivers have fixed pins. To resolve the conflict, look up the pins of both
drivers, and use a different pin or peripheral.
