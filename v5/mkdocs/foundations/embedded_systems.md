# What are Embedded Systems?

An embedded system is a computer that's built into another device and controls
it. This page explains how these computers differ from a laptop or a phone, and
how your program gets onto one.

## 🫖 **Embedded System:** A computer inside a device

Most computers don't look like one. A microwave, a game controller, an electric
toothbrush and a drone each contain at least one, and a modern car contains
dozens. Each of them runs a program that was made for this device.

For example, this electric kettle contains a small computer that heats the water
to a certain temperature:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/embedded-kettle.svg"
</figure>

Most embedded systems repeat the same three steps for as long as they run:

1. **Read the inputs.** The kettle has a button and a temperature sensor. A
   **sensor** converts something physical, such as a temperature, to a signal
   that the computer can read.
2. **Decide what to do.** The program compares the temperature of the water with
   the temperature that it should have.
3. **Set the outputs.** The kettle has a heater and a light. A part that changes
   something in the physical world, such as a heater or a motor, is called an
   [**actuator**](../hardware/actuators.md).

## 🔬 **Microcontroller:** A computer on a single chip

The computer in an embedded system is usually a **microcontroller**, which is
abbreviated as MCU. It's a single chip that contains a processor, memory, and
circuits that control other parts, which are called **peripherals**.
[Microcontroller Architecture](architecture.md) explains what each of them does.

A microcontroller is much slower than a laptop, and has much less memory. For
example, this is how an STM32F103C8 compares to a typical laptop:

| | STM32F103C8 | Laptop |
| --- | --- | --- |
| Speed of the processor | 72 MHz | About 4,000 MHz |
| Memory for variables (RAM) | 20 KB | 16 GB, about 800,000 times as much |
| Storage for programs (ROM) | 64 KB | 512 GB, about 8 million times as much |

This is enough for most devices, because their programs are small. The
application from [Getting Started](../getting_started.md) uses about 19 KB of
ROM and less than 3 KB of RAM. ROM stands for **read-only memory**, because a
program usually only reads it.

A microcontroller needs a few other parts to work, such as a power supply and
capacitors. A **development board** contains the microcontroller together with
these parts, and has connectors for its pins, so you can use it without
soldering a chip.

??? question "Is a Raspberry Pi a microcontroller?"

    Most models aren't. For example, a Raspberry Pi 5 is a **single-board
    computer**. It runs an operating system, such as Linux, and has gigabytes of
    RAM. The Raspberry Pi Pico is a development board with a microcontroller.

    Single-board computers are also used in embedded systems, usually for work
    that a microcontroller is too slow for, such as recognizing objects in the
    images of a camera.

## 🔁 **Main Loop:** A program that never ends

An application on a laptop ends when you close it. The program of an embedded
system starts when the device gets power, and runs until the power is
disconnected. This is why it contains a loop that never ends.

This is the program for the kettle. Each pass of the loop performs the three
steps from above:

```cpp
void run_kettle(hal::input_pin& p_button,
                hal::temperature_sensor& p_water,
                hal::output_pin& p_heater,
                hal::output_pin& p_light)
{
  using namespace std::chrono_literals;

  // For green tea
  constexpr hal::nanokelvin target = hal::celsius(80);

  bool heating = false;

  while (true) {
    // 1. Read the inputs
    bool const pressed = p_button.level();
    hal::nanokelvin const temperature = p_water.read();

    // 2. Decide what to do
    if (temperature >= target) {
      heating = false;
    } else if (pressed) {
      heating = true;
    }

    // 3. Set the outputs
    p_heater.level(heating);
    p_light.level(heating);

    hal::sleep_for(10ms);
  }
}
```

The program doesn't mention which microcontroller or which temperature sensor
the kettle has. [`hal::input_pin`][input_pin],
[`hal::temperature_sensor`][temperature_sensor] and
[`hal::output_pin`][output_pin] are **interfaces**, which only describe what the
hardware can do. [Fundamentals of libhal](../user_guide/fundamentals.md)
explains how to connect them to real hardware.

## ⚖️ **Constraints:** What's different from other programs

- **There is usually no operating system.** On a laptop, the operating system
  starts your program, shares the processor between all programs, and stops a
  program that crashes. On a microcontroller, your program is the only one, and
  it starts as soon as the chip has power.
- **Memory is limited.** A list of 10,000 numbers with 2 bytes each fills all of
  the 20 KB of RAM in the table above. You have to know how much memory your
  program needs, and [Memory](architecture.md#memory-rom-and-ram) explains
  where it goes.
- **The program has to handle failures by itself.** Nobody is there to read an
  error message and restart it. If the wire of the kettle's temperature sensor
  breaks, the program has to turn off the heater. The code above doesn't do this
  yet. [Errors](../user_guide/fundamentals.md#errors) shows how, using an oven.
- **Many devices run on a battery.** A processor uses much less power while it
  sleeps, so a program should let it sleep whenever there is nothing to do. In
  the kettle's program, this happens in [`hal::sleep_for()`][sleep_for]. [How
  Waiting Works](../user_guide/waiting.md) explains the options.

### **Real Time:** When a response can't be late

Some devices have to respond to an event within a certain time, which is called
a **deadline**. For example, an airbag that inflates one second after the crash
doesn't protect anyone, even though the program made the right decision. A
system that has to meet its deadlines is called a **real-time** system.

Real-time doesn't mean that a program is fast. It means that the longest time
that it can take is known, and is shorter than the deadline.

A laptop is fast, but its operating system can pause your program at any time to
run another one. This is why many robots contain both. A computer processes the
images of the camera, and a microcontroller controls the motors, because they
need a new command at a constant rate.

### **Scheduler:** Doing several things at once

A program can be split into several **threads**, which are parts that run
independently of each other. For example, one thread controls the motors of a
robot while another one reads its sensors. The processor can only run one thread
at a time, so a **scheduler** switches between them. FreeRTOS is a common
scheduler for microcontrollers.

A scheduler is a library. You build it into your program, like any other
library, and your program starts it. Many small programs, such as the kettle's,
don't need one. [Schedulers](../user_guide/schedulers.md) explains when you need
one, and how to use FreeRTOS with libhal.

??? question "Is FreeRTOS an operating system like Windows or Linux?"

    No, even though RTOS stands for **real-time operating system**. FreeRTOS
    switches between the threads of your program, and has tools that let them
    work together, such as locks and queues. It has no desktop or apps, and it
    doesn't install or start other programs. Your program and FreeRTOS are a
    single piece of firmware.

    Some RTOSes, such as Zephyr, also contain drivers and a file system. They're
    still built into the same firmware as your program.

## 💾 **Firmware:** Getting your program onto the chip

The program of an embedded system is called **firmware**. A microcontroller is
too small to run a compiler, so you write and build the program on your
computer:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/embedded-firmware.svg"
</figure>

1. **Build the program.** The compiler translates your C++ code to instructions
   for the microcontroller. This is called **cross-compiling**, because the
   program can't run on the computer that compiled it.
2. **Copy it to the ROM.** This is called **flashing**, because the ROM of most
   microcontrollers is **flash memory**. It keeps its contents without power,
   like the storage of a laptop. The cable is connected to the board directly,
   or to a debugger.
3. **Run it.** The microcontroller starts the program when it gets power, and
   when you press the reset button of the board. It doesn't need your computer
   anymore.

A microcontroller usually has no screen. To find out what your program does, it
can send text to your computer over [UART](../hardware/uart.md). You can also
use a [debugger](../user_guide/debugging.md), which pauses the program and shows
its variables.

[Build and flash your first program](../getting_started.md){ .md-button .md-button--primary }

## 🧭 **Next Steps:** What to learn next

These pages explain the basics that the rest of the documentation uses:

1. [Microcontroller Architecture](architecture.md) explains what's inside the
   chip and how it runs your program.
2. [Electrical Basics](electrical_basics.md) explains voltage and current, and
   how to connect parts to a microcontroller without damaging them.
3. [GPIO](../hardware/gpio.md) shows how to read a button and turn on an LED.

[input_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal9input_pinE
[output_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal10output_pinE
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
[temperature_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal18temperature_sensorE
