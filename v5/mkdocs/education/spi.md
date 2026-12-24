# SPI: Serial Peripheral Interface

SPI is a fast way to connect chips to your platform. SD cards, displays, flash
memory and many sensors use it.

## ⚙️ **Controller and Devices:** How SPI works

One **controller**, which is usually your platform, talks to one or more
**devices**. They all share three wires, and each device has a fourth one of its
own:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/spi-bus.svg"
</figure>

| Wire | What it does | Also called |
| --- | --- | --- |
| **SCK** | The controller's clock. One bit moves with each pulse. | SCLK, CLK |
| **COPI** | Controller out, peripheral in | MOSI, SDI, DIN |
| **CIPO** | Controller in, peripheral out | MISO, SDO, DOUT |
| **CS** | Chip select. It's low for the device that the controller talks to. | SS, NSS |

A device ignores the bus while its CS wire is high. So only one device talks at
a time, and they don't need addresses.

**Data moves both ways at once.** For each bit that the controller sends, it
also receives one. If you only want to read, the controller still has to send
something, usually `0xFF`. If you only want to write, you ignore what comes
back.

!!! example "Try it: the SPI Bus Visualizer"

    Choose a command, send it to one of two simulated devices, and watch every
    wire, one bit at a time. It runs in your browser, so you don't need any
    hardware.

    [🎛️ Open the visualizer](../visualizations/spi.html){ .md-button .md-button--primary target=_blank }

### Learn more about SPI

**🎥 Watch:** this 12 minute video by Rohde & Schwarz explains the signals on the
wires.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/0nVNwozXsIc" title="Understanding SPI, a video by Rohde &amp; Schwarz" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial goes into more detail.

[Open SparkFun's SPI tutorial](https://learn.sparkfun.com/tutorials/serial-peripheral-interface-spi/all){ .md-button .md-button--primary target=_blank }

## 🧱 **Channels:** Connecting devices to the bus

You need three things: a bus, a CS pin for each device, and a **channel** for
each device. A channel is a [`hal::spi_channel`][spi_channel], and it's what
drivers use. For example, this connects a flash memory and a display to an
STM32F103. On another chip, only the drivers for the bus and the pins change:

```cpp
hal::no_op_lock lock;
hal::spi_bus_manager bus(
  [] { return hal::stm32f1::spi(hal::stm32f1::peripheral::spi1); }, lock);

hal::stm32f1::output_pin flash_select({ .port = 'A', .pin = 4 });
hal::stm32f1::output_pin display_select({ .port = 'B', .pin = 0 });

hal::spi_bus_channel flash(bus, flash_select, { .clock_rate = 10 * MHz });
hal::spi_bus_channel display(bus, display_select, { .clock_rate = 4 * MHz });
```

- **`hal::stm32f1::spi`** is the driver for the chip's SPI hardware. The pins
  depend on the chip. Here, `spi1` uses PA5 for SCK, PA6 for CIPO and PA7 for
  COPI.
- **[`hal::spi_bus_manager`][spi_bus_manager]** makes sure that only one device
  uses the bus at a time. It creates the bus itself, so that nothing else can
  use it by mistake.
- **[`hal::spi_bus_channel`][spi_bus_channel]** controls the CS pin of one
  device, and remembers its settings.

Now give each channel to a driver.

There are two kinds of drivers for an SPI bus:

| Driver | How it works | Good for |
| --- | --- | --- |
| One for your chip's SPI hardware, such as `hal::stm32f1::spi` | The hardware moves the bytes. If it uses [DMA](dma.md), the processor can sleep or run other code. | Almost everything |
| [`hal::bit_bang_spi`][bit_bang_spi] | The processor switches ordinary pins. This is much slower, for example about 180 kHz on an STM32F103. | Platforms with no SPI hardware left |

### **Clock Rate and Mode:** Choosing the settings

Each device has its own settings, so a slow one doesn't slow down the others:

- **`clock_rate`** is the fastest that the device can go, from its datasheet.
  The bus uses the closest rate that isn't faster. The default is 1 MHz.
- **`bus_mode`** says when bits are read. There are four modes, `m0` to `m3`,
  and most devices use `m0`, the default. The datasheet may call them **CPOL**
  and **CPHA** instead:

| Mode | CPOL | CPHA |
| --- | --- | --- |
| `hal::spi_mode::m0` | 0 | 0 |
| `hal::spi_mode::m1` | 0 | 1 |
| `hal::spi_mode::m2` | 1 | 0 |
| `hal::spi_mode::m3` | 1 | 1 |

`flash.clock_rate()` tells you the exact rate that you got.

## 💬 **Chip Select:** Talking to a device yourself

If libhal has no driver for your chip, you can talk to it directly. Most devices
expect a command first, and then answer. Command `0x9F` asks a flash memory who
made it:

```cpp
std::array<hal::byte, 3> read_id(hal::spi_channel& p_flash)
{
  std::lock_guard const selected(p_flash);
  return hal::write_then_read<3>(p_flash, { 0x9F });
}
```

`std::lock_guard` needs `#include <mutex>` at the top of your file. It selects
the device by pulling its CS wire low, and lets it go at the end of the
function. **You need this whenever one message has several parts.** Without it,
the CS wire goes high after each part, and the device forgets the command before
you read the answer.

If everything is in one `transfer()`, you don't need it, because a channel
selects its device by itself:

```cpp
flash.transfer({ 0x06 });  // One command, with no answer
```

These are the functions that you can use:

| Function | What it does |
| --- | --- |
| `transfer(out, in)` | Sends and receives at the same time. If one buffer is shorter, it sends `0xFF` or ignores the rest. |
| `hal::write(channel, out)` | Only sends |
| `hal::read<2>(channel)` | Only receives, here 2 bytes |
| `hal::write_then_read<3>(channel, out)` | Sends first, and then receives 3 bytes |

## 🧵 **Locks:** Sharing a bus between threads

`hal::no_op_lock` does nothing, so it's only right if one thread uses the bus.
If several do, give the manager a real lock, such as a FreeRTOS mutex. A thread
that selects a device then waits until the others are done:

```cpp
hal::freertos::mutex lock;
hal::spi_bus_manager bus(
  [] { return hal::stm32f1::spi(hal::stm32f1::peripheral::spi1); }, lock);
```

**Never select two devices at once in the same thread.** Both would answer on
the CIPO wire. If one pulls it high while the other pulls it low, that's a short
circuit: a large current flows from one chip through the other, and can destroy
them. The manager doesn't let that happen. With a `hal::no_op_lock`, it throws
`hal::device_or_resource_busy`. With a real lock, the thread waits for itself
forever.

## 🛠️ **Using a Channel:** Writing a class that needs one

To use a device in several places, put its commands in a class. The class knows
the clock rate and the mode that the device needs, so it sets them itself with
`configure()`:

```cpp
class flash_memory final
{
public:
  explicit flash_memory(
    hal::ref<hal::spi_channel> p_channel [[clang::lifetimebound]])
    : m_channel(p_channel)
  {
    m_channel->configure({ .clock_rate = 10 * MHz });
  }

  std::array<hal::byte, 3> read_id()
  {
    std::lock_guard const selected(*m_channel);
    return hal::write_then_read<3>(*m_channel, { 0x9F });
  }

private:
  hal::ref<hal::spi_channel> m_channel;
};
```

[`hal::ref`][ref] is a reference that a class can store. The class doesn't own
the channel, it only uses it. `[[clang::lifetimebound]]` lets the compiler warn
you if the channel is destroyed before the class.

Create the channel first, and then pass it in:

```cpp
hal::spi_bus_channel flash(bus, flash_select);
flash_memory memory(flash);

auto const id = memory.read_id();
```

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). If you want to support new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

SPI has no way to say that a device isn't there. If a wire is loose, you get
wrong data instead of an exception. That's why many drivers first read a chip's
ID.

??? failure "Every byte is 0xFF or 0x00"

    The device isn't answering. Check these in order:

    1. It has power, and its ground is connected to your platform's ground.
    2. COPI goes to the device's data **input**, and CIPO comes from its data
       **output**. The names on the device can be confusing, such as SDI and
       SDO.
    3. The right CS pin is connected, and goes low during the transfer.

??? failure "The bytes are wrong, or shifted by one bit"

    Try another `bus_mode`. If that doesn't help, use a lower `clock_rate`, such
    as 500 kHz. If it works then, your wires may be too long.

??? failure "The first answer is wrong, but the others are right"

    The CS wire probably goes high between the command and the answer. Use one
    `std::lock_guard` for both.

??? failure "The constructor throws hal::operation_not_supported"

    The bus can't go as slowly as you asked. The limit depends on your chip and
    its clocks. For example, `spi1` of an STM32F103 can't go below about 281 kHz
    when the chip runs at 72 MHz.

[bit_bang_spi]: https://libhal.github.io/api/libhal-util/main/spi.html#_CPPv4N3hal12bit_bang_spiE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[spi_bus_channel]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal15spi_bus_channelE
[spi_bus_manager]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4I0EN3hal15spi_bus_managerE
[spi_channel]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal11spi_channelE
