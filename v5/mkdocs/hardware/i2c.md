# I2C: Inter-Integrated Circuit

I2C is a bus that connects a microcontroller to many chips with only two wires.
Many kinds of chips use it:

- sensors
- small displays
- memory chips with a low capacity, for example to store settings
- real-time clocks, which keep track of the date and time
- battery chargers and monitors
- expanders, which add more pins, ADC channels or PWM channels

I2C is slow, often 100 or 400 kHz. Chips that transfer a lot of data, such as
large displays, usually use [SPI](spi.md) instead.

## ⚙️ **I2C Controller and Devices:** How the bus works

Every device connects to the same two wires, which are called a **bus**:

- **SDA** (serial data) carries the data, one bit at a time.
- **SCL** (serial clock) carries the clock, which controls when each bit is
  read.

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-bus.svg"
</figure>

Additional devices connect to the same two wires. Each device also requires
power and ground, which aren't shown in the picture.

Your platform is the **I2C controller**, which starts every transaction and
generates the clock. The other chips are **I2C devices**, which only respond
when the controller addresses them. Older documents call them "master" and
"slave".

The controller selects a device by its **address**, which is a number from 0 to
127. Every device on a bus must have a different address. The address of a
device is listed in its datasheet.

Both wires also require a **pull-up resistor**, which connects the wire to the
supply voltage. The controller and the devices can only pull a wire low, by
connecting it to ground. When all of them release the wire, the resistor pulls
it high again:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-pull-up.svg"
</figure>

Without these resistors, the wires never return to high, and the bus doesn't
work. Most sensor boards already have them. Otherwise, connect a resistor to
each wire. [Pull-up Size](#pull-up-size-choosing-the-resistors) explains which
value to use.

### **Transactions:** Exchanging data on the bus

A single exchange of data on the bus is called a **transaction**. The controller
transmits an address, and the device with that address responds with an
**acknowledgment** (ACK). The data bytes follow, and the receiver acknowledges
each one.

Each byte is transmitted one bit at a time, and each bit takes one clock pulse.
This is the shortest possible transaction, which only transmits the address
`0x48`:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-waveform.svg"
</figure>

- **Bits:** on the **rising edge** of SCL, when it goes from low to high, the
  receiver reads one bit from SDA. The arrows mark these edges. After the
  **falling edge**, when SCL goes from high to low, the transmitter changes SDA
  to the next bit.
- **Start and stop:** SDA changes while SCL is high, which never happens within
  a byte.
- **Read/write bit:** this bit follows the address. A 0 means that the
  controller will write, and a 1 means that it will read.
- **ACK:** after 8 bits, the transmitter releases SDA, and the receiver pulls it
  low to acknowledge the byte. If SDA stays high, it's called a **NACK**, for
  example because no device has this address.

### **Register Access:** Writing and reading registers

Most devices store their settings and results in numbered locations called
**registers**. These diagrams show a transaction with one byte per row. The bits
from the device have a green background:

=== "Write a register"

    The controller writes the number of the register, followed by its new value.
    This transaction writes `0xA5` to register `0x01`:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-write-waveform.svg"
    </figure>

=== "Read a register"

    The controller writes the number of the register. Then it transmits a second
    start, and addresses the device again to read the value. This transaction
    reads two bytes from register `0x5C`:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-read-waveform.svg"
    </figure>

    The controller responds to the last byte with a NACK, which tells the device
    to stop transmitting.

<!-- The same transactions as sequence diagrams, in case we want them back.
     Replace ~~ with two hyphens, which would end this comment.

%%{init: {"sequence": {"messageAlign": "left", "mirrorActors": false, "height": 34, "boxMargin": 3, "diagramMarginY": 10}, "themeVariables": {"signalColor": "#808080"}}}%%
sequenceDiagram
  participant C as Controller
  participant T as TMP102
  C->>T: Address 0x48, to write
  T~~>>C: ACK
  C->>T: 0x01 (the register)
  T~~>>C: ACK
  C->>T: 0x01 (the new value)
  T~~>>C: ACK

%%{init: {"sequence": {"messageAlign": "left", "mirrorActors": false, "height": 34, "boxMargin": 3, "diagramMarginY": 10}, "themeVariables": {"signalColor": "#808080"}}}%%
sequenceDiagram
  participant C as Controller
  participant T as TMP102
  C->>T: Address 0x48, to write
  T~~>>C: ACK
  C->>T: 0x00 (the register)
  T~~>>C: ACK
  C->>T: Address 0x48, to read
  T~~>>C: ACK
  T->>C: 0x19
  C~~>>T: ACK
  T->>C: 0x00 (the last byte)
-->

!!! example "Try it: the I2C Bus Visualizer"

    See the state of SDA and SCL during each transaction, one bit at a time. The
    visualizer runs in your browser and simulates a light sensor and an
    accelerometer, so you don't need any hardware.

    [🎛️ Open the visualizer](../visualizations/i2c.html){ .md-button .md-button--primary target=_blank }

    Try these:

    1. Under **Quick Fill**, choose **Light Sensor: Write CONFIG = 0x01 (power
       on)**, then press **Write**. The green marks are the ACKs.
    2. Press **Read Register** to read the light level. This is a write, then a
       read, like in **Read a register** above.
    3. Under **Quick Fill**, choose **No Device: Probe 0x10**, then press
       **Write**. No device has that address, so there is no response.

### Learn more about I2C

**🎥 Watch:** this 11 minute video by Rohde & Schwarz explains the signals on
the wires.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/CAvawEcxoPU" title="Understanding I2C, a video by Rohde &amp; Schwarz" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial goes into more detail.

[Open SparkFun's I2C tutorial](https://learn.sparkfun.com/tutorials/i2c/all){ .md-button .md-button--primary target=_blank }

## 🧱 **Bus Drivers:** Creating the bus

In libhal, an I2C bus is represented by the [`hal::i2c`][i2c] interface. The
library of your platform provides a driver for its I2C peripheral, which is
passed to the driver of each device on the bus. For example, here is how to
connect two sensors to an STM32F103:

```cpp
hal::stm32f1::polled_i2c i2c(hal::stm32f1::peripheral::i2c1, clock);

hal::sensor::tmp102 temperature(i2c);
hal::sensor::icm20948 imu(i2c);
```

On another platform, replace `hal::stm32f1::polled_i2c` with that platform's I2C
driver. To find the pins that it uses, see [Finding Your Pins](pins.md).

This is often all of the I2C code that an application requires, because the
device drivers perform the transactions.

These are the available drivers for an I2C bus:

| Driver | How it works | During a transaction |
| --- | --- | --- |
| [`hal::stm32f1::polled_i2c`][polled_i2c] | The processor transfers every byte | The processor is busy until the transaction is complete. The driver never yields to other threads. |
| [`hal::stm32f1::dma_i2c`][dma_i2c] | [DMA](dma.md) transfers the bytes | The processor runs other threads, or sleeps to save power |
| [`hal::bit_bang_i2c`][bit_bang_i2c] | The processor controls two ordinary pins in software | The processor is busy, as with `polled_i2c` |

All three can perform the same transactions. `polled_i2c` is the simplest one,
because it requires no DMA channels and no [waiter](../user_guide/waiting.md).
Use `dma_i2c` if your program has other work to do during a transaction, or has
to save power. `bit_bang_i2c` is for platforms without an available I2C
peripheral, because it works with any two pins.

### **Clock Rate:** Choosing the speed of the bus

The clock rate is the number of bits that the bus transfers per second. The
default is 100 kHz, which every I2C device supports. Many devices also support
400 kHz, and some support 1 MHz.

```cpp
hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1, clock, { .clock_rate = 400 * kHz });
```

**The clock rate must not exceed the maximum of the slowest device on the bus.**
Every device receives every transaction, including the ones for other devices.
At a rate that's too high, a device can misread an address as its own, and
respond at the wrong time. Look up the maximum rate of each device in its
datasheet, and use the lowest one.

For this reason, the `hal::i2c` interface has no function to change the clock
rate. A device driver only has information about its own device, but your
application knows every device on the bus.

### **Pull-up Size:** Choosing the resistors

The wires of the bus and the pins of the chips store a small amount of charge,
like a
[capacitor](../foundations/electrical_basics.md#capacitors-storing-a-small-charge).
When a wire is released, its pull-up resistor has to charge it before it's high.
A smaller resistor charges it faster:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-rise.svg"
</figure>

The graph shows a bus with a capacitance of 100 pF, for example a few devices
with short wires. A wire is **high** once it reaches 70% of the supply voltage,
which is the dashed line. More devices and longer wires increase the
capacitance.

- **If the resistor is too large**, the wire isn't high yet when the bit is
  read, so transactions fail or return incorrect data.
- **If the resistor is too small**, too much current flows through it for a chip
  to pull the wire low. With a 3.3 V supply, use at least 1 kΩ.

Start with these values:

| Clock rate | Resistor | Limit for 100 pF |
| --- | --- | --- |
| 100 kHz | 4.7 kΩ | 11 kΩ |
| 400 kHz | 2.2 kΩ | 3.5 kΩ |

Many sensor boards have their own pull-up resistors. On the same bus, these are
in parallel, so they act like a single smaller resistor. For example, two boards
with 4.7 kΩ each result in 2.35 kΩ.

??? info "The equations for the pull-up resistors"

    The **rise time** is the time that a wire takes to rise from 30% to 70% of
    the supply voltage. It depends on the resistor and the capacitance of the
    bus:

    <div>
    <math display="block"><msub><mi>t</mi><mtext>rise</mtext></msub><mo>=</mo><mn>0.85</mn><mo>×</mo><msub><mi>R</mi><mtext>pull-up</mtext></msub><mo>×</mo><msub><mi>C</mi><mtext>bus</mtext></msub></math>
    </div>

    The I2C standard limits the rise time to 1,000 ns at 100 kHz, and to 300 ns
    at 400 kHz. This determines the largest resistor:

    <div>
    <math display="block"><msub><mi>R</mi><mtext>max</mtext></msub><mo>=</mo><mfrac><mrow><msub><mi>t</mi><mtext>limit</mtext></msub></mrow><mrow><mn>0.85</mn><mo>×</mo><msub><mi>C</mi><mtext>bus</mtext></msub></mrow></mfrac></math>
    </div>

    For 400 kHz and 100 pF, the largest resistor is 3.5 kΩ.

    The smallest resistor depends on the current that a chip can conduct to
    ground. The I2C standard requires at least 3 mA, with the wire at 0.4 V or
    less:

    <div>
    <math display="block"><msub><mi>R</mi><mtext>min</mtext></msub><mo>=</mo><mfrac><mrow><msub><mi>V</mi><mtext>supply</mtext></msub><mo>-</mo><mn>0.4</mn><mtext>&nbsp;V</mtext></mrow><mrow><mn>3</mn><mtext>&nbsp;mA</mtext></mrow></mfrac></math>
    </div>

    With a 3.3 V supply, the smallest resistor is 970 Ω. For more details, see
    [TI's application note][ti_pull_up].

## 🔍 **Probing:** Finding the devices on the bus

[`hal::probe()`][probe] checks if a device responds at an address. Probing every
address lists all of the devices on the bus, which is also a good test of the
wiring:

```cpp
for (hal::byte address = 0x08; address < 0x78; address++) {
  if (hal::probe(i2c, address)) {
    std::printf("Found 0x%02" PRIX8 "\n", address);
  }
}
```

The loop skips the addresses below `0x08` and above `0x77`, because they're
reserved by the I2C standard.

??? failure "The address isn't the one in the datasheet"

    Some datasheets include the read/write bit in the address. This results in
    two addresses that are about twice as large, such as `0x90` to write and
    `0x91` to read. libhal adds this bit automatically, so divide the smaller
    number by 2 to get the correct address, which is `0x48` in this example.

??? failure "No device is found"

    Check the following:

    1. The device has power, and its ground is connected to the ground of your
       platform.
    2. SDA is connected to SDA, and SCL to SCL. Unlike the wires of a UART, they
       don't cross.
    3. The wires are connected to the [pins](pins.md) that the driver uses.
    4. Both wires have a pull-up resistor.

### **Address Conflicts:** Two devices with the same address

Two devices on the same bus can't have the same address, because both would
respond at the same time. There are three solutions:

- **Change the address of one device.** Many devices have a pin for this. For
  example, a TMP102 has four possible addresses, which are selected by the
  connection of its ADD0 pin:

    ```cpp
    using hal::sensor::tmp102;

    // ADD0 connected to ground
    tmp102 indoor(i2c);
    // ADD0 connected to power
    tmp102 outdoor(i2c, tmp102::address_voltage_high);
    ```

- **Use another bus.** Many chips have several I2C peripherals, and
  `hal::bit_bang_i2c` can create additional buses with ordinary pins.
- **Add a multiplexer.** This is a chip that connects one bus to several others.
  For example, a TCA9548A provides eight buses, and each one is a separate
  `hal::i2c`:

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

## 💬 **Registers:** Communicating with a device directly

If libhal doesn't have a driver for your device, you can communicate with it
through the bus. These three functions from `libhal-util` are sufficient for
almost every device:

```cpp
constexpr hal::byte address = 0x48;

// Write: set register 0x01 to 0xA1
hal::write(i2c, address, { 0x01, 0xA1 });

// Write, then read: 2 bytes from register 0x00
std::array<hal::byte, 2> const data =
  hal::write_then_read<2>(i2c, address, { 0x00 });

// Read: 2 bytes, without a register
std::array<hal::byte, 2> const again = hal::read<2>(i2c, address);
```

- [`hal::write()`][write] transmits bytes. The first byte is usually the number
  of the register, and the following bytes are its new value.
- [`hal::write_then_read()`][write_then_read] transmits the number of a
  register, and then reads its value. It returns the bytes in a `std::array`,
  and the template parameter, `<2>`, is the number of bytes to read.
- [`hal::read()`][read] only reads bytes, and also returns them in a
  `std::array`. It's used for devices with a single
  register, and for devices that can read the previously selected register
  again, such as the TMP102.

All three call `transaction()`, which is the only function of the `hal::i2c`
interface, and return once the transaction is complete.

The format of the data is described in the device's datasheet. For example, the
two bytes from a TMP102 contain the temperature in steps of 0.0625 °C.

## 🚨 **Exceptions:** When a transaction fails

A transaction that fails throws an exception. The type of the exception
indicates the cause:

| Exception | What happened | What to check |
| --- | --- | --- |
| [`hal::no_such_device`][no_such_device] | No device responded at that address | The device's power, wiring and address |
| [`hal::broken_pipe`][broken_pipe] | The device responded, and then rejected a byte | If the device is busy, and if the bytes match its datasheet |
| [`hal::timed_out`][timed_out] | The transaction took too long | If the device stretches the clock. See [Clock Stretching](#clock-stretching-devices-that-need-more-time). |
| [`hal::io_error`][io_error] | The hardware detected an invalid signal | Loose or long wires, and electrical noise |
| [`hal::resource_unavailable_try_again`][try_again] | The bus was already in use, or a wire was stuck low | The pull-up resistors, and if there is another controller on the bus |
| [`hal::device_or_resource_busy`][busy] | Your program was already using the bus | If [two threads](#locks-sharing-a-bus-between-threads) use the bus at the same time |

These examples show what each problem looks like on the bus, with the cause in
purple:

??? failure "hal::broken_pipe: the device rejects a byte"

    The device has no register `0x7F`. It acknowledges its address, but responds
    to the number of the register with a NACK. The controller then ends the
    transaction:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-broken-pipe.svg"
    </figure>

    `progress` in the exception is the number of data bytes that the device
    acknowledged, which is 0 in this example.

??? failure "hal::timed_out: the device holds the clock for too long"

    The device acknowledges the read, and then holds SCL low because its data
    isn't ready. The controller can't continue until SCL is high, and the
    transaction reaches its time limit first:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-timed-out.svg"
    </figure>

??? failure "hal::io_error: noise on a wire"

    Within a byte, SDA only changes while SCL is low. In this example,
    electrical noise pulls SDA low for a moment while SCL is high. This looks
    like a start followed by a stop in the middle of a byte, which isn't valid:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-io-error.svg"
    </figure>

??? failure "hal::resource_unavailable_try_again: the bus isn't free"

    A start requires both wires to be high, because SDA then changes from high
    to low. This isn't possible if a wire is stuck low, for example because it
    has no pull-up resistor. The dotted line shows what SDA should look like. It
    also isn't possible while another controller is using the bus:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-bus-in-use.svg"
    </figure>

    Two controllers can also start at the same time. See [Multiple
    Controllers](#multiple-controllers-sharing-a-bus-with-another-controller).

??? failure "hal::device_or_resource_busy: two threads use the bus"

    Thread 1 is in the middle of a transaction when thread 2 starts another one
    on the same bus, but the bus can only perform one transaction at a time:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/i2c-two-threads.svg"
    </figure>

    A driver throws this exception if it detects the second transaction, but not
    every driver can. Others, such as the drivers for the STM32F1, usually throw
    `hal::resource_unavailable_try_again`, because the bus is in use. The
    transactions can also disturb each other, so don't rely on an exception. Use
    a [lock](#locks-sharing-a-bus-between-threads) instead.

A failed transaction isn't retried automatically. Your application determines
how to respond, for example by trying again, using a backup device, or stopping.
See [Error Handling](../user_guide/error_handling.md).

### **Clock Stretching:** Devices that need more time

A device that needs more time to respond can hold SCL low, and the controller
has to wait until the device releases it. This is called **clock stretching**.
To prevent your application from waiting forever, every transaction has a time
limit. The limit is twice the time that the bytes take at the clock rate of the
bus, plus an additional time called the **slack**, which is 1 ms by default.

This is sufficient for most devices. If the datasheet of your device specifies a
longer clock stretching time, increase the slack. For example, an SHT21 can hold
the clock for 85 ms during a measurement, so its bus requires a slack of 86 ms:

```cpp
hal::stm32f1::polled_i2c i2c(
  hal::stm32f1::peripheral::i2c1, clock, { .slack = 86ms });
```

If your program uses a scheduler, such as FreeRTOS, another thread can also
interrupt a transaction. In this case, the slack should be longer than the
maximum time that the other threads can run.

## 🧵 **Locks:** Sharing a bus between threads

If a single thread uses the bus, its drivers can share the bus directly. If two
threads use the bus, one thread can start a transaction while the other thread's
transaction is still in progress. Both transactions would then fail or return
incorrect data.

A [`hal::thread_safe_i2c`][thread_safe_i2c] prevents this. It's a `hal::i2c`
that only starts a transaction once the previous one is complete. Its
constructor takes a function that creates the bus, and a lock:

```cpp
hal::thread_safe_i2c i2c(
  [&] {
    return hal::stm32f1::polled_i2c(hal::stm32f1::peripheral::i2c1, clock);
  },
  mutex);

hal::sensor::tmp102 temperature(i2c);
hal::sensor::icm20948 imu(i2c);
```

The bus is created inside of the `hal::thread_safe_i2c`, so no thread can access
the bus directly without the lock.

`mutex` is a [`hal::basic_lock`][basic_lock], which only allows one thread at a
time to use the bus. The library for your
[scheduler](../user_guide/schedulers.md) provides one. For FreeRTOS, use
[`hal::freertos::mutex`][freertos_mutex] from `libhal-freertos`:

```cpp
hal::freertos::mutex mutex;
```

A `hal::thread_safe_i2c` only protects the bus, not the drivers. If two threads
use the same `temperature` object, that object also requires a lock.

## 👥 **Multiple Controllers:** Sharing a bus with another controller

I2C supports multiple controllers on the same bus, such as two microcontrollers
that read the same sensor. Only one of them can use the bus at a time. If the
bus is in use by another controller, a transaction throws
`hal::resource_unavailable_try_again`.

If two controllers start at the same time, both transmit until their bits are
different. A controller that transmits a 1 releases SDA, and one that transmits
a 0 pulls it low, so the 0 wins. The controller that transmitted the 1 reads a
0, and stops immediately. This is called **arbitration**. In this example,
controller A addresses `0x48`, and controller B addresses `0x4A`:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/i2c-arbitration.svg"
</figure>

The transaction of controller A continues normally, and the one of controller B
throws `hal::resource_unavailable_try_again`.

A [`hal::retrying_i2c`][retrying_i2c], from `libhal-util`, retries the
transaction automatically:

```cpp
hal::stm32f1::polled_i2c bus(hal::stm32f1::peripheral::i2c1, clock);
hal::retrying_i2c i2c(bus, clock);
hal::sensor::tmp102 temperature(i2c);
```

By default, it waits 1 ms between attempts. If the bus is still in use after 25
ms, it throws `hal::io_error`, because one of the wires is likely stuck low.
Both times can be changed.

If possible, use a single controller, so that a transaction never has to wait
for another controller.

## 🛠️ **Using a Bus:** Writing a class that needs one

To use a device in several projects, turn its code into a driver. [Writing a
Driver](../contributor_guide/writing_a_driver.md) explains this step by step,
and its example is an I2C temperature sensor, the TMP102.

To add support for new hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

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
[ti_pull_up]: https://www.ti.com/lit/an/slva689/slva689.pdf
[thread_safe_i2c]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I0EN3hal15thread_safe_i2cE
[timed_out]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9timed_outE
[try_again]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal30resource_unavailable_try_againE
[write]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4N3hal5writeERN3hal3i2cEN3hal4byteEN3mem12scatter_spanIKN3hal4byteEEE
[write_then_read]: https://libhal.github.io/api/libhal-util/main/i2c.html#_CPPv4I_NSt6size_tEEN3hal15write_then_readENSt5arrayIN3hal4byteE13bytes_to_readEERN3hal3i2cEN3hal4byteEN3mem12scatter_spanIKN3hal4byteEEE
