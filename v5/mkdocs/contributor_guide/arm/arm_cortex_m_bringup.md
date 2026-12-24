# 🆕 Add a Cortex-M Chip

This page shows how to add support for a new Arm Cortex-M microcontroller to
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu). The STM32F1 is the
example, because it's the first family that works with libhal 5.

!!! note "This is the largest kind of contribution"

    A new chip takes days, not hours. If a similar one is already supported,
    such as another STM32F1, you may only need the first two steps.

    Please open an issue in
    [libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu/issues) before you
    start, so that nobody else does the same work.

## 📖 Get ready

You need two documents from the chip's vendor:

- The **datasheet** has the pins, the memory sizes and the electrical limits.
- The **reference manual** describes every register. For the STM32F1, it's
  RM0008.

You also need a board with the chip, and a way to put programs on it. A debugger
helps a lot. See [Debugging Firmware](../../user_guide/debugging.md).

These are the steps. After step 4, you can blink an LED:

| Step | What you add |
| --- | --- |
| 1 | A Conan profile, so that people can choose the chip |
| 2 | A linker script, which says how much memory it has |
| 3 | Lists of its peripherals and interrupts |
| 4 | Power, claims and pins |
| 5 | The clocks |
| 6 | Drivers for its peripherals |
| 7 | The demos, to test everything |

## 1️⃣ The Conan profile

A profile tells Conan what to build for. They're in
[conan-config2](https://github.com/libhal/conan-config2), in
`profiles/hal/mcu/`.

First, one file for the family, which has everything that its chips share. This
is `stm32f1`:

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
The `f` means that it can calculate with floating-point numbers in hardware.

Then a small file for each chip. This is `stm32f103c8`:

```jinja
{% set platform = "stm32f103c8" %}
{% include "stm32f1" %}
```

## 2️⃣ The linker script

The linker puts your program together, and has to know how much memory there is.
The scripts are in `v2/linker_scripts/`. This is `stm32f10xx8.ld`:

```text
__libhal_flash = 0x08000000;
__libhal_flash_size = 64K;
__libhal_ram = 0x20000000;
__libhal_ram_size = 20K;
__libhal_stack_size = 1K;
```

The first two addresses and sizes are in the datasheet, in the chapter about the
memory map. libhal adds the rest of the script by itself.

If the file has the same name as your platform, it's found automatically. If
several chips have the same memory, they can share one file. Then add a rule for
your family to `_resolve_linker_script()` in `v2/conanfile.py`. The `xx` in
`stm32f10xx8` stands for the parts of the name that don't matter.

## 3️⃣ Peripherals and interrupts

Each family has its own folder in `v2/modules/`, and its own namespace, such as
`hal::stm32f1`. Start with `constants.cppm`, which has two lists.

**`peripheral`** has a number for each part of the chip:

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

The numbers aren't random. A chip has registers that turn its peripherals on,
with one bit for each. If a number says which register and which bit, then one
function can turn on any peripheral. Look for the "clock enable" registers in
the manual.

**`irq`** has a number for each interrupt. Look for the **vector table** in the
manual, in the chapter about the **NVIC**, and copy its numbers:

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

End the list with `max`, because the size of the table depends on it.

## 4️⃣ Power, claims and pins

These are small, but every driver needs them:

- **Power** (`power.cppm`): `power_on()`, `power_off()` and `reset_peripheral()`
  for any `peripheral`.
- **Claims** (`claim.cppm`): remembers which peripherals and pins are in use, so
  that a second driver throws `hal::device_or_resource_busy`. See
  [Claimed hardware](../driver_guidelines.md#claimed-hardware).
- **Pins** (`pin.cppm`): sets a pin to input, output, or one of its special
  uses, such as a UART's TX.
- **`output_pin` and `input_pin`** (`gpio.cppm`): your first two drivers.

Now you can blink an LED, before you've done anything with clocks. A chip starts
with a slow clock of its own, which is enough for that.

## 5️⃣ The clocks

Many drivers need to know how fast their peripheral runs. A UART can't make the
right baud rate without it.

Write two functions in `clock.cppm`:

- **`configure_clocks()`** takes the settings of the whole clock tree, and
  applies them. The manual has a drawing of it.
- **`frequency(peripheral)`** returns how fast a peripheral runs. Read it from
  the registers, so that it's always right.

!!! warning "Slow down the flash memory first"

    Flash memory is often slower than the processor. Before you raise the clock,
    tell the chip how many cycles it has to wait for it (**wait states**).
    Otherwise it reads wrong instructions, and crashes in strange ways.

## 6️⃣ The drivers

Add the peripherals in this order, because each one helps you to test the next:

1. **UART**, so that you can print
2. **Timers**, including PWM
3. **I2C and SPI**
4. **ADC**
5. **DMA**, and then use it in the drivers above
6. **CAN, USB and the others**

[Writing a Driver](../writing_a_driver.md) and
[Driver Guidelines](../driver_guidelines.md) explain how.

**Look for drivers that you can share.** Vendors often use the same peripheral
in many chips. The parts that all STM32 chips have in common are in
`v2/modules/stm32_generic/`. If your chip is an STM32, much of the work may
already be done.

Some things are the same for every Cortex-M, so you don't have to write them.
They are in `hal::cortex_m`:

| What | Name |
| --- | --- |
| Interrupts | `initialize_interrupts()`, `enable_interrupt()` |
| A timer | `systick_timer` |
| A clock, on a Cortex-M3 or later | `dwt_counter` |
| Waiting | `wfi_waiter` |
| Restarting the chip | `reset()` |

### Drivers that use DMA

[DMA](../../education/dma.md) moves data while the processor does something
else.

Look for the "DMA" chapter in your chip's reference manual. These are the
questions to answer:

1. How many channels are there, and which peripherals can use each one?
2. How do you set the source, the destination and the length?
3. How large is each value? It's often 8, 16 or 32 bits.
4. Can it start again from the beginning by itself? This is called **circular**
   mode, and it's what a `hal::serial` needs to receive.
5. Which interrupt tells you that a transfer has ended or failed?

Then write a class that claims a channel in its constructor, and releases it in
its destructor. [`hal::stm32f1::dma_channel`][dma_channel] is a good example
([source](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/stm32f1/dma.cppm)).

This is how a driver uses that class to send a buffer, and wait until it's done:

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

- **The memory must stay valid until the transfer ends.** DMA doesn't know if
  your buffer still exists, and would write over whatever is there now. The
  `scope` stops the transfer if an exception is thrown, so that can't happen
  here.
- **Claim a channel only for as long as you need it.** `try_claim()` returns
  nothing if the channel is taken, so that your driver can move the bytes itself
  instead. Only keep a channel if data can arrive at any time.
- **Check the longest transfer.** Every chip has a limit. For example, one
  transfer of an STM32F1 can move up to 65,535 values.

??? question "Does DMA work with the processor's cache?"

    Many small microcontrollers, such as the STM32F1, have no cache, so you
    don't have to think about it there. Larger processors, such as a Cortex-M7,
    keep copies of the memory in one. DMA doesn't see those copies. So a driver
    has to write them back before it sends, and throw them away after it
    receives.

## 7️⃣ Test it with the demos

The demos in `v2/demos/` run on every supported chip. Each chip has a file in
`demos/platforms/` that sets it up, and creates the drivers that the demos ask
for. Copy `stm32f103c8.cpp`, and change it for your board.

This builds all of them for your chip:

```bash
conan create v2 -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP --version latest --build=missing
conan build v2/demos -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP
```

Start with `blinker`, then `uart`, and then the demo for each driver that you
write.

??? failure "It builds, but nothing happens"

    Check these in order:

    1. The program is at the right address. Compare the linker script with the
       datasheet.
    2. Interrupts are set up. `initialize_interrupts()` must be the first thing
       that your platform calls.
    3. The clocks are right. Remove `configure_clocks()`, and try again with the
       clock that the chip starts with.

    A debugger shows you where the program stops, which is usually the fastest
    way to find out.

## 📬 Share it

Open one pull request for each step, instead of one large one at the end. Small
ones are much faster to review, and you find out early if something should be
different.

Say which board you used, and what you tested on it. If you couldn't test a
driver, add a warning to its documentation, and open an issue for it.

[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
