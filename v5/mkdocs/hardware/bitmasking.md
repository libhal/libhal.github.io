# Bit Masking

Chips and sensors are controlled by changing individual bits of a number. Bit
masking is how a program reads or changes some of the bits without affecting the
others. You need it to write a driver, or to understand the code of one.

## 🗄️ **Registers:** Settings made of bits

A **register** is a small piece of memory inside a chip that controls what the
chip does, or reports its state. Each register has an **address**, and usually
contains 8, 16 or 32 bits.

One register often contains several settings, and a group of bits that belong
together is called a **field**. For example, the LIS3DH is an accelerometer. Its
`CTRL_REG1` register contains the following fields:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-register.svg"
</figure>

The bits are numbered from right to left, starting at 0. The datasheet of a chip
lists its registers and describes what each field does. In this register, the
data rate is a field of 4 bits, and each axis has a field of 1 bit that enables
it.

To change the data rate, your program has to change bits 7 to 4 and keep the
other four. Otherwise, it could disable an axis by accident.

## 🔢 **Binary and Hexadecimal:** Writing bits in code

C++ supports two ways of writing a number that show its bits:

- **Binary** numbers start with `0b`, and each digit is one bit.
- **Hexadecimal** numbers start with `0x`, and each digit represents 4 bits. The
  digits after 9 are A to F, which represent 10 to 15.

The `'` character separates the digits into groups, and doesn't change the
number. All of these are the same number:

```cpp
hal::u8 a = 0b1011'0001;
hal::u8 b = 0xB1;
hal::u8 c = 177;
```

Use an unsigned type for bits, such as `hal::u8`, `hal::u16` or `hal::u32`. The
number in the name is the number of bits.

[Open SparkFun's binary tutorial](https://learn.sparkfun.com/tutorials/binary/all){ .md-button .md-button--primary target=_blank }

[Open SparkFun's hexadecimal tutorial](https://learn.sparkfun.com/tutorials/hexadecimal/all){ .md-button .md-button--primary target=_blank }

## 🎭 **Masks:** Changing single bits

A **mask** is a number that selects bits. It has a 1 at the position of each bit
that you want to change or read, and a 0 everywhere else. An operator then
combines the mask with the value, one bit at a time.

In the following examples, `leds` controls eight LEDs, and each bit turns on one
of them. Its value is `0b1011'0001`.

### **Set:** Turning a bit on

The OR operator (`|`) results in a 1 if at least one of the two bits is 1. A 1 in
the mask sets the bit, and a 0 keeps it:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-set.svg"
</figure>

```cpp
leds = leds | 0b0000'0100;  // Turns on LED 2
```

### **Clear:** Turning a bit off

The AND operator (`&`) results in a 1 only if both bits are 1. The NOT operator
(`~`) inverts the mask, so it has a 0 at the selected position. The 0 clears the
bit, and each 1 keeps the others:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-clear.svg"
</figure>

```cpp
leds = leds & ~0b0001'0000;  // Turns off LED 4
```

### **Toggle:** Switching a bit to the opposite

The XOR operator (`^`) results in a 1 if the two bits are different. A 1 in the
mask inverts the bit, and a 0 keeps it:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-toggle.svg"
</figure>

```cpp
leds = leds ^ 0b0000'0001;  // Toggles LED 0
```

### **Check:** Reading a bit

The AND operator with the mask clears every bit except the selected one. If the
result isn't 0, the bit is set:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-check.svg"
</figure>

```cpp
if ((leds & 0b0010'0000) != 0) {
  // LED 5 is on
}
```

The parentheses around `leds & 0b0010'0000` are required, because C++ evaluates
`!=` before `&`.

### **Shifting:** Creating a mask from a position

The shift operators move all of the bits to the left (`<<`) or to the right
(`>>`). The positions that become empty are filled with 0. For example,
`1U << 5` moves a 1 from bit 0 to bit 5. The picture shows the lowest 8 bits:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift.svg"
</figure>

The result is the same as `0b0010'0000`, but it's easier to read if the
datasheet lists the position of a bit:

```cpp
leds |= 1U << 5;     // Turns on LED 5
leds &= ~(1U << 5);  // Turns off LED 5
```

`leds |= mask` is a shorter way to write `leds = leds | mask`. The same works for
`&=` and `^=`.

## 🧩 **Fields:** Several bits at once

A field that has several bits contains a number, such as the data rate in bits 7
to 4 of `CTRL_REG1`. To read it, shift the field to the right until it starts at
bit 0, and then use a mask to remove the other bits:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-extract.svg"
</figure>

```cpp
hal::u8 const data_rate = (control >> 4) & 0b1111;
```

To change a field, clear all of its bits first, and then insert the new number:

```cpp
control = (control & ~0b1111'0000) | (0b0101 << 4);
```

Without clearing the field first, any bits that were 1 before would still be 1.

## 🧰 **libhal's Helpers:** Fields with names

Shifts and masks are easy to get wrong, and hard to read. libhal-util includes
functions that calculate them from the positions in the datasheet. First,
describe each field with a [`hal::bit_mask`][bit_mask]:

```cpp
constexpr auto data_rate = hal::bit_mask::from<4, 7>();
constexpr auto low_power = hal::bit_mask::from<3>();
constexpr auto z_enable = hal::bit_mask::from<2>();
```

[`hal::bit_extract()`][bit_extract] reads a field, and
[`hal::bit_is_set()`][bit_is_set] checks a single bit:

```cpp
hal::u8 const rate = hal::bit_extract<data_rate>(control);
bool const is_low_power = hal::bit_is_set<low_power>(control);
```

[`hal::bit_value`][bit_value] changes several fields of a number. `insert()`
clears the field before it writes the new number, and removes any bits that
don't fit:

```cpp
hal::u8 const updated = hal::bit_value(control)
                          .insert<data_rate>(0b0101U)
                          .set<low_power>()
                          .clear<z_enable>()
                          .get();
```

The compiler calculates the masks and the shifts, so these functions are as fast
as the operators above.

### **Sensor Registers:** Changing a field over I2C

The registers of a sensor are changed in three steps, which are called
**read-modify-write**. Read the register, change the field, and write the
register back:

```cpp
constexpr hal::byte address = 0x18;    // The sensor's I2C address
constexpr hal::byte ctrl_reg1 = 0x20;  // The register's address

// Read
auto const bytes = hal::write_then_read<1>(
  i2c, address, { std::to_array<hal::byte>({ ctrl_reg1 }) });

// Modify: 0101 selects 100 measurements per second
hal::u8 const updated =
  hal::bit_value(bytes[0]).insert<data_rate>(0b0101U).get();

// Write
hal::write(i2c, address, { std::to_array<hal::byte>({ ctrl_reg1, updated }) });
```

If you know the value of every field, you can write the whole register without
reading it first.

### **Peripheral Registers:** Changing a field in memory

The registers of a microcontroller's own peripherals have memory addresses, so
your program accesses them like a variable. For example, this register controls
the output pins of port C on an STM32F103:

```cpp
auto& output = *reinterpret_cast<hal::u32 volatile*>(0x4001'100C);
```

`volatile` tells the compiler that every read and write matters. Without it, the
compiler can remove or combine them, because it doesn't know that the register
controls hardware.

[`hal::bit_modify`][bit_modify] reads the register, applies all of the changes,
and writes the result back once:

```cpp
constexpr auto led = hal::bit_mask::from<13>();
constexpr auto buzzer = hal::bit_mask::from<14>();

hal::bit_modify(output).set<led>().clear<buzzer>();
```

An application rarely needs this, because libhal's drivers control the registers
for you.

## 🔗 **Joining Bytes:** Numbers larger than 8 bits

Sensors transmit a measurement as separate bytes if it has more than 8 bits. To
join two bytes, shift the high byte to the left by 8 bits, and combine it with
the low byte:

```cpp
hal::u16 const raw = static_cast<hal::u16>((high << 8) | low);
```

The datasheet states which byte is transmitted first.

### **Negative Numbers:** Two's complement

Most sensors store negative numbers in a format called **two's complement**, in
which the highest bit is 1 if the number is negative. C++ uses the same format,
so a 16-bit measurement only needs to be converted to a signed type:

```cpp
auto const acceleration = static_cast<hal::i16>(raw);
```

Some measurements have fewer bits, such as 12. In a 16-bit variable, the sign is
then at bit 11 instead of bit 15, so a negative number would be read as a large
positive one. `hal::sign_extend()` copies the sign to the remaining bits:

```cpp
// The high byte contains bits 11 to 4, and the low byte bits 3 to 0
hal::u16 const raw = static_cast<hal::u16>((high << 4) | (low >> 4));
hal::i16 const acceleration = hal::sign_extend<12>(raw);
```

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "Changing one setting resets another one"

    The code probably writes the whole register instead of a single field.
    `control = 0b1000` sets bit 3 and clears every other bit, but
    `control |= 0b1000` only sets bit 3. For a sensor, read the register before
    you change it.

??? failure "A field has the wrong value after changing it"

    The field probably wasn't cleared first. With `|=`, bits that were already 1
    stay 1. For example, changing a field from `0b0101` to `0b0010` this way
    results in `0b0111`. Use `insert()`, which clears the field.

??? failure "A condition with a mask is always true or always false"

    Check the operators and the parentheses:

    - `leds & mask != 0` is evaluated as `leds & (mask != 0)`. Write
      `(leds & mask) != 0`.
    - `leds && mask` is a logical AND, which is true if both numbers aren't 0.
      A mask needs a single `&`.

??? failure "A bit changes back by itself"

    An interrupt or another thread probably changes the same register. A
    read-modify-write takes several steps. If an interrupt changes the register
    between the read and the write, your program then writes the old value back,
    and the change of the interrupt is lost.

    Many chips have separate registers that set or clear single bits in one
    write, such as the `BSRR` register for the pins of an STM32F103. If there
    isn't one, disable the interrupt during the change, or use a lock between
    threads.

??? failure "Clearing one flag clears all of them"

    Many status registers clear a flag when your program writes a 1 to it, which
    a datasheet describes as `rc_w1` or "write 1 to clear". With `|=`, your
    program reads all of the flags that are 1 and writes them back, which clears
    them all. Write only the mask of the flag, with `=`.

[bit_extract]: https://libhal.github.io/api/libhal-util/main/bit.html#_CPPv4I_8bit_maskEN3hal11bit_extractEDaNSt17unsigned_integralE
[bit_is_set]: https://libhal.github.io/api/libhal-util/main/bit.html#_CPPv4I_8bit_maskEN3hal10bit_is_setEbNSt17unsigned_integralE
[bit_mask]: https://libhal.github.io/api/libhal-util/main/bit.html#_CPPv4N3hal8bit_maskE
[bit_modify]: https://libhal.github.io/api/libhal-util/main/bit.html#_CPPv4I_NSt17unsigned_integralEEN3hal10bit_modifyE
[bit_value]: https://libhal.github.io/api/libhal-util/main/bit.html#_CPPv4I_NSt17unsigned_integralEEN3hal9bit_valueE
