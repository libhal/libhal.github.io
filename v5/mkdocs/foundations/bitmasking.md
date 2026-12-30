# Bit Masking

Chips and sensors are controlled by changing individual bits of a number. Bit
masking is how a program reads or changes some of the bits without affecting the
others. You need it to write a driver, or to understand the code of one.

libhal's drivers control the bits for you. If you only want to use them,
continue with [GPIO](../hardware/gpio.md), and come back when you need this
page.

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

The OR operator (`|`) results in a 1 if at least one of the two bits is 1. A 1
in the mask sets the bit, and a 0 keeps it:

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

## ↔️ **Shifting:** Moving bits to another position

A shift moves every bit of a number by the same number of positions. In the
following examples, `bits` is a `hal::u8` with the value `0b1011'0001`, and the
result is stored in a `hal::u8` again.

### **Left Shift:** Moving bits to higher positions

`bits << 3` moves every bit three positions to the left:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift-left.svg"
</figure>

- **The three highest bits are lost.** They move beyond bit 7, and a `hal::u8`
  has no positions there.
- **The three lowest positions become empty,** so they're filled with 0.

### **Right Shift:** Moving bits to lower positions

`bits >> 3` moves every bit three positions to the right:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift-right.svg"
</figure>

In this direction, the three **lowest** bits are lost, because there are no
positions below bit 0. The three highest positions are filled with 0.

### **Arithmetic Right Shift:** Keeping the sign

Signed types, such as `hal::i8`, can store negative numbers. The highest bit is
the **sign bit**, which is 1 if the number is negative. [Negative
Numbers](#negative-numbers-twos-complement) explains this format.

If a right shift filled the highest positions of a negative number with 0, the
sign bit would become 0, and the number would become positive. For signed types,
C++ therefore uses an **arithmetic** right shift, which fills them with copies
of the sign bit. For example, `number` is a `hal::i8` with the value -80:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift-arithmetic.svg"
</figure>

The result is -10, which is -80 divided by 8. Each position of a right shift
divides the number by 2, so three positions divide it by 8. If there is a
remainder, a shift rounds down, and a division rounds toward 0. For example,
`-79 >> 3` is -10, but `-79 / 8` is -9.

The type of the number determines how the empty positions are filled:

| Type | Name of the shift | Filled with | `0b1011'0000 >> 3` |
| --- | --- | --- | --- |
| Unsigned, such as `hal::u8` | Logical | Zeros | 176 becomes 22 |
| Signed, such as `hal::i8` | Arithmetic | Copies of the sign bit | -80 becomes -10 |

```cpp
hal::u8 const without_sign = 0b1011'0000;  // 176
hal::i8 const with_sign = -80;             // The same bits

auto const logical = without_sign >> 3;    // 22
auto const arithmetic = with_sign >> 3;    // -10
```

The lowest bits are lost in both cases. A positive signed number has a sign bit
of 0, so its highest positions are filled with zeros.

### **Lost Bits:** Why shifting back doesn't restore them

A bit that's shifted out isn't stored anywhere. If you shift the number back,
the empty positions are filled with 0, and not with the original bits. In the
following picture, the original bits are orange, and the new zeros are blue:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift-back.svg"
</figure>

```cpp
hal::u8 const bits = 0b1011'0001;
hal::u8 const left = static_cast<hal::u8>(bits << 3);  // 0b1000'1000
hal::u8 const back = static_cast<hal::u8>(left >> 3);  // 0b0001'0001
```

The five lowest bits are back at their original positions, but the three highest
ones are gone. If you need the original number later, keep it in its own
variable, like `bits` in this example.

Losing bits can also be useful. For example, a right shift removes the bits
below a field, which is the first step in [reading a
field](#reading-a-field-removing-the-other-bits).

To keep the highest bits in a left shift, store the result in a larger type:

```cpp
hal::u16 const wide = static_cast<hal::u16>(bits << 3);  // 0b101'1000'1000
```

??? question "When exactly are the bits lost?"

    C++ converts a `hal::u8` or a `hal::u16` to a 32-bit number before it
    shifts. In a left shift, the highest bits are therefore still there in the
    result, and they're lost when you store it in a `hal::u8`. This is why
    `wide` above contains all of them.

    A `hal::u32` isn't converted to a larger type, so bits that move beyond bit
    31 are lost immediately. In a right shift, the lowest bits are always lost
    immediately, regardless of the type.

### **Sign Extension:** Converting a signed field

Shifting left and back is also useful for signed numbers that have an unusual
size. For example, many sensors and ADCs provide a signed 12-bit measurement in
a 16-bit register. Its sign bit is bit 11, but the sign bit of a `hal::i16` is
bit 15. Without a conversion, your program would read the measurement in the
following picture as 2,854 instead of -1,242.

Converting it is called **sign extension**. Shift the number to the left until
its sign bit is the highest bit, and then use an arithmetic right shift to move
it back:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-sign-extend.svg"
</figure>

```cpp
auto const top = static_cast<hal::i16>(raw << 4);
auto const measurement = static_cast<hal::i16>(top >> 4);  // -1,242
```

The type of `top` has to be signed. Otherwise, the right shift would fill the
highest positions with zeros.

This also works for a signed field in the middle of a register. The left shift
removes the bits above the field, and the right shift removes the bits below it,
so you don't need a mask.

`hal::sign_extend()` does the same, and is easier to read:

```cpp
hal::i16 const measurement = hal::sign_extend<12>(raw);  // -1,242
```

This is the fastest way to convert the number, because it only takes two shifts,
and no comparison. Some processors, such as the Cortex-M3, can even do both in a
single instruction, and the compiler uses it automatically.

### **Creating a Mask:** Shifting a single bit

A shift can create a mask from the position of a bit. `1U` is a number in which
only bit 0 is 1, so `1U << 5` has a 1 only at bit 5:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-shift-mask.svg"
</figure>

`1U` has 32 bits, so the bits that move beyond bit 7 aren't lost here. They're
all 0.

The result is the same as `0b0010'0000`, but it's easier to read if the
datasheet lists the position of a bit:

```cpp
leds |= 1U << 5;     // Turns on LED 5
leds &= ~(1U << 5);  // Turns off LED 5
```

`leds |= mask` is a shorter way to write `leds = leds | mask`. The same works
for `&=` and `^=`.

## 🧩 **Fields:** Several bits at once

A field that has several bits contains a number. For example, bits 5 and 4 of
the LIS3DH's `CTRL_REG4` register select the range of its measurements. In the
following examples, the register has the value `0b1010'1000`, so the field
contains `0b10`, which is 2 and selects a range of ±8 g.

### **Reading a Field:** Removing the other bits

Reading a field takes two steps, and each one removes the bits on one side of
it. First, shift the register to the right until the field starts at bit 0. The
bits below the field are lost:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-field-shift.svg"
</figure>

Then use a mask to remove the bits above the field. The mask has a 1 for each
bit of the field, so `0b11` keeps the lowest two bits and clears the others:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-field-mask.svg"
</figure>

```cpp
hal::u8 const range = (ctrl_reg4 >> 4) & 0b11;  // 2
```

The variable `ctrl_reg4` still contains all of the bits, because the result is
stored in a different variable.

### **Changing a Field:** Replacing the old bits

To change a field, remove its old bits first, and then insert the new ones. This
changes the range to `0b01`, which is ±4 g, and keeps the other settings:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/bits-field-change.svg"
</figure>

```cpp
ctrl_reg4 = (ctrl_reg4 & ~0b0011'0000) | (0b01 << 4);
```

Without clearing the field first, any bits that were 1 before would still be 1.
In this example, the field would contain `0b11`, which is ±16 g.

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

Some measurements have fewer bits, such as 12. After joining the bytes, use
`hal::sign_extend()` to convert the number, as explained in [Sign
Extension](#sign-extension-converting-a-signed-field):

```cpp
// The high byte contains bits 11 to 4, and the low byte bits 3 to 0
hal::u16 const raw = static_cast<hal::u16>((high << 4) | (low >> 4));
hal::i16 const acceleration = hal::sign_extend<12>(raw);
```

## 🧰 **libhal's Helpers:** Fields with names

Shifts and masks are easy to get wrong, and hard to read. libhal-util includes
functions that calculate them from the positions in the datasheet. First,
describe each field with a [`hal::bit_mask`][bit_mask]. For example, these are
fields of `CTRL_REG1`, and `control` contains the value of this register:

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
trims a value to fit the mask, and places it at the location of the field within
the number. For example, `data_rate` has 4 bits, so only the lowest 4 bits of
the value are used:

```cpp
hal::u8 const updated = hal::bit_value(control)
                          .insert<data_rate>(0b0101U)
                          .set<low_power>()
                          .clear<z_enable>()
                          .get();
```

The masks are template arguments, so the compiler knows them when it builds your
program, and can choose the fastest instructions. For example, a Cortex-M3 reads
or inserts a field with a single instruction. If every value is a constant, the
compiler calculates the result, and your program only contains the final number.

### **Sensor Registers:** Changing a field over I2C

Many sensors are connected over [I2C](../hardware/i2c.md), which transmits bytes
between chips over two wires. The registers of a sensor are changed in three
steps, which are called **read-modify-write**. Read the register, change the
field, and write the register back:

```cpp
constexpr hal::byte address = 0x18;    // The sensor's I2C address
constexpr hal::byte ctrl_reg1 = 0x20;  // The register's address

// Read
auto const bytes = hal::write_then_read<1>(i2c, address, ctrl_reg1);

// Modify: 0101 selects 100 measurements per second
hal::u8 const updated =
  hal::bit_value(bytes[0]).insert<data_rate>(0b0101U).get();

// Write
hal::write(i2c, address, { ctrl_reg1, updated });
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

An operation has a **side effect** if it does something besides producing or
storing a value. For example, writing to this register also changes the voltage
of a pin. The compiler doesn't know that. If your program writes to a normal
variable twice in a row, the compiler can remove the first write, because the
second one replaces its value.

`volatile` tells the compiler that every read and write of a variable has a side
effect, so it can't remove or combine them. This isn't only for hardware. For
example, a [variable that a callback changes][interrupts] during an interrupt is
also `volatile`. Otherwise, a loop that waits for the change could read the
variable once, and never notice it.

[`hal::bit_modify`][bit_modify] is made for `volatile` variables. It applies all
of your changes in a single read-modify-write, so the register only changes
once:

```cpp
constexpr auto led = hal::bit_mask::from<13>();
constexpr auto buzzer = hal::bit_mask::from<14>();

hal::bit_modify(output).set<led>().clear<buzzer>();
```

With separate `|=` and `&=` statements, each one reads and writes the register.
These two changes would then take two reads and two writes, and the pins would
change one after the other.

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
[interrupts]: ../user_guide/interfaces.md#interrupts
