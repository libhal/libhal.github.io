# 🆕 Add a Cortex-M Chip

This page explains how to add support for a new Arm Cortex-M microcontroller to
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu). It uses the STM32F1
as its example, which is the first family that libhal 5 supports.

!!! note "This is the largest kind of contribution"

    Adding a new family of chips takes several days. If a similar chip is
    already supported, such as another STM32F1, only the first two steps may be
    required.

    Please open an issue in
    [libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu/issues) before you
    start, so that other contributors don't work on the same chip.

## 📖 Get ready

You need two documents from the vendor of the chip:

- The **datasheet** describes the pins, the memory sizes and the electrical
  characteristics.
- The **reference manual** describes every register. For the STM32F1, it's
  RM0008.

You also need a board with the chip, and a way to flash programs onto it. A
debugger is highly recommended. See [Debugging
Firmware](../../user_guide/debugging.md).

The process consists of the following steps. After step 4, the chip can run a
program that blinks an LED:

| Step | What you add |
| --- | --- |
| 1 | A Conan profile, which selects the chip |
| 2 | A linker script, which specifies the chip's memory |
| 3 | Lists of the chip's peripherals and interrupts |
| 4 | Power, claims and pins |
| 5 | The clocks |
| 6 | Drivers for the chip's peripherals |
| 7 | The demos, which test the drivers |

## 1️⃣ The Conan profile

A profile contains the settings that Conan uses to build for a chip. The
profiles are in the `profiles/hal/mcu/` directory of
[conan-config2](https://github.com/libhal/conan-config2).

First, create a file for the family, which contains the settings that all of its
chips have in common. For example, this is `stm32f1`:

```ini
[settings]
build_type=MinSizeRel
os=baremetal
arch=cortex-m3
libc=custom

[options]
*:platform={{ platform }}
```

Set `arch` to your chip's processor, such as `cortex-m0plus` or `cortex-m4f`.
The `f` indicates that the processor has floating-point hardware.

Then, create a file for each chip. For example, this is `stm32f103c8`:

```jinja
{% set platform = "stm32f103c8" %}
{% include "stm32f1" %}
```

## 2️⃣ The linker script

The linker places the code and data of a program in memory, so it requires the
addresses and sizes of the chip's memory. The linker scripts are in
`v2/linker_scripts/`. For example, this is `stm32f10xx8.ld`:

```text
__libhal_flash = 0x08000000;
__libhal_flash_size = 64K;
__libhal_ram = 0x20000000;
__libhal_ram_size = 20K;
__libhal_stack_size = 1K;
```

The addresses and sizes of the flash memory and RAM are listed in the memory map
chapter of the datasheet. The remaining parts of the script are provided by
libhal.

If the file has the same name as the platform, it's selected automatically.
Chips with the same memory can share a file, which requires a rule for the
family in `_resolve_linker_script()` in `v2/conanfile.py`. The `xx` in
`stm32f10xx8` represents the parts of the name that don't affect the memory.

## 3️⃣ Peripherals and interrupts

Each family has its own directory in `v2/modules/`, and its own namespace, such
as `hal::stm32f1`. Start with `constants.cppm`, which contains two lists.

**`peripheral`** contains a number for each peripheral of the chip. For example,
this is a part of the list for the STM32F1:

```cpp
export enum class peripheral : u8
{
  dma1 = ahb_bus + 0,
  timer2 = apb1_bus + 0,
  timer3 = apb1_bus + 1,
  gpio_a = apb2_bus + 2,
  // ...
};
```

These numbers are derived from the registers that enable the peripherals, which
have one bit for each peripheral. Each number encodes the register and the bit,
so that a single function can enable any peripheral. These registers are called
"clock enable" registers in the reference manual.

**`irq`** contains a number for each interrupt. The numbers are listed in the
**vector table**, in the **NVIC** chapter of the reference manual. For example,
the list for the STM32F1 starts like this:

```cpp
export enum class irq : cortex_m::irq_t
{
  window_watchdog = 0,
  pvd = 1,
  tamper = 2,
  // ...
  max,
};
```

The list must end with `max`, which determines the size of the interrupt table.

## 4️⃣ Power, claims and pins

Every driver depends on the following modules:

- **Power** (`power.cppm`): `power_on()`, `power_off()` and `reset_peripheral()`
  for any `peripheral`.
- **Claims** (`claim.cppm`): tracks which peripherals and pins are in use, so
  that the constructor of a second driver throws `hal::device_or_resource_busy`.
  See [Claimed hardware](../driver_guidelines.md#claimed-hardware).
- **Pins** (`pin.cppm`): configures a pin as an input, an output, or one of its
  alternate functions, such as the TX pin of a UART.
- **`output_pin` and `input_pin`** (`gpio.cppm`): the first two drivers.

These modules are sufficient to blink an LED. The clocks don't have to be
configured for this, because the chip starts with a slow internal clock.

## 5️⃣ The clocks

Many drivers require the clock frequency of their peripheral. For example, a
UART driver uses it to calculate the baud rate.

Implement two functions in `clock.cppm`:

- **`configure_clocks()`** applies the settings of the clock tree, which is
  shown in a diagram in the reference manual.
- **`frequency(peripheral)`** returns the clock frequency of a peripheral. It
  should calculate the frequency from the registers, so that the result is
  always correct.

!!! warning "Configure the flash memory first"

    Flash memory is often slower than the processor. Before the clock frequency
    is increased, configure the number of cycles that the processor waits for
    the flash memory (**wait states**). Otherwise, the processor reads incorrect
    instructions, which causes unpredictable crashes.

## 6️⃣ The drivers

The following order is recommended, because the earlier drivers are useful for
testing the later ones:

1. **UART**, which allows programs to print text
2. **Timers**, including PWM
3. **I2C and SPI**
4. **ADC**
5. **DMA**, which can then be used in the previous drivers
6. **CAN, USB and the others**

[Writing a Driver](../writing_a_driver.md) and
[Driver Guidelines](../driver_guidelines.md) explain how to write these drivers.

**Reuse existing drivers where possible.** Vendors often use the same peripheral
in many chips. The code that all STM32 chips have in common is in
`v2/modules/stm32_generic/`. If your chip is an STM32, it may already support
many of the peripherals.

The following features are the same for every Cortex-M processor, and are
already provided in `hal::cortex_m`:

| Feature | Name |
| --- | --- |
| Interrupts | `initialize_interrupts()`, `enable_interrupt()` |
| A timer | `systick_timer` |
| A clock, on a Cortex-M3 or later | `dwt_counter` |
| Waiting | `wfi_waiter` |
| Restarting the chip | `reset()` |

### Drivers that use DMA

[DMA](../../education/dma.md) transfers data without using the processor.

The DMA chapter of the chip's reference manual contains the information that a
DMA driver requires:

1. The number of channels, and the peripherals that each channel supports
2. The registers for the source, the destination and the length
3. The supported sizes of each value, which are often 8, 16 and 32 bits
4. Support for **circular** mode, in which a transfer restarts at the beginning
   automatically. A `hal::serial` driver uses this mode to receive data.
5. The interrupts for completed and failed transfers

Implement a class that claims a channel in its constructor, and releases it in
its destructor. [`hal::stm32f1::dma_channel`][dma_channel] is a good example
([source](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/stm32f1/dma.cppm)).

For example, here is how a driver uses this class to transmit a buffer, and wait
until the transfer is complete:

```cpp
void my_driver::send(std::span<hal::byte const> p_data)
{
  hal::notifier::scope operation(m_notifier,
                                 [this]() noexcept { m_dma.stop(); });

  m_dma.transmit(m_registers->data, p_data, m_notifier);

  while (m_dma.remaining() != 0) {
    if (m_dma.failed()) {
      throw hal::io_error(this);
    }
    if (not operation.block_for(10ms)) {
      throw hal::timed_out(this);
    }
  }
}
```

- **The memory must remain valid until the transfer is complete.** The DMA
  controller continues to access the memory even if the buffer has been
  destroyed, which can corrupt other data. In this example, the `scope` stops
  the transfer if an exception is thrown, which prevents this.
- **Only claim a channel for the duration of a transfer.** `try_claim()` returns
  `std::nullopt` if the channel is in use, so that the driver can transfer the
  bytes without DMA instead. A driver should only keep its channel if data can
  arrive at any time.
- **Check the maximum length of a transfer.** Every chip has a limit. For
  example, one transfer of an STM32F1 can move up to 65,535 values.

??? question "Does DMA work with the processor's cache?"

    Many small microcontrollers, such as the STM32F1, have no cache, so this
    isn't an issue. Larger processors, such as the Cortex-M7, store copies of
    the memory in a cache, which the DMA controller can't access. A driver for
    these processors has to write the cache back to memory before it transmits,
    and invalidate the cache after it receives.

## 7️⃣ Test it with the demos

The demos in `v2/demos/` run on every supported chip. Each chip has a file in
`demos/platforms/` that initializes the chip, and creates the drivers that the
demos use. Copy `stm32f103c8.cpp`, and adapt it to your board.

These commands build all of the demos for your chip:

```bash
conan create v2 -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP --version latest --build=missing
conan build v2/demos -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP
```

Start with `blinker`, followed by `uart`, and then the demo for each of your
drivers.

??? failure "The demo builds, but doesn't run"

    Check the following:

    1. The program is at the correct address. Compare the linker script with the
       datasheet.
    2. The interrupts are initialized. `initialize_interrupts()` must be the
       first function that your platform calls.
    3. The clocks are configured correctly. To verify this, remove the call to
       `configure_clocks()`, which leaves the chip on its internal clock.

    A debugger shows where the program stops, which is usually the fastest way
    to find the cause.

## 📬 Share it

Open a separate pull request for each step, instead of a single large one at the
end. Small pull requests are faster to review, and allow problems to be found
early.

Describe the board that you used, and the tests that you performed. If a driver
wasn't tested on hardware, add a warning to its documentation, and open an issue
for the missing test.

[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
