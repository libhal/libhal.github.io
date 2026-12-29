# 🆕 Add a Cortex-M Chip

libhal supports Arm Cortex-M microcontrollers through
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu). This page is an
overview of what it takes to add a new chip. The full guide is in the
repository, next to the code that it describes:

[📖 Read the full guide](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/ADDING_A_CHIP.md){ .md-button .md-button--primary }

## ⏱️ How long does it take?

Adding a new family of chips by hand can take a full day of work. A large
language model (LLM) can make it faster. Most of the time goes into design
decisions: how your chip's power, claims, pins and DMA should work. Much of the
rest is already provided.

If a similar chip is already supported, such as another STM32F1, only the first
two steps may be required.

Please [open an issue](https://github.com/libhal/libhal-arm-mcu/issues) before
you start, so that other contributors don't work on the same chip.

## 🧰 What you need

- **The datasheet and the reference manual** of the chip, from its vendor
- **A board** with the chip, and a way to flash programs onto it
- **A debugger**, which is highly recommended. See [Debugging
  Firmware](../../user_guide/debugging.md).

## 🪜 The steps

A 🏁 marks a milestone, where something new works:

1. **A Conan profile**, which selects the chip
2. **A linker script**, which specifies the chip's memory
3. **Your first program**<br>
   🏁 You can flash and debug a program.
4. **Lists of the chip's peripherals and interrupts**<br>
   🏁 The `blinker` demo runs, without a real LED.
5. **Power, claims and pins**, which every driver depends on<br>
   🏁 The LED blinks.
6. **The clocks**, which let the chip run at its full speed
7. **Drivers** for the chip's peripherals<br>
   🏁 Programs print text. After that, each driver makes another demo work.

[Driver Guidelines](../driver_guidelines.md) has the rules for the drivers,
including [how to use DMA](../driver_guidelines.md#drivers-that-use-dma).
