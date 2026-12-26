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
wires, which is called a **differential signal**. Electrical noise affects both
wires equally, so the difference between them stays the same. This allows CAN to
work close to sources of noise, such as motors.

A CAN bus has no central controller. Any device can transmit a message, and
every other device on the bus receives it.

### **Messages:** IDs and data

A message has two parts:

- **An ID**, which identifies the content of the message instead of its
  receiver. For example, `0x141` could be the speed of motor 1.
- **Up to 8 bytes of data.**

A **standard** ID has 11 bits (up to `0x7FF`). An **extended** ID has 29 bits.

### **Arbitration:** When two devices transmit at the same time

If two devices start to transmit at the same time, the message with the lower ID
is transmitted first, and the other device retries automatically. This is called
**arbitration**, and no data is lost. The most important messages, such as an
emergency stop, should have the lowest IDs.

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
  **termination** resistors. Without them, signals are reflected at the ends of
  the wires and interfere with the following bits, so devices read incorrect
  data. To verify the termination, turn off all of the devices, and measure the
  resistance between CANH and CANL. It should be about 60 Ω.
- **The same baud rate for every device.** A device with a different baud rate
  reads the bits at the wrong times, so it detects every message as corrupted.
  It then transmits an error signal, which interrupts the message for all of the
  devices. Common baud rates are 1 MHz, 500 kHz, 250 kHz and 125 kHz.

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
driver.

The features of a CAN peripheral are divided into several interfaces. You only
create the ones that your program needs, which keeps the program small:

| Interface | What it does | Who uses it |
| --- | --- | --- |
| [`hal::can_transceiver`][can_transceiver] | Transmits and receives messages | Drivers and your application |
| [`hal::can_filter`][can_filter] | Selects which messages are received | Drivers and your application |
| [`hal::can_interrupt`][can_interrupt] | Runs a callback when a message arrives | Drivers and your application |
| [`hal::can_bus_manager`][can_bus_manager] | Changes the baud rate, and reconnects after errors | Only your application |

The lock protects the bus if several threads use it. If your program has a
single thread, use a `hal::no_op_lock`.

!!! note "Some chips can't use CAN and USB together"

    For example, the CAN and USB peripherals of an STM32F103 share the same
    memory. The constructor of the driver that's created second throws
    `hal::device_or_resource_busy`. Many other chips support both at the same
    time.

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

`send()` passes the message to the CAN peripheral, and returns before the
message has been transmitted. If the peripheral can't store another message,
because it's still transmitting earlier ones, `send()` waits until there is
space.

## 📥 **Filters:** Receiving messages

A **filter** selects the messages to receive by their ID. On some chips, such as
the STM32F103, no message is received until a filter allows it:

```cpp
hal::stm32f1::can::identifier_filters filters(can);
filters[0].allow(0x241);
filters[1].allow(0x242);
```

The filtering is done by the hardware, so the processor doesn't spend any time
on messages that your program doesn't need. The available filters depend on the
chip. These are the filters of the STM32F103:

| Filter | What it allows |
| --- | --- |
| `identifier_filters` | 4 standard IDs |
| `extended_identifier_filters` | 2 extended IDs |
| `mask_filters` | 2 groups of standard IDs |
| `extended_mask_filter` | 1 group of extended IDs |

An STM32F103 supports up to 13 of these filters. To receive all messages, for
example during testing, turn off the filters with the bus manager:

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

A `hal::can_interrupt` runs a callback as soon as a message arrives. It only
supports one callback at a time. To share it between several drivers, use a
[`hal::can_interrupt_dispatcher`][dispatcher]:

```cpp
hal::stm32f1::can::interrupt interrupt(can);
hal::can_interrupt_dispatcher<2> dispatcher(interrupt);

left_motor motor1(transceiver, dispatcher[0]);
right_motor motor2(transceiver, dispatcher[1]);
```

## 🚨 **Bus-Off:** When a device disconnects itself

A CAN device counts its transmission errors. After too many errors, it
disconnects itself from the bus, so that it doesn't interfere with the other
devices. This state is called **bus-off**. While a device is in this state,
`send()` throws `hal::operation_not_permitted`.

Your application determines when to reconnect:

```cpp
try {
  transceiver.send(message);
} catch (hal::operation_not_permitted const&) {
  manager.bus_on();
}
```

If this happens repeatedly, check for loose wires, missing termination
resistors, and devices with a different baud rate.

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
can also take a `hal::can_interrupt`. It should never take a
`hal::can_bus_manager`, because changing the baud rate affects every other
device on the bus.

To contribute a class like this to libhal as a driver, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). To add support for new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "send() throws hal::timed_out"

    No other device acknowledges the messages. Each message has to be
    acknowledged by at least one other device, so **a CAN bus doesn't work with
    a single device**. Check that another device is connected, and that it has
    the same baud rate.

    To test without a second device, set `.loop_back = true` in the settings.
    The device then receives its own messages.

??? failure "Messages are transmitted, but none are received"

    Check the filters. Some chips, such as the STM32F103, don't receive any
    messages until a filter allows them. Extended IDs require an extended
    filter.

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
[can_transceiver]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_transceiverE
[dispatcher]: https://libhal.github.io/api/libhal-util/main/can.html#_CPPv4I_NSt6size_tEEN3hal24can_interrupt_dispatcherE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
