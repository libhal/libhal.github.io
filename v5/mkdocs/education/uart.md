# UART: Universal Asynchronous Receiver/Transmitter

A UART sends bytes between two devices over two wires called the transmit (TX)
and receive (RX) lines. It's often called a **serial port**. You'll use one to
see your program's output on a computer, and to talk to devices such as GPS
receivers and Bluetooth modules.

## ⚙️ **Frames and Baud Rate:** How a UART works

Each wire carries data in one direction. So what one device sends (**TX**) goes
to where the other receives (**RX**):

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/uart-wiring.svg"
</figure>

The TX and RX wires idle at a high voltage. To transmit a byte, the UART pulls
its TX pin low for one bit, called the **start bit**. Then it sends the 8 bits
of the byte, and ends with a high bit, called the **stop bit**. Together, that's
called a **frame**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/uart-frame.svg"
</figure>

Unlike I2C and SPI, a UART has no clock wire. The other device can send a byte
at any time, so the receiver waits for the start bit, and then uses its own
clock to read the rest. That's why it's called **asynchronous**. For this to
work, both devices have to agree on how long a bit is. This is the **baud
rate**, the number of bits each second. The most common one is 115,200, which
sends about 11,500 bytes each second.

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

When you connect a device, look up its baud rate in its datasheet.
A few devices also need a parity bit or a second stop bit, which are in the same
[settings][serial_settings]. Without settings, you get 115,200 baud, no parity
and one stop bit, which suits most devices.

Each driver uses certain pins, which are listed in its API docs. For example,
these are the pins of [`hal::stm32f1::usart`][usart]:

| Port     | TX   | RX   |
| -------- | ---- | ---- |
| `usart1` | PA9  | PA10 |
| `usart2` | PA2  | PA3  |
| `usart3` | PB10 | PB11 |

To find these pins on your board, look at its **pinout**. That's a picture of
the board that shows the name of each pin. Also check that your board doesn't
already use them for something else.

## 📤 **Transmit (TX):** Sending data

`hal::write()` sends text or bytes, and returns when all of it is sent:

```cpp
using namespace std::string_view_literals;

hal::write(serial, "Hello!\n"sv);
hal::write(serial, { 0xB5, 0x62 });
```

At 115,200 baud, 100 bytes take almost 9 ms.

## 📥 **Receive (RX):** Reading data

Bytes are received automatically in the background, using either interrupts or
DMA, and stored in the receive buffer. These are the APIs to access them:

- `receive_count()` is how many bytes have arrived since the port was created.
  It only goes up.
- `receive_buffer()` gives you the bytes.

Remember the count of the last byte that you read. Everything after it is new:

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

### **Circular Buffer:** Why you can't wait too long

The count can exceed the size of the buffer, because it counts every byte that
the port has received since it was created. You can still use it directly as an
index, because `receive_buffer()` returns a `hal::circular_span`. If the index
in `buffer[index]` is past the end of the buffer, it wraps around to the
beginning.

This also means that new bytes replace the oldest ones. If your program reads
too late, you lose data:

```cpp
if ((serial.receive_count() - next) > serial.receive_buffer().size()) {
  // Some bytes are gone
}
```

So make the buffer large enough for everything that can arrive between two
reads. At 115,200 baud, that's about 12 bytes for each millisecond.

### **Independent Readers:** Reading the same bytes twice

A program can have multiple readers of the same serial port. Each part of your
program can have its own `next`, and read the same bytes without disturbing the
others.

### **Interrupts:** Reacting right away

The loop above checks every 10 ms, which is fine for most devices. If you need
to react faster, a [`hal::serial_interrupt`][serial_interrupt] can tell you when
bytes stop arriving, or when half of the buffer is full.

<!-- TODO(libhal/libhal-arm-mcu#330): Show hal::stm32f1::usart::interrupt here
     once it's merged. -->

The first driver for it, for the STM32F1, is still
[in review](https://github.com/libhal/libhal-arm-mcu/pull/330).

## 🛠️ **Using a Serial Port:** Writing a class that needs one

Keeping track of the next byte is easy to get wrong, so put it in a class. This
one gives you one new byte at a time:

```cpp
class byte_reader final
{
public:
  explicit byte_reader(hal::ref<hal::serial> p_port [[clang::lifetimebound]])
    : m_port(p_port)
    , m_next(p_port->receive_count())
  {
  }

  /// The next byte, or nothing if no new one has arrived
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

[`hal::ref`][ref] is a reference that a class can store. The class doesn't own
the port, it only uses it. `[[clang::lifetimebound]]` lets the compiler warn you
if the port is destroyed before the class.

This reads everything that has arrived:

```cpp
byte_reader reader(serial);

while (auto const value = reader.read()) {
  use_byte(*value);
}
```

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). If you want to support new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "Nothing arrives"

    1. TX goes to RX, and RX goes to TX. This is the most common mistake.
    2. The grounds of both devices are connected.
    3. Connect your own TX to your own RX. If you receive what you send, your
       code and pins are fine, and the problem is the other device.

??? failure "I get the wrong characters"

    The baud rates are different. Try the common ones: 9,600, 19,200, 38,400,
    57,600 and 115,200.

    If only some characters are wrong, the clock of one device may not be exact
    enough. A lower baud rate doesn't fix that, but a crystal does.

??? failure "The constructor throws hal::operation_not_supported"

    Your chip can't make that baud rate, or the driver can't use that
    peripheral. For example, `hal::stm32f1::usart` only works with `usart1`,
    `usart2` and `usart3`.

??? failure "The device has a port named RS-232"

    RS-232 sends the same bytes, but with voltages from -15 V to 15 V. A
    microcontroller's pin is made for 0 V to 3.3 V or 5 V, so that can destroy
    the transistors inside it. Use an adapter, such as a MAX3232, which converts
    the voltages.

[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[serial]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serialE
[serial_interrupt]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal16serial_interruptE
[serial_settings]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serial8settingsE
[usart]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/usart.html#_CPPv4N3hal7stm32f15usartE
