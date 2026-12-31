# 🔌 Hardware

A program on a laptop shows its results on a screen. A program on a
microcontroller can move a robot. It does this with **peripherals**, which are
the parts of the chip that connect your program to the world around it. Each
page explains one of them, or the devices that you connect to it: how it works,
how to use it with libhal, and what to check when something goes wrong.

<figure style="width: 100%; max-width: 640px">
--8<-- "assets/hardware-overview.svg"
</figure>

You don't have to read the pages in order. Start with [GPIO](gpio.md), and then
choose what your project needs. If terms such as voltage and ground are new to
you, read [Foundations](../foundations/index.md) first.

## 📍 Pins and signals

<div class="grid cards" markdown>

- **[GPIO](gpio.md)**

    Turn on an LED, or read a button. **Start here.**

- **[Finding Your Pins](pins.md)**

    Find out where to connect a device.

- **[PWM](pwm.md)**

    Dim an LED, set the speed of a motor, or move a servo.

- **[ADC](adc.md)**

    Measure a voltage, such as the position of a knob.

- **[DAC](dac.md)**

    Output a voltage, or play a sound.

- **[Timers & Counters](timers_and_counters.md)**

    Measure time, run code at a certain time, or count the turns of a wheel.

</div>

## 💬 Communication

<div class="grid cards" markdown>

- **[UART](uart.md)**

    Print text on your computer, or talk to a GPS receiver.

- **[I2C](i2c.md)**

    Connect many sensors with only two wires.

- **[SPI](spi.md)**

    Move a lot of data quickly, such as to a display or an SD card.

- **[CAN Bus](can.md)**

    Connect the parts of a car or a robot, even with a lot of electrical noise.

- **[DMA](dma.md)**

    Transfer data while the processor does something else.

</div>

## 🤖 Devices

<div class="grid cards" markdown>

- **[Sensors](sensors.md)**

    Measure the world, and know how much you can trust the result.

- **[Actuators](actuators.md)**

    Move something, and stop it safely.

</div>
