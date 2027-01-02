# UART: Universal Asynchronous Receiver/Transmitter

A UART sends bytes between two devices over two wires called the transmit (TX)
and receive (RX) lines. It's often called a **serial port**. You'll use one to
see your program's output on a computer, and to talk to devices such as GPS
receivers and Bluetooth modules.

## ⚙️ **Frames and Baud Rate:** How a UART works

Each wire carries data in one direction. The TX line of each device connects to
the RX line of the other, and both devices must share [a common
ground](../foundations/electrical_basics.md#ground-the-point-that-voltages-are-measured-from):

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/uart-wiring.svg"
</figure>

The TX and RX wires idle at a high voltage. To transmit a byte, the UART pulls
its TX pin low for one bit, called the **start bit**. Then it sends the 8 bits
of the byte, and ends with a high bit, called the **stop bit**. This sequence of
bits is called a **frame**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/uart-frame.svg"
</figure>

Unlike I2C and SPI, a UART has no clock wire. The other device can send a byte
at any time, so the receiver waits for the start bit, and then uses its own
clock to read the rest. This is why it's called **asynchronous**. For this to
work, both devices must be configured with the same **baud rate**, which is the
number of bits transmitted per second. The most common baud rate is 115,200,
which transfers about 11,500 bytes per second.

### Learn more about UART

**🎥 Watch:** this video by Rohde & Schwarz explains the signals on the wires.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/sTHckUyxwp8" title="Understanding UART, a video by Rohde &amp; Schwarz" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial covers the wiring and common mistakes.

[Open SparkFun's serial tutorial](https://learn.sparkfun.com/tutorials/serial-communication/all){ .md-button .md-button--primary target=_blank }

## 🧱 **Serial Port:** Creating one

In libhal, a UART is represented as a serial port, with the
[`hal::serial`][serial] interface. Each `hal::serial` needs a **receive
buffer**, which stores the bytes that the port receives. For example, here is
how to create a serial port on an STM32F103:

```cpp
std::array<hal::byte, 128> receive_buffer{};

hal::stm32f1::usart serial(hal::stm32f1::peripheral::usart2,
                           receive_buffer,
                           { .baud_rate = 9600 * Hz });
```

On another platform, replace `hal::stm32f1::usart` with that platform's serial
port driver.

When you connect a device, look up its baud rate, parity and number of stop bits
in its datasheet, and pass them to the driver as
[`hal::serial::settings`][serial_settings]. The default settings are 115,200
baud, no parity and one stop bit, which work with most devices.

The pins that a port uses are determined by its driver. [Finding Your
Pins](pins.md) explains how to look them up, and how to locate them on your
board.

## 📤 **Transmit (TX):** Sending data

`hal::write()` transmits text or bytes, and returns once all of the data has
been transmitted:

```cpp
using namespace std::string_view_literals;

hal::write(serial, "Hello!\n"sv);
hal::write(serial, { 0xB5, 0x62 });
```

The time this takes depends on the baud rate. For example, transmitting 100
bytes at 115,200 baud takes about 9 ms.

## 📥 **Receive (RX):** Reading data

Bytes are received automatically in the background, using either interrupts or
[DMA](dma.md), and stored in the receive buffer. These are the APIs to access
them:

- `receive_count()` returns the total number of bytes that the port has received
  since it was created.
- `receive_buffer()` returns the receive buffer, which contains the received
  bytes.

To determine when new data has arrived, save the receive count in a variable,
and compare it with the receive count retrieved later. In this example, `next`
is the index of the next unread byte:

```cpp
hal::usize next = serial.receive_count();

while (true) {
  auto const buffer = serial.receive_buffer();
  while (next != serial.receive_count()) {
    use_byte(buffer[next]);
    next++;
  }
  hal::sleep_for(10ms);
}
```

This loop is the simplest way to start, but it **polls**: it wakes up every 10
ms to check for data, even if there is none. In a real application, [wait for an
interrupt](#interrupts-waiting-for-data-without-polling) instead.

### **Circular Buffer:** Reaching the end of the buffer

When the number of received bytes exceeds the size of the receive buffer, the
port starts again at the beginning of the buffer and overwrites the oldest data.
This is called a **circular buffer**. For example, this is what happens to a
buffer of 8 bytes:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/uart-circular-buffer.svg"
</figure>

The receive count isn't reset when this happens, so it can be larger than the
size of the buffer. You can still use it directly as an index, because
`receive_buffer()` returns a `hal::circular_span`. If the index in
`buffer[index]` is past the end of the buffer, it wraps around to the beginning.

If more bytes arrive between two reads than the buffer can store, the oldest
unread bytes are lost. To detect this, compare the number of unread bytes with
the size of the buffer:

```cpp
if ((serial.receive_count() - next) > serial.receive_buffer().size()) {
  // Some of the unread bytes were overwritten
}
```

### **Buffer Size:** Choosing the size of the receive buffer

The size of the receive buffer determines two things:

- **How often your program has to read:** The buffer should be large enough to
  store all of the bytes that can arrive between two reads. Otherwise, unread
  bytes are overwritten.
- **How often the processor is interrupted:** It's common for DMA peripherals to
  generate an interrupt each time the buffer fills completely, which the driver
  uses to calculate the receive count. A small buffer fills very often, so its
  interrupts take processing time away from the rest of your program. With a
  buffer of 1 byte, every byte generates an interrupt, which is exactly what DMA
  is meant to avoid.

Some DMA peripherals can write to a circular buffer without any interrupts. As a
general rule, though, use a reasonably large receive buffer, so that your
program works well with either kind.

This table shows both effects for data that's received continuously at 115,200
baud, with one interrupt each time the buffer fills completely:

| Buffer size | Time until it fills | Interrupts per second |
| --- | --- | --- |
| 1 byte | 0.09 ms | 11,520 |
| 16 bytes | 1.4 ms | 720 |
| 128 bytes | 11 ms | 90 |
| 512 bytes | 44 ms | 23 |

At a higher baud rate, the buffer fills faster, so use a larger one. If a driver
relies on these interrupts, and the buffer is so small that it fills again
before the previous interrupt is handled, those bytes are missing from the
receive count.

### **Independent Readers:** Sharing a port within a program

A program can have multiple readers of the same serial port. Each reader saves
its own receive count, such as `next` in the example above, so it can read the
same bytes without affecting the others.

### **Interrupts:** Waiting for data without polling

**Don't keep checking for data. Wait for it, and let the processor do something
else in the meantime:**

- **With a scheduler,** your other threads run while this one waits.
- **Without one,** the processor sleeps, which saves power.

Your program also responds sooner, because it doesn't have to wait for the next
check.

The [`hal::serial_interrupt`][serial_interrupt] interface makes this possible.
It runs a callback when data arrives, and the callback wakes up the code that's
waiting.

On an STM32F103, create it from the port. This needs `libhal-arm-mcu`
2.0.0-alpha.24 or newer:

```cpp
hal::stm32f1::usart::interrupt serial_interrupt(serial);
```

Then write the callback. It uses a
[`hal::notifier`](../user_guide/waiting.md#wait-for-an-event) to wake up the
code that waits:

```cpp
class receive_waiter final : public hal::serial_receive_callback
{
public:
  /// Sleeps until the receive count is no longer p_count
  void wait_for_data(hal::serial& p_port, hal::usize p_count)
  {
    hal::notifier::scope waiting(m_notifier, hal::notifier::no_disarm{});
    while (p_port.receive_count() == p_count) {
      waiting.wait();
    }
  }

private:
  void callback(hal::serial_event) noexcept override
  {
    m_notifier.notify();
  }

  hal::notifier m_notifier;
};
```

Now the loop waits until there's data to read:

```cpp
receive_waiter receiver;
auto const subscription = serial_interrupt.on_receive(
  receiver, hal::serial_event::idle | hal::serial_event::high_water);

hal::usize next = serial.receive_count();

while (true) {
  receiver.wait_for_data(serial, next);

  auto const buffer = serial.receive_buffer();
  while (next != serial.receive_count()) {
    use_byte(buffer[next]);
    next++;
  }
}
```

The callback doesn't run for every byte. You choose which events it runs for:

- **`idle`:** the other device has stopped sending. On the STM32F103, this is
  after the RX line has been quiet for the length of one frame, which is 87 µs
  at 115,200 baud.
- **`high_water`:** the receive buffer has filled to its middle or to its end.
  Without this, a long message could overwrite unread bytes before the line goes
  idle.

The callback stays registered until `subscription` is destroyed. A port can only
have one callback at a time, so a second `on_receive()` throws
`hal::subscription_busy`.

[Interrupts](../user_guide/interfaces.md#interrupts) lists the rules for writing
a callback.

## 🛠️ **Using a Serial Port:** Writing a class that needs one

Instead of tracking the receive count in several places, you can put it in a
class. This class returns the received bytes one at a time:

```cpp
class byte_reader final
{
public:
  explicit byte_reader(hal::ref<hal::serial> p_port [[clang::lifetimebound]])
    : m_port(p_port)
    , m_next(p_port->receive_count())
  {
  }

  /// Returns the next unread byte, or std::nullopt if there is none
  std::optional<hal::byte> read()
  {
    if (m_next == m_port->receive_count()) {
      return std::nullopt;
    }
    hal::byte const value = m_port->receive_buffer()[m_next];
    m_next++;
    return value;
  }

private:
  hal::ref<hal::serial> m_port;
  hal::usize m_next;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the port without owning it, so the port must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

This code reads all of the bytes that have been received so far:

```cpp
byte_reader reader(serial);

while (auto const value = reader.read()) {
  use_byte(*value);
}
```

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "No data is received"

    Check the following:

    1. The TX line of each device is connected to the RX line of the other.
       Connecting TX to TX is the most common mistake.
    2. The grounds of both devices are connected.
    3. Your own port works. Connect its TX pin to its RX pin, and transmit some
       data. If you receive the same data, then your code and pins are correct,
       and the problem is with the other device or its wiring.

??? failure "The received data is incorrect"

    The two devices are likely configured with different baud rates. Common baud
    rates are 9,600, 19,200, 38,400, 57,600 and 115,200.

    If only some of the bytes are incorrect, the clock of one of the devices may
    not be accurate enough. A lower baud rate doesn't fix this, because the
    error is a percentage of the length of each bit. Use a more accurate clock
    source, such as a crystal.

??? failure "The constructor throws hal::operation_not_supported"

    Either the chip can't generate the requested baud rate, or the driver
    doesn't support that peripheral. The supported peripherals are listed in the
    driver's API docs.

??? failure "The device has an RS-232 port"

    RS-232 uses the same frames, but at voltages between -15 V and 15 V. The
    pins of a microcontroller are only rated for 0 V to 3.3 V or 5 V, so
    connecting them directly can destroy the transistors in the chip. Use a
    level converter, such as a MAX3232, between the two devices.

[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[serial]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serialE
[serial_interrupt]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal16serial_interruptE
[serial_settings]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serial8settingsE
