# CAN Bus: Controller Area Network

CAN is a bus that connects many devices with two wires, and is designed to work
in environments with a lot of electrical noise. It's used in cars, and in robots
to control motors and monitor batteries.

## ⚙️ **Differential Signals:** How CAN works

All devices share the same two wires, **CANH** and **CANL**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-bus.svg"
</figure>

A device transmits a bit by changing the voltage difference between the two
wires, which is called a **differential signal**:

- **A 0 is dominant:** the device connects CANH to its supply voltage, and CANL
  to ground. Current flows through the resistors between the wires, and drives
  the wires apart. The difference is about 2 V.
- **A 1 is recessive:** the device releases both wires. The resistors between
  the wires bring them back to the same voltage, so the difference is about 0 V.

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-dominant.svg"
</figure>

This simplified circuit has three kinds of resistors. The values are typical for
a device with a 5 V supply:

- **120 Ω:** the [termination resistors](#termination-preventing-reflections) at
  the two ends of the bus. They're similar to the pull-up resistors of
  [I2C](i2c.md), but they connect the two wires to each other instead of to the
  supply voltage.
- **30 kΩ:** resistors inside every device. The 120 Ω resistors only make the
  released wires equal. The 30 kΩ resistors keep both of them at about 2.5 V, so
  that they don't [float](gpio.md#input-pins-reading-a-button). They're too
  large to affect a 0.
- **45 Ω:** this isn't a real resistor. Each switch is a
  [transistor](../foundations/electrical_basics.md#transistors-switches-without-moving-parts)
  with a diode, which protects the device from high voltages on the bus.
  Together, they lose about 1.5 V, the same as a 45 Ω resistor would. This is
  why CANH is at 3.5 V instead of 5 V, and CANL at 1.5 V instead of 0 V.

The voltages depend on the device, but only the difference between the wires
matters. For an example with real values, see the [SN65HVD1050's
datasheet][sn65hvd1050].

??? question "Where does the 2.5 V come from?"

    Each device creates it from its own 5 V supply, with a [voltage
    divider](adc.md#voltage-divider-measuring-a-higher-voltage). Two equal
    resistors divide the 5 V in half, and a third resistor connects the result
    to the wire. Each wire has its own circuit:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/can-middle-voltage.svg"
    </figure>

    The previous picture shows each of these circuits as a single 30 kΩ resistor
    to 2.5 V, because they have almost the same effect on the wire.

    These are the values in the [SN65HVD1050's datasheet][sn65hvd1050], under
    "Equivalent Input and Output Schematic Diagrams". Other devices can use a
    different circuit.

Electrical noise affects both wires almost equally, so the difference between
them stays the same. In the following graph, the noise moves the wires up and
down, but they're always 2 V apart during a 0. This allows CAN to work close to
sources of noise, such as motors:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-differential.svg"
</figure>

A CAN bus has no central controller. Any device can transmit a message, and
every other device on the bus receives it.

### **Messages:** IDs and data

A message consists of several parts. Your program sets the green ones, and the
CAN peripheral adds the rest:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-message.svg"
</figure>

- **The ID** identifies the content of the message instead of its receiver. For
  example, `0x141` could be the speed of motor 1.
- **The flags** contain the type of the message, such as whether its ID is
  extended.
- **The length** is the number of data bytes.
- **The data** contains up to 8 bytes.
- **The checksum** allows the other devices to detect a corrupted message. The
  hardware calculates and checks it, so your program doesn't have to.

This is a message with a **standard** ID. An **extended** ID has 29 bits instead
of 11, so it ranges from 0 to `0x1FFF'FFFF`.

### **Arbitration:** When two devices transmit at the same time

If two devices start to transmit at the same time, the message with the lower ID
is transmitted first, and the other device retries automatically. This is called
**arbitration**, and no data is lost.

In this example, device A transmits an emergency stop with the ID `0x010`, while
device B transmits the speed of a motor with the ID `0x141`. The first bit is
always a 0, which marks the start of a message:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-arbitration.svg"
</figure>

Each device compares the bits on the bus with the ones that it transmits. If one
device transmits a 0 and another a 1, the bus is 0, because a 0 is dominant.
Device B transmits a 1 but reads a 0, so it stops, and transmits its message
again after the one from device A.

Use the lowest IDs for the most important messages.

### **Acknowledgment:** Verifying that a message was received

At the end of each message, the transmitter releases the bus for one bit. Every
other device that received the message correctly transmits a 0 during this bit,
which is called the **acknowledgment** (ACK). If the bit stays 1, no device
received the message, and the transmitter tries again:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-acknowledgment.svg"
</figure>

For this reason, **a CAN bus requires at least two devices**. An acknowledgment
doesn't mean that the intended device received the message, because any device
on the bus can transmit it.

### Learn more about CAN

**🎥 Watch:** this 11 minute video by Electronoobs builds a small CAN network.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/JZSCzRT9TTo" title="CAN Bus: Serial Communication - How It Works?, a video by Electronoobs" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** Texas Instruments' introduction covers everything, including how the
bits look on the wires.

[Open TI's introduction to CAN](https://www.ti.com/lit/an/sloa101b/sloa101b.pdf){ .md-button .md-button--primary target=_blank }

## 🔌 **Transceivers and Termination:** Wiring it up

- **A CAN transceiver chip.** A microcontroller can't drive the two wires of the
  bus directly. A transceiver, such as an SN65HVD230, connects its TX and RX
  pins to the bus.
- **Two 120 Ω resistors**, one at each end of the bus, which are called
  **termination** resistors. See
  [Termination](#termination-preventing-reflections).
- **The same baud rate for every device.** A device with a different baud rate
  reads the bits at the wrong times, so it detects every message as corrupted.
  It then transmits an error signal, which interrupts the message for all of the
  devices. Common baud rates are 1 MHz, 500 kHz, 250 kHz and 125 kHz.

### **Termination:** Preventing reflections

Without the resistors, a signal is reflected at the ends of the wires, similar
to an echo. The reflections interfere with the following bits. A device reads a
0 if the difference between the wires is above 0.9 V, so it reads some of the
bits incorrectly, which are marked in purple. This diagram is simplified:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-termination.svg"
</figure>

To verify the termination, turn off all of the devices, and measure the
resistance between CANH and CANL:

| Resistance | What it means |
| --- | --- |
| About 60 Ω | Correct: there are two resistors |
| About 120 Ω | One resistor is missing |
| About 40 Ω | There are three resistors. Remove the one that isn't at an end. |
| Much higher | Both resistors are missing, or a wire is broken |

## 🧱 **Interfaces:** Creating the bus

For example, here is how to connect an STM32F103 to a bus with a baud rate of
500 kHz:

```cpp
hal::no_op_lock lock;
hal::stm32f1::can can(lock, { .baud_rate = 500 * kHz });

std::array<hal::can_message, 16> receive_buffer{};
hal::stm32f1::can::transceiver transceiver(can, receive_buffer);
```

On another platform, replace `hal::stm32f1::can` with that platform's CAN
driver. To find the pins that it supports, see [Finding Your Pins](pins.md).

The features of a CAN peripheral are divided into several interfaces. You only
create the ones that your program needs, which keeps the program small:

| Interface | What it does | What uses it |
| --- | --- | --- |
| [`hal::can_transceiver`][can_transceiver] | Transmits and receives messages | Drivers and your application |
| [`hal::can_filter`][can_filter] | Selects which messages are received | Drivers and your application |
| [`hal::can_interrupt`][can_interrupt] | Runs a callback when a message arrives | Drivers and your application |
| [`hal::can_bus_manager`][can_bus_manager] | Changes the baud rate, and reconnects after errors | Only your application |

The lock protects the bus if several threads use it. If your program has a
single thread, use a `hal::no_op_lock`.

## 📤 **Payload:** Sending a message

```cpp
transceiver.send({
  .id = 0x141,
  .length = 2,
  .payload = { 0x01, 0x2C },
});
```

`payload` contains the data, and `length` is the number of bytes to transmit.
For an extended ID, set `.extended = true`.

**`length` must match your data.** Bytes of `payload` that you don't set are 0,
so an incorrect `length` never transmits random data. But the message isn't the
one that you intended. For example, with `.payload = { 0x01, 0x2C }`:

| Length | Transmitted data | What happens |
| --- | --- | --- |
| `.length = 2` | `01 2C` | Correct |
| `.length` isn't set | None | The default is 0, so the message contains no data |
| `.length = 1` | `01` | The second byte is missing |
| `.length = 4` | `01 2C 00 00` | Two additional bytes, which are 0 |
| `.length` is more than 8 | Depends on the driver | Invalid, because a message contains up to 8 bytes |

`send()` doesn't throw an exception for a length from 0 to 8, because the CAN
bus can't know how much data you intended to transmit. The other device might
ignore the message, or use an incorrect value.

If you use the same `hal::can_message` variable for several messages, `payload`
still contains the bytes of the previous message, so a `length` that is too
large transmits those instead of zeros.

`send()` can return before the message has been transmitted. If the driver has
no space for another message, because earlier ones are still waiting, `send()`
waits a short time for one of them to be transmitted. If there is still no space
after that, it throws `hal::timed_out`, and your message isn't transmitted.
[Troubleshooting](#troubleshooting-when-something-goes-wrong) lists the most
common causes.

## 📥 **Filters:** Receiving messages

A **filter** selects the messages to receive by their ID. Messages that no
filter allows are ignored:

```cpp
hal::stm32f1::can::identifier_filters filters(can);
filters[0].allow(0x241);
filters[1].allow(0x242);
```

The filtering is done by the hardware, so the processor doesn't spend any time
on messages that your program doesn't need. There are three kinds of filters:

| Filter | What it allows |
| --- | --- |
| `hal::can_id_filter` | A single ID |
| `hal::can_mask_filter` | A group of IDs that have certain bits in common |
| `hal::can_range_filter` | All IDs between two values |

These are for standard IDs. Each one also has a version for extended IDs, such
as `hal::can_id_ext_filter`. The kinds and the number of filters that are
available depend on the chip, and are listed in the driver's API docs. In the
example above, `identifier_filters` contains four `hal::can_id_filter`s.

To receive all messages, for example during testing, turn off the filters with
the bus manager:

```cpp
hal::stm32f1::can::bus_manager manager(can);
manager.filter_mode(hal::can_message_acceptance::all);
```

### **Finders:** Looking for a certain ID

Messages that pass the filters are stored in the receive buffer. A
[`hal::can_message_finder`][can_message_finder] finds the messages with a
certain ID:

```cpp
hal::can_message_finder motor_status(transceiver, 0x241);

while (true) {
  while (auto const message = motor_status.find()) {
    update_status(message->payload);
  }
  hal::sleep_for(1ms);
}
```

`find()` returns each message once, starting with the oldest, and returns
`std::nullopt` when there are no more. A program can have multiple finders, and
they don't affect each other.

The receive buffer is circular, so new messages overwrite the oldest ones when
it's full. It should be large enough to store all of the messages that can
arrive between two calls.

### **Interrupts:** Responding as soon as a message arrives

A finder only finds a message when your program calls `find()`. A
`hal::can_interrupt` runs your code as soon as a message arrives, even if the
program is doing something else. The CPU pauses the program, runs a function of
yours, which is called the **callback**, and then continues the program.

To write a callback, create a class that inherits from
[`hal::can_receive_callback`][can_receive_callback]. This one stores the speed
of a motor, which arrives as two bytes:

```cpp
class speed_reader final : public hal::can_receive_callback
{
public:
  std::atomic<hal::u16> rpm = 0;

private:
  void callback(hal::can_message const& p_message) noexcept override
  {
    rpm = static_cast<hal::u16>((p_message.payload[0] << 8) |
                                p_message.payload[1]);
  }
};
```

The callback can run at any time, even while the program reads `rpm`.
`std::atomic` ensures that the program never reads a value that is only partly
written.

Then create the interrupt, and pass the callback to `on_receive()`:

```cpp
hal::stm32f1::can::interrupt interrupt(can);
speed_reader left;

// Call left.callback() for each message with the ID 0x241
auto const subscription =
  interrupt.on_receive(left, { .id = 0x241, .mask = 0x1FFF'FFFF });

while (true) {
  show_speed(left.rpm);
  hal::sleep_for(100ms);
}
```

- **The second argument selects the messages** that the callback receives. Each
  1 bit in `mask` is a bit of the ID that must match, so `0x1FFF'FFFF` only
  allows the ID `0x241`. Without this argument, the callback receives every
  message.
- **The hardware filters still apply.** The callback only receives messages that
  a [filter](#filters-receiving-messages) allows, such as
  `filters[0].allow(0x241)`.
- **Keep the subscription** for as long as you need the callback. When the
  subscription is destroyed, the callback is removed.

The program is paused while the callback runs, so keep the callback short, and
never wait or call `send()` in it. An exception that leaves the callback
terminates the program. For more about callbacks, see
[Interrupts](../user_guide/interfaces.md#interrupts).

### **Dispatchers:** Using multiple callbacks

A `hal::can_interrupt` only supports one callback at a time. If a second one is
added, `on_receive()` throws `hal::subscription_busy`. A
[`hal::can_interrupt_dispatcher`][dispatcher] divides the interrupt into
multiple **slots**. Each slot is a `hal::can_interrupt` with its own callback
and its own IDs:

```cpp
hal::stm32f1::can::interrupt interrupt(can);
hal::can_interrupt_dispatcher<2> dispatcher(interrupt);

speed_reader left;
speed_reader right;

auto const left_subscription =
  dispatcher[0].on_receive(left, { .id = 0x241, .mask = 0x1FFF'FFFF });
auto const right_subscription =
  dispatcher[1].on_receive(right, { .id = 0x242, .mask = 0x1FFF'FFFF });
```

Some drivers take a `hal::can_interrupt` in their constructor, and call
`on_receive()` themselves. To use several of these drivers, pass a different
slot to each one.

## 🚨 **Bus-Off:** When a device disconnects itself

A CAN device counts its transmission errors. The counter increases by 8 for each
error, and decreases by 1 for each message that is transmitted successfully. If
the counter exceeds 255, the device disconnects itself from the bus, so that it
doesn't interfere with the other devices. This state is called **bus-off**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-bus-off.svg"
</figure>

While a device is in this state, it can't transmit or receive messages, and
`send()` throws `hal::operation_not_permitted`.

Your application determines when to reconnect:

```cpp
try {
  transceiver.send(message);
} catch (hal::operation_not_permitted const&) {
  manager.bus_on();
}
```

`bus_on()` resets the counter and reconnects the device. The message that failed
isn't transmitted again, so call `send()` again if it's still relevant.

If this happens repeatedly, check for loose wires, missing termination
resistors, and devices with a different baud rate.

A missing acknowledgment on its own doesn't cause bus-off, so a device that is
alone on the bus keeps trying to transmit its messages.

## 🛠️ **Using the Bus:** Writing a class that needs it

This class controls a fictional motor, whose speed is set with a message of two
bytes:

```cpp
class wheel final
{
public:
  explicit wheel(hal::ref<hal::can_transceiver> p_can [[clang::lifetimebound]],
                 hal::u32 p_id)
    : m_can(p_can)
    , m_id(p_id)
  {
  }

  /// Sets the speed in rotations per minute
  void speed(hal::u16 p_rpm)
  {
    m_can->send({
      .id = m_id,
      .length = 2,
      .payload = { static_cast<hal::byte>(p_rpm >> 8),
                   static_cast<hal::byte>(p_rpm & 0xFF) },
    });
  }

private:
  hal::ref<hal::can_transceiver> m_can;
  hal::u32 m_id;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the transceiver without owning it, so the transceiver must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if it doesn't.

Each motor has its own ID, so multiple motors can share one transceiver:

```cpp
wheel left(transceiver, 0x141);
wheel right(transceiver, 0x142);

left.speed(300);
right.speed(300);
```

If the class has to respond to messages as soon as they arrive, its constructor
can also take a
[`hal::can_interrupt`](#interrupts-responding-as-soon-as-a-message-arrives). It
should never take a `hal::can_bus_manager`, because changing the baud rate
affects every other device on the bus.

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "send() throws hal::timed_out"

    The driver couldn't transmit a message within its time limit. A CAN device
    repeats a message until another device [acknowledges
    it](#acknowledgment-verifying-that-a-message-was-received), so this usually
    means that no other device receives the message. Check the following:

    1. At least one other device is connected and has power.
    2. Every device has the same baud rate.
    3. CANH is connected to CANH, and CANL to CANL. Unlike the wires of a UART,
       they don't cross.
    4. The transceiver has power, and isn't in standby mode. Many transceivers
       have a pin for this.

    Some chips can store a few messages that are waiting to be transmitted. With
    these chips, the first calls to `send()` return normally, and a later one
    throws.

    **If your CAN driver has a loopback mode**, use it to test your code without
    a second device. In this mode, the device receives its own messages. For
    example, this is how to enable it on an STM32F103:

    ```cpp
    hal::stm32f1::can can(lock, {
      .baud_rate = 500 * kHz,
      .loop_back = true,
    });
    hal::stm32f1::can::identifier_filters filters(can);
    filters[0].allow(0x141);

    hal::stm32f1::can::transceiver transceiver(can, receive_buffer);
    transceiver.send({ .id = 0x141, .length = 1, .payload = { 0x01 } });
    ```

    If the message arrives in `receive_buffer`, your code works, and the problem
    is the transceiver, the wires or the other device.

??? failure "Messages are transmitted, but none are received"

    The filters likely don't allow the messages. A message is only received if a
    filter allows its ID:

    ```cpp
    // Incorrect: no filter allows the ID 0x241
    hal::stm32f1::can::transceiver transceiver(can, receive_buffer);
    hal::can_message_finder motor_status(transceiver, 0x241);
    ```

    ```cpp
    // Correct: a filter allows the ID
    hal::stm32f1::can::identifier_filters filters(can);
    filters[0].allow(0x241);

    hal::stm32f1::can::transceiver transceiver(can, receive_buffer);
    hal::can_message_finder motor_status(transceiver, 0x241);
    ```

    Extended IDs require a filter for extended IDs, such as a
    `hal::can_id_ext_filter`. To find out which IDs the other devices use,
    receive all messages with `manager.filter_mode()`, as shown
    [above](#filters-receiving-messages).

??? failure "It works on the bench, but not in the robot"

    Check that the bus has exactly two 120 Ω resistors, one at each end. Many
    devices have one built in. Each additional resistor lowers the resistance
    between the two wires, which reduces the voltage difference of the signal,
    so devices can't read it reliably.

    Also keep the wires from each device to the bus short, and twist CANH and
    CANL together.

[can_bus_manager]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_bus_managerE
[can_filter]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4I0EN3hal10can_filterE
[can_interrupt]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal13can_interruptE
[can_message_finder]: https://libhal.github.io/api/libhal-util/main/can.html#_CPPv4N3hal18can_message_finderE
[can_receive_callback]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal20can_receive_callbackE
[can_transceiver]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_transceiverE
[dispatcher]: https://libhal.github.io/api/libhal-util/main/can.html#_CPPv4I_NSt6size_tEEN3hal24can_interrupt_dispatcherE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[sn65hvd1050]: https://www.ti.com/lit/ds/symlink/sn65hvd1050.pdf
