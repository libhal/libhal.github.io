# I2C

I2C is a way for a platform to talk to many chips over the same two wires. Most
small sensors use it, and so do many small displays and memory chips.

This page explains how I2C works, how to use it with libhal, and what to check
when a chip doesn't answer. It helps to read
[Fundamentals of libhal](../user_guide/fundamentals.md) first.

## 🔌 How it works

Every chip connects to the same two wires, called a **bus**:

- **SDA** (serial data) carries the data, one bit at a time.
- **SCL** (serial clock) switches between low and high to say when to read each
  bit.

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-bus.svg"
</figure>

The bus runs past every chip, and each chip connects to both wires. To add
another chip, you connect it to the same two wires. (Chips also need power and
ground, which the picture leaves out.)

Your platform is the **controller**. It starts every conversation and drives the
clock. The chips are **devices**, and they only answer when the controller calls
them. Older documents say "master" and "slave" instead.

The controller calls a device by its **address**, a number from 0 to 127. Every
device on a bus needs a different one. You can find a chip's address in its
datasheet, the document where its manufacturer explains how to use it.

Both wires also need a **pull-up resistor**, which connects the wire to the
supply voltage. Devices can only pull a wire low, so without these resistors
nothing brings it back up to high, and the bus doesn't work. Most sensor boards
already have them. If yours doesn't, 4.7 kΩ on each wire is a common choice.

### Transactions

One conversation on the bus is called a **transaction**. The controller sends an
address, and the device with that address answers with an **acknowledgement**
(ACK). Then the bytes follow, and whoever receives a byte acknowledges it.

Most chips keep their settings and results in numbered bytes called
**registers**. To change one, the controller writes the register's number, then
its new value. This transaction puts a TMP102 to sleep by writing `0x01` to
register 1:

```mermaid
sequenceDiagram
  participant C as Controller
  participant T as TMP102
  C->>T: Address 0x48, to write
  T-->>C: ACK
  C->>T: 0x01 (the register)
  T-->>C: ACK
  C->>T: 0x01 (the new value)
  T-->>C: ACK
```

To read a register, the controller writes its number, then calls the device
again to read the value. This transaction reads the temperature, which is in
register 0:

```mermaid
sequenceDiagram
  participant C as Controller
  participant T as TMP102
  C->>T: Address 0x48, to write
  T-->>C: ACK
  C->>T: 0x00 (the register)
  T-->>C: ACK
  C->>T: Address 0x48, to read
  T-->>C: ACK
  T->>C: 0x19
  C-->>T: ACK
  T->>C: 0x00 (the last byte)
```

The controller doesn't acknowledge the last byte. That's how the device knows to
stop.

### See it on the wires

!!! example "Try it: the I2C Bus Visualizer"

    Watch what SDA and SCL do during each transaction, one bit at a time. The
    visualizer runs in your browser and simulates a light sensor and an
    accelerometer, so you don't need any hardware.

    [🎛️ Open the visualizer](../visualizations/i2c.html){ .md-button .md-button--primary target=_blank }

    Try these:

    1. Under **Quick Fill**, choose **Light Sensor: Write CONFIG = 0x01 (power
       on)**, then press **Write**. The green marks are the ACKs.
    2. Press **Read Register** to read the light level. This is a write, then a
       read, like the second transaction above.
    3. Under **Quick Fill**, choose **No Device: Probe 0x10**, then press
       **Write**. No chip has that address, so nothing answers.

### Learn more about I2C

**🎥 Watch:** this 11 minute video by Rohde & Schwarz explains the signals on
the wires.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/CAvawEcxoPU" title="Understanding I2C, a video by Rohde &amp; Schwarz" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial goes into more detail.

[Open SparkFun's I2C tutorial](https://learn.sparkfun.com/tutorials/i2c/all){ .md-button .md-button--primary target=_blank }

## 🧱 Create the bus

In libhal, an I2C bus is a [`hal::i2c`][i2c]. Your platform's library has a
driver for its I2C hardware, and you give that to the drivers of the chips on
the bus. This connects two sensors to an STM32F103:

```cpp
hal::stm32f1::polled_i2c i2c(hal::stm32f1::peripheral::i2c1, clock);

hal::sensor::tmp102 temperature(i2c);
hal::sensor::icm20948 imu(i2c);
```

That's often all of the I2C code that an application needs. The device drivers
do the talking.

There are three drivers for an I2C bus today:

| Driver | How it works | Good for |
| --- | --- | --- |
| [`hal::stm32f1::polled_i2c`][polled_i2c] | The processor handles every byte | Short transactions, such as reading a sensor |
| [`hal::stm32f1::dma_i2c`][dma_i2c] | The hardware moves the bytes by [DMA](dma.md) while the processor sleeps or runs other code | Long transactions, such as updating a display |
| [`hal::bit_bang_i2c`][bit_bang_i2c] | The processor switches two ordinary pins | Platforms with no I2C hardware left |

### Choose the clock rate

The clock rate sets how fast the bus runs. It's 100 kHz unless you change it,
and every I2C device supports that. Many support 400 kHz, and some support
1 MHz.

```cpp
hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1, clock, { .clock_rate = 400 * kHz });
```

**Don't go faster than the slowest device on the bus.** Every device sees every
transaction, even the ones for other devices. A device that can't keep up can
misread one, think it's being called, and answer at the wrong time. Look up the
highest rate of each device in its datasheet, and use the lowest of them.

This is why a `hal::i2c` has no function to change the rate. A device driver
only knows its own chip. Only your application knows every chip on the bus.

## 🔍 Find the devices

[`hal::probe()`][probe] checks whether a device answers at an address. Trying
every address shows you what's on the bus, which is a good first test of your
wiring:

```cpp
for (hal::byte address = 0x08; address < 0x78; address++) {
  if (hal::probe(i2c, address)) {
    std::printf("Found 0x%02" PRIX8 "\n", address);
  }
}
```

The loop skips the addresses below `0x08` and from `0x78` up, because the I2C
standard reserves them for other uses.

??? failure "The address isn't the one in the datasheet"

    Some datasheets put the read or write bit in the address, which gives you
    two numbers that are twice as large, such as `0x90` to write and `0x91` to
    read. libhal adds that bit for you. Divide the smaller number by 2 to get
    the address to use, `0x48`.

??? failure "No device is found"

    Check these in order:

    1. The device has power, and its ground is connected to your platform's
       ground.
    2. SDA goes to SDA, and SCL goes to SCL. Unlike a serial port's wires, they
       don't cross.
    3. The wires are on the pins that the driver uses. For
       `hal::stm32f1::peripheral::i2c1`, SCL is PB6 and SDA is PB7.
    4. Both wires have a pull-up resistor.

### Two devices with the same address

Two devices can't share an address, because both would answer at once. You have
three options:

- **Change one of the addresses.** Many chips have a pin for this. A TMP102 has
  four addresses, depending on what its ADD0 pin is connected to:

    ```cpp
    using hal::sensor::tmp102;

    // ADD0 connected to ground
    tmp102 indoor(i2c);
    // ADD0 connected to power
    tmp102 outdoor(i2c, tmp102::address_voltage_high);
    ```

- **Use another bus.** An STM32F103 has two, and `hal::bit_bang_i2c` can make
  more from ordinary pins.
- **Add a multiplexer.** This is a chip that connects one bus to several others.
  With a TCA9548A, each of its eight buses is a `hal::i2c` of its own:

    ```cpp
    using hal::expander::tca9548a;

    hal::no_op_lock lock;
    tca9548a mux(i2c, lock);
    tca9548a::i2c bus0(mux, 0b0000'0001);
    tca9548a::i2c bus1(mux, 0b0000'0010);

    hal::sensor::tmp102 indoor(bus0);
    hal::sensor::tmp102 outdoor(bus1);
    ```

    The `tca9548a` driver is in `libhal-expander`.

    <!-- TODO(libhal/libhal-expander#68): Remove this warning once the driver
         has been tested on hardware. -->

    !!! warning "Not tested on hardware yet"

        The `tca9548a` driver passes its unit tests, but nobody has run it on a
        real chip.
        [libhal-expander#68](https://github.com/libhal/libhal-expander/issues/68)
        tracks this.

## 💬 Talk to a device yourself

If libhal has no driver for your chip, you can talk to it directly. These three
functions from `libhal-util` cover almost every device:

```cpp
constexpr hal::byte address = 0x48;

// Write: set register 1 to 0x01
hal::write(i2c, address, { std::array<hal::byte, 2>{ 0x01, 0x01 } });

// Write, then read: 2 bytes, register 0
auto const data =
  hal::write_then_read<2>(i2c, address, { std::array<hal::byte, 1>{ 0x00 } });

// Read: 2 bytes, without a register
auto const again = hal::read<2>(i2c, address);
```

- [`hal::write()`][write] sends bytes. The first one is usually the number of
  the register, and the rest are its new value.
- [`hal::write_then_read()`][write_then_read] sends the number of a register,
  then reads from it. The `<2>` is how many bytes to read.
- [`hal::read()`][read] only reads. Few chips need it. Some have just one
  register, and some, such as the TMP102, read the last register you chose
  again.

They all call `transaction()`, the only function of a `hal::i2c`. Each returns
once its transaction is finished.

The datasheet tells you what the bytes mean. The two bytes from a TMP102 are one
number that counts in steps of 0.0625 °C, for example.

If you want to use the chip in more than one project, turn this code into a
driver. [Writing a Driver](../contributor_guide/writing_a_driver.md) does that
for the TMP102, step by step.

## 🚨 When something goes wrong

A transaction that fails throws an exception. Its type tells you where to look:

| Exception | What happened | What to check |
| --- | --- | --- |
| [`hal::no_such_device`][no_such_device] | No device answered at that address | The device's power, wiring and address |
| [`hal::broken_pipe`][broken_pipe] | The device answered, then refused a byte | Whether it's busy, and whether the bytes match its datasheet |
| [`hal::timed_out`][timed_out] | The transaction took too long | Whether the device holds the clock. See below. |
| [`hal::io_error`][io_error] | The hardware saw a signal that isn't valid I2C | Loose or long wires, and electrical noise |
| [`hal::resource_unavailable_try_again`][try_again] | The bus was already in use, or a wire was stuck low | The pull-up resistors, and whether another controller is on the bus |
| [`hal::device_or_resource_busy`][busy] | Your code was already using the bus | Whether [two threads](#share-a-bus-between-threads) use it at once |

A bus doesn't retry a failed transaction by itself. Your application decides
whether to try again, use a backup or stop. See
[Error Handling](../user_guide/error_handling.md).

### Devices that hold the clock

A device that needs more time can hold SCL low, and the controller has to wait
until it lets go. This is called **clock stretching**. If a device never lets
go, your application gets stuck, so every transaction has a time limit. It's
twice the time that the bytes take at the bus's clock rate, plus some extra time
called the **slack**. The slack is 1 ms unless you change it.

Most devices never need more than that. If the datasheet of yours says that it
stretches the clock for longer, raise the slack. An SHT21, for example, can hold
the clock for 85 ms while it measures, so its bus needs 86 ms:

```cpp
hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1, clock, { .slack = 86ms });
```

With an operating system, another task can also run in the middle of a
transaction. Make the slack longer than the longest time that this can take.

## 🧵 Share a bus between threads

If one thread uses the bus, its drivers can share it with nothing extra. If two
threads use it, one could start a transaction in the middle of the other's, and
both would fail or return wrong data.

A [`hal::thread_safe_i2c`][thread_safe_i2c] prevents this. It's a `hal::i2c`
that makes each transaction wait for the one before it. Give it a function that
creates the bus, and a lock. Then give it to your drivers:

```cpp
hal::thread_safe_i2c i2c(
  [&] {
    return hal::stm32f1::polled_i2c(hal::stm32f1::peripheral::i2c1, clock);
  },
  mutex);

hal::sensor::tmp102 temperature(i2c);
hal::sensor::icm20948 imu(i2c);
```

The bus is created inside `i2c`, and nothing else can reach it. So no thread can
use it by mistake without waiting for its turn.

`mutex` is a [`hal::basic_lock`][basic_lock], which lets one thread in at a
time. It comes from your operating system's library. With FreeRTOS, use
[`hal::freertos::mutex`][freertos_mutex] from `libhal-freertos`:

```cpp
hal::freertos::mutex mutex;
```

A `hal::thread_safe_i2c` protects the bus, not the drivers. If two threads use
the same `temperature` object, they need a lock around it too.

## 👥 Share a bus with another controller

I2C allows more than one controller on a bus, such as two microcontrollers that
read the same sensor. Only one of them can use the bus at a time. When it's
taken, a transaction throws `hal::resource_unavailable_try_again`.

A [`hal::retrying_i2c`][retrying_i2c], from `libhal-util`, tries again for you:

```cpp
hal::stm32f1::polled_i2c bus(hal::stm32f1::peripheral::i2c1, clock);
hal::retrying_i2c i2c(bus, clock);
hal::sensor::tmp102 temperature(i2c);
```

It waits 1 ms between tries. If the bus is still taken after 25 ms, it throws
`hal::io_error`, because a wire is probably stuck. You can change both times.

Avoid a second controller when you can. A bus with one controller is simpler,
and problems on it are easier to find.

## 🛠️ Write your own I2C driver

- **For a chip on the bus:** follow
  [Writing a Driver](../contributor_guide/writing_a_driver.md), which writes a
  driver for the TMP102 from this page.
- **For a new platform:** write a class that implements [`hal::i2c`][i2c]. Its
  API docs list the rules, such as the time limit and when to throw each
  exception. The [STM32F1 driver][stm32f1_source] is an example to start from.

[basic_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10basic_lockE
[bit_bang_i2c]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal12bit_bang_i2cE
[broken_pipe]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal11broken_pipeE
[busy]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal23device_or_resource_busyE
[dma_i2c]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/i2c.html#_CPPv4N3hal7stm32f17dma_i2cE
[freertos_mutex]: https://github.com/libhal/libhal-freertos/blob/main/v2/modules/mutex.cppm
[i2c]: https://libhal.github.io/api/libhal/main/i2c.html#_CPPv4N3hal3i2cE
[io_error]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal8io_errorE
[no_such_device]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal14no_such_deviceE
[polled_i2c]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/i2c.html#_CPPv4N3hal7stm32f110polled_i2cE
[probe]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal5probeERN3hal3i2cEN3hal4byteE
[read]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I_NSt6size_tEEN3hal4readENSt5arrayIN3hal4byteE13bytes_to_readEERN3hal3i2cEN3hal4byteE
[retrying_i2c]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal12retrying_i2cE
[stm32f1_source]: https://github.com/libhal/libhal-arm-mcu/blob/main/v2/src/stm32f1/i2c.cpp
[thread_safe_i2c]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I0EN3hal15thread_safe_i2cE
[timed_out]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9timed_outE
[try_again]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal30resource_unavailable_try_againE
[write]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal5writeERN3hal3i2cEN3hal4byteEN3mem12scatter_spanIKN3hal4byteEEE
[write_then_read]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I_NSt6size_tEEN3hal15write_then_readENSt5arrayIN3hal4byteE13bytes_to_readEERN3hal3i2cEN3hal4byteEN3mem12scatter_spanIKN3hal4byteEEE
