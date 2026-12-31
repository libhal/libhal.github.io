# Microcontroller Architecture

This page explains what's inside a microcontroller, and how it runs your
program. The other pages use many of the terms from this page, such as ROM,
stack, register and interrupt.

If you're new to microcontrollers, read [What are Embedded
Systems?](embedded_systems.md) first.

## 🧩 **Block Diagram:** What's inside the chip

A typical microcontroller contains the following parts:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-overview.svg"
</figure>

- **The processor** runs the instructions of your program. It's also called the
  **CPU**, or the **core**.
- **The ROM** stores your program, and keeps it without power. ROM stands for
  **read-only memory**, because your program usually only reads it. In most
  microcontrollers, the ROM is **flash memory**, which your computer can erase
  and write again.
- **The RAM** stores the variables of your program, and loses them without
  power.
- **The peripherals** are circuits that each do one job, such as measuring a
  voltage or sending data. They work at the same time as the processor, so your
  program can do something else in the meantime. Many of them use the pins of
  the chip.
- **The bus** connects all of these parts. The processor uses it to read and
  write the memory, and to control the peripherals.

### **Core and Chip:** Made by different companies

Most companies that make microcontrollers don't design the processor themselves.
For example, an STM32F103 is made by STMicroelectronics, and its processor is a
Cortex-M3, which was designed by Arm. Chips of many other companies contain the
same processor, but their peripherals are different.

This is why the code for a chip is split into two parts. In libhal-arm-mcu,
`hal::cortex_m` contains the drivers for the processor, and `hal::stm32f1`
contains the drivers for the peripherals of these chips.

## ⚙️ **Instructions:** How the processor runs code

The compiler translates each line of your code to **instructions**. An
instruction is a single, small operation, such as adding two numbers.

A processor can only calculate with numbers that are in its **registers**. These
are a few very fast memory cells inside the processor. For example, a Cortex-M3
has 16 of them. This line increases a variable by one:

```cpp
count = count + 1;
```

The variable is in the RAM, so this takes three instructions:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-instructions.svg"
</figure>

One of the registers is the **program counter**. It contains the address of the
next instruction. The processor normally runs the instructions in order. An
`if`, a loop or a function call can change the program counter, so that the
processor jumps to a different instruction.

Peripherals also have registers, but these are different. They control what the
peripheral does, and [Bit Masking](bitmasking.md) explains how to use them.

### **32-bit:** The size of a register

A Cortex-M3 is a **32-bit** processor, because each of its registers contains 32
bits. This is why the type of a number affects the speed of your program:

- **`hal::u32` and smaller types** fit in one register, so the processor can add
  two of them with one instruction.
- **`hal::u64`** needs two registers. An addition takes two instructions, and a
  division takes many more.
- **`float`** needs a **floating-point unit** (FPU), which is a part of the
  processor that calculates with fractions. A Cortex-M3 doesn't have one, so
  each calculation calls a function that needs many instructions. Many larger
  processors, such as most chips with a Cortex-M4, have an FPU.

libhal's drivers use whole numbers for this reason. See
[Units](../user_guide/fundamentals.md#units).

## 🗃️ **Memory:** ROM and RAM

| | ROM | RAM |
| --- | --- | --- |
| Contains | Instructions and constants | Variables |
| Without power | Keeps its contents | Loses its contents |
| Writing | Slow, and a whole block has to be erased first | As fast as reading |
| Size in an STM32F103C8 | 64 KB | 20 KB |

This is how a program uses them:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-memory.svg"
</figure>

Where a variable is stored depends on how you declare it:

```cpp
// A constant, in the ROM
constexpr std::array<hal::u16, 4> melody = { 262, 330, 392, 523 };

// In the RAM. The ROM also contains the 5
int volume = 5;

// In the RAM. Set to 0 at startup
int presses = 0;

void play()
{
  // On the stack, or in a register
  int position = 0;
  // ...
}
```

A microcontroller usually has less RAM than ROM, so declare large tables as
`static constexpr`. They then stay in the ROM and don't use any RAM.

### **Initial Values:** Why some variables also need ROM

The RAM loses its contents without power, so it contains unpredictable values
when the microcontroller starts. This means that the 5 for `volume` has to be
stored in the ROM, which keeps it without power. The variable itself has to be
in the RAM, because your program can change it.

A short piece of code, which is called the **startup code**, gives each variable
its initial value before `main()` starts:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-initial-values.svg"
</figure>

A variable that starts at 0 doesn't need any ROM, because the startup code can
set it to 0 without a stored value. [Startup](#startup-what-happens-before-main)
lists everything that happens before `main()`.

This is how much memory the variables from the example need:

| Variable | ROM | RAM |
| --- | --- | --- |
| `melody`, a constant | 8 bytes | None |
| `volume`, which starts at 5 | 4 bytes | 4 bytes |
| `presses`, which starts at 0 | None | 4 bytes |

The difference is important for large arrays. If a single element has an initial
value other than 0, the whole array is stored in the ROM too:

```cpp
// 1,000 bytes of RAM
std::array<hal::byte, 1000> received = {};

// 1,000 bytes of RAM and 1,000 bytes of ROM
std::array<hal::byte, 1000> message = { 0x7E };
```

To save this ROM, let the array start at 0, and write the element at the start
of your program.

### **Program Size:** How much memory your program needs

The build prints how much memory your program needs. For example, this is the
application from [Getting Started](../getting_started.md):

```text
   text    data     bss     dec     hex filename
  18744      24    2692   21460    53d4 .../MinSizeRel/blink_led
```

- **`text`** is the size of the instructions and constants.
- **`data`** is the size of the variables with an initial value other than 0.
  They need this much ROM and this much RAM.
- **`bss`** is the size of the variables that start at 0. Here, it also includes
  1,024 bytes that are reserved for the stack.

The ROM contains `text` and `data`, which is 18,768 bytes. The RAM contains
`data` and `bss`, which is 2,716 bytes.

### **Stack:** Memory for function calls

The **stack** contains the local variables of each function that's currently
running, and the address where the program continues after the function returns.
For example, this is the stack while the [program of the
kettle](embedded_systems.md#main-loop-a-program-that-never-ends) reads its
sensor:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-stack.svg"
</figure>

1. The program starts in `main()`.
2. `main()` calls `run_kettle()`, so its variables are added to the stack.
3. `run_kettle()` calls `read()`, so the stack grows again.
4. `read()` returns, and its variables are removed. The next function that's
   called uses the same memory again.

If the stack grows too much, it reaches the global and static variables at the
other end of the RAM, and overwrites them. This is called a **stack overflow**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-overflow.svg"
</figure>

Many microcontrollers don't detect it, so your program continues with wrong
values or crashes later, in a place that has nothing to do with the cause.

To avoid it, declare large arrays as `static`, instead of as local variables,
and avoid functions that call themselves many times (**recursion**).

### **Heap:** Memory that's requested at run time

The **heap** is memory that a program requests while it's running. For example,
`std::vector` and `std::string` use it to store any number of elements. In an
embedded system, this can cause two problems:

- **It can run out of memory** after the device has been running for hours or
  days, which is difficult to find in a test.
- **It can become fragmented.** After many requests of different sizes, the free
  memory is split into small pieces. A large request then fails, even though
  there is enough free memory in total.

libhal's drivers don't use the heap. A driver that needs a buffer takes it as a
parameter, so you choose its size, and the linker checks that it fits in the
RAM. In your own code, use a type with a fixed size, such as `std::array`.

## 🗺️ **Addresses:** How the processor controls peripherals

Every byte of memory has a number, which is called its **address**. The
registers of the peripherals have addresses too, so the processor accesses them
with the same instructions as a variable. This is called **memory-mapped I/O**
(input and output). For example, these are the areas of an STM32F103:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-addresses.svg"
</figure>

A write to an address in the RAM changes a variable. A write to an address of a
peripheral changes what the hardware does. For example, the register at address
`0x4001'100C` controls the output pins of port C, so writing to it can turn on
an LED.

The **reference manual** of a chip lists the address of each register. libhal's
drivers contain these addresses, so you only need them to write a driver for a
peripheral. [Peripheral
Registers](bitmasking.md#peripheral-registers-changing-a-field-in-memory) shows
how to access them in C++.

## 🕰️ **Clock:** The speed of the chip

A **clock** is a signal that switches between low and high at a constant rate.
Each period of the signal is called a **cycle**, and the processor performs its
work in cycles. A simple instruction, such as an addition, takes one cycle. A
division or a jump to another address takes several.

The number of cycles per second is the **clock frequency**. For example, an
STM32F103 can run at up to 72 MHz, which is 72 million cycles per second, so
each cycle takes about 14 ns.

- **The source of the clock** is either a circuit inside the chip or a
  **crystal** on the board. A crystal is much more accurate, and some
  peripherals need this, such as USB and CAN.
- **Your program chooses the frequency.** Most chips start at a low frequency.
  For example, an STM32F103 starts at 8 MHz. The application from [Getting
  Started](../getting_started.md) changes it to 72 MHz in
  `initialize_platform()`.
- **A higher frequency needs more power.** A device with a battery can run
  longer at a lower frequency.
- **Each peripheral has its own clock,** which is off at the start on many chips
  to save power. libhal's drivers turn it on when you create them.

## 🔔 **Interrupts:** Responding to an event

An **interrupt** is a signal from the hardware that an event has occurred, such
as a pin changing or data arriving. The processor pauses your program, responds
to the event, and then continues where it left off:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/arch-interrupt.svg"
</figure>

1. A peripheral detects the event and generates an interrupt.
2. The processor saves its registers on the stack.
3. The processor jumps to the **interrupt handler**, which is a function that's
   part of the driver. It finds the address of the handler in the **vector
   table**, a list that contains one address for each interrupt.
4. The handler calls your **callback**, which is a function that you write.
5. When the handler returns, the processor restores its registers, and your
   program continues.

On a Cortex-M3, it usually takes less than a microsecond until the handler runs.
This is much faster than checking for the event in a loop, and the processor can
sleep until the event occurs.

Each interrupt has a **priority**. If another interrupt occurs while a handler
is running, a higher priority pauses this handler too. Otherwise, the new
interrupt waits until the handler returns.

[Interrupts](../user_guide/interfaces.md#interrupts) lists libhal's interrupts,
and the rules for writing a callback.

??? question "What if an interrupt changes a variable that `main()` is changing?"

    One of the changes can be lost. As shown in
    [Instructions](#instructions-how-the-processor-runs-code), `count = count +
    1` takes three instructions, and an interrupt can occur between any two of
    them:

    1. `main()` loads `count`, which is 5, to a register.
    2. An interrupt occurs. The callback also adds 1 to `count`, and stores 6.
    3. `main()` continues with the 5 in its register, adds 1, and also stores 6.

    `count` was increased twice, but it's 6 instead of 7. This is called a
    **race condition**. To avoid it, only change the variable in one place, such
    as in the callback, and only read it in `main()`. If both have to change it,
    use a `std::atomic` and write `count += 1`, which performs the three steps
    as a single operation.

## 🚀 **Startup:** What happens before `main()`

A microcontroller starts after a **reset**. This happens when it gets power, and
when you press the reset button of the board. It then performs the following
steps:

1. The processor reads two addresses from the start of the vector table, the
   start of the stack and the start of the **startup code**. It then jumps to
   the startup code, which prepares the memory for your program. This code is
   often called **crt0**, which is short for "C runtime 0". It's usually part of
   the compiler or provided by a library, such as picolibc. You can also write
   your own.
2. The startup code copies the initial values from the ROM to the RAM. In the
   example above, `volume` is now 5.
3. It sets the remaining global and static variables to 0, such as `presses`.
4. It runs the constructors of all global objects.
5. It calls `main()`.

A reset therefore sets all of your variables to their initial values. To keep a
value, such as a setting, your program has to write it to the flash memory or to
a separate memory chip.

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The linker reports that a section will not fit in a region"

    ```text
    ld.lld: error: section '.bss' will not fit in region 'ram': overflowed by 5088 bytes
    ```

    Your program needs more memory than the chip has.

    - **If the region is `ram`,** make your buffers smaller, and declare tables
      that never change as `static constexpr`, which moves them to the ROM.
    - **If the region is `flash`,** which is the ROM, use the `MinSizeRel` build
      type, which creates the smallest program. Also remove large constants and
      functions that you don't need. Printing numbers with a fraction needs a
      lot of ROM.

??? failure "Variables change on their own, or the program crashes at random"

    The stack could be overwriting your variables. Look for large arrays that
    are local variables, and declare them as `static`. Also check for code that
    writes past the end of an array.

??? failure "A register always reads 0, and writing to it has no effect"

    The clock of the peripheral is probably off. If you write your own driver,
    turn on the clock before you access any other register of the peripheral.
    The reference manual describes how, usually in the chapter about reset and
    clock control.

??? failure "The program works after flashing, but not after a power cycle"

    A sensor or another chip might need more time to start than the
    microcontroller. When you flash the program, the other chips already have
    power and are ready. After a power cycle, they start at the same time. The
    datasheet of the chip lists its startup time. Wait for this time before you
    create its driver.
