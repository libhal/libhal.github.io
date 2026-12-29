# 🆕 Add a Cortex-M Chip

This page explains how to add support for a new Arm Cortex-M microcontroller to
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu). It uses the STM32F1
as its example, which is the first family that libhal 5 supports.

!!! note "How long does this take?"

    Adding a new family of chips by hand can take a full day of work. A large
    language model (LLM) can make it faster. Most of the time goes into design
    decisions: how your chip's power, claims, pins and DMA should work. Much of
    the rest is already provided, so your first program runs [after two
    steps](#3-your-first-program).

    If a similar chip is already supported, such as another STM32F1, only the
    first two steps may be required.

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

These are the steps. A 🏁 marks a milestone, where something new works:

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

## 1️⃣ The Conan profile

A profile contains the settings that Conan uses to build for a chip. The
profiles are in the `profiles/hal/mcu/` directory of
[conan-config2](https://github.com/libhal/conan-config2).

First, create a file for the family, which contains the settings that all of its
chips have in common. For example, this is `stm32f1`:

```jinja
[settings]
build_type=MinSizeRel
os=baremetal
arch=cortex-m3
libc=custom

[options]
*:platform={{ platform }}
```

Set `arch` to the processor of your chip. These are all of the supported values:

- **Cortex-M0:** `cortex-m0`
- **Cortex-M0+:** `cortex-m0plus`
- **Cortex-M1:** `cortex-m1`
- **Cortex-M3:** `cortex-m3`
- **Cortex-M4:** `cortex-m4`, or `cortex-m4f` with an FPU
- **Cortex-M7:** `cortex-m7`, `cortex-m7f` with a single-precision FPU, or
  `cortex-m7d` with a double-precision FPU
- **Cortex-M23:** `cortex-m23`
- **Cortex-M33:** `cortex-m33`, or `cortex-m33f` with an FPU
- **Cortex-M35P:** `cortex-m35p`, or `cortex-m35pf` with an FPU
- **Cortex-M55:** `cortex-m55`, which doesn't use the FPU yet
- **Cortex-M85:** `cortex-m85`, which doesn't use the FPU yet

Then, create a file for each chip. For example, this is `stm32f103c8`:

```jinja
{% set platform = "stm32f103c8" %}
{% include "stm32f1" %}
```

Conan profiles are
[Jinja](https://jinja.palletsprojects.com/en/stable/templates/) templates, which
Conan renders before it reads the settings:

1. `{% set platform = "stm32f103c8" %}` assigns the name of the chip to the
   variable `platform`.
2. `{% include "stm32f1" %}` inserts the contents of the family's file.
3. `{{ platform }}` in the family's file is replaced with the value of the
   variable, so the last line becomes `*:platform=stm32f103c8`.

The `platform` option tells libhal-arm-mcu which chip the program is for. It's
used to select the linker script and the chip's file in the demos.

If the chips of a family have different processors, `arch` can be a variable as
well. For example, only some chips of the LPC40 family have an FPU, so the
profile of each chip sets `arch`:

- **`cortex-m4`:** LPC4072 and LPC4074
- **`cortex-m4f`:** LPC4076, LPC4078 and LPC4088

Conan's documentation explains [how profiles are
rendered](https://docs.conan.io/2/reference/config_files/profiles.html#profile-rendering).

## 2️⃣ The linker script

The linker script specifies the addresses and sizes of the chip's memory. The
scripts are in `v2/linker_scripts/`. For example, this is `stm32f10xx8.ld`:

```text
__libhal_flash = 0x08000000;
__libhal_flash_size = 64K;
__libhal_ram = 0x20000000;
__libhal_ram_size = 20K;
__libhal_stack_size = 1K;
```

- **The addresses and sizes** of the flash memory and RAM are listed in the
  memory map chapter of the datasheet. If the chip has several separate blocks
  of RAM, use the largest one.
- **The stack size** is the amount of RAM that's reserved for the stack, at the
  end of the RAM. If the program's variables don't leave enough space for it,
  the linker reports an error.

!!! warning "Only one block of flash memory and one block of RAM are supported"

    Many chips have more. For example, the LPC4078 has a block of 64 kB of RAM
    and one of 32 kB, and its script only contains the first one. The linker
    stores all variables and the stack in that block, and never uses the other
    one. A variable with a `[[gnu::section]]` attribute is stored in the first
    block as well, without a warning.

    Applications and drivers can still use the other blocks through their
    address, for example for a heap or a large buffer:

    ```cpp
    // The second block of RAM of the LPC4078
    std::span<hal::byte> const second_ram(
      reinterpret_cast<hal::byte*>(0x2000'0000), 32 * 1024);
    ```

    - **The startup code doesn't initialize this memory**, so its contents are
      unknown at first. On some chips, it also has to be powered on.
    - **The linker can't detect if two parts of a program use the same memory.**
      The application should therefore decide what a block is used for. A driver
      that needs a large buffer should take it as a parameter, instead of using
      a fixed address.

These five values are all you have to write. The other parts are already
provided, and are combined by the linker in this order:

1. **Your script** defines the five values.
2. **`picolibc_llvm.ld`** in libhal-arm-mcu passes them on to picolibc, which is
   the C library that libhal uses. It also reserves the first 64 bytes of the
   flash memory for the interrupt table that the processor uses when it starts.
3. **`picolibcpp.ld`** is part of the LLVM toolchain. It determines where the
   code, the constants, the variables and the thread-local variables are stored.

[picolibc](https://github.com/picolibc/picolibc) also provides the startup code.
It copies the initial values of the variables from the flash memory to the RAM,
sets the other variables to zero, calls the constructors of global objects, and
then calls `main()`. You don't have to write startup code for a new chip.

??? question "How is the linker script selected?"

    The build passes your script and `picolibc_llvm.ld` to the linker
    automatically. If your script has the same name as the platform, such as
    `lpc4078.ld`, nothing else is required.

    Chips with the same memory can share a file. This requires a rule for the
    family in `_resolve_linker_script()` in `v2/conanfile.py`. For example, the
    rule for the STM32F1 replaces two characters of the name with `x`, because
    they don't affect the memory. The STM32F103C8 and the STM32F103R8 therefore
    both use `stm32f10xx8.ld`.

??? question "What if the chip needs other data in its flash memory?"

    Some chips expect more than the interrupt table at the start of the flash
    memory. For example, the RP2040 expects a small bootloader in the first 256
    bytes. The provided scripts don't support this yet, so please describe it in
    your issue.

??? question "Can an application use its own linker script?"

    Yes. Set the option `use_default_linker_script` of libhal-arm-mcu to
    `False`, and pass your script to the linker with `-T`. It then replaces all
    three scripts above, so it can also store variables in several blocks of
    memory.

    Start with a copy of `picolibcpp.ld`, because the startup code requires the
    symbols that it defines.

## 3️⃣ Your first program

The demos in `v2/demos/` run on every supported chip. Each chip has a file in
`demos/platforms/` with two parts:

- **`initialize_platform()`** prepares the chip. Leave it empty for now.
- **The functions in `resources`** return the drivers that the demos use.
  They're declared in `resource_list.cppm`. You don't have any drivers yet, so
  these functions throw an exception.

Create the file for your chip, such as `demos/platforms/lpc4078.cpp`:

```cpp
module arm_mcu_demos;

import std;

import hal;
import hal.arm_mcu.cortex_m;

namespace resources {
hal::static_ref<hal::serial> console()
{
  // When a program ends, main.cpp prints a message to the console. If this
  // function threw an exception, it would be called over and over again.
  while (true) {
  }
}

hal::static_ref<hal::output_pin> status_led()
{
  throw hal::operation_not_supported(nullptr);
}

// ... all other functions in resource_list.cppm
}  // namespace resources

void initialize_platform()
{
}
```

These commands build all of the demos for your chip:

```bash
conan create v2 -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP --version latest --build=missing
conan build v2/demos -pr:a hal/tc/llvm-23 -pr hal/mcu/YOUR_CHIP
```

!!! warning "Run `conan create` after every change to the library"

    The demos only work with the version of libhal-arm-mcu that's called
    `latest`. The first command compiles your code, and stores it as `latest` in
    the Conan cache on your computer. The second command builds the demos with
    it.

    If you skip the first command, the demos are built with your previous code,
    or Conan reports that `libhal-arm-mcu/latest` can't be found.

!!! success "🏁 Milestone: you can flash and debug a program"

    Flash the `blank` demo, and set a breakpoint on `main`. If the debugger
    stops there, the profile, the linker script and the startup code work.

    `blank` does nothing, so it ends immediately. If you continue and then pause
    the program, it's in `terminate_handler()` in `main.cpp`, which is waiting
    for `console()`.

??? failure "The demo builds, but doesn't run"

    Check the following:

    1. The program is at the correct address. Compare the linker script with the
       datasheet.
    2. The interrupts are initialized, if your program uses them.
       `initialize_interrupts()` must be the first function that
       `initialize_platform()` calls.
    3. The clocks are configured correctly. To verify this, remove the call to
       `configure_clocks()`, which leaves the chip on its internal clock.

    A debugger shows where the program stops, which is usually the fastest way
    to find the cause.

## 4️⃣ Peripherals and interrupts

Create a directory for the family in `v2/modules/`, and one in `v2/src/`. Name
both after the family, such as `stm32f1` or `lpc40`. The family has its own
namespace with the same name, such as `hal::stm32f1`.

Chips belong to the same family if they share a reference manual and have the
same peripherals. Similar names aren't sufficient. For example, the STM32F411
and the STM32F40x have different reference manuals, so they're separate
families: `stm32f411` and `stm32f40`.

Add each new file to `v2/CMakeLists.txt`. The library contains the code for
every family, so your code also has to compile for the other processors.

Start with `constants.cppm`, which contains two lists: `peripheral` and `irq`.

### The `peripheral` list

`peripheral` is an enum that contains every peripheral of the chip. **The
numbers are chosen on purpose: `power_on()` can determine from each number which
bit enables the peripheral.** This mapping has two advantages:

- **A single function can enable any peripheral by its name**, such as
  `power_on(peripheral::i2c1)`.
- **A small `std::bitset` can track which peripherals are claimed**, with one
  bit for each number.

To create the list for your chip:

1. Find the registers that enable the peripherals in the reference manual.
   They're often called "clock enable" or "power control" registers.
2. Choose how `power_on()` gets from a number to the register and the bit. This
   depends on the chip, because these registers can have very different layouts.
   The examples below show a formula and a table.
3. Assign the numbers. **Start with 0, and keep them compact**, because the
   bitset needs a bit for every number up to the highest one. The bitset can
   have any size, so the number of peripherals doesn't have to be a multiple of
   32.
4. Add the peripherals that have no enable bit at the end.
5. Set `peripheral_count` to the highest number plus one. This is the size of
   the bitset.

!!! example "Example: a formula for the STM32F1"

    The STM32F1 has three of these registers with 32 bits each, one for each of
    its buses: AHB, APB1 and APB2. The number of a peripheral is therefore
    `32 * register + bit`. **This formula and these numbers are only for the
    STM32F1**, so don't copy them:

    ```cpp
    constexpr u32 ahb_bus = 32 * 0;     // Register 0: AHBENR
    constexpr u32 apb1_bus = 32 * 1;    // Register 1: APB1ENR
    constexpr u32 apb2_bus = 32 * 2;    // Register 2: APB2ENR
    constexpr u32 beyond_bus = 32 * 3;  // No enable bit
    constexpr u32 peripheral_count = beyond_bus + 4;

    export enum class peripheral : u8
    {
      dma1 = ahb_bus + 0,
      timer2 = apb1_bus + 0,
      i2c1 = apb1_bus + 21,
      gpio_a = apb2_bus + 2,
      independent_watchdog = beyond_bus + 3,
      // ...
    };
    ```

    For example, `i2c1` is 32 + 21 = 53. `power_on()` divides this number by 32.
    The result is 1, which is the APB1ENR register, and the remainder is 21,
    which is the bit.

    Some numbers are unused, because some bits of the registers are. The STM32F1
    has 100 numbers, so its bitset takes 16 bytes of RAM.

!!! example "Example: a table for the MSPM0"

    On the MSPM0, each peripheral has its own power register, so there's no
    shared register with a bit for each peripheral. A formula based on the
    addresses of the registers would result in very large numbers, and in a very
    large bitset.

    Number the peripherals 0, 1, 2 and so on instead. `power_on()` then uses the
    number as the index of a `constexpr` table, which contains the address of
    each register.

??? question "How do claims use these numbers?"

    `claim()` sets the bit of a peripheral in a `std::bitset`, so that two
    drivers can't use the same peripheral. See [Power, claims and
    pins](#5-power-claims-and-pins).

    A peripheral without an enable bit can be claimed, but it can't be powered
    on or off. One example is the independent watchdog of the STM32F1.

### The `irq` list

`irq` contains a number for each interrupt. The numbers are listed in the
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

### Blink without an LED

`blinker` turns an LED on and off, and waits in between. You can already run it,
because the drivers for waiting work on every Cortex-M processor. Add them to
your platform file:

```cpp
import hal.arm_mcu.my_chip;

void initialize_platform()
{
  using namespace mp_units::si::unit_symbols;

  hal::cortex_m::initialize_interrupts<hal::my_chip::irq::max>();

  // The frequency of the processor after a reset
  static hal::cortex_m::systick_timer timer(12 * MHz);
  static hal::cortex_m::wfi_waiter waiter(timer);
}
```

The clocks don't have to be configured, because the chip starts with an internal
clock. Its frequency is in the reference manual.

You don't have a driver for the LED yet, so use an **inert** pin, which only
remembers its level:

```cpp
class inert_output_pin final : public hal::output_pin
{
  void driver_configure(hal::pin_settings const&) override
  {
  }

  bool driver_level() override
  {
    return m_level;
  }

  void driver_level(bool p_high) override
  {
    m_level = p_high;
  }

  bool m_level = false;
};

hal::static_ref<hal::output_pin> resources::status_led()
{
  static inert_output_pin led;
  return led;
}
```

!!! success "🏁 Milestone: `blinker` runs"

    Set a breakpoint on the line with `m_level = p_high;`. The debugger should
    stop there again and again, first after half a second, and then after two
    seconds. Interrupts, the timer and `hal::sleep_for()` now work.

    If the times are wrong, the frequency of `systick_timer` is wrong.

## 5️⃣ Power, claims and pins

Every driver depends on the following modules:

- **Power** (`power.cppm`): `power_on()`, `power_off()` and `reset_peripheral()`
  for any `peripheral`.
- **Claims** (`claim.cppm`): tracks which peripherals and pins are in use, so
  that the constructor of a second driver throws `hal::device_or_resource_busy`.
  See [Claimed hardware](../driver_guidelines.md#claimed-hardware).
- **Pins** (`pin.cppm`): configures a pin as an input, an output, or one of its
  alternate functions, such as the TX pin of a UART.

??? question "Why is there no interface for configuring pins?"

    The settings of a pin are very different on each chip. For example:

    - The STM32F1 has alternate functions, and a maximum output frequency.
    - The LPC40 also has a slew rate, hysteresis, a glitch filter and an
      inverted mode.
    - The nRF52 has several drive strengths, and pins that can wake the chip.

    An interface for all of them would either be very large, or leave out
    settings that some applications need. Each family therefore has its own
    functions and types for its pins. You don't have to support every setting.
    Start with the ones that your drivers require.

### Your first driver: `output_pin`

Once these modules work, write `output_pin` in `gpio.cppm`. Other drivers don't
depend on it, but it's a good first driver, because it's small and shows that
the modules work.

!!! success "🏁 Milestone: the LED blinks"

    Return your `output_pin` from `status_led()`, instead of the inert pin. The
    `blinker` demo now blinks the LED of your board.

## 6️⃣ The clocks

Many drivers require the clock frequency of their peripheral. For example, a
UART driver uses it to calculate the baud rate.

The reference manual contains a diagram of the **clock tree**. It shows how the
clock signals get from the oscillators, through multipliers (**PLLs**) and
dividers, to the processor and the peripherals. Implement three things in
`clock.cppm`:

1. **The `clock_tree` structure**, which describes the settings of this diagram
2. **`configure_clocks(clock_tree)`**, which applies these settings
3. **`frequency(peripheral)`**, which returns the frequency of a peripheral

### The `clock_tree` structure

**Give each part of the diagram its own structure, and nest them in the same way
as in the diagram.** For example, this is a part of the structure for the
STM32F1. Its AHB clock supplies the APB1 and APB2 clocks, and the APB2 clock
supplies the ADC clock:

```cpp
export struct clock_tree
{
  // The frequency of the crystal on the board. 0 means that there is none.
  hal::hertz high_speed_external = 0 * MHz;

  struct pll_t
  {
    bool enable = false;
    pll_source source = pll_source::internal_8mhz_divided_by_2;
    pll_multiply multiply = pll_multiply::multiply_by_2;
  } pll = {};

  system_clock_select system_clock = system_clock_select::high_speed_internal;

  struct ahb_t
  {
    ahb_divider divider = ahb_divider::divide_by_1;

    struct apb1_t  // Up to 36 MHz
    {
      apb_divider divider = apb_divider::divide_by_1;
    } apb1 = {};

    struct apb2_t  // Up to 72 MHz
    {
      apb_divider divider = apb_divider::divide_by_1;

      struct adc_t  // Up to 14 MHz
      {
        adc_divider divider = adc_divider::divide_by_2;
      } adc = {};
    } apb2 = {};
  } ahb = {};
};
```

An application only writes the settings that it changes, and they look like the
diagram:

```cpp
// Processor: 8 MHz crystal * 9 = 72 MHz
// APB1: 72 MHz / 2 = 36 MHz
// ADC: 72 MHz / 6 = 12 MHz
hal::stm32f1::configure_clocks({
  .high_speed_external = 8 * MHz,
  .pll = {
    .enable = true,
    .source = hal::stm32f1::pll_source::high_speed_external,
    .multiply = hal::stm32f1::pll_multiply::multiply_by_9,
  },
  .system_clock = hal::stm32f1::system_clock_select::pll,
  .ahb = {
    .apb1 = { .divider = hal::stm32f1::apb_divider::divide_by_2 },
    .apb2 = { .adc = { .divider = hal::stm32f1::adc_divider::divide_by_6 } },
  },
});
```

- **Use an enum for each source and divider.** An application can then only
  choose options that the chip supports. Use the bits of the register as the
  values, so that `configure_clocks()` doesn't have to convert them.
- **Use the settings after a reset as the default values.** An application that
  changes nothing then gets a configuration that works.
- **Document the maximum frequency of each part**, and other rules, such as the
  exact frequency that USB requires.

The [structure for the STM32F1][stm32f1_clock] and the one for the
[LPC40][lpc40_clock] in the previous version of the library are complete
examples. `configure_clocks()` can also have a different design if that fits
your chip better, but a structure like this works well for most chips.

### Applying the settings

`configure_clocks()` changes the clock that the processor is running on, so the
order is important. **Follow the order in your chip's reference manual.** If the
manual doesn't specify one, we suggest this order, which works for many chips:

1. Switch the processor to the internal oscillator. The other clocks can then be
   changed safely.
2. Turn on the external oscillators, and wait until they're stable. Don't wait
   for the 32.768 kHz crystal of a real-time clock, because it can take several
   seconds to start.
3. Configure the PLLs, turn them on, and wait until they're stable.
4. Configure the dividers, so that no part exceeds its maximum frequency.
5. Configure the **wait states** of the flash memory.
6. Switch the processor to its new clock.

!!! warning "Configure the flash memory before you increase the frequency"

    Flash memory is often slower than the processor. The wait states make the
    processor wait for it.

    If there are too few of them, the processor reads incorrect instructions,
    which causes crashes at seemingly random places.

`frequency()` should calculate its result from the registers, so that it's
always correct, even if `configure_clocks()` was never called. The frequency of
an external crystal isn't in any register, so `configure_clocks()` has to store
it.

Call `configure_clocks()` in your platform file, right after
`initialize_interrupts()`. Then pass the frequency of the processor to
`systick_timer`, instead of the fixed value.

## 7️⃣ The drivers

Each driver has a demo. Return the driver from its function in your platform
file, and run the demo to test it.

**You can write the drivers in any order**, so start with the ones that your
project needs. If you have no preference, we recommend this order:

1. **A UART**, which allows programs to print text. If your board doesn't connect
   the UART to its USB port, connect a USB to serial adapter to the TX and RX
   pins. The UART can receive data with interrupts at first, so it doesn't need
   DMA yet.
2. **DMA**, which makes most of the following drivers more efficient. To test it
   by itself, write a memory copier for the `dma` demo. The UART can then
   receive data without using the processor.
3. **Timers**, including PWM
4. **ADC**, which is usually simple
5. **I2C and SPI**
6. **CAN and the others**
7. **USB**, because it's by far the largest driver. Don't start with it, even if
   USB is the only connector on your board.

!!! success "🏁 Milestone: programs print text"

    Return your UART driver from `console()`, and add
    `hal::cortex_m::connect_stdio(resources::console());` to the end of
    `initialize_platform()`. The `uart` demo and `std::printf()` now work.

    Also return a clock from `clock()`, such as `hal::cortex_m::dwt_counter`. If
    a program ends because of an exception, it now prints where that happened,
    and then blinks the LED.

Implement DMA early, because it affects the design of the drivers that use it.
Support all of the controller's features if that isn't much more work. Features
that no driver uses can still be removed later.

[Writing a Driver](../writing_a_driver.md) and [Driver
Guidelines](../driver_guidelines.md) explain how to write these drivers.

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
| A waiter | `wfi_waiter` |
| Restarting the chip | `reset()` |

### Drivers that use DMA

The [DMA](../../education/dma.md) chapter of the chip's reference manual
contains the information that a DMA driver requires:

- **Channels:** how many there are, and which peripherals each one supports.
- **Registers:** the **source address**, the **destination address**, and the
  **length**, which is the number of values to transfer.
- **Increment and stride:** whether each address increases after every value.
  When a UART transmits a buffer, the source address increases, but the
  destination is always the same data register. Some controllers also support a
  **stride**, which is the distance between two values. For example, a stride of
  2 skips every second value.
- **Value sizes:** often 8, 16 and 32 bits.
- **Endianness:** whether the controller can reverse the byte order of each
  value. This is useful for devices that transmit the most significant byte
  first.
- **Circular mode:** the transfer restarts at the beginning of the buffer
  automatically. A `hal::serial` driver uses this to receive data without using
  the processor. If the controller doesn't support it, restart the transfer in
  the interrupt for completed transfers. This interrupt has to run before the
  next value arrives, or data is lost.
- **Interrupts:** for completed and failed transfers.

Implement a class that claims a channel in its constructor, and releases it in
its destructor. [`hal::stm32f1::dma_channel`][dma_channel] is a good example
([source](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/stm32f1/dma.cppm)).

For example, here is how a driver uses this class to transmit a buffer of any
length:

```cpp
my_driver::my_driver()
  // Claims the channel, or throws hal::device_or_resource_busy
  : m_dma(hal::stm32f1::dma_request::spi1_tx)
{
  // ...
}

void my_driver::send(std::span<hal::byte const> p_data)
{
  hal::notifier::scope operation(
    // Wakes this thread when the DMA interrupt calls its notify() function
    m_notifier,
    // Called at the end of the scope, even if an exception is thrown
    [this]() noexcept { m_dma.stop(); });

  while (not p_data.empty()) {
    // One transfer can move up to 65,535 bytes
    auto const part = p_data.first(
      std::min<std::size_t>(p_data.size(), hal::stm32f1::max_dma_length));

    m_dma.transmit(
      // Destination: the data register, which every byte is written to
      m_registers->data,
      // Source: the bytes to transmit
      part,
      // Notified when the transfer is completed or has failed
      m_notifier);

    // The time limit starts here. It's the expected duration at the current
    // clock rate, with some margin.
    auto limit = operation.start_timeout(2 * transfer_time(part.size()));

    while (m_dma.remaining() != 0) {
      if (m_dma.failed()) {
        throw hal::io_error(this);
      }
      // Blocks until the notification, so this loop doesn't poll. The loop is
      // needed because a notification can also be from an earlier operation.
      // The time limit applies to the whole loop, not to each notification.
      if (not operation.block_until(limit)) {
        throw hal::timed_out(this);
      }
    }

    p_data = p_data.subspan(part.size());
  }
}
```

`transmit()` takes the register by reference, because a register always exists.
A pointer could be null.

- **The memory must remain valid until the transfer is complete.** The DMA
  controller continues to access the memory even if the buffer has been
  destroyed, which can corrupt other data. In this example, the `scope` stops
  the transfer if an exception is thrown, which prevents this.
- **A channel has one owner.** Claim the channels in the constructor of your
  driver, and keep them until the driver is destroyed. If a channel is already
  in use, the constructor throws `hal::device_or_resource_busy`, so a conflict
  is detected when the application starts.
- **Support any length.** The caller doesn't have to know the limit of the DMA
  controller, so divide the data into several transfers, as in the example. With
  a limit of 65,535 bytes, 1 MB takes 16 transfers.

??? question "What if two drivers need the same channel?"

    The application can only use one of them. To resolve the conflict, it can
    use a different peripheral, which is connected to another channel.

    If a chip has many of these conflicts, also provide a [driver that doesn't
    use DMA](#drivers-that-dont-use-dma). For example, the STM32F1 has `dma_spi`
    and `polled_spi`. The application then chooses which peripheral uses the
    channel.

??? question "What if a long transfer blocks other threads?"

    A driver transmits exactly what the application asks for. If an application
    transmits 1 MB at once, other threads that use the same driver have to wait
    until all of it has been transmitted. For example, this affects several
    devices on the same SPI bus.

    The application can solve this by dividing the data into smaller parts, and
    calling the driver once for each part. Other threads can use the driver
    between these calls. The driver and the scheduler can therefore remain
    simple.

??? question "Does DMA work with the processor's cache?"

    Many small microcontrollers, such as the STM32F1, have no cache, so this
    isn't an issue. Larger processors, such as the Cortex-M7, have a data cache
    that isn't coherent with the DMA controller. A driver for these processors
    has to clean the cache before it transmits, and invalidate it after it
    receives.

### Drivers that don't use DMA

**If the peripheral has a FIFO, use it.** Without one, the processor has to
transfer each value separately, so it's usually busy until the transfer is
complete. With a FIFO, the driver writes several values at once, and blocks
until an interrupt reports that the FIFO is empty. Meanwhile, the processor can
run other threads, or sleep.

The depth of the FIFO is in the datasheet or the reference manual. For example,
the MSPM0G3519 has 4 entries for UART and SPI, and 8 for I2C. The SPI and I2C
peripherals of the STM32F1 have no FIFO, which is why its drivers without DMA
are called `polled_spi` and `polled_i2c`.

For example, here is how a driver transmits a buffer of any length with a FIFO:

```cpp
void my_driver::send(std::span<hal::byte const> p_data)
{
  hal::notifier::scope operation(
    m_notifier, [this]() noexcept { disable_fifo_interrupt(); });

  while (not p_data.empty()) {
    while (not p_data.empty() and not is_fifo_full()) {
      m_registers->data = p_data.front();
      p_data = p_data.subspan(1);
    }

    // Blocks until the interrupt reports that the FIFO is empty
    enable_fifo_interrupt();
    auto limit = operation.start_timeout(m_fifo_time_limit);
    while (not is_fifo_empty()) {
      if (not operation.block_until(limit)) {
        throw hal::timed_out(this);
      }
    }
  }
  // The peripheral is still transmitting the last value at this point
  wait_until_idle();
}

void my_driver::interrupt_handler()
{
  // The FIFO remains empty until send() continues, so without this line, the
  // interrupt would fire again immediately
  disable_fifo_interrupt();
  m_notifier.notify();
}
```

- **When receiving, use an interrupt that fires before the FIFO is full**, such
  as at half of its depth. The remaining entries store the values that arrive
  until the driver reads the FIFO. If it's full, the next value is lost.
- **SPI receives a value for every value that it transmits.** Never transmit
  more values than the receive FIFO has space for.
- **Poll if the FIFO empties faster than a thread can wake up.** At 8 MHz, SPI
  transmits 4 bytes in 4 µs. Blocking for such a short time can take longer than
  the transfer itself. Measure both on your chip.

## 📬 Share it

Open a separate pull request for each step, instead of a single large one at the
end. Small pull requests are faster to review, and allow problems to be found
early.

Describe the board that you used, and the tests that you performed. If a driver
wasn't tested on hardware, add a warning to its documentation, and open an issue
for the missing test.

[stm32f1_clock]: https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/stm32f1/clock.cppm
[lpc40_clock]: https://github.com/libhal/libhal-arm-mcu/blob/main/v1/include/libhal-arm-mcu/lpc40/clock.hpp
[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
